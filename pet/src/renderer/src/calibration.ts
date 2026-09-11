import {
  ensureUniqueZoneColors,
  hexToRgba,
  pickUniqueZoneColor,
} from "../../shared/calibrationColors";
import { screenToWindowDip, zoneToScreenDip } from "../../shared/calibrationGeometry";
import type { CalibrationFile, CalibrationZone, ScreenRect } from "../../shared/ipc";

const MIN_DRAG_PX = 12;

function normalizeScreenRect(a: ScreenRect): ScreenRect {
  const x1 = a.x;
  const y1 = a.y;
  const x2 = a.x + a.width;
  const y2 = a.y + a.height;
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const right = Math.max(x1, x2);
  const bottom = Math.max(y1, y2);
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function screenToClient(r: ScreenRect): { x: number; y: number; w: number; h: number } {
  return {
    x: r.x - window.screenX,
    y: r.y - window.screenY,
    w: r.width,
    h: r.height,
  };
}

function clientPointsToScreenRect(x0: number, y0: number, x1: number, y1: number): ScreenRect {
  const sx0 = x0 + window.screenX;
  const sy0 = y0 + window.screenY;
  const sx1 = x1 + window.screenX;
  const sy1 = y1 + window.screenY;
  return normalizeScreenRect({
    x: sx0,
    y: sy0,
    width: sx1 - sx0,
    height: sy1 - sy0,
  });
}

function usedZoneColors(zones: CalibrationZone[]): Set<string> {
  const used = new Set<string>();
  for (const z of zones) {
    if (z.color) used.add(z.color.toLowerCase());
  }
  return used;
}

function zoneFillColor(zone: CalibrationZone, alpha: number): string {
  return hexToRgba(zone.color ?? "#64b5f6", alpha);
}

function suggestLabel(index: number): string {
  const presets = ["threads", "main"];
  return presets[index] ?? `zone-${index + 1}`;
}

export interface CalibrationPanel {
  setVisible(visible: boolean): Promise<void>;
  isVisible(): boolean;
  onCursorAttachUpdated(): void;
}

export function createCalibrationPanel(
  onActiveChange: (active: boolean) => void,
  getAttachBounds: () => ScreenRect | null,
): CalibrationPanel {
  const root = document.getElementById("calibration-root");
  if (!(root instanceof HTMLElement)) throw new Error("#calibration-root missing");

  let visible = false;
  const zones: CalibrationZone[] = [];
  let draft: { x0: number; y0: number; x1: number; y1: number } | null = null;

  root.innerHTML = `
    <div class="calibration-draw-layer">
      <canvas class="calibration-canvas" aria-hidden="true"></canvas>
    </div>
    <aside class="calibration-sidebar">
      <h2>Panel calibration</h2>
      <p class="calibration-help">
        Drag on the dimmed overlay to outline a zone. For the Agents window, name
        <strong>threads</strong> (left list, same as code) and <strong>main</strong> (chat, same as editor).
        The kitty walks the bottom of Main and climbs or jumps to the top of Threads.
        Old IDE names still work if you draw them. Skip title or menu; those walk lines sit off the useful floor.
      </p>
      <div class="calibration-actions-top">
        <button type="button" data-remove-last>Remove last</button>
        <button type="button" data-clear>Clear all</button>
      </div>
      <ul class="calibration-zone-list"></ul>
      <div class="calibration-actions-bottom">
        <button type="button" class="primary" data-save>Save &amp; exit</button>
        <button type="button" data-cancel>Cancel</button>
      </div>
    </aside>
  `;

  const canvasEl = root.querySelector<HTMLCanvasElement>(".calibration-canvas");
  const drawLayerEl = root.querySelector<HTMLDivElement>(".calibration-draw-layer");
  const zoneListEl = root.querySelector<HTMLUListElement>(".calibration-zone-list");
  if (!canvasEl || !drawLayerEl || !zoneListEl) {
    const missing: string[] = [];
    if (!canvasEl) missing.push(".calibration-canvas");
    if (!drawLayerEl) missing.push(".calibration-draw-layer");
    if (!zoneListEl) missing.push(".calibration-zone-list");
    throw new Error(
      `calibration: required element(s) not found under #calibration-root: ${missing.join(", ")}`,
    );
  }
  const canvas: HTMLCanvasElement = canvasEl;
  const drawLayer: HTMLDivElement = drawLayerEl;
  const zoneList: HTMLUListElement = zoneListEl;

  function migrateLegacyZonesIfPossible(): void {
    const b = getAttachBounds();
    if (!b) return;
    for (const z of zones) {
      if (z.screenRect && !z.windowRect) {
        z.windowRect = screenToWindowDip(z.screenRect, b);
        delete z.screenRect;
      }
    }
  }

  function resizeCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    const c = canvas.getContext("2d");
    if (c) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.imageSmoothingEnabled = false;
    }
    redraw();
  }

  function redraw(): void {
    const c = canvas.getContext("2d");
    if (!c) return;
    migrateLegacyZonesIfPossible();
    c.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const attach = getAttachBounds();

    for (const z of zones) {
      const sr = zoneToScreenDip(z, attach);
      if (!sr) continue;
      const cl = screenToClient(sr);
      c.fillStyle = zoneFillColor(z, 0.42);
      c.fillRect(cl.x, cl.y, cl.w, cl.h);
      c.fillStyle = "#f0f0f8";
      c.font = "12px system-ui, sans-serif";
      c.fillText(z.label, cl.x + 6, cl.y + 16);
    }

    if (draft) {
      const x = Math.min(draft.x0, draft.x1);
      const y = Math.min(draft.y0, draft.y1);
      const w = Math.abs(draft.x1 - draft.x0);
      const h = Math.abs(draft.y1 - draft.y0);
      c.fillStyle = "rgba(255, 220, 120, 0.28)";
      c.fillRect(x, y, w, h);
    }
  }

  function renderZoneList(): void {
    zoneList.textContent = "";
    zones.forEach((z, i) => {
      const li = document.createElement("li");
      li.className = "calibration-zone-row";

      const swatch = document.createElement("span");
      swatch.className = "calibration-zone-swatch";
      swatch.style.backgroundColor = z.color ?? "#64b5f6";
      swatch.title = z.color ?? "";

      const label = document.createElement("label");
      const idxSpan = document.createElement("span");
      idxSpan.className = "zone-idx";
      idxSpan.textContent = `#${i + 1}`;

      const input = document.createElement("input");
      input.type = "text";
      input.value = z.label;
      input.addEventListener("change", () => {
        z.label = input.value.trim() || suggestLabel(i);
        redraw();
      });

      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "×";
      del.addEventListener("click", () => {
        const idx = zones.findIndex((q) => q.id === z.id);
        if (idx >= 0) zones.splice(idx, 1);
        renderZoneList();
        redraw();
      });

      label.appendChild(idxSpan);
      label.appendChild(input);
      li.appendChild(swatch);
      li.appendChild(label);
      li.appendChild(del);
      zoneList.appendChild(li);
    });
  }

  function pushZone(screenNorm: ScreenRect): void {
    const norm = normalizeScreenRect(screenNorm);
    if (norm.width < MIN_DRAG_PX || norm.height < MIN_DRAG_PX) return;
    const b = getAttachBounds();
    if (!b) {
      window.alert(
        "Cursor window position is not known yet. Click the Cursor IDE window, wait a second, then draw the zone again.",
      );
      return;
    }
    const id =
      globalThis.crypto?.randomUUID?.() ?? `z-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    zones.push({
      id,
      label: suggestLabel(zones.length),
      color: pickUniqueZoneColor(usedZoneColors(zones)),
      windowRect: screenToWindowDip(norm, b),
    });
    renderZoneList();
    redraw();
    queueMicrotask(() => {
      const inputs = zoneList.querySelectorAll<HTMLInputElement>('input[type="text"]');
      const last = inputs.item(inputs.length - 1);
      last?.focus();
      last?.select();
    });
  }

  let unbindDraw: (() => void) | null = null;
  let keydownHandler: ((e: KeyboardEvent) => void) | null = null;

  function bindDraw(): void {
    unbindDraw?.();
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      draft = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
      redraw();
    };
    const onMove = (e: MouseEvent) => {
      if (!draft) return;
      draft.x1 = e.clientX;
      draft.y1 = e.clientY;
      redraw();
    };
    const onUp = (e: MouseEvent) => {
      if (!draft || e.button !== 0) return;
      draft.x1 = e.clientX;
      draft.y1 = e.clientY;
      const r = clientPointsToScreenRect(draft.x0, draft.y0, draft.x1, draft.y1);
      draft = null;
      redraw();
      const n = normalizeScreenRect(r);
      if (n.width >= MIN_DRAG_PX && n.height >= MIN_DRAG_PX) {
        pushZone(n);
      }
    };
    drawLayer.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    unbindDraw = () => {
      drawLayer.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }

  root.querySelector("[data-remove-last]")!.addEventListener("click", () => {
    zones.pop();
    renderZoneList();
    redraw();
  });

  root.querySelector("[data-clear]")!.addEventListener("click", () => {
    if (!zones.length) return;
    if (window.confirm("Remove all zones?")) {
      zones.length = 0;
      renderZoneList();
      redraw();
    }
  });

  root.querySelector("[data-cancel]")!.addEventListener("click", async () => {
    await window.kitty.setCalibrationOpen(false);
  });

  root.querySelector("[data-save]")!.addEventListener("click", async () => {
    migrateLegacyZonesIfPossible();
    const b = getAttachBounds();
    if (!b) {
      window.alert(
        "Cannot save: Cursor window position is unknown. Focus the Cursor IDE, wait a moment, then try Save again.",
      );
      return;
    }
    for (const z of zones) {
      if (z.screenRect && !z.windowRect) {
        z.windowRect = screenToWindowDip(z.screenRect, b);
        delete z.screenRect;
      }
    }
    const missing = zones.some((z) => !z.windowRect);
    if (missing) {
      window.alert(
        "Cannot save: some zones are still in legacy screen coordinates. Focus Cursor to resolve positions, or remove those zones.",
      );
      return;
    }
    ensureUniqueZoneColors(zones);
    const file: CalibrationFile = {
      version: 2,
      zones: zones.map((z) => ({
        id: z.id,
        label: z.label,
        color: z.color,
        windowRect: { ...z.windowRect! },
      })),
      updatedAt: new Date().toISOString(),
    };
    await window.kitty.saveCalibration(file);
    await window.kitty.setCalibrationOpen(false);
  });

  function onResize(): void {
    if (!visible) return;
    resizeCanvas();
  }

  window.addEventListener("resize", onResize);

  async function open(): Promise<void> {
    if (visible) {
      resizeCanvas();
      redraw();
      return;
    }
    visible = true;
    root!.classList.remove("hidden");
    root!.setAttribute("aria-hidden", "false");
    const saved = await window.kitty.loadCalibration();
    zones.length = 0;
    if (saved?.zones?.length) {
      const attach = getAttachBounds();
      for (const z of saved.zones) {
        if (saved.version === 2 && z.windowRect) {
          zones.push({
            id: z.id,
            label: z.label,
            color: z.color,
            windowRect: { ...z.windowRect },
          });
        } else if (z.screenRect) {
          if (attach) {
            zones.push({
              id: z.id,
              label: z.label,
              color: z.color,
              windowRect: screenToWindowDip(z.screenRect, attach),
            });
          } else {
            zones.push({
              id: z.id,
              label: z.label,
              color: z.color,
              screenRect: { ...z.screenRect },
            });
          }
        }
      }
      ensureUniqueZoneColors(zones);
    }
    resizeCanvas();
    renderZoneList();
    bindDraw();
    onActiveChange(true);

    if (keydownHandler) {
      window.removeEventListener("keydown", keydownHandler);
      keydownHandler = null;
    }
    keydownHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void window.kitty.setCalibrationOpen(false);
      }
    };
    window.addEventListener("keydown", keydownHandler);
  }

  function cleanup(): void {
    unbindDraw?.();
    unbindDraw = null;
    if (keydownHandler) {
      window.removeEventListener("keydown", keydownHandler);
      keydownHandler = null;
    }
  }

  async function close(): Promise<void> {
    if (!visible) return;
    visible = false;
    root!.classList.add("hidden");
    root!.setAttribute("aria-hidden", "true");
    draft = null;
    cleanup();
    onActiveChange(false);
  }

  return {
    async setVisible(v: boolean): Promise<void> {
      if (v) await open();
      else await close();
    },
    isVisible(): boolean {
      return visible;
    },
    onCursorAttachUpdated(): void {
      if (visible) redraw();
    },
  };
}
