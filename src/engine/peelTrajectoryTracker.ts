import type { CardPolygon, ExtractedCardReveal, Point2D } from '../types/domain';

export type PeelState =
  | { tag: 'WAITING_INITIAL_SETTLE'; stableFrames: number }
  | {
      tag: 'SETTLED';
      revealIndex: number;
      anchorCentroid: Point2D;
      bestFrameScore: number;
    }
  | {
      tag: 'PEELING';
      nextRevealIndex: number;
      maxDisplacementRatio: number;
      transientFrames: number;
      sawOcclusion: boolean;
    };

export interface FrameObservation {
  frameNumber: number;
  timestampMs: number;
  polygon: CardPolygon | null; // null indicates full hand-pass occlusion or no card detected
  sharpness: number; // Laplacian variance score [0..100+]
  glareScore: number; // Specular highlight ratio [0..1]
  cropJpegBase64: string;
}

export type PeelSensitivityLevel = 'standard' | 'sensitive' | 'strict';

export interface PeelTrackerConfig {
  settleFrameCount?: number; // Default 6 (~200ms at 30fps)
  maxCentroidDrift?: number; // Default 0.03 (<3% normalized)
  peelDisplacementRatio?: number; // Default 0.35 (>=35% of card width)
  minSharpness?: number; // Default 18
  glareThreshold?: number; // Default 0.35 (attaches secondary angle crop when exceeded)
}

/**
 * Maps user-facing Peel-Trajectory Sensitivity presets to calibrated tracker thresholds.
 * - sensitive: catches subtle/short peels (26% displacement, 3-frame settle)
 * - standard: balanced desktop/smartphone default (35% displacement, 4-frame settle)
 * - strict: filters shaky hand-held movement aggressively (45% displacement, 5-frame settle)
 */
export function resolvePeelSensitivityConfig(
  preset: PeelSensitivityLevel = 'standard'
): Required<Pick<PeelTrackerConfig, 'settleFrameCount' | 'maxCentroidDrift' | 'peelDisplacementRatio'>> {
  switch (preset) {
    case 'sensitive':
      return {
        settleFrameCount: 3,
        maxCentroidDrift: 0.042,
        peelDisplacementRatio: 0.26,
      };
    case 'strict':
      return {
        settleFrameCount: 5,
        maxCentroidDrift: 0.026,
        peelDisplacementRatio: 0.45,
      };
    case 'standard':
    default:
      return {
        settleFrameCount: 4,
        maxCentroidDrift: 0.035,
        peelDisplacementRatio: 0.35,
      };
  }
}

interface CandidateFrame {
  obs: FrameObservation;
  score: number;
  centroid: Point2D;
  width: number;
}

export function polygonCentroid(polygon: CardPolygon): Point2D {
  const sum = polygon.corners.reduce(
    (acc, pt) => ({ x: acc.x + pt.x, y: acc.y + pt.y }),
    { x: 0, y: 0 }
  );
  return { x: sum.x / 4, y: sum.y / 4 };
}

export function polygonWidth(polygon: CardPolygon): number {
  const [tl, tr, br, bl] = polygon.corners;
  const topWidth = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomWidth = Math.hypot(br.x - bl.x, br.y - bl.y);
  return Math.max((topWidth + bottomWidth) / 2, 0.01);
}

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Scores a settled frame favoring high Laplacian sharpness and low specular glare.
 * Glare is heavily penalized so a tilted low-glare frame cleanly beats an earlier glare-washed frame.
 */
export function scoreFrameQuality(sharpness: number, glareScore: number): number {
  const clampedGlare = Math.max(0, Math.min(1, glareScore));
  const glarePenalty = 1 - clampedGlare * 0.85;
  return sharpness * glarePenalty - clampedGlare * 25;
}

export class PeelTrajectoryTracker {
  private readonly settleFrameCount: number;
  private readonly maxCentroidDrift: number;
  private readonly peelDisplacementRatio: number;
  private readonly minSharpness: number;
  private readonly glareThreshold: number;

  private state: PeelState = { tag: 'WAITING_INITIAL_SETTLE', stableFrames: 0 };
  private windowAnchor: Point2D | null = null;
  private settleWindow: CandidateFrame[] = [];
  private settledAnchorWidth = 0.25;
  private reveals: ExtractedCardReveal[] = [];
  private currentRevealWindow: CandidateFrame[] = [];

  constructor(config: PeelTrackerConfig = {}) {
    this.settleFrameCount = config.settleFrameCount ?? 6;
    this.maxCentroidDrift = config.maxCentroidDrift ?? 0.03;
    this.peelDisplacementRatio = config.peelDisplacementRatio ?? 0.35;
    this.minSharpness = config.minSharpness ?? 18;
    this.glareThreshold = config.glareThreshold ?? 0.35;
  }

  public getState(): PeelState {
    return this.state;
  }

  public getReveals(): ExtractedCardReveal[] {
    return this.reveals.map((r) => ({ ...r }));
  }

  /**
   * Process one sequential Count Phase frame observation.
   * Returns a newly emitted ExtractedCardReveal if a settle transition completed on this frame.
   */
  public step(obs: FrameObservation): ExtractedCardReveal | null {
    if (this.state.tag === 'WAITING_INITIAL_SETTLE') {
      return this.handleInitialSettle(obs);
    }
    if (this.state.tag === 'SETTLED') {
      return this.handleSettled(obs);
    }
    return this.handlePeeling(obs);
  }

  private handleInitialSettle(obs: FrameObservation): ExtractedCardReveal | null {
    if (!obs.polygon || obs.sharpness < this.minSharpness) {
      this.resetSettleWindow();
      this.state = { tag: 'WAITING_INITIAL_SETTLE', stableFrames: 0 };
      return null;
    }

    const centroid = polygonCentroid(obs.polygon);
    const width = polygonWidth(obs.polygon);

    if (!this.windowAnchor) {
      this.windowAnchor = centroid;
      this.settleWindow = [
        { obs, score: scoreFrameQuality(obs.sharpness, obs.glareScore), centroid, width },
      ];
      this.state = { tag: 'WAITING_INITIAL_SETTLE', stableFrames: 1 };
      return null;
    }

    const drift = distance2D(centroid, this.windowAnchor);
    if (drift < this.maxCentroidDrift) {
      this.settleWindow.push({
        obs,
        score: scoreFrameQuality(obs.sharpness, obs.glareScore),
        centroid,
        width,
      });
      const stableFrames = this.settleWindow.length;
      if (stableFrames >= this.settleFrameCount) {
        return this.commitSettledReveal(1);
      }
      this.state = { tag: 'WAITING_INITIAL_SETTLE', stableFrames };
      return null;
    }

    // Drift exceeded 3%: restart settle window at new centroid
    this.windowAnchor = centroid;
    this.settleWindow = [
      { obs, score: scoreFrameQuality(obs.sharpness, obs.glareScore), centroid, width },
    ];
    this.state = { tag: 'WAITING_INITIAL_SETTLE', stableFrames: 1 };
    return null;
  }

  private handleSettled(obs: FrameObservation): ExtractedCardReveal | null {
    if (this.state.tag !== 'SETTLED') return null;

    // Full hand-pass occlusion triggers PEELING
    if (!obs.polygon) {
      this.resetSettleWindow();
      this.state = {
        tag: 'PEELING',
        nextRevealIndex: this.state.revealIndex + 1,
        maxDisplacementRatio: 1.0,
        transientFrames: 1,
        sawOcclusion: true,
      };
      return null;
    }

    const centroid = polygonCentroid(obs.polygon);
    const width = polygonWidth(obs.polygon);
    const displacement = distance2D(centroid, this.state.anchorCentroid);
    const displacementRatio = displacement / Math.max(this.settledAnchorWidth, width, 0.01);

    // Physical peel-off detected: >= 35% of card width translation
    if (displacementRatio >= this.peelDisplacementRatio) {
      this.resetSettleWindow();
      this.state = {
        tag: 'PEELING',
        nextRevealIndex: this.state.revealIndex + 1,
        maxDisplacementRatio: displacementRatio,
        transientFrames: 1,
        sawOcclusion: false,
      };
      return null;
    }

    // Small jiggle / tilt (<35% displacement): stays SETTLED for the *same* revealIndex (zero double-count).
    // If sharp and clearer/lower glare than current best frame for this reveal, upgrade the stored crop in place.
    if (obs.sharpness >= this.minSharpness) {
      const candidate: CandidateFrame = {
        obs,
        score: scoreFrameQuality(obs.sharpness, obs.glareScore),
        centroid,
        width,
      };
      this.currentRevealWindow.push(candidate);
      if (candidate.score > this.state.bestFrameScore) {
        this.state = {
          ...this.state,
          bestFrameScore: candidate.score,
        };
        const updated = this.buildRevealFromWindow(this.state.revealIndex, this.currentRevealWindow);
        if (this.reveals.length > 0) {
          this.reveals[this.reveals.length - 1] = updated;
        }
      }
    }

    return null;
  }

  private handlePeeling(obs: FrameObservation): ExtractedCardReveal | null {
    if (this.state.tag !== 'PEELING') return null;

    if (!obs.polygon) {
      this.resetSettleWindow();
      this.state = {
        ...this.state,
        sawOcclusion: true,
        transientFrames: this.state.transientFrames + 1,
      };
      return null;
    }

    const centroid = polygonCentroid(obs.polygon);
    const width = polygonWidth(obs.polygon);

    if (obs.sharpness < this.minSharpness) {
      this.resetSettleWindow();
      this.state = {
        ...this.state,
        transientFrames: this.state.transientFrames + 1,
      };
      return null;
    }

    if (!this.windowAnchor) {
      this.windowAnchor = centroid;
      this.settleWindow = [
        { obs, score: scoreFrameQuality(obs.sharpness, obs.glareScore), centroid, width },
      ];
      this.state = {
        ...this.state,
        transientFrames: this.state.transientFrames + 1,
      };
      return null;
    }

    const drift = distance2D(centroid, this.windowAnchor);
    if (drift < this.maxCentroidDrift) {
      this.settleWindow.push({
        obs,
        score: scoreFrameQuality(obs.sharpness, obs.glareScore),
        centroid,
        width,
      });

      if (this.settleWindow.length >= this.settleFrameCount) {
        return this.commitSettledReveal(this.state.nextRevealIndex);
      }

      this.state = {
        ...this.state,
        transientFrames: this.state.transientFrames + 1,
      };
      return null;
    }

    // Still translating: slide settle anchor to current centroid
    this.windowAnchor = centroid;
    this.settleWindow = [
      { obs, score: scoreFrameQuality(obs.sharpness, obs.glareScore), centroid, width },
    ];
    this.state = {
      ...this.state,
      transientFrames: this.state.transientFrames + 1,
    };
    return null;
  }

  private commitSettledReveal(revealIndex: number): ExtractedCardReveal {
    const windowCopy = [...this.settleWindow];
    const reveal = this.buildRevealFromWindow(revealIndex, windowCopy);
    const bestCandidate = this.pickBestCandidate(windowCopy);

    this.reveals.push(reveal);
    this.currentRevealWindow = windowCopy;
    this.settledAnchorWidth = bestCandidate.width;
    this.state = {
      tag: 'SETTLED',
      revealIndex,
      anchorCentroid: bestCandidate.centroid,
      bestFrameScore: bestCandidate.score,
    };
    this.resetSettleWindow();
    return reveal;
  }

  private pickBestCandidate(windowFrames: CandidateFrame[]): CandidateFrame {
    return windowFrames.reduce((best, curr) => (curr.score > best.score ? curr : best));
  }

  private buildRevealFromWindow(
    revealIndex: number,
    windowFrames: CandidateFrame[]
  ): ExtractedCardReveal {
    const best = this.pickBestCandidate(windowFrames);
    const maxObservedGlare = windowFrames.reduce(
      (max, c) => Math.max(max, c.obs.glareScore),
      0
    );

    let secondaryGlareCropJpegBase64: string | undefined;
    if (maxObservedGlare >= this.glareThreshold && windowFrames.length > 1) {
      // Pick an alternate angle/frame distinct from the best frame (preferring another sharp frame with different glare/angle)
      const alternates = windowFrames.filter(
        (c) => c.obs.frameNumber !== best.obs.frameNumber && c.obs.cropJpegBase64 !== best.obs.cropJpegBase64
      );
      if (alternates.length > 0) {
        // Choose the sharpest alternate frame to pair with the best low-glare frame
        const bestAlt = alternates.reduce((a, b) => (b.obs.sharpness > a.obs.sharpness ? b : a));
        secondaryGlareCropJpegBase64 = bestAlt.obs.cropJpegBase64;
      }
    }

    return {
      revealIndex,
      timestampMs: best.obs.timestampMs,
      frameNumber: best.obs.frameNumber,
      polygon: best.obs.polygon!,
      primaryCropJpegBase64: best.obs.cropJpegBase64,
      secondaryGlareCropJpegBase64,
      glareScore: best.obs.glareScore,
      sharpnessScore: best.obs.sharpness,
    };
  }

  private resetSettleWindow(): void {
    this.windowAnchor = null;
    this.settleWindow = [];
  }
}
