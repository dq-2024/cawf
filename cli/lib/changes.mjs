// change 的加载与解析：工作区或任意 git 引用。
import fs from 'node:fs';
import path from 'node:path';
import { findTable, h1, isBlankRow, sections, splitFrontmatter } from './markdown.mjs';
import { git, lines, showAt, statusRank } from './util.mjs';

const DIR_RE = /^(\d{3,})-([a-z0-9][a-z0-9-]*)$/;
export const ARTIFACTS = ['change.md', 'design.md', 'tasks.md', 'review.md', 'acceptance.md'];

/** 解析 change.md 文本。 */
export function parseChange(text) {
  const { data, body } = splitFrontmatter(text);
  const sec = sections(body);
  const fm = data ?? {};
  const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const records = (findTable(sec['记录'] ?? '', ['事件', '内容'])?.rows ?? []).filter((r) => !isBlankRow(r));
  const clarifications = (findTable(sec['澄清记录'] ?? '', ['问题', '结论', '阻塞'])?.rows ?? []).filter(
    (r) => !isBlankRow(r),
  );
  const acText = sec['验收标准'] ?? '';
  const acs = [...acText.matchAll(/\*\*AC(\d+)\*\*/g)].map((m) => `AC${m[1]}`);
  return {
    frontmatter: data,
    id: fm.id != null ? String(fm.id) : '',
    slug: fm.slug ?? '',
    level: fm.level ?? '',
    status: fm.status ?? '',
    capabilities: asList(fm.capabilities),
    paths: asList(fm.paths),
    dependsOn: asList(fm.depends_on).map(String),
    title: h1(body).replace(/^\S+\s+—\s+/, ''),
    sections: sec,
    records,
    clarifications,
    acs,
    specChanges: parseSpecChanges(sec['Spec 变化'] ?? ''),
  };
}

/** 「Spec 变化」中的条目：[{ action: 新增|修改|删除, capability }]。 */
function parseSpecChanges(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*-\s*(新增|修改|删除)\s*`([^`]+)`/gm)) {
    if (m[2].startsWith('<')) continue; // 模板占位
    out.push({ action: m[1], capability: m[2] });
  }
  return out;
}

const events = (c) => c.records.filter((r) => r['内容']?.trim()).map((r) => r['事件']?.trim());

/** 记录中有批准 change 的事件（不含单独的“批准 design”）。 */
export const hasChangeApproval = (c) =>
  events(c).some((e) => /^批准\s*change(?:\s*\+\s*tasks)?$/i.test(e));
export const hasDesignApproval = (c) => events(c).some((e) => /^批准\s*design(?:\s*\+\s*tasks)?$/i.test(e));
export const hasAcceptance = (c) => events(c).includes('验收通过');

export const pendingBlockingClarifications = (c) =>
  c.clarifications.filter((r) => /^是/.test(r['阻塞'] ?? '') && /^(待定)?$/.test((r['结论'] ?? '').trim()));

export function parseTasks(text) {
  const t = findTable(text ?? '', ['任务', '覆盖 AC', '状态']);
  if (!t) return null;
  return t.rows
    .filter((r) => !isBlankRow(r))
    .map((r) => ({
      id: r['#'] ?? '',
      title: r['任务'],
      acs: (r['覆盖 AC'] ?? '').match(/AC\d+/g) ?? [],
      verify: r['验证方式'] ?? '',
      done: /\[[xX]\]|✓|✅/.test(r['状态'] ?? ''),
    }));
}

/** review.md 中“阻塞”且仍待处理的发现。 */
export function pendingBlockingFindings(text) {
  const t = findTable(text ?? '', ['级别', '处理']);
  if (!t) return [];
  return t.rows.filter((r) => /阻塞/.test(r['级别'] ?? '') && /^(待处理)?$/.test((r['处理'] ?? '').trim()));
}

export function parseAcceptance(text) {
  const t = findTable(text ?? '', ['AC', '证据']);
  if (!t) return [];
  return t.rows.filter((r) => /^AC\d+$/.test((r['AC'] ?? '').trim()));
}

/**
 * 一个 change 目录的视图。
 * source: 'worktree' 或 git 引用；dir: 相对仓库根，如 changes/012-x 或 changes/archive/012-x。
 */
function makeChange({ dir, files, read, source }) {
  const name = path.posix.basename(dir);
  const m = name.match(DIR_RE);
  const text = files.has('change.md') ? read('change.md') : null;
  const parsed = text != null ? parseChange(text) : null;
  return {
    dir,
    dirName: name,
    dirId: m ? m[1] : null,
    dirSlug: m ? m[2] : null,
    inArchive: dir.startsWith('changes/archive/'),
    source,
    files,
    read: (f) => (files.has(f) ? read(f) : null),
    ...(parsed ?? { id: m ? m[1] : '', slug: '', level: '', status: '', missing: true }),
  };
}

/** 工作区中的 change（changes/ 与 changes/archive/）。 */
export function loadWorktreeChanges(root) {
  const out = [];
  for (const base of ['changes', 'changes/archive']) {
    const abs = path.join(root, base);
    let entries = [];
    try {
      if (fs.realpathSync(abs) !== path.join(fs.realpathSync(root), base)) continue;
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory() || (base === 'changes' && e.name === 'archive')) continue;
      const dir = `${base}/${e.name}`;
      const files = new Set(fs.readdirSync(path.join(root, dir), { withFileTypes: true })
        .filter((f) => f.isFile() && ARTIFACTS.includes(f.name)).map((f) => f.name));
      const cache = new Map();
      const read = (f) => {
        if (!cache.has(f)) cache.set(f, fs.readFileSync(path.join(root, dir, f), 'utf8'));
        return cache.get(f);
      };
      out.push(makeChange({ dir, files, read, source: 'worktree' }));
    }
  }
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

/** 暂存区（index）用空字符串表示：`git show :<path>`。 */
export const INDEX = '';

/** 按来源加载：'worktree'、INDEX 或 git 引用。 */
export function loadChanges(root, source) {
  return source === 'worktree' ? loadWorktreeChanges(root) : loadRefChanges(root, source);
}

/** 某个 git 引用（或暂存区）中的 change。 */
export function loadRefChanges(root, ref) {
  const listing =
    ref === INDEX
      ? git(['ls-files', '--', 'changes/'], { cwd: root, allowFail: true })
      : git(['ls-tree', '-r', '--name-only', ref, '--', 'changes/'], { cwd: root, allowFail: true });
  const byDir = new Map();
  for (const file of lines(listing)) {
    const m = file.match(/^(changes\/(?:archive\/)?[^/]+)\/([^/]+)$/);
    if (!m || m[1] === 'changes/archive' || !ARTIFACTS.includes(m[2])) continue;
    if (!byDir.has(m[1])) byDir.set(m[1], new Set());
    byDir.get(m[1]).add(m[2]);
  }
  return [...byDir.entries()].map(([dir, files]) => {
    const cache = new Map();
    const read = (f) => {
      if (!cache.has(f)) cache.set(f, showAt(root, ref, `${dir}/${f}`));
      return cache.get(f);
    };
    return makeChange({ dir, files, read, source: ref === INDEX ? 'index' : ref });
  });
}

/** 按来源读取任意文件：'worktree'、INDEX 或 git 引用；不存在时返回 null。 */
export function sourceReader(root, source) {
  if (source === 'worktree') {
    return (rel) => {
      try {
        const file = path.resolve(fs.realpathSync(root), rel);
        if (!file.startsWith(`${fs.realpathSync(root)}${path.sep}`) || fs.realpathSync(file) !== file) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    };
  }
  return (rel) => showAt(root, source, rel);
}

export const findById = (changes, id) => changes.filter((c) => c.dirId === id || c.id === id);

/**
 * 按状态推断所处阶段与下一步（flows.md 第 3 节），CLI 与面板共用。
 * phase：0 准备、1 实现、2 审查与合并、3 验收与归档，终止时为 null。
 * onMain：该版本位于 main；onArchive：该版本位于 archive/ 分支（合并后的验收）。
 */
export function progress(c, { onMain = false, onArchive = false, hasPr = false } = {}) {
  const L = c.level;
  switch (c.status) {
    case 'draft':
      return { phase: 0, step: L === 'L2' ? 'approve-change-tasks' : 'approve-change' };
    case 'approved': {
      if (L === 'L3' && !hasDesignApproval(c)) return { phase: 0, step: 'approve-design' };
      if (L !== 'L3') return { phase: 1, step: 'apply' };
      const last = events(c).findLast((e) => /^(批准\s*design(?:\s*\+\s*tasks)?|独立测试完成|跳过独立测试)$/i.test(e));
      if (last === '独立测试完成') return { phase: 1, step: 'test-delivered' };
      if (last === '跳过独立测试') return { phase: 1, step: 'test-skipped' };
      return { phase: 1, step: 'test-first' };
    }
    case 'in-progress':
      return { phase: 1, step: 'apply' };
    case 'implemented':
      if (onMain || onArchive) return { phase: 3, step: L === 'L1' ? 'l1-on-main' : 'accept' };
      return { phase: 2, step: hasPr ? 'merge-pr' : 'review' };
    case 'accepted':
      return { phase: 3, step: 'archive' };
    case 'archived':
      return { phase: 3, step: onMain ? 'done' : hasPr ? 'merge-archive-pr' : 'archive-pr' };
    case 'rejected':
    case 'abandoned':
      return { phase: null, step: 'terminated' };
    default:
      return { phase: 0, step: 'invalid' };
  }
}

const STEP_TEXT = {
  'approve-change-tasks': 'plan → 关口：批准 change + tasks',
  'approve-change': '关口：批准 change',
  'approve-design': 'design + plan → 关口：批准 design + tasks',
  'test-first': 'test-first → apply',
  'test-delivered': '独立测试已交付，待实现',
  'test-skipped': '用户同意跳过独立测试，待实现',
  apply: 'apply',
  'l1-on-main': '异常：L1 应随 PR 归档',
  accept: '部署后验收（用户说“验收 NNN”）',
  'merge-pr': '等待合并 PR（用户）',
  review: (c) => (c.level === 'L1' ? 'review → archive → PR' : 'review → PR'),
  archive: 'archive',
  done: '完成',
  'merge-archive-pr': '等待合并归档 PR（用户）',
  'archive-pr': '提交归档 PR',
  terminated: '已终止',
  invalid: '状态无效',
};

/** CLI 输出的下一步说明。 */
export function nextStep(c, context) {
  const text = STEP_TEXT[progress(c, context).step];
  return typeof text === 'function' ? text(c) : text;
}

export const isActive = (c) => !['rejected', 'abandoned'].includes(c.status);
export const moreAdvanced = (a, b) => statusRank(a.status) > statusRank(b.status);
