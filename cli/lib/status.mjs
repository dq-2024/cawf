import fs from 'node:fs';
import { loadRefChanges, loadWorktreeChanges, nextStep, pendingBlockingClarifications, progress, sourceReader } from './changes.mjs';
import { findTable } from './markdown.mjs';
import { branchContext, currentBranch, git, globsOverlap, lines, resolveMainRef, runQuiet, TERMINAL } from './util.mjs';

export function refresh(root) {
  const remotes = lines(git(['remote'], { cwd: root }));
  if (remotes.length) git(['fetch', '--all', '--prune'], { cwd: root });
  return remotes.length > 0;
}

export function inventory(root) {
  const main = resolveMainRef(root);
  const refs = lines(git(['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'], { cwd: root }));
  const worktrees = git(['worktree', 'list', '--porcelain', '-z'], { cwd: root }).split('\0\0').filter(Boolean).map((record) => {
    const fields = record.split('\0');
    const dir = fields.find((f) => f.startsWith('worktree ')).slice(9);
    const branch = fields.find((f) => f.startsWith('branch refs/heads/'))?.slice(18);
    return { dir, branch, changes: fs.existsSync(dir) ? loadWorktreeChanges(dir) : [] };
  });
  return { main, refs, worktrees, mainChanges: main ? loadRefChanges(root, main) : [] };
}

export const branchName = (ref) => ref.replace(/^refs\/(?:heads\/|remotes\/[^/]+\/)/, '');

export function projectStatus(root, offline) {
  return collectStatus(root, { fetchRefs: !offline, readPrs: !offline }).status;
}

// sources 保留最终选中的 worktree 或 Git 引用，以便面板从同一版本读取工作详情。
export function collectStatus(root, { fetchRefs, readPrs }) {
  const warnings = [];
  let online = readPrs && !!git(['remote'], { cwd: root }).trim();
  if (fetchRefs) {
    try { online = refresh(root); } catch (e) { warnings.push(e.message); }
  }
  const { main, refs, worktrees, mainChanges } = inventory(root);
  let prs = [];
  let prState = '未同步';
  if (online) {
    const out = runQuiet('gh', ['pr', 'list', '--limit', '1000', '--json', 'headRefName,number,url'], { cwd: root });
    if (out === null) warnings.push('无法读取 GitHub PR');
    else { prs = JSON.parse(out); prState = '已同步'; }
  }
  const active = new Map();
  const sources = new Map();
  const mainByName = new Map(mainChanges.map((c) => [c.dirName, c]));
  const completed = new Set(mainChanges.filter((c) => c.inArchive && c.status === 'archived').map((c) => c.id));
  function add(c, branch, worktree, onMain) {
    const merged = mainByName.get(c.dirName);
    if (!onMain && (merged?.inArchive || TERMINAL.includes(merged?.status))) return;
    if (!onMain && branch === `change/${c.dirName}` && ['implemented', 'accepted'].includes(merged?.status)) return;
    if (TERMINAL.includes(c.status) || (onMain && c.inArchive && c.status === 'archived')) {
      active.delete(c.dirName);
      sources.delete(c.dirName);
      return;
    }
    const pr = prs.find((p) => p.headRefName === branch);
    const context = { onMain, onArchive: !!branch?.startsWith('archive/'), hasPr: !!pr };
    sources.set(c.dirName, { change: c, onMain });
    active.set(c.dirName, {
      id: c.id, name: c.dirName, title: c.title ?? c.dirName, level: c.level, status: c.status,
      branch, worktree, pr: pr?.url ?? null, paths: c.paths ?? [], capabilities: c.capabilities ?? [],
      dependsOn: c.dependsOn ?? [], blockers: c.clarifications ? pendingBlockingClarifications(c).map((r) => r['问题']) : [],
      ...progress(c, context), next: nextStep(c, context), lastRecord: c.records?.at(-1) ?? null,
    });
  }
  for (const c of mainChanges) add(c, main, null, true);
  // 从远程、到本地分支、再到其 worktree，最后一份包含尚未提交的节点进展。
  const l0 = new Set();
  const l0Refs = {};
  const defaultBranch = main?.replace(/^origin\//, '');
  for (const wt of worktrees.filter((w) => w.branch === defaultBranch)) {
    const current = !main?.startsWith('origin/') || git(['rev-parse', 'HEAD'], { cwd: wt.dir }) === git(['rev-parse', main], { cwd: root });
    for (const c of wt.changes) {
      // 本地 main 可能落后，优先采用最新 main，只补工作区新建的 change。
      if (!mainByName.has(c.dirName) || current) add(c, wt.branch, wt.dir, true);
    }
  }
  for (const wt of worktrees.filter((w) => w.branch !== defaultBranch)) {
    for (const c of wt.changes) {
      if (!c.inArchive && !mainByName.has(c.dirName) && !active.has(c.dirName)) add(c, wt.branch ?? 'HEAD', wt.dir, false);
    }
  }
  function addBranch(branch, changes, worktree) {
    for (const c of changes) {
      if (branch === `change/${c.dirName}` || branch === `archive/${c.dirName}`) add(c, branch, worktree, false);
    }
  }
  for (const kind of ['change', 'archive']) {
    for (const ref of [...refs].reverse()) {
      const branch = branchName(ref);
      if (branchContext(branch).kind === 'l0') { l0.add(branch); l0Refs[branch] = ref; }
      if (branchContext(branch).kind === kind) addBranch(branch, loadRefChanges(root, ref), null);
    }
    for (const wt of worktrees) {
      if (wt.branch?.startsWith(`${kind}/`)) addBranch(wt.branch, wt.changes, wt.dir);
    }
  }
  const changes = [...active.values()].sort((a, b) => a.name.localeCompare(b.name));
  const overlaps = [];
  for (const [i, c] of changes.entries()) {
    for (const other of changes.slice(i + 1)) {
      if (c.id === other.id) warnings.push(`编号冲突 ${c.name} / ${other.name}`);
      const capabilities = c.capabilities.filter((cap) => other.capabilities.includes(cap));
      const paths = c.paths.filter((g) => other.paths.some((h) => globsOverlap(g, h)));
      if (paths.length || capabilities.length) overlaps.push({ changes: [c.name, other.name], paths, capabilities });
    }
  }
  const mergedIds = new Set([...completed, ...mainChanges.filter((c) => ['implemented', 'accepted'].includes(c.status)).map((c) => c.id)]);
  for (const c of changes) c.pendingDependencies = c.dependsOn.filter((id) => !mergedIds.has(id));
  const read = sourceReader(root, main ?? 'worktree');
  const questions = findTable(read('product/open-questions.md'), ['问题', '阻塞', '结论'])?.rows ?? [];
  const capabilities = findTable(read('product/prd.md'), ['capability', '顺序', 'spec'])?.rows ?? [];
  const scheduled = capabilities.filter((r) => r.capability && !r.spec.includes(']('));
  scheduled.sort((a, b) => (Number(a['顺序']) || Infinity) - (Number(b['顺序']) || Infinity));
  const behind = main ? Number(git(['rev-list', '--count', `HEAD..${main}`], { cwd: root })) : null;
  const workspace = { branch: currentBranch(root), behind, dirty: !!git(['--no-optional-locks', 'status', '--porcelain'], { cwd: root }) };
  const status = { main, workspace, changes, l0: [...l0], l0Refs, prs, overlaps, warnings,
    blockingQuestions: questions.filter((r) => r['问题'] && r['阻塞'] === '是' && !r['关闭日期'] && /^(待定)?$/.test(r['结论'])),
    completedCapabilities: capabilities.filter((r) => r.spec.includes('](')).map((r) => r.capability),
    nextCapability: scheduled.find((r) => !changes.some((c) => c.capabilities.includes(r.capability))) ?? null };
  return { status, sources, mainChanges, worktrees, prState };
}
