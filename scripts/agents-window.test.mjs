import assert from "node:assert/strict";
import test from "node:test";
import {
  isAgentsKittyOverlay,
  processNamesMatch,
  uniqueAttachChoices,
} from "../pet/src/main/agentsWindow.ts";

test("processNamesMatch compares the image name, not a PID or an .exe suffix", () => {
  assert.equal(processNamesMatch("T3 Code (Beta)", "t3 code (beta)"), true);
  assert.equal(processNamesMatch("T3 Code (Beta).exe", "T3 Code (Beta)"), true);
  assert.equal(processNamesMatch("Cursor", "T3 Code (Beta)"), false);
  assert.equal(processNamesMatch("T3 Code (Beta)", ""), false);
  assert.equal(processNamesMatch("", "T3 Code (Beta)"), false);
});

test("uniqueAttachChoices keeps one row per process and prefers the foreground title", () => {
  const choices = uniqueAttachChoices([
    { processName: "T3 Code (Beta).exe", title: "behind", foreground: false },
    { processName: "T3 Code (Beta)", title: "Project / Thread", foreground: true },
    { processName: "electron", title: "Agents Kitty", foreground: true },
    { processName: "chrome", title: "GitHub" },
    { processName: "", title: "no process" },
  ]);
  assert.deepEqual(
    choices.find((choice) => choice.processName === "T3 Code (Beta)"),
    { processName: "T3 Code (Beta)", title: "Project / Thread" },
  );
  assert.equal(
    choices.some((choice) => choice.processName === "chrome" && choice.title === "GitHub"),
    true,
  );
  assert.equal(choices.length, 2);
});

test("isAgentsKittyOverlay matches this app, not the followed app", () => {
  assert.equal(isAgentsKittyOverlay("electron", "Agents Kitty"), true);
  assert.equal(isAgentsKittyOverlay("Agents Kitty", "Agents Kitty"), true);
  assert.equal(isAgentsKittyOverlay("T3 Code (Beta)", "Project / Thread"), false);
  assert.equal(isAgentsKittyOverlay("Cursor", "README.md - foo - Cursor"), false);
});
