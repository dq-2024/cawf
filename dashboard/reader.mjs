// 只生成 DOM 文本节点，不把项目中的 Markdown 当作 HTML 执行。
export function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

// 保留行结束符以区分末行换行。先剥离相同首尾，限制长文档的比对内存。
export function lineChanges(before, after) {
  const lines = (text) => (text ?? '').match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const a = lines(before), b = lines(after), rows = [];
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const width = endB - start + 1, cells = (endA - start + 1) * width;
  const lengths = cells <= 2_000_000 ? new Uint32Array(cells) : null;
  const index = (i, j) => (i - start) * width + j - start;
  if (lengths) {
    for (let i = endA - 1; i >= start; i--) {
      for (let j = endB - 1; j >= start; j--) {
        lengths[index(i, j)] = a[i] === b[j] ? 1 + lengths[index(i + 1, j + 1)]
          : Math.max(lengths[index(i + 1, j)], lengths[index(i, j + 1)]);
      }
    }
  }
  let i = start, j = start;
  while (i < endA || j < endB) {
    if (i < endA && j < endB && a[i] === b[j]) { i++; j++; continue; }
    if (i < endA && (j === endB || !lengths || lengths[index(i + 1, j)] >= lengths[index(i, j + 1)])) {
      rows.push({ sign: '−', number: i + 1, text: a[i++] });
    } else rows.push({ sign: '+', number: j + 1, text: b[j++] });
  }
  return rows;
}

export function comparisonFile({ file, before, after, notice }) {
  const block = el('section', null, 'comparison-file');
  const heading = el('h3', file); block.append(heading);
  if (notice) { block.append(el('p', notice)); return block; }
  const rows = lineChanges(before, after);
  const added = rows.filter((r) => r.sign === '+').length;
  const state = before == null ? '新增文件' : after == null ? '删除文件' : rows.length ? '修改' : '内容相同';
  heading.append(el('small', `${state} · +${added} / −${rows.length - added}`));
  if (rows.length) {
    const pre = el('pre');
    for (const row of rows) {
      const line = row.text.endsWith('\n') ? row.text.slice(0, -1) : `${row.text} ⟨末行无换行⟩`;
      pre.append(el('span', `${row.sign} ${row.number} │ ${line}`, row.sign === '+' ? 'diff-add' : 'diff-remove'));
    }
    block.append(pre);
  }
  return block;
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
