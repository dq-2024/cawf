// 由 install.sh 调用。先核对两个客户端的全部目标，再发布文件；旧安装副本供升级比对。
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

function install(source, dest, selected) {
  const writes = new Map();
  const retained = new Map();
  function read(file) {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return null;
    if (!stat.isFile()) throw new Error(`目标必须是常规文件 ${file}`);
    return fs.readFileSync(file, 'utf8');
  }
  function target(rel) {
    let file = dest;
    for (const part of rel.split('/')) {
      file = path.join(file, part);
      if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`适配器目标是符号链接 ${file}`);
    }
    return file;
  }
  for (const client of ['codex', 'opencode']) {
    const prefix = `.workflow/adapters/${client}`;
    const enabled = selected.includes(client) || fs.existsSync(target(`${prefix}/enabled`));
    if (!enabled) continue;
    const templates = path.join(source, 'adapters', client);
    if (!fs.existsSync(templates)) {
      if (selected.includes(client)) throw new Error(`安装源缺少 ${client} 适配器，请使用完整脚手架`);
      continue;
    }
    const roles = ['cawf-reviewer', 'cawf-test-first'].map((name) => `agents/${name}.${client === 'codex' ? 'toml' : 'md'}`);
    const files = client === 'codex' ? [...roles, 'hook.mjs', 'hooks.json'] : [...roles, 'register.mjs', 'index.js'];
    for (const rel of files) {
      const next = fs.readFileSync(path.join(templates, rel), 'utf8');
      const cached = target(`${prefix}/${rel}`);
      const old = read(cached);
      if (next !== old) retained.set(cached, next);
      if (rel.endsWith('.mjs')) continue;
      const output = target(`.${client}/${rel === 'index.js' ? 'plugins/cawf/index.js' : rel}`);
      const current = read(output);
      if (rel === 'hooks.json') {
        let config;
        try { config = JSON.parse(current ?? '{}'); } catch (e) { throw new Error(`${output} 不是有效的 JSON：${e.message}`); }
        if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error(`无法合并 ${output}`);
        config.hooks ??= {};
        if (typeof config.hooks !== 'object' || Array.isArray(config.hooks)) throw new Error(`无效的 hooks 配置 ${output}`);
        let changed = false;
        const previous = JSON.parse(old ?? '{}').hooks ?? {};
        for (const [event, [group]] of Object.entries(JSON.parse(next).hooks)) {
          const groups = config.hooks[event] ??= [];
          if (!Array.isArray(groups)) throw new Error(`无效的 ${event} 配置 ${output}`);
          if (groups.some((g) => isDeepStrictEqual(g, group))) continue;
          const index = groups.findIndex((g) => previous[event]?.some((v) => isDeepStrictEqual(g, v)));
          if (index >= 0) groups[index] = group;
          else if (groups.some((g) => g.hooks?.some((h) => h.command?.includes('/.workflow/adapters/codex/hook.mjs')))) throw new Error(`已有自定义 CAWF ${event}，请先核对 ${output}`);
          else groups.push(group);
          changed = true;
        }
        if (changed) writes.set(output, JSON.stringify(config, null, 2) + '\n');
      } else if (current !== next) {
        if (current !== null && current !== old) throw new Error(`同名文件已有项目内容 ${output}`);
        writes.set(output, next);
      }
    }
    const marker = target(`${prefix}/enabled`);
    if (read(marker) === null) retained.set(marker, 'cawf\n');
  }
  for (const [file, text] of [...writes, ...retained]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temp, text, { flag: 'wx', mode: fs.statSync(file, { throwIfNoEntry: false })?.mode });
      fs.renameSync(temp, file);
    } finally { fs.rmSync(temp, { force: true }); }
  }
}

try { install(process.argv[2], process.argv[3], process.argv.slice(4)); }
catch (e) { console.error(`适配器安装失败：${e.message}`); process.exitCode = 1; }
