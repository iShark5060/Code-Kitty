import fs from "node:fs";
import path from "node:path";
import { ATTACH_TARGET_FILE_NAME } from "../shared/petConstants";
import { getElectron } from "./electronApi";

function filePath(): string {
  return path.join(getElectron().app.getPath("userData"), ATTACH_TARGET_FILE_NAME);
}

export function readAttachTarget(): string {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath(), "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return "";
    const name = (parsed as { processName?: unknown }).processName;
    return typeof name === "string" ? name.trim() : "";
  } catch {
    return "";
  }
}

export function writeAttachTarget(processName: string): void {
  const p = filePath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify({ processName: processName.trim() }, null, 2), "utf8");
}
