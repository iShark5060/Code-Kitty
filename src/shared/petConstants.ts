export const PET_WS_BIND_HOST = "127.0.0.1" as const;
export const PET_WS_PORT = 7879;
export const PET_WS_HELLO_VERSION = 1;
export const CURSOR_ATTACH_POLL_INTERVAL_MS = 280;
export const OVERLAY_BACKGROUND_COLOR = "#00000000";
export const CALIBRATION_FILE_NAME = "panel-calibration.json";
export const ATTACH_TARGET_FILE_NAME = "attach-target.json";
export const WIN32_TASKLIST_MAX_BUFFER_BYTES = 256 * 1024;
export const WIN32_WINDOW_TITLE_BUFFER_BYTES = 8192;
export const WIN32_GETWINDOWTEXT_MAX_CHARS = 4096;
export const WIN32_Z_ORDER_SCAN_MAX_STEPS = 300;
export const FRAME_W = 80;
export const FRAME_H = 64;
export const SPRITE_PAD_BELOW_FEET_PX = 16;
export const CLIMB_SPRITE_PAD_BELOW_FEET_PX = 30;
export const WANDER_HORIZONTAL_MARGIN_PX = 60;
export const DETACHED_FLOOR_MARGIN_PX = 24;
export const CURSOR_WINDOW_WALK_MARGIN_PX = 12;
export const CURSOR_ATTACH_FLOOR_OFFSET_DOWN_PX = 2;
export const CURSOR_ATTACH_FLOOR_FINE_SHIFT_PX = 0;
export const MIN_ATTACHED_WALK_SPAN_PX = 4;
export const PANEL_TRAVEL_ARRIVE_EPS_PX = 6;
export const PANEL_EDGE_INSET_PX = 6;
export const PANEL_OUTER_EDGE_EPS_PX = 8;
export const PANEL_BLOCK_INWARD_INSET_PX = 36;
export const PANEL_WALK_MIN_BAND_PX = 56;
export const DESCEND_TRAVERSE_ANGLE_DEG = 12;
export const ANGLED_GLIDE_MIN_LATERAL_PX = 14;
export const PANEL_TRAVEL_STAGING_FIRST_ORIGINS = ["editor", "terminal", "tabs"] as const;
export const PANEL_TRAVEL_STAGING_GOAL_INSET_PX = 10;
export const PANEL_TRAVEL_MEAN_IDLE_BEFORE_ROLL_SEC = 20;
export const PANEL_TRAVEL_VISIT_LINGER_SEC: [number, number] = [2.2, 4.2];
export const VISIT_FORCED_LOCOMOTION_SEC: [number, number] = [2.2, 5.5];
export const PANEL_TRAVEL_LOCOMOTION_WEIGHTS = { walk: 3, run: 2 } as const;
export const WALL_CLIMB_HEIGHT_PX_PER_REP = 52;
export const WALL_CLIMB_REP_MIN = 3;
export const WALL_CLIMB_REP_MAX = 12;

export function wallClimbRepsForHeight(climbPx: number): number {
  const raw = Math.round(climbPx / WALL_CLIMB_HEIGHT_PX_PER_REP);
  return Math.max(WALL_CLIMB_REP_MIN, Math.min(WALL_CLIMB_REP_MAX, raw));
}

export const WALL_CLIMB_CORNER_SEC = 0.85;
export const WALL_ASCENT_FIRST_FOOTHOLD_OFFSET_PX = 50;
export const WALL_CLIMB_MINIGAME_FINAL_JUMP_SLIDE_LAND_BELOW_TOP_PX = 32;
export const WALL_JUMP_VERTICAL_SPEED_FACTOR = 2;
export const DESCEND_GLIDE_PX_PER_SEC = 420;
export const DESCEND_GLIDE_DURATION_SEC: [number, number] = [0.22, 2.8];
export const DESCEND_FORBIDDEN_ZONE_EDGE_MARGIN_PX = 100;
export const DESCEND_JUMP_KICK_PX: [number, number] = [20, 30];
export const DESCEND_JUMP_KICK_DURATION_SEC = 0.1;

export const MOVEMENT_PX_S = {
  walk: 60,
  run: 160,
  panelTravelWalk: 60,
  wallSlideDown: 14,
} as const;

export const EDGE_AVOID_MARGIN_PX = 100;
export const LANDING_HURT_MIN_DROP_PX = 96;
export const EAT_BOWL_OFFSET_PX = { x: 20, y: 7 } as const;
export const BOWL_SPRITE_FILE = "BOWL.png";
export const EAT_BOWL_SPRITE_SCALE = 1;
export const WALL_ASCENT_JUMP_ROTATION_RAD = Math.PI / 2;

export const WANDER_DURATION_SEC: Record<"IDLE" | "WALK" | "RUN" | "SLEEP", [number, number]> = {
  IDLE: [1.5, 4],
  WALK: [2, 5],
  RUN: [1, 2.5],
  SLEEP: [6, 12],
};

export const EAT_DURATION_SEC: [number, number] = [12, 22];
export const EAT_APPROACH_ARRIVE_EPS_PX = 10;
export const EAT_BOWL_MIN_SEP_FROM_CAT_PX = 28;
export const EAT_APPROACH_LOCOMOTION_WEIGHTS = { walk: 7, run: 3 } as const;
export const LICK_DURATION_SEC: [number, number] = [8, 15];
export const STROLL_JUMP_CHANCE_PER_SEC = 0.12;
export const STROLL_RUNNING_JUMP_CHANCE_PER_SEC = 0.15;

export const IDLE_NEXT_WEIGHTS = {
  walk: 5,
  run: 2,
  sleep: 1,
  stayIdle: 1,
  lick: 2,
  eat: 1,
  meow: 1.5,
} as const;

export const MEOW_SPEECH_DURATION_MS: [number, number] = [2000, 2800];

export const WALK_NEXT_WEIGHTS = {
  idle: 2,
  run: 1,
  keepWalking: 1,
} as const;

export const RUN_NEXT_WEIGHTS = {
  idle: 2,
  walk: 2,
} as const;

export const PANEL_LAYOUT_DEFAULT_FEET_TOL_Y_PX = 14;
export const CHATBOX_CORNER_INSET_PX = 25;
/** Back of the cat in SLIDE.png, in cell pixels. The sheet faces left, cell center is 40. */
export const SLIDE_WALL_CONTACT_X = 39;

export function slideWallClearancePx(scale: number): number {
  const backFromCenter = (FRAME_W / 2 - SLIDE_WALL_CONTACT_X) * scale;
  // Screenshot gap was 8px at scale 2, which is 4 layout px. Cell math alone would close 5.
  return backFromCenter + 1;
}
export const COPLANAR_FLOOR_Y_PX = 16;
export const SPEECH_FONT_FAMILY = '"Geist Pixel", monospace';
export const SPEECH_FONT_WOFF2_URL = "/GeistPixel-Square.woff2";
export const SPEECH_FONT_FACE_WEIGHT = "400";
export const SPEECH_FONT_CHECK_SIZE_PX = 12;
export const SPEECH_BUBBLE_PATCH_SLICE_PX = 16;
export const SPEECH_BUBBLE_ATLAS_PATCH_W = 48;
export const SPEECH_BUBBLE_ATLAS_PATCH_H = 48;
export const SPEECH_BUBBLE_TAIL_OVERLAP_PX = 3;
export const SPEECH_TAIL_IN_FROM_FRONT_FRAC = 1 / 3;
export const SPEECH_TAIL_SHIFT_TOWARD_HEAD_PX = 16;
export const SPEECH_BUBBLE_SHIFT_FORWARD_PX = 16;
export const SPEECH_BUBBLE_PNG = "/bubbles/9patch-bubble.png";
export const SPEECH_BUBBLE_TAIL_PNG = "/bubbles/9patch-bubble-tail.png";
export const SPEECH_VIEWPORT_SIDE_MARGIN_PX = 16;
export const SPEECH_MIN_FONT_PX = 8;
export const SPEECH_FONT_SCALE_CAP = 2;
export const SPEECH_LINE_HEIGHT_FACTOR = 1.35;
export const SPEECH_LINE_ASCENT_FALLBACK_FRAC = 0.8;
export const SPEECH_LINE_DESCENT_FALLBACK_FRAC = 0.25;
export const SPEECH_WRAP_MAX_ITERS = 28;
export const SPEECH_MIN_TEXT_INNER_WIDTH_PX = 20;
export const SPEECH_TAIL_FALLBACK_WIDTH_PX = 16;
export const SPEECH_BUBBLE_MIN_OUTER_EXTRA_PX = 24;
export const SPEECH_BUBBLE_SCREEN_EDGE_PAD_PX = 8;
export const SPEECH_TEXT_FILL_STYLE = "rgba(24, 24, 36, 0.96)";

export interface SpeechBubbleStyle {
  fontSizePx: number;
  padX: number;
  padY: number;
  gapAboveHeadPx: number;
  maxBubbleWidthPx: number;
  defaultDurationMs: number;
}

export const DEFAULT_SPEECH_STYLE: SpeechBubbleStyle = {
  fontSizePx: 11,
  padX: 24,
  padY: 10,
  gapAboveHeadPx: -32,
  maxBubbleWidthPx: 280,
  defaultDurationMs: 5200,
};
