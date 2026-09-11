import type { RemoteMessage } from "../shared/ipc";
import { z } from "zod";

const remoteEventMessageSchema = z.object({
  type: z.literal("event"),
  name: z.enum(["test", "userIdle", "userActive"]),
  payload: z.unknown().optional(),
});

const playAnimationCommandSchema = z.object({
  type: z.literal("command"),
  name: z.literal("playAnimation"),
  payload: z.object({
    animation: z.string(),
    queue: z.boolean().optional(),
  }),
});

const sayCommandSchema = z.object({
  type: z.literal("command"),
  name: z.literal("say"),
  payload: z.object({
    text: z.string(),
    durationMs: z.number().finite().nonnegative().optional(),
  }),
});

export const remoteMessageSchema = z.union([
  remoteEventMessageSchema,
  playAnimationCommandSchema,
  sayCommandSchema,
]);

export function parseRemoteMessage(data: unknown): RemoteMessage | null {
  const r = remoteMessageSchema.safeParse(data);
  if (r.success) return r.data as RemoteMessage;
  return null;
}
