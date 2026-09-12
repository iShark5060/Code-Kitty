import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  AGENTS_KITTY_DEFAULT_PORT,
  messagesForHook,
  pingPayload,
} from "../plugin/scripts/ping-pet.mjs";

test("pingPayload maps hook actions to pet messages", () => {
  assert.deepEqual(pingPayload("active"), { type: "event", name: "userActive" });
  assert.deepEqual(pingPayload("idle"), { type: "event", name: "userIdle" });
  assert.deepEqual(pingPayload("test"), { type: "event", name: "test" });
  assert.deepEqual(pingPayload("scare"), {
    type: "command",
    name: "playAnimation",
    payload: { animation: "SCARE" },
  });
  assert.deepEqual(pingPayload("nope"), { type: "event", name: "userActive" });
});

test("plugin default port stays off Cursor Kitty's 7878 and matches the pet", () => {
  assert.equal(AGENTS_KITTY_DEFAULT_PORT, 7879);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const constants = fs.readFileSync(path.join(root, "pet/src/shared/petConstants.ts"), "utf8");
  assert.match(constants, /export const PET_WS_PORT = 7879;/);
});

test("stop completed tells the pet a thread is waiting", () => {
  assert.deepEqual(
    messagesForHook("idle", {
      hook_event_name: "stop",
      status: "completed",
      workspace_roots: ["D:/Development/Cursor Kitty"],
    }),
    [
      { type: "command", name: "say", payload: { text: "Cursor Kitty is waiting" } },
      { type: "event", name: "userIdle" },
    ],
  );
  assert.deepEqual(messagesForHook("idle", { hook_event_name: "stop", status: "aborted" }), [
    { type: "event", name: "userIdle" },
  ]);
  assert.deepEqual(
    messagesForHook("idle", { hook_event_name: "sessionEnd", reason: "completed" }),
    [{ type: "event", name: "userIdle" }],
  );
  assert.deepEqual(messagesForHook("idle", { hook_event_name: "stop", status: "error" }), [
    { type: "command", name: "playAnimation", payload: { animation: "SCARE" } },
    { type: "command", name: "say", payload: { text: "thread failed" } },
  ]);
});

test("plugin hooks pin scripts to CURSOR_PLUGIN_ROOT", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const hooks = JSON.parse(fs.readFileSync(path.join(root, "plugin/hooks/hooks.json"), "utf8"));
  const commands = Object.values(hooks.hooks).flatMap((entries) =>
    entries.map((entry) => entry.command),
  );
  assert.ok(commands.length > 0);
  assert.match(
    hooks.hooks.workspaceOpen[0].command,
    /\$\{CURSOR_PLUGIN_ROOT\}\/scripts\/launch-pet\.mjs/,
  );
  for (const [event, entries] of Object.entries(hooks.hooks)) {
    if (event === "workspaceOpen") continue;
    for (const entry of entries) {
      assert.match(entry.command, /\$\{CURSOR_PLUGIN_ROOT\}\/scripts\/ping-pet\.mjs/);
      assert.doesNotMatch(entry.command, /node \.\//);
    }
  }
});

test("repo marketplace manifest points at the plugin folder", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const market = JSON.parse(
    fs.readFileSync(path.join(root, ".cursor-plugin/marketplace.json"), "utf8"),
  );
  assert.equal(market.name, "agents-kitty-marketplace");
  assert.equal(market.plugins[0].source, "plugin");
  assert.ok(fs.existsSync(path.join(root, "plugin/.cursor-plugin/plugin.json")));
});
