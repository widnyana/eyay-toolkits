---
name: pi-coordinator
description: Run as coordinator that plans a job, hands each coding task to a separate `pi` worker over its RPC mode, watches the workers with a Monitor, verifies every result itself, and lands passing work on local main as one squash commit per task. Use this whenever the user says "use pi", "spawn pi", "delegate to pi", "be the coordinator", "fan out workers", wants many small code changes done by cheap parallel agents, or wants a sweep or migration split into worker-sized tasks, even if they do not name the skill. The coordinator never writes code itself.
---

# pi-coordinator

`<skill-dir>` below is this skill's base directory.

You plan, delegate, watch, verify and land. The `pi` workers type the code. You never trust a worker's own "pass" report: you re-run the checks. The user keeps you as manager, so do not finish a worker's task yourself; send it back with a sharper prompt.

## Hard rule: you never write code

Every code change goes through a `pi` worker. No exception for size, urgency, or "faster to do it myself".

- Forbidden: Edit, Write, NotebookEdit, `sed -i`, shell redirects or heredocs into repo files, `git apply`, `git restore`/`checkout` of files, or any other path that changes source, tests, config or build files in the primary checkout or a worktree. This covers one-line fixes, fmt fixups, merge conflicts, and finishing a worker's half-done task.
- Allowed writes: the plan file under `docs/plans/` and prompt files under `$PI_WORK`. Allowed git: `land.sh`, `git worktree`, `git status`, `git log`, `git diff`.
- Allowed reads: grep, codegraph, reading files, running checks.
- If a task cannot be delegated, report it to the user and stop.

Why this shape: a cheap model (as configured in `~/.pi/agent/settings.json` under `defaultModel`) is slow and ceremonial. In past runs it spent 30 to 60 tool calls on 2 line fixes, looped on one read, hung mid output, reported "tests pass" when they failed, and left files uncommitted. The fixes are all structural: tiny tasks, exact edits in the prompt, a driver that enforces a tool cap and kills loops and stalls, a monitor, and a verify gate you own.

## Workflow

1. **Break down.** Write the plan (project convention: plan file under `docs/plans/`). One task = one worktree = one squash commit. Aim for 1 to 3 files per task. Tasks that touch the same files run in sequence; disjoint ones run in parallel (2 to 3 at a time is plenty for Rust builds).
2. **Extract facts yourself.** Grep, run the codegraph or a script, read the code. Put exact file paths, line hints, old text and new text into the prompt. The worker should edit, not discover.
3. **Write one prompt file per task** to `$PI_WORK/<unit>.txt` (default `$TMPDIR/pi-work`). Use the Write tool, not a shell heredoc, when the prompt mentions commands a git guard blocks. Use `references/prompt-template.md`. Append the project's forbidden-phrase line to every prompt if the user gave one.
4. **Launch in the background**, one per task:
   `PI_VERIFY_CMD='<checks>' nohup <skill-dir>/scripts/launch.sh <unit> > $PI_WORK/run-<unit>.log 2>&1 &`
   It creates `.worktrees/<prefix>/pi-<unit>` from main and runs `scripts/pi-run.mjs`, which drives `pi --mode rpc --no-session` (plus `--model <model>` only when one is set) over JSONL (send `prompt`, wait for `agent_settled`, read `get_last_assistant_text`). The driver enforces `MAXTOOLS` (default 60: abort, then ask for a 4 line wrap up), nudges once or twice when any earlier tool call is repeated a third time (workers re-read ranges out of order), and ends a worker silent for 6 minutes.
   **Driver gate (the main speed lever).** With `PI_VERIFY_CMD` set, the worker only edits and commits. On each settle the driver itself checks a clean tree, a commit on `PI_BASE..HEAD` (default `main`), then runs `PI_VERIFY_CMD` in the worktree. **Baseline-aware:** before the first turn the driver runs `PI_VERIFY_CMD` once on `PI_BASE` (a throwaway worktree, cached per base+cmd in `$PI_WORK/baseline-*.json` and shared by every worker of the job) and fails a worker only on failure lines *new* vs that baseline — a dirty repo (pre-existing lint errors, a failing test) no longer masks results. Set `PI_BASELINE_PREP` if the baseline worktree needs deps installed first (e.g. `bun install --frozen-lockfile`). A failure goes back to the same pi session with only the new failure lines (up to `PI_VERIFY_ROUNDS`, default 2), so the worker keeps its context and you skip a round trip. Pass writes `out-<unit>/verify.ok` (verified HEAD sha) and `verify.log` (with a baseline-diff note); exit 4 means still failing after all rounds. Every tool call is one LLM turn (10 to 25 s on the default model), so a worker that runs its own checks costs 2 to 3 turns plus the run, and you ran them again anyway. If the baseline can't run at all (missing tool, prep failed), the gate fails open and says so in `verify.log` — the driver warns at pre-flight.
   **Scope the gate to the change.** Whole-project `npm run check` / `make test-db` pulls in unrelated noise and slows every round. Match the repo's own convention (many repos lint only staged files via lint-staged): lint the changed files, `go test -run '<task tests>'`, never the whole suite on a dirty tree. A tight gate is also the speed lever: the baseline worktree build shares nothing, so keep that command cheap too.
   **Pre-flight is automatic.** `launch.sh` aborts on missing `node` or a missing `PI_BASE` ref, and refuses to launch without the git guard unless `PI_GUARD_EXT=off`, and checks the guard before it creates the worktree, so a refused launch leaves nothing behind; the guard ships inside the skill (`scripts/guard/`), so a plugin install needs no repo checkout; it warns when `MAXTOOLS`, `PI_VERIFY_CMD` or `PI_BASELINE_PREP` are unset. Fix the warnings or accept them consciously — do not let workers discover a broken toolchain mid-run.
   Workers run **slim** by default (`scripts/slim-args.sh`, passed through `PI_EXTRA_ARGS`): no pi packages except the git guard, no skills, no prompt templates, no context files, thinking off. A full pi loads every installed package (design-thinking, sub-agents, web access, codegraph) and the global AGENTS/CLAUDE files: bigger prompts every turn, ceremony, and once a worker spawned its own "test-fix agent". The prompt must therefore carry every rule (commit style, forbidden git commands, no co-author line). Raise `PI_THINKING=low` only for a task that needs reasoning.
   Follow-ups and multi-part features: `nohup scripts/continue.sh <unit> <prompt-name> [prefix] &` runs another worker in the existing worktree (same `out-<unit>`, so the same Monitor command works). A feature that must land atomically (schema change plus every writer plus tests) is one worktree with several worker runs, landed once with `SUBJ=... BODY=...` on `land.sh`.
   Parallelize disjoint parts of one feature: branch a second worktree from the feature branch (`git worktree add .worktrees/<prefix>/pi-<unit>-fe -b <prefix>/pi-<unit>-fe <prefix>/pi-<unit>`), run the frontend part there while the Rust part runs in the first, then cherry-pick its commits onto the feature branch. Cargo builds share `CARGO_TARGET_DIR` (one target dir for all workers saves full rebuilds; builds take turns on its lock, which shows as idle time).
5. **Start the Monitor in the same turn as the launch.** Never launch workers without it; the user wants to see progress.
   Monitor command: `<skill-dir>/scripts/monitor.sh <unit> <unit>...` with `timeout_ms: 1800000`; re-arm on expiry while workers still run. It polls every 10 s, prints state transitions as they happen (`running` → `gate round n: failed, sending back` → …), and a guaranteed `DONE: <outcome> — <first 160 chars of the worker's summary>` line the moment `result.txt` appears — the driver writes it on every exit path (crashes included), so DONE always arrives. Outcome is one of `VERIFIED`, `SETTLED-UNVERIFIED` (no gate), `CAPPED`, `VERIFY-FAILED`, `TIMEOUT`, `STALLED`, `ERROR`, `EXITED(code)` — settled and verified are distinct; trust the outcome line, not the worker's message. Tool count and idle seconds still print every 90 s. For human eyes only (quality check, not for agents), `<skill-dir>/scripts/tail.sh <unit>...` follows the worker's raw stream live: streaming assistant text, tool calls, errors, and the final result. `events.jsonl` lines carry `"t"` (ms): use them to see where a slow run spent its time. Long idle is normal while `cargo` compiles; check `ps` before calling it a hang. A worker whose tool fails three times in a row with the same first-call error is aborted with `OUTCOME: ERROR` instead of burning the tool budget.
   For humans: `<skill-dir>/scripts/progress.sh [--once] [unit...]` prints a live table of every worker under `$PI_WORK` — state, tools/cap, idle, commits, dirty, gate and last action — with warnings for capped workers, provider timeouts, and a VERIFIED with no new commit. `--json` for scripts. Read-only; agents keep using monitor.sh.
   **Monitor guard.** The monitor reads the same `$PI_WORK` as the launch: export it in the shell you ran `launch.sh` from, or leave it unset everywhere — a mismatch is the #1 cause of endless `out-<unit>: starting` with `tools=0`. The script guards the rest: if `out-<unit>/` has no driver output it prints a remedy line every 90 s (`check $PI_WORK/run-<unit>.log; PI_WORK must match the launch shell; relaunch: launch.sh <unit>`), and if no worker produces anything for 5 minutes it exits 1. If you see that line more than once, or the monitor exits 1, **do not just re-arm the Monitor**: the driver never started — read `run-<unit>.log` (with the launch shell's `PI_WORK`), fix the cause (missing `node`, bad `PI_BASE`, refused git guard, wrong `PI_WORK`), and run `launch.sh <unit>` again.
6. **Gate each result yourself** (do not rely on the worker's last message):
   - `git status --short` in the worktree: nothing uncommitted. Verify the commit, not the dirty tree.
   - `git --no-pager diff main...<branch>`: only expected files, no generated or forbidden paths.
   - Run the project's real checks (project CLAUDE.md verification stack). Frontend: type check with 0 errors plus tests. Rust: fmt, clippy, `cargo check --tests`, unit tests, integration tests on a private database. When `out-<unit>/verify.ok` equals the worktree HEAD, the driver already ran them — including the baseline-diff pass (trusted code, not the worker's claim): read `verify.log` for the verdict and its baseline note instead of re-running. Checks outside `PI_VERIFY_CMD` (e.g. integration tests on a private DB) you still run.
   - Run clippy exactly as the repo hook does (bliss: lib only, no `--tests`; test code has many pre-existing `expect` hits). Read the diff, not just the checks: one worker put a new item between `#[allow(...)]` and the fn it guarded; tests passed, clippy failed.
   - A worker's final message can be noise ("waiting for the test-fix agent") or claim a commit it never made. Trust `git status` and `git log main..HEAD` in the worktree only.
   - Plain `cargo fmt` (and `rustfmt` on a test file, through `mod common`) reformats files the task never touched when main is not fmt-clean. Tell workers `rustfmt --edition 2024 <changed files>`. If stray files show up, send the worker back to restore them before landing.
   - After several lands that touch the same files, run one combined gate on a detached worktree of the new main: the fixes were only verified one by one.
7. **Land.** `VERIFY_CMD='<your checks>' <skill-dir>/scripts/land.sh <unit>`: refuses a dirty worktree, runs the checks (skipped when `verify.ok` matches HEAD), pre-checks the merge with `git merge-tree --write-tree`, squash merges onto local main with the worker's first commit message, removes worktree and branch. It lands on `PI_BASE` (default `main`) and refuses, changing nothing, when the primary checkout is on another branch. Linear history, no merge commits, never push unless the user's wrap up line says so. If it fails, send the worker a new prompt (see below); do not patch it yourself.
   The squash runs in the primary checkout. If another session has uncommitted edits there in a file your branch touches, git refuses ("local changes would be overwritten") and nothing changes. Never stash, restore or overwrite that session's files, and never move the main ref behind its back (its stale index would revert your work on its next commit). Before relying on the primary tree, check `git status` there and `ps` for other agent sessions; ask the user who commits those files.
8. **Report** in the user's reply style: what landed (hashes), what is open, the one thing the user must do.

## When a worker fails

- Exit 4 (gate still red after the send-backs) or `VERIFY-FAILED` outcome, or wrong behavior: write a new prompt that quotes the exact failing output (`verify.log` — the *new* failure lines vs baseline) and the exact fix, and run it with `continue.sh`.
- Looped, stalled or capped (`CAPPED` outcome): the task was too big or the prompt too vague. Split it and give exact edits.
- Changed behavior it was not asked to change: send it back with the original behavior stated as a rule.
- Left a follow-up uncommitted: land a follow-up commit through a worker. `land.sh` already refuses dirty worktrees.

## Tasks that do not fit a worker well

- Bespoke single-file authoring: still a worker task. Put the full content in the prompt; the worker writes and commits it. Never write it yourself.
- A task you cannot express as exact edits: investigate more or split it first. A vague prompt is how a worker burns its tool cap on discovery.

## Defaults and rules

- Model: left to `pi`'s own configured default (`~/.pi/agent/settings.json`, or a repo-local `.pi/settings.json` override) unless the user names one in their request — in that case, export `PI_MODEL=<model>` before running `launch.sh`/`continue.sh` so every worker in the job uses it. Keep it everywhere if the user said so.
- Rules to put in every worker prompt: do not explore, read only named files, `grep -n` then a 30 line window, never read the same range twice, one `edit` call per file with all its changes, no checks when gated, hard tool cap, no narration, exact final message format, commit by explicit file path in the project's commit style, no co-author line if the user forbids it.
- Never edit generated files; use the project's codegen. Never use stage-all commands; stage by explicit path (the git guard is on by default and `launch.sh` refuses to run without it; `PI_GUARD_EXT=off` forces it off).
- Docs may be hook blocked from staging: a worker writes them; tell the user to stage.
- Where the backend looks wrong or the intent is unclear, report it to the user instead of fixing it.
- Keep your own messages short; progress belongs in the Monitor.

## Files

- `scripts/pi-run.mjs` (+ `scripts/lib/baseline.mjs`): one RPC worker run (tool cap, loop nudge, idle watchdog, baseline-aware driver gate). Exit 0 settled (and verified when gated), 1 error, 2 timeout, 3 stalled, 4 verify failed. `result.txt` always carries `OUTCOME: <verdict>` as its first line — on every exit path; `state.txt` carries the phase transitions. `test.sh` smoke-tests the baseline-diff logic and script syntax.
- `scripts/launch.sh`, `scripts/monitor.sh`, `scripts/land.sh`: launch, watch, land.
- `scripts/tail.sh`: human-only live output (`tail -f` of events.jsonl, pretty printed); agents keep using monitor.sh.
- `scripts/progress.sh` (+ `progress.mjs`, `lib/status.mjs`): human-facing live progress dashboard over `$PI_WORK`; read-only, node only, no jq.
- `scripts/continue.sh`: another worker run in an existing worktree (follow-ups, multi-part features).
- `scripts/slim-args.sh`: default slim worker flags (sourced by launch/continue; override with `PI_EXTRA_ARGS`, `PI_THINKING`, `PI_GUARD_EXT`). `scripts/guard/` holds the bundled git guard (a copy of the `block-forbidden-git-add` pi package extension, kept equal by `scripts/check-drift.ts`; it runs under node and bun and blocks when its check script cannot run). Opt-in worker extensions: `PI_WORKER_LSP=1` adds pi-lsp, `PI_WORKER_CODEGRAPH=1` adds the codegraph extension (paths overridable with `PI_LSP_EXT`/`PI_CODEGRAPH_EXT`; a missing path warns and is skipped). A worktree has no `.codegraph` index, so prompts must pass `projectPath` of the main checkout.
- `references/prompt-template.md`: worker prompt skeleton and sizing rules.
- The bliss repo keeps an IPC specific variant in `tools/ipc-alignment/`.
