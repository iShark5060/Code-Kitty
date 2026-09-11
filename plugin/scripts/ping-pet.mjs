import path from "node:path";
import { pathToFileURL } from "node:url";

export const AGENTS_KITTY_DEFAULT_PORT = 7879;

export function pingPayload(action) {
  const [first] = messagesForHook(action, null);
  return first ?? { type: "event", name: "userActive" };
}

export function workspaceFolderName(hook) {
  if (!hook || typeof hook !== "object") return "";
  const roots = hook.workspace_roots;
  if (!Array.isArray(roots) || typeof roots[0] !== "string" || !roots[0]) return "";
  const base = roots[0].replace(/[\\/]+$/, "");
  const parts = base.split(/[\\/]/);
  return parts.at(-1) ?? "";
}

export function messagesForHook(action, hook) {
  const event = typeof hook?.hook_event_name === "string" ? hook.hook_event_name : "";
  const status = typeof hook?.status === "string" ? hook.status : "";
  const reason = typeof hook?.reason === "string" ? hook.reason : "";
  const folder = workspaceFolderName(hook);
  const waiting = folder ? `${folder} is waiting` : "a thread is waiting";

  const failed =
    (event === "stop" && status === "error") || (event === "sessionEnd" && reason === "error");
  if (action === "scare" || failed) {
    const msgs = [{ type: "command", name: "playAnimation", payload: { animation: "SCARE" } }];
    if (failed) msgs.push({ type: "command", name: "say", payload: { text: "thread failed" } });
    return msgs;
  }

  if (action === "idle" || event === "stop" || event === "sessionEnd") {
    const msgs = [];
    if (event === "stop" && status === "completed") {
      msgs.push({ type: "command", name: "say", payload: { text: waiting } });
    }
    msgs.push({ type: "event", name: "userIdle" });
    return msgs;
  }

  if (action === "test") return [{ type: "event", name: "test" }];
  return [{ type: "event", name: "userActive" }];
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

function pingPet(action, hook) {
  const port = Number(process.env.AGENTS_KITTY_PORT ?? AGENTS_KITTY_DEFAULT_PORT);
  if (!Number.isInteger(port) || port <= 0) process.exit(0);

  const messages = messagesForHook(action, hook);
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const timer = setTimeout(() => {
    try {
      ws.close();
    } catch {
      // ignore
    }
    process.exit(0);
  }, 400);

  const finish = () => {
    clearTimeout(timer);
    process.exit(0);
  };

  ws.addEventListener("open", () => {
    try {
      for (const msg of messages) ws.send(JSON.stringify(msg));
    } catch {
      // ignore
    }
    try {
      ws.close();
    } catch {
      finish();
    }
  });
  ws.addEventListener("close", finish);
  ws.addEventListener("error", finish);
}

const invokedDirectly =
  Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  const action = process.argv[2] ?? "active";
  void readStdinJson().then((hook) => pingPet(action, hook));
}
