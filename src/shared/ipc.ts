export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CalibrationZone {
  id: string;
  label: string;
  color?: string;
  windowRect?: ScreenRect;
  screenRect?: ScreenRect;
}

export interface CalibrationFile {
  version: 1 | 2;
  displayLabel?: string;
  zones: CalibrationZone[];
  updatedAt: string;
}

export type RemoteCommandName = "playAnimation" | "say";

type RemoteCommandPayloadByName = {
  playAnimation: { animation: string; queue?: boolean };
  say: { text: string; durationMs?: number };
};

export type RemoteCommandMessage = {
  [K in RemoteCommandName]: { type: "command"; name: K; payload: RemoteCommandPayloadByName[K] };
}[RemoteCommandName];

export type RemoteEventName = "test" | "userIdle" | "userActive";

export type RemoteMessage =
  | { type: "event"; name: RemoteEventName; payload?: unknown }
  | RemoteCommandMessage;

export interface KittyAPI {
  onSetInteractive: (cb: (active: boolean) => void) => () => void;
  onSetCalibration: (cb: (visible: boolean) => void) => () => void;
  onCursorAttach: (cb: (bounds: ScreenRect | null) => void) => () => void;
  onRemoteMessage: (cb: (msg: RemoteMessage) => void) => () => void;
  getDisplayBounds: () => Promise<ScreenRect>;
  loadCalibration: () => Promise<CalibrationFile | null>;
  saveCalibration: (data: CalibrationFile) => Promise<void>;
  setCalibrationOpen: (open: boolean) => Promise<void>;
  onCalibrationUpdated: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    kitty: KittyAPI;
  }
}
