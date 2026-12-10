import type { Menu, MenuItemConstructorOptions, NativeImage, Tray } from "electron";
import { CODE_KITTY_WINDOW_TITLE, processNamesMatch, type AttachChoice } from "./agentsWindow";
import { getElectron } from "./electronApi";

export interface TrayFollowState {
  followCursorWindow: boolean;
  targetProcessName: string;
}

export interface TrayCallbacks {
  onCalibrate: () => void;
  onOpenPetRendererDevtools: () => void;
  onReload: () => void;
  onQuit: () => void;
  onFollowPolicyChanged?: () => void;
  onTargetProcessChanged?: (processName: string) => void;
}

export interface TrayController {
  setAppChoices: (choices: readonly AttachChoice[]) => void;
}

function menuLabel(choice: AttachChoice): string {
  const title = choice.title.replace(/\s+/g, " ").trim();
  const raw = title ? `${choice.processName} - ${title}` : choice.processName;
  const clipped = raw.length > 80 ? `${raw.slice(0, 79)}…` : raw;
  return clipped.replaceAll("&", "&&");
}

export function createTray(
  icon: NativeImage,
  cb: TrayCallbacks,
  follow: TrayFollowState,
): TrayController {
  const { Menu, Tray: TrayCtor } = getElectron();
  const tray: Tray = new TrayCtor(icon);
  tray.setToolTip(CODE_KITTY_WINDOW_TITLE);

  let cached: readonly AttachChoice[] = [];
  let choiceKey = "";

  function menuKey(choices: readonly AttachChoice[]): string {
    return [
      follow.followCursorWindow ? "1" : "0",
      follow.targetProcessName,
      ...choices.map((c) => `${c.processName}\t${c.title}`),
    ].join("\n");
  }

  function selectTarget(processName: string): void {
    follow.targetProcessName = processName;
    publishMenu();
    cb.onTargetProcessChanged?.(processName);
  }

  function buildMenu(): Menu {
    const radios: MenuItemConstructorOptions[] = [
      {
        type: "radio",
        label: "Not selected",
        checked: follow.targetProcessName.trim() === "",
        click: () => selectTarget(""),
      },
    ];
    const seen = cached.some((c) => processNamesMatch(c.processName, follow.targetProcessName));
    if (follow.targetProcessName.trim() && !seen) {
      radios.push({
        type: "radio",
        label: menuLabel({ processName: follow.targetProcessName, title: "not running" }),
        checked: true,
        click: () => selectTarget(follow.targetProcessName),
      });
    }
    for (const choice of cached) {
      radios.push({
        type: "radio",
        label: menuLabel(choice),
        checked: processNamesMatch(choice.processName, follow.targetProcessName),
        click: () => selectTarget(choice.processName),
      });
    }

    const appSubmenu: MenuItemConstructorOptions[] = [...radios];
    if (cached.length === 0) {
      appSubmenu.push({ type: "separator" }, { label: "No other windows", enabled: false });
    }

    return Menu.buildFromTemplate([
      { label: "Calibrate panel zones…", click: cb.onCalibrate },
      { type: "separator" },
      { label: "App", submenu: appSubmenu },
      {
        type: "checkbox",
        label: "Follow selected app (active only)",
        checked: follow.followCursorWindow,
        click: () => {
          follow.followCursorWindow = !follow.followCursorWindow;
          publishMenu();
          cb.onFollowPolicyChanged?.();
        },
      },
      { type: "separator" },
      {
        label: "Open pet renderer DevTools",
        click: cb.onOpenPetRendererDevtools,
      },
      { label: "Reload", click: cb.onReload },
      { type: "separator" },
      { label: "Quit", click: cb.onQuit },
    ]);
  }

  function publishMenu(): void {
    choiceKey = menuKey(cached);
    tray.setContextMenu(buildMenu());
  }

  publishMenu();

  return {
    setAppChoices(choices: readonly AttachChoice[]): void {
      const key = menuKey(choices);
      if (key === choiceKey) return;
      cached = choices;
      publishMenu();
    },
  };
}
