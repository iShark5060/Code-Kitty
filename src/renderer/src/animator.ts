import {
  ANIMATIONS,
  type AnimationName,
  type AnimationSpec,
  CLIMB_SPRITE_PAD_BELOW_FEET_PX,
  FRAME_H,
  FRAME_W,
  SPRITE_PAD_BELOW_FEET_PX,
} from "./animations";

export interface DrawOptions {
  x: number;
  y: number;
  scale: number;
  facing: 1 | -1;
  rotationRad?: number;
}

export class SpriteSheets {
  private cache = new Map<AnimationName, HTMLImageElement>();
  private loadingPromise: Promise<void> | null = null;

  load(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = Promise.all(
      (Object.keys(ANIMATIONS) as AnimationName[]).map((name) =>
        this.loadOne(name, ANIMATIONS[name]),
      ),
    ).then(() => undefined);
    return this.loadingPromise;
  }

  private loadOne(name: AnimationName, spec: AnimationSpec): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.cache.set(name, img);
        resolve();
      };
      img.onerror = () => reject(new Error(`Failed to load sprite sheet: ${spec.file}`));
      img.src = `/sprites/${encodeURI(spec.file)}`;
    });
  }

  get(name: AnimationName): HTMLImageElement | undefined {
    return this.cache.get(name);
  }
}

interface ActiveAnimation {
  name: AnimationName;
  spec: AnimationSpec;
  startTime: number;
  onEnd?: () => void;
  endNotified: boolean;
}

export class Animator {
  private current: ActiveAnimation | null = null;
  private pinFrame: { name: AnimationName; index: number } | null = null;
  private playbackSpeed = 1;

  constructor(private readonly sheets: SpriteSheets) {}

  getPlaybackSpeed(): number {
    return this.playbackSpeed;
  }

  setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = Math.min(2, Math.max(0.1, speed));
  }

  private animElapsedSec(): number {
    if (!this.current) return 0;
    const wallSec = (performance.now() - this.current.startTime) / 1000;
    return wallSec * this.playbackSpeed;
  }

  play(name: AnimationName, opts: { onEnd?: () => void; restart?: boolean } = {}): void {
    this.pinFrame = null;
    if (!opts.restart && this.current?.name === name && this.current.spec.loop) {
      return;
    }
    this.current = {
      name,
      spec: ANIMATIONS[name],
      startTime: performance.now(),
      onEnd: opts.onEnd,
      endNotified: false,
    };
  }

  get currentName(): AnimationName | null {
    return this.current?.name ?? null;
  }

  get currentFrame(): number {
    if (this.pinFrame) return this.pinFrame.index;
    if (!this.current) return 0;
    const { spec } = this.current;
    const elapsedSec = this.animElapsedSec();
    const total = elapsedSec * spec.fps;
    if (spec.loop) return ((Math.floor(total) % spec.frames) + spec.frames) % spec.frames;
    return Math.min(Math.floor(total), spec.frames - 1);
  }

  get isFinished(): boolean {
    if (this.pinFrame) return true;
    if (!this.current) return true;
    const { spec } = this.current;
    if (spec.loop) return false;
    const elapsedSec = this.animElapsedSec();
    return elapsedSec >= spec.frames / spec.fps;
  }

  tick(): void {
    if (this.pinFrame) return;
    if (!this.current) return;
    if (this.current.spec.loop) return;
    if (this.isFinished && !this.current.endNotified) {
      this.current.endNotified = true;
      const onEnd = this.current.onEnd;
      onEnd?.();
    }
  }

  pinToFrame(name: AnimationName, index: number): void {
    const spec = ANIMATIONS[name];
    const frame = Math.max(0, Math.min(spec.frames - 1, Math.floor(index)));
    this.pinFrame = { name, index: frame };
    this.current = {
      name,
      spec,
      startTime: performance.now(),
      onEnd: undefined,
      endNotified: true,
    };
  }

  pinToLastFrame(name: AnimationName): void {
    this.pinToFrame(name, ANIMATIONS[name].frames - 1);
  }

  clearFramePin(): void {
    this.pinFrame = null;
  }

  get isFramePinned(): boolean {
    return this.pinFrame !== null;
  }

  draw(ctx: CanvasRenderingContext2D, opts: DrawOptions): void {
    if (!this.current) return;
    const sheet = this.sheets.get(this.current.name);
    if (!sheet || !sheet.complete || sheet.naturalWidth === 0) return;

    const sx = this.currentFrame * FRAME_W;
    const dw = FRAME_W * opts.scale;
    const dh = FRAME_H * opts.scale;

    const padBelowFeet =
      this.current.name === "CLIMB" ? CLIMB_SPRITE_PAD_BELOW_FEET_PX : SPRITE_PAD_BELOW_FEET_PX;
    const cellBottomY = opts.y + padBelowFeet * opts.scale;
    const dx = opts.x - dw / 2;
    const dy = cellBottomY - dh;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const rot = opts.rotationRad ?? 0;
    if (rot !== 0) {
      ctx.translate(opts.x, opts.y);
      ctx.rotate(rot);
      ctx.translate(-opts.x, -opts.y);
    }
    if (opts.facing === 1) {
      ctx.translate(opts.x, 0);
      ctx.scale(-1, 1);
      ctx.translate(-opts.x, 0);
    }
    ctx.drawImage(sheet, sx, 0, FRAME_W, FRAME_H, dx, dy, dw, dh);
    ctx.restore();
  }
}
