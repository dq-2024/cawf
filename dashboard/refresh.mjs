// 每次请求完成后才安排下一次，手动刷新与定时刷新共用同一个请求。
// 默认不自动刷新，用户在页面上选择间隔后才开始轮询。
export function refreshController(load, visible, clock = globalThis, initial = 0) {
  let seconds = initial;
  let timer;
  let pending;
  function schedule() {
    clock.clearTimeout(timer);
    if (!pending && seconds && visible()) timer = clock.setTimeout(refresh, seconds * 1000);
  }
  function refresh() {
    if (pending) return pending;
    clock.clearTimeout(timer);
    pending = Promise.resolve().then(load).finally(() => { pending = null; schedule(); });
    return pending;
  }
  return { refresh, interval(value) { seconds = value; schedule(); },
    visibility() { if (visible() && seconds) return refresh(); schedule(); } };
}
