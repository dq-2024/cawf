import fs from 'node:fs';
import path from 'node:path';
import { loadWorktreeChanges, parseAcceptance, parseTasks, pendingBlockingClarifications, pendingBlockingFindings, progress, sourceReader } from '../cli/lib/changes.mjs';
import { findTable, h1 } from '../cli/lib/markdown.mjs';
import { collectStatus } from '../cli/lib/status.mjs';
import { git } from '../cli/lib/util.mjs';
import { isTestFile, parseConfig } from '../cli/lib/config.mjs';
import { testIndex } from '../cli/lib/validate.mjs';
import { productWork } from './product-work.mjs';
import { acceptanceActions, pendingRecord } from './follow-up.mjs';

function localCatalog(root) {
  const entries = (dir) => {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs) || fs.realpathSync(abs) !== abs) return [];
    return fs.readdirSync(abs, { withFileTypes: true });
  };
  return [...entries('product/adr').filter((e) => e.isFile()).map((e) => `product/adr/${e.name}`),
    ...entries('specs').filter((e) => e.isDirectory()).map((e) => `specs/${e.name}/spec.md`)];
}

function projectInfo(root, ref, worktrees, items, previews) {
  const read = sourceReader(root, ref || 'worktree');
  const local = sourceReader(root, 'worktree');
  const guide = read('AGENTS.md') ?? local('AGENTS.md') ?? '';
  const title = h1(guide);
  const name = title && !title.includes('<项目名>') ? title : path.basename(root);
  const intro = guide.split(/^## /m)[0].split('\n').find((line) => line.trim() && !line.startsWith('#'))?.trim();
  const catalog = ref ? git(['ls-tree', '-rz', '--name-only', ref, '--', 'specs', 'product/adr'], { cwd: root }).split('\0') : localCatalog(root);
  const { documents, decisions } = productWork(root, ref, worktrees, items, previews);
  const add = (file, label, kind) => {
    const canonical = read(file);
    const text = canonical ?? local(file);
    if (text?.trim()) documents.push({ file, title: label || h1(text) || file, kind, text, source: canonical && ref ? ref : '工作区' });
  };
  add('AGENTS.md', '项目指引', '项目');
  add('product/brief.md', '产品简报', '产品');
  for (const file of new Set([...catalog, ...localCatalog(root)])) {
    if (/^specs\/[^/]+\/spec\.md$/.test(file)) add(file, null, '能力');
    if (/^product\/adr\/[^/]+\.md$/.test(file)) add(file, null, '决策');
  }
  const prd = documents.find((d) => d.id === 'product/prd.md')?.text ?? '';
  const brief = documents.find((d) => d.file === 'product/brief.md')?.text ?? '';
  const field = (text, key) => text.match(new RegExp(`^\\|\\s*${key}\\s*\\|([^|]+)\\|`, 'm'))?.[1].trim();
  if (field(brief, '结论') === '待定') decisions.push({ text: '决定产品是否立项', target: 'product/brief.md' });
  const capabilities = findTable(prd, ['capability', '顺序', 'spec'])?.rows ?? [];
  return { name, description: intro && !intro.startsWith('一句话说明') ? intro : '', documents, decisions, capabilities };
}

// 阶段与步骤来自 CLI 的 progress()；这里只把步骤翻译成面向用户的说明，并结合产物细化。
function describe(c, step, { onMain, tasks, findings, blockers, acceptance, acceptanceText }) {
  if (blockers.length && ['approve-change', 'approve-change-tasks', 'approve-design'].includes(step)) return ['需要澄清阻塞问题', true];
  switch (step) {
    case 'approve-change':
    case 'approve-change-tasks': {
      if (c.level === 'L2' && !tasks.length) return ['编写变更范围与任务'];
      const subject = c.level === 'L2' ? '变更范围与任务' : '变更范围';
      return [`准备提交${subject}`];
    }
    case 'approve-design': return ['准备设计与任务的第二次审批'];
    case 'test-first': return ['设计已批准，进入独立测试'];
    case 'test-delivered': return ['独立测试已交付，待实现'];
    case 'test-skipped': return ['用户同意跳过独立测试，待实现'];
    case 'apply': return [c.status === 'approved' ? '已批准，准备实现' : '实现与验证'];
    case 'review': return [findings.length ? '审查有待处理的阻塞发现' : '审查实现并准备提交 PR'];
    case 'merge-pr': return ['查看待合并 PR', true];
    case 'l1-on-main': return ['核对随 PR 归档记录'];
    case 'accept': {
      const environment = acceptanceText?.match(/^\|\s*环境\s*\|([^|]+)\|/m)?.[1].trim();
      const version = acceptanceText?.match(/^\|\s*版本\/提交\s*\|([^|]+)\|/m)?.[1].trim();
      if (!environment || !version || /[<>]|测试服 \/ 生产/.test(environment + version)) return [onMain ? '已合入主线 · 部署状态未知' : '等待验收环境与版本记录'];
      const evidence = c.acs.map((ac) => acceptance.filter((r) => r.AC === ac));
      if (!evidence.length || evidence.some((matches) => matches.length !== 1 || !matches[0]['证据'])) return ['核对验收证据与未通过项'];
      const conclusions = evidence.map(([r]) => r['结论']);
      if (conclusions.every((v) => v === '通过')) return ['请核对证据并签收', true];
      const signoff = c.records?.findLast((r) => ['请求有条件签收', '撤回签收', '要求修改', '验收不通过'].includes(r['事件']));
      if (signoff?.['事件'] === '请求有条件签收' && signoff['内容'] && conclusions.every((v) => /^(通过|未验证[（(].+[）)])$/.test(v))) {
        return ['请有条件签收 · ' + signoff['内容'], true];
      }
      return ['核对验收证据与未通过项'];
    }
    case 'archive': return ['已签收，待更新规格与归档'];
    case 'archive-pr': return ['归档分支等待提交 PR'];
    case 'merge-archive-pr': return ['归档 PR 等待合并', true];
    case 'done': return ['已归档'];
    default: return ['变更记录待核对'];
  }
}

// 最后更新时间：worktree 取变更目录内文件的修改时间（含未提交进展），Git 引用取最后一次触及该目录的提交。
function updatedAt(root, c, worktree) {
  if (c.source === 'worktree' || worktree) {
    const base = path.join(worktree || root, c.dir);
    const times = [...c.files].map((f) => fs.statSync(path.join(base, f), { throwIfNoEntry: false })?.mtimeMs ?? 0);
    return times.length ? new Date(Math.max(...times)).toISOString() : null;
  }
  const out = git(['log', '-1', '--format=%cI', c.source, '--', c.dir], { cwd: root, allowFail: true })?.trim();
  return out ? new Date(out).toISOString() : null;
}

function work(root, c, row, onMain, delivered) {
  const tasks = parseTasks(c.read('tasks.md')) ?? [];
  const review = c.read('review.md');
  const acceptanceText = c.read('acceptance.md');
  const acceptance = parseAcceptance(acceptanceText);
  const findings = pendingBlockingFindings(review);
  const blockers = (c.clarifications ? pendingBlockingClarifications(c) : []).map((r) => r['问题']);
  const { phase, step } = row.step ? row : progress(c, { onMain, onArchive: !!row.branch?.startsWith('archive/'), hasPr: !!row.pr });
  const lane = phase ?? 0;
  let [action, needsUser] = describe(c, step, { onMain, tasks, findings, blockers, acceptance, acceptanceText });
  const sections = c.sections ?? {};
  const records = c.records ?? [];
  const { pause, approval } = pendingRecord(records, step);
  const followUps = step === 'accept' ? acceptanceActions(c, acceptance, delivered) : [];
  let target;
  const pending = pause || followUps[0] || (!blockers.length && approval);
  if (pending) {
    action = pending.action;
    needsUser = pending === approval || pending.rank === 1;
    target = pending.target;
  } else if (step === 'accept' && needsUser) target = { file: `${c.dir}/acceptance.md` };
  return { key: c.dirName, title: c.title || c.dirName, level: c.level, status: c.status, branch: row.branch,
    source: row.worktree || c.source, dir: c.dir, pr: row.pr, lane, action, target, followUps,
    needsUser, tasks, blockers: [...blockers, ...findings.map((r) => r['问题'] || '审查阻塞项')],
    dependencies: row.pendingDependencies ?? [], paths: c.paths ?? [], capabilities: c.capabilities ?? [], records,
    criteria: c.acs ?? [], criteriaText: sections['验收标准']?.trim(), evidence: acceptance, coverage: findTable(review, ['AC', '对应测试或检查'])?.rows ?? [],
    background: sections['背景']?.trim(), scope: sections['范围']?.trim(), risk: sections['风险与回滚']?.trim(),
    files: [...c.files].map((file) => ({ file: `${c.dir}/${file}`, title: file, text: c.read(file) })),
    updated: updatedAt(root, c, row.worktree),
  };
}

// PRD 能力清单的交付进度：已有 spec 链接或已归档为已交付，有进行中的变更为进行中，其余为未开始。
function roadmap(project, items, recent) {
  const rows = project.capabilities.filter((r) => r.capability?.trim());
  rows.sort((a, b) => (Number(a['顺序']) || Infinity) - (Number(b['顺序']) || Infinity));
  return rows.map((r) => {
    const cap = r.capability.trim();
    const active = items.filter((i) => i.capabilities?.includes(cap)).map((i) => ({ key: i.key, lane: i.lane, action: i.action }));
    const delivered = (r.spec ?? '').includes('](') || recent.some((i) => i.capabilities?.includes(cap));
    return { capability: cap, label: r['说明']?.trim() || cap, order: r['顺序']?.trim() || '', level: r['预估级别']?.trim() || '',
      state: active.length ? 'active' : delivered ? 'done' : 'todo', active,
      spec: project.documents.find((d) => d.file === `specs/${cap}/spec.md`)?.file ?? null };
  });
}

// 从该变更所在的工作区或 Git 引用定位测试标记，不执行项目的验证命令。
function indexedTests(root, c, worktree, cache) {
  const key = worktree || c.source;
  if (!cache.has(key)) {
    const read = sourceReader(worktree || root, c.source);
    const cfg = parseConfig(read('workflow.config.json'));
    if (worktree) cache.set(key, testIndex(worktree, cfg));
    else {
      const index = new Map();
      const matches = git(['grep', '--no-color', '--no-textconv', '-I', '-n', '-z', '-E', '\\[[0-9]{3,}-AC[0-9]+\\]', c.source, '--'], { cwd: root, allowFail: true });
      // -z 返回 ref:path NUL 行号 NUL 内容 LF；文件名和源代码都可能含冒号。
      for (const [, location, number, text] of (matches ?? '').matchAll(/([^\0]+)\0(\d+)\0([^\n]*)\n/g)) {
        const file = location.slice(c.source.length + 1);
        if (!text || !isTestFile(cfg, file)) continue;
        for (const [, tag] of text.matchAll(/\[(\d{3,}-AC\d+)\]/g)) {
          if (!index.has(tag)) index.set(tag, []);
          index.get(tag).push(`${file}:${number}`);
        }
      }
      cache.set(key, index);
    }
  }
  return Object.fromEntries(c.acs.map((ac) => [ac, cache.get(key).get(`${c.id}-${ac}`) ?? []]));
}

export function snapshot(root, offline = false, previews) {
  root = fs.realpathSync(root);
  const isGit = git(['rev-parse', '--is-inside-work-tree'], { cwd: root, allowFail: true })?.trim() === 'true';
  let status, prState = '未同步', items, archived;
  let worktrees = [{ dir: root }];
  let delivered = new Set();
  const indexes = new Map();
  function withTests(change, row, merged) {
    const item = work(root, change, row, merged, delivered);
    if (isGit && change.acs?.length) {
      try { item.tests = indexedTests(root, change, row.worktree, indexes); }
      catch (e) { status.warnings.push(`${item.key} 无法读取测试索引 · ${e.message}`); }
    }
    return item;
  }
  if (isGit) {
    const data = collectStatus(root, { fetchRefs: false, readPrs: !offline });
    ({ status, prState, worktrees } = data);
    delivered = new Set(data.mainChanges.filter((c) => ['accepted', 'archived'].includes(c.status)).map((c) => c.id));
    for (const row of status.changes) {
      if (row.branch?.startsWith('archive/') && ['accepted', 'archived'].includes(row.status)) delivered.add(row.id);
    }
    items = status.changes.map((row) => {
      const { change } = data.sources.get(row.name);
      const merged = data.mainChanges.some((c) => c.dirName === change.dirName && ['implemented', 'accepted'].includes(c.status));
      return withTests(change, row, merged);
    });
    archived = data.mainChanges;
  } else {
    status = { main: null, workspace: {}, changes: [], l0: [], prs: [], overlaps: [], warnings: [], blockingQuestions: [] };
    archived = loadWorktreeChanges(root);
    delivered = new Set(archived.filter((c) => c.inArchive && c.status === 'archived').map((c) => c.id));
    items = archived.filter((c) => !c.inArchive && !['abandoned', 'rejected'].includes(c.status)).map((c) => work(root, c, {}, false, delivered));
  }
  for (const branch of status.l0) {
    const pr = status.prs.find((p) => p.headRefName === branch);
    const ref = status.l0Refs?.[branch] ?? branch;
    const updated = git(['log', '-1', '--format=%cI', ref], { cwd: root, allowFail: true })?.trim();
    items.push({ key: branch, title: branch.slice(3), level: 'L0', branch, pr: pr?.url, lane: pr ? 2 : 1,
      action: pr ? '查看待合并 PR' : '轻量变更 · 分支记录', needsUser: !!pr, tasks: [], blockers: [], dependencies: [], files: [],
      updated: updated ? new Date(updated).toISOString() : null });
  }
  const recent = archived.filter((c) => c.inArchive && c.status === 'archived').map((c) => withTests(c, { branch: status.main }, true));
  const project = projectInfo(root, status.main, worktrees, [...items, ...recent], previews);
  recent.sort((a, b) => (b.records.at(-1)?.['时间'] ?? '').localeCompare(a.records.at(-1)?.['时间'] ?? '') || b.key.localeCompare(a.key));
  return { time: new Date().toISOString(), project, workspace: status.workspace, main: status.main, prState,
    prs: status.prs, items, recent, overlaps: status.overlaps, warnings: status.warnings, nextCapability: status.nextCapability,
    roadmap: roadmap(project, items, recent) };
}
