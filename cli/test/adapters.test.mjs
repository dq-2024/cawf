import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const cli = fileURLToPath(new URL('../../cawf', import.meta.url));
function fixture(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cawf adapters ')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  function run(program, argv, { input, code = 0, dir = cwd } = {}) {
    const r = spawnSync(program, argv, { cwd: dir, encoding: 'utf8', input,
      env: { ...process.env, GITHUB_HEAD_REF: '', GITHUB_REF_NAME: '' } });
    assert.equal(r.status, code, `${program} ${argv}\n${r.stdout}\n${r.stderr}`);
    return r;
  }
  const file = (rel) => path.join(cwd, rel);
  run('git', ['init', '-b', 'l0/fixture']);
  run('git', ['-c', 'user.name=测试', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '--allow-empty', '-m', '适配器测试基线']);
  return { cwd, run, file, init: (...flags) => run(cli, ['init', cwd, ...flags]) };
}

test('按需安装、保留已有 hooks、升级不重复注册或覆盖项目角色', (t) => {
  const { file, init, cwd, run } = fixture(t);
  init();
  assert.ok(!fs.existsSync(file('.codex')) && !fs.existsSync(file('.opencode')));
  fs.mkdirSync(file('.codex'));
  const group = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo custom' }] };
  fs.writeFileSync(file('.codex/hooks.json'), JSON.stringify({ description: '项目', hooks: { PreToolUse: [group] } }));
  init('--with-codex');
  assert.ok(!fs.existsSync(file('.opencode')));
  init('--with-opencode');
  init();
  const config = JSON.parse(fs.readFileSync(file('.codex/hooks.json'), 'utf8'));
  assert.equal(config.description, '项目');
  assert.deepEqual(config.hooks.PreToolUse[0], group);
  assert.equal(config.hooks.PreToolUse.length, 2);
  assert.equal(config.hooks.Stop.length, 1);
  for (const name of ['cawf-reviewer', 'cawf-test-first']) {
    assert.ok(fs.existsSync(file(`.codex/agents/${name}.toml`)));
    assert.ok(fs.existsSync(file(`.opencode/agents/${name}.md`)));
  }
  const role = file('.opencode/agents/cawf-reviewer.md');
  fs.writeFileSync(role, '项目原文');
  run(cli, ['init', cwd, '--with-opencode'], { code: 1 });
  assert.equal(fs.readFileSync(role, 'utf8'), '项目原文');
});

test('升级替换旧版 CAWF hook，拒绝自定义 CAWF hook、无效 JSON 和符号链接目标', (t) => {
  const { file, init, cwd, run } = fixture(t);
  init('--with-codex');
  const hooksFile = file('.codex/hooks.json');
  const cached = file('.workflow/adapters/codex/hooks.json');
  const current = JSON.parse(fs.readFileSync(cached, 'utf8'));
  const older = structuredClone(current);
  older.hooks.Stop[0].hooks[0].statusMessage = '旧版';
  fs.writeFileSync(cached, JSON.stringify(older));
  fs.writeFileSync(hooksFile, JSON.stringify(older));
  init();
  assert.deepEqual(JSON.parse(fs.readFileSync(hooksFile, 'utf8')).hooks, current.hooks);

  const custom = structuredClone(current);
  custom.hooks.Stop[0].hooks[0].statusMessage = '项目改过';
  fs.writeFileSync(hooksFile, JSON.stringify(custom));
  assert.match(run(cli, ['init', cwd], { code: 1 }).stderr, /已有自定义 CAWF Stop/);

  fs.writeFileSync(hooksFile, '{ // 注释');
  assert.match(run(cli, ['init', cwd], { code: 1 }).stderr, /hooks\.json 不是有效的 JSON/);

  fs.writeFileSync(hooksFile, JSON.stringify(current));
  fs.rmSync(file('.codex/agents'), { recursive: true });
  fs.symlinkSync(os.tmpdir(), file('.codex/agents'));
  assert.match(run(cli, ['init', cwd], { code: 1 }).stderr, /符号链接/);
});

test('Codex 从子目录核对多文件补丁和重命名，只在有编辑时验证，失败只请求一次续轮', (t) => {
  const { file, init, run } = fixture(t);
  init('--with-codex');
  const { hooks } = JSON.parse(fs.readFileSync(file('.codex/hooks.json'), 'utf8'));
  const dir = file('docs');
  fs.mkdirSync(dir);
  function event(name, payload, code = 0) {
    const input = JSON.stringify({ hook_event_name: name, cwd: dir, session_id: 's1', ...payload });
    return run('sh', ['-c', hooks[name][0].hooks[0].command], { dir, input, code });
  }
  const stop = (payload = {}) => JSON.parse(event('Stop', payload).stdout);
  const patch = (body, code) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n${body}\n*** End Patch` } }, code);
  const cfg = file('workflow.config.json');
  const config = JSON.parse(fs.readFileSync(cfg));
  config.commands.quick = 'exit 3'; fs.writeFileSync(cfg, JSON.stringify(config));
  assert.deepEqual(stop(), {});
  patch('*** Add File: ok.md\n+x\n*** Delete File: ../src/x.js', 2);
  patch('*** Update File: ok.md\n*** Move to: ../.opencode/agents/reviewer.md\n@@\n-a\n+b', 2);
  patch('*** Unrecognized: x', 2);
  patch('*** Delete File: ../../outside.md', 2);
  assert.deepEqual(stop(), {});
  patch('*** Add File: 有 空格.md\n+ok');
  assert.deepEqual(stop({ session_id: 's2' }), {});
  assert.equal(stop().decision, 'block');
  assert.match(stop({ stop_hook_active: true }).systemMessage, /verify/);
  assert.deepEqual(stop(), {});
  patch('*** Add File: 有 空格.md\n+ok');
  config.commands.quick = 'exit 0'; fs.writeFileSync(cfg, JSON.stringify(config));
  assert.deepEqual(stop(), {});

  const script = file('.workflow/adapters/codex/hook.mjs');
  fs.renameSync(script, `${script}.bak`);
  assert.match(patch('*** Add File: x.md\n+x', 2).stderr, /适配器脚本不在当前 worktree/);
  assert.match(stop({ stop_hook_active: true }).systemMessage, /快速验证未运行/);
});

test('L3 独立测试阶段跳过快速验证', (t) => {
  const { file, init, run } = fixture(t);
  init();
  const cfg = file('workflow.config.json');
  const config = JSON.parse(fs.readFileSync(cfg));
  config.commands.quick = 'exit 3'; fs.writeFileSync(cfg, JSON.stringify(config));
  run('git', ['switch', '-q', '-c', 'change/001-demo']);
  fs.mkdirSync(file('changes/001-demo'), { recursive: true });
  const change = (status) => fs.writeFileSync(file('changes/001-demo/change.md'),
    `---\nid: "001"\nslug: demo\nlevel: L3\nstatus: ${status}\n---\n# 001 — 示例\n`);
  const hooks = pathToFileURL(file('.workflow/cli/lib/client-hooks.mjs'));
  const quick = (code) => run('node', ['--input-type=module', '-e',
    `import { verifyQuick } from ${JSON.stringify(hooks.href)}; await verifyQuick(process.cwd());`], { code });
  change('approved');
  quick(0);
  change('in-progress');
  quick(1);
});

test('OpenCode V2 保留原权限，多资源任一越界即拒绝，空闲时反馈 quick 失败', async (t) => {
  const { file, cwd, init } = fixture(t);
  init('--with-opencode');
  const { default: plugin } = await import(pathToFileURL(file('.opencode/plugins/cawf/index.js')));
  assert.equal(plugin.id, 'cawf');
  const register = plugin.setup;
  const config = JSON.parse(fs.readFileSync(file('workflow.config.json')));
  config.commands.quick = 'exit 5';
  fs.writeFileSync(file('workflow.config.json'), JSON.stringify(config));
  let evaluate, idle, notify;
  const ready = new Promise((resolve) => { idle = resolve; });
  const failure = new Promise((resolve) => { notify = resolve; });
  const cleanup = await register({
    permission: { hook(name, handler) { assert.equal(name, 'evaluate'); evaluate = handler; } },
    session: { get: async () => ({ data: { location: { directory: cwd } } }), synthetic: notify },
    event: { async *subscribe() { yield await ready; } },
  });
  t.after(cleanup);
  async function decision(resources, effect = 'allow') {
    const event = { action: 'edit', effect, resources, sessionID: 'test-session' };
    await evaluate(event); return event;
  }
  assert.equal((await decision(['docs/x.md'], 'ask')).effect, 'ask');
  assert.equal((await decision(['docs/x.md'], 'deny')).effect, 'deny');
  assert.equal((await decision(['docs/x.md', 'src/x.js'])).effect, 'deny');
  assert.equal((await decision(['src/x.js'], 'ask')).effect, 'deny');
  assert.equal((await decision([])).effect, 'deny');
  const plan = path.join(os.homedir(), '.opencode', 'plan', 'x.md');
  assert.equal((await decision([plan])).effect, 'allow');
  assert.equal((await decision([plan, 'src/x.js'])).effect, 'deny');
  assert.equal((await decision([path.join(os.homedir(), '.opencode', 'other.md')])).effect, 'deny');
  idle({ data: { sessionID: 'test-session' } });
  assert.match((await failure).text, /cawf verify/);
});
