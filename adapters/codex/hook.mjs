import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkPaths, checkout, verifyQuick } from '../../cli/lib/client-hooks.mjs';

const exec = promisify(execFile);

function patchPaths(patch) {
  if (typeof patch !== 'string') throw new Error('无法读取 apply_patch 的 command');
  const lines = patch.trim().split(/\r?\n/);
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') throw new Error('无法识别补丁边界');
  const files = [];
  for (const line of lines) {
    if (!line.startsWith('*** ')) continue;
    if (line === '*** End of File') continue;
    const header = /^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/.exec(line);
    if (!header) throw new Error(`无法识别补丁操作 ${line}`);
    files.push(header[1]);
  }
  return files;
}

// 记录本会话放行过编辑，Stop 只在有编辑时验证。子 agent 的 hook 使用父会话的 session_id。
async function editMarker(root, sessionID) {
  const name = createHash('sha256').update(String(sessionID)).digest('hex').slice(0, 32);
  const { stdout } = await exec('git', ['rev-parse', '--git-path', `cawf/codex-${name}`], { cwd: root });
  return path.resolve(root, stdout.trimEnd());
}

let event;
try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const root = await checkout(event.cwd);
  if (event.hook_event_name === 'PreToolUse' && event.tool_name === 'apply_patch') {
    await checkPaths(root, event.cwd, patchPaths(event.tool_input?.command));
    const marker = await editMarker(root, event.session_id);
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(marker, '');
  } else if (event.hook_event_name === 'Stop') {
    const marker = await editMarker(root, event.session_id);
    if (fs.existsSync(marker)) {
      try {
        await verifyQuick(root);
      } catch (e) {
        if (event.stop_hook_active) fs.rmSync(marker, { force: true });
        throw e;
      }
      fs.rmSync(marker, { force: true });
    }
    console.log('{}');
  }
} catch (e) {
  if (event?.hook_event_name === 'Stop') {
    // 验证仍失败时保留反馈，避免 Stop 自动续轮形成循环。
    console.log(JSON.stringify(event.stop_hook_active ? { systemMessage: e.message } : { decision: 'block', reason: e.message }));
  } else {
    console.error(e.message);
    process.exitCode = 2;
  }
}
