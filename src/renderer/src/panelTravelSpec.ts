import { CHATBOX_JUMP_TO, isAgentChatboxJump } from "../../shared/panelEdges";
import { LANDING_HURT_MIN_DROP_PX } from "./moveset";
import type { PanelId } from "./panelLayout";

export {
  forcesHurtLanding,
  isAgentChatboxJump,
  landsAnywhereOnDest,
  sidebarClimbSide,
} from "../../shared/panelEdges";

export type { PanelId };

export const CAN_MOVE_TO: Record<PanelId, PanelId[]> = {
  notification: ["code", "editor", "agent", "terminal", "tabs"],
  code: ["agent", "agentFloor"],
  codeFloor: ["agentFloor", "agent"],
  agent: ["code", "codeFloor"],
  agentFloor: ["codeFloor", "code", "editorTop"],
  tabs: ["agent", "code", "notification"],
  editor: ["code", "agent", "notification"],
  editorTop: [...CHATBOX_JUMP_TO],
  terminal: ["notification", "agent", "code"],
};

export const REQUIRES_JUMP_MINIGAME: Array<[PanelId, PanelId]> = [
  ["notification", "code"],
  ["notification", "editor"],
  ["notification", "agent"],
  ["notification", "terminal"],
  ["notification", "tabs"],
  ["terminal", "code"],
  ["terminal", "agent"],
];

export const CAN_DIRECT_CLIMB: Array<[PanelId, PanelId]> = [
  ["codeFloor", "agent"],
  ["agentFloor", "code"],
];

export const DIRECT_CLIMB_MAX_LEVEL_DELTA_PX = 48;

const TITLE_BAND_ADJACENT_WALK: Array<[PanelId, PanelId]> = [
  ["tabs", "code"],
  ["tabs", "agent"],
  ["code", "tabs"],
  ["agent", "tabs"],
  ["code", "agent"],
  ["agent", "code"],
  ["codeFloor", "agentFloor"],
  ["agentFloor", "codeFloor"],
];

export function isTitleBandAdjacentWalk(from: PanelId, to: PanelId): boolean {
  return TITLE_BAND_ADJACENT_WALK.some(([a, b]) => a === from && b === to);
}

export function prefersDirectApproachNoOuterStaging(from: PanelId, to: PanelId): boolean {
  return (
    (from === "tabs" && to === "notification") ||
    (from === "editor" && to === "notification") ||
    (from === "terminal" && to === "notification")
  );
}

export function canMove(from: PanelId, to: PanelId): boolean {
  return CAN_MOVE_TO[from]?.includes(to) ?? false;
}

export function canDirectClimb(from: PanelId, to: PanelId): boolean {
  return CAN_DIRECT_CLIMB.some(([a, b]) => a === from && b === to);
}

export function requiresJumpMinigame(from: PanelId, to: PanelId): boolean {
  if (canDirectClimb(from, to)) return false;
  if (isTitleBandAdjacentWalk(from, to)) return false;
  return REQUIRES_JUMP_MINIGAME.some(([a, b]) => a === from && b === to);
}

export function usesAngledJumpArrival(from: PanelId, to: PanelId): boolean {
  if (!canMove(from, to)) return false;
  if (requiresJumpMinigame(from, to)) return false;
  if (canDirectClimb(from, to)) return false;
  if (isTitleBandAdjacentWalk(from, to)) return false;
  return true;
}

export function isHurtExemptLanding(from: PanelId, onto: PanelId): boolean {
  if (isAgentChatboxJump(from, onto)) return true;
  return onto === "editor" && (from === "code" || from === "agent" || from === "editorTop");
}

export function shouldPlayHurtLanding(
  fromSurface: PanelId,
  ontoSurface: PanelId,
  dropPx: number,
): boolean {
  if (dropPx < LANDING_HURT_MIN_DROP_PX) return false;
  if (isHurtExemptLanding(fromSurface, ontoSurface)) return false;
  return true;
}
