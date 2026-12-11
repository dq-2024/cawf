import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { snapshot } from '../../dashboard/snapshot.mjs';
import { refreshController } from '../../dashboard/refresh.mjs';
import { lineChanges } from '../../dashboard/reader.mjs';
import { previewRegistry } from '../../dashboard/preview.mjs';
import { activity, catalog, isStale, lookup, priorities } from '../../dashboard/catalog.mjs';

const cawf = fileURLToPath(new URL('../../cawf', import.meta.url));
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cawf-panel-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function run(root, bin, ...argv) {
  const r = spawnSync(bin, argv, { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
function write(root, rel, text) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

test('默认安装、后续选装、升级保留选择', (t) => {
  const root = fixture(t);
  const dir = path.join(root, '.workflow/dashboard');
  run(root, cawf, 'init');
  assert.equal(fs.existsSync(dir), false);
  const unavailable = spawnSync(path.join(root, '.workflow/cawf'), ['dashboard'], { cwd: root, encoding: 'utf8' });
  assert.equal(unavailable.status, 1);
  assert.match(unavailable.stderr, /--with-dashboard/);
  run(root, cawf, 'init', '--with-dashboard');
  write(root, '.workflow/dashboard/index.html', '旧版');
  run(root, cawf, 'init');
  assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), /id="drawer"/);
  assert.equal(snapshot(root, true).items.length, 0);
});

test('默认分支的业务资料和交付状态、其他 worktree 的任务与测试来自对应版本', (t) => {
  const dir = fixture(t);
  const root = path.join(dir, 'project');
  fs.mkdirSync(root);
  const git = (...args) => run(root, 'git', ...args);
  git('init', '-b', 'main');
  write(root, 'AGENTS.md', '# 订单管理平台\n\n运营人员的工作台。\n');
  write(root, 'specs/orders/spec.md', '# 查询订单\n');
  const change = (id, slug, status) => `---\nid: "${id}"\nslug: ${slug}\nlevel: L2\nstatus: ${status}\npaths: [src/order.js]\ncapabilities: [orders]\n---\n# ${id} — ${slug}\n## 验收标准\n- **AC1**：可以查询。\n`;
  write(root, 'changes/001-export/change.md', change('001', 'export', 'implemented'));
  write(root, 'changes/archive/002-search/change.md', change('002', 'search', 'archived'));
  write(root, 'tests/订单:查询.test.js', "test('[002-AC1] 订单:12:查询', () => {});\n");
  git('add', '.');
  git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', '业务基线');
  const wt = path.join(dir, 'parallel');
  git('worktree', 'add', '-b', 'change/003-refund', wt, 'main');
  write(wt, 'changes/003-refund/change.md', change('003', 'refund', 'in-progress'));
  write(wt, 'changes/003-refund/tasks.md', '| # | 任务 | 覆盖 AC | 状态 |\n| --- | --- | --- | --- |\n| T1 | 查询退款 | AC1 | [x] |\n');
  write(wt, 'tests/refund.test.js', "test('[003-AC1] 查询退款', () => {});\n");
  git('branch', 'l0/copy');
  const state = snapshot(root, true);
  assert.equal(state.project.name, '订单管理平台');
  assert.equal(state.project.documents.find((d) => d.kind === '能力').title, '查询订单');
  assert.equal(state.prState, '未同步');
  assert.equal(state.recent[0].key, '002-search');
  assert.deepEqual(state.recent[0].tests.AC1, ['tests/订单:查询.test.js:1']);
  assert.equal(state.items.some((i) => i.level === 'L0'), true);
  const merged = state.items.find((i) => i.key === '001-export');
  assert.match(merged.action, /部署状态未知/);
  assert.ok(!merged.needsUser);
  const refund = state.items.find((i) => i.key === '003-refund');
  assert.equal(refund.tasks[0].done, true);
  assert.deepEqual(refund.tests.AC1, ['tests/refund.test.js:1']);
  assert.equal(state.overlaps.length, 1);
});

test('需求基线、多个工作树中的草稿和原型可分别定位，只有明确待确认的页面进入队列', (t) => {
  const root = fixture(t);
  const parallel = fixture(t), other = fixture(t);
  const git = (...args) => run(root, 'git', ...args);
  const prd = 'product/prd.md', pages = 'prototype/pages.md';
  const requirement = (version, state) => `# 订单需求\n\n| 版本 | ${version} |\n| --- | --- |\n| 状态 | ${state} |\n\n| capability | 说明 | 顺序 | spec |\n| --- | --- | --- | --- |\n| orders | 订单 | 1 | |\n`;
  git('init', '-b', 'main');
  write(root, prd, requirement('v1', '已批准'));
  git('add', '.');
  const commit = (msg) => git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', msg);
  commit('旧基线');
  git('worktree', 'add', '-b', 'change/001-orders', parallel);
  git('worktree', 'add', '-b', 'design', other);
  write(root, prd, requirement('v2', '已批准'));
  git('add', '.'); commit('需求基线');
  write(parallel, prd, requirement('v3', '草稿'));
  write(parallel, 'changes/001-orders/change.md', '---\nid: "001"\nslug: orders\nlevel: L2\nstatus: draft\ncapabilities: [orders]\n---\n# 001 — 订单查询\n');
  write(parallel, 'product/open-questions.md', '| 问题 | 阻塞 | 结论 |\n| --- | --- | --- |\n| 需要导出金额吗 | 是 | 待定 |\n');
  const pageList = '| 页面 | 文件 | 能力或 change | 状态 |\n| --- | --- | --- | --- |\n| 导出页 | export.html | 001 | 待确认交互 |\n| 历史页 | history.html | orders | |\n';
  write(parallel, pages, pageList);
  let state = snapshot(root, true);
  const docs = state.project.documents;
  const versions = docs.filter((d) => d.file === prd);
  assert.deepEqual(versions.map((d) => d.version), ['v2', 'v3']);
  const [base, draft] = versions;
  assert.equal(base.id, prd); assert.ok(base.baseline);
  assert.match(draft.source, /change\/001-orders/);
  assert.deepEqual(draft.changes, ['001-orders']);
  assert.deepEqual(docs.find((d) => d.id === draft.questionDocs[0]).blockers, ['需要导出金额吗']);
  const proto = docs.find((d) => d.file === pages);
  assert.deepEqual(proto.changes, ['001-orders']);
  assert.equal(proto.pages[1].status, '未记录');
  const decisions = priorities(state).filter((q) => q.doc);
  assert.deepEqual(decisions.map((q) => q.title), ['需要导出金额吗', '导出页 · 待确认交互']);
  assert.equal(decisions[1].doc, proto.id); assert.equal(decisions[1].term, '导出页');
  assert.equal(lookup(catalog(state), 'v3')[0].params.doc, draft.id);
  write(other, prd, requirement('v3', '草稿'));
  state = snapshot(root, true);
  assert.equal(state.project.documents.filter((d) => d.file === prd).length, 2);
  assert.equal(state.project.documents.find((d) => d.version === 'v3').sources.length, 2);
  write(other, prd, requirement('v4', '待批准'));
  write(parallel, pages, pageList.replace('待确认交互', '已确认'));
  state = snapshot(root, true);
  assert.deepEqual(state.project.documents.filter((d) => d.file === prd).map((d) => d.version).sort(), ['v2', 'v3', 'v4']);
  assert.deepEqual(priorities(state).filter((q) => q.doc).map((q) => q.title), ['需要导出金额吗', '批准订单需求']);
});

test('卡片摘取本次修改的需求条款、原型页面与实际修改的文件', (t) => {
  const root = fixture(t);
  const git = (...args) => run(root, 'git', ...args);
  git('init', '-b', 'main');
  const prd = 'product/prd.md', pages = 'prototype/pages.md';
  const text = '# 本月结算\n\n## 目标与用户\n\n供财务结算。\n\n## 退款\n\n只支持线下退款。\n';
  write(root, prd, text);
  const list = '| 页面 | 文件 | 状态 |\n| --- | --- | --- |\n| 首页 | home.html | 已确认 |\n| 退款 | [查看](ui/refund.html) | 制作中 |';
  write(root, pages, list);
  write(root, 'prototype/ui/refund.html', '<p>退款</p>');
  git('add', '.'); git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', '基线');
  write(root, prd, text.replace('只支持线下退款。', '支持撤回退款申请。'));
  write(root, pages, list.replace('制作中', '待确认交互'));
  git('add', prd);
  let docs = snapshot(root, true).project.documents.filter((d) => !d.baseline);
  assert.equal(docs.find((d) => d.file === prd).changeSummary, '修改「支持撤回退款申请。」');
  const draftPrd = docs.find((d) => d.file === prd);
  assert.match(draftPrd.comparison.from, /分叉点/);
  assert.deepEqual(lineChanges(draftPrd.comparison.before, draftPrd.text).map((r) => [r.sign, r.text.trim()]),
    [['−', '只支持线下退款。'], ['+', '支持撤回退款申请。']]);
  assert.deepEqual(docs.find((d) => d.file === pages).filenames, ['refund.html']);
  write(root, pages, list);
  write(root, 'prototype/ui/refund.html', '<p>撤回申请</p>');
  write(root, 'prototype/ui/confirm.css', '.confirm {}');
  const previews = previewRegistry();
  const documents = snapshot(root, true, previews).project.documents;
  const draft = documents.find((d) => d.file === pages && !d.baseline);
  assert.deepEqual(draft.assets, ['prototype/ui/confirm.css', 'prototype/ui/refund.html']);
  assert.deepEqual(draft.comparison.assets.map((a) => [a.before, a.after]), [[null, '.confirm {}'], ['<p>退款</p>', '<p>撤回申请</p>']]);
  const original = documents.find((d) => d.file === pages && d.baseline);
  const render = (doc) => previews.read(doc.preview.base.split('/')[2], 'ui/refund.html').body.toString();
  assert.equal(render(original), '<p>退款</p>');
  assert.equal(render(draft), '<p>撤回申请</p>');
  assert.ok(draft.preview.pages.some((p) => p.file === 'ui/refund.html'));
});

test('已安装的服务只提供本机只读快照，手动重读可见最新资料', async (t) => {
  const root = fixture(t);
  run(root, cawf, 'init', '--with-dashboard');
  write(root, 'prototype/index.html', '<h1>订单预览</h1><script src="orders.js"></script>');
  write(root, 'prototype/orders.js', 'document.title="订单"');
  const child = spawn(path.join(root, '.workflow/cawf'), ['dashboard', '--no-open', '--offline', '--json'], { cwd: root });
  const output = createInterface({ input: child.stdout });
  t.after(() => { output.close(); child.kill(); });
  const [line] = await Promise.race([once(output, 'line'), once(child, 'exit').then(() => { throw new Error('服务提前退出'); })]);
  const { url } = JSON.parse(line);
  const api = `${url}api/snapshot`;
  assert.equal(new URL(url).hostname, '127.0.0.1');
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(url.replace('127.0.0.1', 'localhost'))).status, 200);
  // fetch 会忽略 Host 头，用 http.request 模拟解析到本机的外部域名。
  const rebound = await new Promise((resolve, reject) => {
    http.get(url, { headers: { Host: `attacker.invalid:${new URL(url).port}` } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(rebound, 403);
  assert.equal((await fetch(api, { method: 'POST' })).status, 405);
  assert.equal((await fetch(api, { headers: { Origin: 'https://other.invalid' } })).status, 403);
  assert.equal((await fetch(`${url}AGENTS.md`)).status, 404);
  write(root, 'AGENTS.md', '# 会计工具\n\n生成报表。\n');
  const before = fs.statSync(path.join(root, 'AGENTS.md')).mtimeMs;
  const data = await (await fetch(api)).json();
  const preview = data.project.documents.find((d) => d.preview)?.preview;
  assert.ok(preview?.pages.some((p) => p.file === 'index.html'));
  const entry = new URL(preview.base + 'index.html', url);
  const html = await fetch(entry);
  assert.match(await html.text(), /订单预览/);
  assert.match(html.headers.get('Content-Security-Policy'), /sandbox allow-scripts;/);
  assert.equal((await fetch(new URL('orders.js', entry))).status, 200);
  assert.equal(data.project.name, '会计工具');
  assert.equal(fs.statSync(path.join(root, 'AGENTS.md')).mtimeMs, before);
  write(root, 'AGENTS.md', '# 月末对账\n');
  assert.equal((await (await fetch(api)).json()).project.name, '月末对账');
});

test('默认不自动刷新，选择间隔后定时刷新，可暂停、切回前台刷新并合并慢请求', async () => {
  let scheduled, visible = true, calls = 0, release;
  const clock = { setTimeout(fn, ms) { scheduled = { fn, ms }; return 1; }, clearTimeout() { scheduled = null; } };
  const controller = refreshController(async () => { calls++; await new Promise((resolve) => { release = resolve; }); }, () => visible, clock);
  async function finish(pending) { await Promise.resolve(); release(); await pending; }
  const first = controller.refresh();
  assert.equal(controller.refresh(), first);
  await finish(first);
  assert.equal(scheduled, null);
  controller.interval(30);
  assert.equal(scheduled.ms, 30000);
  controller.interval(15);
  assert.equal(scheduled.ms, 15000);
  const tick = scheduled.fn();
  visible = false;
  controller.visibility();
  await finish(tick);
  assert.equal(scheduled, null);
  visible = true;
  await finish(controller.visibility());
  assert.equal(calls, 3);
  controller.interval(0);
  assert.equal(scheduled, null);
  assert.equal(controller.visibility(), undefined);
  await finish(controller.refresh());
  assert.equal(scheduled, null);
});

test('阻塞优先于审批和重叠，动态按记录时间排序', () => {
  const item = { key: '001-order', title: '订单查询', blockers: [], dependencies: [], action: '请批准范围', needsUser: true };
  const records = [{ 时间: '2026-12-09', 事件: '准备' }, { 时间: '2026-12-10', 事件: '批准' }];
  const state = { items: [item, { ...item, key: '002', dependencies: ['001'], records }],
    overlaps: [{ changes: ['001-order','002'], paths: ['src/orders'], capabilities: [] }],
    project: { decisions: [{ text: '确定结算日', target: 'questions.md', blocking: true }], documents: [] } };
  assert.deepEqual(priorities(state).map((r) => r.rank), [0,0,1,2]);
  assert.deepEqual(activity(state.items).map((r) => r.event), ['批准','准备']);
});

test('审批、暂停和独立测试交接按节点记录持续生效', (t) => {
  const root = fixture(t);
  const log = [];
  function state(status = 'draft') {
    write(root, 'changes/012-orders/change.md', `---\nid: "012"\nslug: orders\nlevel: L3\nstatus: ${status}\n---\n# 012 — 订单\n` +
      '## 记录\n| 时间 | 事件 | 内容 |\n| --- | --- | --- |\n' + log.map(([event, note]) => `| 今天 | ${event} | ${note} |`).join('\n'));
    return snapshot(root, true);
  }
  log.push(['请求批准 change', '新增退款接口'], ['勘误', '更新术语']);
  assert.match(priorities(state())[0].reason, /请批准变更范围 · 新增退款接口/);
  assert.deepEqual(priorities(state())[0].target, { tab: 'records', record: '0' });
  log.push(['要求修改', '先限制范围']);
  assert.equal(priorities(state()).length, 0);
  log.push(['请求批准 change', '新范围'], ['批准 change', '批准']);
  assert.equal(priorities(state('approved')).length, 0);
  log.push(['请求批准 design', '退款事务'], ['调查', '已核算成本']);
  assert.match(state('approved').items[0].action, /请批准设计与任务/);
  log.push(['批准 design', '可以开始']);
  assert.match(state('approved').items[0].action, /进入独立测试/);
  log.push(['独立测试完成', 'AC1 已覆盖'], ['备注', '见测试提交']);
  assert.match(state('approved').items[0].action, /测试已交付，待实现/);
  log.splice(-2, 2, ['跳过独立测试', '这次跳过']);
  assert.match(state('approved').items[0].action, /跳过独立测试，待实现/);
  log.push(['暂停', '等用户确定退款限额'], ['补充调查', '核对历史记录']);
  assert.match(priorities(state('in-progress'))[0].reason, /已暂停 · 等用户确定退款限额/);
  log.push(['恢复', '限额已批准']);
  assert.equal(priorities(state('in-progress')).length, 0);
});

test('逐项跟踪失败、修复交付、人工复验与有条件签收', (t) => {
  const root = fixture(t);
  const git = (...args) => run(root, 'git', ...args);
  git('init', '-b', 'main');
  const dir = 'changes/012-orders';
  const change = `---\nid: "012"\nslug: orders\nlevel: L2\nstatus: implemented\n---\n# 012 — 订单\n## 验收标准\n- **AC1** 查询\n- **AC2** 退款\n`;
  write(root, `${dir}/change.md`, change);
  const evidence = (first, second) => write(root, `${dir}/acceptance.md`, '| 版本/提交 | v1 |\n| --- | --- |\n| 环境 | 测试服 |\n\n' +
    '| AC | 证据 | 结论 | 修复变更 |\n| --- | --- | --- | --- |\n' + `| AC1 | 人工操作记录 | ${first} | |\n| AC2 | 退款验收记录 | ${second} | 014 |`);
  evidence('待手测', '不通过');
  git('add', '.'); git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', '合并实现');
  const waits = () => priorities(snapshot(root, true)).filter((q) => q.item === '012-orders');
  assert.deepEqual(waits().map((q) => q.rank), [0, 1]);
  assert.match(waits()[0].reason, /AC2 不通过 · 等待 014 修复/);
  assert.deepEqual(waits()[0].target, { file: `${dir}/acceptance.md`, term: 'AC2' });
  write(root, 'changes/archive/014-refund/change.md', '---\nid: "014"\nslug: refund\nlevel: L1\nstatus: archived\n---\n# 014 — 退款修复\n');
  git('add', '.'); git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', '交付修复');
  assert.deepEqual(waits().map((q) => q.reason), ['AC1 待你手测', 'AC2 待复验 · 修复 014 已交付']);
  evidence('通过', '未验证（等待真实订单）');
  assert.equal(waits().length, 0);
  const records = '## 记录\n| 时间 | 事件 | 内容 |\n| --- | --- | --- |\n| 今天 | 请求有条件签收 | 上线后补验真实订单 |\n';
  write(root, `${dir}/change.md`, change + records);
  assert.match(waits()[0].reason, /请有条件签收/);
  evidence('通过', '不通过');
  assert.equal(waits().length, 1); assert.match(waits()[0].reason, /AC2 待复验/);
  write(root, `${dir}/change.md`, change + records + '| 今天 | 撤回签收 | 等待验收 |\n');
  evidence('通过', '未验证（等待真实订单）');
  assert.equal(waits().length, 0);
  evidence('通过', '通过');
  assert.equal(waits()[0].reason, '请核对证据并签收');
});

test('跨页全文检索定位到具体文件，包括已归档的验收记录', () => {
  const item = { key: '001-export', title: '订单导出', files: [{ title: 'acceptance.md', file: 'changes/archive/001-export/acceptance.md', text: '通过 · CI run 72' }] };
  const entries = catalog({ project: { documents: [{ title: '导出设计', file: 'product/adr/export.md', kind: '决策', text: '订单导出使用 CSV。' }] }, items: [], recent: [item] });
  const hit = lookup(entries, 'CI 72', '归档');
  assert.equal(hit.length, 1);
  assert.equal(hit[0].params.file, item.files[0].file);
  assert.equal(hit[0].page, 'archive');
  assert.match(hit[0].snippet, /run 72/);
  assert.equal(lookup(entries, 'CI 72', '决策').length, 0);
  assert.equal(lookup(entries, '导出设计')[0].params.doc, 'product/adr/export.md');
  assert.equal(lookup(entries, '订单导出')[0].kind, '归档');
});

test('停滞的工作进入优先处理，已归档交付出现在最近动态', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const base = { title: '订单', blockers: [], dependencies: [], action: '实现与验证', needsUser: false, lane: 1 };
  const stale = { ...base, key: '001-old', updated: '2026-12-01T00:00:00Z' };
  const fresh = { ...base, key: '002-new', updated: '2026-12-19T00:00:00Z' };
  const accepting = { ...base, key: '003-accept', lane: 3, updated: '2026-11-01T00:00:00Z' };
  assert.equal(isStale(stale, now), true);
  assert.equal(isStale(fresh, now), false);
  assert.equal(isStale(accepting, now), false);
  const queue = priorities({ items: [stale, fresh, accepting], overlaps: [], project: { decisions: [], documents: [] } }, now);
  assert.deepEqual(queue.map((q) => [q.type, q.item]), [['停滞', '001-old']]);
  assert.match(queue[0].reason, /19 天/);
  const events = activity([{ ...fresh, records: [{ 时间: '2026-12-10', 事件: '批准 change' }] }],
    [{ key: '000-done', title: '查询', records: [{ 时间: '2026-12-12', 事件: '归档' }] }]);
  assert.deepEqual(events.map((e) => [e.event, e.archived]), [['归档', true], ['批准 change', false]]);
});

test('能力进度按 PRD 顺序区分已交付、进行中与未开始，工作带有最后更新时间', (t) => {
  const dir = fixture(t);
  const root = path.join(dir, 'project');
  fs.mkdirSync(root);
  const git = (...args) => run(root, 'git', ...args);
  git('init', '-b', 'main');
  write(root, 'product/prd.md', '# 需求\n\n| capability | 说明 | 预估级别 | 顺序 | spec |\n| --- | --- | --- | --- | --- |\n' +
    '| refund | 退款 | L2 | 2 | — |\n| orders | 订单查询 | L2 | 1 | [spec](../specs/orders/spec.md) |\n| invoice | 发票 | L3 | 3 | — |\n');
  write(root, 'specs/orders/spec.md', '# 订单查询\n');
  write(root, 'changes/004-refund/change.md', '---\nid: "004"\nslug: refund\nlevel: L2\nstatus: in-progress\ncapabilities: [refund]\npaths: [src/refund.js]\n---\n# 004 — 退款\n');
  git('add', '.');
  git('-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', 'commit', '-m', '基线');
  const state = snapshot(root, true);
  assert.deepEqual(state.roadmap.map((r) => [r.capability, r.state]), [['orders', 'done'], ['refund', 'active'], ['invoice', 'todo']]);
  assert.equal(state.roadmap[1].active[0].key, '004-refund');
  const refund = state.items.find((i) => i.key === '004-refund');
  assert.equal(refund.lane, 1);
  assert.ok(Date.now() - Date.parse(refund.updated) < 60000);
});
