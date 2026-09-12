import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { AGENTS_KITTY_DEFAULT_PORT } from "./ping-pet.mjs";

export const MONOREPO_ROOT_FILE = "monorepo-root.txt";

export function isAgentsKittyRoot(dir) {
  if (!dir || typeof dir !== "string") return false;
  if (!fs.existsSync(path.join(dir, "pet", "package.json"))) return false;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    return pkg?.name === "agents-kitty-monorepo" && typeof pkg?.scripts?.pet === "string";
  } catch {
    return false;
  }
}

function firstExistingRoot(candidates) {
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const dir = path.resolve(raw.trim());
    if (isAgentsKittyRoot(dir)) return dir;
  }
  return null;
}

function walkToAgentsKittyRoot(start) {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i += 1) {
    if (isAgentsKittyRoot(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function readMonorepoRootFile(pluginRoot) {
  try {
    return fs.readFileSync(path.join(pluginRoot, MONOREPO_ROOT_FILE), "utf8").trim();
  } catch {
    return "";
  }
}

export function resolveMonorepoRoot({ env = process.env, pluginRoot, workspaceRoots } = {}) {
  const fromEnv = firstExistingRoot([env?.AGENTS_KITTY_ROOT]);
  if (fromEnv) return fromEnv;

  if (pluginRoot) {
    const fromFile = firstExistingRoot([readMonorepoRootFile(pluginRoot)]);
    if (fromFile) return fromFile;
    const walked = walkToAgentsKittyRoot(pluginRoot);
    if (walked) return walked;
  }

  return firstExistingRoot(Array.isArray(workspaceRoots) ? workspaceRoots : []);
}

export function launchEnv(base = process.env) {
  const env = { ...base, NO_COLOR: "1", FORCE_COLOR: "0" };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

export function spawnPet(root) {
  const opts = {
    cwd: root,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: launchEnv(),
  };
  if (process.platform === "win32") opts.shell = true;
  const child = spawn("pnpm", ["run", "pet"], opts);
  child.unref();
  return child;
}

function petIsListening(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(false);
    }, 300);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(true);
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

async function readStdinJson() {
  if (process.stdin.isTTY) return null;
  const text = await new Promise((resolve) => {
    const chunks = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    process.stdin.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    process.stdin.on("end", finish);
    process.stdin.on("error", finish);
    setTimeout(finish, 400);
  });
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

async function main() {
  const hook = await readStdinJson();
  const port = Number(process.env.AGENTS_KITTY_PORT ?? AGENTS_KITTY_DEFAULT_PORT);
  if (Number.isInteger(port) && port > 0 && (await petIsListening(port))) process.exit(0);

  const pluginRoot = process.env.CURSOR_PLUGIN_ROOT
    ? path.resolve(process.env.CURSOR_PLUGIN_ROOT)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const root = resolveMonorepoRoot({
    env: process.env,
    pluginRoot,
    workspaceRoots: hook?.workspace_roots,
  });
  if (!root) {
    console.error("[agents-kitty] workspaceOpen: no Agents Kitty repo to launch from");
    process.exit(0);
  }
  try {
    spawnPet(root);
  } catch (err) {
    console.error("[agents-kitty] workspaceOpen: spawn failed", err?.message ?? err);
  }
  process.exit(0);
}

const invokedDirectly =
  Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) void main();
