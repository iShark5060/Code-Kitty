import assert from "node:assert/strict";
import test from "node:test";
import { CLIMB_PAST_EDGE_PX } from "../pet/src/shared/petConstants.ts";
import {
  forcesHurtLanding,
  insetChatboxTop,
  isAgentChatboxJump,
  joinCoplanarSpan,
  jumpLaunchOnSide,
  jumpOffEnd,
  landsAnywhereOnDest,
  rangeBesideBox,
  sidebarClimbSide,
  sidebarClimbXFromRight,
  xRangesOutside,
} from "../pet/src/shared/panelEdges.ts";

test("chatbox top stays 25px off the rounded corners", () => {
  assert.deepEqual(insetChatboxTop(520, 400, 520, 920, 25), { minX: 545, maxX: 895 });
});

test("bottom edges join into one walk when they share a plane", () => {
  const joined = joinCoplanarSpan(
    { minX: 10, maxX: 200, floorY: 500 },
    { minX: 200, maxX: 480, floorY: 504 },
    16,
  );
  assert.deepEqual(joined, { minX: 10, maxX: 480, floorY: 500 });
  const split = joinCoplanarSpan(
    { minX: 10, maxX: 200, floorY: 100 },
    { minX: 200, maxX: 480, floorY: 500 },
    16,
  );
  assert.equal(split.maxX, 200);
});

test("sidebar climbs are on opposite sides of its right edge", () => {
  assert.equal(
    sidebarClimbXFromRight(220, "inside", -CLIMB_PAST_EDGE_PX),
    220 + CLIMB_PAST_EDGE_PX,
  );
  assert.equal(
    sidebarClimbXFromRight(220, "outside", -CLIMB_PAST_EDGE_PX),
    220 - CLIMB_PAST_EDGE_PX,
  );
  assert.equal(sidebarClimbSide("codeFloor", "agent"), "inside");
  assert.equal(sidebarClimbSide("agentFloor", "code"), "outside");
  assert.equal(sidebarClimbSide("code", "agent"), null);
  assert.ok(sidebarClimbXFromRight(220, "inside", 20) > 20);
  assert.ok(sidebarClimbXFromRight(220, "outside", 20) < 500);
});

test("jumps leave agent on the left, sidebar on the right, and chatbox on either end", () => {
  assert.equal(jumpOffEnd("agent"), "left");
  assert.equal(jumpOffEnd("code"), "right");
  assert.equal(jumpOffEnd("editorTop"), "either");
  assert.equal(jumpOffEnd("agentFloor"), null);
  assert.equal(
    jumpLaunchOnSide("left", 220, 500, null, () => 0),
    220,
  );
  assert.equal(
    jumpLaunchOnSide("right", 0, 220, null, () => 0),
    220,
  );
  assert.equal(
    jumpLaunchOnSide("either", 520, 900, null, () => 0),
    520,
  );
  assert.equal(
    jumpLaunchOnSide("either", 520, 900, null, () => 0.9),
    900,
  );
  assert.equal(
    jumpLaunchOnSide("left", 200, 800, null, () => 0.5),
    200,
  );
});

test("a chatbox jump lands on the same side it left from", () => {
  const open = xRangesOutside(0, 400, 100, 220);
  const right = rangeBesideBox(open, "right", 100, 220);
  const left = rangeBesideBox(open, "left", 100, 220);
  assert.deepEqual(right, { minX: 220, maxX: 400 });
  assert.deepEqual(left, { minX: 0, maxX: 100 });
  assert.equal(right && right.minX, 220);
  assert.equal(left && left.maxX, 100);
});

test("xRangesOutside keeps only the part of an edge that misses the other box", () => {
  assert.deepEqual(xRangesOutside(0, 400, 100, 300), [
    { minX: 0, maxX: 100 },
    { minX: 300, maxX: 400 },
  ]);
  assert.deepEqual(xRangesOutside(100, 200, 0, 400), []);
});

test("travel rules match the drawn edges", () => {
  assert.equal(isAgentChatboxJump("agentFloor", "editorTop"), true);
  assert.equal(isAgentChatboxJump("editorTop", "agent"), true);
  assert.equal(isAgentChatboxJump("code", "agent"), false);
  assert.equal(forcesHurtLanding("agent", "codeFloor"), true);
  assert.equal(forcesHurtLanding("code", "agentFloor"), true);
  assert.equal(forcesHurtLanding("editorTop", "agent"), false);
  assert.equal(landsAnywhereOnDest("code", "agentFloor"), true);
  assert.equal(landsAnywhereOnDest("agent", "codeFloor"), false);
});
