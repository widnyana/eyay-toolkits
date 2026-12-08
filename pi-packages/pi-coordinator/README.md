# pi-coordinator

pi / omp skill for running a **coordinator**: you plan a job, hand each coding task to a separate `pi` worker over its RPC mode, verify every result yourself, and land passing work on local main as one squash commit per task. The coordinator never writes code itself.

The skill tree `skills/pi-coordinator/` is the single source of truth. The Claude Code plugin [`plugins/pi-coordinator/`](../../plugins/pi-coordinator/) carries a byte-identical copy, kept in sync by `bun scripts/check-drift.ts` (never edit the plugin copy by hand).

## Install

```bash
pi install /path/to/eyay-toolkits/pi-packages/pi-coordinator
# or from npm once published:
pi install npm:@widnyana/pi-coordinator
# or via omp:
omp install /path/to/eyay-toolkits/pi-packages/pi-coordinator
```

Requires `node`, `git`, `bash` and the `pi` CLI on PATH. Workers run slim (`scripts/slim-args.sh`): no packages except the bundled git guard (`scripts/guard/`), no skills, no context files.

## Usage

Invoke the coordinator skill whenever you want work fanned out: "be the coordinator", "spawn pi workers", "split this migration into worker tasks". The skill drives:

1. **Plan** — one task = one worktree = one squash commit; 1–3 files per task.
2. **Extract facts** — the coordinator greps and reads; the worker edits, it does not discover.
3. **Launch** — `scripts/launch.sh <unit>` creates `.worktrees/<prefix>/pi-<unit>` from the base ref and runs `scripts/pi-run.mjs`, which drives `pi --mode rpc`: tool cap, loop nudge, idle watchdog, and a baseline-aware verify gate (fails only on failures new vs the base ref).
4. **Watch** — `scripts/monitor.sh <unit>...` prints state changes and a guaranteed `DONE` line. In Claude Code run it with the Monitor tool; on pi or omp run it in a shell. `scripts/tail.sh` is a human-only live view. `scripts/progress.sh` is the human dashboard (state, tools/cap, idle, commits, dirty, gate, last action, warnings); `--json` for scripts.
5. **Gate every result yourself** — `git status`, diff review, `verify.log`, and the project's real checks. Never trust the worker's "pass" message.
6. **Land** — `scripts/land.sh <unit>` refuses a dirty worktree, pre-checks the merge, squash merges onto the base branch with the worker's first commit message, removes worktree and branch. Linear history, never pushes.
7. **Report** — what landed (hashes), what is open, the one thing the user must do.

## Files

| Path | Purpose |
|---|---|
| `skills/pi-coordinator/SKILL.md` | the coordinator skill (workflow, gating, failure handling) |
| `skills/pi-coordinator/scripts/` | `launch.sh`, `continue.sh`, `pi-run.mjs`, `monitor.sh`, `tail.sh`, `progress.sh`, `progress.mjs`, `land.sh`, `slim-args.sh`, `guard/`, `lib/` (incl. `lib/status.mjs`) |
| `skills/pi-coordinator/references/prompt-template.md` | worker prompt skeleton and sizing rules |
| `skills/pi-coordinator/tests/`, `skills/pi-coordinator/test.sh` | monitor and baseline tests, script syntax check |
| `tests/land.test.ts` | smoke test: runs `land.sh` against scratch git repos |
| `agents/pi-coordinator-worker.md` | worker agent definition from the earlier sub-agent design; the skill no longer uses it |

## Worker extensions (opt-in)

Slim workers load only the git guard by default. Two opt-ins add tool schemas to every worker turn:

| Variable | Adds |
|---|---|
| `PI_WORKER_LSP=1` | pi-lsp extension (LSP diagnostics and symbols) |
| `PI_WORKER_CODEGRAPH=1` | codegraph extension |

`PI_LSP_EXT` / `PI_CODEGRAPH_EXT` override the extension paths; a missing path warns and is skipped. Codegraph indexes are per checkout: a worker in a worktree has none, so its prompt must pass `projectPath` of the main checkout.

## Test

```bash
bash skills/pi-coordinator/test.sh
node --experimental-strip-types tests/land.test.ts
node --test tests/*.test.mjs
node --test tests/status.test.mjs
node --test tests/progress.test.mjs
node --test tests/pi-run.test.mjs
bun ../../scripts/check-drift.ts --check
```
