#!/usr/bin/env bash
# usage: progress.sh [--once] [--interval N] [--base B] [--prefix P] [--json] [unit...]
# Human-facing live table of every worker under $PI_WORK (state, tools/cap, idle, git progress,
# gate, last action) with warnings for the failure modes the driver knows. Read-only.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
exec node "$HERE/progress.mjs" "$@"
