import fs from 'node:fs';
import path from 'node:path';
import { findById, hasAcceptance, hasChangeApproval, hasDesignApproval, parseAcceptance, parseTasks,
  pendingBlockingClarifications, pendingBlockingFindings } from './changes.mjs';
import { fileFloor, globFloor, isTestFile } from './config.mjs';
import { branchContext, CliError, git, LEVELS, levelRank, matchGlob, STATUSES, statusRank, TERMINAL, toRepoPath } from './util.mjs';

export function selectChange(changes, id) {
  const found = findById(changes, id);
  if (found.length !== 1 || found[0].missing) throw new CliError(`编号 ${id} 需要唯一的 change.md，找到 ${found.length} 个目录`);
  return found[0];
}

/** 只读 Git 管理或未忽略的测试文件，也能找到刚写好尚未提交的用例。 */
export function testIndex(root, cfg) {
  const files = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root }).split('\0');
  const index = new Map();
  for (const file of new Set(files.filter((f) => f && isTestFile(cfg, f)))) {
    const absolute = path.join(root, file);
    if (!fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile()) continue;
    const text = fs.readFileSync(absolute, 'utf8');
    if (text.includes('\0')) continue;
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      for (const [, tag] of line.matchAll(/\[(\d{3,}-AC\d+)\]/g)) {
        if (!index.has(tag)) index.set(tag, []);
        index.get(tag).push(`${file}:${i + 1}`);
      }
    }
  }
  return index;
}

export function traceChange(c, index) {
  const tasks = parseTasks(c.read('tasks.md')) ?? [];
  const evidence = parseAcceptance(c.read('acceptance.md'));
  return c.acs.map((ac) => ({ ac, tasks: tasks.filter((t) => t.acs.includes(ac)),
    tests: index.get(`${c.id}-${ac}`) ?? [], evidence: evidence.filter((r) => r.AC === ac) }));
}

function validPath(p) {
  return typeof p === 'string' && !!p && !p.split('/').some((s) => ['', '.', '..', '.git'].includes(s)) && !p.includes('\\');
}

function checkIdentity(c) {
  const errors = [];
  if (!c.dirId || c.id !== c.dirId || c.slug !== c.dirSlug) errors.push('编号和 slug 必须与目录名一致');
  if (!LEVELS.slice(1).includes(c.level)) errors.push('change 级别应为 L1–L3');
  if (![...STATUSES, ...TERMINAL].includes(c.status)) errors.push('status 无效');
  if (c.inArchive !== (c.status === 'archived')) errors.push('归档目录与 status 不一致');
  return errors;
}

function approvalErrors(c, requireDesign) {
  const errors = [];
  if (!hasChangeApproval(c)) errors.push('缺少批准 change 的记录与用户原话');
  if (pendingBlockingClarifications(c).length) errors.push('仍有阻塞澄清项');
  if (c.level === 'L3' && requireDesign && (!c.read('design.md')?.trim() || !hasDesignApproval(c))) errors.push('缺少 design.md 或批准 design 的记录');
  return errors;
}

function taskErrors(c, tasks, required) {
  if (!tasks?.length) return required ? ['缺少 tasks.md 中的任务'] : [];
  const errors = [];
  if (new Set(tasks.map((t) => t.id)).size !== tasks.length) errors.push('任务编号重复');
  for (const t of tasks) {
    if (!t.id || !t.title || !t.verify || !t.acs.length || t.acs.some((ac) => !c.acs.includes(ac))) {
      errors.push(`任务 ${t.id} 缺少编号、目标、有效 AC 或验证方式`);
    }
    if (statusRank(c.status) >= statusRank('implemented') && !t.done) errors.push(`任务 ${t.id} 尚未勾选完成`);
  }
  for (const ac of c.acs) if (!tasks.some((t) => t.acs.includes(ac))) errors.push(`${ac} 没有对应任务`);
  return errors;
}

export function checkChange(c, cfg, index) {
  if (c.missing || !c.frontmatter) return ['缺少 change.md 或 frontmatter'];
  const errors = checkIdentity(c);
  for (const field of ['capabilities', 'paths', 'depends_on']) {
    if (!Array.isArray(c.frontmatter[field])) errors.push(`${field} 必须是列表`);
  }
  if (c.dependsOn.some((id) => !/^\d{3,}$/.test(id) || id === c.id)) errors.push('depends_on 需要填写其他 change 的编号');
  if (TERMINAL.includes(c.status)) return errors;
  if (!c.title || c.title === '变更标题') errors.push('缺少变更标题');
  for (const key of ['级别理由', '背景', '范围', 'Spec 变化', '风险与回滚', '记录']) {
    if (!c.sections[key]?.trim()) errors.push(`缺少「${key}」内容`);
  }
  if (c.sections['级别理由']?.trim() === '一句话。' || /为什么要改。L1 写/.test(c.sections['背景']) ||
      /^\s*\*\*做\*\*：\s*\*\*不做\*\*：\s*$/.test(c.sections['范围']) || /`<capability>`/.test(c.sections['Spec 变化'])) {
    errors.push('请填写级别理由、背景、范围与 Spec 变化中的模板占位内容');
  }
  if (!c.paths.length || !c.paths.every(validPath)) errors.push('paths 应包含仓库内的有效路径');
  for (const p of c.paths.filter(validPath)) {
    const floor = globFloor(cfg, p);
    if (levelRank(floor) > levelRank(c.level)) errors.push(`${p} 的级别下限是 ${floor}`);
  }
  if (!c.acs.length || new Set(c.acs).size !== c.acs.length || /Given\s*…/.test(c.sections['验收标准'])) errors.push('需要非占位且编号唯一的 AC');
  const rank = statusRank(c.status);
  const designed = c.level === 'L3' && hasDesignApproval(c);
  if (rank >= statusRank('approved')) errors.push(...approvalErrors(c, designed || rank >= statusRank('in-progress')));
  const tasksRequired = c.level !== 'L1' && (designed || rank >= statusRank(c.level === 'L3' ? 'in-progress' : 'approved'));
  errors.push(...taskErrors(c, parseTasks(c.read('tasks.md')), tasksRequired));
  const accepted = rank >= statusRank('accepted') && c.level !== 'L1';
  if (c.status === 'accepted' && c.level === 'L1') errors.push('L1 从 implemented 直接归档');
  if (accepted && !hasAcceptance(c)) errors.push('缺少用户验收通过的记录');
  if ((accepted || c.inArchive) && !c.read('review.md')?.trim()) errors.push('缺少 review.md');
  if (pendingBlockingFindings(c.read('review.md')).length) errors.push('审查仍有阻塞发现');
  for (const row of traceChange(c, index)) {
    const manual = row.tasks.some((t) => /手[测动]|人工/.test(t.verify)) || row.evidence.some((r) => r['证据类型'] === '人工') ||
      (c.sections['验收标准'] ?? '').split('\n').some((line) => line.includes(`**${row.ac}**`) && /手测|人工/.test(line));
    if (!c.inArchive && rank >= statusRank('implemented') && !manual && !row.tests.length) errors.push(`${row.ac} 缺少 [${c.id}-${row.ac}] 测试或手测说明`);
    if (accepted && (row.evidence.length !== 1 || !row.evidence[0]['证据'] || !/^(通过$|未验证[（(].+[）)]$)/.test(row.evidence[0]['结论']))) errors.push(`${row.ac} 缺少有效验收证据或结论`);
  }
  return errors;
}

export function gate(root, changes, cfg, branch, input) {
  const file = toRepoPath(root, input);
  const deny = (reason) => { throw new CliError(`${input}：${reason}`, 2); };
  if (!file || !validPath(file)) deny('路径不在项目工作区');
  const parts = file.split('/');
  let prefix = root;
  for (const part of parts) {
    prefix = path.join(prefix, part);
    if (fs.lstatSync(prefix, { throwIfNoEntry: false })?.isSymbolicLink()) deny('请使用符号链接目标的实际路径');
  }
  const floor = fileFloor(cfg, file);
  const { kind, id } = branchContext(branch);
  const allowed = () => ({ file, floor, branch, allowed: true });
  const changePath = parts[0] === 'changes';
  const specPath = parts[0] === 'specs';
  if (kind === 'l0' && floor === 'L0' && !changePath && !specPath) return allowed();
  if (!id) deny('需要匹配的 change 分支，L0 路径使用 l0/ 分支');
  const name = branch.slice(branch.indexOf('/') + 1);
  if (!/^\d{3,}-[a-z0-9][a-z0-9-]*$/.test(name)) deny('分支名称无效');
  const ownDir = `changes/${name}/`;
  if (changePath && file.startsWith(ownDir)) return allowed();
  const found = findById(changes, id);
  if (found.length !== 1 || found[0].dirName !== name || !found[0].frontmatter) deny('分支没有唯一对应的 change');
  const c = found[0];
  if (checkIdentity(c).length) deny('change 编号、级别、状态或目录无效');
  const archiveReady = c.level === 'L1' ? kind === 'change' && ['implemented', 'archived'].includes(c.status) :
    kind === 'archive' && ['accepted', 'archived'].includes(c.status) && hasAcceptance(c);
  if (archiveReady && !approvalErrors(c, true).length && c.read('review.md')?.trim() && !pendingBlockingFindings(c.read('review.md')).length) {
    if (file.startsWith(`changes/archive/${name}/`) || file === 'product/prd.md' ||
        (specPath && c.specChanges.some((s) => file === `specs/${s.capability}/spec.md`))) return allowed();
  }
  if (kind !== 'change' || changePath || specPath) deny('仅允许操作本 change 的流程产物');
  if (!['approved', 'in-progress'].includes(c.status)) deny('change 尚未批准或不在实现阶段');
  const errors = approvalErrors(c, true);
  if (errors.length) deny(errors.join('，'));
  if (levelRank(c.level) < levelRank(floor)) deny(`路径级别下限为 ${floor}`);
  if (!c.paths.some((g) => validPath(g) && matchGlob(g, file))) deny('不在 change 的 paths 内');
  const taskIssues = taskErrors(c, parseTasks(c.read('tasks.md')), c.level !== 'L1');
  if (taskIssues.length) deny(taskIssues.join('，'));
  if (c.level === 'L3' && c.status === 'approved' && !isTestFile(cfg, file)) deny('独立测试阶段只允许修改测试文件，开始实现时应进入 in-progress');
  return allowed();
}
