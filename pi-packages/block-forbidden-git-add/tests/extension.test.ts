import assert from "node:assert/strict";
import { test } from "node:test";

import register from "../extensions/block-forbidden-git-add.ts";

type Verdict = { block: boolean; reason: string } | undefined;
type Handler = (event: { toolName: string; input?: { command?: string } }) => Promise<Verdict>;

const load = (): Handler => {
  let handler: Handler | undefined;
  register({
    on: (name: string, fn: Handler) => {
      if (name === "tool_call") handler = fn;
    },
  } as never);
  assert.ok(handler, "extension registered a tool_call handler");
  return handler;
};

test("blocks a whole-tree git add without needing a Bun global", async () => {
  const verdict = await load()({ toolName: "bash", input: { command: "git add -A" } });
  assert.equal(verdict?.block, true);
  assert.ok(verdict?.reason);
});

test("lets an ordinary command through", async () => {
  assert.equal(await load()({ toolName: "bash", input: { command: "git status" } }), undefined);
});

test("ignores tools other than bash", async () => {
  assert.equal(await load()({ toolName: "read", input: { command: "git add -A" } }), undefined);
});
