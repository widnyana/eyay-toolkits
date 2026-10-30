
# design-thinking — a pi package

AI coding agents ship code before asking what breaks. This extension flips the
order: with `/dt` active, [pi](https://pi.dev) draws the call graph first —
nodes are functions, edges are data flow, every failure path is named — then
writes code that *is* the graph. Plans, reviews, and refactors render in a
fixed, mechanically checkable notation that looks the same in
Go, Rust, Python, or TypeScript.

Method by [r17x](https://github.com/r17x) ([Design Thinking
gist](https://gist.github.com/r17x/90eb2f7be93932b5693753aedb09c01a),
originally Effect-TS), generalized into this stack-agnostic pi package.
Licensed MIT — see [LICENSE](LICENSE).

## Why

A prose plan doesn't survive contact with review. An agent proposes "add
rate limiting, handle errors," the plan reads fine, and the diff either
matches it or it doesn't — prose gives no way to check which. Two failure
modes follow from that: the agent picks an unstated failure path (swallow
the error, retry silently, drop the request) nobody agreed to, or the
reviewer approves a plan that was never specific enough to catch the
mismatch once the code lands.

The graph replaces the prose plan with something that can be diffed.
Nodes are functions, edges are data and error/escape paths, boundaries are
named — fixed before code exists. `/cg-review` then reconstructs the graph
the code actually implements and diffs it against the one that was planned,
finding by finding, ending in a VERDICT. The notation is the same shape in
Go, Rust, Python, or TypeScript, so the check doesn't depend on the stack.

Skip it for a one-line fix — prose is fine there. Reach for `/dt` when the
change has a failure path worth agreeing on before it's written.

Guides, tips, and troubleshooting: [GUIDE.md](GUIDE.md).

## Three methods, one shape

From r17x's gist: the same three-channel discipline, applied to three materials.

| Method | Shape | Nodes / edges | Use for |
|---|---|---|---|
| Design Thinking | `X → Graph → Effect<A, E, R>` | functions / data flow | code: plans, reviews, refactors |
| Design Graph | `Job → Flow → Surface<C, V, N>` | surfaces / the moves between them | interfaces: screens, flows, components |
| Graph Protocol | `X → Graph → Delegation<A, E, R>` | tasks / data dependencies | splitting work across subagents: AGENT SUBGRAPH in, IMPLEMENTED GRAPH out |

Plus r17x's **Meta Research Prompt Generator** (from the gist comments) as
`/research-prompt`: one topic line in, a finished `RESEARCH.md` out. It writes the
research coordination prompt, then runs it in this session or delegates it to a
background `claude`, `pi`, or `omp` process (`DELEGATE:`), from either harness. Its waves of research, review, index, and
synthesis agents each get an AGENT SUBGRAPH. All its files live under
`./research/` in the directory where you run it:

```
./research/
  projects/<NAME>/.<NAME>.research.prompt   the coordinator prompt
  projects/<NAME>/RESEARCH.md               the final document
  scratch/n1_<slug>.md, r1_review_<slug>.md per-node working files
  ref/INDEX.md, ref/<repo>/, ref/<file>     cloned repos and downloaded specs
```

Add `research/scratch/` and `research/ref/` to `.gitignore` if you do not want
them committed.

## Install

```bash
# from npm
pi install npm:@widnyana/design-thinking

# via OMP
omp install npm:@widnyana/design-thinking

# pinned version
pi install npm:@widnyana/design-thinking@0.2.0

# from a local checkout of this repo
pi install /absolute/path/to/pi-packages/design-thinking

# via the omp marketplace
omp plugin marketplace add widnyana/eyay-toolkits
omp plugin install design-thinking@eyay-toolkits

# try without installing
pi -e npm:@widnyana/design-thinking
pi -e ./pi-packages/design-thinking
```

> The `npm:` prefix is required — a bare name is parsed by pi as a local path.

## Usage

| Command | What it does |
|---|---|
| `/dt` | Toggle Design Thinking mode. While on, plans and reviews render as annotated call graphs. Persists across restarts. |
| `/dt on\|off\|status` | Set or query the mode explicitly. |
| `/dt auto [on\|off\|status]` | Auto-mode: when a run ends with a presented Design Graph, the gate arms by itself and the go-ahead is sent, with no dialog. The agent must still present a graph first; a prose-only approval ask is not auto-approved, `/dt deny` latches until a new graph, and a new message from you re-locks the gate. Bare `/dt auto` toggles. Persists with the mode; the review dialog also offers **Approve + auto-mode**. |
| Review dialog | When a run ends with a presented Design Graph — or the agent asks for approval in prose — a dialog opens automatically (arrow keys + Enter or mouse), **never mid-run**: **Approve** arms the gate (file edits, shells, code execution) **and** sends the go-ahead so implementation starts immediately, **Refine** asks for feedback and sends it back to the agent (the dialog re-opens after the updated graph), **Deny** keeps everything blocked until a new Design Graph is presented (a Deny latches — it won't re-prompt on every run end). Headless/no-UI sessions fall back to manual `/dt approve\|deny`. While unapproved, `write`, `edit`, `bash`, and code-execution tools are blocked outright — read-only exploration keeps `read`/`grep`/`glob`, plus read-only MCP lookups (qmd, codegraph explore). |
| LSP reminder | Always-on, independent of `/dt`: while the harness has LSP tools (omp `lsp` with LSP enabled, the default; or pi with [pi-lsp](https://pi.dev/packages/pi-lsp) `lsp_*` tools), every run gets a short `LSP FIRST` block — use the language server for definitions/references/renames/diagnostics, never hand-grep or hand-edit renames; if the project has no configured server, the agent tells you once per session how to enable one. Without LSP tools, you get one notification per session **with a UI** (omp: enable it or add a server; pi: install pi-lsp with `pi install npm:pi-lsp` and add a server in `.pi/lsp.json`) — headless/no-UI sessions get none. |
| `/dt <prompt>` | Turn the mode **on** (never off), then run `<prompt>` under it — graph and clarifying questions first, implementation after your go-ahead. |
| `/cg <module \| task>` | Generate a call graph: extract the graph existing code implements, or sketch one for a task. |
| `/cg-plan <task>` | Design before code: full graph, then (when the task needs several workers) a Graph Protocol delegation plan with one AGENT SUBGRAPH per node, then implement and compare. |
| `/cg-review [file\|module\|diff]` | Reconstruct the implemented graph, diff it against the method's checklist, end with a VERDICT. |
| `/cg-map <language\|framework>` | Map the Design Thinking vocabulary onto a stack's idioms (Result vs exceptions, RAII vs defer). |
| `/research-prompt <topic>` | Meta Research Prompt Generator: writes `./research/projects/<NAME>/.<NAME>.research.prompt` and then runs it. `DELEGATE: here` (default) uses this session's subagents; `claude`, `pi`, or `omp` starts that engine in the background and watches it; `print` only prints the command. Fields: `NAME:`, `REFS:`, `DEPENDS_ON:`, `DELEGATE:`, free-text context. See GUIDE.md. |

With `/dt` on, the file `/research-prompt` writes goes through the approval gate like any other edit: approve it in the review dialog, or run `/dt off` first.

## A real-world walkthrough

Task: *add rate limiting to an Express API.* One design pass, end to end:

```
> /dt                                        # mode on — graph-first rules injected

> /cg-plan add per-user rate limiting to the API
    → agent sketches the graph first (SHAPES, GRAPH, E, boundaries),
      then implements code that matches it

> /cg-map nodejs                             # optional: before planning, when the
    → maps ⟳↯☠🔒 onto express idioms         #   stack's vocabulary is unclear
      (middleware = boundary, AbortError = ↯escape)

> git diff → review it with:
> /cg-review src/middleware/ratelimit.ts
    → extracts the graph the code ACTUALLY implements, diffs it against
      the planned one, findings grouped by § number, ends with VERDICT

> /dt off                                    # done — back to normal mode
```

The cycle:

```mermaid
flowchart LR
    A["/dt on"] --> B{"stack idioms<br/>clear?"}
    B -- no --> M["/cg-map nodejs"]
    B -- yes --> P
    M --> P["/cg-plan <task>"]
    P --> C[implement] --> R["/cg-review <file>"] --> O["/dt off"]
```

Skills (`design-thinking`, `design-graph`, `graph-protocol`) are loaded by the
agent on demand mid-turn — you never invoke them directly; the `/cg*` prompts
and `/dt` mode tell the model when to reach for them.
