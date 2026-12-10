import assert from "node:assert/strict";
import test from "node:test";
import {
  isTitleZoneLabel,
  panelIdFromLabel,
  panelWalksOnBottom,
} from "../pet/src/shared/panelIds.ts";

test("panelIdFromLabel aliases window names onto the existing walk ids", () => {
  assert.equal(panelIdFromLabel("Threads"), "code");
  assert.equal(panelIdFromLabel("sidebar"), "code");
  assert.equal(panelIdFromLabel("code"), "code");
  assert.equal(panelIdFromLabel("Main"), "editor");
  assert.equal(panelIdFromLabel("chatbox"), "editorTop");
  assert.equal(panelIdFromLabel("editor"), "editor");
  assert.equal(panelIdFromLabel("agent"), "agent");
  assert.equal(panelIdFromLabel("Agent window"), "agent");
  assert.equal(panelIdFromLabel("Menu"), null);
  assert.equal(panelIdFromLabel("title"), null);
  assert.equal(panelIdFromLabel("editorTop"), null);
  assert.equal(panelIdFromLabel(""), null);
});

test("title is a walk-band label, not a panel id", () => {
  assert.equal(isTitleZoneLabel("title"), true);
  assert.equal(isTitleZoneLabel("Menu"), false);
});

test("Main/editor is the floor; Threads/code is a top ledge", () => {
  assert.equal(panelWalksOnBottom("editor"), true);
  assert.equal(panelWalksOnBottom("codeFloor"), true);
  assert.equal(panelWalksOnBottom("agentFloor"), true);
  assert.equal(panelWalksOnBottom("code"), false);
  assert.equal(panelWalksOnBottom("editorTop"), false);
  assert.equal(panelWalksOnBottom("terminal"), false);
});
