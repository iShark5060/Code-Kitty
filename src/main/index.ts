import fs from "node:fs";
import path from "node:path";
import type { BrowserWindow } from "electron";
import {
  CURSOR_ATTACH_POLL_INTERVAL_MS,
  OVERLAY_BACKGROUND_COLOR,
  PET_WS_PORT,
} from "../shared/petConstants";
import { readCalibration, writeCalibration } from "./calibrationStore";
import { readAttachTarget, writeAttachTarget } from "./attachTargetStore";
import { CODE_KITTY_WINDOW_TITLE } from "./agentsWindow";
import { isCodeKittyOverlay, pollCursorAttachState } from "./cursorAttach";
import { bootstrapElectron, getElectron } from "./electronApi";
import { isProcessStdioWritable } from "./stdioConsoleGuard";
import { startIpcServer, stopIpcServer } from "./ipcServer";
import { createTray, type TrayController } from "./tray";
import type { CalibrationFile, ScreenRect } from "../shared/ipc";

const TRAY_ICON_FILE = "tray-icon.png";

function resolvePublicAsset(fileName: string): string | null {
  const dirs = [
    path.resolve(__dirname, "..", "renderer"),
    path.resolve(__dirname, "..", "..", "public"),
    path.resolve(getElectron().app.getAppPath(), "renderer"),
  ];
  for (const dir of dirs) {
    const candidate = path.join(dir, fileName);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

type ConsoleMessagePayload = {
  message: string;
  level: "info" | "warning" | "error" | "debug";
  lineNumber: number;
  sourceId: string;
  frame: Electron.WebFrameMain;
};

let mainWindow: BrowserWindow | null = null;
let calibrationVisible = false;
let rendererConsoleMirrorToTerminal = true;

const followState = { followCursorWindow: true, targetProcessName: "" };
let attachPollTimer: ReturnType<typeof setTimeout> | null = null;
let attachPollAbort = false;
let isForegroundAttachTickRunning = false;
let lastAttachBounds: ScreenRect | null = null;
let isCursorForeground = false;
let trayControls: TrayController | null = null;

function physicalRectToDip(rect: ScreenRect): ScreenRect {
  if (process.platform !== "win32") return rect;
  try {
    const { screen } = getElectron();
    const d = screen.screenToDipRect(null, rect);
    return { x: d.x, y: d.y, width: d.width, height: d.height };
  } catch {
    return rect;
  }
}

function applyPetOverlayWindowLayering(win: BrowserWindow): void {
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (process.platform === "win32") {
    try {
      win.moveTop();
    } catch {
      // ignore
    }
  }
}

function refreshMousePolicy(): void {
  if (!mainWindow) return;
  if (calibrationVisible) {
    mainWindow.setIgnoreMouseEvents(false);
    mainWindow.setFocusable(true);
    mainWindow.focus();
    mainWindow.webContents.send("kitty:setInteractive", true);
    return;
  }
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.setFocusable(false);
  mainWindow.webContents.send("kitty:setInteractive", false);
}

function sendCursorAttach(bounds: ScreenRect | null): void {
  mainWindow?.webContents.send("kitty:cursorAttach", bounds);
}

function createWindow(): BrowserWindow {
  const { BrowserWindow, screen } = getElectron();
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.bounds;

  const win = new BrowserWindow({
    title: CODE_KITTY_WINDOW_TITLE,
    x,
    y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: false,
    show: false,
    backgroundColor: OVERLAY_BACKGROUND_COLOR,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      sandbox: false,
    },
  });

  applyPetOverlayWindowLayering(win);
  win.setIgnoreMouseEvents(true, { forward: true });

  win.webContents.on("did-finish-load", () => {
    applyPetOverlayWindowLayering(win);
  });

  if (process.env["ELECTRON_RENDERER_URL"]) {
    win.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  const wcConsole = win.webContents as Electron.WebContents & {
    on(
      event: "console-message",
      listener: (details: Electron.Event<ConsoleMessagePayload>) => void,
    ): Electron.WebContents;
  };
  wcConsole.on("console-message", (details: Electron.Event<ConsoleMessagePayload>) => {
    if (!rendererConsoleMirrorToTerminal || !isProcessStdioWritable()) return;
    const { message, level, lineNumber, sourceId } = details;
    const tag =
      level === "error"
        ? "error"
        : level === "warning"
          ? "warn"
          : level === "info"
            ? "info"
            : "verbose";
    const where =
      sourceId && typeof lineNumber === "number"
        ? ` (${sourceId}:${lineNumber})`
        : sourceId
          ? ` (${sourceId})`
          : "";
    const out = `[renderer][${tag}] ${message}${where}`;
    try {
      if (level === "error") console.error(out);
      else if (level === "warning") console.warn(out);
      else console.log(out);
    } catch {
      // ignore
    }
  });

  return win;
}

function syncPetOverlayWindowVisibility(): void {
  if (!mainWindow) return;
  const ideAttached = lastAttachBounds !== null;
  const show =
    calibrationVisible || (followState.followCursorWindow && ideAttached && isCursorForeground);
  try {
    if (show) {
      if (!mainWindow.isVisible()) mainWindow.show();
    } else if (mainWindow.isVisible()) {
      mainWindow.hide();
    }
  } catch (err) {
    console.warn("[kitty] overlay show/hide:", err);
  }
}

async function tickForegroundAttach(): Promise<void> {
  if (!mainWindow) return;
  if (isForegroundAttachTickRunning) return;
  isForegroundAttachTickRunning = true;
  try {
    const state = await pollCursorAttachState(followState.targetProcessName);
    trayControls?.setAppChoices(state.choices);
    let attach: ScreenRect | null = null;
    let cursorForeground = false;
    if (followState.followCursorWindow) {
      const win = state.attachWindow;
      cursorForeground = state.cursorIsForeground;
      if (win && !isCodeKittyOverlay(win.processName, win.title)) {
        attach = physicalRectToDip(win.bounds);
      }
    }

    isCursorForeground = cursorForeground;
    lastAttachBounds = attach;
    syncPetOverlayWindowVisibility();
    sendCursorAttach(attach);
  } finally {
    isForegroundAttachTickRunning = false;
  }
}

async function runForegroundAttachPollLoopIteration(): Promise<void> {
  if (attachPollAbort) return;
  await tickForegroundAttach();
  if (attachPollAbort) return;
  attachPollTimer = setTimeout(() => {
    attachPollTimer = null;
    void runForegroundAttachPollLoopIteration();
  }, CURSOR_ATTACH_POLL_INTERVAL_MS);
}

function setCalibrationVisible(value: boolean): void {
  calibrationVisible = value;
  refreshMousePolicy();
  mainWindow?.webContents.send("kitty:setCalibration", value);
  syncPetOverlayWindowVisibility();
}

function getTrayIcon(): Electron.NativeImage {
  const { nativeImage } = getElectron();
  const iconPath = resolvePublicAsset(TRAY_ICON_FILE);
  if (!iconPath) {
    console.error("[kitty] tray icon not found:", TRAY_ICON_FILE);
    return nativeImage.createEmpty();
  }
  try {
    const img = nativeImage.createFromPath(iconPath);
    if (img.isEmpty()) return nativeImage.createEmpty();
    const traySize = process.platform === "win32" ? 16 : process.platform === "darwin" ? 22 : 24;
    const { width, height } = img.getSize();
    if (width === traySize && height === traySize) return img;
    return img.resize({ width: traySize, height: traySize });
  } catch (err) {
    console.error("[kitty] failed to build tray icon", err);
    return nativeImage.createEmpty();
  }
}

function registerKittyMain(): void {
  const { app, ipcMain, screen } = getElectron();
  app.setName(CODE_KITTY_WINDOW_TITLE);
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  app.whenReady().then(() => {
    followState.targetProcessName = readAttachTarget();
    mainWindow = createWindow();
    refreshMousePolicy();

    trayControls = createTray(
      getTrayIcon(),
      {
        onCalibrate: () => setCalibrationVisible(true),
        onOpenPetRendererDevtools: () => {
          if (!mainWindow) return;
          try {
            mainWindow.setFocusable(true);
            mainWindow.webContents.openDevTools({ mode: "detach" });
          } catch (err) {
            console.warn("[kitty] openDevTools failed:", err);
          }
        },
        onReload: () => mainWindow?.reload(),
        onQuit: () => app.quit(),
        onFollowPolicyChanged: () => void tickForegroundAttach(),
        onTargetProcessChanged: (processName) => {
          followState.targetProcessName = processName;
          writeAttachTarget(processName);
          void tickForegroundAttach();
        },
      },
      followState,
    );

    ipcMain.handle("kitty:getDisplayBounds", () => screen.getPrimaryDisplay().bounds);
    ipcMain.handle("kitty:loadCalibration", () => readCalibration());
    ipcMain.handle("kitty:saveCalibration", (_e, data: CalibrationFile) => {
      writeCalibration(data);
      mainWindow?.webContents.send("kitty:calibrationUpdated");
    });
    ipcMain.handle("kitty:setCalibrationOpen", (_e, open: boolean) => {
      setCalibrationVisible(open);
    });

    startIpcServer({
      port: PET_WS_PORT,
      onMessage: (msg) => {
        mainWindow?.webContents.send("kitty:remote", msg);
      },
    });

    void runForegroundAttachPollLoopIteration();

    console.log("[kitty] ready.");
  });

  app.on("second-instance", () => {
    if (!mainWindow) return;
    void tickForegroundAttach();
    try {
      mainWindow.show();
      mainWindow.focus();
    } catch {
      // ignore
    }
  });

  app.on("window-all-closed", () => app.quit());

  app.on("will-quit", () => {
    stopIpcServer();
    attachPollAbort = true;
    if (attachPollTimer) {
      clearTimeout(attachPollTimer);
      attachPollTimer = null;
    }
  });
}

bootstrapElectron(registerKittyMain);
