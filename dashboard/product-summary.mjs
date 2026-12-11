import path from 'node:path';
import fs from 'node:fs';
import { git } from '../cli/lib/util.mjs';

export function filename(value) {
  const link = value.match(/\[[^\]]*\]\(([^)]+)\)/);
  return path.posix.basename((link?.[1] || value).replaceAll('`', '').split(/[?#]/)[0]);
}

// 比较分叉点到工作区，包含分支上的提交、暂存和未暂存修改。
export function revisionSummary(root, ref, file) {
  const patch = git(['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--unified=0', ref, '--', file], { cwd: root, allowFail: true });
  const edits = [];
  for (const hunk of (patch || '').split(/^@@ .*? @@.*$/m).slice(1)) {
    const added = [], removed = [];
    for (const line of hunk.split('\n')) {
      if (!['+', '-'].includes(line[0])) continue;
      const text = line.slice(1).trim();
      if (!text || /^[|\s:-]+$/.test(text)) continue;
      (line[0] === '+' ? added : removed).push(text);
    }
    const verb = added.length && removed.length ? '修改' : added.length ? '新增' : '移除';
    for (const text of added.length ? added : removed) edits.push({ verb, text });
  }
  // 版本号和状态往往与正文同时修改，优先展示具体需求或页面。
  const content = edits.filter(({ text }) => !/^\|\s*(版本|状态)\s*\|/.test(text));
  return (content.length ? content : edits).slice(0, 2).map(({ verb, text }) => {
    const label = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[`*]/g, '')
      .replace(/^[#>\s-]+/, '').replace(/^\||\|$/g, '').split(/\s*\|\s*/).filter(Boolean).join(' · ');
    return `${verb}「${label.trim()}」`;
  }).join('；');
}

export function changedPrototypeFiles(dir, fork) {
  if (!fork) return [];
  const tracked = git(['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', fork, '--', 'prototype/'], { cwd: dir, allowFail: true });
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z', '--', 'prototype/'], { cwd: dir, allowFail: true });
  return [...new Set(`${tracked ?? ''}${untracked ?? ''}`.split('\0').filter((f) => f && f !== 'prototype/pages.md'))].sort();
}

// 仅取 Git 列出的原型文件。二进制或过大的内容在审批界面显式标为未展示。
export function prototypeComparison(root, from, to, files) {
  let remaining = 1024 * 1024;
  function text(file, ref) {
    const absolute = path.join(root, file);
    let size;
    if (ref) {
      const output = git(['cat-file', '-s', `${ref}:${file}`], { cwd: root, allowFail: true });
      if (output === null) return null;
      size = Number(output);
    } else {
      const stat = fs.lstatSync(absolute, { throwIfNoEntry: false });
      if (!stat) return null;
      if (!stat.isFile() || fs.realpathSync(absolute) !== absolute) throw new Error('非普通文件，未展开');
      size = stat.size;
    }
    if (size > Math.min(remaining, 256 * 1024)) throw new Error('内容超过对比预览上限，请在工作树核对原文件');
    const value = ref ? git(['show', `${ref}:${file}`], { cwd: root }) : fs.readFileSync(absolute, 'utf8');
    if (value.includes('\0') || value.includes('\ufffd')) throw new Error('二进制或非 UTF-8 文件，请核对原文件');
    remaining -= size;
    return value;
  }
  return files.map((file) => {
    try { return { file, before: from ? text(file, from) : null, after: text(file, to) }; }
    catch (error) { return { file, notice: error.message }; }
  });
}
