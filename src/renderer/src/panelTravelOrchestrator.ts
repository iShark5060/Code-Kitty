import {
  ascentArcY,
  chatboxJumpSide,
  chatboxLandingX,
  clearancePastBorder,
  jumpLaunchOnSide,
  jumpOffEnd,
  rangeBesideBox,
} from "../../shared/panelEdges";
import { animDurationSec } from "./animations";
import type { Animator } from "./animator";
import type { KittyState } from "./kitty";
import {
  ANGLED_GLIDE_MIN_LATERAL_PX,
  DESCEND_FORBIDDEN_ZONE_EDGE_MARGIN_PX,
  DESCEND_GLIDE_DURATION_SEC,
  DESCEND_GLIDE_PX_PER_SEC,
  DESCEND_JUMP_KICK_DURATION_SEC,
  DESCEND_JUMP_KICK_PX,
  DESCEND_TRAVERSE_ANGLE_DEG,
  MOVEMENT_PX_S,
  PANEL_EDGE_INSET_PX,
  PANEL_TRAVEL_ARRIVE_EPS_PX,
  PANEL_TRAVEL_LOCOMOTION_WEIGHTS,
  PANEL_TRAVEL_MEAN_IDLE_BEFORE_ROLL_SEC,
  PANEL_TRAVEL_STAGING_FIRST_ORIGINS,
  PANEL_TRAVEL_STAGING_GOAL_INSET_PX,
  PANEL_TRAVEL_VISIT_LINGER_SEC,
  VISIT_FORCED_LOCOMOTION_SEC,
  WALL_ASCENT_FIRST_FOOTHOLD_OFFSET_PX,
  WALL_CLIMB_CORNER_SEC,
  WALL_CLIMB_MINIGAME_FINAL_JUMP_SLIDE_LAND_BELOW_TOP_PX,
  WALL_JUMP_VERTICAL_SPEED_FACTOR,
  wallClimbRepsForHeight,
} from "./moveset";
import {
  CAN_MOVE_TO,
  canDirectClimb,
  canMove,
  DIRECT_CLIMB_MAX_LEVEL_DELTA_PX,
  forcesHurtLanding,
  isTitleBandAdjacentWalk,
  landsAnywhereOnDest,
  prefersDirectApproachNoOuterStaging,
  requiresJumpMinigame,
  shouldPlayHurtLanding,
  sidebarClimbSide,
  usesAngledJumpArrival,
  type PanelId,
} from "./panelTravelSpec";
import {
  climbColumnForTravel,
  climbPanelTopAvoidStripOverlap,
  enforceHorizontalHoleLandingMargin,
  feetOnHorizontalBand,
  feetOnPanelTop,
  getPanel,
  innerEdgePanelTopTowardCenterStack,
  locomotionBoundsForSurface,
  sidebarClimbX,
  xRangesOutside,
  launchEdgeStripThirdInnerTowardCenterStack,
  notificationStripSegments,
  overlapCenterStackWalkWithNotification,
  overlapStripCenterThirdOnWalkBand,
  pushXOutsideHorizontalHole,
  resolveSurfaceAtFeet,
  titleColumnWalkBoundsForTravel,
  walkBandsOverlapHorizontally,
  walkBoundsForSurface,
  type PanelLayout,
} from "./panelLayout";
import {
  adjacentPanelSeamXs,
  distXToHorizontalSpan,
  easeOutCubic,
  editorDirectClimbSeamOnDestColumn,
  fixedEdgeXForCodeOrAgentColumn,
  lateralPxForAngleDeg,
  launchXOnTabsBandTowardStripSide,
  linspace,
  pickCloserCodeOrAgentStripSide,
} from "./panelTravelOrchestratorHelpers";
import type { PanelTravelDeps, Phase, TripLocomotion } from "./panelTravelOrchestratorTypes";

export type { PanelTravelDeps } from "./panelTravelOrchestratorTypes";

export class PanelTravelOrchestrator {
  private phase: Phase = "idle";
  private fromId: PanelId | null = null;
  private toId: PanelId | null = null;
  private climbFromSurface: PanelId | null = null;
  private homeSurface: PanelId | null = null;
  private homeWalk: { minX: number; maxX: number; floorY: number } | null = null;
  private stagingOuterId: PanelId | null = null;
  private stagingGoalX = 0;
  private stripClimbSideId: "code" | "agent" | null = null;
  private climbWallX: number | null = null;
  private chatboxJumpSide: "left" | "right" | null = null;
  private launchEdgeX = 0;
  private departEdgeX = 0;
  private visitUntil = 0;
  private tripLocomotion: TripLocomotion = "walk";

  private approachMinX = 0;
  private approachMaxX = 0;
  private approachFloorY = 0;
  private destMinX = 0;
  private destMaxX = 0;
  private visitFloorY = 0;
  private originFloorY = 0;

  private wallUseChain = false;
  private wallCycleIndex = 0;
  private wallReps = 5;
  private wallWaypoints: number[] = [];
  private wallSub: "prefatoryHop" | "jump" | "slide" = "jump";
  private wallPrefatoryElapsed = 0;
  private wallPrefatoryDurationSec = 0.18;
  private wallJumpElapsed = 0;
  private wallJumpDurationSec = 0.3;
  private wallJumpFromY = 0;
  private wallJumpToY = 0;
  private wallSlideElapsed = 0;
  private wallSlideHoldY = 0;
  private wallSlideDuration = 0.3;

  private cornerDoneAt = 0;
  private visitDestCenterX = 0;
  private forcedWalkEndsAt = 0;

  private glideElapsed = 0;
  private glideDuration = 1;
  private glideFromX = 0;
  private glideToX = 0;
  private glideFromY = 0;
  private glideToY = 0;
  private pendingHurt = false;

  private descendKickElapsed = 0;
  private descendKickPx = 0;
  private descendKickDir = 1 as 1 | -1;
  private arrivalKickBaseX = 0;

  private originWalk: { minX: number; maxX: number; floorY: number } | null = null;

  private readonly rnd: () => number;

  constructor(private readonly deps: PanelTravelDeps) {
    this.rnd = deps.random ?? Math.random;
  }

  isActive(): boolean {
    return this.phase !== "idle";
  }

  isWallAscentJumpPlaying(): boolean {
    return (
      this.phase === "wallAscend" && (this.wallSub === "jump" || this.wallSub === "prefatoryHop")
    );
  }

  usesJumpPoseRotation(): boolean {
    return this.phase === "wallAscend" && this.wallSub === "jump";
  }

  update(dt: number): void {
    const { kitty, animator, getLayout, getStrip } = this.deps;

    if (this.phase === "idle") {
      this.maybeStartTrip(dt, getLayout, getStrip);
      return;
    }

    const layout = getLayout();
    const strip = getStrip();
    if (!layout || !this.fromId || !this.toId) {
      this.abort(animator, kitty, getStrip);
      return;
    }

    const destPanel = getPanel(layout, this.toId);
    if (
      !destPanel &&
      (this.phase === "approachWalk" ||
        this.phase === "wallAscend" ||
        this.phase === "cornerClimb" ||
        this.phase === "directClimb" ||
        this.phase === "visitForcedWalk" ||
        this.phase === "stagingOuterWalk" ||
        this.phase === "outboundArrivalKick" ||
        this.phase === "outboundArrivalGlide" ||
        this.phase === "hurtAfterOutboundArrival")
    ) {
      this.abort(animator, kitty, getStrip);
      return;
    }

    switch (this.phase) {
      case "stagingOuterWalk": {
        const outerId = this.stagingOuterId;
        if (!outerId || !strip) {
          this.abort(animator, kitty, getStrip);
          break;
        }
        const vw = this.deps.getViewportWidth();
        const feetSurface = resolveSurfaceAtFeet(layout, kitty.x, kitty.y, strip, vw);
        const walkSurface = feetSurface ?? this.fromId!;
        const wb = walkBoundsForSurface(layout, walkSurface, strip, vw);
        if (!wb) {
          this.abort(animator, kitty, getStrip);
          break;
        }
        this.locomotionToward(kitty, this.stagingGoalX, wb.floorY, dt, animator);
        kitty.x = Math.max(wb.minX, Math.min(wb.maxX, kitty.x));
        const atGoal = Math.abs(kitty.x - this.stagingGoalX) <= PANEL_TRAVEL_ARRIVE_EPS_PX;

        const stripBw = walkBoundsForSurface(layout, "notification", strip, vw);
        const stripStagingDone =
          this.homeSurface === "notification" &&
          stripBw !== null &&
          feetOnHorizontalBand(kitty.x, kitty.y, stripBw) &&
          atGoal;

        const outerZone = getPanel(layout, outerId);
        const panelStagingDone =
          this.homeSurface !== "notification" &&
          outerZone !== undefined &&
          feetOnPanelTop(kitty.x, kitty.y, outerZone) &&
          atGoal;

        if (stripStagingDone || panelStagingDone) {
          kitty.x = this.stagingGoalX;
          kitty.vx = 0;
          const dest = destPanel!;
          const destCx = dest.client.x + dest.client.width / 2;
          kitty.facing = destCx >= kitty.x ? 1 : -1;
          if (stripStagingDone && (outerId === "code" || outerId === "agent")) {
            this.stripClimbSideId = outerId;
          }
          this.stagingOuterId = null;
          const approachSurface = stripStagingDone ? "notification" : outerId;
          if (!this.commitApproachFromSurface(approachSurface, this.toId!, layout, strip)) {
            this.abort(animator, kitty, getStrip);
          }
        }
        break;
      }
      case "approachWalk": {
        const floorY = this.approachFloorY;
        this.locomotionToward(kitty, this.launchEdgeX, floorY, dt, animator);
        kitty.x = Math.max(this.approachMinX, Math.min(this.approachMaxX, kitty.x));
        if (Math.abs(kitty.x - this.launchEdgeX) <= PANEL_TRAVEL_ARRIVE_EPS_PX) {
          kitty.x = this.launchEdgeX;
          kitty.vx = 0;
          this.beginOutboundVertical(animator, kitty, layout, strip, destPanel!);
        }
        break;
      }
      case "wallAscend":
        if (this.wallSub === "slide") {
          this.wallSlideElapsed += dt;
          const u = Math.min(1, this.wallSlideElapsed / this.wallSlideDuration);
          kitty.x = this.launchEdgeX;
          kitty.y = this.wallSlideHoldY;
          kitty.vx = 0;
          if (u >= 1) {
            this.wallCycleIndex++;
            if (this.wallCycleIndex < this.wallReps) {
              this.startWallJumpRep(animator, kitty);
            } else {
              this.startCornerClimb(animator, kitty);
            }
          }
        } else if (this.wallSub === "prefatoryHop") {
          this.wallPrefatoryElapsed += dt;
          const u = Math.min(1, this.wallPrefatoryElapsed / this.wallPrefatoryDurationSec);
          const y0 = this.approachFloorY;
          const yFoot = y0 - WALL_ASCENT_FIRST_FOOTHOLD_OFFSET_PX;
          kitty.y = y0 + (yFoot - y0) * easeOutCubic(u);
          kitty.x = this.launchEdgeX;
          kitty.vx = 0;
          if (u >= 1) {
            kitty.y = yFoot;
            this.wallPrefatoryElapsed = 0;
            this.startWallJumpRep(animator, kitty);
          }
        } else if (this.wallSub === "jump") {
          this.wallJumpElapsed += dt;
          const u = Math.min(1, this.wallJumpElapsed / this.wallJumpDurationSec);
          kitty.y = this.wallJumpFromY + (this.wallJumpToY - this.wallJumpFromY) * u;
          kitty.x = this.launchEdgeX;
          kitty.vx = 0;
          if (u >= 1) {
            kitty.y = this.wallJumpToY;
            this.beginWallSlide(animator, kitty);
          }
        }
        break;
      case "cornerClimb":
      case "directClimb":
        kitty.vx = 0;
        if (performance.now() >= this.cornerDoneAt && destPanel) {
          this.beginVisitForcedWalk(animator, kitty, destPanel);
        }
        break;
      case "visitForcedWalk":
        this.locomotionToward(kitty, this.visitDestCenterX, this.visitFloorY, dt, animator);
        kitty.x = Math.max(this.destMinX, Math.min(this.destMaxX, kitty.x));
        if (
          Math.abs(kitty.x - this.visitDestCenterX) <= PANEL_TRAVEL_ARRIVE_EPS_PX ||
          performance.now() >= this.forcedWalkEndsAt
        ) {
          kitty.vx = 0;
          this.beginVisitIdle(animator, kitty);
        }
        break;
      case "visit":
        kitty.vx = 0;
        if (performance.now() >= this.visitUntil) {
          this.finishTripAtDestination(animator, kitty);
        }
        break;
      case "returnWalk":
        this.locomotionToward(kitty, this.departEdgeX, this.visitFloorY, dt, animator);
        kitty.x = Math.max(this.destMinX, Math.min(this.destMaxX, kitty.x));
        if (Math.abs(kitty.x - this.departEdgeX) <= PANEL_TRAVEL_ARRIVE_EPS_PX) {
          kitty.x = this.departEdgeX;
          kitty.vx = 0;
          this.startDescend(animator, kitty);
        }
        break;
      case "descendJump": {
        this.descendKickElapsed += dt;
        const ku = Math.min(1, this.descendKickElapsed / DESCEND_JUMP_KICK_DURATION_SEC);
        kitty.x = this.departEdgeX + this.descendKickDir * this.descendKickPx * easeOutCubic(ku);
        kitty.y = this.visitFloorY;
        kitty.vx = 0;
        break;
      }
      case "descendGlide":
        this.glideElapsed += dt;
        const g = Math.min(1, this.glideElapsed / this.glideDuration);
        kitty.x = this.glideFromX + (this.glideToX - this.glideFromX) * g;
        kitty.y = this.glideFromY + (this.glideToY - this.glideFromY) * g;
        kitty.vx = 0;
        if (g >= 1) {
          animator.clearFramePin();
          this.afterDescendGlideEnd(animator, kitty);
        }
        break;
      case "outboundArrivalKick": {
        this.descendKickElapsed += dt;
        const ku = Math.min(1, this.descendKickElapsed / DESCEND_JUMP_KICK_DURATION_SEC);
        kitty.x =
          this.arrivalKickBaseX + this.descendKickDir * this.descendKickPx * easeOutCubic(ku);
        kitty.y = this.approachFloorY;
        kitty.vx = 0;
        break;
      }
      case "outboundArrivalGlide":
        this.glideElapsed += dt;
        const ga = Math.min(1, this.glideElapsed / this.glideDuration);
        kitty.x = this.glideFromX + (this.glideToX - this.glideFromX) * ga;
        kitty.y =
          this.glideToY < this.glideFromY
            ? ascentArcY(this.glideFromY, this.glideToY, ga)
            : this.glideFromY + (this.glideToY - this.glideFromY) * ga;
        kitty.vx = 0;
        if (ga >= 1) {
          animator.clearFramePin();
          this.afterOutboundArrivalGlideEnd(animator, kitty);
        }
        break;
      case "hurtAfterOutboundArrival":
        kitty.vx = 0;
        break;
      case "hurtAfterLand":
        kitty.vx = 0;
        if (this.originWalk) {
          kitty.y = this.originWalk.floorY;
          kitty.x = Math.max(this.originWalk.minX, Math.min(this.originWalk.maxX, kitty.x));
        }
        break;
      default:
        break;
    }
  }

  private maybeStartTrip(
    dt: number,
    getLayout: () => PanelLayout | null,
    getStrip: () => { minX: number; maxX: number; floorY: number } | null,
  ): void {
    const layout = getLayout();
    const strip = getStrip();
    const { kitty } = this.deps;
    if (!layout) return;
    if (this.deps.deferRandomTrip?.() === true) return;

    const p = 1 - Math.exp(-dt / PANEL_TRAVEL_MEAN_IDLE_BEFORE_ROLL_SEC);
    if (this.rnd() >= p) return;

    const surface = resolveSurfaceAtFeet(
      layout,
      kitty.x,
      kitty.y,
      strip,
      this.deps.getViewportWidth(),
    );
    if (!surface) return;

    const candidates = CAN_MOVE_TO[surface].filter((id) => layout.byId.has(id));
    if (candidates.length === 0) return;

    const toId = candidates[Math.floor(this.rnd() * candidates.length)]!;
    this.beginTrip(surface, toId, layout, strip);
  }

  private shouldStageStripSideBeforeCenterStackClimb(surface: PanelId, toId: PanelId): boolean {
    return (
      surface === "notification" && (toId === "terminal" || toId === "editor" || toId === "tabs")
    );
  }

  private shouldStageOuterLeg(surface: PanelId, toId: PanelId): boolean {
    if (prefersDirectApproachNoOuterStaging(surface, toId)) return false;
    if (
      !PANEL_TRAVEL_STAGING_FIRST_ORIGINS.includes(
        surface as (typeof PANEL_TRAVEL_STAGING_FIRST_ORIGINS)[number],
      )
    ) {
      return false;
    }
    if (toId === "code" || toId === "agent") return false;
    return true;
  }

  private pickStagingOuter(
    surface: PanelId,
    toId: PanelId,
    layout: PanelLayout,
    fromX: number,
  ): PanelId | null {
    const candidates: PanelId[] = (["code", "agent"] as const).filter(
      (id) => canMove(surface, id) && layout.byId.has(id),
    ) as PanelId[];
    if (candidates.length === 0) return null;

    let bestWalk = Infinity;
    const closest: PanelId[] = [];
    for (const id of candidates) {
      const d = this.horizontalDistanceToStagingSide(layout, surface, id, fromX);
      if (d === null) continue;
      if (d < bestWalk) {
        bestWalk = d;
        closest.length = 0;
        closest.push(id);
      } else if (d === bestWalk) {
        closest.push(id);
      }
    }

    if (closest.length === 1) return closest[0]!;
    if (closest.length >= 2) {
      const dest = getPanel(layout, toId);
      const tcx = dest ? dest.client.x + dest.client.width / 2 : this.deps.getViewportWidth() / 2;
      let best = closest[0]!;
      let bestDestD = Infinity;
      for (const id of closest) {
        const z = getPanel(layout, id);
        if (!z) continue;
        const cx = z.client.x + z.client.width / 2;
        const dd = Math.abs(cx - tcx);
        if (dd < bestDestD) {
          bestDestD = dd;
          best = id;
        }
      }
      return best;
    }

    return this.pickStagingOuterByDestinationOnly(layout, toId, candidates);
  }

  private horizontalDistanceToStagingSide(
    layout: PanelLayout,
    surface: PanelId,
    stagingId: PanelId,
    fromX: number,
  ): number | null {
    if (surface === "notification" && (stagingId === "code" || stagingId === "agent")) {
      const seg = notificationStripSegments(layout);
      const band = stagingId === "code" ? seg?.notificationCode : seg?.notificationAgent;
      if (!band) return null;
      return distXToHorizontalSpan(fromX, band.minX, band.maxX);
    }
    const z = getPanel(layout, stagingId);
    if (!z) return null;
    return distXToHorizontalSpan(fromX, z.client.x, z.client.x + z.client.width);
  }

  private pickStagingOuterByDestinationOnly(
    layout: PanelLayout,
    toId: PanelId,
    candidates: PanelId[],
  ): PanelId | null {
    const dest = getPanel(layout, toId);
    const tcx = dest ? dest.client.x + dest.client.width / 2 : this.deps.getViewportWidth() / 2;
    let best = candidates[0]!;
    let bestD = Infinity;
    for (const id of candidates) {
      const z = getPanel(layout, id);
      if (!z) continue;
      const cx = z.client.x + z.client.width / 2;
      const d = Math.abs(cx - tcx);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  private pickStagingGoalX(
    stagingId: PanelId,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
  ): number | null {
    const wb = walkBoundsForSurface(layout, stagingId, strip, this.deps.getViewportWidth());
    if (!wb) return null;
    const pad = PANEL_EDGE_INSET_PX + PANEL_TRAVEL_STAGING_GOAL_INSET_PX;
    const lo = wb.minX + pad;
    const hi = wb.maxX - pad;
    if (hi <= lo + 4) return (wb.minX + wb.maxX) / 2;
    return lo + this.rnd() * (hi - lo);
  }

  private pickStripStagingGoalX(
    stagingId: PanelId,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
    vw: number,
  ): number | null {
    if (stagingId !== "code" && stagingId !== "agent") return null;
    const approachBounds = walkBoundsForSurface(layout, "notification", strip, vw);
    if (!approachBounds) return null;
    const seg = notificationStripSegments(layout);
    if (!seg) return null;
    const third = stagingId === "code" ? seg.notificationCode : seg.notificationAgent;
    if (!third) return null;
    const pad = PANEL_EDGE_INSET_PX + PANEL_TRAVEL_STAGING_GOAL_INSET_PX;
    const lo = Math.max(approachBounds.minX + pad, third.minX + pad);
    const hi = Math.min(approachBounds.maxX - pad, third.maxX - pad);
    if (hi <= lo + 4) return (lo + hi) / 2;
    return lo + this.rnd() * (hi - lo);
  }

  private beginTrip(
    surface: PanelId,
    toId: PanelId,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
  ): boolean {
    const { kitty, animator } = this.deps;
    const dest = getPanel(layout, toId);
    if (!dest) return false;

    const vw = this.deps.getViewportWidth();
    const notifyTripStart = this.phase === "idle";

    if (this.shouldStageStripSideBeforeCenterStackClimb(surface, toId)) {
      const stageId = this.pickStagingOuter(surface, toId, layout, kitty.x);
      const gx = stageId !== null ? this.pickStripStagingGoalX(stageId, layout, strip, vw) : null;
      const hw = walkBoundsForSurface(layout, surface, strip, vw);
      if (stageId !== null && gx != null && hw) {
        this.homeSurface = surface;
        this.homeWalk = { ...hw };
        this.stagingOuterId = stageId;
        this.stagingGoalX = gx;
        this.fromId = surface;
        this.toId = toId;
        this.tripLocomotion = this.pickTripLocomotion();
        this.phase = "stagingOuterWalk";
        kitty.vx = 0;
        animator.play(this.locomotionClip(), { restart: true });
        if (notifyTripStart) this.deps.onTripStarted?.();
        return true;
      }
    }

    if (this.shouldStageOuterLeg(surface, toId)) {
      const stageId = this.pickStagingOuter(surface, toId, layout, kitty.x);
      const gx = stageId ? this.pickStagingGoalX(stageId, layout, strip) : null;
      if (stageId && gx != null) {
        const hw = walkBoundsForSurface(layout, surface, strip, this.deps.getViewportWidth());
        if (hw) {
          this.homeSurface = surface;
          this.homeWalk = { ...hw };
          this.stagingOuterId = stageId;
          this.stagingGoalX = gx;
          this.fromId = surface;
          this.toId = toId;
          this.tripLocomotion = this.pickTripLocomotion();
          this.phase = "stagingOuterWalk";
          kitty.vx = 0;
          animator.play(this.locomotionClip(), { restart: true });
          if (notifyTripStart) this.deps.onTripStarted?.();
          return true;
        }
      }
    }

    this.homeSurface = null;
    this.homeWalk = null;
    this.stagingOuterId = null;
    const committed = this.commitApproachFromSurface(surface, toId, layout, strip);
    if (committed && notifyTripStart) this.deps.onTripStarted?.();
    return committed;
  }

  private commitApproachFromSurface(
    approachSurface: PanelId,
    toId: PanelId,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
  ): boolean {
    const { kitty, animator } = this.deps;
    const vw = this.deps.getViewportWidth();
    const dest = getPanel(layout, toId);
    if (!dest) return false;

    let approachBounds = walkBoundsForSurface(layout, approachSurface, strip, vw);
    if (!approachBounds) return false;
    if (
      toId === "notification" &&
      (approachSurface === "tabs" || approachSurface === "code" || approachSurface === "agent")
    ) {
      const col = titleColumnWalkBoundsForTravel(layout, approachSurface, vw);
      if (col) approachBounds = col;
    }
    let homeSnap = this.homeWalk ?? approachBounds;

    if (approachSurface !== "notification") {
      this.stripClimbSideId = null;
    }
    if (approachSurface === "tabs" && toId === "notification") {
      this.stripClimbSideId = pickCloserCodeOrAgentStripSide(layout, kitty.x);
    }

    if (
      this.homeSurface === "notification" &&
      (this.stripClimbSideId === "code" || this.stripClimbSideId === "agent")
    ) {
      const seg = notificationStripSegments(layout);
      const third =
        this.stripClimbSideId === "code" ? seg?.notificationCode : seg?.notificationAgent;
      const stripBw = walkBoundsForSurface(layout, "notification", strip, vw);
      if (third && stripBw) {
        const lo = Math.max(stripBw.minX, third.minX);
        const hi = Math.min(stripBw.maxX, third.maxX);
        if (hi > lo + 4) {
          homeSnap = { minX: lo, maxX: hi, floorY: stripBw.floorY };
        }
      }
    }

    this.fromId = this.homeSurface ?? approachSurface;
    this.climbFromSurface = approachSurface;
    this.toId = toId;
    if (this.phase !== "stagingOuterWalk") {
      this.tripLocomotion = this.pickTripLocomotion();
    }

    const approachMid = (approachBounds.minX + approachBounds.maxX) / 2;
    const dc = dest.client;
    const destCx = dc.x + dc.width / 2;
    const aimX = Math.max(dc.x, Math.min(dc.x + dc.width, approachMid));

    const launchUseClamp =
      approachSurface === "notification" &&
      walkBandsOverlapHorizontally(approachBounds.minX, approachBounds.maxX, dc.x, dc.x + dc.width);
    const stripOverlapOnApproach =
      toId === "notification" &&
      (approachSurface === "terminal" || approachSurface === "editor" || approachSurface === "tabs")
        ? overlapCenterStackWalkWithNotification(layout, approachSurface, strip, vw)
        : null;

    const segLayout = notificationStripSegments(layout);
    const stripLaunchTowardDestPanel =
      approachSurface === "notification" &&
      (toId === "terminal" || toId === "editor" || toId === "tabs");

    const sideForInnerLaunch = stripLaunchTowardDestPanel
      ? (this.stripClimbSideId ??
        ((): "code" | "agent" | null => {
          const id = this.pickStagingOuter("notification", toId, layout, this.deps.kitty.x);
          return id === "code" || id === "agent" ? id : null;
        })())
      : null;

    const stripInnerLaunch =
      stripLaunchTowardDestPanel && segLayout && sideForInnerLaunch
        ? launchEdgeStripThirdInnerTowardCenterStack(
            segLayout,
            sideForInnerLaunch,
            approachBounds,
            PANEL_EDGE_INSET_PX,
          )
        : null;

    const stripSideColumnInnerLaunch =
      approachSurface === "notification" && (toId === "code" || toId === "agent") && segLayout
        ? launchEdgeStripThirdInnerTowardCenterStack(
            segLayout,
            toId,
            approachBounds,
            PANEL_EDGE_INSET_PX,
          )
        : null;

    const tabsToNotificationLaunchX =
      approachSurface === "tabs" && toId === "notification" && this.stripClimbSideId !== null
        ? launchXOnTabsBandTowardStripSide(layout, approachBounds, this.stripClimbSideId)
        : null;

    this.launchEdgeX =
      tabsToNotificationLaunchX != null
        ? tabsToNotificationLaunchX
        : stripOverlapOnApproach !== null
          ? climbPanelTopAvoidStripOverlap(
              approachBounds.minX,
              approachBounds.maxX,
              aimX,
              PANEL_EDGE_INSET_PX,
              destCx,
              stripOverlapOnApproach,
            )
          : stripLaunchTowardDestPanel
            ? (stripInnerLaunch ??
              climbColumnForTravel(
                approachBounds.minX,
                approachBounds.maxX,
                destCx,
                PANEL_EDGE_INSET_PX,
                "notificationStrip",
              ))
            : stripSideColumnInnerLaunch !== null
              ? stripSideColumnInnerLaunch
              : climbColumnForTravel(
                  approachBounds.minX,
                  approachBounds.maxX,
                  aimX,
                  PANEL_EDGE_INSET_PX,
                  launchUseClamp ? "notificationStrip" : "panelTop",
                  launchUseClamp ? undefined : destCx,
                );

    if (
      approachSurface === "tabs" &&
      toId === "notification" &&
      tabsToNotificationLaunchX != null
    ) {
      const gapPad = PANEL_EDGE_INSET_PX + PANEL_TRAVEL_STAGING_GOAL_INSET_PX;
      const lo = approachBounds.minX + gapPad;
      const hi = approachBounds.maxX - gapPad;
      const minWalkPx = Math.max(24, PANEL_TRAVEL_ARRIVE_EPS_PX * 5);
      if (hi > lo + 4 && Math.abs(kitty.x - this.launchEdgeX) < minWalkPx) {
        const toLo = Math.abs(lo - kitty.x);
        const toHi = Math.abs(hi - kitty.x);
        this.launchEdgeX = toLo >= toHi ? lo : hi;
        if (Math.abs(kitty.x - this.launchEdgeX) < minWalkPx) {
          this.launchEdgeX = toLo >= toHi ? hi : lo;
        }
      }
    }

    const launchEdgeCodeAgent = fixedEdgeXForCodeOrAgentColumn(
      approachSurface,
      layout,
      vw,
      PANEL_EDGE_INSET_PX,
    );
    if (launchEdgeCodeAgent != null) this.launchEdgeX = launchEdgeCodeAgent;

    this.approachMinX = approachBounds.minX;
    this.approachMaxX = approachBounds.maxX;
    this.approachFloorY = approachBounds.floorY;
    if (approachSurface === "tabs" && toId === "notification") {
      kitty.y = this.approachFloorY;
    }
    this.originFloorY = homeSnap.floorY;
    this.originWalk = { ...homeSnap };

    let destWalk = walkBoundsForSurface(layout, toId, strip, vw);
    if (!destWalk) {
      this.abort(animator, kitty, this.deps.getStrip);
      return false;
    }
    if (
      landsAnywhereOnDest(approachSurface, toId) ||
      isTitleBandAdjacentWalk(approachSurface, toId)
    ) {
      const span = locomotionBoundsForSurface(layout, toId, strip, vw);
      if (span) destWalk = span;
    }
    if (
      approachSurface === "tabs" &&
      toId === "notification" &&
      (this.stripClimbSideId === "code" || this.stripClimbSideId === "agent")
    ) {
      const segN = notificationStripSegments(layout);
      const third =
        this.stripClimbSideId === "code" ? segN?.notificationCode : segN?.notificationAgent;
      if (third) {
        const lo = Math.max(destWalk.minX, third.minX);
        const hi = Math.min(destWalk.maxX, third.maxX);
        if (hi > lo + 4) {
          destWalk = { minX: lo, maxX: hi, floorY: destWalk.floorY };
        }
      }
    }
    this.destMinX = destWalk.minX;
    this.destMaxX = destWalk.maxX;
    this.visitFloorY = destWalk.floorY;

    this.climbWallX = null;
    if (canDirectClimb(approachSurface, toId)) {
      const side = sidebarClimbSide(approachSurface, toId);
      const wall = side ? sidebarClimbX(layout, side, this.deps.kitty.scale) : null;
      if (wall != null) {
        this.launchEdgeX = wall;
        this.climbWallX = wall;
        this.approachMinX = Math.min(this.approachMinX, wall);
        this.approachMaxX = Math.max(this.approachMaxX, wall);
      } else {
        const seam = adjacentPanelSeamXs({
          fromMinX: approachBounds.minX,
          fromMaxX: approachBounds.maxX,
          toMinX: destWalk.minX,
          toMaxX: destWalk.maxX,
          insetPx: PANEL_EDGE_INSET_PX,
        });
        if (seam) {
          this.launchEdgeX = seam.approachX;
          this.climbWallX = seam.climbX;
        }
      }
    }

    const agentFloorToChatbox = approachSurface === "agentFloor" && toId === "editorTop";
    if (agentFloorToChatbox) {
      const block = getPanel(layout, toId);
      if (block) {
        const side = chatboxJumpSide(
          block.client.x,
          block.client.x + block.client.width,
          approachBounds.minX,
          approachBounds.maxX,
          () => this.rnd(),
        );
        this.chatboxJumpSide = side;
        const open = rangeBesideBox(
          xRangesOutside(
            approachBounds.minX,
            approachBounds.maxX,
            block.client.x,
            block.client.x + block.client.width,
          ),
          side,
          block.client.x,
          block.client.x + block.client.width,
        );
        if (open) {
          const border = side === "left" ? open.maxX : open.minX;
          const clearPx = Math.max(
            lateralPxForAngleDeg(
              Math.abs(this.approachFloorY - this.visitFloorY),
              DESCEND_TRAVERSE_ANGLE_DEG,
            ),
            ANGLED_GLIDE_MIN_LATERAL_PX,
          );
          this.launchEdgeX = clearancePastBorder(border, side, open.minX, open.maxX, clearPx);
        }
      }
    }
    const offEnd = jumpOffEnd(approachSurface);
    if (offEnd && usesAngledJumpArrival(approachSurface, toId)) {
      const side =
        offEnd === "either"
          ? chatboxJumpSide(
              approachBounds.minX,
              approachBounds.maxX,
              destWalk.minX,
              destWalk.maxX,
              () => this.rnd(),
            )
          : offEnd;
      if (offEnd === "either") this.chatboxJumpSide = side;
      const picked = jumpLaunchOnSide(side, approachBounds.minX, approachBounds.maxX, null, () =>
        this.rnd(),
      );
      if (picked == null) return false;
      this.launchEdgeX = picked;
    }

    const homeMid = (homeSnap.minX + homeSnap.maxX) / 2;
    const departUseClamp =
      toId === "notification" &&
      walkBandsOverlapHorizontally(destWalk.minX, destWalk.maxX, homeSnap.minX, homeSnap.maxX);
    const departInnerSideColumn =
      approachSurface === "notification" && (toId === "code" || toId === "agent")
        ? innerEdgePanelTopTowardCenterStack(layout, toId, vw, PANEL_EDGE_INSET_PX)
        : null;
    this.departEdgeX =
      departInnerSideColumn ??
      climbColumnForTravel(
        destWalk.minX,
        destWalk.maxX,
        aimX,
        PANEL_EDGE_INSET_PX,
        departUseClamp ? "notificationStrip" : "panelTop",
        departUseClamp ? undefined : homeMid,
      );

    const departEdgeCodeAgent = fixedEdgeXForCodeOrAgentColumn(
      toId,
      layout,
      vw,
      PANEL_EDGE_INSET_PX,
    );
    if (departEdgeCodeAgent != null) this.departEdgeX = departEdgeCodeAgent;

    this.wallUseChain =
      requiresJumpMinigame(approachSurface, toId) && !canDirectClimb(approachSurface, toId);

    this.phase = "approachWalk";
    kitty.vx = 0;
    animator.play(this.locomotionClip(), { restart: true });
    return true;
  }

  private beginOutboundVertical(
    animator: Animator,
    kitty: KittyState,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
    destPanel: { client: { x: number; y: number; width: number; height: number } },
  ): void {
    const climbFrom = this.climbFromSurface ?? this.fromId!;
    const to = this.toId!;
    if (canDirectClimb(climbFrom, to)) {
      const climbPx = this.approachFloorY - destPanel.client.y;
      if (climbPx <= DIRECT_CLIMB_MAX_LEVEL_DELTA_PX) {
        const vw = this.deps.getViewportWidth();
        const seamX = editorDirectClimbSeamOnDestColumn(
          climbFrom,
          to,
          layout,
          vw,
          PANEL_EDGE_INSET_PX,
        );
        if (seamX != null) {
          kitty.x = Math.max(this.destMinX, Math.min(this.destMaxX, seamX));
          kitty.y = this.visitFloorY;
          const dcx = destPanel.client.x + destPanel.client.width / 2;
          kitty.facing = dcx >= kitty.x ? 1 : -1;
        }
        this.phase = "directClimb";
        animator.play("CLIMB", { restart: true });
        this.cornerDoneAt = performance.now() + WALL_CLIMB_CORNER_SEC * 1000;
        return;
      }
      this.wallUseChain = true;
      if (this.climbWallX != null) this.launchEdgeX = this.climbWallX;
    }

    if (isTitleBandAdjacentWalk(climbFrom, to)) {
      this.beginVisitForcedWalk(animator, kitty, destPanel);
      return;
    }

    if (usesAngledJumpArrival(climbFrom, to)) {
      this.beginAngledArrivalGlide(animator, kitty, layout, strip);
      return;
    }

    if (this.wallUseChain) {
      const y0 = this.approachFloorY;
      const y1 = destPanel.client.y;
      const yFoot = y0 - WALL_ASCENT_FIRST_FOOTHOLD_OFFSET_PX;
      const climbPx = Math.abs(y1 - yFoot);
      this.wallReps = wallClimbRepsForHeight(climbPx);
      this.wallWaypoints = linspace(yFoot, y1, this.wallReps + 1);
      this.wallCycleIndex = 0;
      this.phase = "wallAscend";
      const v = this.wallAscentVerticalPxPerSec();
      this.wallPrefatoryDurationSec = Math.max(
        WALL_ASCENT_FIRST_FOOTHOLD_OFFSET_PX / Math.max(v, 0.001),
        0.04,
      );
      this.wallSub = "prefatoryHop";
      this.wallPrefatoryElapsed = 0;
      kitty.x = this.launchEdgeX;
      kitty.y = y0;
      animator.play(this.ascentJumpClip(), { restart: true });
      return;
    }

    kitty.x = destPanel.client.x + destPanel.client.width / 2;
    kitty.y = destPanel.client.y;
    this.beginVisitIdle(animator, kitty);
  }

  private startWallJumpRep(animator: Animator, kitty: KittyState): void {
    this.wallSub = "jump";
    this.wallJumpFromY = this.wallWaypoints[this.wallCycleIndex]!;
    const segTopY = this.wallWaypoints[this.wallCycleIndex + 1]!;
    const finalSegment = this.wallCycleIndex === this.wallReps - 1;
    this.wallJumpToY =
      segTopY + (finalSegment ? WALL_CLIMB_MINIGAME_FINAL_JUMP_SLIDE_LAND_BELOW_TOP_PX : 0);
    this.wallJumpElapsed = 0;
    const dy = Math.abs(this.wallJumpToY - this.wallJumpFromY);
    const v = this.wallAscentVerticalPxPerSec();
    this.wallJumpDurationSec = Math.max(dy / Math.max(v, 0.001), 0.04);
    kitty.x = this.launchEdgeX;
    kitty.y = this.wallJumpFromY;
    animator.play(this.ascentJumpClip(), { restart: true });
  }

  private wallAscentVerticalPxPerSec(): number {
    const k = WALL_JUMP_VERTICAL_SPEED_FACTOR;
    return this.tripLocomotion === "run" ? k * MOVEMENT_PX_S.run : k * MOVEMENT_PX_S.walk;
  }

  private beginWallSlide(animator: Animator, kitty: KittyState): void {
    this.wallSub = "slide";
    const segTopY = this.wallWaypoints[this.wallCycleIndex + 1]!;
    const finalSegment = this.wallCycleIndex === this.wallReps - 1;
    this.wallSlideHoldY =
      segTopY + (finalSegment ? WALL_CLIMB_MINIGAME_FINAL_JUMP_SLIDE_LAND_BELOW_TOP_PX : 0);
    kitty.x = this.launchEdgeX;
    kitty.y = this.wallSlideHoldY;
    this.wallSlideElapsed = 0;
    const speed = Math.max(0.05, animator.getPlaybackSpeed());
    this.wallSlideDuration = animDurationSec("SLIDE") / speed;
    animator.play("SLIDE", { restart: true });
  }

  private startCornerClimb(animator: Animator, kitty: KittyState): void {
    kitty.x = this.launchEdgeX;
    kitty.y = this.wallWaypoints[this.wallWaypoints.length - 1]!;
    this.phase = "cornerClimb";
    animator.play("CLIMB", { restart: true });
    this.cornerDoneAt = performance.now() + WALL_CLIMB_CORNER_SEC * 1000;
  }

  private beginVisitForcedWalk(
    animator: Animator,
    kitty: KittyState,
    dest: { client: { x: number; y: number; width: number; height: number } },
  ): void {
    kitty.x = this.launchEdgeX;
    kitty.y = this.visitFloorY;
    kitty.vx = 0;
    this.visitDestCenterX = dest.client.x + dest.client.width / 2;
    const [fLo, fHi] = VISIT_FORCED_LOCOMOTION_SEC;
    this.forcedWalkEndsAt = performance.now() + (fLo + this.rnd() * (fHi - fLo)) * 1000;
    this.phase = "visitForcedWalk";
    animator.play(this.locomotionClip(), { restart: true });
  }

  private beginVisitIdle(animator: Animator, kitty: KittyState): void {
    kitty.vx = 0;
    const [vLo, vHi] = PANEL_TRAVEL_VISIT_LINGER_SEC;
    this.visitUntil = performance.now() + (vLo + this.rnd() * (vHi - vLo)) * 1000;
    this.phase = "visit";
    animator.play("IDLE", { restart: true });
  }

  private applyHoleAvoidance(
    landX: number,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
    from: PanelId,
    onto: PanelId,
    walkBounds: { minX: number; maxX: number } | null,
    vw: number,
  ): { landX: number; holeApplied: boolean; overlapHole: { minX: number; maxX: number } | null } {
    let holeApplied = false;
    let overlapHole: { minX: number; maxX: number } | null = null;
    let x = landX;
    if (!strip || !walkBounds) {
      return { landX: x, holeApplied, overlapHole };
    }
    const loW = walkBounds.minX;
    const hiW = walkBounds.maxX;
    if (onto === "terminal" || onto === "editor" || onto === "tabs") {
      const hole = overlapCenterStackWalkWithNotification(layout, onto, strip, vw);
      if (hole) {
        overlapHole = hole;
        x = pushXOutsideHorizontalHole(x, hole.minX, hole.maxX, loW, hiW);
        x = enforceHorizontalHoleLandingMargin(
          x,
          hole.minX,
          hole.maxX,
          loW,
          hiW,
          DESCEND_FORBIDDEN_ZONE_EDGE_MARGIN_PX,
        );
        holeApplied = true;
      }
    } else if (
      onto === "notification" &&
      (from === "terminal" ||
        from === "editor" ||
        from === "tabs" ||
        from === "code" ||
        from === "agent")
    ) {
      const hole = overlapStripCenterThirdOnWalkBand(layout, walkBounds);
      if (hole) {
        overlapHole = hole;
        x = pushXOutsideHorizontalHole(x, hole.minX, hole.maxX, loW, hiW);
        x = enforceHorizontalHoleLandingMargin(
          x,
          hole.minX,
          hole.maxX,
          loW,
          hiW,
          DESCEND_FORBIDDEN_ZONE_EDGE_MARGIN_PX,
        );
        holeApplied = true;
      }
    }
    return { landX: x, holeApplied, overlapHole };
  }

  private ensureAngledGlideLateral(
    departX: number,
    landX: number,
    maxLat: number,
    bandLo: number,
    bandHi: number,
    aimMidX: number,
  ): number {
    const minLat = ANGLED_GLIDE_MIN_LATERAL_PX;
    if (maxLat < minLat || Math.abs(landX - departX) >= minLat) return landX;
    let dir: 1 | -1;
    if (Math.abs(aimMidX - departX) > 2) {
      dir = aimMidX >= departX ? 1 : -1;
    } else {
      dir = departX <= (bandLo + bandHi) / 2 ? 1 : -1;
    }
    const span = Math.min(maxLat, Math.max(minLat, maxLat * 0.35));
    const x = departX + dir * span;
    return Math.max(bandLo, Math.min(bandHi, x));
  }

  private beginAngledArrivalGlide(
    animator: Animator,
    kitty: KittyState,
    layout: PanelLayout,
    strip: { minX: number; maxX: number; floorY: number } | null,
  ): void {
    const from = this.climbFromSurface ?? this.fromId!;
    const onto = this.toId!;
    const departX = this.launchEdgeX;
    const fromY = this.approachFloorY;
    const toY = this.visitFloorY;
    const dropPx = Math.abs(fromY - toY);
    this.pendingHurt = forcesHurtLanding(from, onto) || shouldPlayHurtLanding(from, onto, dropPx);

    this.glideFromY = fromY;
    this.glideToY = toY;
    const ow = {
      minX: this.destMinX,
      maxX: this.destMaxX,
      floorY: this.visitFloorY,
    };
    const maxLat = lateralPxForAngleDeg(
      Math.abs(this.glideFromY - this.glideToY),
      DESCEND_TRAVERSE_ANGLE_DEG,
    );
    const destMidX = (this.destMinX + this.destMaxX) / 2;
    const towardMid = destMidX - departX;
    let landX = departX + Math.sign(towardMid) * Math.min(Math.abs(towardMid), maxLat);
    landX = Math.max(ow.minX, Math.min(ow.maxX, landX));

    const vw = this.deps.getViewportWidth();
    landX = this.applyHoleAvoidance(landX, layout, strip, from, onto, ow, vw).landX;
    if (landsAnywhereOnDest(from, onto)) {
      const span = ow.maxX - ow.minX;
      landX = span > 4 ? ow.minX + this.rnd() * span : (ow.minX + ow.maxX) / 2;
    } else if (from === "editorTop" && onto === "agentFloor") {
      const source = getPanel(layout, from);
      const side = this.chatboxJumpSide;
      if (source && side) {
        const clearPx = Math.max(
          lateralPxForAngleDeg(dropPx, DESCEND_TRAVERSE_ANGLE_DEG),
          ANGLED_GLIDE_MIN_LATERAL_PX,
        );
        const open = rangeBesideBox(
          xRangesOutside(ow.minX, ow.maxX, source.client.x, source.client.x + source.client.width),
          side,
          source.client.x,
          source.client.x + source.client.width,
        );
        landX = chatboxLandingX(
          departX,
          side,
          ow.minX,
          ow.maxX,
          clearPx,
          open,
          ANGLED_GLIDE_MIN_LATERAL_PX,
        );
      }
    } else {
      landX = this.ensureAngledGlideLateral(departX, landX, maxLat, ow.minX, ow.maxX, destMidX);
    }
    landX = Math.max(ow.minX, Math.min(ow.maxX, landX));
    landX = this.applyHoleAvoidance(landX, layout, strip, from, onto, ow, vw).landX;

    const glideLat = landX - departX;
    if (Math.abs(glideLat) > 1) {
      kitty.facing = glideLat > 0 ? 1 : -1;
    }

    const [kickLo, kickHi] = DESCEND_JUMP_KICK_PX;
    this.descendKickPx = kickLo + this.rnd() * (kickHi - kickLo);
    this.descendKickElapsed = 0;
    const glideDx = landX - departX;
    this.descendKickDir = Math.abs(glideDx) > 1 ? ((glideDx > 0 ? 1 : -1) as 1 | -1) : kitty.facing;
    this.arrivalKickBaseX = departX;

    this.glideToX = landX;
    const raw = dropPx / DESCEND_GLIDE_PX_PER_SEC;
    const [lo, hi] = DESCEND_GLIDE_DURATION_SEC;
    this.glideDuration = Math.max(lo, Math.min(hi, raw));
    this.glideElapsed = 0;

    this.phase = "outboundArrivalKick";
    animator.clearFramePin();
    const dj = this.descentJumpClip();
    const rising = this.glideToY < this.approachFloorY;
    animator.play(dj, {
      restart: true,
      onEnd: () => {
        if (rising) animator.pinToFrame(dj, 1);
        else animator.pinToLastFrame(dj);
        this.glideFromX = kitty.x;
        this.glideFromY = kitty.y;
        this.phase = "outboundArrivalGlide";
      },
    });
  }

  private afterOutboundArrivalGlideEnd(animator: Animator, kitty: KittyState): void {
    kitty.x = this.glideToX;
    kitty.y = this.glideToY;
    kitty.vx = 0;
    if (this.pendingHurt) {
      this.phase = "hurtAfterOutboundArrival";
      animator.play("HURT", {
        restart: true,
        onEnd: () => this.syncKittyToDestWalkAndBeginVisit(animator, kitty),
      });
    } else {
      this.syncKittyToDestWalkAndBeginVisit(animator, kitty);
    }
  }

  private syncKittyToDestWalkAndBeginVisit(animator: Animator, kitty: KittyState): void {
    kitty.x = Math.max(this.destMinX, Math.min(this.destMaxX, kitty.x));
    kitty.y = this.visitFloorY;
    this.beginVisitIdle(animator, kitty);
  }

  private startDescend(animator: Animator, kitty: KittyState): void {
    const from = this.toId!;
    const onto = this.fromId!;
    const dropPx = Math.abs(this.originFloorY - this.visitFloorY);
    this.pendingHurt = shouldPlayHurtLanding(from, onto, dropPx);

    this.glideFromY = this.visitFloorY;
    this.glideToY = this.originFloorY;
    const ow = this.originWalk;
    const maxLat = lateralPxForAngleDeg(
      Math.abs(this.glideFromY - this.glideToY),
      DESCEND_TRAVERSE_ANGLE_DEG,
    );
    const originMidX = ow ? (ow.minX + ow.maxX) / 2 : this.departEdgeX;
    const towardMid = originMidX - this.departEdgeX;
    let landX = this.departEdgeX + Math.sign(towardMid) * Math.min(Math.abs(towardMid), maxLat);
    if (ow) landX = Math.max(ow.minX, Math.min(ow.maxX, landX));

    const layout = this.deps.getLayout();
    const strip = this.deps.getStrip();
    const vw = this.deps.getViewportWidth();
    if (layout && strip && ow) {
      landX = this.applyHoleAvoidance(landX, layout, strip, from, onto, ow, vw).landX;
    }
    if (ow) {
      landX = this.ensureAngledGlideLateral(
        this.departEdgeX,
        landX,
        maxLat,
        ow.minX,
        ow.maxX,
        originMidX,
      );
      landX = Math.max(ow.minX, Math.min(ow.maxX, landX));
      if (layout && strip) {
        landX = this.applyHoleAvoidance(landX, layout, strip, from, onto, ow, vw).landX;
      }
    }

    const glideLat = landX - this.departEdgeX;
    if (Math.abs(glideLat) > 1) {
      kitty.facing = glideLat > 0 ? 1 : -1;
    }

    const [kickLo, kickHi] = DESCEND_JUMP_KICK_PX;
    this.descendKickPx = kickLo + this.rnd() * (kickHi - kickLo);
    this.descendKickElapsed = 0;
    const glideDx = landX - this.departEdgeX;
    this.descendKickDir = Math.abs(glideDx) > 1 ? ((glideDx > 0 ? 1 : -1) as 1 | -1) : kitty.facing;

    this.glideToX = landX;

    const raw = dropPx / DESCEND_GLIDE_PX_PER_SEC;
    const [lo, hi] = DESCEND_GLIDE_DURATION_SEC;
    this.glideDuration = Math.max(lo, Math.min(hi, raw));
    this.glideElapsed = 0;

    this.phase = "descendJump";
    animator.clearFramePin();
    const dj = this.descentJumpClip();
    animator.play(dj, {
      restart: true,
      onEnd: () => {
        animator.pinToLastFrame(dj);
        this.glideFromX = kitty.x;
        this.phase = "descendGlide";
      },
    });
  }

  private afterDescendGlideEnd(animator: Animator, kitty: KittyState): void {
    kitty.x = this.glideToX;
    kitty.y = this.glideToY;
    kitty.vx = 0;
    if (this.pendingHurt) {
      this.phase = "hurtAfterLand";
      animator.play("HURT", {
        restart: true,
        onEnd: () => this.finishTrip(animator, kitty),
      });
    } else {
      this.finishTrip(animator, kitty);
    }
  }

  private finishTripAtDestination(animator: Animator, kitty: KittyState): void {
    kitty.x = Math.max(this.destMinX, Math.min(this.destMaxX, kitty.x));
    kitty.y = this.visitFloorY;
    kitty.vx = 0;
    this.clearTripPlannerState();
    this.phase = "idle";
    this.deps.onTripEnded?.();
    animator.play("IDLE", { restart: true });
  }

  private finishTrip(animator: Animator, kitty: KittyState): void {
    if (this.originWalk) {
      kitty.x = Math.max(this.originWalk.minX, Math.min(this.originWalk.maxX, kitty.x));
      kitty.y = this.originWalk.floorY;
    }
    kitty.vx = 0;
    this.clearTripPlannerState();
    this.phase = "idle";
    this.deps.onTripEnded?.();
    animator.play("IDLE", { restart: true });
  }

  private clearTripPlannerState(): void {
    this.fromId = null;
    this.toId = null;
    this.originWalk = null;
    this.climbFromSurface = null;
    this.homeSurface = null;
    this.homeWalk = null;
    this.stagingOuterId = null;
    this.stripClimbSideId = null;
    this.climbWallX = null;
    this.chatboxJumpSide = null;
  }

  private pickTripLocomotion(): TripLocomotion {
    const w = PANEL_TRAVEL_LOCOMOTION_WEIGHTS;
    const t = w.walk + w.run;
    return this.rnd() * t < w.walk ? "walk" : "run";
  }

  private locomotionClip(): "WALK" | "RUN" {
    return this.tripLocomotion === "run" ? "RUN" : "WALK";
  }

  private locomotionSpeed(): number {
    return this.tripLocomotion === "run" ? MOVEMENT_PX_S.run : MOVEMENT_PX_S.panelTravelWalk;
  }

  private ascentJumpClip(): "JUMP" | "RUNNING_JUMP" {
    return this.tripLocomotion === "run" ? "RUNNING_JUMP" : "JUMP";
  }

  private descentJumpClip(): "JUMP" | "RUNNING_JUMP" {
    return this.ascentJumpClip();
  }

  private locomotionToward(
    kitty: KittyState,
    toX: number,
    floorY: number,
    dt: number,
    animator: Animator,
  ): void {
    const clip = this.locomotionClip();
    const speed = this.locomotionSpeed();
    kitty.y = floorY;
    const dx = toX - kitty.x;
    if (Math.abs(dx) <= PANEL_TRAVEL_ARRIVE_EPS_PX) return;
    kitty.facing = dx > 0 ? 1 : -1;
    const step = speed * dt;
    kitty.x += Math.sign(dx) * Math.min(Math.abs(dx), step);
    if (animator.currentName !== clip) animator.play(clip, { restart: true });
  }

  private abort(
    animator: Animator,
    kitty: KittyState,
    getStrip: () => { minX: number; maxX: number; floorY: number } | null,
  ): void {
    animator.clearFramePin();
    if (this.originWalk) {
      kitty.y = this.originWalk.floorY;
      kitty.x = Math.max(this.originWalk.minX, Math.min(this.originWalk.maxX, kitty.x));
    } else {
      const strip = getStrip();
      if (strip) {
        kitty.y = strip.floorY;
        kitty.x = Math.max(strip.minX, Math.min(strip.maxX, kitty.x));
      }
    }
    kitty.vx = 0;
    this.clearTripPlannerState();
    this.phase = "idle";
    this.deps.onTripEnded?.();
    animator.play("IDLE", { restart: true });
  }
}
