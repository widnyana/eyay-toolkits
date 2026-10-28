# eyay-toolkits

[![skills.sh](https://skills.sh/b/widnyana/eyay-toolkits)](https://skills.sh/widnyana/eyay-toolkits)

Claude Code plugins and pi packages for people who'd rather ship than configure.

These started as things I kept re-teaching Claude in every session -- review patterns, decimal validation traps, how to write without sounding like a press release. Eventually I packed them into skills so I could stop repeating myself. If any of them save you time, good. Steal them.

## Install

**Claude Code (plugins)** — full guide in [INSTALL.md](INSTALL.md), but the short version:

```bash
/plugin marketplace add widnyana/eyay-toolkits
/plugin install <plugin-name>@eyay-toolkits
```

**Other agents / skills.sh:**

```bash
npx skills add widnyana/eyay-toolkits
```

**pi / OMP (packages):**

```bash
pi install npm:@widnyana/design-thinking
# or
omp install npm:@widnyana/design-thinking
```

**OMP (marketplace):**

```bash
omp plugin marketplace add widnyana/eyay-toolkits
omp plugin install design-thinking@eyay-toolkits
omp plugin install block-forbidden-git-add@eyay-toolkits
omp plugin install iac-check-guard@eyay-toolkits
omp plugin install general-reminder@eyay-toolkits
```
The Claude Code plugins that are skill-only (e.g. **prose-engineers**) also load in the [pi](https://pi.dev) coding agent — see [INSTALL.md](INSTALL.md).

Uninstalling anything: see [UNINSTALL.md](UNINSTALL.md).

## Update

**Claude Code (plugins)** — re-run the install command, then restart Claude Code:

```bash
/plugin install <plugin-name>@eyay-toolkits
```

**Other agents / skills.sh** — re-run the same command; it refreshes in place:

```bash
npx skills add widnyana/eyay-toolkits
```

**pi / OMP (packages)** — re-run the install command, or for the git-clone
method: `git pull` then re-run `pi install`.

## The plugins

| Plugin | What it does | Details |
|--------|-------------|---------|
| **block-forbidden-git-add** | PreToolUse hook that blocks `git add .`/`-A`, staging protected paths (`docs/`, `CLAUDE.md`, ...), and history rewrites (`rebase`, `reset`, `commit --amend`, `push -f`). Per-project override via `.claude/` or `.pi/block-forbidden-git-add.json`. | [README](plugins/block-forbidden-git-add/README.md) |
| **iac-check-guard** | PreToolUse hook that blocks IaC write/destructive commands — `ansible-playbook`/`ansible-pull` without `--check`, ad-hoc `ansible` write modules, terragrunt/tofu/terraform apply-family (apply, destroy, import, init, `plan -out/-replace/-destroy`, state mutations), including `mise run tg -- ...` wrappers. | [README](plugins/iac-check-guard/README.md) |
| **bmad-sprint-run** | Drives Claude Code through an entire BMad sprint autonomously — creates stories, implements them, runs quality gates, handles retries, and commits results. Two modes: skill (`/bmad-sprint-run`) and Python companion (`sprint-runner.py`). | [README](plugins/bmad-sprint-run/README.md) |
| **career-tools** | Cover letters and CVs from repo contents. Markdown or ATS-friendly LaTeX. | [README](plugins/career-tools/README.md) |
| **design-thinking** | `/dt` mode + `/cg*` commands: draw the call graph (named failure paths) before writing code, review, or refactor. r17x's three methods (Design Thinking for code, Design Graph for interfaces, Graph Protocol for delegating to subagents) plus `/research-prompt` (Meta Research Prompt Generator). Claude Code port of the `design-thinking` pi package below. | [README](plugins/design-thinking/README.md) |
| **evm-decimal-validation** | Audits hardcoded decimals, queries on-chain values, fixes FromWei/ToWei conversions. Catches the "18 decimals everywhere" mistake before it hits production. | [README](plugins/evm-decimal-validation/README.md) |
| **excalidraw-diagrams** | Multi-frame Excalidraw diagrams from a design doc. A tested builder with layout checks, SVG/PNG preview, and a facts cross-check against the source. | [README](plugins/excalidraw-diagrams/README.md) |
| **perihbahasa** | Humorous, absurd, and flirty remixes of Indonesian proverbs (*peribahasa*) with precise rhyme and cadence. | [README](plugins/perihbahasa/README.md) |
| **pi-coordinator** | Claude Code coordinates cheap `pi` workers over RPC and never writes code itself: one worktree per task, tool cap, loop nudge, a baseline-aware driver-owned verify gate (fails only on failures new vs the base ref) that sends failures back to the same session, then a squash land on local main. | [README](plugins/pi-coordinator/README.md) |
| **prose-engineers** | Docs and articles that read like a colleague explaining something over coffee. Problem-first, concrete, no filler. Structured for how people actually read: scanning, front-loading, resumable sections. Public and internal modes. | [README](plugins/prose-engineers/README.md) |
| **solana-onchain** | Query accounts, analyze transactions, execute operations on Solana. Defaults to devnet because mainnet mistakes are permanent. | [README](plugins/solana-onchain/README.md) |
| **sui-dev-tools** | Move smart contracts, TypeScript SDK, dApp Kit, Seal secrets, Walrus storage. All the Sui things in one plugin. | [README](plugins/sui-dev-tools/README.md) |
| **ts-backend-dev** | TypeScript backend skills: kill N+1 queries, review code for architecture and security issues, design Prisma schemas that won't paint you into a corner. | [README](plugins/ts-backend-dev/README.md) |
| **visual-gen** | Blog cover images, architecture diagrams, and process infographics as PNG via HTML+CSS + Chrome headless. | [README](plugins/visual-gen/README.md) |
| **video-gen** | Videos from code. Remotion or fframes for motion, p5.js for canvas, Cairo/Skia/Poppler for 2D, Python + Vulkan (wgpu) for shader frames, Python for MIDI and synth audio, ffmpeg to stitch. Renders once and never judges its own output: you review. | [README](plugins/video-gen/README.md) |

## pi packages

| Package | What it does | README |
|---|---|---|

| **pi-coordinator** | pi / omp skill: a coordinator that plans a job, hands each coding task to a sub-agent worker (pi Agent tool / omp task agent), verifies every result itself, and lands passing work on local main as one squash commit per task. | [README](pi-packages/pi-coordinator/README.md) |
| **design-thinking** | [pi](https://pi.dev) / omp extension that flips the order: with `/dt` active, the agent draws the call graph (named failure paths) before writing code. Includes the `/cg`, `/cg-plan`, `/cg-review`, `/cg-map` prompt family, Graph Protocol delegation plans in `/cg-plan`, and `/research-prompt` (Meta Research Prompt Generator). Also carries an always-on LSP reminder: use the language server while one exists; otherwise the user hears once per session (UI sessions only) how to enable it. | [README](pi-packages/design-thinking/README.md) |
| **iac-check-guard** | pi/omp extension that blocks IaC write/destructive commands (ansible, terragrunt/tofu/terraform apply-family including mise-wrapped forms) before the Bash tool runs. | [README](pi-packages/iac-check-guard/README.md) |
| **agent-notify** | pi/omp extension that fires terminal-native banners (OSC 777/9/99, `notify-send`, Windows toast) when the agent finishes, needs an approval, or is retrying, so you can leave the terminal. | [README](pi-packages/agent-notify/README.md) |
| **exit-commands** | pi/omp extension that adds vim muscle-memory exits to the REPL: `:q` (plus `:q!`, `:wq`, `:x`) and a `/exit` command. `/quit` is already built-in; `/exit` is not. | [README](pi-packages/exit-commands/README.md) |
| **general-reminder** | pi/omp extension that injects user-configured standing reminders into every run, read from `<project>/.omp/reminders.json` (or `.pi/` on pi) — always-on entries plus optional one-shot notes per session. | [README](pi-packages/general-reminder/README.md) |

| Standard (1200x630) | Wide (2400x630) | Tall (1200x2400) |
|---|---|---|
| ![Cover image](assets/cover-image-sample.png) | ![Wide diagram](assets/architecture-diagram-wide-sample.png) | ![Tall infographic](assets/process-infographic-tall-sample.png) |
| ![Architecture diagram](assets/architecture-diagram-sample.png) | | ![Process infographic](assets/process-infographic-sample.png) |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the plugin structure and how to add your own.

## Updating shared files

Some files ship to both Claude Code (`plugins/`) and pi/omp (`pi-packages/`).
The canonical copy lives in `pi-packages/<name>/`. After editing one of them:

```sh
bun scripts/check-drift.ts          # sync pi-packages copies into plugins/
bun scripts/check-drift.ts --check  # verify only (also runs on git commit)
```

Two classes are maintained automatically: **verbatim sync** (the
`block-forbidden-git-add` hook script, `design-thinking/references/*.md`) and
**transform** (`design-thinking/skills/*/SKILL.md`, where "package" becomes
"plugin" on the Claude side). READMEs, LICENSEs, and the platform adapters
(`hooks/hooks.json` vs `extensions/*.ts`) are per-platform — edit each side
independently.

## License

[MIT](LICENSE) -- see individual plugin directories for specifics.
