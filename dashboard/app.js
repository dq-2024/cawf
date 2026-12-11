import { refreshController } from './refresh.mjs';
import { activity, catalog, daysSince, isStale, lookup, priorities, stages } from './catalog.mjs';
import { comparisonFile, el, highlighted, reader } from './reader.mjs';

const $ = (id) => document.getElementById(id);
const pages = {
  home: ['工作台', '待处理事项、产品进度与进行中的工作'],
  product: ['产品与决策', '产品范围、需求排期与决策依据'],
  specs: ['能力规格', '当前生效的行为与关联变更'],
  archive: ['交付归档', '已归档变更的范围、验收证据和审批记录'],
  search: ['全局搜索', '工作记录、产品资料、能力规格和历史交付'],
};
const ago = (iso) => {
  const d = daysSince(iso);
  return d == null ? '' : d <= 0 ? '今天更新' : d === 1 ? '昨天更新' : `${d} 天前更新`;
};
const icons = {
  pulse: 'M2 12h5l3-8 4 15 3-9 2 2h3', book: 'M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15',
  layers: 'm3 7 9-5 9 5-9 5z M3 12l9 5 9-5 M3 17l9 5 9-5', archive: 'M3 4h18v5H3z M5 9v11h14V9 M9 13h6',
  search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0', refresh: 'M20 7v5h-5 M4 17v-5h5 M19 10a7 7 0 0 0-12-5 M5 14a7 7 0 0 0 12 5',
};
for (const span of document.querySelectorAll('[data-icon]')) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', icons[span.dataset.icon]); svg.append(path); span.append(svg);
}

let data, entries = [], queue = [], lastPage = '', detailKey = '', trigger;
let backgroundRoute, backgroundData;
const localVersions = new Map();
let queryOrigin = '#/home';
const drawer = $('drawer');
const readRoute = () => {
  const [slug, query] = location.hash.slice(1).split('?');
  const page = slug?.replace(/^\//, '');
  return { page: Object.hasOwn(pages, page) ? page : 'home', params: new URLSearchParams(query) };
};
function url(page, params = {}) {
  const p = new URLSearchParams(params);
  for (const [k, v] of [...p]) if (!v) p.delete(k);
  return `#/${page}${p.size ? '?' + p : ''}`;
}
function current(overrides) {
  const { page, params } = readRoute();
  return url(page, { ...Object.fromEntries(params), ...overrides });
}
function link(text, href, cls) {
  const a = el('a', text, cls); a.href = href; return a;
}
function detailLink(text, params, cls) {
  return link(text, current({ item: '', doc: '', file: '', tab: '', term: '', record: '', ...params }), cls);
}
function external(text, href) {
  if (!/^https?:\/\//i.test(href || '')) return el('span', text);
  const a = link(text, href, 'external'); a.target = '_blank'; a.rel = 'noreferrer'; return a;
}
function box(title, caption, cls = '') {
  const node = el('section', null, 'panel ' + cls);
  const head = el('header', null, 'panel-head'); head.append(el('h2', title));
  if (caption) head.append(el('small', caption)); node.append(head); return node;
}
function quiet(text) { return el('p', text, 'empty'); }
function tag(text, cls = '') { return el('span', text, 'tag ' + cls); }
function row(main, sub, href) {
  const a = link('', href, 'result-row'); const content = el('div');
  content.append(el('strong', main), el('small', sub)); a.append(content, el('span', '↗', 'arrow')); return a;
}
function filters(options, param) {
  const group = el('div', null, 'filters');
  const value = readRoute().params.get(param) || '';
  for (const [id, label] of options) {
    const a = link(label, current({ [param]: id }), id === value ? 'active' : '');
    if (id === value) a.setAttribute('aria-current', 'true'); group.append(a);
  }
  return group;
}
function workCard(item) {
  const a = detailLink('', { item: item.key, ...item.target }, `work-card color-${item.lane}`);
  const meta = el('div', null, 'between'); meta.append(el('code', item.level === 'L0' ? '轻量分支' : '#' + item.key.split('-')[0]), tag(item.level));
  a.append(meta, el('h3', item.title), el('p', item.action));
  if (item.blockers.length || item.dependencies.length) a.append(el('small', '● ' + (item.blockers[0] || '等待 ' + item.dependencies.join('、')), 'red'));
  const foot = el('div', null, 'card-foot');
  if (item.tasks.length) {
    const done = item.tasks.filter((t) => t.done).length;
    foot.append(el('small', `任务 ${done}/${item.tasks.length}`));
    const p = el('progress'); p.value = done; p.max = item.tasks.length; p.setAttribute('aria-label', '完成任务数'); a.append(p);
  }
  if (item.updated) foot.append(el('small', ago(item.updated), isStale(item) ? 'stale' : ''));
  if (foot.children.length) a.append(foot);
  return a;
}
function roadmapBand() {
  const caps = data.roadmap || [];
  const panel = box('产品进度', caps.length ? `${caps.filter((c) => c.state === 'done').length} / ${caps.length} 项能力已交付` : '', 'roadmap');
  if (!caps.length) { panel.append(quiet('PRD 中还没有能力清单。排期后这里会按顺序显示每项能力的交付状态。')); return panel; }
  const bar = el('div', null, 'roadmap-bar'); bar.setAttribute('role', 'list');
  for (const c of caps) {
    const target = c.active[0] ? { item: c.active[0].key } : { doc: c.spec || 'product/prd.md' };
    const a = detailLink('', target, `cap ${c.state}`); a.setAttribute('role', 'listitem');
    // 卡片按 PRD 顺序排列，不再重复显示顺序号，避免与变更编号混淆。
    const label = { done: '已交付', active: `进行中 · ${c.active.map((w) => w.key.split('-')[0]).join('、')}`, todo: '未开始' }[c.state];
    a.append(el('span', null, 'cap-mark'), el('strong', c.label), el('small', label));
    a.title = `${c.capability}${c.level ? ' · 预估 ' + c.level : ''}`;
    bar.append(a);
  }
  panel.append(bar);
  return panel;
}

function productWorkPanel() {
  const documents = data.project.documents;
  const tracked = documents.filter((d) => d.pages || d.questionDocs);
  const panel = box('需求与原型', tracked.length ? `${tracked.length} 份文档` : '暂无记录');
  if (!tracked.length) return panel;
  const list = el('div', null, 'roadmap-bar');
  for (const d of tracked) {
    const summary = [d.baseline ? '基线' : d.source.split(' · ')[0]];
    if (d.pages) {
      const pending = d.pages.filter((p) => p.needsUser).length;
      summary.push(d.pages.length ? `${d.pages.length} 页` : '页面未记录');
      if (pending) summary.push(`${pending} 待确认`);
    } else {
      const lists = documents.filter((q) => d.questionDocs.includes(q.id));
      const blockers = new Set(lists.flatMap((q) => q.blockers));
      summary.push(d.version, d.status);
      if (blockers.size) summary.push(`${blockers.size} 个阻塞`);
    }
    const card = detailLink('', { doc: d.id, tab: d.preview && !d.comparison ? 'preview' : 'diff' }, 'cap');
    const assets = d.assets ?? [];
    const files = assets.length ? assets.map((file) => file.split('/').at(-1)) : d.filenames ?? [];
    const filenames = files.length ? files.slice(0, 3).join('、') + (files.length > 3 ? ' 等' : '') : d.file.split('/').at(-1);
    const summaryText = d.summary || d.title || filenames;
    let headline = d.changeSummary || summaryText;
    if (d.changeSummary === '新增文档') headline = `新增 · ${summaryText}`;
    else if (assets.length && !d.changeSummary) headline = `原型变更 · ${filenames}`;
    const label = [filenames, ...summary].filter(Boolean).join(' · ');
    card.append(el('strong', headline), el('small', label));
    card.title = `${headline}\n${label}`;
    list.append(card);
  }
  panel.append(list);
  return panel;
}

function home(params) {
  const view = $('view');
  const metrics = el('div', null, 'metrics');
  const blocked = queue.filter((q) => q.rank === 0).length, decisions = queue.filter((q) => q.rank === 1).length;
  const stale = data.items.filter((i) => isStale(i)).length;
  for (const [title, n, unit, tone] of [['阻塞与等待', blocked, '条待解除', 'red'], ['待你确认', decisions, '项决策或签收', 'amber'],
    ['进行中', data.items.length, stale ? `其中 ${stale} 项停滞` : '个变更或轻量分支', 'mint'], ['打开的 PR', data.prState === '已同步' ? data.prs.length : '—', data.prState === '已同步' ? '来自 GitHub' : '离线，未读取', 'blue']]) {
    const metric = el('div', null, `metric ${tone}`); metric.append(el('small', title), el('strong', n), el('span', unit)); metrics.append(metric);
  }
  view.append(metrics, roadmapBand());
  const split = el('div', null, 'split');
  const inbox = box('优先处理', queue.length ? `${queue.length} 条` : '', 'inbox');
  if (!queue.length) inbox.append(quiet('当前没有阻塞、待确认或停滞的事项。'));
  for (const q of queue) {
    const reviewDoc = data.project.documents.find((d) => d.id === q.doc);
    const a = detailLink('', q.item ? { item: q.item, ...q.target } : { doc: q.doc, term: q.term || '', tab: reviewDoc?.pages || reviewDoc?.questionDocs ? 'diff' : '' }, 'inbox-row');
    const text = el('div'); text.append(el('strong', q.title), el('small', q.reason));
    a.append(tag(q.type, q.tone || ['red', 'amber', 'blue'][q.rank]), text, el('span', '›', 'arrow')); inbox.append(a);
  }
  const events = activity(data.items, data.recent);
  const feed = box('最近动态', '进行中与已归档', 'feed');
  for (const event of events.slice(0, 8)) {
    const a = detailLink('', { item: event.key, tab: 'records' }, 'event');
    const body = el('div'); body.append(el('strong', event.event), el('small', event.title));
    a.append(el('time', event.time), body);
    if (event.archived) a.append(tag('已归档'));
    feed.append(a);
  }
  if (!events.length) feed.append(quiet('还没有带时间的节点记录。'));
  split.append(inbox, feed); view.append(split, productWorkPanel());
  const panel = box('工作看板', '按当前阶段归类');
  const nav = filters([['', '全部'], ...stages.map((s, i) => [String(i), `${s} ${data.items.filter((v) => v.lane === i).length}`])], 'stage'); panel.append(nav);
  const lanes = el('div', null, 'lanes');
  for (const [i, name] of stages.entries()) {
    if (params.has('stage') && params.get('stage') !== String(i)) continue;
    const lane = el('section', null, `lane color-${i}`); const items = data.items.filter((v) => v.lane === i);
    const heading = el('div', null, 'between'); heading.append(el('h3', name), el('code', items.length)); lane.append(heading);
    for (const item of items) lane.append(workCard(item));
    if (!items.length) lane.append(quiet('暂无工作')); lanes.append(lane);
  }
  panel.append(lanes); view.append(panel);
  const meta = el('div', null, 'workspace-info'); const w = data.workspace;
  meta.append(el('span', '工作区'), el('code', w.branch || '尚无 Git 分支'));
  if (w.branch) meta.append(el('span', w.dirty ? '有未提交改动' : '工作区干净'));
  if (w.behind) meta.append(el('span', `落后主线 ${w.behind} 个提交`));
  view.append(meta);
  if (data.prs.length) {
    const prs = box('打开的 PR', `${data.prs.length} 项`);
    for (const p of data.prs) prs.append(external(`#${p.number} · ${p.headRefName} ↗`, p.url)); view.append(prs);
  }
}

function collection(page, params) {
  const docs = data.project.documents.filter((d) => (d.kind === '能力') === (page === 'specs'));
  const panel = box(pages[page][0], `${page === 'archive' ? data.recent.length : docs.length} 条记录`);
  $('view').append(panel);
  if (page === 'archive') {
    if (!data.recent.length) panel.append(quiet('尚无已归档的交付。合并但未签收的工作仍在工作台。'));
    for (const item of data.recent) {
      const time = item.records?.at(-1)?.['时间'];
      panel.append(row(item.title, [item.key, item.level, time, ...item.capabilities].filter(Boolean).join(' · '), current({ item: item.key })));
    }
    return;
  }
  if (page === 'product') panel.append(filters([['', '全部'], ...[...new Set(docs.map((d) => d.kind))].map((k) => [k, k])], 'kind'));
  const list = el('div', null, 'doc-grid'); panel.append(list);
  for (const d of docs.filter((d) => !params.has('kind') || params.get('kind') === d.kind)) {
    const a = detailLink('', { doc: d.id ?? d.file }, 'doc-card');
    const snippet = d.text.split('\n').find((line) => line.trim() && !/^[#|\-`]/.test(line.trim()));
    a.append(el('small', d.kind + ' / ' + d.source.split(' · ')[0]), el('h3', d.title), el('p', snippet || '查看章节、内容及关联记录'), el('code', d.file.split('/').at(-1))); list.append(a);
  }
  if (!list.children.length) list.append(quiet('当前分类暂无资料。'));
  if (page === 'product' && data.roadmap?.length) {
    const plan = box('能力排期', '来自 PRD');
    const state = { done: '已交付', active: '进行中', todo: '未开始' };
    for (const c of data.roadmap) {
      const work = c.active.map((w) => `#${w.key.split('-')[0]} ${w.action}`).join('；');
      const sub = [`顺序 ${c.order || '未定'}`, c.capability, c.level && `预估 ${c.level}`, work || (c.spec ? '已有规格' : '未建立规格')].filter(Boolean).join(' · ');
      const r = row(c.label, sub, current({ item: c.active[0]?.key || '', doc: c.active[0] ? '' : c.spec || 'product/prd.md' }));
      r.prepend(tag(state[c.state], c.state === 'active' ? 'mint' : c.state === 'done' ? 'blue' : ''));
      plan.append(r);
    }
    $('view').append(plan);
  }
}

function results(params) {
  const q = params.get('q') || '';
  const all = lookup(entries, q), kind = params.get('kind'); const matches = all.filter((r) => !kind || kind === r.kind);
  const panel = box('搜索结果', `${matches.length} 处匹配`); $('view').append(panel);
  const kinds = [...new Set(all.map((r) => r.kind))];
  panel.append(filters([['', '全部'], ...kinds.map((k) => [k, k])], 'kind'));
  if (!matches.length) panel.append(quiet(q ? `没有找到“${q}”，可缩短关键词或更换分类。` : '输入项目术语、变更编号、任务或验收证据。'));
  for (const hit of matches) {
    const a = detailLink('', { ...hit.params, term: hit.term }, 'search-result');
    const title = el('h3'); highlighted(title, hit.title, q); const snippet = el('p'); highlighted(snippet, hit.snippet, hit.term);
    a.append(tag(hit.kind), title, snippet, el('code', hit.source)); panel.append(a);
  }
}

// 每条 AC 一行：任务、自动化测试、审查覆盖、验收结论，空缺一目了然。
function evidenceMatrix(item) {
  const wrap = el('div', null, 'matrix-wrap');
  if (!item.criteria?.length) { wrap.append(quiet('这项工作没有编号的验收标准。')); return wrap; }
  const table = el('table', null, 'matrix');
  const head = el('tr'); for (const h of ['AC', '任务', '测试', '审查', '验收']) head.append(el('th', h));
  table.append(head);
  const cell = (ok, label, detail) => {
    const td = el('td'); const dot = el('span', null, `pip ${ok}`); td.append(dot, el('span', label));
    if (detail) td.title = detail; return td;
  };
  for (const ac of item.criteria) {
    const tasks = item.tasks.filter((t) => t.acs.includes(ac));
    const tests = item.tests?.[ac] || [];
    const reviews = item.coverage.filter((r) => r.AC === ac).map((r) => r['对应测试或检查']).filter(Boolean);
    const ev = item.evidence.filter((r) => r.AC === ac);
    const tr = el('tr'); tr.append(el('th', ac));
    const doneTasks = tasks.filter((t) => t.done).length;
    tr.append(cell(!tasks.length ? 'miss' : doneTasks === tasks.length ? 'ok' : 'part', tasks.length ? `${doneTasks}/${tasks.length}` : '无', tasks.map((t) => `${t.id} ${t.title}`).join('\n')));
    tr.append(cell(tests.length ? 'ok' : 'miss', tests.length ? `${tests.length} 处` : '无', tests.join('\n')));
    tr.append(cell(reviews.length ? 'ok' : 'none', reviews.length ? '已覆盖' : '—', reviews.join('\n')));
    const passed = ev.some((r) => r['结论'] === '通过');
    tr.append(cell(passed ? 'ok' : ev.length ? 'part' : 'none', ev[0]?.['结论'] || '—', ev.map((r) => r['证据']).join('\n')));
    table.append(tr);
  }
  const legend = el('p', null, 'legend');
  for (const [k, t] of [['ok', '齐全'], ['part', '部分'], ['miss', '缺失'], ['none', '尚未进行']]) legend.append(el('span', null, `pip ${k}`), el('span', t));
  const scroller = el('div', null, 'table-scroll'); scroller.append(table);
  wrap.append(scroller, legend);
  return wrap;
}

function renderView() {
  if (!data) return;
  const { page, params } = readRoute();
  const filters = new URLSearchParams(params);
  for (const key of ['item', 'doc', 'file', 'term', 'tab', 'record']) filters.delete(key);
  const route = url(page, filters);
  if (backgroundData === data && backgroundRoute === route) { showDetail(params); return; }
  const [title, subtitle] = pages[page];
  document.title = `${title} · ${data.project.name}`;
  $('project').textContent = data.project.name;
  $('title').textContent = title; $('subtitle').textContent = subtitle;
  $('view').setAttribute('aria-label', title); $('view').replaceChildren();
  $('query').value = page === 'search' ? params.get('q') || '' : '';
  for (const a of document.querySelectorAll('[data-page]')) {
    if (a.dataset.page === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (page === 'home') home(params); else if (page === 'search') results(params); else collection(page, params);
  if (lastPage !== page) window.scrollTo(0, 0);
  lastPage = page;
  backgroundData = data; backgroundRoute = route;
  showDetail(params);
}

function documentDiff(doc, term) {
  const panel = el('section');
  const cmp = doc.comparison;
  const previous = localVersions.get(doc.id);
  const to = cmp?.to || `${doc.source} · 当前工作区`;
  const hasDocument = doc.file !== 'prototype/' || cmp?.removed;
  if (hasDocument) {
    const control = el('label', '选择本机旧版文件 ', 'compare-input');
    const input = el('input'); input.type = 'file'; input.accept = '.md,.txt,text/plain,text/markdown';
    control.append(input); panel.append(control);
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      try {
        const text = await file.text();
        localVersions.set(doc.id, { name: file.name, text }); renderView();
      } catch { panel.append(quiet('旧版文件读取失败，请重新选择。')); }
    };
  }
  if (previous) {
    const clear = el('button', '清除本机旧版'); clear.onclick = () => { localVersions.delete(doc.id); renderView(); }; panel.append(clear);
  }
  if (!previous && !cmp) {
    panel.append(quiet('当前快照没有可用的历史版本。选择旧版文件后，可与当前正文逐行核对。')); return panel;
  }
  if (hasDocument) {
    panel.append(el('p', `${previous ? `本机文件 ${previous.name}` : cmp.from} → ${to}`, 'source'));
    panel.append(comparisonFile({ file: cmp?.removed || doc.file, before: previous ? previous.text : cmp.before, after: cmp?.removed ? null : doc.text }));
  }
  if (cmp?.assets?.length) {
    panel.append(el('p', `${cmp.from} → ${to} · 原型文件`, 'source'));
    for (const asset of cmp.assets) panel.append(comparisonFile(asset));
  }
  if (term) panel.append(detailLink(`在正文定位「${term}」`, { doc: doc.id, tab: 'text', term }, 'related'));
  return panel;
}

function prototypePreview(doc) {
  const panel = el('section', null, 'prototype-preview');
  const select = el('select'); select.setAttribute('aria-label', '选择原型页面');
  const frame = el('iframe'); frame.title = `${doc.title} · 原型预览`;
  frame.setAttribute('sandbox', 'allow-scripts'); frame.referrerPolicy = 'no-referrer';
  for (const page of doc.preview.pages) {
    const option = el('option', page.title);
    option.value = doc.preview.base + page.file.split('/').map(encodeURIComponent).join('/') + (page.hash ? '#' + encodeURIComponent(page.hash) : '');
    select.append(option);
  }
  select.onchange = () => { frame.src = select.value; };
  frame.src = select.value;
  panel.append(select, frame); return panel;
}

function showDetail(params) {
  const file = params.get('doc'), key = params.get('item');
  if (!file && !key) { if (drawer.open) drawer.close(); detailKey = ''; return; }
  const pane = $('detail'); const doc = data.project.documents.find((d) => (d.id ?? d.file) === file)
    ?? data.project.documents.find((d) => d.file === file);
  const item = [...data.items, ...data.recent].find((i) => i.key === key);
  const tab = params.get('file') ? 'files' : params.get('tab') || 'summary';
  const identity = [file, key, tab, params.get('file'), params.get('term'), params.get('record')].join('|');
  const same = identity === detailKey, scroll = pane.scrollTop; detailKey = identity;
  const expanded = new Set(same ? [...pane.querySelectorAll('details[open] > summary')].map((s) => s.textContent) : []);
  pane.replaceChildren();
  function section(title, text) { if (text) pane.append(el('h3', title, 'section-title'), el('p', text, 'multiline')); }
  function related(title, relatedItems) {
    if (!relatedItems.length) return;
    pane.append(el('h3', title, 'section-title'));
    for (const r of relatedItems) pane.append(detailLink(r.title, r.key ? { item: r.key } : { doc: r.id ?? r.file }, 'related'));
  }
  function read(text, source) {
    return reader(text, { term: params.get('term'), resolveLink: (ref) => {
      const paths = [ref.split('#')[0]];
      try { paths.push(decodeURIComponent(new URL(ref, `http://docs/${source}`).pathname.slice(1))); } catch { return null; }
      const linked = data.project.documents.find((d) => paths.includes(d.file) && (doc?.questionDocs?.includes(d.id) || d.sources?.some((s) => doc?.sources?.includes(s))));
      const hit = linked ? { params: { doc: linked.id } } : entries.find((e) => paths.includes(e.source));
      return hit ? current({ item: '', doc: '', tab: '', file: '', term: '', ...hit.params }) : null;
    } });
  }
  $('detail-kind').textContent = doc ? `${doc.kind} / 阅读` : [item?.level, item?.key].filter(Boolean).join(' / ');
  $('detail-title').textContent = doc?.title || item?.title || '当前快照中未找到记录';
  if (doc) {
    if (doc.pages || doc.questionDocs) {
      const nav = el('nav', null, 'detail-tabs'); nav.setAttribute('aria-label', '文档视图');
      const tabs = [['diff', '版本差异'], ['text', '当前正文']];
      if (doc.preview) tabs.unshift(['preview', '预览原型']);
      for (const [id, label] of tabs) {
        nav.append(link(label, current({ tab: id }), (tab === 'summary' ? 'text' : tab) === id ? 'active' : ''));
      }
      pane.append(nav);
    }
    if (tab === 'preview' && doc.preview) pane.append(prototypePreview(doc));
    else if (tab === 'diff' && (doc.pages || doc.questionDocs)) pane.append(documentDiff(doc, params.get('term')));
    else {
      pane.append(el('code', `${doc.sources?.join('、') ?? doc.source} · ${doc.file}`, 'source'));
      if (doc.assets?.length) section('变更的原型文件', doc.assets.join('\n'));
      if (doc.questionDocs) related('对应问题', data.project.documents.filter((d) => doc.questionDocs.includes(d.id)).map((d) => ({ ...d, title: `${d.title} · ${d.source}` })));
      if (doc.id && !doc.baseline) related('默认分支基线', data.project.documents.filter((d) => d.baseline && d.file === doc.file));
      if (doc.changes?.length) related('关联变更', [...data.items, ...data.recent].filter((i) => doc.changes.includes(i.key)));
      pane.append(read(doc.text, doc.file));
      const cap = doc.kind === '能力' ? doc.file.split('/')[1] : null;
      if (cap) related('关联工作与交付', [...data.items, ...data.recent].filter((i) => i.capabilities?.includes(cap)));
    }
  } else if (item) {
    const nav = el('nav', null, 'detail-tabs'); nav.setAttribute('aria-label', '变更详情');
    for (const [id, label] of [['summary','概览'],['evidence','任务与证据'],['records','节点记录'],['files','原始资料']]) {
      const a = link(label, current({ tab: id, file: '', term: '', record: '' }), tab === id ? 'active' : ''); nav.append(a);
    }
    pane.append(nav);
    if (tab === 'files') {
      const f = item.files.find((v) => v.file === params.get('file')) || item.files[0];
      for (const entry of item.files) pane.append(link(entry.title, current({ file: entry.file, term: '' }), `related${entry === f ? ' selected' : ''}`));
      if (f) pane.append(el('code', f.file, 'source'), read(f.text, f.file)); else pane.append(quiet('此项工作没有独立的变更文档。'));
    } else if (tab === 'records') {
      for (const [index, r] of [...(item.records ?? []).entries()].reverse()) {
        const selected = params.get('record') === String(index);
        const block = el('div', null, 'record'); block.append(el('small', r['时间']), el(selected ? 'mark' : 'strong', r['事件']), el('p', r['内容'])); pane.append(block);
      }
      if (!item.records?.length) pane.append(quiet('尚无节点或批准记录。'));
    } else if (tab === 'evidence') {
      pane.append(evidenceMatrix(item));
      if (item.tasks.length) {
        pane.append(el('h3', '任务', 'section-title'));
        const list = el('ul', null, 'task-list');
        for (const t of item.tasks) {
          const li = el('li', null, t.done ? 'done' : ''); li.append(el('span', null, 'check'));
          const body = el('div'); body.append(el('strong', `${t.id} ${t.title}`), el('small', [t.acs.join('、'), t.verify].filter(Boolean).join(' · ')));
          li.append(body); list.append(li);
        }
        pane.append(list);
      }
      if (item.criteriaText) { pane.append(el('h3', '验收标准原文', 'section-title'), read(item.criteriaText, `${item.dir}/change.md`)); }
    } else {
      const alerts = [
        ...item.blockers.map((b) => ['red', '阻塞', b]),
        ...item.dependencies.map((id) => ['amber', '等待依赖', `需要变更 ${id} 先合并`]),
        ...data.overlaps.filter((o) => o.changes.includes(item.key)).map((o) => ['blue', '范围重叠', `${o.changes.filter((k) => k !== item.key).join('、')} · ${[...o.capabilities, ...o.paths].join('、')}`]),
      ];
      if (isStale(item)) alerts.push(['amber', '停滞', `${daysSince(item.updated)} 天没有更新`]);
      for (const [tone, label, text] of alerts) {
        const box = el('div', null, `callout ${tone}`); box.append(el('strong', label), el('span', text)); pane.append(box);
      }
      const facts = el('dl', null, 'facts');
      const done = item.tasks.filter((t) => t.done).length;
      for (const [k, v] of [['当前节点', item.action], ['任务', item.tasks.length ? `${done} / ${item.tasks.length} 完成` : ''],
        ['最后更新', item.updated ? `${new Date(item.updated).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })} · ${ago(item.updated)}` : ''],
        ['分支', item.branch], ['位置', [item.source, item.dir].filter(Boolean).join(' · ')]]) {
        if (v) facts.append(el('dt', k), el('dd', v));
      }
      pane.append(facts);
      if (item.pr) pane.append(external('查看关联 PR ↗', item.pr));
      // 背景、范围、风险是 change.md 中的 Markdown 片段，按正文渲染。
      for (const [title, text] of [['背景', item.background], ['范围', item.scope], ['风险与回滚', item.risk]]) {
        if (text) pane.append(el('h3', title, 'section-title'), read(text, `${item.dir}/change.md`));
      }
      section('影响路径', item.paths?.join('\n'));
      related('相关能力规格', data.project.documents.filter((d) => d.kind === '能力' && item.capabilities?.includes(d.file.split('/')[1])));
    }
  } else pane.append(quiet('记录可能已移动或不在本地引用中。'));
  if (!drawer.open) drawer.showModal();
  for (const d of pane.querySelectorAll('details')) if (expanded.has(d.querySelector('summary')?.textContent)) d.open = true;
  pane.scrollTop = same ? scroll : 0;
  if (!same && (params.get('term') || params.has('record'))) pane.querySelector('mark')?.scrollIntoView({ block: 'center' });
}

function closeDetail() { location.hash = current({ item: '', doc: '', file: '', term: '', tab: '', record: '' }); }
$('close').onclick = closeDetail;
drawer.oncancel = (e) => { e.preventDefault(); closeDetail(); };
drawer.onclick = (e) => {
  if (e.target !== drawer) return;
  const { left, right, top, bottom } = drawer.getBoundingClientRect();
  if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) closeDetail();
};
drawer.onclose = () => {
  const a = [...$('view').querySelectorAll('a')].find((a) => a.hash === trigger); if (a) a.focus({ preventScroll:true });
};
$('view').addEventListener('click', (e) => { trigger = e.target.closest('a')?.hash; });
window.addEventListener('hashchange', renderView);
$('query').oninput = () => {
  const q = $('query').value;
  if (readRoute().page !== 'search') { queryOrigin = location.hash || '#/home'; history.pushState(null, '', url('search', { q })); }
  else history.replaceState(null, '', q ? url('search', { q }) : queryOrigin);
  renderView();
};
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !drawer.matches(':modal') && !['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) { e.preventDefault(); $('query').focus(); }
  if (e.key === 'Escape' && e.target === $('query')) { $('query').value = ''; location.hash = queryOrigin; }
});
document.querySelector('.skip').onclick = (e) => { e.preventDefault(); $('content').focus(); };

function displaySnapshot(snapshot) {
  const nextEntries = catalog(snapshot);
  const nextQueue = priorities(snapshot);
  data = snapshot;
  entries = nextEntries;
  queue = nextQueue;
  $('warnings').replaceChildren(...data.warnings.map((w) => el('p', w, 'notice')));
  renderView();
}

async function load() {
  $('refresh').disabled = true;
  const previous = data;
  try {
    const response = await fetch('/api/snapshot', { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const {time, ...next} = await response.json();
    if (JSON.stringify(data) !== JSON.stringify(next)) {
      const focus = document.activeElement?.closest('a')?.getAttribute('href');
      displaySnapshot(next);
      if (focus) [...(drawer.open ? drawer : document).querySelectorAll('a')].find((a) => a.getAttribute('href') === focus)?.focus({ preventScroll:true });
    }
    $('stamp').textContent = `更新于 ${new Date(time).toLocaleTimeString('zh-CN')}`; $('error').hidden = true;
  } catch (e) {
    if (data !== previous) {
      if (previous) displaySnapshot(previous);
      else {
        data = undefined; entries = []; queue = [];
        $('view').replaceChildren(); $('warnings').replaceChildren();
      }
    }
    $('error').textContent = `读取失败（${e.message}）${data ? '，保留上次成功读取的快照。' : '，请刷新重试。'}`;
    $('error').hidden = false; if (!data) $('stamp').textContent = '尚未取得快照';
  } finally { $('refresh').disabled = false; }
}
const controller = refreshController(load, () => !document.hidden);
$('interval').onchange = (e) => controller.interval(Number(e.target.value)); $('refresh').onclick = controller.refresh;
document.addEventListener('visibilitychange', controller.visibility);
controller.refresh();
