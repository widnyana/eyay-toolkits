// Blocks `git add -A` and friends by running the shared check script
// (same deny contract as the Claude hook in plugins/block-forbidden-git-add/).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const SCRIPT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "block-forbidden-git-add.sh",
);

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event) => {
    if (event.toolName !== "bash") return;
    const command = (event.input as { command?: string } | undefined)?.command;
    if (!command) return;

    const proc = spawnSync("bash", [SCRIPT], {
      input: JSON.stringify({ tool_input: { command }, cwd: process.cwd() }),
      encoding: "utf8",
    });
    if (proc.error || proc.status !== 0) {
      return {
        block: true,
        reason: `block-forbidden-git-add could not evaluate the command: ${proc.error?.message ?? proc.stderr.trim()}`,
      };
    }
    let out: any = null;
    try {
      out = JSON.parse(proc.stdout);
    } catch {}

    const decision = out?.hookSpecificOutput?.permissionDecision;
    if (decision === "deny") {
      return {
        block: true,
        reason:
          out.hookSpecificOutput.permissionDecisionReason ??
          "Blocked by block-forbidden-git-add hook",
      };
    }
  });
}
