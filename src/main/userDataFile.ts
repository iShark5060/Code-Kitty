import fs from "node:fs";
import path from "node:path";
import { getElectron } from "./electronApi";

const LEGACY_DIR_NAME = "Agents Kitty";

export function userDataFile(fileName: string): string {
  const dir = getElectron().app.getPath("userData");
  const next = path.join(dir, fileName);
  if (fs.existsSync(next)) return next;
  const legacy = path.join(path.dirname(dir), LEGACY_DIR_NAME, fileName);
  if (!fs.existsSync(legacy)) return next;
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(legacy, next);
  return next;
}
