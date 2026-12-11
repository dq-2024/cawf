import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { sourceReader } from '../cli/lib/changes.mjs';
import { findTable, h1, sections, tables } from '../cli/lib/markdown.mjs';
import { git } from '../cli/lib/util.mjs';
import { changedPrototypeFiles, filename, prototypeComparison, revisionSummary } from './product-summary.mjs';

const prd = 'product/prd.md';
const questions = 'product/open-questions.md';
const pages = 'prototype/pages.md';
const labels = { [prd]: '产品需求', [questions]: '待确认问题', [pages]: '原型与交互确认' };

function metadata(text, name) {
  return text.match(new RegExp(`^\\|\\s*${name}\\s*\\|\\s*([^|]+?)\\s*\\|`, 'm'))?.[1] ?? '';
}

function excerpt(text = '') {
  const line = text.replace(/```[^]*?```/g, '').split(/\r?\n/).map((s) => s.trim())
    .find((s) => s && !/^(?:#|\||---|<!--)/.test(s));
  return (line ?? '').replace(/^[-*+>]\s+/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '');
}

function pageRows(text) {
  return tables(text).flatMap((table) => table.rows.filter((r) => r['页面'] || r['页面名'] || r['页面名称']));
}

function describe(doc, before) {
  if (doc.file === questions) {
    const rows = findTable(doc.text, ['问题', '阻塞', '结论'])?.rows ?? [];
    doc.blockers = rows.filter((r) => r['问题'] && r['阻塞'] === '是' && !r['关闭日期'] && /^(待定)?$/.test(r['结论'])).map((r) => r['问题']);
  } else if (doc.file === prd) {
    doc.status = metadata(doc.text, '状态') || '未记录';
    doc.version = metadata(doc.text, '版本');
    const capabilities = findTable(doc.text, ['capability'])?.rows ?? [];
    doc.references = capabilities.map((r) => r.capability);
    const goal = Object.entries(sections(doc.text)).find(([name]) => /^(?:\d+[.、]\s*)?(?:摘要|概述|目标与用户|需求目标)$/.test(name));
    doc.summary = excerpt(goal?.[1]) || capabilities.map((r) => r['说明']).filter(Boolean).slice(0, 3).join('、') || excerpt(doc.text) || doc.title;
    doc.questionDocs = [];
  } else {
    const rows = pageRows(doc.text);
    doc.pages = rows.map((r) => ({
      name: r['页面'] || r['页面名'] || r['页面名称'], file: r['文件'] || '', status: r['状态'] || '未记录',
      needsUser: ['待确认清单', '待确认交互'].includes(r['状态']),
      reference: [r['能力或 change'], r.capability, r['能力'], r.change, r['变更编号']].filter(Boolean).join(' '),
    }));
    doc.references = doc.pages.flatMap((p) => p.reference.split(/[\s、,，]+/));
    const names = doc.pages.slice(0, 3).map((p) => p.name).join('、');
    doc.summary = names ? names + (doc.pages.length > 3 ? ' 等页面' : '') : excerpt(doc.text) || doc.title;
    const old = pageRows(before);
    const signatures = new Set(old.map((r) => JSON.stringify(r)));
    const changed = rows.filter((r) => !signatures.has(JSON.stringify(r)));
    const currentFiles = new Set(rows.map((r) => r['文件']));
    const removed = old.filter((r) => !currentFiles.has(r['文件']));
    doc.filenames = [...new Set([...changed, ...removed].map((r) => filename(r['文件'] || '')).filter(Boolean))];
  }
}

// 基线与本地稿按路径和正文去重。比对分叉点，避免把落后于主线的旧副本误报为新稿。
export function productWork(root, main, worktrees, items, previews) {
  const documents = [], decisions = [];
  const baseline = new Map();
  function add(file, text, source, isBaseline, changes = '', assets = [], before = '', comparison) {
    if (!text?.trim()) return null;
    const existing = documents.find((d) => d.file === file && d.text === text && d.changeSummary === changes &&
      d.assets.length === assets.length && d.assets.every((f, i) => f === assets[i]) && isDeepStrictEqual(d.comparison, comparison));
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      return existing;
    }
    const id = isBaseline || !main && !documents.some((d) => d.file === file)
      ? file : `${file}@${createHash('sha256').update(source).digest('hex').slice(0, 16)}`;
    const doc = { id, file, title: h1(text) || labels[file], text, kind: '产品', source, sources: [source], baseline: isBaseline,
      changeSummary: changes, assets, comparison };
    describe(doc, before);
    documents.push(doc);
    return doc;
  }
  function linkQuestions(requirement, list) {
    if (requirement && list && !requirement.questionDocs.includes(list.id)) requirement.questionDocs.push(list.id);
  }
  if (main) {
    const read = sourceReader(root, main);
    for (const file of Object.keys(labels)) {
      const text = read(file);
      const scope = file === pages ? 'prototype/' : file;
      const preview = file === pages && previews?.register(root, git(['rev-parse', main], { cwd: root }).trim(), text ?? '');
      let comparison;
      if ((text || preview) && file !== questions) {
        const commit = git(['log', '-1', '--format=%H %P', main, '--', scope], { cwd: root }).trim();
        const [revision, parent] = commit.split(' ');
        if (revision) {
          const changed = file === pages ? git(['diff-tree', '--root', '--no-commit-id', '--no-renames', '-r', '-z', '--name-only',
            ...(parent ? [parent] : []), revision, '--', scope], { cwd: root }).split('\0').filter((f) => f && f !== pages) : [];
          comparison = { from: parent ? `上一版 ${parent.slice(0, 9)}` : '首次提交前', to: `${main} · ${revision.slice(0, 9)}`,
            before: parent ? sourceReader(root, parent)(file) : null, assets: prototypeComparison(root, parent, revision, changed) };
        }
      }
      const doc = !text && preview ? add('prototype/', '# 原型页面\n\n' + preview.pages.map((p) => `- ${p.file}`).join('\n'), main, true, '', [], '', comparison)
        : add(file, text, main, true, '', [], '', comparison);
      if (doc && preview) doc.preview = preview;
      baseline.set(file, doc);
    }
    linkQuestions(baseline.get(prd), baseline.get(questions));
  }
  for (const { dir, branch } of worktrees) {
    const read = sourceReader(dir, 'worktree');
    const source = `${branch || '工作区'} · ${dir}`;
    const fork = git(main ? ['merge-base', 'HEAD', main] : ['rev-parse', '--verify', 'HEAD'], { cwd: dir, allowFail: true })?.trim();
    const original = fork && sourceReader(dir, fork);
    const assetChanges = changedPrototypeFiles(dir, fork);
    const current = new Map();
    for (const file of Object.keys(labels)) {
      const text = read(file);
      const base = baseline.get(file);
      const assets = file === pages ? assetChanges : [];
      if (text === base?.text && !assets.length) { current.set(file, base); continue; }
      const before = original ? original(file) : null;
      if (text === before && !assets.length && (main || !text)) {
        if (!main && !text && file === pages) {
          const preview = previews?.register(dir, null, '');
          if (preview) add('prototype/', '# 原型页面\n\n' + preview.pages.map((p) => `- ${p.file}`).join('\n'), source, false).preview = preview;
        }
        continue;
      }
      const comparison = fork && file !== questions ? { from: `分叉点 ${fork.slice(0, 9)}`, before, assets: prototypeComparison(dir, fork, null, assets) } : undefined;
      if (!text) {
        if (assets.length || (before && file !== questions)) {
          // 没有页面清单的原型也能从工作树看到；点开卡片查看本次涉及的文件。
          const listing = assets.map((asset) => `- \`${asset}\``).join('\n');
          if (before) comparison.removed = file;
          const doc = add(assets.length ? 'prototype/' : file, `# ${labels[file]}变更\n\n${listing || '文件已删除'}`, source, false, before ? '移除文档' : '', assets, before, comparison);
          if (file === pages) doc.preview ??= previews?.register(dir, null, '');
        }
        continue;
      }
      let changes = '';
      if (file !== questions && fork && before !== text) {
        changes = before == null ? '新增文档' : revisionSummary(dir, fork, file);
      }
      const doc = add(file, text, source, false, changes, assets, before, comparison);
      if (doc && file === pages) doc.preview ??= previews?.register(dir, null, text);
      current.set(file, doc);
    }
    linkQuestions(current.get(prd), current.get(questions));
  }
  const checkedManifests = new Set();
  for (const doc of documents) {
    for (const text of doc.blockers ?? []) decisions.push({ text, target: doc.id, blocking: true });
    if (doc.status === '待批准') decisions.push({ text: `批准${doc.title}`, target: doc.id });
    if (doc.pages && !checkedManifests.has(doc.text)) {
      checkedManifests.add(doc.text);
      for (const page of doc.pages.filter((p) => p.needsUser)) decisions.push({ text: `${page.name} · ${page.status}`, target: doc.id, term: page.name });
    }
    if (doc.references) {
      const refs = new Set(doc.references.map((r) => r.replaceAll('`', '').replace(/^#/, '')));
      doc.changes = items.filter((i) => refs.has(i.key) || refs.has(i.key.split('-')[0]) || i.capabilities?.some((c) => refs.has(c))).map((i) => i.key);
    }
  }
  return { documents, decisions };
}
