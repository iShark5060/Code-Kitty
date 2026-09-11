import assert from "node:assert/strict";
import test from "node:test";
import { isAgentsKittyOverlay, isCursorAgentsWindowTitle } from "../pet/src/main/agentsWindow.ts";

test("isCursorAgentsWindowTitle matches the Agents window only", () => {
  assert.equal(isCursorAgentsWindowTitle("Cursor Agents"), true);
  assert.equal(isCursorAgentsWindowTitle("cursor agents"), true);
  assert.equal(isCursorAgentsWindowTitle("Cursor Agents — My repo"), true);
  assert.equal(isCursorAgentsWindowTitle("README.md - Cursor Kitty - Cursor"), false);
  assert.equal(isCursorAgentsWindowTitle("Cursor Kitty"), false);
  assert.equal(isCursorAgentsWindowTitle("Agents Kitty"), false);
  assert.equal(isCursorAgentsWindowTitle(""), false);
  assert.equal(isCursorAgentsWindowTitle("Cursor"), false);
});

test("isAgentsKittyOverlay matches this app, not Cursor Agents", () => {
  assert.equal(isAgentsKittyOverlay("electron", "Agents Kitty"), true);
  assert.equal(isAgentsKittyOverlay("Agents Kitty", "Agents Kitty"), true);
  assert.equal(isAgentsKittyOverlay("Cursor", "Cursor Agents"), false);
  assert.equal(isAgentsKittyOverlay("Cursor", "README.md - foo - Cursor"), false);
});
