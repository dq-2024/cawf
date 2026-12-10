import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadWorktreeChanges } from './lib/changes.mjs';
import { loadConfig } from './lib/config.mjs';
import { archiveChange, newChange, withLock } from './lib/lifecycle.mjs';
import { projectStatus } from './lib/status.mjs';
import { args, CliError, currentBranch, repoRoot, table } from './lib/util.mjs';
import { checkChange, gate, selectChange, testIndex, traceChange } from './lib/validate.mjs';

const flag = { type: 'boolean' };
const value = { type: 'string' };
const commands = {
  init: { usage: '[项目目录] [--with-dashboard] [--with-codex] [--with-opencode]', max: 1,
    options: { 'with-dashboard': flag, 'with-codex': flag, 'with-opencode': flag } },
  dashboard: { usage: '[--offline] [--no-open] [--port 端口]', options: { offline: flag, 'no-open': flag, port: value } },
  status: { usage: '[--offline]', options: { offline: flag } },
  new: { usage: '<slug> --level L1|L2|L3 [--worktree 目录]', min: 1, max: 1, options: { level: value, worktree: value } },
  check: { usage: '[编号]', max: 1 },
  gate: { usage: '<路径> [--branch 分支]', min: 1, max: 1, options: { branch: value } },
  verify: { usage: '[--quick]', options: { quick: flag } },
  trace: { usage: '<编号>', min: 1, max: 1 },
  archive: { usage: '<编号>', min: 1, max: 1 },
};
const usage = Object.entries(commands).map(([name, c]) => `cawf ${name} ${c.usage} [--json]`).join('\n');

function verify(root, cfg, quick) {
  const keys = quick ? ['quick'] : ['lint', 'typecheck', 'test', 'build'];
  const runs = [];
  for (const key of keys) {
    const command = cfg.commands[key]?.trim();
    if (!command) continue;
    const r = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
    runs.push({ key, command, code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.error?.message ?? r.stderr ?? '' });
    if (runs.at(-1).code) break;
  }
  if (!runs.length) throw new CliError(`请先在 workflow.config.json 配置 ${keys.join('/')} 验证命令`);
  return runs;
}

async function run(name, positionals, opts) {
  const [arg] = positionals;
  const root = repoRoot();
  switch (name) {
    case 'init': {
      const dest = path.resolve(arg ?? '.');
      const script = fileURLToPath(new URL('../install.sh', import.meta.url));
      const flags = Object.keys(commands.init.options).filter((key) => opts[key]).map((key) => `--${key}`);
      const result = spawnSync('bash', [script, dest, ...flags], { encoding: 'utf8' });
      if (result.status !== 0) throw new CliError((result.error?.message ?? result.stderr).trim());
      return { dir: dest, message: result.stdout.trim() };
    }
    case 'dashboard': {
      const module = new URL('../dashboard/server.mjs', import.meta.url);
      if (!existsSync(module)) throw new CliError('尚未安装面板。请从脚手架运行 cawf init <项目目录> --with-dashboard');
      const { start } = await import(module);
      return start(root, opts);
    }
    case 'status': return projectStatus(root, opts.offline);
    case 'new': return withLock(root, () => newChange(root, arg, opts.level, opts.worktree));
    case 'archive': return withLock(root, () => archiveChange(root, arg, currentBranch(root)));
    case 'verify': {
      const runs = verify(root, loadConfig(root), opts.quick);
      return { ok: runs.every((r) => !r.code), runs };
    }
  }
  const changes = loadWorktreeChanges(root);
  const cfg = loadConfig(root);
  if (name === 'gate') return gate(root, changes, cfg, currentBranch(root, opts.branch), arg);
  const index = testIndex(root, cfg);
  if (name === 'trace') return { id: arg, rows: traceChange(selectChange(changes, arg), index) };
  const selected = arg ? [selectChange(changes, arg)] : changes;
  const errors = [];
  for (const c of selected) {
    if (changes.filter((other) => other.dirId === c.dirId).length > 1) errors.push(`${c.dir}：编号重复`);
    for (const e of checkChange(c, cfg, index)) errors.push(`${c.dir}：${e}`);
  }
  return { ok: !errors.length, count: selected.length, errors };
}

function render(name, r) {
  switch (name) {
    case 'init': return r.message;
    case 'dashboard': return `项目面板 ${r.url}\n按 Ctrl+C 停止服务`;
    case 'new': return `已在 ${r.worktree} 的 ${r.branch} 创建 ${r.dir}/change.md`;
    case 'archive': return `已归档到 ${r.dir}`;
    case 'gate': return `允许 ${r.file}（${r.floor}，${r.branch}）`;
    case 'check': return r.ok ? `检查通过，共 ${r.count} 个 change` : r.errors.join('\n');
    case 'verify': return r.runs.map((s) => `[${s.key}] ${s.command}（退出码 ${s.code}）\n${s.stdout}${s.stderr}`.trimEnd()).join('\n');
    case 'trace': return table(['AC', '任务', '测试', '验收证据'], r.rows.map((row) => [row.ac,
      row.tasks.map((t) => `${t.id} ${t.title}`).join('、'), row.tests.join('、'), row.evidence.map((e) => `${e['结论']} ${e['证据']}`).join('、')]));
    case 'status': return [
      `当前分支 ${r.workspace.branch}，工作区${r.workspace.dirty ? '有未提交改动' : '干净'}${r.main ? `，落后 ${r.main} ${r.workspace.behind} 个提交` : ''}`,
      table(['编号', '标题', '级别', '状态', '下一步', '分支 / PR'], r.changes.map((c) => [c.id, c.title, c.level, c.status, c.next, `${c.branch} ${c.pr ?? ''}`])),
      ...r.l0.map((b) => `L0 分支 ${b}`), ...r.prs.map((p) => `PR #${p.number} ${p.url}`),
      ...r.overlaps.map((o) => `重叠 ${o.changes.join(' / ')}：${[...o.paths, ...o.capabilities].join('、')}`),
      ...r.changes.filter((c) => c.pendingDependencies.length).map((c) => `${c.name} 等待 ${c.pendingDependencies.join('、')}`),
      ...r.changes.flatMap((c) => c.blockers.map((q) => `${c.name} 阻塞：${q}`)),
      ...r.blockingQuestions.map((q) => `产品阻塞：${q['问题']}`), ...r.warnings,
      `已完成能力：${r.completedCapabilities.join('、') || '无'}`, `产品下一项：${r.nextCapability?.capability ?? '无'}`,
    ].join('\n');
  }
}

const argv = process.argv.slice(2);
const json = argv.includes('--json');
try {
  const [name, ...rest] = argv.filter((v) => v !== '--json');
  if (!name || name === '--help' || name === 'help' || rest.includes('--help')) {
    console.log(json ? JSON.stringify({ usage }) : usage);
  } else {
    if (!Object.hasOwn(commands, name)) throw new CliError(`未知命令 ${name}\n${usage}`);
    const spec = commands[name];
    const { values, positionals } = args(rest, spec.options ?? {});
    if (positionals.length < (spec.min ?? 0) || positionals.length > (spec.max ?? 0)) throw new CliError(`用法：cawf ${name} ${spec.usage}`);
    const result = await run(name, positionals, values);
    console.log(json ? JSON.stringify(result) : render(name, result));
    if (result.ok === false) process.exitCode = 1;
  }
} catch (e) {
  const code = e instanceof CliError ? e.code : 1;
  if (json) console.log(JSON.stringify({ ok: false, code, error: e.message }));
  else console.error(e.message);
  process.exitCode = code;
}
