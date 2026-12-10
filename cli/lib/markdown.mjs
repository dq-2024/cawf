// 解析工作流产物：frontmatter（YAML 子集）、二级标题小节、Markdown 表格。

/** 去掉行尾注释（引号外、前面是空白的 #）。 */
function stripComment(value) {
  let quote = null;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
      return value.slice(0, i).trim();
    }
  }
  return value.trim();
}

function unquote(v) {
  if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function splitTopLevel(inner) {
  const out = [];
  let quote = null;
  let cur = '';
  for (const c of inner) {
    if (quote) {
      if (c === quote) quote = null;
      cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      cur += c;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

function parseValue(raw) {
  const v = stripComment(raw);
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner).map((s) => unquote(s.trim())).filter((s) => s !== '');
  }
  return unquote(v);
}

/** 只支持本工作流用到的 YAML 子集：`key: value`、行内数组 `[a, b]`、块状列表 `- item`。 */
export function parseYamlSubset(text) {
  const data = {};
  let listKey = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) {
      const v = parseValue(item[1]);
      if (v !== '') data[listKey].push(v);
      continue;
    }
    const kv = line.match(/^([A-Za-z_][\w-]*):(.*)$/);
    if (!kv) continue;
    const value = stripComment(kv[2]);
    if (value === '') {
      data[kv[1]] = [];
      listKey = kv[1];
    } else {
      data[kv[1]] = parseValue(kv[2]);
      listKey = null;
    }
  }
  return data;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(text) {
  const m = text.match(FRONTMATTER);
  if (!m) return { data: null, body: text };
  return { data: parseYamlSubset(m[1]), body: text.slice(m[0].length) };
}

/** 修改 frontmatter 中一个标量字段，保留行尾注释。字段不存在时报错。 */
export function setFrontmatterField(text, key, value) {
  const m = text.match(FRONTMATTER);
  if (!m) throw new Error('缺少 frontmatter');
  const re = new RegExp(`^(${key}:[ \\t]*)(.*)$`, 'm');
  const fm = m[1];
  const line = fm.match(re);
  if (!line) throw new Error(`frontmatter 中没有 ${key} 字段`);
  const comment = line[2].match(/(\s+#.*)$/);
  const updated = fm.replace(re, (_, prefix) => `${prefix}${value}${comment ? comment[1] : ''}`);
  return text.replace(m[1], () => updated);
}

/** 按二级标题切分正文：{ 标题: 内容 }。 */
export function sections(body) {
  const out = {};
  let current = null;
  let buf = [];
  for (const line of body.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      if (current !== null) out[current] = buf.join('\n');
      current = h[1];
      buf = [];
    } else if (current !== null) {
      buf.push(line);
    }
  }
  if (current !== null) out[current] = buf.join('\n');
  return out;
}

export function h1(body) {
  const m = body.match(/^#\s+(.+?)\s*$/m);
  return m ? m[1] : '';
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += s[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

const isSeparator = (cells) => cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));

/** 提取文本中的所有表格：[{ header: [...], rows: [{ 列名: 值 }] }]。 */
export function tables(text) {
  const result = [];
  const all = (text ?? '').split(/\r?\n/);
  for (let i = 0; i < all.length; i++) {
    if (!all[i].trim().startsWith('|')) continue;
    const block = [];
    while (i < all.length && all[i].trim().startsWith('|')) block.push(all[i++]);
    if (block.length < 2) continue;
    const header = splitRow(block[0]);
    if (!isSeparator(splitRow(block[1]))) continue;
    const rows = block.slice(2).map((line) => {
      const cells = splitRow(line);
      return Object.fromEntries(header.map((h, k) => [h, cells[k] ?? '']));
    });
    result.push({ header, rows });
  }
  return result;
}

/** 找到第一个包含全部指定列的表格。 */
export function findTable(text, columns) {
  return tables(text).find((t) => columns.every((c) => t.header.includes(c))) ?? null;
}

/** 行内容全为空（模板留下的空行）时视为不存在。 */
export const isBlankRow = (row) => Object.values(row).every((v) => !v.trim());
