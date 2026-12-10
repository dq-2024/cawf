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

test('Codex 从子目录核对多文件补丁和重命名，验证失败只请求一次续轮', (t) => {
  const { file, init, run } = fixture(t);
  init('--with-codex');
  const { hooks } = JSON.parse(fs.readFileSync(file('.codex/hooks.json'), 'utf8'));
  const dir = file('docs');
  fs.mkdirSync(dir);
  function event(name, payload, code = 0) {
    const input = JSON.stringify({ hook_event_name: name, cwd: dir, ...payload });
    return run('sh', ['-c', hooks[name][0].hooks[0].command], { dir, input, code });
  }
  const patch = (body, code) => event('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n${body}\n*** End Patch` } }, code);
  patch('*** Add File: 有 空格.md\n+ok');
  patch('*** Add File: ok.md\n+x\n*** Delete File: ../src/x.js', 2);
  patch('*** Update File: ok.md\n*** Move to: ../.opencode/agents/reviewer.md\n@@\n-a\n+b', 2);
  patch('*** Unrecognized: x', 2);
  patch('*** Delete File: ../../outside.md', 2);
  const cfg = file('workflow.config.json');
  const config = JSON.parse(fs.readFileSync(cfg));
  assert.deepEqual(JSON.parse(event('Stop', {}).stdout), {});
  config.commands.quick = 'exit 3'; fs.writeFileSync(cfg, JSON.stringify(config));
  assert.equal(JSON.parse(event('Stop', {}).stdout).decision, 'block');
  assert.match(JSON.parse(event('Stop', { stop_hook_active: true }).stdout).systemMessage, /verify/);
  config.commands.quick = 'exit 0'; fs.writeFileSync(cfg, JSON.stringify(config));
  assert.deepEqual(JSON.parse(event('Stop', {}).stdout), {});
});

test('OpenCode V2 保留原权限，多资源任一越界即拒绝，空闲时反馈 quick 失败', async (t) => {
  const { file, cwd, init } = fixture(t);
  init('--with-opencode');
  const { register } = await import(pathToFileURL(file('.workflow/adapters/opencode/register.mjs')));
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
  assert.equal((await decision([])).effect, 'deny');
  idle({ data: { sessionID: 'test-session' } });
  assert.match((await failure).text, /cawf verify/);
});
