import { createHash } from 'node:crypto';
import { sourceReader } from '../cli/lib/changes.mjs';
import { findTable, h1, tables } from '../cli/lib/markdown.mjs';
import { git } from '../cli/lib/util.mjs';

const prd = 'product/prd.md';
const questions = 'product/open-questions.md';
const pages = 'prototype/pages.md';
const labels = { [prd]: '产品需求', [questions]: '待确认问题', [pages]: '原型与交互确认' };

function metadata(text, name) {
  return text.match(new RegExp(`^\\|\\s*${name}\\s*\\|\\s*([^|]+?)\\s*\\|`, 'm'))?.[1] ?? '';
}

function describe(doc) {
  if (doc.file === questions) {
    const rows = findTable(doc.text, ['问题', '阻塞', '结论'])?.rows ?? [];
    doc.blockers = rows.filter((r) => r['问题'] && r['阻塞'] === '是' && !r['关闭日期'] && /^(待定)?$/.test(r['结论'])).map((r) => r['问题']);
  } else if (doc.file === prd) {
    doc.status = metadata(doc.text, '状态') || '未记录';
    doc.version = metadata(doc.text, '版本');
    doc.references = (findTable(doc.text, ['capability'])?.rows ?? []).map((r) => r.capability);
    doc.questionDocs = [];
  } else {
    doc.pages = tables(doc.text).flatMap((table) => table.rows.map((r) => ({
      name: r['页面'] || r['页面名'] || r['页面名称'], file: r['文件'] || '', status: r['状态'] || '未记录',
      needsUser: ['待确认清单', '待确认交互'].includes(r['状态']),
      reference: [r['能力或 change'], r.capability, r['能力'], r.change, r['变更编号']].filter(Boolean).join(' '),
    })).filter((page) => page.name));
    doc.references = doc.pages.flatMap((p) => p.reference.split(/[\s、,，]+/));
  }
}

// 基线与本地稿按路径和正文去重。比对分叉点，避免把落后于主线的旧副本误报为新稿。
export function productWork(root, main, worktrees, items) {
  const documents = [], decisions = [];
  const baseline = new Map();
  function add(file, text, source, isBaseline) {
    if (!text?.trim()) return null;
    const existing = documents.find((d) => d.file === file && d.text === text);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      return existing;
    }
    const id = isBaseline || !main && !documents.some((d) => d.file === file)
      ? file : `${file}@${createHash('sha256').update(source).digest('hex').slice(0, 16)}`;
    const doc = { id, file, title: h1(text) || labels[file], text, kind: '产品', source, sources: [source], baseline: isBaseline };
    describe(doc);
    documents.push(doc);
    return doc;
  }
  function linkQuestions(requirement, list) {
    if (requirement && list && !requirement.questionDocs.includes(list.id)) requirement.questionDocs.push(list.id);
  }
  if (main) {
    const read = sourceReader(root, main);
    for (const file of Object.keys(labels)) baseline.set(file, add(file, read(file), main, true));
    linkQuestions(baseline.get(prd), baseline.get(questions));
  }
  for (const { dir, branch } of worktrees) {
    const read = sourceReader(dir, 'worktree');
    const source = `${branch || '工作区'} · ${dir}`;
    const fork = main && git(['merge-base', 'HEAD', main], { cwd: dir, allowFail: true })?.trim();
    const original = fork && sourceReader(dir, fork);
    const current = new Map();
    for (const file of Object.keys(labels)) {
      const text = read(file);
      const base = baseline.get(file);
      if (text === base?.text) current.set(file, base);
      else if (text && (!original || text !== original(file))) current.set(file, add(file, text, source, false));
    }
    linkQuestions(current.get(prd), current.get(questions));
  }
  for (const doc of documents) {
    for (const text of doc.blockers ?? []) decisions.push({ text, target: doc.id, blocking: true });
    if (doc.status === '待批准') decisions.push({ text: `批准${doc.title}`, target: doc.id });
    for (const page of doc.pages ?? []) {
      if (page.needsUser) decisions.push({ text: `${page.name} · ${page.status}`, target: doc.id, term: page.name });
    }
    if (doc.references) {
      const refs = new Set(doc.references.map((r) => r.replaceAll('`', '').replace(/^#/, '')));
      doc.changes = items.filter((i) => refs.has(i.key) || refs.has(i.key.split('-')[0]) || i.capabilities?.some((c) => refs.has(c))).map((i) => i.key);
    }
  }
  return { documents, decisions };
}
