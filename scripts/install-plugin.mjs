import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginSrc = path.resolve(here, "..", "plugin");
const pingSrc = path.join(pluginSrc, "scripts", "ping-pet.mjs");
const destDir = path.join(os.homedir(), ".cursor", "plugins", "local");
const dest = path.join(destDir, "agents-kitty");
const userHooksDir = path.join(os.homedir(), ".cursor", "hooks");
const userPing = path.join(userHooksDir, "agents-kitty-ping.mjs");
const userHooksFile = path.join(os.homedir(), ".cursor", "hooks.json");
const pingToken = "agents-kitty-ping.mjs";

if (!fs.existsSync(pluginSrc) || !fs.existsSync(pingSrc)) {
  console.error("[agents-kitty] plugin folder missing:", pluginSrc);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
try {
  fs.lstatSync(dest);
  fs.rmSync(dest, { recursive: true, force: true });
} catch (err) {
  if (err && typeof err === "object" && "code" in err && err.code !== "ENOENT") throw err;
}
fs.cpSync(pluginSrc, dest, { recursive: true });
const monorepoRoot = path.resolve(here, "..");
fs.writeFileSync(path.join(dest, "monorepo-root.txt"), `${monorepoRoot}\n`);
console.log(`[agents-kitty] copied plugin -> ${dest}`);
console.log(`[agents-kitty] launch root -> ${monorepoRoot}`);

// Plugin is loaded now. Drop the first-install user-hook copies so stop does not fire twice.
try {
  fs.rmSync(userPing, { force: true });
} catch {
  // ignore
}
if (fs.existsSync(userHooksFile)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(userHooksFile, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.hooks && typeof parsed.hooks === "object") {
      for (const event of Object.keys(parsed.hooks)) {
        const existing = parsed.hooks[event];
        if (!Array.isArray(existing)) continue;
        parsed.hooks[event] = existing.filter(
          (entry) =>
            !(entry && typeof entry.command === "string" && entry.command.includes(pingToken)),
        );
        if (parsed.hooks[event].length === 0) delete parsed.hooks[event];
      }
      if (Object.keys(parsed.hooks).length === 0) {
        fs.rmSync(userHooksFile, { force: true });
        console.log(`[agents-kitty] removed leftover user hooks file ${userHooksFile}`);
      } else {
        fs.writeFileSync(userHooksFile, `${JSON.stringify(parsed, null, 2)}\n`);
        console.log(`[agents-kitty] removed leftover user hooks from ${userHooksFile}`);
      }
    }
  } catch {
    // leave the file alone if it is not JSON
  }
}

console.log("[agents-kitty] Reload Cursor (Developer: Reload Window).");
