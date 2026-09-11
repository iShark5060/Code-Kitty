import fs from "node:fs";
import path from "node:path";
import { isValidZoneColor } from "../shared/calibrationColors";
import type { CalibrationFile } from "../shared/ipc";
import { CALIBRATION_FILE_NAME } from "../shared/petConstants";
import { getElectron } from "./electronApi";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isFiniteNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function isScreenRectLike(v: unknown): boolean {
  if (!isPlainObject(v)) return false;
  if (!isFiniteNumber(v["x"]) || !isFiniteNumber(v["y"])) return false;
  const width = v["width"];
  const height = v["height"];
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return false;
  return width >= 0 && height >= 0;
}

function isCalibrationZone(z: unknown): boolean {
  if (!isPlainObject(z)) return false;
  if (typeof z["id"] !== "string") return false;
  if (typeof z["label"] !== "string") return false;
  if (z["color"] !== undefined && !isValidZoneColor(z["color"])) return false;
  if (z["windowRect"] !== undefined && !isScreenRectLike(z["windowRect"])) return false;
  if (z["screenRect"] !== undefined && !isScreenRectLike(z["screenRect"])) return false;
  return true;
}

function defaultPath(): string {
  return path.join(getElectron().app.getPath("userData"), CALIBRATION_FILE_NAME);
}

function isCalibrationFile(v: unknown): v is CalibrationFile {
  if (!isPlainObject(v)) return false;
  if (v["version"] !== 1 && v["version"] !== 2) return false;
  if (typeof v["updatedAt"] !== "string") return false;
  if (v["displayLabel"] !== undefined && typeof v["displayLabel"] !== "string") return false;
  const zones = v["zones"];
  if (!Array.isArray(zones)) return false;
  for (const z of zones) {
    if (!isCalibrationZone(z)) return false;
  }
  return true;
}

export function readCalibration(): CalibrationFile | null {
  try {
    const p = defaultPath();
    if (!fs.existsSync(p)) return null;
    const raw = fs.readFileSync(p, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!isCalibrationFile(parsed)) return null;
    return parsed;
  } catch (err) {
    console.error("[kitty] readCalibration failed", err);
    return null;
  }
}

export function writeCalibration(data: CalibrationFile): void {
  const p = defaultPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
  console.log("[kitty] calibration saved to", p);
}
