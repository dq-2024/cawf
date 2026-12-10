import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const executable = fileURLToPath(new URL('../../cawf', import.meta.url));

function run(dir, cmd, argv, code = 0) {
  const r = spawnSync(cmd, argv, { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_HEAD_REF: '', GITHUB_REF_NAME: '' } });
  assert.equal(r.status, code, `${argv.join(' ')}\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}
const git = (dir, ...argv) => run(dir, 'git', argv);
const cli = (dir, argv, code) => JSON.parse(run(dir, path.join(dir, '.workflow/cawf'), [...argv, '--json'], code));
function fixture(t) {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'cawf-test-'));
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));
  const dir = path.join(sandbox, 'project');
  fs.mkdirSync(dir);
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'user.name', '测试');
  run(dir, executable, ['init']);
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', '初始化');
  return dir;
}
function writeChange(dir, level, status, records) {
  const base = path.join(dir, 'changes/001-export');
  fs.writeFileSync(path.join(base, 'change.md'), `---
id: "001"
slug: export
level: ${level}
status: ${status}
capabilities: [export]
paths: [src/export.js, tests/export.test.js]
depends_on: []
---
# 001 — 导出
## 级别理由
用户可下载文件。
## 背景
需要导出列表。
## 范围
做下载，不做导入。
## Spec 变化
无
## 验收标准
- **AC1**：Given 空列表，When 导出，Then 生成空文件。
## 风险与回滚
撤回入口。
## 记录
| 时间 | 事件 | 内容 | 客户端/模型 |
| --- | --- | --- | --- |
${records.map((e) => `| 今天 | ${e} | 可以 | 测试 |`).join('\n')}
`);
  return base;
}
const approval = ['批准 change'];
const tasks = '| # | 任务 | 覆盖 AC | 验证方式 | 状态 |\n| --- | --- | --- | --- | --- |\n| T1 | 添加下载 | AC1 | node --test | [x] |\n';

test('L1 只开放获批范围，测试与证据可追踪，审查通过后在原分支归档', (t) => {
  const dir = fixture(t);
  assert.equal(cli(dir, ['new', 'export', '--level', 'L1']).id, '001');
  writeChange(dir, 'L1', 'draft', []);
  cli(dir, ['gate', 'src/export.js'], 2);
  writeChange(dir, 'L1', 'approved', ['未批准 change']);
  cli(dir, ['gate', 'src/export.js'], 2);
  writeChange(dir, 'L1', 'in-progress', approval);
  cli(dir, ['gate', 'src/export.js']);
  cli(dir, ['gate', 'src/other.js'], 2);
  cli(dir, ['gate', 'specs/export/spec.md'], 2);
  const base = writeChange(dir, 'L1', 'implemented', approval);
  cli(dir, ['archive', '001'], 2);
  cli(dir, ['check', '001'], 1);
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests/export.test.js'), "require('node:test')('[001-AC1] 空列表', () => {});\n");
  assert.deepEqual(cli(dir, ['trace', '001']).rows[0].tests, ['tests/export.test.js:1']);
  fs.writeFileSync(path.join(base, 'review.md'), '## 发现\n无阻塞。\n');
  cli(dir, ['check']);
  const archived = cli(dir, ['archive', '001']);
  assert.deepEqual(cli(dir, ['archive', '001']), archived);
  const text = fs.readFileSync(path.join(dir, archived.dir, 'change.md'), 'utf8');
  assert.match(text, /status: archived/);
  assert.match(text, /\| 归档 \|/);
  cli(dir, ['check', '001']);
});

test('L3 在独立测试和实现前检查设计批准，在默认分支合并并签收后归档', (t) => {
  const dir = fixture(t);
  cli(dir, ['new', 'export', '--level', 'L3']);
  const base = writeChange(dir, 'L3', 'approved', approval);
  fs.writeFileSync(path.join(base, 'tasks.md'), tasks);
  fs.writeFileSync(path.join(base, 'design.md'), '# 文件格式和回滚\n');
  cli(dir, ['gate', 'tests/export.test.js'], 2);
  const designed = [...approval, '批准 design'];
  writeChange(dir, 'L3', 'approved', designed);
  cli(dir, ['gate', 'tests/export.test.js']);
  cli(dir, ['gate', 'src/export.js'], 2);
  writeChange(dir, 'L3', 'in-progress', designed);
  cli(dir, ['gate', 'src/export.js']);
  writeChange(dir, 'L3', 'implemented', designed);
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests/export.test.js'), '// [001-AC1] 空列表\n');
  fs.writeFileSync(path.join(base, 'review.md'), '无阻塞。');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', '实现导出');
  git(dir, 'switch', 'main');
  git(dir, 'merge', '--ff-only', 'change/001-export');
  git(dir, 'switch', '-c', 'archive/001-export');
  cli(dir, ['archive', '001'], 2);
  writeChange(dir, 'L3', 'accepted', [...designed, '验收通过']);
  cli(dir, ['archive', '001'], 2);
  fs.writeFileSync(path.join(base, 'acceptance.md'), '| AC | 证据 | 结论 |\n| --- | --- | --- |\n| AC1 | CI run 72 | 通过 |\n');
  cli(dir, ['archive', '001']);
  assert.equal(cli(dir, ['status', '--offline']).changes[0].status, 'archived');
});

test('并行 worktree 的未提交进度、重叠与编号', (t) => {
  const dir = fixture(t);
  cli(dir, ['new', 'export', '--level', 'L2']);
  writeChange(dir, 'L2', 'draft', []);
  cli(dir, ['new', 'report', '--level', 'L2'], 2);
  const other = path.join(path.dirname(dir), 'other');
  const second = cli(dir, ['new', 'report', '--level', 'L2', '--worktree', other]);
  assert.equal(second.id, '002');
  const file = path.join(other, second.dir, 'change.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('paths: []', 'paths: [src/export.js]').replace('depends_on: []', 'depends_on: ["001"]'));
  const status = cli(dir, ['status', '--offline']);
  assert.deepEqual(status.changes.map((c) => c.id), ['001', '002']);
  assert.deepEqual(status.changes[1].pendingDependencies, ['001']);
  assert.deepEqual(status.overlaps[0].paths, ['src/export.js']);
});

test('安装、升级、L0 路径下限和项目验证命令的退出码', (t) => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '自定义指引');
  cli(dir, ['init']);
  assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), '自定义指引');
  git(dir, 'switch', '-c', 'l0/docs');
  cli(dir, ['gate', 'docs/readme.md']);
  cli(dir, ['gate', 'AGENTS.md'], 2);
  cli(dir, ['gate', '../outside'], 2);
  cli(dir, ['verify'], 1);
  const file = path.join(dir, 'workflow.config.json');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  cfg.commands = { quick: 'echo quick', test: 'echo test', build: 'exit 3' };
  fs.writeFileSync(file, JSON.stringify(cfg));
  assert.equal(cli(dir, ['verify', '--quick']).runs[0].stdout, 'quick\n');
  assert.deepEqual(cli(dir, ['verify'], 1).runs.map((s) => s.code), [0, 3]);
});

test('仅远程存在的分支也占用编号，L2 获批后每条 AC 必须有对应任务，目录 glob 按文件判断下限', (t) => {
  const dir = fixture(t);
  const remote = path.join(path.dirname(dir), 'origin.git');
  git(dir, 'init', '--bare', '-b', 'main', remote);
  git(dir, 'remote', 'add', 'origin', remote);
  git(dir, 'push', 'origin', 'main', 'HEAD:refs/heads/change/007-report');
  const draft = cli(dir, ['new', 'download', '--level', 'L2']);
  assert.equal(draft.id, '008');
  const base = path.join(dir, draft.dir);
  const file = path.join(base, 'change.md');
  let text = fs.readFileSync(file, 'utf8').replace('status: draft', 'status: approved')
    .replace('变更标题', '下载报表').replace('paths: []', 'paths: [src/**]')
    .replace('一句话。', '添加下载能力。').replace('为什么要改。L1 写问题现象与复现步骤。', '用户需要离线报表。')
    .replace('**做**：', '**做**：下载。').replace('**不做**：', '**不做**：上传。')
    .replace(/## Spec 变化[\s\S]*?## 验收标准/, '## Spec 变化\n- 新增 `download`：下载空文件。\n\n## 验收标准')
    .replace('Given …，When …，Then …', 'Given 空列表，When 下载，Then 返回空文件（人工核对）')
    .replace('## 风险与回滚', '## 风险与回滚\n撤回入口。');
  text += '| 今天 | 批准 change + tasks | 可以 | 测试 |\n';
  fs.writeFileSync(file, text);
  cli(dir, ['gate', 'src/download.js'], 2);
  fs.writeFileSync(path.join(base, 'tasks.md'), tasks.replace('| AC1 |', '| AC2 |'));
  cli(dir, ['gate', 'src/download.js'], 2);
  assert.match(cli(dir, ['check'], 1).errors.join('\n'), /AC1 没有对应任务/);
  fs.writeFileSync(path.join(base, 'tasks.md'), tasks);
  cli(dir, ['check']);
  cli(dir, ['gate', 'src/download.js']);
  cli(dir, ['gate', 'src/auth/token.js'], 2);
  // 经过符号链接的绝对路径（如 macOS 的 /var 与 /private/var）仍识别为仓库内文件。
  const alias = path.join(path.dirname(dir), 'alias');
  fs.symlinkSync(dir, alias);
  assert.equal(cli(dir, ['gate', path.join(alias, 'src/download.js')]).file, 'src/download.js');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('paths: [src/**]', 'paths: [src/auth/**]'));
  assert.match(cli(dir, ['check'], 1).errors.join('\n'), /src\/auth\/\*\* 的级别下限是 L3/);
});
