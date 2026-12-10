export type PanelId =
  | "notification"
  | "code"
  | "codeFloor"
  | "editor"
  | "editorTop"
  | "agent"
  | "agentFloor"
  | "terminal"
  | "tabs";

const LABEL_TO_ID: Record<string, PanelId> = {
  notification: "notification",
  code: "code",
  threads: "code",
  sidebar: "code",
  editor: "editor",
  main: "editor",
  chatbox: "editorTop",
  agent: "agent",
  "agent window": "agent",
  terminal: "terminal",
  tabs: "tabs",
};

export function normalizeZoneLabel(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

export function panelIdFromLabel(label: string): PanelId | null {
  return LABEL_TO_ID[normalizeZoneLabel(label)] ?? null;
}

export function isTitleZoneLabel(label: string): boolean {
  return normalizeZoneLabel(label) === "title";
}

export function panelWalksOnBottom(id: PanelId): boolean {
  return id === "editor" || id === "codeFloor" || id === "agentFloor";
}

export function adjacentPanelSeamXs(input: {
  fromMinX: number;
  fromMaxX: number;
  toMinX: number;
  toMaxX: number;
  insetPx: number;
}): { approachX: number; climbX: number } | null {
  const fromMid = (input.fromMinX + input.fromMaxX) / 2;
  const toMid = (input.toMinX + input.toMaxX) / 2;
  if (!Number.isFinite(fromMid) || !Number.isFinite(toMid)) return null;
  if (input.fromMaxX - input.fromMinX < 2 || input.toMaxX - input.toMinX < 2) return null;

  const clampBand = (x: number, lo: number, hi: number): number => {
    const a = lo + input.insetPx;
    const b = hi - input.insetPx;
    if (b <= a + 2) return (lo + hi) / 2;
    return Math.max(a, Math.min(b, x));
  };

  const destIsLeft = toMid < fromMid;
  if (destIsLeft) {
    return {
      approachX: clampBand(input.fromMinX + input.insetPx, input.fromMinX, input.fromMaxX),
      climbX: clampBand(input.toMaxX - input.insetPx, input.toMinX, input.toMaxX),
    };
  }
  return {
    approachX: clampBand(input.fromMaxX - input.insetPx, input.fromMinX, input.fromMaxX),
    climbX: clampBand(input.toMinX + input.insetPx, input.toMinX, input.toMaxX),
  };
}
