import {
  CLIMB_SPRITE_PAD_BELOW_FEET_PX,
  FRAME_H,
  FRAME_W,
  SPRITE_PAD_BELOW_FEET_PX,
} from "../../shared/petConstants";

export interface AnimationSpec {
  name: string;
  file: string;
  frames: number;
  fps: number;
  loop: boolean;
}

export { CLIMB_SPRITE_PAD_BELOW_FEET_PX, FRAME_H, FRAME_W, SPRITE_PAD_BELOW_FEET_PX };

export const ANIMATIONS = {
  IDLE: { name: "IDLE", file: "IDLE.png", frames: 8, fps: 8, loop: true },
  WALK: { name: "WALK", file: "WALK.png", frames: 12, fps: 12, loop: true },
  RUN: { name: "RUN", file: "RUN.png", frames: 8, fps: 14, loop: true },
  JUMP: { name: "JUMP", file: "JUMP.png", frames: 3, fps: 8, loop: false },
  RUNNING_JUMP: { name: "RUNNING_JUMP", file: "RUNNING JUMP.png", frames: 3, fps: 10, loop: false },
  SLIDE: { name: "SLIDE", file: "SLIDE.png", frames: 3, fps: 10, loop: false },
  CLIMB: { name: "CLIMB", file: "CLIMB.png", frames: 9, fps: 10, loop: true },
  SLEEP: { name: "SLEEP", file: "SLEEP.png", frames: 8, fps: 5, loop: true },
  WAKING_UP: { name: "WAKING_UP", file: "WAKING UP.png", frames: 2, fps: 4, loop: false },
  EAT: { name: "EAT", file: "EAT.png", frames: 7, fps: 8, loop: true },
  LICK: { name: "LICK", file: "LICK.png", frames: 15, fps: 10, loop: false },
  ATTACK_1: { name: "ATTACK_1", file: "ATTACK 1.png", frames: 8, fps: 12, loop: false },
  ATTACK_2: { name: "ATTACK_2", file: "ATTACK 2.png", frames: 9, fps: 12, loop: false },
  HURT: { name: "HURT", file: "HURT.png", frames: 4, fps: 8, loop: false },
  SCARE: { name: "SCARE", file: "SCARE.png", frames: 11, fps: 12, loop: false },
  DEATH: { name: "DEATH", file: "DEATH.png", frames: 9, fps: 8, loop: false },
} as const satisfies Record<string, AnimationSpec>;

export type AnimationName = keyof typeof ANIMATIONS;

export const ANIMATION_NAMES = Object.keys(ANIMATIONS) as AnimationName[];

export function isAnimationName(value: string): value is AnimationName {
  return Object.prototype.hasOwnProperty.call(ANIMATIONS, value);
}

export function animDurationSec(name: AnimationName): number {
  const s = ANIMATIONS[name];
  const fps = s.fps;
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new Error(
      `[animations] animDurationSec("${name}"): invalid fps (${String(fps)}); set a positive number on ANIMATIONS.${name}.fps`,
    );
  }
  return s.frames / fps;
}
