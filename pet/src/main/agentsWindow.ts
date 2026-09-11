export const AGENTS_KITTY_WINDOW_TITLE = "Agents Kitty";

export function isCursorAgentsWindowTitle(title: string): boolean {
  const t = title.trim();
  if (t.length === 0) return false;
  return /^cursor agents(?:\s|$)/i.test(t);
}

export function isAgentsKittyOverlay(processName: string, title: string): boolean {
  const n = processName.trim().toLowerCase();
  const tl = title.trim().toLowerCase();
  if (tl === "agents kitty") return true;
  if (n.includes("electron") && tl.includes("agents kitty")) return true;
  return false;
}
