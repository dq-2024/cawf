// 读取 workflow.config.json，计算文件与 glob 的级别下限。
import path from 'node:path';
import { CliError, LEVELS, levelRank, matchGlob, readIfExists } from './util.mjs';

/** 工作流控制文件：下限固定为 L2，配置不能调低（flows.md 第 2 节）。 */
export const CONTROL_FLOORS = [
  { glob: 'AGENTS.md', level: 'L2' },
  { glob: 'CLAUDE.md', level: 'L2' },
  { glob: 'workflow.config.json', level: 'L2' },
  { glob: '.github/workflows/**', level: 'L2' },
  { glob: '.githooks/**', level: 'L2' },
  { glob: '.workflow/**', level: 'L2' },
  { glob: '.claude/settings*.json', level: 'L2' },
  { glob: '.codex/**', level: 'L2' },
  { glob: '.opencode/**', level: 'L2' },
  { glob: 'opencode.json', level: 'L2' },
  { glob: 'opencode.jsonc', level: 'L2' },
  { glob: '.agents/skills/**', level: 'L2' },
  { glob: '.claude/skills/**', level: 'L2' },
];

const DEFAULT_TEST_GLOBS = ['**/*.test.*', '**/*.spec.*', '**/test/**', '**/tests/**', '**/__tests__/**'];

export function parseConfig(text, source = 'workflow.config.json') {
  let raw = {};
  if (text != null) {
    try {
      raw = JSON.parse(text);
    } catch (e) {
      throw new CliError(`${source} 不是合法 JSON：${e.message}`);
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CliError(`${source} 应为对象`);
  const floors = raw.risk?.path_floor ?? [];
  if (!Array.isArray(floors)) throw new CliError(`${source} 中 risk.path_floor 应为数组`);
  for (const f of floors) {
    if (!f || typeof f.glob !== 'string' || !f.glob.trim() || !LEVELS.includes(f.level)) {
      throw new CliError(`${source} 中 risk.path_floor 的条目无效：${JSON.stringify(f)}`);
    }
  }
  for (const list of [raw.risk?.l0_allow ?? [], raw.test_globs ?? DEFAULT_TEST_GLOBS]) {
    if (!Array.isArray(list) || list.some((g) => typeof g !== 'string' || !g.trim())) {
      throw new CliError(`${source} 中路径规则必须是非空字符串的数组`);
    }
  }
  const commands = raw.commands ?? {};
  if (typeof commands !== 'object' || Array.isArray(commands) || Object.values(commands).some((v) => typeof v !== 'string')) {
    throw new CliError(`${source} 中 commands 必须是命令字符串的映射`);
  }
  return {
    commands,
    pathFloor: floors,
    l0Allow: raw.risk?.l0_allow ?? [],
    testGlobs: raw.test_globs ?? DEFAULT_TEST_GLOBS,
  };
}

export function loadConfig(root) {
  const text = readIfExists(path.join(root, 'workflow.config.json'));
  if (text === null) throw new CliError('找不到 workflow.config.json，请先运行 cawf init');
  return parseConfig(text);
}

const maxLevel = (levels) => levels.reduce((a, b) => (levelRank(b) > levelRank(a) ? b : a));

/** 单个文件的级别下限：命中 path_floor 或控制文件时取最高；否则在 l0_allow 内为 L0，其余为 L1。 */
export function fileFloor(cfg, file) {
  const hits = [...CONTROL_FLOORS, ...cfg.pathFloor].filter((f) => matchGlob(f.glob, file)).map((f) => f.level);
  if (hits.length) return maxLevel(hits);
  return cfg.l0Allow.some((g) => matchGlob(g, file)) ? 'L0' : 'L1';
}

/** 为 glob 生成几条代表路径：`**` 分别取一层与多层，`*`、`?` 取占位名。 */
function globSamples(glob) {
  let samples = [''];
  for (const token of glob.replace(/^\.\//, '').match(/(?:^|(?<=\/))\*\*\/|\*\*|[*?]|[^*?]+/g) ?? []) {
    const options = token === '**/' ? ['', '_/_/'] : token === '**' ? ['_', '_/_'] : /^[*?]$/.test(token) ? ['_'] : [token];
    samples = samples.flatMap((s) => options.map((o) => s + o));
  }
  return samples;
}

/**
 * change 的某条 paths glob 的级别下限：只有 glob 整体落在高下限路径内时才提高，
 * 例如 `src/auth/**`；`src/**` 这类可能包含高下限文件的目录仍为 L1，具体文件由 gate 逐个判断。
 */
export function globFloor(cfg, glob) {
  if (!/[*?]/.test(glob)) return fileFloor(cfg, glob);
  return globSamples(glob).map((s) => fileFloor(cfg, s)).reduce((a, b) => (levelRank(b) < levelRank(a) ? b : a));
}

export const isTestFile = (cfg, file) => cfg.testGlobs.some((g) => matchGlob(g, file));
