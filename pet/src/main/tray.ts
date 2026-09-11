import type { Menu, NativeImage, Tray } from "electron";
import { getElectron } from "./electronApi";

export interface TrayFollowState {
  followCursorWindow: boolean;
}

export interface TrayCallbacks {
  onCalibrate: () => void;
  onOpenPetRendererDevtools: () => void;
  onReload: () => void;
  onQuit: () => void;
  onFollowPolicyChanged?: () => void;
}

export function createTray(icon: NativeImage, cb: TrayCallbacks, follow: TrayFollowState): Tray {
  const { Menu, Tray: TrayCtor } = getElectron();
  const tray = new TrayCtor(icon);
  tray.setToolTip("Agents Kitty");

  function buildMenu(): Menu {
    return Menu.buildFromTemplate([
      { label: "Calibrate panel zones…", click: cb.onCalibrate },
      {
        label: "Open pet renderer DevTools",
        click: cb.onOpenPetRendererDevtools,
      },
      { type: "separator" },
      {
        type: "checkbox",
        label: "Follow Agents window (active only)",
        checked: follow.followCursorWindow,
        click: () => {
          follow.followCursorWindow = !follow.followCursorWindow;
          tray.setContextMenu(buildMenu());
          cb.onFollowPolicyChanged?.();
        },
      },
      { type: "separator" },
      { label: "Reload", click: cb.onReload },
      { type: "separator" },
      { label: "Quit", click: cb.onQuit },
    ]);
  }

  tray.setContextMenu(buildMenu());
  return tray;
}
