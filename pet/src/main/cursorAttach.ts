import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  WIN32_GETWINDOWTEXT_MAX_CHARS,
  WIN32_TASKLIST_MAX_BUFFER_BYTES,
  WIN32_WINDOW_TITLE_BUFFER_BYTES,
  WIN32_Z_ORDER_SCAN_MAX_STEPS,
} from "../shared/petConstants";
import {
  isAgentsKittyOverlay,
  processNamesMatch,
  uniqueAttachChoices,
  type AttachChoice,
} from "./agentsWindow";

export { isAgentsKittyOverlay } from "./agentsWindow";
export type { AttachChoice } from "./agentsWindow";

const execFileAsync = promisify(execFile) as (
  command: string,
  args: readonly string[],
  options: { encoding: "utf8"; maxBuffer: number; windowsHide: boolean },
) => Promise<{ stdout: string; stderr: string }>;

type User32Api = {
  GetForegroundWindow: () => unknown;
  GetTopWindow: (hWnd: unknown) => unknown;
  GetWindow: (hWnd: unknown, uCmd: number) => unknown;
  GetAncestor: (hWnd: unknown, gaFlags: number) => unknown;
  IsWindow: (hWnd: unknown) => boolean;
  IsWindowVisible: (hWnd: unknown) => boolean;
  IsIconic: (hWnd: unknown) => boolean;
  GetWindowRect: (hWnd: unknown, rect: Record<string, number>) => boolean;
  GetWindowThreadProcessId: (hWnd: unknown, pidOut: Array<number | null>) => number;
  GetWindowTextW: (hWnd: unknown, buf: Buffer, maxCount: number) => number;
};

let user32Api: User32Api | null = null;
let user32LoadError: string | null = null;

function loadUser32(): User32Api {
  if (user32Api) return user32Api;
  if (user32LoadError) throw new Error(user32LoadError);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require("koffi") as typeof import("koffi");
    const user32 = koffi.load("user32.dll");
    const RECT = koffi.struct("KittyRECT", {
      left: "long",
      top: "long",
      right: "long",
      bottom: "long",
    });
    const GetForegroundWindow = user32.func("void * __stdcall GetForegroundWindow(void)");
    const GetTopWindow = user32.func("void * __stdcall GetTopWindow(void *hWnd)");
    const GetWindow = user32.func("void * __stdcall GetWindow(void *hWnd, uint32_t uCmd)");
    const GetAncestor = user32.func("void * __stdcall GetAncestor(void *hWnd, uint32_t gaFlags)");
    const IsWindow = user32.func("bool __stdcall IsWindow(void *hWnd)");
    const IsWindowVisible = user32.func("bool __stdcall IsWindowVisible(void *hWnd)");
    const IsIconic = user32.func("bool __stdcall IsIconic(void *hWnd)");
    const GetWindowRect = user32.func(
      "bool __stdcall GetWindowRect(void *hWnd, _Out_ KittyRECT *lpRect)",
    );
    const GetWindowThreadProcessId = user32.func(
      "uint32_t __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32_t *lpdwProcessId)",
    );
    const GetWindowTextW = user32.func(
      "int __stdcall GetWindowTextW(void *hWnd, _Out_ uint16_t *lpString, int nMaxCount)",
    );
    void RECT;
    user32Api = {
      GetForegroundWindow,
      GetTopWindow,
      GetWindow,
      GetAncestor,
      IsWindow,
      IsWindowVisible,
      IsIconic,
      GetWindowRect,
      GetWindowThreadProcessId,
      GetWindowTextW,
    };
    return user32Api;
  } catch (e) {
    user32LoadError = e instanceof Error ? e.message : String(e);
    throw new Error(user32LoadError);
  }
}

const GW_HWNDNEXT = 2;
const GA_ROOT = 2;

// ponytail: one tasklist for every visible window, reused for 1.5s. A just-launched app shows up on the next refresh. A process-change hook would replace this if the menu feels late.
const PROCESS_LIST_TTL_MS = 1_500;

let stickyHwnd: unknown = null;
let processNames: { at: number; byPid: Map<number, string> } | null = null;

function ptrKey(h: unknown): string {
  if (h == null) return "0";
  if (typeof h === "bigint") return h.toString();
  if (typeof h === "number") return String(h);
  if (typeof h === "string") return h;
  if (typeof h === "object") {
    const o = h as { address?: bigint | number };
    if (typeof o.address === "bigint") return o.address.toString();
    if (typeof o.address === "number") return String(o.address);
    return Object.prototype.toString.call(h);
  }
  try {
    return String(h);
  } catch {
    return "[hwnd]";
  }
}

function hwndTruthy(h: unknown): boolean {
  if (h == null) return false;
  if (typeof h === "bigint") return h !== 0n;
  if (typeof h === "number") return h !== 0;
  return true;
}

function getWindowTitle(api: User32Api, hwnd: unknown): string {
  const buf = Buffer.alloc(WIN32_WINDOW_TITLE_BUFFER_BYTES);
  const n = api.GetWindowTextW(hwnd, buf, WIN32_GETWINDOWTEXT_MAX_CHARS);
  if (n <= 0) return "";
  return buf.toString("utf16le", 0, n * 2);
}

function rootHwnd(api: User32Api, hwnd: unknown): unknown {
  const root = api.GetAncestor(hwnd, GA_ROOT);
  return hwndTruthy(root) ? root : hwnd;
}

async function loadProcessNames(): Promise<Map<number, string>> {
  const now = Date.now();
  if (processNames && processNames.at + PROCESS_LIST_TTL_MS > now) return processNames.byPid;
  const byPid = new Map<number, string>();
  try {
    const { stdout } = await execFileAsync("tasklist", ["/FO", "CSV", "/NH"], {
      encoding: "utf8",
      maxBuffer: WIN32_TASKLIST_MAX_BUFFER_BYTES,
      windowsHide: true,
    });
    for (const line of String(stdout).split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      if (!m) continue;
      byPid.set(Number(m[2]), m[1].replace(/\.exe$/i, ""));
    }
  } catch (err) {
    console.warn("[kitty] tasklist:", err);
  }
  processNames = { at: now, byPid };
  return byPid;
}

function pidOf(api: User32Api, hwnd: unknown): number {
  const pidOut: Array<number | null> = [null];
  api.GetWindowThreadProcessId(hwnd, pidOut);
  const pid = pidOut[0];
  return typeof pid === "number" ? pid : 0;
}

export interface ForegroundWindowInfo {
  processName: string;
  title: string;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface CursorAttachState {
  attachWindow: ForegroundWindowInfo | null;
  cursorIsForeground: boolean;
  choices: AttachChoice[];
}

interface ListedWindow {
  hwnd: unknown;
  processName: string;
  title: string;
  foreground: boolean;
  bounds: ForegroundWindowInfo["bounds"] | null;
}

function isWindowListed(api: User32Api, hwnd: unknown): boolean {
  if (!hwndTruthy(hwnd)) return false;
  if (!api.IsWindow(hwnd)) return false;
  if (!api.IsWindowVisible(hwnd)) return false;
  return true;
}

function readListedWindow(
  api: User32Api,
  hwnd: unknown,
  names: Map<number, string>,
  foreground: boolean,
): ListedWindow | null {
  if (!isWindowListed(api, hwnd)) return null;
  const title = getWindowTitle(api, hwnd);
  const processName = names.get(pidOf(api, hwnd)) ?? "";
  if (isAgentsKittyOverlay(processName, title)) return null;

  let bounds: ListedWindow["bounds"] = null;
  if (!api.IsIconic(hwnd)) {
    const rect: Record<string, number> = {};
    if (api.GetWindowRect(hwnd, rect)) {
      const left = rect.left ?? 0;
      const top = rect.top ?? 0;
      const right = rect.right ?? 0;
      const bottom = rect.bottom ?? 0;
      const width = Math.max(0, right - left);
      const height = Math.max(0, bottom - top);
      if (width >= 2 && height >= 2) bounds = { x: left, y: top, width, height };
    }
  }

  return { hwnd, processName, title, bounds, foreground };
}

function matchesTarget(info: { processName: string; title: string }, target: string): boolean {
  if (isAgentsKittyOverlay(info.processName, info.title)) return false;
  return processNamesMatch(info.processName, target);
}

async function scanWindows(target: string): Promise<CursorAttachState> {
  const api = loadUser32();
  const names = await loadProcessNames();
  const fg = api.GetForegroundWindow();
  const fgRoot = hwndTruthy(fg) ? rootHwnd(api, fg) : null;
  const fgKey = ptrKey(fgRoot);

  const seen = new Set<string>();
  const listed: ListedWindow[] = [];
  let h: unknown = null;
  try {
    h = api.GetTopWindow(null);
  } catch {
    h = null;
  }
  if (!hwndTruthy(h)) h = fg;
  let guard = 0;
  while (guard < WIN32_Z_ORDER_SCAN_MAX_STEPS && hwndTruthy(h)) {
    guard++;
    const root = rootHwnd(api, h);
    const key = ptrKey(root);
    if (!seen.has(key)) {
      seen.add(key);
      const info = readListedWindow(api, root, names, key === fgKey);
      if (info) listed.push(info);
    }
    const next = api.GetWindow(h, GW_HWNDNEXT);
    if (!hwndTruthy(next) || ptrKey(next) === ptrKey(h)) break;
    h = next;
  }

  const choices = uniqueAttachChoices(listed);

  const empty = (cursorIsForeground: boolean, attachWindow: ForegroundWindowInfo | null) => ({
    attachWindow,
    cursorIsForeground,
    choices,
  });

  if (!target.trim()) {
    stickyHwnd = null;
    return empty(false, null);
  }

  const withBounds = (w: ListedWindow): ForegroundWindowInfo | null =>
    w.bounds ? { processName: w.processName, title: w.title, bounds: w.bounds } : null;

  const foregroundHit = listed.find((w) => w.foreground && matchesTarget(w, target));
  if (foregroundHit?.bounds) {
    stickyHwnd = foregroundHit.hwnd;
    return empty(true, withBounds(foregroundHit));
  }

  if (stickyHwnd && isWindowListed(api, stickyHwnd) && !api.IsIconic(stickyHwnd)) {
    const key = ptrKey(stickyHwnd);
    const sticky =
      listed.find((w) => ptrKey(w.hwnd) === key) ?? readListedWindow(api, stickyHwnd, names, false);
    if (sticky?.bounds && matchesTarget(sticky, target)) {
      return empty(false, withBounds(sticky));
    }
  }
  stickyHwnd = null;

  const any = listed.find((w) => w.bounds && matchesTarget(w, target));
  if (any?.bounds) {
    stickyHwnd = any.hwnd;
    return empty(false, withBounds(any));
  }

  return empty(false, null);
}

export async function pollCursorAttachState(targetProcessName: string): Promise<CursorAttachState> {
  if (process.platform !== "win32") {
    return { attachWindow: null, cursorIsForeground: false, choices: [] };
  }
  try {
    return await scanWindows(targetProcessName);
  } catch (err) {
    console.warn("[kitty] pollCursorAttachState:", err);
    return { attachWindow: null, cursorIsForeground: false, choices: [] };
  }
}
