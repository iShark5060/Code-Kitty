import { WebSocketServer, WebSocket } from "ws";
import { parseRemoteMessage } from "./remoteMessageSchema";
import { PET_WS_BIND_HOST, PET_WS_HELLO_VERSION } from "../shared/petConstants";

export interface IpcServerOptions {
  port: number;
  onMessage: (msg: unknown) => void;
}

let wss: WebSocketServer | null = null;
const clients = new Set<WebSocket>();

export function startIpcServer({ port, onMessage }: IpcServerOptions): void {
  wss = new WebSocketServer({ host: PET_WS_BIND_HOST, port });

  wss.on("connection", (ws) => {
    clients.add(ws);

    ws.on("close", () => {
      clients.delete(ws);
    });

    ws.on("message", (data) => {
      try {
        const text = data.toString("utf8");
        const parsed: unknown = JSON.parse(text);
        const msg = parseRemoteMessage(parsed);
        if (msg === null) {
          console.warn("[kitty] rejected extension message (invalid shape)", parsed);
          return;
        }
        onMessage(msg);
      } catch (err) {
        console.error("[kitty] failed to parse incoming message", err);
      }
    });

    ws.on("error", (err) => {
      console.error("[kitty] client error", err);
    });

    ws.send(JSON.stringify({ type: "hello", name: "agents-kitty", version: PET_WS_HELLO_VERSION }));
  });

  wss.on("error", (err: NodeJS.ErrnoException | Error) => {
    if ("code" in err && err.code === "EADDRINUSE") {
      console.error(
        `[kitty] port ${port} already in use — is the pet already running? Close the other instance or pick a different port.`,
      );
      return;
    }
    console.error("[kitty] WebSocket server error", err);
  });

  console.log(`[kitty] WebSocket server listening on ws://${PET_WS_BIND_HOST}:${port}`);
}

export function stopIpcServer(): void {
  for (const ws of clients) {
    ws.removeAllListeners();
    if (ws.readyState === WebSocket.CONNECTING) {
      ws.terminate();
    } else if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CLOSING) {
      ws.close();
    }
    clients.delete(ws);
  }

  if (wss) {
    wss.removeAllListeners();
    wss.close();
    wss = null;
  }
}

export function broadcast(msg: unknown): void {
  if (!wss) return;
  const text = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN) ws.send(text);
  }
}
