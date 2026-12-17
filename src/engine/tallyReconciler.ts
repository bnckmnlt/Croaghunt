import type {
  CardFinish,
  ExpectedManifest,
  ExpectedManifestItem,
  ExtractedCardReveal,
  MissingManifestItem,
  RawCardIdentification,
  ReconciledCardReveal,
  TallyResult,
} from '../types/domain';

export interface UserAnnotationOverride {
  revealIndex: number;
  cardName: string;
  setCode?: string | null;
  collectorNumber?: string | null;
  finish: CardFinish;
  note?: string;
}

export const CONFIDENCE_UNIDENTIFIED_THRESHOLD = 0.55;

export function normalizeCardName(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCode(val: string | null | undefined): string {
  if (!val) return '';
  return val.trim().toUpperCase().replace(/^#/, '').replace(/^0+(?=\d)/, '');
}

export function formatFinishLabel(finish: CardFinish): string {
  switch (finish) {
    case 'FOIL':
      return 'Foil';
    case 'NON_FOIL':
      return 'Non-Foil';
    case 'REVERSE_HOLO':
      return 'Reverse Holo';
    case 'ANY':
      return 'Any Finish';
  }
}

export function formatPrintingLabel(
  setCode?: string | null,
  collectorNumber?: string | null,
  finish?: CardFinish
): string {
  const parts: string[] = [];
  if (setCode) parts.push(setCode.toUpperCase());
  else parts.push('Any Set');
  if (collectorNumber) parts.push(`#${collectorNumber}`);
  if (finish && finish !== 'ANY') parts.push(formatFinishLabel(finish));
  return parts.join(' ');
}

function isExactPrintingMatch(
  manifestItem: ExpectedManifestItem,
  detectedSetCode: string | null | undefined,
  detectedCollectorNumber: string | null | undefined,
  detectedFinish: CardFinish
): { exact: boolean; mismatchReasons: string[] } {
  const mismatchReasons: string[] = [];

  if (manifestItem.setCode && manifestItem.setCode.trim() !== '') {
    const expectedSet = normalizeCode(manifestItem.setCode);
    const actualSet = normalizeCode(detectedSetCode);
    if (!actualSet || expectedSet !== actualSet) {
      mismatchReasons.push('set');
    }
  }

  if (manifestItem.collectorNumber && manifestItem.collectorNumber.trim() !== '') {
    const expectedNum = normalizeCode(manifestItem.collectorNumber);
    const actualNum = normalizeCode(detectedCollectorNumber);
    if (!actualNum || expectedNum !== actualNum) {
      mismatchReasons.push('collectorNumber');
    }
  }

  if (manifestItem.finish !== 'ANY' && detectedFinish !== 'ANY') {
    if (manifestItem.finish !== detectedFinish) {
      mismatchReasons.push('finish');
    }
  } else if (manifestItem.finish !== 'ANY' && detectedFinish === 'ANY') {
    // Finish couldn't be confirmed; only flag if other fields don't satisfy
  }

  return { exact: mismatchReasons.length === 0, mismatchReasons };
}

/**
 * Pure deterministic TallyReconciler implementing SPEC.md Section 4 rules:
 * 1. Exact match (cardName + set/number/finish wildcards respected) with remaining qty > 0 -> Matched
 * 2. cardName matches an unsatisfied item, but set/collectorNumber/finish conflicts -> Variant Mismatch
 * 3. Validly identified card absent from Manifest or already fully satisfied -> Extra
 * 4. Confidence below threshold (or null detectedName) without User-Annotated override -> Unidentified
 * 5. Unsatisfied Manifest units at end -> Missing
 */
export function reconcileTally(
  manifest: ExpectedManifest,
  extractedReveals: ExtractedCardReveal[],
  identifications: RawCardIdentification[],
  userOverrides: Record<number, UserAnnotationOverride> = {}
): TallyResult {
  const idByReveal = new Map<number, RawCardIdentification>();
  for (const id of identifications) {
    idByReveal.set(id.revealIndex, id);
  }

  // Track remaining unsatisfied units per Manifest item
  const remainingQty = new Map<string, number>();
  for (const item of manifest.items) {
    remainingQty.set(item.id, Math.max(0, item.expectedQty));
  }

  const reconciledReveals: ReconciledCardReveal[] = [];

  const sortedReveals = [...extractedReveals].sort((a, b) => a.revealIndex - b.revealIndex);

  for (const reveal of sortedReveals) {
    const rawId = idByReveal.get(reveal.revealIndex);
    const override = userOverrides[reveal.revealIndex];

    const isUserAnnotated = Boolean(override);
    const detectedName = isUserAnnotated
      ? override.cardName
      : rawId?.detectedName ?? null;
    const detectedSetCode = isUserAnnotated
      ? override.setCode ?? null
      : rawId?.detectedSetCode ?? null;
    const detectedCollectorNumber = isUserAnnotated
      ? override.collectorNumber ?? null
      : rawId?.detectedCollectorNumber ?? null;
    const detectedFinish: CardFinish = isUserAnnotated
      ? override.finish
      : rawId?.detectedFinish ?? 'ANY';
    const confidence = isUserAnnotated ? 1.0 : rawId?.confidence ?? 0;

    // Rule 4: Unidentified (low confidence or unread name, unless User-Annotated)
    if (
      !isUserAnnotated &&
      (!detectedName ||
        normalizeCardName(detectedName) === '' ||
        confidence < CONFIDENCE_UNIDENTIFIED_THRESHOLD)
    ) {
      reconciledReveals.push({
        ...reveal,
        detectedName: detectedName,
        detectedSetCode,
        detectedCollectorNumber,
        detectedFinish,
        confidence,
        reasoning:
          rawId?.reasoning ??
          'Card could not be read reliably due to glare, motion, or occlusion.',
        modelUsed: rawId?.modelUsed ?? 'none',
        escalated: rawId?.escalated ?? false,
        catalogValidated: false,
        catalogMatchNote: rawId?.catalogMatchNote,
        outcome: 'Unidentified',
        discrepancyDetail: 'Awaiting Post-Count Review (retry alternate frame or annotate)',
        attribution: 'AI-Verified',
      });
      continue;
    }

    const normDetectedName = normalizeCardName(detectedName);
    const candidateItems = manifest.items.filter(
      (item) =>
        normalizeCardName(item.cardName) === normDetectedName &&
        (remainingQty.get(item.id) ?? 0) > 0
    );

    // Rule 1: Try exact printing match first across all unsatisfied items with the same cardName
    let exactMatchItem: ExpectedManifestItem | undefined;
    for (const item of candidateItems) {
      const check = isExactPrintingMatch(
        item,
        detectedSetCode,
        detectedCollectorNumber,
        detectedFinish
      );
      if (check.exact) {
        exactMatchItem = item;
        break;
      }
    }

    if (exactMatchItem) {
      remainingQty.set(exactMatchItem.id, (remainingQty.get(exactMatchItem.id) ?? 1) - 1);
      reconciledReveals.push({
        ...reveal,
        detectedName,
        detectedSetCode,
        detectedCollectorNumber,
        detectedFinish,
        confidence,
        reasoning: isUserAnnotated
          ? override.note || 'Manually assigned during Post-Count Review.'
          : rawId?.reasoning ?? 'Matched Expected Manifest item.',
        modelUsed: rawId?.modelUsed ?? 'manual',
        escalated: rawId?.escalated ?? false,
        catalogValidated: rawId?.catalogValidated ?? false,
        catalogMatchNote: rawId?.catalogMatchNote,
        matchedManifestItemId: exactMatchItem.id,
        outcome: 'Matched',
        attribution: isUserAnnotated ? 'User-Annotated' : 'AI-Verified',
        userOverrideNote: override?.note,
      });
      continue;
    }

    // Rule 2: Variant Mismatch (cardName matches an unsatisfied item, but set/collectorNumber/finish differs)
    if (candidateItems.length > 0) {
      const mismatchTarget = candidateItems[0];
      remainingQty.set(mismatchTarget.id, (remainingQty.get(mismatchTarget.id) ?? 1) - 1);

      const orderedDesc = formatPrintingLabel(
        mismatchTarget.setCode,
        mismatchTarget.collectorNumber,
        mismatchTarget.finish
      );
      const receivedDesc = formatPrintingLabel(
        detectedSetCode,
        detectedCollectorNumber,
        detectedFinish
      );

      reconciledReveals.push({
        ...reveal,
        detectedName,
        detectedSetCode,
        detectedCollectorNumber,
        detectedFinish,
        confidence,
        reasoning: isUserAnnotated
          ? override.note || 'Manually assigned during Post-Count Review.'
          : rawId?.reasoning ?? 'Card name matched, but printing/finish differs from ordered variant.',
        modelUsed: rawId?.modelUsed ?? 'manual',
        escalated: rawId?.escalated ?? false,
        catalogValidated: rawId?.catalogValidated ?? false,
        catalogMatchNote: rawId?.catalogMatchNote,
        matchedManifestItemId: mismatchTarget.id,
        outcome: 'Variant Mismatch',
        discrepancyDetail: `Ordered: ${orderedDesc} — Received: ${receivedDesc}`,
        attribution: isUserAnnotated ? 'User-Annotated' : 'AI-Verified',
        userOverrideNote: override?.note,
      });
      continue;
    }

    // Rule 3: Extra (absent from Expected Manifest or quantity already satisfied)
    const existedOnManifest = manifest.items.some(
      (item) => normalizeCardName(item.cardName) === normDetectedName
    );
    reconciledReveals.push({
      ...reveal,
      detectedName,
      detectedSetCode,
      detectedCollectorNumber,
      detectedFinish,
      confidence,
      reasoning: isUserAnnotated
        ? override.note || 'Manually assigned during Post-Count Review.'
        : rawId?.reasoning ?? 'Card exceeds expected quantity or is not on the Expected Manifest.',
      modelUsed: rawId?.modelUsed ?? 'manual',
      escalated: rawId?.escalated ?? false,
      catalogValidated: rawId?.catalogValidated ?? false,
      catalogMatchNote: rawId?.catalogMatchNote,
      outcome: 'Extra',
      discrepancyDetail: existedOnManifest
        ? 'Quantity exceeds Expected Manifest'
        : 'Not listed on Expected Manifest',
      attribution: isUserAnnotated ? 'User-Annotated' : 'AI-Verified',
      userOverrideNote: override?.note,
    });
  }

  // Rule 5: Unsatisfied manifest units -> Missing
  const missingItems: MissingManifestItem[] = [];
  let expectedTotal = 0;
  let missingRemaining = 0;

  for (const item of manifest.items) {
    expectedTotal += item.expectedQty;
    const rem = remainingQty.get(item.id) ?? 0;
    if (rem > 0) {
      missingRemaining += rem;
      missingItems.push({
        manifestItemId: item.id,
        cardName: item.cardName,
        setCode: item.setCode,
        collectorNumber: item.collectorNumber,
        finish: item.finish,
        expectedQty: item.expectedQty,
        satisfiedQty: item.expectedQty - rem,
        missingQty: rem,
      });
    }
  }

  let matched = 0;
  let variantMismatch = 0;
  let extra = 0;
  let unidentified = 0;

  for (const r of reconciledReveals) {
    if (r.outcome === 'Matched') matched++;
    else if (r.outcome === 'Variant Mismatch') variantMismatch++;
    else if (r.outcome === 'Extra') extra++;
    else if (r.outcome === 'Unidentified') unidentified++;
  }

  return {
    reveals: reconciledReveals,
    missingItems,
    counts: {
      expectedTotal,
      revealed: reconciledReveals.length,
      matched,
      variantMismatch,
      extra,
      unidentified,
      missingRemaining,
    },
  };
}

/**
 * Computes the running tally and shrinking Missing list up to a given playback timestampMs.
 * Used by the 1080p 70/30 canvas compositor for live right-hand telemetry playback.
 */
export function computeRunningTallyAtTime(
  manifest: ExpectedManifest,
  fullTally: TallyResult,
  currentTimestampMs: number
): TallyResult {
  const revealsSoFar = fullTally.reveals.filter((r) => r.timestampMs <= currentTimestampMs);

  const remainingQty = new Map<string, number>();
  for (const item of manifest.items) {
    remainingQty.set(item.id, Math.max(0, item.expectedQty));
  }

  let matched = 0;
  let variantMismatch = 0;
  let extra = 0;
  let unidentified = 0;

  for (const r of revealsSoFar) {
    if (r.outcome === 'Matched') {
      matched++;
      if (r.matchedManifestItemId) {
        remainingQty.set(
          r.matchedManifestItemId,
          Math.max(0, (remainingQty.get(r.matchedManifestItemId) ?? 0) - 1)
        );
      }
    } else if (r.outcome === 'Variant Mismatch') {
      variantMismatch++;
      if (r.matchedManifestItemId) {
        remainingQty.set(
          r.matchedManifestItemId,
          Math.max(0, (remainingQty.get(r.matchedManifestItemId) ?? 0) - 1)
        );
      }
    } else if (r.outcome === 'Extra') {
      extra++;
    } else if (r.outcome === 'Unidentified') {
      unidentified++;
    }
  }

  const missingItems: MissingManifestItem[] = [];
  let expectedTotal = 0;
  let missingRemaining = 0;

  for (const item of manifest.items) {
    expectedTotal += item.expectedQty;
    const rem = remainingQty.get(item.id) ?? 0;
    if (rem > 0) {
      missingRemaining += rem;
      missingItems.push({
        manifestItemId: item.id,
        cardName: item.cardName,
        setCode: item.setCode,
        collectorNumber: item.collectorNumber,
        finish: item.finish,
        expectedQty: item.expectedQty,
        satisfiedQty: item.expectedQty - rem,
        missingQty: rem,
      });
    }
  }

  return {
    reveals: revealsSoFar,
    missingItems,
    counts: {
      expectedTotal,
      revealed: revealsSoFar.length,
      matched,
      variantMismatch,
      extra,
      unidentified,
      missingRemaining,
    },
  };
}
