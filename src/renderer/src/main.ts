import "../../shared/ipc";
import type { CalibrationZone, RemoteMessage, ScreenRect } from "../../shared/ipc";
import { ANIMATION_NAMES, isAnimationName } from "./animations";
import {
  CURSOR_ATTACH_FLOOR_FINE_SHIFT_PX,
  CURSOR_ATTACH_FLOOR_OFFSET_DOWN_PX,
  CURSOR_WINDOW_WALK_MARGIN_PX,
  DETACHED_FLOOR_MARGIN_PX,
  MIN_ATTACHED_WALK_SPAN_PX,
  WANDER_HORIZONTAL_MARGIN_PX,
  BOWL_SPRITE_FILE,
  EAT_BOWL_OFFSET_PX,
  EAT_BOWL_SPRITE_SCALE,
  WALL_ASCENT_JUMP_ROTATION_RAD,
} from "./config";
import { Animator, SpriteSheets } from "./animator";
import { createCalibrationPanel } from "./calibration";
import { createKitty } from "./kitty";
import {
  buildPanelLayout,
  notificationStripWander,
  locomotionBoundsForSurface,
  preferredHomeBounds,
  resolveSurfaceAtFeet,
  walkBoundsForSurface,
  type PanelId,
  type PanelLayout,
} from "./panelLayout";
import { PanelTravelOrchestrator } from "./panelTravelOrchestrator";
import { StateMachine } from "./stateMachine";
import {
  DEFAULT_SPEECH_STYLE,
  drawSpeechBubble,
  ensureBubbleAssetsLoaded,
  ensureSpeechFontLoaded,
  measureSpeechBubble,
  positionSpeechBubble,
  type ActiveSpeech,
  type BubbleAssets,
  type SpeechBubbleMeasured,
} from "./speechBubble";
import { screenRectOverlapsViewport } from "./viewportGeometry";

async function main(): Promise<void> {
  const canvas = document.getElementById("stage") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");

  let dpr = window.devicePixelRatio || 1;
  function resize(): void {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.imageSmoothingEnabled = false;
  }
  resize();

  async function loadEatBowlSprite(): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        console.warn(`[kitty] missing /sprites/${BOWL_SPRITE_FILE}`);
        resolve(null);
      };
      img.src = `/sprites/${encodeURIComponent(BOWL_SPRITE_FILE)}`;
    });
  }

  const sheets = new SpriteSheets();
  await sheets.load();
  const eatBowlImg = await loadEatBowlSprite();
  const animator = new Animator(sheets);

  let bubbleAssets: BubbleAssets | null = null;
  try {
    await ensureSpeechFontLoaded();
    bubbleAssets = await ensureBubbleAssetsLoaded();
  } catch (err) {
    console.warn("[kitty] speech assets unavailable", err);
  }

  let activeSpeech: ActiveSpeech | null = null;

  const initialCal = await window.kitty.loadCalibration();
  let calibrationZonesCache: CalibrationZone[] = initialCal?.zones ?? [];
  let panelLayoutSnapshot: PanelLayout | null = null;
  let hadNotificationStrip = false;

  const cursorAttachFloorExtraDownPx =
    CURSOR_ATTACH_FLOOR_OFFSET_DOWN_PX + CURSOR_ATTACH_FLOOR_FINE_SHIFT_PX;

  function placeholderDetachedFloorY(): number {
    return window.innerHeight - DETACHED_FLOOR_MARGIN_PX;
  }

  let floorY = placeholderDetachedFloorY();

  let cursorAttachBounds: ScreenRect | null = null;
  let lastResolvedAttachBounds: ScreenRect | null = null;

  function resolveAttachBoundsForZones(): ScreenRect | null {
    return cursorAttachBounds ?? lastResolvedAttachBounds;
  }

  function rebuildPanelLayout(): void {
    panelLayoutSnapshot = buildPanelLayout(
      calibrationZonesCache,
      resolveAttachBoundsForZones(),
      window.screenX,
      window.screenY,
    );
  }

  async function refreshCalibrationFromDisk(): Promise<void> {
    const cal = await window.kitty.loadCalibration();
    calibrationZonesCache = cal?.zones ?? [];
    rebuildPanelLayout();
  }

  const world = {
    minX: WANDER_HORIZONTAL_MARGIN_PX,
    maxX: window.innerWidth - WANDER_HORIZONTAL_MARGIN_PX,
    get floorY() {
      return floorY;
    },
  };

  const kitty = createKitty({
    x: window.innerWidth / 2,
    y: placeholderDetachedFloorY(),
    scale: 2,
  });

  const travelLifecycle = { isTravelActive: (): boolean => false };

  function scheduleDeferredHostLayoutResync(): void {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cursorAttachBounds) applyWorldLayout();
      });
    });
  }

  function applyWorldLayout(): void {
    rebuildPanelLayout();
    const inset = CURSOR_WINDOW_WALK_MARGIN_PX;
    const b = cursorAttachBounds;
    const attached =
      b &&
      screenRectOverlapsViewport(
        b,
        window.screenX,
        window.screenY,
        window.innerWidth,
        window.innerHeight,
      );
    const strip =
      attached && panelLayoutSnapshot ? notificationStripWander(panelLayoutSnapshot, 0) : null;
    const editorFloor =
      attached && panelLayoutSnapshot
        ? walkBoundsForSurface(panelLayoutSnapshot, "editor", strip, window.innerWidth)
        : null;

    if (attached) {
      if (strip) {
        world.minX = strip.minX;
        world.maxX = strip.maxX;
        floorY = strip.floorY;
        if (!hadNotificationStrip) {
          kitty.x = (strip.minX + strip.maxX) / 2;
          kitty.y = floorY;
          hadNotificationStrip = true;
        }
      } else if (editorFloor) {
        hadNotificationStrip = false;
        world.minX = editorFloor.minX;
        world.maxX = editorFloor.maxX;
        floorY = editorFloor.floorY;
      } else {
        hadNotificationStrip = false;
        const left = b!.x - window.screenX + inset;
        const right = b!.x + b!.width - window.screenX - inset;
        world.minX = Math.max(inset, left);
        world.maxX = Math.min(window.innerWidth - inset, right);
        if (world.maxX <= world.minX + MIN_ATTACHED_WALK_SPAN_PX) {
          world.minX = WANDER_HORIZONTAL_MARGIN_PX;
          world.maxX = window.innerWidth - WANDER_HORIZONTAL_MARGIN_PX;
        }
        const bottomScreen = b!.y + b!.height;
        floorY = bottomScreen - window.screenY + cursorAttachFloorExtraDownPx;
      }
    } else {
      hadNotificationStrip = false;
      floorY = placeholderDetachedFloorY();
      world.minX = WANDER_HORIZONTAL_MARGIN_PX;
      world.maxX = window.innerWidth - WANDER_HORIZONTAL_MARGIN_PX;
    }
    if (!travelLifecycle.isTravelActive()) {
      const layout = panelLayoutSnapshot;
      const stripForFeet = attached && layout ? notificationStripWander(layout, 0) : null;

      let surf: PanelId | null = null;

      if (layout) {
        surf = resolveSurfaceAtFeet(layout, kitty.x, kitty.y, stripForFeet, window.innerWidth);
        if (surf && surf !== "notification") {
          const own = walkBoundsForSurface(layout, surf, stripForFeet, window.innerWidth);
          const span = locomotionBoundsForSurface(layout, surf, stripForFeet, window.innerWidth);
          if (own && span) {
            floorY = own.floorY;
            world.minX = span.minX;
            world.maxX = span.maxX;
            kitty.y = own.floorY;
            kitty.x = Math.max(span.minX, Math.min(span.maxX, kitty.x));
          } else {
            floorY = kitty.y;
            kitty.x = Math.max(world.minX, Math.min(world.maxX, kitty.x));
          }
        } else if (surf === "notification") {
          kitty.y = floorY;
          kitty.x = Math.max(world.minX, Math.min(world.maxX, kitty.x));
        } else {
          const home = preferredHomeBounds(layout, stripForFeet, window.innerWidth);
          if (home) {
            floorY = home.floorY;
            world.minX = home.minX;
            world.maxX = home.maxX;
            kitty.y = home.floorY;
            kitty.x = Math.max(home.minX, Math.min(home.maxX, kitty.x));
          } else {
            kitty.y = floorY;
            kitty.x = Math.max(world.minX, Math.min(world.maxX, kitty.x));
          }
        }
      } else {
        kitty.y = floorY;
        kitty.x = Math.max(world.minX, Math.min(world.maxX, kitty.x));
      }
    }
  }

  window.addEventListener("resize", () => {
    resize();
    applyWorldLayout();
  });
  requestAnimationFrame(() => {
    applyWorldLayout();
    scheduleDeferredHostLayoutResync();
  });

  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted) scheduleDeferredHostLayoutResync();
  });
  let calibrationActive = false;
  let speechMeasuredCache: { key: string; measured: SpeechBubbleMeasured } | null = null;

  function speechMeasureCacheKey(
    text: string,
    vw: number,
    scale: number,
    tailNaturalW: number,
  ): string {
    return `${text}\0${vw}\0${scale}\0${tailNaturalW}`;
  }

  const sm = new StateMachine(kitty, animator, world, {
    onIdleSpeech: (text, durationMs) => {
      speechMeasuredCache = null;
      activeSpeech = { text, untilMs: performance.now() + durationMs };
    },
  });

  const panelTravel = new PanelTravelOrchestrator({
    kitty,
    animator,
    deferRandomTrip: () => sm.isEatFlowActive(),
    getLayout: () => panelLayoutSnapshot,
    getViewportWidth: () => window.innerWidth,
    getStrip: () => {
      const b = cursorAttachBounds;
      if (
        !b ||
        !screenRectOverlapsViewport(
          b,
          window.screenX,
          window.screenY,
          window.innerWidth,
          window.innerHeight,
        ) ||
        !panelLayoutSnapshot
      ) {
        return null;
      }
      return notificationStripWander(panelLayoutSnapshot, 0);
    },
    onTripStarted: () => sm.freezeWanderForPanelTravel(),
    onTripEnded: () => {
      sm.syncAfterPanelTravel();
      applyWorldLayout();
    },
  });
  travelLifecycle.isTravelActive = () => panelTravel.isActive();

  const calibrationPanel = createCalibrationPanel(
    (active) => {
      calibrationActive = active;
    },
    () => resolveAttachBoundsForZones(),
  );

  let lastAttachBoundsSig = "";
  window.kitty.onCursorAttach((bounds) => {
    const sig =
      bounds === null ? "null" : `${bounds.x}|${bounds.y}|${bounds.width}|${bounds.height}`;
    if (sig === lastAttachBoundsSig) return;
    lastAttachBoundsSig = sig;

    cursorAttachBounds = bounds;
    if (bounds) lastResolvedAttachBounds = bounds;
    applyWorldLayout();
    calibrationPanel.onCursorAttachUpdated();
    requestAnimationFrame(() => {
      applyWorldLayout();
      scheduleDeferredHostLayoutResync();
      calibrationPanel.onCursorAttachUpdated();
    });
  });

  window.kitty.onSetCalibration((vis) => {
    void calibrationPanel.setVisible(vis);
  });

  window.kitty.onCalibrationUpdated(() => {
    void refreshCalibrationFromDisk().then(() => applyWorldLayout());
  });

  window.kitty.onRemoteMessage((msg: RemoteMessage) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "event") {
      const eventName = msg.name;
      switch (eventName) {
        case "test":
          sm.override("SCARE");
          break;
        case "userIdle":
          console.info("[kitty][ide] userIdle — trying wander sleep");
          if (calibrationActive || panelTravel.isActive() || sm.isEatFlowActive()) {
            console.info(
              `[kitty][ide] userIdle skipped (calibration=${calibrationActive}, travel=${panelTravel.isActive()}, eatFlow=${sm.isEatFlowActive()})`,
            );
          } else {
            sm.forceIdeIdleSleep();
          }
          break;
        case "userActive":
          console.info("[kitty][ide] userActive — wake from IDE idle sleep if sleeping");
          if (!calibrationActive) {
            sm.nudgeIdeActivity();
          }
          break;
        default: {
          console.log("[kitty] unknown event (schema mismatch or newer IDE?):", msg);
          const _exhaustive: never = eventName;
          void _exhaustive;
        }
      }
    } else {
      const cmdName = msg.name;
      switch (cmdName) {
        case "playAnimation": {
          const anim = msg.payload.animation;
          if (anim && isAnimationName(anim)) {
            sm.override(anim);
          } else {
            console.warn("[kitty] playAnimation: unknown animation", anim);
          }
          break;
        }
        case "say": {
          const text = typeof msg.payload.text === "string" ? msg.payload.text : "";
          if (text.trim()) {
            speechMeasuredCache = null;
            const durationMs =
              typeof msg.payload.durationMs === "number" && Number.isFinite(msg.payload.durationMs)
                ? Math.max(800, msg.payload.durationMs)
                : DEFAULT_SPEECH_STYLE.defaultDurationMs;
            activeSpeech = { text: text.trim(), untilMs: performance.now() + durationMs };
          }
          break;
        }
        default: {
          console.log("[kitty] unknown command (schema mismatch or newer IDE?):", msg);
          const _exhaustive: never = cmdName;
          void _exhaustive;
        }
      }
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      applyWorldLayout();
      scheduleDeferredHostLayoutResync();
    }
  });

  let last = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!calibrationActive) {
      panelTravel.update(dt);
      if (!panelTravel.isActive()) sm.update(dt);
      animator.tick();
    } else {
      animator.tick();
    }

    ctx!.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!calibrationActive) {
      const jumpPoseRotation =
        panelTravel.usesJumpPoseRotation() &&
        (animator.currentName === "JUMP" || animator.currentName === "RUNNING_JUMP");
      const wallJumpRotationRad = jumpPoseRotation
        ? -WALL_ASCENT_JUMP_ROTATION_RAD * kitty.facing
        : undefined;
      animator.draw(ctx!, {
        x: kitty.x,
        y: kitty.y,
        scale: kitty.scale,
        facing: kitty.facing,
        rotationRad: wallJumpRotationRad,
      });
      const bowlX = sm.eatBowlWorldX;
      if (bowlX !== null && eatBowlImg?.complete && eatBowlImg.naturalWidth > 0) {
        const ps = kitty.scale;
        const oy = EAT_BOWL_OFFSET_PX.y * ps;
        const dw = eatBowlImg.naturalWidth * ps * EAT_BOWL_SPRITE_SCALE;
        const dh = eatBowlImg.naturalHeight * ps * EAT_BOWL_SPRITE_SCALE;
        const half = dw / 2;
        let floorX = bowlX + EAT_BOWL_OFFSET_PX.x * kitty.facing * ps;
        const wLo = world.minX;
        const wHi = world.maxX;
        const wSpan = wHi - wLo;
        if (wSpan >= dw) {
          floorX = Math.max(wLo + half, Math.min(wHi - half, floorX));
        } else if (wSpan > 0) {
          floorX = (wLo + wHi) / 2;
        }
        floorX = Math.max(half, Math.min(window.innerWidth - half, floorX));
        const floorY = kitty.y + oy;
        ctx!.save();
        ctx!.imageSmoothingEnabled = false;
        ctx!.drawImage(eatBowlImg, floorX - dw / 2, floorY - dh, dw, dh);
        ctx!.restore();
      }

      if (activeSpeech && now >= activeSpeech.untilMs) {
        activeSpeech = null;
        speechMeasuredCache = null;
      }
      if (
        bubbleAssets?.bubble?.complete &&
        bubbleAssets.bubble.naturalWidth > 0 &&
        activeSpeech &&
        now < activeSpeech.untilMs
      ) {
        const anchor = { x: kitty.x, y: kitty.y, scale: kitty.scale, facing: kitty.facing };
        const tailW = bubbleAssets.tail?.naturalWidth ?? 0;
        const cacheKey = speechMeasureCacheKey(
          activeSpeech.text,
          window.innerWidth,
          kitty.scale,
          tailW,
        );
        let measured = speechMeasuredCache?.key === cacheKey ? speechMeasuredCache.measured : null;
        if (!measured) {
          measured = measureSpeechBubble(
            ctx!,
            activeSpeech.text,
            kitty.scale,
            window.innerWidth,
            DEFAULT_SPEECH_STYLE,
            bubbleAssets.tail,
          );
          speechMeasuredCache = measured ? { key: cacheKey, measured } : null;
        }
        const speechLayout = measured
          ? positionSpeechBubble(measured, anchor, window.innerWidth, DEFAULT_SPEECH_STYLE)
          : null;
        if (speechLayout) {
          const bounceY =
            Math.sin(now * 0.007) * (2 + Math.min(2.5, Math.abs(kitty.vx) * 0.035)) +
            Math.sin(now * 0.019) * (Math.abs(kitty.vx) > 8 ? 1.2 : 0.35);
          drawSpeechBubble(ctx!, bubbleAssets, speechLayout, anchor, DEFAULT_SPEECH_STYLE, bounceY);
        }
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  console.log(`[kitty] ready. ${ANIMATION_NAMES.length} animations loaded.`);
}

main().catch((err) => {
  console.error("[kitty] failed to bootstrap", err);
});
