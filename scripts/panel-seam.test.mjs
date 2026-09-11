import assert from "node:assert/strict";
import test from "node:test";
import { adjacentPanelSeamXs } from "../pet/src/shared/panelIds.ts";

test("adjacentPanelSeamXs puts climb on dest outer, approach on origin inner", () => {
  const seam = adjacentPanelSeamXs({
    fromMinX: 404,
    fromMaxX: 2500,
    toMinX: 40,
    toMaxX: 400,
    insetPx: 6,
  });
  assert.ok(seam);
  assert.equal(seam.approachX, 410);
  assert.equal(seam.climbX, 394);
  assert.ok(seam.climbX <= 400);
  assert.ok(seam.climbX < seam.approachX);
});

test("adjacentPanelSeamXs mirrors when dest is to the right", () => {
  const seam = adjacentPanelSeamXs({
    fromMinX: 40,
    fromMaxX: 400,
    toMinX: 404,
    toMaxX: 2500,
    insetPx: 6,
  });
  assert.ok(seam);
  assert.equal(seam.approachX, 394);
  assert.equal(seam.climbX, 410);
});
