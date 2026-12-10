#!/usr/bin/env bash
# 把 controlled-agent-workflow 安装到目标项目。
# 用法：install.sh [目标项目目录] [--with-dashboard] [--with-codex] [--with-opencode]
# 只补缺失的文件，不覆盖已有文件；.workflow/ 与 .agents/skills/ 下的脚手架文件会更新到最新版本。
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
target=''
dashboard=false
adapters=()
for arg in "$@"; do
  case "$arg" in
    --with-dashboard) dashboard=true ;;
    --with-codex) adapters+=(codex) ;;
    --with-opencode) adapters+=(opencode) ;;
    -*) echo "未知选项 $arg" >&2; exit 1 ;;
    *) if [ -n "$target" ]; then echo '只能指定一个目标目录' >&2; exit 1; fi; target="$arg" ;;
  esac
done
DEST="$(cd "${target:-.}" && pwd -P)"
if [ "$dashboard" = true ] && [ ! -f "$SRC/dashboard/server.mjs" ]; then
  echo '此安装源未包含面板，请从完整脚手架运行 cawf init --with-dashboard' >&2
  exit 1
fi
DEF="$SRC/workflow"
SKILLS="$SRC/skills"
names=()
if [ -f "$SRC/flows.md" ]; then
  DEF="$SRC"
  SKILLS="$SRC/../.agents/skills"
  while IFS= read -r name; do names+=("$name"); done < "$SRC/skills.list"
else
  for dir in "$SKILLS"/*/; do names+=("$(basename "$dir")"); done
fi
for name in "${names[@]}"; do
  if [[ ! "$name" =~ ^[a-z0-9][a-z0-9-]*$ ]] || [ ! -f "$SKILLS/$name/SKILL.md" ]; then
    echo "无效的 skill：$name" >&2
    exit 1
  fi
done

if [ "$SRC" = "$DEST" ]; then
  echo "目标目录不能是脚手架仓库本身" >&2
  exit 1
fi

created=()
skipped=()

copy_if_absent() { # $1 源文件  $2 目标文件
  if [ -e "$2" ]; then
    skipped+=("${2#"$DEST"/}")
  else
    mkdir -p "$(dirname "$2")"
    cp "$1" "$2"
    created+=("${2#"$DEST"/}")
  fi
}

# 1. 工作流定义、角色、模板：属于脚手架，总是更新
if [ "${#adapters[@]}" -gt 0 ] || [ -d "$DEST/.workflow/adapters" ]; then
  node "$SRC/cli/lib/install-adapters.mjs" "$SRC" "$DEST" ${adapters[@]+"${adapters[@]}"}
fi
mkdir -p "$DEST/.workflow"
if [ "$DEF" != "$DEST/.workflow" ]; then
  cp "$DEF/flows.md" "$SRC/cawf" "$SRC/install.sh" "$DEST/.workflow/"
  mkdir -p "$DEST/.workflow/cli/lib"
  cp "$SRC/cli/cawf.mjs" "$DEST/.workflow/cli/"
  cp "$SRC"/cli/lib/*.mjs "$DEST/.workflow/cli/lib/"
  if [ "$dashboard" = true ] || { [ -f "$DEST/.workflow/dashboard/server.mjs" ] && [ -f "$SRC/dashboard/server.mjs" ]; }; then
    mkdir -p "$DEST/.workflow/dashboard"
    cp -R "$SRC/dashboard/." "$DEST/.workflow/dashboard/"
  fi
  printf '%s\n' "${names[@]}" > "$DEST/.workflow/skills.list"
  # 旧版本安装过、现已合并进 flows.md 和 skills 的文件，删除以免新会话读到过时规则
  rm -f "$DEST/.workflow/stages.md" "$DEST/.workflow/risk.md"
  rm -rf "$DEST/.workflow/roles" "$DEST/.workflow/templates"
  cp -R "$DEF/roles" "$DEF/templates" "$DEST/.workflow/"

  # 2. Skills（Agent Skills 标准）：只更新脚手架提供的 skill，不动项目自己的 skill
  mkdir -p "$DEST/.agents/skills"
  for name in "${names[@]}"; do
    rm -rf "$DEST/.agents/skills/$name"
    cp -R "$SKILLS/$name" "$DEST/.agents/skills/$name"
  done
fi

# 3. Claude Code 读取 .claude/skills：建软链接；已有该目录时逐个链接
if [ -L "$DEST/.claude/skills" ] || [ ! -e "$DEST/.claude/skills" ]; then
  mkdir -p "$DEST/.claude"
  ln -sfn ../.agents/skills "$DEST/.claude/skills"
else
  for name in "${names[@]}"; do
    ln -sfn "../../.agents/skills/$name" "$DEST/.claude/skills/$name"
  done
fi

# 4. 项目文件：只在缺失时创建
copy_if_absent "$DEF/templates/AGENTS.md" "$DEST/AGENTS.md"
copy_if_absent "$DEF/templates/workflow.config.json" "$DEST/workflow.config.json"
copy_if_absent "$DEF/templates/pull_request_template.md" "$DEST/.github/pull_request_template.md"
if [ -e "$DEST/CLAUDE.md" ]; then
  skipped+=("CLAUDE.md")
else
  echo '@AGENTS.md' > "$DEST/CLAUDE.md"
  created+=("CLAUDE.md")
fi
mkdir -p "$DEST/product/adr" "$DEST/specs" "$DEST/changes/archive"
for d in product/adr specs changes/archive; do
  [ -e "$DEST/$d/.gitkeep" ] || touch "$DEST/$d/.gitkeep"
done

echo "已安装到 $DEST"
echo "  更新：.workflow/、.agents/skills/、.claude/skills"
if [ -f "$DEST/.workflow/dashboard/server.mjs" ]; then echo '  项目面板：.workflow/cawf dashboard'; fi
for client in codex opencode; do
  if [ -f "$DEST/.workflow/adapters/$client/enabled" ]; then echo "  已安装 $client 适配器"; fi
done
[ ${#created[@]} -gt 0 ] && printf '  新建：%s\n' "${created[@]}"
[ ${#skipped[@]} -gt 0 ] && printf '  已存在，未覆盖：%s\n' "${skipped[@]}"
echo
echo "下一步：在项目目录打开任意 AI 客户端，说“接入工作流”。"
