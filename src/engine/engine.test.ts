import test from 'node:test';
import assert from 'node:assert/strict';
import { PeelTrajectoryTracker, type FrameObservation } from './peelTrajectoryTracker';
import { reconcileTally, computeRunningTallyAtTime } from './tallyReconciler';
import type { CardPolygon, ExpectedManifest, RawCardIdentification } from '../types/domain';

function makeQuad(cx: number, cy: number, width = 0.28, height = 0.42): CardPolygon {
  const hw = width / 2;
  const hh = height / 2;
  return {
    corners: [
      { x: cx - hw, y: cy - hh },
      { x: cx + hw, y: cy - hh },
      { x: cx + hw, y: cy + hh },
      { x: cx - hw, y: cy + hh },
    ],
  };
}

function makeFrame(
  frameNumber: number,
  cx: number | null,
  sharpness = 48,
  glareScore = 0.08,
  cropTag = `crop-${frameNumber}`
): FrameObservation {
  return {
    frameNumber,
    timestampMs: Math.round((frameNumber / 30) * 1000),
    polygon: cx === null ? null : makeQuad(cx, 0.5),
    sharpness,
    glareScore,
    cropJpegBase64: cropTag,
  };
}

test('Seam 1A: Four consecutive identical duplicate cards peeled cleanly emit exactly 4 reveals', () => {
  const tracker = new PeelTrajectoryTracker();
  let frame = 1;

  for (let card = 1; card <= 4; card++) {
    // 6 settled frames at stack center (identical crop tag simulating 4x Lightning Bolt)
    for (let s = 0; s < 6; s++) {
      tracker.step(makeFrame(frame++, 0.5, 50, 0.05, 'identical-lightning-bolt'));
    }
    // Physical peel departure: card translates >35% of card width (0.28 * 0.35 = 0.098 -> move by 0.16)
    if (card < 4) {
      tracker.step(makeFrame(frame++, 0.66, 22, 0.12, 'peeling-frame'));
      tracker.step(makeFrame(frame++, null, 0, 0, 'hand-occlusion'));
    }
  }

  const reveals = tracker.getReveals();
  assert.equal(reveals.length, 4);
  assert.deepEqual(
    reveals.map((r) => r.revealIndex),
    [1, 2, 3, 4]
  );
});

test('Seam 1B: Thumb jiggle / 20% tilt without peel-off emits exactly 1 reveal (zero double-count)', () => {
  const tracker = new PeelTrajectoryTracker();
  let frame = 1;

  // Settle card 1 (6 frames at cx = 0.50)
  for (let i = 0; i < 6; i++) {
    tracker.step(makeFrame(frame++, 0.5, 45, 0.1, `card1-f${i}`));
  }

  // Thumb jiggle: 20% of card width (0.28 * 0.20 = 0.056) -> below 35% threshold
  tracker.step(makeFrame(frame++, 0.556, 40, 0.12, 'jiggle-right'));
  tracker.step(makeFrame(frame++, 0.46, 42, 0.11, 'jiggle-left'));
  // Return to stack center for 8 more frames
  for (let i = 0; i < 8; i++) {
    tracker.step(makeFrame(frame++, 0.5, 46, 0.1, `card1-return-${i}`));
  }

  const reveals = tracker.getReveals();
  assert.equal(reveals.length, 1);
  assert.equal(reveals[0].revealIndex, 1);
});

test('Seam 1C: High specular glare on frames 1-3 followed by tilted low-glare frame 4 selects frame 4 and attaches secondary glare crop', () => {
  const tracker = new PeelTrajectoryTracker({ glareThreshold: 0.35 });

  // Frames 1-3: high glare (0.72)
  tracker.step(makeFrame(1, 0.5, 46, 0.72, 'glare-frame-1'));
  tracker.step(makeFrame(2, 0.502, 48, 0.68, 'glare-frame-2'));
  tracker.step(makeFrame(3, 0.499, 44, 0.75, 'glare-frame-3'));
  // Frame 4: tilted slightly (<3% drift), crisp and low glare
  tracker.step(makeFrame(4, 0.506, 56, 0.06, 'clean-tilted-frame-4'));
  // Frames 5-6: moderate glare / slightly lower sharpness
  tracker.step(makeFrame(5, 0.504, 42, 0.25, 'frame-5'));
  tracker.step(makeFrame(6, 0.501, 41, 0.22, 'frame-6'));

  const reveals = tracker.getReveals();
  assert.equal(reveals.length, 1);
  assert.equal(reveals[0].frameNumber, 4);
  assert.equal(reveals[0].primaryCropJpegBase64, 'clean-tilted-frame-4');
  assert.ok(
    reveals[0].secondaryGlareCropJpegBase64 &&
      reveals[0].secondaryGlareCropJpegBase64 !== 'clean-tilted-frame-4',
    'Expected secondary angle crop to be attached when glare threshold was exceeded'
  );
});

test('Seam 1D: TallyReconciler classifies Matched, Variant Mismatch, Extra, Unidentified -> User-Annotated, and Missing accurately', () => {
  const manifest: ExpectedManifest = {
    game: 'MTG',
    deduplicatedRowCount: 0,
    locked: true,
    items: [
      {
        id: 'm1',
        cardName: 'Lightning Bolt',
        setCode: undefined, // wildcard set
        finish: 'ANY',
        expectedQty: 2,
        qtyWasImplicit: false,
      },
      {
        id: 'm2',
        cardName: 'Sheoldred, the Apocalypse',
        setCode: 'DMU',
        collectorNumber: '107',
        finish: 'FOIL',
        expectedQty: 1,
        qtyWasImplicit: true,
      },
      {
        id: 'm3',
        cardName: 'The One Ring',
        setCode: 'LTR',
        collectorNumber: '246',
        finish: 'NON_FOIL',
        expectedQty: 1,
        qtyWasImplicit: false,
      },
      {
        id: 'm4',
        cardName: 'Orcish Bowmasters',
        setCode: 'LTR',
        collectorNumber: '103',
        finish: 'NON_FOIL',
        expectedQty: 1,
        qtyWasImplicit: false,
      },
    ],
  };

  const reveals = [1, 2, 3, 4, 5, 6].map((idx) => ({
    revealIndex: idx,
    timestampMs: idx * 1500,
    frameNumber: idx * 45,
    polygon: makeQuad(0.5, 0.5),
    primaryCropJpegBase64: `crop-${idx}`,
    glareScore: 0.1,
  }));

  const rawIds: RawCardIdentification[] = [
    // 1 & 2: Two copies of Lightning Bolt (wildcard set) -> Matched
    {
      revealIndex: 1,
      detectedName: 'Lightning Bolt',
      detectedSetCode: '2X2',
      detectedCollectorNumber: '117',
      detectedFinish: 'NON_FOIL',
      confidence: 0.96,
      reasoning: 'Exact match',
      modelUsed: 'gemini-2.5-flash-lite',
      escalated: false,
      catalogValidated: true,
    },
    {
      revealIndex: 2,
      detectedName: 'Lightning Bolt',
      detectedSetCode: 'M11',
      detectedCollectorNumber: '149',
      detectedFinish: 'FOIL',
      confidence: 0.94,
      reasoning: 'Exact match',
      modelUsed: 'gemini-2.5-flash-lite',
      escalated: false,
      catalogValidated: true,
    },
    // 3: Third Lightning Bolt (over expected qty 2) -> Extra
    {
      revealIndex: 3,
      detectedName: 'Lightning Bolt',
      detectedSetCode: 'M11',
      detectedCollectorNumber: '149',
      detectedFinish: 'NON_FOIL',
      confidence: 0.95,
      reasoning: 'Extra copy',
      modelUsed: 'gemini-2.5-flash-lite',
      escalated: false,
      catalogValidated: true,
    },
    // 4: Sheoldred Non-Foil instead of Foil -> Variant Mismatch
    {
      revealIndex: 4,
      detectedName: 'Sheoldred, the Apocalypse',
      detectedSetCode: 'DMU',
      detectedCollectorNumber: '107',
      detectedFinish: 'NON_FOIL',
      confidence: 0.91,
      reasoning: 'Foil finish missing',
      modelUsed: 'gemini-2.5-flash',
      escalated: true,
      catalogValidated: true,
    },
    // 5: Unlisted card -> Extra
    {
      revealIndex: 5,
      detectedName: 'Sol Ring',
      detectedSetCode: 'CMM',
      detectedCollectorNumber: '410',
      detectedFinish: 'NON_FOIL',
      confidence: 0.93,
      reasoning: 'Not on manifest',
      modelUsed: 'gemini-2.5-flash-lite',
      escalated: false,
      catalogValidated: true,
    },
    // 6: Low confidence glare -> Unidentified
    {
      revealIndex: 6,
      detectedName: null,
      detectedFinish: 'ANY',
      confidence: 0.31,
      reasoning: 'Heavy sleeve glare',
      modelUsed: 'gemini-2.5-flash',
      escalated: true,
      catalogValidated: false,
    },
  ];

  // Before Post-Count Review override
  const initialTally = reconcileTally(manifest, reveals, rawIds);
  assert.equal(initialTally.counts.expectedTotal, 5);
  assert.equal(initialTally.counts.matched, 2);
  assert.equal(initialTally.counts.variantMismatch, 1);
  assert.equal(initialTally.counts.extra, 2);
  assert.equal(initialTally.counts.unidentified, 1);
  assert.equal(initialTally.counts.missingRemaining, 2); // The One Ring + Orcish Bowmasters
  assert.equal(initialTally.reveals[3].outcome, 'Variant Mismatch');
  assert.match(initialTally.reveals[3].discrepancyDetail ?? '', /Ordered: DMU #107 Foil/);
  assert.match(initialTally.reveals[3].discrepancyDetail ?? '', /Received: DMU #107 Non-Foil/);
  assert.equal(initialTally.reveals[5].outcome, 'Unidentified');

  // Promote Unidentified card #6 during Post-Count Review to Orcish Bowmasters -> User-Annotated & Matched!
  const reviewedTally = reconcileTally(manifest, reveals, rawIds, {
    6: {
      revealIndex: 6,
      cardName: 'Orcish Bowmasters',
      setCode: 'LTR',
      collectorNumber: '103',
      finish: 'NON_FOIL',
      note: 'Confirmed from alternate low-glare frame',
    },
  });

  assert.equal(reviewedTally.counts.matched, 3);
  assert.equal(reviewedTally.counts.unidentified, 0);
  assert.equal(reviewedTally.counts.missingRemaining, 1);
  assert.equal(reviewedTally.missingItems[0].cardName, 'The One Ring');
  assert.equal(reviewedTally.reveals[5].outcome, 'Matched');
  assert.equal(reviewedTally.reveals[5].attribution, 'User-Annotated');
  assert.equal(reviewedTally.reveals[0].attribution, 'AI-Verified');

  // Verify live shrinking missing list mid-playback (at t = 3000ms -> only reveals 1 & 2 visible)
  const midTally = computeRunningTallyAtTime(manifest, reviewedTally, 3000);
  assert.equal(midTally.counts.revealed, 2);
  assert.equal(midTally.counts.matched, 2);
  assert.equal(midTally.counts.missingRemaining, 3);
});

test('Seam 1E: Peel-Trajectory Sensitivity presets differentiate subtle 30% peels vs strict hand-shake filtering', async () => {
  const { resolvePeelSensitivityConfig } = await import('./peelTrajectoryTracker');

  const sensitiveTracker = new PeelTrajectoryTracker(resolvePeelSensitivityConfig('sensitive'));
  const strictTracker = new PeelTrajectoryTracker(resolvePeelSensitivityConfig('strict'));

  // Settle card 1 (5 frames at cx = 0.50)
  for (let f = 1; f <= 5; f++) {
    sensitiveTracker.step(makeFrame(f, 0.5, 48, 0.05, `c1-${f}`));
    strictTracker.step(makeFrame(f, 0.5, 48, 0.05, `c1-${f}`));
  }

  // Subtle 30% card-width peel motion (0.28 * 0.30 = 0.084 -> cx = 0.585), then settle card 2 for 5 frames
  sensitiveTracker.step(makeFrame(6, 0.59, 25, 0.1, 'subtle-peel'));
  strictTracker.step(makeFrame(6, 0.59, 25, 0.1, 'subtle-peel'));

  for (let f = 7; f <= 12; f++) {
    sensitiveTracker.step(makeFrame(f, 0.5, 48, 0.05, `c2-${f}`));
    strictTracker.step(makeFrame(f, 0.5, 48, 0.05, `c2-${f}`));
  }

  assert.equal(sensitiveTracker.getReveals().length, 2);
  assert.equal(strictTracker.getReveals().length, 1);
});

