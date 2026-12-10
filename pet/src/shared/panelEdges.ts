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

export function pickXInRanges(
  ranges: readonly { minX: number; maxX: number }[],
  rnd: () => number,
): number | null {
  const usable = ranges.filter((range) => range.maxX > range.minX);
  if (usable.length === 0) return null;
  const total = usable.reduce((sum, range) => sum + (range.maxX - range.minX), 0);
  if (total <= 0) return null;
  let cursor = rnd() * total;
  for (const range of usable) {
    const width = range.maxX - range.minX;
    if (cursor <= width) return range.minX + cursor;
    cursor -= width;
  }
  const last = usable[usable.length - 1]!;
  return (last.minX + last.maxX) / 2;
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
