import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  WIN32_GETWINDOWTEXT_MAX_CHARS,
  WIN32_PID_NAME_CACHE_TTL_MS,
  WIN32_TASKLIST_MAX_BUFFER_BYTES,
  WIN32_WINDOW_TITLE_BUFFER_BYTES,
  WIN32_Z_ORDER_SCAN_MAX_STEPS,
} from "../shared/petConstants";
import { isCursorAgentsWindowTitle } from "./agentsWindow";

export { isAgentsKittyOverlay, isCursorAgentsWindowTitle } from "./agentsWindow";

const execFileAsync = promisify(execFile) as (
  command: string,
  args: readonly string[],
  options: { encoding: "utf8"; maxBuffer: number; windowsHide: boolean },
) => Promise<{ stdout: string; stderr: string }>;

type User32Api = {
  GetForegroundWindow: () => unknown;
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

let stickyCursorHwnd: unknown = null;
const pidNameCache = new Map<number, { name: string; expiresAt: number }>();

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

async function processNameFromPid(pid: number, cache: Map<number, string>): Promise<string> {
  if (cache.has(pid)) return cache.get(pid)!;
  const now = Date.now();
  const globalCached = pidNameCache.get(pid);
  if (globalCached && globalCached.expiresAt > now) {
    cache.set(pid, globalCached.name);
    return globalCached.name;
  }
  if (pid === 0) {
    cache.set(pid, "");
    return "";
  }
  try {
    const { stdout } = await execFileAsync(
      "tasklist",
      ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"],
      {
        encoding: "utf8",
        maxBuffer: WIN32_TASKLIST_MAX_BUFFER_BYTES,
        windowsHide: true,
      },
    );
    const out = String(stdout).trim();
    if (!out || out.startsWith("INFO:")) {
      cache.set(pid, "");
      return "";
    }
    const m = out.match(/^"([^"]+)"/);
    const image = m ? m[1] : "";
    const name = image.replace(/\.exe$/i, "");
    cache.set(pid, name);
    pidNameCache.set(pid, { name, expiresAt: now + WIN32_PID_NAME_CACHE_TTL_MS });
    return name;
  } catch {
    cache.set(pid, "");
    pidNameCache.set(pid, { name: "", expiresAt: now + WIN32_PID_NAME_CACHE_TTL_MS });
    return "";
  }
}

async function getProcessNameForHwnd(
  api: User32Api,
  hwnd: unknown,
  cache: Map<number, string>,
): Promise<string> {
  const pidOut: Array<number | null> = [null];
  api.GetWindowThreadProcessId(hwnd, pidOut);
  const pid = pidOut[0];
  if (pid == null || typeof pid !== "number") return "";
  return processNameFromPid(pid, cache);
}

export interface ForegroundWindowInfo {
  processName: string;
  title: string;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface CursorAttachState {
  attachWindow: ForegroundWindowInfo | null;
  cursorIsForeground: boolean;
}

interface WindowProbeInfo extends ForegroundWindowInfo {
  hwnd: unknown;
}

function isWindowUsable(api: User32Api, hwnd: unknown): boolean {
  if (!hwndTruthy(hwnd)) return false;
  if (!api.IsWindow(hwnd)) return false;
  if (!api.IsWindowVisible(hwnd)) return false;
  if (api.IsIconic(hwnd)) return false;
  return true;
}

async function readWindowInfo(
  api: User32Api,
  hwnd: unknown,
  pidCache: Map<number, string>,
): Promise<WindowProbeInfo | null> {
  if (!isWindowUsable(api, hwnd)) return null;
  const rect: Record<string, number> = {};
  if (!api.GetWindowRect(hwnd, rect)) return null;

  const left = rect.left ?? 0;
  const top = rect.top ?? 0;
  const right = rect.right ?? 0;
  const bottom = rect.bottom ?? 0;
  const ww = Math.max(0, right - left);
  const hh = Math.max(0, bottom - top);
  if (ww < 2 || hh < 2) return null;

  const title = getWindowTitle(api, hwnd);
  const processName = isCursorAgentsWindowTitle(title)
    ? "cursor"
    : await getProcessNameForHwnd(api, hwnd, pidCache);
  return { hwnd, processName, title, bounds: { x: left, y: top, width: ww, height: hh } };
}

function isAgentsWindow(info: WindowProbeInfo): boolean {
  return isCursorAgentsWindowTitle(info.title);
}

async function scanForegroundNative(): Promise<CursorAttachState> {
  const api = loadUser32();
  const pidCache = new Map<number, string>();

  const start = api.GetForegroundWindow();
  const seen = new Set<string>();

  const tryUse = async (h: unknown): Promise<ForegroundWindowInfo | null> => {
    const k = ptrKey(h);
    if (seen.has(k)) return null;
    seen.add(k);
    const info = await readWindowInfo(api, h, pidCache);
    if (!info) return null;
    if (!isAgentsWindow(info)) return null;
    stickyCursorHwnd = info.hwnd;
    return info;
  };

  let foregroundCursor: ForegroundWindowInfo | null = null;
  if (hwndTruthy(start)) {
    const direct = await tryUse(start);
    if (direct) foregroundCursor = direct;

    if (!foregroundCursor) {
      const root = api.GetAncestor(start, GA_ROOT);
      const rooted = await tryUse(root);
      if (rooted) foregroundCursor = rooted;
    }
  }

  if (foregroundCursor) {
    return { attachWindow: foregroundCursor, cursorIsForeground: true };
  }

  if (stickyCursorHwnd && isWindowUsable(api, stickyCursorHwnd)) {
    const sticky = await readWindowInfo(api, stickyCursorHwnd, pidCache);
    if (sticky && isAgentsWindow(sticky)) {
      return { attachWindow: sticky, cursorIsForeground: false };
    }
  } else {
    stickyCursorHwnd = null;
  }

  let h: unknown = start;
  let guard = 0;
  while (guard < WIN32_Z_ORDER_SCAN_MAX_STEPS && hwndTruthy(h)) {
    guard++;
    const discovered = await tryUse(h);
    if (discovered) return { attachWindow: discovered, cursorIsForeground: false };
    const next = api.GetWindow(h, GW_HWNDNEXT);
    if (!hwndTruthy(next) || ptrKey(next) === ptrKey(h)) break;
    h = next;
  }

  return { attachWindow: null, cursorIsForeground: false };
}

export async function pollForegroundWindow(): Promise<ForegroundWindowInfo | null> {
  if (process.platform !== "win32") return null;
  try {
    const state = await scanForegroundNative();
    return state.attachWindow;
  } catch (err) {
    console.warn("[kitty] pollForegroundWindow:", err);
    return null;
  }
}

export async function pollCursorAttachState(): Promise<CursorAttachState> {
  if (process.platform !== "win32") {
    return { attachWindow: null, cursorIsForeground: false };
  }
  try {
    return await scanForegroundNative();
  } catch (err) {
    console.warn("[kitty] pollCursorAttachState:", err);
    return { attachWindow: null, cursorIsForeground: false };
  }
}
