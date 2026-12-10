export const AGENTS_KITTY_WINDOW_TITLE = "Agents Kitty";

export interface AttachChoice {
  processName: string;
  title: string;
}

export function normalizeProcessName(name: string): string {
  return name
    .trim()
    .replace(/\.exe$/i, "")
    .toLowerCase();
}

export function processNamesMatch(actual: string, target: string): boolean {
  const want = normalizeProcessName(target);
  if (!want) return false;
  return normalizeProcessName(actual) === want;
}

export function isAgentsKittyOverlay(processName: string, title: string): boolean {
  const n = processName.trim().toLowerCase();
  const tl = title.trim().toLowerCase();
  if (tl === "agents kitty") return true;
  if (n.includes("electron") && tl.includes("agents kitty")) return true;
  return false;
}

export function uniqueAttachChoices(
  windows: readonly { processName: string; title: string; foreground?: boolean }[],
): AttachChoice[] {
  const byKey = new Map<string, AttachChoice & { foreground: boolean }>();
  for (const w of windows) {
    if (isAgentsKittyOverlay(w.processName, w.title)) continue;
    const key = normalizeProcessName(w.processName);
    if (!key) continue;
    const displayName = w.processName.trim().replace(/\.exe$/i, "");
    const prev = byKey.get(key);
    if (!prev || (w.foreground && !prev.foreground)) {
      byKey.set(key, {
        processName: displayName,
        title: w.title.trim(),
        foreground: Boolean(w.foreground),
      });
    }
  }
  return [...byKey.values()]
    .map(({ processName, title }) => ({ processName, title }))
    .sort((a, b) => a.processName.localeCompare(b.processName));
}
