// 只生成 DOM 文本节点，不把项目中的 Markdown 当作 HTML 执行。
export function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

export function highlighted(parent, text, term) {
  text = String(text ?? '');
  const needle = term?.toLowerCase();
  if (!needle) { parent.append(text); return; }
  const lower = text.toLowerCase();
  let from = 0;
  let at;
  while ((at = lower.indexOf(needle, from)) !== -1) {
    parent.append(text.slice(from, at), el('mark', text.slice(at, at + term.length)));
    from = at + term.length;
  }
  parent.append(text.slice(from));
}

export function reader(text, { term, resolveLink } = {}) {
  const body = el('article', null, 'prose');
  const headings = [];
  function inline(node, value) {
    let last = 0;
    for (const m of value.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)/g)) {
      highlighted(node, value.slice(last, m.index), term);
      const part = el(m[1] ? 'code' : m[2] ? 'strong' : 'span');
      highlighted(part, m[1] || m[2] || m[3], term);
      const href = m[4] && (/^https?:\/\//i.test(m[4]) ? m[4] : resolveLink?.(m[4]));
      if (href) {
        const a = el('a'); a.href = href;
        if (!href.startsWith('#')) { a.target = '_blank'; a.rel = 'noreferrer'; }
        a.append(part); node.append(a);
      } else node.append(part);
      last = m.index + m[0].length;
    }
    highlighted(node, value.slice(last), term);
  }
  const lines = (text || '').split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++].trim();
    if (!line) continue;
    if (line.startsWith('```') || (i === 1 && line === '---' && lines.slice(i).includes('---'))) {
      const fence = line.startsWith('```') ? '```' : '---';
      const content = [];
      while (i < lines.length && !lines[i].startsWith(fence)) content.push(lines[i++]);
      i++;
      const pre = el('pre'); highlighted(pre, content.join('\n'), term);
      if (fence === '---') { const d = el('details'); d.append(el('summary', '变更元数据'), pre); d.open = !!pre.querySelector('mark'); body.append(d); }
      else body.append(pre);
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading) {
      const h = el(heading[1].length <= 2 ? 'h3' : 'h4'); inline(h, heading[2]); body.append(h);
      if (heading[1].length > 1) headings.push(h);
      continue;
    }
    if (line.startsWith('|') && /^\s*\|?\s*:?-{3,}/.test(lines[i] || '')) {
      const scroller = el('div', null, 'table-scroll');
      const table = el('table'); scroller.append(table); body.append(scroller);
      function row(s, tag) {
        const tr = el('tr'); table.append(tr);
        for (const cell of s.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/)) {
          const td = el(tag); inline(td, cell.trim().replace(/\\\|/g, '|')); tr.append(td);
        }
      }
      row(line, 'th'); i++;
      while (i < lines.length && lines[i].trim().startsWith('|')) row(lines[i++], 'td');
      continue;
    }
    const listMatch = /^(?:[-*+] |\d+\. )/;
    if (listMatch.test(line)) {
      const list = el(/^\d/.test(line) ? 'ol' : 'ul'); body.append(list);
      let entry = line;
      while (true) {
        const li = el('li'); inline(li, entry.replace(listMatch, '')); list.append(li);
        if (!listMatch.test(lines[i]?.trim())) break;
        entry = lines[i++].trim();
      }
      continue;
    }
    const block = el(line.startsWith('> ') ? 'blockquote' : 'p'); inline(block, line.replace(/^> /, '')); body.append(block);
  }
  if (headings.length > 1) {
    const toc = el('details', null, 'toc'); toc.append(el('summary', `本页目录 · ${headings.length} 节`));
    for (const h of headings) {
      const b = el('button', h.textContent); b.onclick = () => h.scrollIntoView({ block: 'start' }); toc.append(b);
    }
    body.prepend(toc);
  }
  return body;
}
