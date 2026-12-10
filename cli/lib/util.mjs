// 通用工具：git 调用、参数解析、glob 匹配、级别与状态。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

export class CliError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

export const LEVELS = ['L0', 'L1', 'L2', 'L3'];
export const levelRank = (l) => LEVELS.indexOf(l);

export const STATUSES = ['draft', 'approved', 'in-progress', 'implemented', 'accepted', 'archived'];
export const TERMINAL = ['rejected', 'abandoned'];
export const statusRank = (s) => STATUSES.indexOf(s);

/** 解析命令参数；未知参数报错而不是忽略。 */
export function args(argv, options, { positionals = true } = {}) {
  try {
    return parseArgs({ args: argv, options, allowPositionals: positionals, strict: true });
  } catch (e) {
    throw new CliError(e.message);
  }
}

/** 运行 git，参数以数组传递，不经过 shell。 */
export function git(gitArgs, { cwd, allowFail = false } = {}) {
  const r = spawnSync('git', gitArgs, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error || r.status !== 0) {
    if (allowFail) return null;
    const detail = r.error ? r.error.message : (r.stderr || '').trim();
    throw new CliError(`git ${gitArgs.join(' ')} 失败：${detail}`);
  }
  return r.stdout;
}

export const lines = (text) => (text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

export function repoRoot(cwd = process.cwd()) {
  const out = git(['rev-parse', '--show-toplevel'], { cwd, allowFail: true });
  return out ? out.trim() : path.resolve(cwd);
}

export function readIfExists(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** 读取某个提交中的文件；不存在时返回 null。 */
export function showAt(root, ref, file) {
  return git(['show', `${ref}:${file}`], { cwd: root, allowFail: true });
}

/** 当前分支：--branch 参数 > GITHUB_HEAD_REF（PR 的 CI）> git > GITHUB_REF_NAME（push 的 CI）。 */
export function currentBranch(root, explicit) {
  if (explicit) return explicit;
  if (process.env.GITHUB_HEAD_REF) return process.env.GITHUB_HEAD_REF;
  const out = git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, allowFail: true });
  const name = out ? out.trim() : 'HEAD';
  if (name === 'HEAD' && process.env.GITHUB_REF_NAME) return process.env.GITHUB_REF_NAME;
  return name;
}

/** 运行任意程序（不经过 shell）；失败时返回 null。 */
export function runQuiet(cmd, cmdArgs, { cwd } = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd, encoding: 'utf8', timeout: 8000 });
  return r.error || r.status !== 0 ? null : r.stdout;
}

export const isAncestor = (root, a, b) =>
  git(['merge-base', '--is-ancestor', a, b], { cwd: root, allowFail: true }) !== null;

export const today = () => new Date().toISOString().slice(0, 10);

/** 从分支名判断它属于哪类工作：change/NNN-*、archive/NNN-*、l0/*，或其他。 */
export function branchContext(branch) {
  let m = branch.match(/^change\/(\d{3,})-/);
  if (m) return { kind: 'change', id: m[1] };
  m = branch.match(/^archive\/(\d{3,})-/);
  if (m) return { kind: 'archive', id: m[1] };
  if (branch.startsWith('l0/')) return { kind: 'l0', id: null };
  return { kind: 'other', id: null };
}

/** 默认分支的引用：优先 origin/HEAD 指向的分支，其次 origin/main、origin/master、main、master。 */
export function resolveMainRef(root) {
  const head = git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], { cwd: root, allowFail: true });
  if (head) return head.trim().replace(/^refs\/remotes\//, '');
  for (const ref of ['origin/main', 'origin/master', 'main', 'master']) {
    if (git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root, allowFail: true })) return ref;
  }
  return null;
}

const globCache = new Map();

/** glob 转正则：`**` 跨目录，`*` 不跨目录，`?` 单个字符。不含通配符的模式同时匹配同名目录下的文件。 */
export function globToRegExp(glob) {
  if (globCache.has(glob)) return globCache.get(glob);
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const atSegmentStart = i === 0 || glob[i - 1] === '/';
        if (atSegmentStart && glob[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  if (!/[*?]/.test(glob)) re += '(?:/.*)?';
  const result = new RegExp(`^${re}$`);
  globCache.set(glob, result);
  return result;
}

export const matchGlob = (glob, file) => globToRegExp(glob.replace(/^\.\//, '')).test(file);

// 每条边消费一个字符；null 是空转移。**/ 可以跳过，也可以在目录边界结束。
function globStates(pattern) {
  const states = [[]];
  const edge = (from, to, char) => states[from].push({ to, char });
  const state = () => states.push([]) - 1;
  let from = 0;
  for (const token of pattern.replace(/^\.\//, '').match(/(?:^|(?<=\/))\*\*\/|\*\*|./gu) ?? []) {
    const to = state();
    if (token === '**/') {
      const loop = state();
      edge(from, to, null);
      edge(from, loop, null);
      edge(loop, loop, '**');
      edge(loop, to, '/');
    } else if (token === '*' || token === '**') {
      edge(from, to, null);
      edge(from, from, token);
    } else {
      edge(from, to, token === '?' ? '*' : token);
    }
    from = to;
  }
  if (!/[*?]/.test(pattern)) {
    const to = state();
    edge(from, to, null);
    const suffix = state();
    edge(from, suffix, '/');
    edge(suffix, suffix, '**');
    edge(suffix, to, null);
    return { states, end: to };
  }
  return { states, end: from };
}

/** 同时遍历两个模式，只沿着可以消费同一字符的边前进。 */
export function globsOverlap(a, b) {
  const left = globStates(a);
  const right = globStates(b);
  const pending = [[0, 0]];
  const seen = new Set();
  while (pending.length) {
    const [i, j] = pending.pop();
    if (i === left.end && j === right.end) return true;
    const key = `${i}:${j}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const x of left.states[i]) {
      if (x.char === null) { pending.push([x.to, j]); continue; }
      for (const y of right.states[j]) {
        if (y.char === null) continue;
        if (x.char === y.char || x.char === '**' || y.char === '**' ||
            (x.char === '*' && y.char !== '/') || (y.char === '*' && x.char !== '/')) pending.push([x.to, y.to]);
      }
    }
    for (const y of right.states[j]) if (y.char === null) pending.push([i, y.to]);
  }
  return false;
}

const realpathOrNull = (p) => {
  try { return fs.realpathSync(p); } catch { return null; }
};

/**
 * 把路径转为相对仓库根目录、以 / 分隔的形式；在仓库外时返回 null。
 * 从路径向上找到实际位置就是仓库根的目录，因此 /var 与 /private/var 这类别名路径也能识别；
 * 仓库内的部分保持原样，交给调用方检查符号链接。
 */
export function toRepoPath(root, file) {
  const realRoot = realpathOrNull(root) ?? path.resolve(root);
  const rest = [];
  let dir = path.resolve(root, file);
  while (dir !== root && realpathOrNull(dir) !== realRoot) {
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    rest.unshift(path.basename(dir));
    dir = parent;
  }
  return rest.join('/');
}

export function table(header, rows) {
  const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
  ].join('\n');
}
