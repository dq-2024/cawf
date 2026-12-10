import fs from 'node:fs';
import path from 'node:path';
import { loadWorktreeChanges } from './changes.mjs';
import { loadConfig } from './config.mjs';
import { setFrontmatterField } from './markdown.mjs';
import { branchName, inventory, refresh } from './status.mjs';
import { CliError, git, isAncestor, showAt, today } from './util.mjs';
import { checkChange, selectChange, testIndex } from './validate.mjs';

// 同一仓库的各 worktree 共享编号锁；目录移动与编号扫描也不能交错。
export function withLock(root, action) {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root }).trim();
  const lock = path.join(common, 'cawf.lock');
  try { fs.mkdirSync(lock); } catch (e) {
    if (e.code === 'EEXIST') throw new CliError(`有操作正在进行，请稍后重试。进程意外退出后可移除空锁目录 ${lock}`, 2);
    throw e;
  }
  try { return action(); } finally { fs.rmdirSync(lock); }
}

export function newChange(root, slug, level, target) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !['L1', 'L2', 'L3'].includes(level)) throw new CliError('需要英文小写 slug 和 L1、L2 或 L3 级别');
  refresh(root);
  if (!target && git(['status', '--porcelain'], { cwd: root }).trim()) throw new CliError('工作区有未提交内容，请使用 --worktree 或先处理当前改动', 2);
  const { main, refs, worktrees, mainChanges } = inventory(root);
  if (!main) throw new CliError('找不到有提交的默认分支，请先提交安装文件');
  const template = showAt(root, main, '.workflow/templates/change.md');
  if (!template) throw new CliError(`请先将安装后的 change 模板提交到 ${main}`);
  const numbers = [...mainChanges, ...worktrees.flatMap((wt) => wt.changes)].map((c) => Number(c.dirId) || 0);
  for (const ref of refs) numbers.push(Number(branchName(ref).match(/^(?:change|archive)\/(\d+)-/)?.[1]) || 0);
  const id = String(numbers.reduce((max, n) => Math.max(max, n), 0) + 1).padStart(3, '0');
  const name = `${id}-${slug}`;
  const branch = `change/${name}`;
  const dir = `changes/${name}`;
  let text = setFrontmatterField(template, 'id', `"${id}"`);
  text = setFrontmatterField(text, 'slug', slug);
  text = setFrontmatterField(text, 'level', level).replace(/^# NNN —/m, `# ${id} —`);
  const dest = target ? path.resolve(target) : root;
  const original = git(['symbolic-ref', '--short', '-q', 'HEAD'], { cwd: root, allowFail: true })?.trim();
  const head = git(['rev-parse', 'HEAD'], { cwd: root }).trim();
  if (target) git(['worktree', 'add', '-b', branch, '--', dest, main], { cwd: root });
  else git(['switch', '--no-track', '-c', branch, main], { cwd: root });
  const draft = path.join(dest, dir);
  let created = false;
  try {
    fs.mkdirSync(path.dirname(draft), { recursive: true });
    fs.mkdirSync(draft);
    created = true;
    fs.writeFileSync(path.join(draft, 'change.md'), text, { flag: 'wx' });
  } catch (error) {
    if (created && !fs.readdirSync(draft).length) fs.rmdirSync(draft);
    if (target) git(['worktree', 'remove', '--', dest], { cwd: root });
    else git(original ? ['switch', original] : ['switch', '--detach', head], { cwd: root });
    // 只撤销本次新建且仍指向原始提交的引用。
    git(['update-ref', '-d', `refs/heads/${branch}`, git(['rev-parse', main], { cwd: root }).trim()], { cwd: root });
    throw error;
  }
  return { id, branch, worktree: dest, dir };
}

export function archiveChange(root, id, branch) {
  const c = selectChange(loadWorktreeChanges(root), id);
  const required = `${c.level === 'L1' ? 'change' : 'archive'}/${c.dirName}`;
  if (branch !== required) throw new CliError(`归档应在 ${required} 分支执行`, 2);
  if (c.inArchive && c.status === 'archived') return { dir: c.dir, status: c.status };
  const expected = c.level === 'L1' ? 'implemented' : 'accepted';
  if (c.status !== expected) throw new CliError(`归档要求状态为 ${expected}`, 2);
  refresh(root);
  const { main, mainChanges } = inventory(root);
  if (!main || !isAncestor(root, main, 'HEAD')) throw new CliError('归档前请先合并最新默认分支', 2);
  if (c.level !== 'L1' && !mainChanges.some((m) => m.dir === c.dir && ['implemented', 'accepted'].includes(m.status))) throw new CliError('默认分支上尚无已合并的实现', 2);
  const cfg = loadConfig(root);
  const errors = checkChange(c, cfg, testIndex(root, cfg));
  if (!c.read('review.md')?.trim()) errors.push('缺少 review.md');
  for (const { capability } of c.specChanges) {
    if (!/^[\w-]+$/.test(capability)) { errors.push(`能力名无效 ${capability}`); continue; }
    const spec = `specs/${capability}/spec.md`;
    const text = fs.existsSync(path.join(root, spec)) && fs.readFileSync(path.join(root, spec), 'utf8');
    if (!text || !new RegExp(`(?:change\\s+|来源[：:]\\s*)${id}\\b`, 'i').test(text)) errors.push(`请先将 ${id} 的变化和来源写入 ${spec}`);
  }
  if (errors.length) throw new CliError(errors.join('\n'), 2);
  const dir = `changes/archive/${c.dirName}`;
  const dest = path.join(root, dir);
  if (fs.existsSync(dest)) throw new CliError(`归档目录已经存在 ${dir}`, 2);
  const src = path.join(root, c.dir);
  const original = c.read('change.md');
  const updated = setFrontmatterField(original, 'status', 'archived');
  const record = `| ${today()} | 归档 | 归档完成 | cawf |`;
  const logTable = /(^## 记录\s*\n[\s\S]*?^\|[^\n]*事件[^\n]*\n(?:\|[^\n]*(?:\n|$))+)/m;
  if (!logTable.test(updated)) throw new CliError('缺少「记录」表', 2);
  const text = updated.replace(logTable, (m) => `${m.trimEnd()}\n${record}\n`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // 先准备完整文件，再移动目录。失败时恢复原目录与状态。
  const temp = path.join(src, `.cawf-${process.pid}.tmp`);
  fs.writeFileSync(temp, text, { flag: 'wx' });
  try { fs.renameSync(src, dest); } catch (e) { fs.unlinkSync(temp); throw e; }
  const moved = path.join(dest, path.basename(temp));
  try { fs.renameSync(moved, path.join(dest, 'change.md')); } catch (e) {
    fs.renameSync(dest, src);
    fs.unlinkSync(temp);
    throw e;
  }
  return { dir, status: 'archived' };
}
