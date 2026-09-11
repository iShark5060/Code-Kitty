export type WanderState = "IDLE" | "WALK" | "RUN" | "SLEEP";

export interface World {
  minX: number;
  maxX: number;
  floorY: number;
}

export type IdlePick =
  | { kind: "wander"; next: WanderState }
  | { kind: "lick" }
  | { kind: "eat" }
  | { kind: "meow" };

export interface StateMachineOptions {
  onIdleSpeech?: (text: string, durationMs: number) => void;
}
