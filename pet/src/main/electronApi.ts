import { installConsoleBrokenPipeGuard, suppressBrokenPipeErrorBox } from "./stdioConsoleGuard";

let cached: typeof import("electron") | undefined;

export function setCachedElectronApi(api: typeof import("electron")): void {
  cached = api;
}

export function getElectron(): typeof import("electron") {
  if (cached === undefined) {
    throw new Error("[kitty] Internal error: getElectron() before bootstrap.");
  }
  return cached;
}

function resolveElectronApi(): typeof import("electron") {
  // eslint-disable-next-line no-eval
  const req = eval("typeof require !== 'undefined' ? require : null") as NodeRequire | null;
  if (typeof req !== "function") {
    throw new Error("[kitty] Cannot access module require (eval not direct?).");
  }
  const api = req("electron") as typeof import("electron");
  if (!api?.app) {
    throw new Error(
      `[kitty] require('electron') missing app (got ${typeof api}). Is this process started with the Electron binary?`,
    );
  }
  return api;
}

export function bootstrapElectron(register: () => void): void {
  installConsoleBrokenPipeGuard();
  try {
    setCachedElectronApi(resolveElectronApi());
    suppressBrokenPipeErrorBox(getElectron().dialog);
    register();
  } catch (e: unknown) {
    try {
      console.error("[kitty] electron bootstrap failed:", e);
    } catch {
      // ignore
    }
    process.exit(1);
  }
}
