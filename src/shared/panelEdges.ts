import type { PanelId } from "./panelIds";

export function xRangesOutside(
  bandMin: number,
  bandMax: number,
  blockMin: number,
  blockMax: number,
): Array<{ minX: number; maxX: number }> {
  const lo = Math.min(bandMin, bandMax);
  const hi = Math.max(bandMin, bandMax);
  const blo = Math.min(blockMin, blockMax);
  const bhi = Math.max(blockMin, blockMax);
  const parts: Array<{ minX: number; maxX: number }> = [];
  if (lo < blo) parts.push({ minX: lo, maxX: Math.min(hi, blo) });
  if (hi > bhi) parts.push({ minX: Math.max(lo, bhi), maxX: hi });
  return parts.filter((part) => part.maxX > part.minX + 4);
}

export function sidebarClimbXFromRight(
  right: number,
  side: "inside" | "outside",
  insetPx: number,
): number {
  return side === "inside" ? right - insetPx : right + insetPx;
}

export function insetChatboxTop(
  panelX: number,
  panelWidth: number,
  minX: number,
  maxX: number,
  insetPx: number,
): { minX: number; maxX: number } | null {
  const lo = Math.max(minX, panelX + insetPx);
  const hi = Math.min(maxX, panelX + panelWidth - insetPx);
  if (hi <= lo + 4) return null;
  return { minX: lo, maxX: hi };
}

export function joinCoplanarSpan<T extends { minX: number; maxX: number; floorY: number }>(
  own: T,
  partner: T | null,
  maxDeltaY: number,
): T {
  if (!partner || Math.abs(own.floorY - partner.floorY) > maxDeltaY) return own;
  return {
    ...own,
    minX: Math.min(own.minX, partner.minX),
    maxX: Math.max(own.maxX, partner.maxX),
  };
}

export const CHATBOX_JUMP_TO = ["agentFloor"] as const satisfies readonly PanelId[];

export function isAgentChatboxJump(from: PanelId, to: PanelId): boolean {
  const agentEdge = (id: PanelId): boolean => id === "agent" || id === "agentFloor";
  return (agentEdge(from) && to === "editorTop") || (from === "editorTop" && agentEdge(to));
}

export type JumpOffEnd = "left" | "right" | "either";

export function rangeBesideBox(
  ranges: readonly { minX: number; maxX: number }[],
  side: "left" | "right",
  boxMin: number,
  boxMax: number,
): { minX: number; maxX: number } | null {
  const split = side === "left" ? boxMin : boxMax;
  const matches = ranges.filter((range) =>
    side === "left" ? range.maxX <= split + 0.5 : range.minX >= split - 0.5,
  );
  if (matches.length === 0) return null;
  return side === "left"
    ? matches.reduce((best, range) => (range.maxX > best.maxX ? range : best))
    : matches.reduce((best, range) => (range.minX < best.minX ? range : best));
}

export function chatboxJumpSide(
  chatMin: number,
  chatMax: number,
  destMin: number,
  destMax: number,
  rnd: () => number,
): "left" | "right" {
  const pastLeft = Math.min(chatMin, chatMax) - Math.min(destMin, destMax);
  const pastRight = Math.max(destMin, destMax) - Math.max(chatMin, chatMax);
  if (pastLeft > pastRight + 4) return "left";
  if (pastRight > pastLeft + 4) return "right";
  return rnd() < 0.5 ? "left" : "right";
}

export function clearancePastBorder(
  borderX: number,
  side: "left" | "right",
  bandMin: number,
  bandMax: number,
  clearPx: number,
): number {
  const dir = side === "left" ? -1 : 1;
  const lo = Math.min(bandMin, bandMax);
  const hi = Math.max(bandMin, bandMax);
  return Math.max(lo, Math.min(hi, borderX + dir * clearPx));
}

export function chatboxLandingX(
  departX: number,
  side: "left" | "right",
  bandMin: number,
  bandMax: number,
  clearPx: number,
  open: { minX: number; maxX: number } | null,
  minPastBorderPx: number,
): number {
  let landX = clearancePastBorder(departX, side, bandMin, bandMax, clearPx);
  if (!open) return landX;
  const border = side === "left" ? open.maxX : open.minX;
  const pastBorder = clearancePastBorder(border, side, open.minX, open.maxX, minPastBorderPx);
  landX = side === "left" ? Math.min(landX, pastBorder) : Math.max(landX, pastBorder);
  return Math.max(open.minX, Math.min(open.maxX, landX));
}

export function ascentArcY(fromY: number, toY: number, u: number): number {
  const t = Math.min(1, Math.max(0, u));
  const base = fromY + (toY - fromY) * t;
  const lift = Math.sin(t * Math.PI) * Math.max(24, Math.abs(toY - fromY) * 0.35);
  return base - lift;
}

export function jumpOffEnd(from: PanelId): JumpOffEnd | null {
  if (from === "agent") return "left";
  if (from === "code") return "right";
  if (from === "editorTop") return "either";
  return null;
}

export function jumpLaunchOnSide(
  end: JumpOffEnd,
  minX: number,
  maxX: number,
  allowed: readonly { minX: number; maxX: number }[] | null,
  rnd: () => number,
): number | null {
  const lo = Math.min(minX, maxX);
  const hi = Math.max(minX, maxX);
  const mid = (lo + hi) / 2;
  const pool = allowed ?? [{ minX: lo, maxX: hi }];
  const contains = (x: number): boolean =>
    pool.some((range) => x >= range.minX - 0.5 && x <= range.maxX + 0.5);
  if (end === "either") {
    const ends = [lo, hi].filter(contains);
    if (ends.length === 0) return null;
    return ends[Math.floor(rnd() * ends.length)] ?? ends[0]!;
  }
  if (end === "left") {
    const onLeft = pool.filter((range) => range.minX < mid);
    if (onLeft.length === 0) return null;
    const x = Math.min(...onLeft.map((range) => range.minX));
    return x < mid ? x : null;
  }
  const onRight = pool.filter((range) => range.maxX > mid);
  if (onRight.length === 0) return null;
  const x = Math.max(...onRight.map((range) => range.maxX));
  return x > mid ? x : null;
}

export function sidebarClimbSide(from: PanelId, to: PanelId): "inside" | "outside" | null {
  if (from === "codeFloor" && to === "agent") return "inside";
  if (from === "agentFloor" && to === "code") return "outside";
  return null;
}

export function forcesHurtLanding(from: PanelId, onto: PanelId): boolean {
  return (from === "agent" && onto === "codeFloor") || (from === "code" && onto === "agentFloor");
}

export function landsAnywhereOnDest(from: PanelId, onto: PanelId): boolean {
  return from === "code" && onto === "agentFloor";
}
