import {
  DEFAULT_SPEECH_STYLE,
  FRAME_H,
  SPEECH_BUBBLE_ATLAS_PATCH_H,
  SPEECH_BUBBLE_ATLAS_PATCH_W,
  SPEECH_BUBBLE_PATCH_SLICE_PX,
  SPEECH_BUBBLE_PNG,
  SPEECH_BUBBLE_SCREEN_EDGE_PAD_PX,
  SPEECH_BUBBLE_SHIFT_FORWARD_PX,
  SPEECH_BUBBLE_TAIL_PNG,
  SPEECH_BUBBLE_MIN_OUTER_EXTRA_PX,
  SPEECH_BUBBLE_TAIL_OVERLAP_PX,
  SPEECH_FONT_CHECK_SIZE_PX,
  SPEECH_FONT_FACE_WEIGHT,
  SPEECH_FONT_FAMILY,
  SPEECH_FONT_SCALE_CAP,
  SPEECH_FONT_WOFF2_URL,
  SPEECH_LINE_ASCENT_FALLBACK_FRAC,
  SPEECH_LINE_DESCENT_FALLBACK_FRAC,
  SPEECH_LINE_HEIGHT_FACTOR,
  SPEECH_MIN_FONT_PX,
  SPEECH_MIN_TEXT_INNER_WIDTH_PX,
  SPEECH_TAIL_FALLBACK_WIDTH_PX,
  SPEECH_TAIL_IN_FROM_FRONT_FRAC,
  SPEECH_TAIL_SHIFT_TOWARD_HEAD_PX,
  SPEECH_TEXT_FILL_STYLE,
  SPEECH_VIEWPORT_SIDE_MARGIN_PX,
  SPEECH_WRAP_MAX_ITERS,
  SPRITE_PAD_BELOW_FEET_PX,
  type SpeechBubbleStyle,
} from "../../shared/petConstants";
import type { Facing } from "./kitty";

export type { SpeechBubbleStyle };
export { DEFAULT_SPEECH_STYLE };

export interface ActiveSpeech {
  text: string;
  untilMs: number;
}

export interface KittyAnchor {
  x: number;
  y: number;
  scale: number;
  facing: Facing;
}

export interface BubbleAssets {
  bubble: HTMLImageElement;
  tail: HTMLImageElement | null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`[speechBubble] failed to load ${src}`));
    img.src = src;
  });
}

let fontPromise: Promise<void> | null = null;

export function ensureSpeechFontLoaded(): Promise<void> {
  if (fontPromise) return fontPromise;
  fontPromise = (async () => {
    if (document.fonts.check(`${SPEECH_FONT_CHECK_SIZE_PX}px ${SPEECH_FONT_FAMILY}`)) return;
    try {
      const face = new FontFace("Geist Pixel", `url(${SPEECH_FONT_WOFF2_URL})`, {
        style: "normal",
        weight: SPEECH_FONT_FACE_WEIGHT,
      });
      await face.load();
      document.fonts.add(face);
    } catch {
      console.warn("[speechBubble] Geist Pixel load failed — bubbles use fallback monospace");
    }
  })();
  return fontPromise;
}

let bubbleAssetsPromise: Promise<BubbleAssets | null> | null = null;

export function ensureBubbleAssetsLoaded(): Promise<BubbleAssets | null> {
  if (bubbleAssetsPromise) return bubbleAssetsPromise;
  bubbleAssetsPromise = (async (): Promise<BubbleAssets | null> => {
    try {
      const bubble = await loadImage(SPEECH_BUBBLE_PNG);
      if (!bubble.complete || bubble.naturalWidth < 1) return null;
      let tail: HTMLImageElement | null = null;
      try {
        const t = await loadImage(SPEECH_BUBBLE_TAIL_PNG);
        if (t.complete && t.naturalWidth > 0) tail = t;
      } catch {
        console.warn("[speechBubble] tail sprite missing — bubble renders without tail");
      }
      return { bubble, tail };
    } catch (err) {
      console.warn("[speechBubble] nine-patch bubble PNG unavailable", err);
      return null;
    }
  })();
  return bubbleAssetsPromise;
}

function clampNineSlicePx(slice: number, patchW: number, patchH: number): number {
  const maxSlice = Math.min(
    Math.max(1, Math.floor(patchW / 2) - 1),
    Math.max(1, Math.floor(patchH / 2) - 1),
  );
  return Math.max(1, Math.min(slice, maxSlice));
}

function snapToDevicePx(cssPx: number, dpr: number): number {
  return Math.round(cssPx * dpr) / dpr;
}

const NINE_SLICE_TILE_OVERLAP_PX = 1;

function drawNineSlice(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  destX: number,
  destY: number,
  destW: number,
  destH: number,
  slice: number,
  srcX: number,
  srcY: number,
  srcPatchW: number,
  srcPatchH: number,
): void {
  const sw = srcPatchW;
  const sh = srcPatchH;
  if (sw <= 0 || sh <= 0 || destW < 2 || destH < 2) return;
  if (slice * 2 > sw || slice * 2 > sh) return;

  const srcSlice = slice;
  const mw = sw - 2 * srcSlice;
  const mh = sh - 2 * srcSlice;

  const x0 = Math.round(destX);
  const y0 = Math.round(destY);
  const tw = Math.max(3, Math.round(destW));
  const th = Math.max(3, Math.round(destH));

  const sDest = Math.max(1, Math.min(srcSlice, Math.floor((tw - 1) / 2), Math.floor((th - 1) / 2)));
  const wMid = tw - 2 * sDest;
  const hMid = th - 2 * sDest;
  const xRight = x0 + tw - sDest;
  const yBot = y0 + th - sDest;

  ctx.imageSmoothingEnabled = false;

  const sx = srcX;
  const sy = srcY;

  const ov = NINE_SLICE_TILE_OVERLAP_PX;

  ctx.drawImage(img, sx, sy, srcSlice, srcSlice, x0, y0, sDest, sDest);
  ctx.drawImage(img, sx + srcSlice, sy, mw, srcSlice, x0 + sDest - ov, y0, wMid + 2 * ov, sDest);
  ctx.drawImage(img, sx + sw - srcSlice, sy, srcSlice, srcSlice, xRight, y0, sDest, sDest);

  ctx.drawImage(img, sx, sy + srcSlice, srcSlice, mh, x0, y0 + sDest - ov, sDest, hMid + 2 * ov);
  ctx.drawImage(
    img,
    sx + srcSlice,
    sy + srcSlice,
    mw,
    mh,
    x0 + sDest - ov,
    y0 + sDest - ov,
    wMid + 2 * ov,
    hMid + 2 * ov,
  );
  ctx.drawImage(
    img,
    sx + sw - srcSlice,
    sy + srcSlice,
    srcSlice,
    mh,
    xRight,
    y0 + sDest - ov,
    sDest,
    hMid + 2 * ov,
  );

  ctx.drawImage(img, sx, sy + sh - srcSlice, srcSlice, srcSlice, x0, yBot, sDest, sDest);
  ctx.drawImage(
    img,
    sx + srcSlice,
    sy + sh - srcSlice,
    mw,
    srcSlice,
    x0 + sDest - ov,
    yBot,
    wMid + 2 * ov,
    sDest,
  );
  ctx.drawImage(
    img,
    sx + sw - srcSlice,
    sy + sh - srcSlice,
    srcSlice,
    srcSlice,
    xRight,
    yBot,
    sDest,
    sDest,
  );
}

const BUBBLE_BODY_CACHE_MAX = 16;
const bubbleBodyCache = new Map<string, HTMLCanvasElement>();

function bubbleBodyCacheKey(w: number, h: number, slice: number, dpr: number): string {
  return `${w}x${h}@${slice}@${dpr}`;
}

function getBakedBubbleBody(
  img: HTMLImageElement,
  w: number,
  h: number,
  slice: number,
): HTMLCanvasElement {
  const dpr = window.devicePixelRatio || 1;
  const tw = Math.max(3, Math.round(w));
  const th = Math.max(3, Math.round(h));
  const key = bubbleBodyCacheKey(tw, th, slice, dpr);
  const cached = bubbleBodyCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(tw * dpr));
  canvas.height = Math.max(1, Math.round(th * dpr));
  const bakeCtx = canvas.getContext("2d");
  if (!bakeCtx) return canvas;

  bakeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bakeCtx.imageSmoothingEnabled = false;
  drawNineSlice(
    bakeCtx,
    img,
    0,
    0,
    tw,
    th,
    slice,
    0,
    0,
    SPEECH_BUBBLE_ATLAS_PATCH_W,
    SPEECH_BUBBLE_ATLAS_PATCH_H,
  );

  bubbleBodyCache.set(key, canvas);
  if (bubbleBodyCache.size > BUBBLE_BODY_CACHE_MAX) {
    const oldest = bubbleBodyCache.keys().next().value;
    if (oldest) bubbleBodyCache.delete(oldest);
  }
  return canvas;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0]!;
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!;
    const test = `${line} ${w}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = w;
    }
  }
  lines.push(line);
  return lines;
}

function catHeadTopY(anchor: KittyAnchor): number {
  const bodyPx = (FRAME_H - SPRITE_PAD_BELOW_FEET_PX) * anchor.scale;
  return anchor.y - bodyPx;
}

function tailExtendBelowBodyPx(tail: HTMLImageElement | null): number {
  if (!tail?.naturalHeight) return 0;
  return Math.max(0, tail.naturalHeight - SPEECH_BUBBLE_TAIL_OVERLAP_PX);
}

function tailCenterXOffsetInBubble(w: number, facing: Facing): number {
  const inset = SPEECH_TAIL_IN_FROM_FRONT_FRAC * w;
  if (facing === 1) {
    return w - inset + SPEECH_TAIL_SHIFT_TOWARD_HEAD_PX;
  }
  return inset + SPEECH_TAIL_SHIFT_TOWARD_HEAD_PX * facing;
}

export interface BubbleLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  bodyH: number;
  lines: string[];
  slicePx: number;
  lineHeightPx: number;
  fontPx: number;
}

export interface SpeechBubbleMeasured {
  w: number;
  h: number;
  bodyH: number;
  lines: string[];
  slicePx: number;
  lineHeightPx: number;
  fontPx: number;
}

export function measureSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorScale: number,
  viewportWidth: number,
  style: SpeechBubbleStyle,
  tail: HTMLImageElement | null,
): SpeechBubbleMeasured | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const slicePx = clampNineSlicePx(
    SPEECH_BUBBLE_PATCH_SLICE_PX,
    SPEECH_BUBBLE_ATLAS_PATCH_W,
    SPEECH_BUBBLE_ATLAS_PATCH_H,
  );

  const fontPx = Math.max(
    SPEECH_MIN_FONT_PX,
    Math.round(style.fontSizePx * Math.min(SPEECH_FONT_SCALE_CAP, anchorScale)),
  );
  ctx.font = `${fontPx}px ${SPEECH_FONT_FAMILY}`;
  ctx.textBaseline = "top";

  const probe = ctx.measureText("Mg");
  const lineHeightPx = Math.ceil(
    Math.max(
      fontPx * SPEECH_LINE_HEIGHT_FACTOR,
      (probe.actualBoundingBoxAscent ?? fontPx * SPEECH_LINE_ASCENT_FALLBACK_FRAC) +
        (probe.actualBoundingBoxDescent ?? fontPx * SPEECH_LINE_DESCENT_FALLBACK_FRAC),
    ),
  );

  const margin = SPEECH_VIEWPORT_SIDE_MARGIN_PX;
  const outerMaxW = Math.max(1, viewportWidth - margin);

  let maxTextInner = Math.min(style.maxBubbleWidthPx, outerMaxW - 2 * slicePx - 2 * style.padX);
  maxTextInner = Math.max(SPEECH_MIN_TEXT_INNER_WIDTH_PX, maxTextInner);

  let lines = wrapText(ctx, trimmed, maxTextInner);
  if (lines.length === 0) return null;

  const tailW = tail?.naturalWidth ?? SPEECH_TAIL_FALLBACK_WIDTH_PX;
  const structuralMin = Math.min(2 * slicePx + 2 * style.padX + tailW, outerMaxW);

  for (let i = 0; i < SPEECH_WRAP_MAX_ITERS; i++) {
    let maxLineW = 0;
    for (const ln of lines) {
      maxLineW = Math.max(maxLineW, ctx.measureText(ln).width);
    }
    const neededW = Math.ceil(maxLineW + style.padX * 2 + slicePx * 2);
    if (neededW <= outerMaxW || maxTextInner <= SPEECH_MIN_TEXT_INNER_WIDTH_PX) break;
    const shrink = (outerMaxW - 2 * slicePx - 2 * style.padX) / Math.max(1, maxLineW);
    maxTextInner = Math.max(SPEECH_MIN_TEXT_INNER_WIDTH_PX, Math.floor(maxTextInner * shrink) - 1);
    lines = wrapText(ctx, trimmed, maxTextInner);
    if (lines.length === 0) return null;
  }

  let maxLineW = 0;
  for (const ln of lines) {
    maxLineW = Math.max(maxLineW, ctx.measureText(ln).width);
  }

  const innerH = lines.length * lineHeightPx;
  const neededW = Math.ceil(maxLineW + style.padX * 2 + slicePx * 2);
  const minOuterW = 2 * slicePx + 2 * style.padX + SPEECH_BUBBLE_MIN_OUTER_EXTRA_PX;
  const minBodyH = 2 * slicePx + 1 + 2 * style.padY + lineHeightPx;
  const bodyH = Math.max(
    minBodyH,
    2 * slicePx + 2 * style.padY + lineHeightPx,
    Math.ceil(innerH + style.padY * 2 + slicePx * 2),
  );
  const w = Math.min(outerMaxW, Math.max(structuralMin, neededW, minOuterW));
  const tailBelow = tailExtendBelowBodyPx(tail);
  const h = bodyH + tailBelow;

  return {
    w,
    h,
    bodyH,
    lines,
    slicePx,
    lineHeightPx,
    fontPx,
  };
}

export function positionSpeechBubble(
  measured: SpeechBubbleMeasured,
  anchor: KittyAnchor,
  viewportWidth: number,
  style: SpeechBubbleStyle,
): BubbleLayout {
  const { w, h, bodyH, lines, slicePx, lineHeightPx, fontPx } = measured;
  const headTop = catHeadTopY(anchor);
  const bubbleBottom = headTop - style.gapAboveHeadPx;
  const tailOff = tailCenterXOffsetInBubble(w, anchor.facing);
  let x = anchor.x - tailOff + SPEECH_BUBBLE_SHIFT_FORWARD_PX * anchor.facing;
  x = Math.max(
    SPEECH_BUBBLE_SCREEN_EDGE_PAD_PX,
    Math.min(viewportWidth - w - SPEECH_BUBBLE_SCREEN_EDGE_PAD_PX, x),
  );
  const y = bubbleBottom - h;

  return {
    x: Math.round(x),
    y: Math.round(y),
    w,
    h,
    bodyH,
    lines,
    slicePx,
    lineHeightPx,
    fontPx,
  };
}

export function layoutSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchor: KittyAnchor,
  viewportWidth: number,
  style: SpeechBubbleStyle,
  tail: HTMLImageElement | null,
): BubbleLayout | null {
  const measured = measureSpeechBubble(ctx, text, anchor.scale, viewportWidth, style, tail);
  if (!measured) return null;
  return positionSpeechBubble(measured, anchor, viewportWidth, style);
}

export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  assets: BubbleAssets,
  layout: BubbleLayout,
  anchor: KittyAnchor,
  style: SpeechBubbleStyle,
  floatOffsetY = 0,
): void {
  const { x, y, w, bodyH, lines, slicePx, lineHeightPx, fontPx } = layout;
  const dpr = window.devicePixelRatio || 1;
  const rw = Math.round(w);
  const rbh = Math.round(bodyH);
  const rx = snapToDevicePx(x, dpr);
  const ry = snapToDevicePx(y + floatOffsetY, dpr);

  const { bubble, tail } = assets;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const bakedBody = getBakedBubbleBody(bubble, rw, rbh, slicePx);
  ctx.drawImage(bakedBody, rx, ry, rw, rbh);

  if (tail && tail.naturalWidth > 0 && tail.naturalHeight > 0) {
    const tw = tail.naturalWidth;
    const th = tail.naturalHeight;
    const tcx = snapToDevicePx(rx + tailCenterXOffsetInBubble(rw, anchor.facing), dpr);
    const ty = snapToDevicePx(ry + rbh - SPEECH_BUBBLE_TAIL_OVERLAP_PX, dpr);
    ctx.save();
    ctx.translate(tcx, ty);
    ctx.scale(anchor.facing, 1);
    ctx.drawImage(tail, 0, 0, tw, th, Math.round(-tw / 2), 0, tw, th);
    ctx.restore();
  }

  ctx.font = `${fontPx}px ${SPEECH_FONT_FAMILY}`;
  ctx.textBaseline = "top";
  ctx.fillStyle = SPEECH_TEXT_FILL_STYLE;
  ctx.textAlign = "left";

  const innerX = rx + slicePx + style.padX;
  const innerY = ry + slicePx + style.padY;
  const innerW = Math.max(0, rw - 2 * slicePx - 2 * style.padX);
  const innerH = Math.max(0, rbh - 2 * slicePx - 2 * style.padY);

  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX, innerY, innerW, innerH);
  ctx.clip();

  let ty = innerY;
  for (const ln of lines) {
    ctx.fillText(ln, innerX, ty);
    ty += lineHeightPx;
  }
  ctx.restore();
  ctx.restore();
}
