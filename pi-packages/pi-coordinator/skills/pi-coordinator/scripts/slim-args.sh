#!/usr/bin/env bash
# Sourced by launch.sh / continue.sh. Default worker flags: no pi packages, skills, prompt templates
# or context files (the prompt carries every rule), thinking off; keep only the git guard extension.
# Without this each worker loads every installed package (design-thinking, subagents, web access...):
# bigger prompts per turn, extra ceremony, and workers that spawn their own sub-agents.
# Override with PI_EXTRA_ARGS (set it to " " to run the full default pi).
# Default guard: scripts/guard/block-forbidden-git-add.ts, shipped with this skill (a verbatim copy of the
# pi-packages/block-forbidden-git-add extension, kept in sync by scripts/check-drift.ts). Set PI_GUARD_EXT to use another.
# The guard is structural: launch refuses to run without it (stage-all would otherwise be blocked by
# prompt text only). Explicit opt-out: PI_GUARD_EXT=off.
# Opt-in extras: PI_WORKER_LSP=1 adds the pi-lsp extension, PI_WORKER_CODEGRAPH=1 adds the codegraph
# extension; paths overridable with PI_LSP_EXT / PI_CODEGRAPH_EXT; a missing path warns and is skipped.
GUARD=${PI_GUARD_EXT:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/guard/block-forbidden-git-add.ts}
if [ -z "${PI_EXTRA_ARGS:-}" ]; then
  PI_EXTRA_ARGS="--no-extensions --no-skills --no-prompt-templates --no-context-files --thinking ${PI_THINKING:-off}"
  if [ "$GUARD" = "off" ]; then echo "slim-args: git guard disabled by PI_GUARD_EXT=off — stage-all is NOT blocked structurally" >&2
  elif [ -f "$GUARD" ]; then PI_EXTRA_ARGS="$PI_EXTRA_ARGS -e $GUARD"
  else echo "slim-args: git guard not found at $GUARD — refusing to launch (set PI_GUARD_EXT to the guard path, or PI_GUARD_EXT=off to force)" >&2; exit 1
  fi
  if [ "${PI_WORKER_LSP:-0}" = "1" ]; then
    ext=${PI_LSP_EXT:-$HOME/.pi/agent/npm/node_modules/pi-lsp/extensions/pi-lsp/index.ts}
    if [ -f "$ext" ]; then PI_EXTRA_ARGS="$PI_EXTRA_ARGS -e $ext"
    else echo "slim-args: LSP extension not found at $ext — skipped (set PI_LSP_EXT)" >&2; fi
  fi
  if [ "${PI_WORKER_CODEGRAPH:-0}" = "1" ]; then
    ext=${PI_CODEGRAPH_EXT:-$HOME/.pi/agent/npm/node_modules/pi-codegraph-extension/dist/codegraph.js}
    if [ -f "$ext" ]; then PI_EXTRA_ARGS="$PI_EXTRA_ARGS -e $ext"
    else echo "slim-args: codegraph extension not found at $ext — skipped (set PI_CODEGRAPH_EXT)" >&2; fi
  fi
fi
export PI_EXTRA_ARGS
