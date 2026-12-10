import { zoneToScreenDip } from "../../shared/calibrationGeometry";
import type { CalibrationZone, ScreenRect } from "../../shared/ipc";
import { insetChatboxTop, joinCoplanarSpan, sidebarClimbXFromRight } from "../../shared/panelEdges";
import {
  isTitleZoneLabel,
  panelIdFromLabel,
  panelWalksOnBottom,
  type PanelId,
} from "../../shared/panelIds";
import {
  CHATBOX_CORNER_INSET_PX,
  COPLANAR_FLOOR_Y_PX,
  PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX,
  CLIMB_GRAB_LEFT_OF_CENTER_PX,
} from "../../shared/petConstants";
import {
  PANEL_BLOCK_INWARD_INSET_PX,
  PANEL_OUTER_EDGE_EPS_PX,
  PANEL_WALK_MIN_BAND_PX,
} from "./moveset";

export type { PanelId };
export { panelIdFromLabel };

export interface ZoneClient {
  id: PanelId;
  label: string;
  zone: CalibrationZone;
  client: { x: number; y: number; width: number; height: number };
  screen: ScreenRect;
}

export interface CalibratedZone {
  label: string;
  zone: CalibrationZone;
  client: { x: number; y: number; width: number; height: number };
  screen: ScreenRect;
}

export interface PanelLayout {
  byId: Map<PanelId, ZoneClient>;
  title: CalibratedZone | null;
}

export interface NotificationStripBand {
  minX: number;
  maxX: number;
  floorY: number;
}

export interface NotificationStripSegments {
  strip: NotificationStripBand;
  notificationCode: { minX: number; maxX: number } | null;
  notificationCenter: { minX: number; maxX: number } | null;
  notificationAgent: { minX: number; maxX: number } | null;
}

export function buildPanelLayout(
  zones: CalibrationZone[],
  attach: ScreenRect | null,
  screenX: number,
  screenY: number,
): PanelLayout | null {
  if (!attach || zones.length === 0) return null;

  const byId = new Map<PanelId, ZoneClient>();
  let title: CalibratedZone | null = null;

  for (const z of zones) {
    if (isTitleZoneLabel(z.label)) {
      const sr = zoneToScreenDip(z, attach);
      if (!sr) continue;
      const client = {
        x: sr.x - screenX,
        y: sr.y - screenY,
        width: sr.width,
        height: sr.height,
      };
      title = { label: z.label, zone: z, client, screen: sr };
      continue;
    }

    const id = panelIdFromLabel(z.label);
    if (!id) continue;
    const sr = zoneToScreenDip(z, attach);
    if (!sr) continue;
    const client = {
      x: sr.x - screenX,
      y: sr.y - screenY,
      width: sr.width,
      height: sr.height,
    };
    byId.set(id, { id, label: z.label, zone: z, client, screen: sr });
  }

  const editor = byId.get("editor");
  if (editor && !byId.has("editorTop")) {
    byId.set("editorTop", {
      id: "editorTop",
      label: editor.label,
      zone: editor.zone,
      client: editor.client,
      screen: editor.screen,
    });
  }

  const addFloor = (from: PanelId, floor: PanelId): void => {
    const z = byId.get(from);
    if (!z || byId.has(floor)) return;
    byId.set(floor, { ...z, id: floor });
  };
  addFloor("code", "codeFloor");
  addFloor("agent", "agentFloor");

  // ponytail: IDE graphs still list notification/terminal/tabs; skip them if undrawn.
  if (byId.size === 0) return null;

  return { byId, title };
}

function intervalIntersect(
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): { minX: number; maxX: number } | null {
  const lo = Math.max(a0, b0);
  const hi = Math.min(a1, b1);
  if (hi <= lo + 0.5) return null;
  return { minX: lo, maxX: hi };
}

function unionHorizontalSpan(
  layout: PanelLayout,
  ids: readonly PanelId[],
): { minX: number; maxX: number } | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const id of ids) {
    const z = layout.byId.get(id);
    if (!z) continue;
    lo = Math.min(lo, z.client.x);
    hi = Math.max(hi, z.client.x + z.client.width);
  }
  if (lo === Infinity) return null;
  return { minX: lo, maxX: hi };
}

export function notificationStripSegments(layout: PanelLayout): NotificationStripSegments | null {
  const n = layout.byId.get("notification");
  if (!n) return null;

  const sx0 = n.client.x;
  const sx1 = n.client.x + n.client.width;
  const strip: NotificationStripBand = {
    minX: sx0,
    maxX: sx1,
    floorY: n.client.y,
  };

  const code = layout.byId.get("code");
  const agent = layout.byId.get("agent");
  const center = unionHorizontalSpan(layout, ["editor", "terminal", "tabs"]);

  return {
    strip,
    notificationCode: code
      ? intervalIntersect(sx0, sx1, code.client.x, code.client.x + code.client.width)
      : null,
    notificationCenter: center ? intervalIntersect(sx0, sx1, center.minX, center.maxX) : null,
    notificationAgent: agent
      ? intervalIntersect(sx0, sx1, agent.client.x, agent.client.x + agent.client.width)
      : null,
  };
}

export function launchEdgeStripThirdInnerTowardCenterStack(
  segments: NotificationStripSegments,
  third: "code" | "agent",
  approachBounds: { minX: number; maxX: number },
  insetPx: number,
): number | null {
  const band = third === "code" ? segments.notificationCode : segments.notificationAgent;
  if (!band) return null;
  const lo = approachBounds.minX + insetPx;
  const hi = approachBounds.maxX - insetPx;
  if (hi <= lo + 2) return null;
  const x = third === "code" ? band.maxX - insetPx : band.minX + insetPx;
  return Math.max(lo, Math.min(hi, x));
}

export function innerEdgePanelTopTowardCenterStack(
  layout: PanelLayout,
  panelId: "code" | "agent",
  viewportWidth: number,
  insetPx: number,
): number | null {
  const z = layout.byId.get(panelId);
  if (!z) return null;
  const wb = inwardWalkBoundsOnPanelTop(z.client, viewportWidth);
  const lo = wb.minX + insetPx;
  const hi = wb.maxX - insetPx;
  if (hi <= lo + 2) return (wb.minX + wb.maxX) / 2;
  return panelId === "code" ? hi : lo;
}

export function overlapStripCenterThirdOnWalkBand(
  layout: PanelLayout,
  ow: { minX: number; maxX: number },
): { minX: number; maxX: number } | null {
  const seg = notificationStripSegments(layout);
  if (!seg?.notificationCenter) return null;
  return intervalIntersect(
    ow.minX,
    ow.maxX,
    seg.notificationCenter.minX,
    seg.notificationCenter.maxX,
  );
}

export function notificationStripWander(
  layout: PanelLayout,
  horizontalMarginPx: number,
): { minX: number; maxX: number; floorY: number } | null {
  const n = layout.byId.get("notification");
  if (!n) return null;
  const m = horizontalMarginPx;
  const { x, y, width } = n.client;
  const minX = x + m;
  const maxX = x + width - m;
  if (maxX <= minX + 4) return null;
  return { minX, maxX, floorY: y };
}

function applyWalkBandInsets(
  x: number,
  width: number,
  viewportWidth: number,
): { minX: number; maxX: number } {
  const eps = PANEL_OUTER_EDGE_EPS_PX;
  const inset = PANEL_BLOCK_INWARD_INSET_PX;
  let minX = x;
  let maxX = x + width;
  if (x <= eps) minX += inset;
  if (x + width >= viewportWidth - eps) maxX -= inset;

  const minBand = PANEL_WALK_MIN_BAND_PX;
  if (maxX - minX < minBand) {
    const cx = x + width / 2;
    let lo = cx - minBand / 2;
    let hi = cx + minBand / 2;
    lo = Math.max(x, lo);
    hi = Math.min(x + width, hi);
    if (hi - lo >= minBand - 0.5) {
      minX = lo;
      maxX = hi;
    }
  }

  return { minX, maxX };
}

export function titleWalkBand(
  layout: PanelLayout,
  viewportWidth: number,
): NotificationStripBand | null {
  const t = layout.title;
  if (!t) return null;
  const { x, y, width, height } = t.client;
  const floorY = y + height;
  const { minX, maxX } = applyWalkBandInsets(x, width, viewportWidth);

  if (maxX <= minX + 4) return null;
  return { minX, maxX, floorY };
}

export function getPanel(layout: PanelLayout | null, id: PanelId): ZoneClient | undefined {
  return layout?.byId.get(id);
}

export function feetOnPanelTop(
  x: number,
  feetY: number,
  z: ZoneClient,
  tolY = PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX,
): boolean {
  return (
    feetY >= z.client.y - tolY &&
    feetY <= z.client.y + tolY &&
    x >= z.client.x &&
    x <= z.client.x + z.client.width
  );
}

export function feetOnHorizontalBand(
  x: number,
  feetY: number,
  band: { minX: number; maxX: number; floorY: number },
  tolY = PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX,
): boolean {
  return Math.abs(feetY - band.floorY) <= tolY && x >= band.minX && x <= band.maxX;
}

export function feetOnNotificationStrip(
  x: number,
  feetY: number,
  strip: { minX: number; maxX: number; floorY: number },
  tolY = PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX,
): boolean {
  return feetOnHorizontalBand(x, feetY, strip, tolY);
}

export function resolveColumnOnTitleBand(layout: PanelLayout, x: number): PanelId | null {
  const order: PanelId[] = ["tabs", "code", "agent"];
  for (const id of order) {
    const z = layout.byId.get(id);
    if (!z) continue;
    const c = z.client;
    if (x >= c.x && x <= c.x + c.width) return id;
  }
  return null;
}

export function resolveSurfaceAtFeet(
  layout: PanelLayout,
  x: number,
  feetY: number,
  strip: { minX: number; maxX: number; floorY: number } | null,
  viewportWidth: number,
  tolY = PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX,
): PanelId | null {
  const titleBand = titleWalkBand(layout, viewportWidth);
  const stripOn = strip !== null && feetOnHorizontalBand(x, feetY, strip, tolY);
  const titleOn = titleBand !== null && feetOnHorizontalBand(x, feetY, titleBand, tolY);

  if (stripOn && titleOn && strip && titleBand) {
    const dStrip = Math.abs(feetY - strip.floorY);
    const dTitle = Math.abs(feetY - titleBand.floorY);
    if (dTitle <= dStrip) {
      const col = resolveColumnOnTitleBand(layout, x);
      if (col) return col;
    }
    return "notification";
  }
  if (stripOn && strip) return "notification";

  const order: PanelId[] = [
    "codeFloor",
    "agentFloor",
    "code",
    "agent",
    "tabs",
    "editorTop",
    "editor",
    "terminal",
  ];
  for (const id of order) {
    const wb = walkBoundsForSurface(layout, id, strip, viewportWidth);
    if (wb && feetOnHorizontalBand(x, feetY, wb, tolY)) return id;
  }
  return null;
}

export function titleColumnWalkBoundsForTravel(
  layout: PanelLayout,
  surface: PanelId,
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } | null {
  if (surface !== "tabs" && surface !== "code" && surface !== "agent") return null;
  const tb = titleWalkBand(layout, viewportWidth);
  if (!tb) return null;
  const z = layout.byId.get(surface);
  if (!z) return null;
  const inner = inwardWalkBoundsOnPanelTop(z.client, viewportWidth);
  const lo = Math.max(tb.minX, inner.minX);
  const hi = Math.min(tb.maxX, inner.maxX);
  if (hi <= lo + 4) return { ...tb };
  return { minX: lo, maxX: hi, floorY: tb.floorY };
}

export function walkBoundsForSurface(
  layout: PanelLayout,
  surface: PanelId,
  strip: { minX: number; maxX: number; floorY: number } | null,
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } | null {
  if (surface === "notification") {
    return strip ? { ...strip } : null;
  }
  const z = layout.byId.get(surface);
  if (!z) return null;
  if (surface === "editorTop") {
    const top = inwardWalkBoundsOnPanelTop(z.client, viewportWidth);
    const inset = insetChatboxTop(
      z.client.x,
      z.client.width,
      top.minX,
      top.maxX,
      CHATBOX_CORNER_INSET_PX,
    );
    return inset ? { ...inset, floorY: top.floorY } : top;
  }
  if (panelWalksOnBottom(surface)) {
    return inwardWalkBoundsOnPanelBottom(z.client, viewportWidth);
  }
  return inwardWalkBoundsOnPanelTop(z.client, viewportWidth);
}

const COPLANAR_PARTNER: Partial<Record<PanelId, PanelId>> = {
  code: "agent",
  agent: "code",
  codeFloor: "agentFloor",
  agentFloor: "codeFloor",
};

export function locomotionBoundsForSurface(
  layout: PanelLayout,
  surface: PanelId,
  strip: { minX: number; maxX: number; floorY: number } | null,
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } | null {
  const own = walkBoundsForSurface(layout, surface, strip, viewportWidth);
  if (!own) return null;
  const partnerId = COPLANAR_PARTNER[surface];
  if (!partnerId) return own;
  const partner = walkBoundsForSurface(layout, partnerId, strip, viewportWidth);
  return joinCoplanarSpan(own, partner, COPLANAR_FLOOR_Y_PX);
}

export function sidebarClimbX(
  layout: PanelLayout,
  side: "inside" | "outside",
  scale: number,
): number | null {
  const sidebar = layout.byId.get("code");
  if (!sidebar) return null;
  const right = sidebar.client.x + sidebar.client.width;
  const inset = CLIMB_GRAB_LEFT_OF_CENTER_PX * scale;
  return sidebarClimbXFromRight(right, side, inset);
}

export { pickXInRanges, xRangesOutside } from "../../shared/panelEdges";

const HOME_SURFACE_ORDER: readonly PanelId[] = [
  "codeFloor",
  "agentFloor",
  "editorTop",
  "code",
  "agent",
  "editor",
];

export function preferredHomeBounds(
  layout: PanelLayout,
  strip: { minX: number; maxX: number; floorY: number } | null,
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } | null {
  for (const id of HOME_SURFACE_ORDER) {
    const bounds = locomotionBoundsForSurface(layout, id, strip, viewportWidth);
    if (bounds) return bounds;
  }
  return null;
}

export function inwardWalkBoundsOnPanelTop(
  client: { x: number; y: number; width: number; height: number },
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } {
  const { x, y, width } = client;
  const { minX, maxX } = applyWalkBandInsets(x, width, viewportWidth);
  return { minX, maxX, floorY: y };
}

export function inwardWalkBoundsOnPanelBottom(
  client: { x: number; y: number; width: number; height: number },
  viewportWidth: number,
): { minX: number; maxX: number; floorY: number } {
  const { x, y, width, height } = client;
  const { minX, maxX } = applyWalkBandInsets(x, width, viewportWidth);
  return { minX, maxX, floorY: y + height };
}

export function anchorXForApproach(dest: ZoneClient, walkMinX: number, walkMaxX: number): number {
  const cx = dest.client.x + dest.client.width / 2;
  return Math.max(walkMinX, Math.min(walkMaxX, cx));
}

export type TravelWalkBandKind = "notificationStrip" | "panelTop";

export function walkBandsOverlapHorizontally(
  minA: number,
  maxA: number,
  minB: number,
  maxB: number,
): boolean {
  return Math.max(minA, minB) < Math.min(maxA, maxB) - 0.5;
}

export function overlapCenterStackWalkWithNotification(
  layout: PanelLayout,
  surface: "editor" | "terminal" | "tabs",
  strip: { minX: number; maxX: number; floorY: number } | null,
  viewportWidth: number,
): { minX: number; maxX: number } | null {
  const wb = walkBoundsForSurface(layout, surface, strip, viewportWidth);
  const n = layout.byId.get("notification");
  if (!wb || !n) return null;
  return intervalIntersect(wb.minX, wb.maxX, n.client.x, n.client.x + n.client.width);
}

export function pushXOutsideHorizontalHole(
  x: number,
  forbidLo: number,
  forbidHi: number,
  boundLo: number,
  boundHi: number,
): number {
  x = Math.max(boundLo, Math.min(boundHi, x));
  if (forbidHi <= forbidLo + 0.5) return x;
  const h0 = Math.max(forbidLo, boundLo);
  const h1 = Math.min(forbidHi, boundHi);
  if (h1 <= h0 + 0.5) return x;
  if (x <= h0 || x >= h1) return x;

  const leftPad = Math.max(boundLo, h0 - 1);
  const rightPad = Math.min(boundHi, h1 + 1);
  const candidates: number[] = [];
  if (leftPad < h0 - 0.25) candidates.push(leftPad);
  if (rightPad > h1 + 0.25) candidates.push(rightPad);
  if (candidates.length === 0) {
    candidates.push(boundLo, boundHi);
  }
  let best = candidates[0]!;
  let bestD = Math.abs(best - x);
  for (const c of candidates) {
    const d = Math.abs(c - x);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return Math.max(boundLo, Math.min(boundHi, best));
}

export function enforceHorizontalHoleLandingMargin(
  x: number,
  forbidLo: number,
  forbidHi: number,
  boundLo: number,
  boundHi: number,
  gapPx: number,
): number {
  x = Math.max(boundLo, Math.min(boundHi, x));
  if (forbidHi <= forbidLo + 0.5) return x;
  const g = Math.max(0, gapPx);

  if (x < forbidLo) {
    const maxLeftSafe = forbidLo - g;
    if (maxLeftSafe >= boundLo) x = Math.min(x, maxLeftSafe);
    return Math.max(boundLo, Math.min(boundHi, x));
  }
  if (x > forbidHi) {
    const minRightSafe = forbidHi + g;
    if (minRightSafe <= boundHi) x = Math.max(x, minRightSafe);
    return Math.max(boundLo, Math.min(boundHi, x));
  }
  return x;
}

export function climbPanelTopAvoidStripOverlap(
  walkMinX: number,
  walkMaxX: number,
  aimX: number,
  insetPx: number,
  innerSeamTowardX: number | undefined,
  stripOverlapOnWalk: { minX: number; maxX: number } | null,
): number {
  const lo = walkMinX + insetPx;
  const hi = walkMaxX - insetPx;
  const ref = innerSeamTowardX ?? aimX;

  if (hi <= lo + 2) {
    if (lo <= hi) return ref <= (walkMinX + walkMaxX) / 2 ? lo : hi;
    return (walkMinX + walkMaxX) / 2;
  }

  if (
    !stripOverlapOnWalk ||
    stripOverlapOnWalk.maxX <= walkMinX ||
    stripOverlapOnWalk.minX >= walkMaxX
  ) {
    return climbColumnForTravel(walkMinX, walkMaxX, aimX, insetPx, "panelTop", innerSeamTowardX);
  }

  const leftClear = lo < stripOverlapOnWalk.minX - 0.5;
  const rightClear = hi > stripOverlapOnWalk.maxX + 0.5;

  if (leftClear && rightClear) {
    const midOv = (stripOverlapOnWalk.minX + stripOverlapOnWalk.maxX) / 2;
    return ref < midOv ? lo : hi;
  }
  if (leftClear) return lo;
  if (rightClear) return hi;

  return climbColumnForTravel(walkMinX, walkMaxX, aimX, insetPx, "panelTop", innerSeamTowardX);
}

export function climbColumnForTravel(
  walkMinX: number,
  walkMaxX: number,
  aimX: number,
  insetPx: number,
  bandKind: TravelWalkBandKind,
  innerSeamTowardX?: number,
): number {
  const lo = walkMinX + insetPx;
  const hi = walkMaxX - insetPx;
  if (hi <= lo + 2) {
    if (lo <= hi) {
      const ref = innerSeamTowardX ?? aimX;
      return ref <= (walkMinX + walkMaxX) / 2 ? lo : hi;
    }
    return (walkMinX + walkMaxX) / 2;
  }

  if (bandKind === "notificationStrip") {
    return Math.max(lo, Math.min(hi, aimX));
  }

  const mid = (walkMinX + walkMaxX) / 2;
  const ref = innerSeamTowardX ?? aimX;
  if (ref < mid) return lo;
  if (ref > mid) return hi;
  if (aimX < mid) return lo;
  if (aimX > mid) return hi;
  return lo;
}
