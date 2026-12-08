#!/usr/bin/env bun
/**
 * Shared-file maintenance between plugins/ (Claude Code) and pi-packages/ (pi/omp).
 *
 * Three classes:
 *   1. sync      — canonical file lives in pi-packages/; copied verbatim to plugins/.
 *   2. transform — canonical pi file + a mechanical substitution ("package" →
 *                  "plugin"), then whitespace-collapsed comparison (line-wrap
 *                  differences are not drift).
 *   3. excluded  — per-platform by design (READMEs, LICENSEs, adapters, pi-only
 *                  extensions/prompts/tests). Never synced, never checked.
 *
 * Usage:
 *   bun scripts/check-drift.ts          # sync shared files (writes)
 *   bun scripts/check-drift.ts --check  # verify only; exit 1 on drift (for pre-commit)
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

type Entry = { pi: string; plugin: string; transform?: (s: string) => string };

// Line-wrap-insensitive comparison target.
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const toPlugin = (s: string) => s.replace(/\bpackage\b/g, "plugin");

// Verbatim class: no transform. Transform class: mechanical substitution per entry.
const SHARED: Entry[] = [
  {
    pi: "pi-packages/block-forbidden-git-add/extensions/block-forbidden-git-add.sh",
    plugin: "plugins/block-forbidden-git-add/hooks/scripts/block-forbidden-git-add.sh",
  },
  {
    pi: "pi-packages/block-forbidden-git-add/extensions/block-forbidden-git-add.sh",
    plugin: "pi-packages/pi-coordinator/skills/pi-coordinator/scripts/guard/block-forbidden-git-add.sh",
  },
  {
    pi: "pi-packages/block-forbidden-git-add/extensions/block-forbidden-git-add.ts",
    plugin: "pi-packages/pi-coordinator/skills/pi-coordinator/scripts/guard/block-forbidden-git-add.ts",
  },
  {
    pi: "pi-packages/iac-check-guard/extensions/iac-check-guard.sh",
    plugin: "plugins/iac-check-guard/hooks/scripts/iac-check-guard.sh",
  },
  { pi: "pi-packages/design-thinking/GUIDE.md", plugin: "plugins/design-thinking/GUIDE.md" },
  { pi: "pi-packages/design-thinking/references/design-thinking.md", plugin: "plugins/design-thinking/references/design-thinking.md" },
  { pi: "pi-packages/design-thinking/references/output-format.md", plugin: "plugins/design-thinking/references/output-format.md" },
  { pi: "pi-packages/design-thinking/references/design-graph.md", plugin: "plugins/design-thinking/references/design-graph.md" },
  { pi: "pi-packages/design-thinking/references/graph-protocol.md", plugin: "plugins/design-thinking/references/graph-protocol.md" },
  { pi: "pi-packages/design-thinking/references/meta-research.md", plugin: "plugins/design-thinking/references/meta-research.md" },
  { pi: "pi-packages/design-thinking/references/effect-ts.md", plugin: "plugins/design-thinking/references/effect-ts.md" },
  { pi: "pi-packages/design-thinking/skills/design-thinking/SKILL.md", plugin: "plugins/design-thinking/skills/design-thinking/SKILL.md", transform: toPlugin },
  { pi: "pi-packages/design-thinking/skills/design-graph/SKILL.md", plugin: "plugins/design-thinking/skills/design-graph/SKILL.md", transform: toPlugin },
  { pi: "pi-packages/design-thinking/skills/graph-protocol/SKILL.md", plugin: "plugins/design-thinking/skills/graph-protocol/SKILL.md", transform: toPlugin },
  // omp reads slash commands from commands/ (Claude convention) and its
  // legacy pi-package loader never registers prompts/ — so the pi prompts
  // are mirrored verbatim into pi-packages/design-thinking/commands/ for
  // the omp marketplace install. "plugin" here means "synced copy", not
  // the Claude plugins/ tree.
  { pi: "pi-packages/design-thinking/prompts/cg.md", plugin: "pi-packages/design-thinking/commands/cg.md" },
  { pi: "pi-packages/design-thinking/prompts/cg-map.md", plugin: "pi-packages/design-thinking/commands/cg-map.md" },
  { pi: "pi-packages/design-thinking/prompts/cg-plan.md", plugin: "pi-packages/design-thinking/commands/cg-plan.md" },
  { pi: "pi-packages/design-thinking/prompts/cg-review.md", plugin: "pi-packages/design-thinking/commands/cg-review.md" },
 ];


// Tree class: every file under `pi` is copied verbatim (content and exec bit) into `plugin`;
// a file that exists only under `plugin` is drift too.
const TREES: { pi: string; plugin: string }[] = [
  { pi: "pi-packages/pi-coordinator/skills/pi-coordinator", plugin: "plugins/pi-coordinator/skills/pi-coordinator" },
];

const listFiles = (dir: string, prefix = ""): string[] =>
  readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(dir, join(prefix, entry.name)) : [join(prefix, entry.name)],
  );

function main() {
  const checkOnly = process.argv.includes("--check");
  const problems: string[] = [];

  for (const e of SHARED) {
    const src = readFileSync(e.pi, "utf8");
    const dst = readFileSync(e.plugin, "utf8");
    const equal = e.transform ? collapse(e.transform(src)) === collapse(dst) : src === dst;
    if (equal) { console.log(`equal   ${e.plugin}  ==  ${e.pi}`); continue; };
    if (checkOnly) {
      problems.push(`drift: ${e.pi} ${e.transform ? "!~" : "!="} ${e.plugin} (run: bun scripts/check-drift.ts${e.transform ? ", then review the diff" : ""})`);
    } else {
      writeFileSync(e.plugin, e.transform ? e.transform(src) : src);
      console.log(`synced  ${e.plugin}  <-  ${e.pi}${e.transform ? "  (transformed)" : ""}`);
    }
  }

  for (const tree of TREES) {
    const source = listFiles(tree.pi);
    for (const relative of source) {
      const from = join(tree.pi, relative);
      const to = join(tree.plugin, relative);
      const content = readFileSync(from);
      const executable = (statSync(from).mode & 0o111) !== 0;
      const same =
        existsSync(to) &&
        content.equals(readFileSync(to)) &&
        ((statSync(to).mode & 0o111) !== 0) === executable;
      if (same) { console.log(`equal   ${to}  ==  ${from}`); continue; }
      if (checkOnly) {
        problems.push(`drift: ${from} != ${to} (run: bun scripts/check-drift.ts)`);
        continue;
      }
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, content);
      chmodSync(to, executable ? 0o755 : 0o644);
      console.log(`synced  ${to}  <-  ${from}`);
    }
    if (existsSync(tree.plugin)) {
      for (const relative of listFiles(tree.plugin)) {
        if (!source.includes(relative)) problems.push(`extra: ${join(tree.plugin, relative)} has no counterpart under ${tree.pi}`);
      }
    }
  }

  if (problems.length) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log(checkOnly ? "no drift" : "done");
}

main();
