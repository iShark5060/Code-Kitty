import type { CalibrationZone, ScreenRect } from "./ipc";

export function screenToWindowDip(screen: ScreenRect, attach: ScreenRect): ScreenRect {
  return {
    x: screen.x - attach.x,
    y: screen.y - attach.y,
    width: screen.width,
    height: screen.height,
  };
}

export function zoneToScreenDip(
  zone: CalibrationZone,
  attach: ScreenRect | null,
): ScreenRect | null {
  if (zone.windowRect) {
    if (!attach) return null;
    return {
      x: attach.x + zone.windowRect.x,
      y: attach.y + zone.windowRect.y,
      width: zone.windowRect.width,
      height: zone.windowRect.height,
    };
  }
  if (zone.screenRect) {
    return { ...zone.screenRect };
  }
  return null;
}
