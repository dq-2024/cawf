export const stages = ['准备中', '实现中', '审查与合并', '验收与归档'];

// 用登记的原因区分已阻塞、需决定和潜在重叠，不用风险级别代替紧急度。
export function priorities({ items, overlaps, project }, now = Date.now()) {
  const queue = [];
  for (const item of items) {
    if (item.blockers.length || item.dependencies.length || item.action.startsWith('已暂停')) {
      const reason = [...item.blockers, ...item.dependencies.map((id) => `等待变更 ${id}`)].join('；');
      queue.push({ type: '阻塞 / 等待', rank: 0, title: item.title, reason: reason || item.action, item: item.key, target: item.target });
    } else if (item.needsUser && !item.followUps?.length) {
      queue.push({ type: '待确认', rank: 1, title: item.title, reason: item.action, item: item.key, target: item.target });
    }
    for (const task of item.followUps ?? []) queue.push({ type: task.rank === 0 ? '验收阻塞' : '待验证', rank: task.rank,
      title: item.title, reason: task.action, item: item.key, target: task.target });
  }
  for (const d of project.decisions) {
    const doc = project.documents.find((doc) => (doc.id ?? doc.file) === d.target);
    queue.push({ type: d.blocking ? '阻塞问题' : '待确认', rank: d.blocking ? 0 : 1, title: d.text,
      reason: doc ? `${doc.file.split('/').at(-1)} · ${doc.source.split(' · ')[0]}` : '产品决策', doc: d.target, term: d.term });
  }
  for (const o of overlaps) queue.push({ type: '范围重叠', rank: 2, title: o.changes.join(' / '), reason: [...o.capabilities, ...o.paths].join('、'), item: o.changes[0] });
  // 已因阻塞或待确认列出的工作不再重复提示停滞；范围重叠只是提醒，不影响停滞提示。
  const flagged = new Set(queue.filter((q) => q.rank < 2).map((q) => q.item).filter(Boolean));
  for (const item of items.filter((i) => isStale(i, now) && !flagged.has(i.key))) {
    queue.push({ type: '停滞', rank: 2, tone: 'amber', title: item.title, reason: `${daysSince(item.updated, now)} 天没有更新 · ${item.action}`, item: item.key });
  }
  return queue.sort((a, b) => a.rank - b.rank);
}

export const STALE_DAYS = 7;
export const daysSince = (iso, now = Date.now()) => (iso ? Math.floor((now - Date.parse(iso)) / 86400000) : null);
/** 尚未进入验收与归档、且超过 STALE_DAYS 天没有更新的工作。 */
export const isStale = (item, now = Date.now()) => item.lane < 3 && (daysSince(item.updated, now) ?? 0) >= STALE_DAYS;

/** 进行中工作与已归档交付的记录，按时间倒序；同一天内保留记录表中的先后。 */
export function activity(items, recent = []) {
  const all = [...items.map((i) => [i, false]), ...recent.map((i) => [i, true])];
  return all.flatMap(([i, archived]) => (i.records || []).map((r, n) => ({ key: i.key, title: i.title, archived, n,
    time: r['时间'] || '', event: r['事件'], note: r['内容'] })))
    .filter((r) => r.event && r.time).sort((a, b) => {
      const epoch = (s) => Date.parse(s) || 0;
      return epoch(b.time) - epoch(a.time) || b.n - a.n;
    });
}

export function catalog(data) {
  const entries = data.project.documents.map((d) => ({ title: d.title, source: d.file, text: d.text,
    page: d.kind === '能力' ? 'specs' : 'product', params: { doc: d.id ?? d.file }, kind: d.kind }));
  for (const [page, items] of [['home', data.items], ['archive', data.recent]]) {
    for (const i of items) {
      const kind = page === 'home' ? '进行中' : '归档';
      const base = { title: i.title, page, kind, params: { item: i.key } };
      const summary = [i.key, i.branch, i.level, i.status, i.action, ...(i.capabilities || []), ...(i.paths || []),
        ...(i.blockers || []), ...(i.dependencies || []), ...Object.values(i.tests || {}).flat()].filter(Boolean).join('\n');
      entries.push({ ...base, source: i.dir || i.branch || i.key, text: summary });
      for (const f of i.files) entries.push({ ...base, title: `${i.title} · ${f.title}`, source: f.file,
        text: f.text || '', params: { item: i.key, file: f.file } });
    }
  }
  return entries;
}

export function lookup(entries, query, kind = '') {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const results = [];
  for (const e of entries) {
    if (kind && e.kind !== kind) continue;
    const heading = `${e.title} ${e.source}`.toLowerCase();
    const text = e.text.toLowerCase();
    if (!words.every((w) => heading.includes(w) || text.includes(w))) continue;
    const term = words.find((w) => text.includes(w));
    const index = term ? text.indexOf(term) : 0;
    const start = Math.max(0, index - 28);
    results.push({ ...e, snippet: (start ? '…' : '') + e.text.slice(start, index + 85).replace(/\s+/g, ' '), term,
      score: words.filter((w) => e.title.toLowerCase().includes(w)).length * 2 + words.filter((w) => heading.includes(w)).length });
  }
  return results.sort((a, b) => b.score - a.score);
}
