import type { CalibrationZone } from "./ipc";

export const ZONE_COLOR_PALETTE = [
  "#e57373",
  "#64b5f6",
  "#81c784",
  "#ffb74d",
  "#ba68c8",
  "#4db6ac",
  "#fff176",
  "#f06292",
  "#7986cb",
  "#aed581",
  "#ff8a65",
  "#4fc3f7",
  "#dce775",
  "#9575cd",
  "#4dd0e1",
  "#ff7043",
] as const;

const ZONE_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidZoneColor(color: unknown): color is string {
  return typeof color === "string" && ZONE_COLOR_RE.test(color);
}

export function normalizeZoneColor(color: string): string {
  return color.toLowerCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const h = hex.slice(1);
  const r = Number.parseInt(h.slice(0, 2), 16);
  const g = Number.parseInt(h.slice(2, 4), 16);
  const b = Number.parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function randomUniqueHex(used: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 64; attempt++) {
    const hue = Math.floor(Math.random() * 360);
    const sat = 55 + Math.floor(Math.random() * 30);
    const light = 52 + Math.floor(Math.random() * 18);
    const hex = hslToHex(hue, sat, light);
    if (!used.has(hex)) return hex;
  }
  let n = 0;
  while (used.has(`#${n.toString(16).padStart(6, "0")}`)) n++;
  return `#${n.toString(16).padStart(6, "0")}`;
}

function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toByte = (v: number) => Math.round((v + m) * 255);
  return `#${[toByte(r), toByte(g), toByte(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function pickUniqueZoneColor(used: ReadonlySet<string>): string {
  for (const raw of ZONE_COLOR_PALETTE) {
    const color = normalizeZoneColor(raw);
    if (!used.has(color)) return color;
  }
  return randomUniqueHex(used);
}

export function ensureUniqueZoneColors(zones: CalibrationZone[]): void {
  const used = new Set<string>();
  for (const zone of zones) {
    const existing =
      zone.color && isValidZoneColor(zone.color) ? normalizeZoneColor(zone.color) : null;
    if (existing && !used.has(existing)) {
      zone.color = existing;
      used.add(existing);
      continue;
    }
    const next = pickUniqueZoneColor(used);
    zone.color = next;
    used.add(next);
  }
}
