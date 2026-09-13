import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  isAgentsKittyRoot,
  launchEnv,
  psSingleQuote,
  resolveMonorepoRoot,
  resolvePnpm,
  windowsStartProcessCommand,
} from "../plugin/scripts/launch-pet.mjs";

function writePkg(dir, pkg) {
  fs.mkdirSync(path.join(dir, "pet"), { recursive: true });
  fs.writeFileSync(path.join(dir, "pet", "package.json"), "{}\n");
  fs.writeFileSync(path.join(dir, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
}

test("isAgentsKittyRoot requires this repo's package name, not Cursor Kitty", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agents-kitty-root-"));
  try {
    writePkg(dir, {
      name: "cursor-kitty-monorepo",
      scripts: { pet: "pnpm --filter cursor-kitty-pet dev" },
    });
    assert.equal(isAgentsKittyRoot(dir), false);
    writePkg(dir, {
      name: "agents-kitty-monorepo",
      scripts: { pet: "pnpm --filter agents-kitty-pet dev" },
    });
    assert.equal(isAgentsKittyRoot(dir), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("resolveMonorepoRoot prefers env, then the install stamp, then walk-up", () => {
  const envRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agents-kitty-env-"));
  const stamped = fs.mkdtempSync(path.join(os.tmpdir(), "agents-kitty-stamp-"));
  const walked = fs.mkdtempSync(path.join(os.tmpdir(), "agents-kitty-walk-"));
  const plugin = path.join(walked, "plugin");
  const kitty = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-kitty-ws-"));
  try {
    writePkg(envRoot, { name: "agents-kitty-monorepo", scripts: { pet: "x" } });
    writePkg(stamped, { name: "agents-kitty-monorepo", scripts: { pet: "x" } });
    writePkg(walked, { name: "agents-kitty-monorepo", scripts: { pet: "x" } });
    writePkg(kitty, { name: "cursor-kitty-monorepo", scripts: { pet: "x" } });
    fs.mkdirSync(plugin, { recursive: true });
    fs.writeFileSync(path.join(plugin, "monorepo-root.txt"), `${stamped}\n`);

    assert.equal(
      resolveMonorepoRoot({ env: { AGENTS_KITTY_ROOT: envRoot }, pluginRoot: plugin }),
      path.resolve(envRoot),
    );
    assert.equal(resolveMonorepoRoot({ env: {}, pluginRoot: plugin }), path.resolve(stamped));
    fs.rmSync(path.join(plugin, "monorepo-root.txt"));
    assert.equal(resolveMonorepoRoot({ env: {}, pluginRoot: plugin }), path.resolve(walked));
    assert.equal(
      resolveMonorepoRoot({ env: {}, pluginRoot: plugin, workspaceRoots: [kitty] }),
      path.resolve(walked),
    );
    assert.equal(resolveMonorepoRoot({ env: {}, workspaceRoots: [kitty] }), null);
  } finally {
    fs.rmSync(envRoot, { recursive: true, force: true });
    fs.rmSync(stamped, { recursive: true, force: true });
    fs.rmSync(walked, { recursive: true, force: true });
    fs.rmSync(kitty, { recursive: true, force: true });
  }
});

test("launchEnv drops ELECTRON_RUN_AS_NODE so Electron can boot", () => {
  const env = launchEnv({ ELECTRON_RUN_AS_NODE: "1", PATH: "/bin" });
  assert.equal(env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(env.NO_COLOR, "1");
});

test("Windows launch hides the console and quotes paths for PowerShell", () => {
  assert.equal(psSingleQuote("D:\\O'Brien\\Agents Kitty"), "'D:\\O''Brien\\Agents Kitty'");
  const command = windowsStartProcessCommand(
    "D:\\Development\\Cursor Agents Kitty",
    "C:\\pnpm\\pnpm.exe",
  );
  assert.match(command, /Start-Process /);
  assert.match(command, /-WindowStyle Hidden/);
  assert.match(command, /WorkingDirectory 'D:\\Development\\Cursor Agents Kitty'/);
  assert.match(command, /Remove-Item Env:ELECTRON_RUN_AS_NODE/);
});

test("resolvePnpm prefers PNPM_HOME when the exe exists", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agents-kitty-pnpm-"));
  try {
    const exe = path.join(dir, "pnpm.exe");
    fs.writeFileSync(exe, "");
    assert.equal(resolvePnpm({ PNPM_HOME: dir }, dir), exe);
    assert.equal(resolvePnpm({}, path.join(dir, "nope")), "pnpm");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
