import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPaths, checkout, verifyQuick } from '../../cli/lib/client-hooks.mjs';

// 内置 plan agent 只能写这个目录，它不属于项目仓库。
function planDirs() {
  const dir = path.join(os.homedir(), '.opencode', 'plan');
  const real = fs.existsSync(dir) ? fs.realpathSync(dir) : dir;
  return [...new Set([dir, real])];
}

const inside = (dir, file) => {
  const rel = path.relative(dir, file);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

export async function register(ctx) {
  const pending = new Map();
  await ctx.permission.hook('evaluate', async (event) => {
    if (event.action !== 'edit' || event.effect === 'deny') return;
    try {
      const session = await ctx.session.get({ sessionID: event.sessionID });
      const cwd = (session.data ?? session).location.directory;
      const plans = planDirs();
      const isPlan = (f) => typeof f === 'string' && plans.some((d) => inside(d, path.resolve(cwd, f)));
      const files = Array.isArray(event.resources) ? event.resources.filter((f) => !isPlan(f)) : event.resources;
      if (event.resources?.length && !files.length) return;
      const root = await checkout(cwd);
      await checkPaths(root, cwd, files);
      pending.set(event.sessionID, root);
    } catch (e) {
      event.effect = 'deny';
      event.message = e.message;
    }
  });

  const controller = new AbortController();
  async function onIdle() {
    for await (const event of ctx.event.subscribe({ types: ['session.idle'], signal: controller.signal })) {
      const { sessionID } = event.data;
      const root = pending.get(sessionID);
      if (!root) continue;
      pending.delete(sessionID);
      try { await verifyQuick(root); }
      catch (e) {
        try { await ctx.session.synthetic({ sessionID, text: e.message }); }
        catch (deliveryError) { console.error('CAWF 验证结果未送达', deliveryError.message); }
      }
    }
  }
  void onIdle().catch((e) => { if (!controller.signal.aborted) console.error('CAWF 会话事件出错', e); });
  return () => controller.abort();
}
