import type { ScreenRect } from "../../shared/ipc";

export function screenRectOverlapsViewport(
  bounds: ScreenRect,
  screenX: number,
  screenY: number,
  innerWidth: number,
  innerHeight: number,
): boolean {
  const ax2 = bounds.x + bounds.width;
  const ay2 = bounds.y + bounds.height;
  const xOverlap = Math.max(bounds.x, screenX) < Math.min(ax2, screenX + innerWidth);
  const yOverlap = Math.max(bounds.y, screenY) < Math.min(ay2, screenY + innerHeight);
  return xOverlap && yOverlap;
}
