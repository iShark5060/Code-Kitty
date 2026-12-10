import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const preload = path.join(here, "http1-fetch.cjs");
const INSTALL_ATTEMPTS = 3;

function electronPackageDir() {
  return path.dirname(require.resolve("electron/package.json"));
}

function isElectronReady() {
  try {
    const dir = electronPackageDir();
    const pathFile = path.join(dir, "path.txt");
    if (!fs.existsSync(pathFile)) return false;
    const rel = fs.readFileSync(pathFile, "utf8").trim();
    return rel.length > 0 && fs.existsSync(path.join(dir, "dist", rel));
  } catch {
    return false;
  }
}

function formatError(err) {
  const parts = [];
  let current = err;
  while (current) {
    parts.push(current instanceof Error ? `${current.name}: ${current.message}` : String(current));
    current = current instanceof Error ? current.cause : undefined;
  }
  return parts.join(" <- ");
}

function runInstaller() {
  const installJs = path.join(electronPackageDir(), "install.js");
  return spawnSync(process.execPath, ["--require", preload, installJs], {
    stdio: "inherit",
    env: process.env,
    windowsHide: true,
  });
}

async function ensureBinary() {
  if (isElectronReady()) return;

  for (let attempt = 1; attempt <= INSTALL_ATTEMPTS; attempt++) {
    console.log(
      `Downloading Electron binary (attempt ${String(attempt)}/${String(INSTALL_ATTEMPTS)}, HTTP/1.1)…`,
    );
    const result = runInstaller();
    if (result.status === 0 && isElectronReady()) return;

    const detail = result.error ? formatError(result.error) : `exit ${String(result.status ?? 1)}`;
    if (attempt === INSTALL_ATTEMPTS) {
      console.error(`[ensure-electron] failed to download Electron binary: ${detail}`);
      process.exit(result.status || 1);
    }
    await delay(1000 * 2 ** (attempt - 1));
  }
}

await ensureBinary();

try {
  require("electron");
} catch (err) {
  console.error(`[ensure-electron] failed to resolve Electron binary: ${formatError(err)}`);
  process.exit(1);
}
