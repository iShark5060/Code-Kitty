import { ANIMATIONS, type AnimationName, isAnimationName } from "./animations";
import { Animator } from "./animator";
import type { KittyState } from "./kitty";
import {
  EDGE_AVOID_MARGIN_PX,
  EAT_APPROACH_ARRIVE_EPS_PX,
  EAT_APPROACH_LOCOMOTION_WEIGHTS,
  EAT_BOWL_MIN_SEP_FROM_CAT_PX,
  EAT_DURATION_SEC,
  IDLE_NEXT_WEIGHTS,
  LICK_DURATION_SEC,
  MEOW_SPEECH_DURATION_MS,
  MOVEMENT_PX_S,
  RUN_NEXT_WEIGHTS,
  STROLL_JUMP_CHANCE_PER_SEC,
  STROLL_RUNNING_JUMP_CHANCE_PER_SEC,
  WALK_NEXT_WEIGHTS,
  WANDER_DURATION_SEC,
} from "./moveset";
import type { IdlePick, StateMachineOptions, WanderState, World } from "./stateMachineTypes";
import { pickWeighted, randRange } from "./stateMachineUtils";

export type { IdlePick, StateMachineOptions, WanderState, World } from "./stateMachineTypes";

export class StateMachine {
  private state: WanderState = "IDLE";
  private endsAt = 0;
  private ideIdleSleepHold = false;
  private overridden = false;
  private overrideName: AnimationName | null = null;
  private eatEndsAt = 0;
  private eatPhase: "none" | "approach" | "eating" = "none";
  private eatBowlX: number | null = null;
  private lickEndsAt = 0;
  private strollJumpResume: "WALK" | "RUN" | null = null;

  constructor(
    private readonly kitty: KittyState,
    private readonly animator: Animator,
    public readonly world: World,
    private readonly opts: StateMachineOptions = {},
  ) {
    this.enter("IDLE");
  }

  get current(): WanderState {
    return this.state;
  }

  get isOverridden(): boolean {
    return this.overridden;
  }

  get overrideAnimation(): AnimationName | null {
    return this.overrideName;
  }

  get eatBowlWorldX(): number | null {
    return this.eatBowlX;
  }

  isEatFlowActive(): boolean {
    return this.eatPhase !== "none";
  }

  private pickIdleNext(): IdlePick {
    const w = IDLE_NEXT_WEIGHTS;
    return pickWeighted<IdlePick>([
      { value: { kind: "wander", next: "WALK" }, weight: w.walk },
      { value: { kind: "wander", next: "RUN" }, weight: w.run },
      { value: { kind: "wander", next: "SLEEP" }, weight: w.sleep },
      { value: { kind: "wander", next: "IDLE" }, weight: w.stayIdle },
      { value: { kind: "lick" }, weight: w.lick },
      { value: { kind: "eat" }, weight: w.eat },
      { value: { kind: "meow" }, weight: w.meow },
    ]);
  }

  private pickWalkNext(): WanderState {
    const w = WALK_NEXT_WEIGHTS;
    return pickWeighted([
      { value: "IDLE", weight: w.idle },
      { value: "RUN", weight: w.run },
      { value: "WALK", weight: w.keepWalking },
    ]);
  }

  private pickRunNext(): WanderState {
    const w = RUN_NEXT_WEIGHTS;
    return pickWeighted([
      { value: "IDLE", weight: w.idle },
      { value: "WALK", weight: w.walk },
    ]);
  }

  private applyIdlePick(p: IdlePick): void {
    if (p.kind === "wander") {
      this.enter(p.next);
      return;
    }
    if (p.kind === "lick") {
      this.playLickFromIdle();
      return;
    }
    if (p.kind === "meow") {
      this.playMeowFromIdle();
      return;
    }
    this.startEatFromIdle();
  }

  private playMeowFromIdle(): void {
    const [lo, hi] = MEOW_SPEECH_DURATION_MS;
    const durationMs = randRange(lo, hi);
    this.opts.onIdleSpeech?.("Meow~", durationMs);
    this.endsAt = performance.now() + randRange(0.8, 1.6) * 1000;
  }

  private playLickFromIdle(): void {
    const [lo, hi] = LICK_DURATION_SEC;
    this.lickEndsAt = performance.now() + randRange(lo, hi) * 1000;
    this.overridden = true;
    this.overrideName = "LICK";
    this.kitty.vx = 0;
    this.queueNextLickSegment();
  }

  private clampEatBowlX(raw: number): number {
    const margin = EDGE_AVOID_MARGIN_PX + 10;
    const lo = this.world.minX + margin;
    const hi = this.world.maxX - margin;
    if (hi - lo < 8) {
      return Math.max(this.world.minX, Math.min(this.world.maxX, raw));
    }
    return Math.max(lo, Math.min(hi, raw));
  }

  private queueNextLickSegment(): void {
    this.animator.play("LICK", {
      restart: true,
      onEnd: () => {
        if (performance.now() >= this.lickEndsAt) {
          this.overridden = false;
          this.overrideName = null;
          this.enter("IDLE");
        } else {
          this.queueNextLickSegment();
        }
      },
    });
  }

  private startEatFromIdle(): void {
    const margin = EDGE_AVOID_MARGIN_PX + 10;
    const lo = this.world.minX + margin;
    const hi = this.world.maxX - margin;
    const span = hi - lo;
    if (span < 8) {
      this.beginEatingAtBowl(this.kitty.x);
      return;
    }
    let bx = lo + Math.random() * span;
    const sep = EAT_BOWL_MIN_SEP_FROM_CAT_PX;
    if (span >= sep * 2) {
      let guard = 0;
      while (Math.abs(bx - this.kitty.x) < sep && guard++ < 24) {
        bx = lo + Math.random() * span;
      }
    }
    this.eatBowlX = this.clampEatBowlX(bx);
    this.eatPhase = "approach";
    const useRun = pickWeighted([
      { value: true, weight: EAT_APPROACH_LOCOMOTION_WEIGHTS.run },
      { value: false, weight: EAT_APPROACH_LOCOMOTION_WEIGHTS.walk },
    ]);
    const clip: AnimationName = useRun ? "RUN" : "WALK";
    this.kitty.facing = bx > this.kitty.x ? 1 : -1;
    this.kitty.vx = 0;
    this.animator.play(clip, { restart: true });
  }

  private updateEatApproach(dt: number): void {
    const bowlX = this.eatBowlX;
    if (bowlX === null) return;
    const targetX = this.clampEatBowlX(bowlX);
    if (targetX !== bowlX) this.eatBowlX = targetX;
    this.kitty.y = this.world.floorY;
    const dx = targetX - this.kitty.x;
    const useRun = this.animator.currentName === "RUN";
    const speed = useRun ? MOVEMENT_PX_S.run : MOVEMENT_PX_S.walk;
    if (Math.abs(dx) <= EAT_APPROACH_ARRIVE_EPS_PX) {
      this.kitty.x = targetX;
      this.beginEatingAtBowl(targetX);
      return;
    }
    this.kitty.facing = dx > 0 ? 1 : -1;
    this.kitty.x += this.kitty.facing * speed * dt;
    if (this.kitty.x < this.world.minX) this.kitty.x = this.world.minX;
    if (this.kitty.x > this.world.maxX) this.kitty.x = this.world.maxX;
    if (
      (this.kitty.facing === 1 && this.kitty.x > targetX) ||
      (this.kitty.facing === -1 && this.kitty.x < targetX)
    ) {
      this.kitty.x = targetX;
      this.beginEatingAtBowl(targetX);
    }
  }

  private beginEatingAtBowl(bowlX: number): void {
    const bx = this.clampEatBowlX(bowlX);
    this.kitty.x = bx;
    this.kitty.vx = 0;
    this.eatBowlX = bx;
    this.eatPhase = "eating";
    this.overridden = true;
    this.overrideName = "EAT";
    const [lo, hi] = EAT_DURATION_SEC;
    this.eatEndsAt = performance.now() + randRange(lo, hi) * 1000;
    this.animator.play("EAT", { restart: true });
  }

  private endEat(): void {
    this.eatBowlX = null;
    this.eatPhase = "none";
    this.overridden = false;
    this.overrideName = null;
    this.enter("IDLE");
  }

  private beginWakeFromSleep(): void {
    this.overridden = true;
    this.overrideName = "WAKING_UP";
    this.kitty.vx = 0;
    this.animator.play("WAKING_UP", {
      restart: true,
      onEnd: () => {
        this.overridden = false;
        this.overrideName = null;
        this.enter("IDLE");
      },
    });
  }

  private playStrollJump(resume: "WALK" | "RUN"): void {
    const name: AnimationName = resume === "RUN" ? "RUNNING_JUMP" : "JUMP";
    this.overridden = true;
    this.overrideName = name;
    this.strollJumpResume = resume;
    this.kitty.vx = 0;
    this.animator.play(name, {
      restart: true,
      onEnd: () => {
        this.strollJumpResume = null;
        this.overridden = false;
        this.overrideName = null;
        this.enter(resume);
      },
    });
  }

  override(animation: string): void {
    if (!isAnimationName(animation)) {
      console.warn(`[kitty] unknown animation requested: ${animation}`);
      return;
    }
    this.strollJumpResume = null;
    this.overridden = true;
    this.overrideName = animation;
    this.kitty.vx = 0;
    const spec = ANIMATIONS[animation];
    if (animation === "EAT") {
      this.eatPhase = "eating";
      const bx = this.clampEatBowlX(this.kitty.x);
      this.eatBowlX = bx;
      this.kitty.x = bx;
      const [lo, hi] = EAT_DURATION_SEC;
      this.eatEndsAt = performance.now() + randRange(lo, hi) * 1000;
    } else {
      this.eatPhase = "none";
      this.eatBowlX = null;
    }
    if (spec.loop) {
      this.animator.play(animation, { restart: true });
    } else {
      this.animator.play(animation, {
        restart: true,
        onEnd: () => {
          this.overridden = false;
          this.overrideName = null;
          this.enter("IDLE");
        },
      });
    }
  }

  interruptEatForPanelTravel(): void {
    this.eatPhase = "none";
    this.eatBowlX = null;
    if (this.overrideName === "EAT") {
      this.overridden = false;
      this.overrideName = null;
    }
  }

  freezeWanderForPanelTravel(): void {
    this.interruptEatForPanelTravel();
    this.strollJumpResume = null;
    this.kitty.vx = 0;
    this.kitty.vy = 0;
  }

  syncAfterPanelTravel(): void {
    this.strollJumpResume = null;
    this.eatPhase = "none";
    this.eatBowlX = null;
    this.ideIdleSleepHold = false;
    this.overridden = false;
    this.overrideName = null;
    this.lickEndsAt = 0;
    this.kitty.vx = 0;
    this.kitty.vy = 0;
    this.state = "IDLE";
    const [lo, hi] = WANDER_DURATION_SEC["IDLE"];
    this.endsAt = performance.now() + randRange(lo, hi) * 1000;
  }

  releaseOverride(): void {
    this.strollJumpResume = null;
    this.overridden = false;
    this.overrideName = null;
    this.eatPhase = "none";
    this.eatBowlX = null;
    this.enter("IDLE");
  }

  nudgeIdeActivity(): void {
    if (this.state !== "SLEEP") return;
    this.ideIdleSleepHold = false;
    this.beginWakeFromSleep();
  }

  forceIdeIdleSleep(): void {
    this.interruptEatForPanelTravel();
    this.strollJumpResume = null;
    this.overridden = false;
    this.overrideName = null;
    this.lickEndsAt = 0;
    this.kitty.vx = 0;
    this.kitty.vy = 0;
    this.enter("SLEEP", { ideIdleHold: true });
  }

  private enter(next: WanderState, opts?: { ideIdleHold?: boolean }): void {
    if (next === "SLEEP") {
      this.ideIdleSleepHold = opts?.ideIdleHold === true;
    } else {
      this.ideIdleSleepHold = false;
    }

    this.state = next;
    const [lo, hi] = WANDER_DURATION_SEC[next];
    this.endsAt = performance.now() + randRange(lo, hi) * 1000;

    const speed = next === "WALK" ? MOVEMENT_PX_S.walk : next === "RUN" ? MOVEMENT_PX_S.run : 0;
    if (speed === 0) {
      this.kitty.vx = 0;
    } else {
      let dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const margin = EDGE_AVOID_MARGIN_PX;
      if (this.kitty.x < this.world.minX + margin) dir = 1;
      if (this.kitty.x > this.world.maxX - margin) dir = -1;
      this.kitty.facing = dir;
      this.kitty.vx = speed * dir;
    }

    this.animator.play(next);
  }

  private applyStrollJumpMotion(dt: number): void {
    const resume = this.strollJumpResume;
    if (!resume) return;
    const spd = resume === "RUN" ? MOVEMENT_PX_S.run : MOVEMENT_PX_S.walk;
    this.kitty.x += this.kitty.facing * spd * dt;
    if (this.kitty.x <= this.world.minX) {
      this.kitty.x = this.world.minX;
    } else if (this.kitty.x >= this.world.maxX) {
      this.kitty.x = this.world.maxX;
    }
  }

  update(dt: number): void {
    if (this.eatBowlX !== null) {
      this.eatBowlX = this.clampEatBowlX(this.eatBowlX);
    }

    if (this.eatPhase === "approach") {
      this.updateEatApproach(dt);
      return;
    }

    if (this.overridden) {
      this.kitty.y = this.world.floorY;
      if (this.overrideName === "EAT" && this.eatBowlX !== null) {
        this.kitty.x = this.eatBowlX;
      }
      if (this.strollJumpResume) {
        this.applyStrollJumpMotion(dt);
        return;
      }
      if (this.overrideName === "EAT" && performance.now() >= this.eatEndsAt) {
        this.endEat();
      }
      return;
    }

    if (this.state === "WALK" && Math.random() < STROLL_JUMP_CHANCE_PER_SEC * dt) {
      this.playStrollJump("WALK");
      return;
    }
    if (this.state === "RUN" && Math.random() < STROLL_RUNNING_JUMP_CHANCE_PER_SEC * dt) {
      this.playStrollJump("RUN");
      return;
    }

    this.kitty.x += this.kitty.vx * dt;

    if (this.kitty.x <= this.world.minX) {
      this.kitty.x = this.world.minX;
      if (this.kitty.vx !== 0) {
        this.kitty.vx = Math.abs(this.kitty.vx);
        this.kitty.facing = 1;
      }
    } else if (this.kitty.x >= this.world.maxX) {
      this.kitty.x = this.world.maxX;
      if (this.kitty.vx !== 0) {
        this.kitty.vx = -Math.abs(this.kitty.vx);
        this.kitty.facing = -1;
      }
    }

    this.kitty.y = this.world.floorY;

    if (performance.now() >= this.endsAt) {
      if (this.state === "SLEEP") {
        if (this.ideIdleSleepHold) {
          const [lo, hi] = WANDER_DURATION_SEC["SLEEP"];
          this.endsAt = performance.now() + randRange(lo, hi) * 1000;
          console.info(
            `[kitty][ide] ideIdleSleepHold — extending SLEEP until userActive (next segment endsAt≈${((this.endsAt - performance.now()) / 1000).toFixed(1)}s)`,
          );
          return;
        }
        this.beginWakeFromSleep();
        return;
      }
      if (this.state === "IDLE") {
        this.applyIdlePick(this.pickIdleNext());
        return;
      }
      if (this.state === "WALK") {
        this.enter(this.pickWalkNext());
        return;
      }
      if (this.state === "RUN") {
        this.enter(this.pickRunNext());
        return;
      }
    }
  }
}
