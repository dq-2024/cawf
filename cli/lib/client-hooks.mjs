// 客户端只负责翻译事件。路径许可与项目验证始终交给当前 worktree 的 CLI。
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findById, loadWorktreeChanges } from './changes.mjs';
import { loadConfig } from './config.mjs';
import { branchContext, currentBranch } from './util.mjs';

const exec = promisify(execFile);

export async function checkout(cwd) {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw new Error('客户端未提供绝对工作目录');
  const { stdout } = await exec('git', ['rev-parse', '--show-toplevel'], { cwd });
  return stdout.trimEnd();
}

async function cawf(root, args) {
  try {
    await exec(path.join(root, '.workflow/cawf'), args, {
      cwd: root, maxBuffer: 32 * 1024 * 1024, timeout: 120000,
    });
  } catch (e) {
    const output = [e.stdout, e.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`cawf ${args[0]} 失败\n${(output || e.message).slice(-4000)}`);
  }
}

export async function checkPaths(root, cwd, files) {
  if (!Array.isArray(files) || !files.length) throw new Error('编辑请求缺少可核对的路径');
  for (const file of new Set(files)) {
    if (typeof file !== 'string' || !file.trim()) throw new Error('无效的编辑路径');
    await cawf(root, ['gate', '--', path.resolve(cwd, file)]);
  }
}

// L3 的 approved 阶段只写独立测试，测试按设计应当失败，自动验证会诱导改弱测试。
function testFirstStage(root) {
  const { kind, id } = branchContext(currentBranch(root));
  if (kind !== 'change') return false;
  const found = findById(loadWorktreeChanges(root), id);
  return found.length === 1 && found[0].level === 'L3' && found[0].status === 'approved';
}

export async function verifyQuick(root) {
  if (!loadConfig(root).commands.quick?.trim() || testFirstStage(root)) return;
  await cawf(root, ['verify', '--quick']);
}
