import { checkPaths, checkout, verifyQuick } from '../../cli/lib/client-hooks.mjs';

export async function register(ctx) {
  const pending = new Map();
  await ctx.permission.hook('evaluate', async (event) => {
    if (event.action !== 'edit' || event.effect === 'deny') return;
    try {
      const session = await ctx.session.get({ sessionID: event.sessionID });
      const cwd = (session.data ?? session).location.directory;
      const root = await checkout(cwd);
      await checkPaths(root, cwd, event.resources);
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
