import { getPanel, innerEdgePanelTopTowardCenterStack, type PanelLayout } from "./panelLayout";
import type { PanelId } from "./panelTravelSpec";
import { PANEL_EDGE_INSET_PX, PANEL_TRAVEL_STAGING_GOAL_INSET_PX } from "./moveset";

export { adjacentPanelSeamXs } from "../../shared/panelIds";

export function lateralPxForAngleDeg(deltaY: number, angleDeg: number): number {
  return Math.abs(deltaY) * Math.tan((angleDeg * Math.PI) / 180);
}

export function linspace(a: number, b: number, count: number): number[] {
  if (count < 2) return [a, b];
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(a + ((b - a) * i) / (count - 1));
  return out;
}

export function easeOutCubic(u: number): number {
  const t = Math.min(1, Math.max(0, u));
  return 1 - (1 - t) ** 3;
}

export function fixedEdgeXForCodeOrAgentColumn(
  surface: PanelId,
  layout: PanelLayout,
  viewportWidth: number,
  insetPx: number,
): number | null {
  if (surface !== "code" && surface !== "agent") return null;
  return innerEdgePanelTopTowardCenterStack(layout, surface, viewportWidth, insetPx);
}

export function editorDirectClimbSeamOnDestColumn(
  climbFrom: PanelId,
  toId: PanelId,
  layout: PanelLayout,
  viewportWidth: number,
  insetPx: number,
): number | null {
  if (climbFrom !== "editor" || (toId !== "code" && toId !== "agent")) return null;
  return innerEdgePanelTopTowardCenterStack(layout, toId, viewportWidth, insetPx);
}

export function distXToHorizontalSpan(x: number, lo: number, hi: number): number {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  if (x >= a && x <= b) return 0;
  return Math.min(Math.abs(x - a), Math.abs(x - b));
}

export function pickCloserCodeOrAgentStripSide(layout: PanelLayout, x: number): "code" | "agent" {
  const code = getPanel(layout, "code");
  const agent = getPanel(layout, "agent");
  let dCode = Infinity;
  let dAgent = Infinity;
  if (code) {
    const cx = code.client.x + code.client.width / 2;
    dCode = Math.abs(x - cx);
  }
  if (agent) {
    const cx = agent.client.x + agent.client.width / 2;
    dAgent = Math.abs(x - cx);
  }
  return dCode <= dAgent ? "code" : "agent";
}

export function launchXOnTabsBandTowardStripSide(
  layout: PanelLayout,
  band: { minX: number; maxX: number },
  side: "code" | "agent",
): number | null {
  const col = getPanel(layout, side);
  if (!col) return null;
  const cx = col.client.x + col.client.width / 2;
  const pad = PANEL_EDGE_INSET_PX + PANEL_TRAVEL_STAGING_GOAL_INSET_PX;
  const lo = band.minX + pad;
  const hi = band.maxX - pad;
  if (hi <= lo + 2) return (band.minX + band.maxX) / 2;
  return Math.abs(lo - cx) <= Math.abs(hi - cx) ? lo : hi;
}
