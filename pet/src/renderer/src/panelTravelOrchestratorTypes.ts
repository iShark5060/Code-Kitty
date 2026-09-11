import type { Animator } from "./animator";
import type { KittyState } from "./kitty";
import type { PanelLayout } from "./panelLayout";

export type TripLocomotion = "walk" | "run";

export type Phase =
  | "idle"
  | "stagingOuterWalk"
  | "approachWalk"
  | "wallAscend"
  | "cornerClimb"
  | "directClimb"
  | "visitForcedWalk"
  | "visit"
  | "returnWalk"
  | "descendJump"
  | "descendGlide"
  | "outboundArrivalKick"
  | "outboundArrivalGlide"
  | "hurtAfterOutboundArrival"
  | "hurtAfterLand";

export interface PanelTravelDeps {
  kitty: KittyState;
  animator: Animator;
  getLayout: () => PanelLayout | null;
  getStrip: () => { minX: number; maxX: number; floorY: number } | null;
  getViewportWidth: () => number;
  random?: () => number;
  onTripStarted?: () => void;
  onTripEnded?: () => void;
  deferRandomTrip?: () => boolean;
}
