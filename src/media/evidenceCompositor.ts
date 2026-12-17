import type {
  CardPolygon,
  ExpectedManifest,
  ProvenanceTier,
  ReconciledCardReveal,
  SessionPhase,
  TallyResult,
  VerificationCertificate,
} from '../types/domain';
import {
  computeRunningTallyAtTime,
  formatFinishLabel,
  formatPrintingLabel,
} from '../engine/tallyReconciler';

export function formatTimestampMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatElapsedClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function outcomeColorHex(outcome: ReconciledCardReveal['outcome']): string {
  switch (outcome) {
    case 'Matched':
      return '#22c55e';
    case 'Variant Mismatch':
    case 'Unidentified':
      return '#f59e0b';
    case 'Extra':
      return '#3b82f6';
  }
}

export interface CompositorFrameContext {
  sourceMedia: CanvasImageSource | null;
  sourceWidth: number;
  sourceHeight: number;
  currentTimeMs: number;
  durationMs: number;
  fps: number;
  countPhaseStartMs: number;
  provenance: ProvenanceTier;
  hasUnboxingPhase: boolean;
  isTrialVerification: boolean;
  privacyPostUnboxingBlurAndMute: boolean;
  manifest: ExpectedManifest;
  fullTally: TallyResult;
  orderSourceImage?: HTMLImageElement | null;
  cropImageCache: Map<number, HTMLImageElement>;
}

/**
 * Draws one exact 1920x1080 70/30 forensic Evidence Bundle frame:
 * - Left 70% (1344x1080): Unobscured raw video letterboxed (zero cropping), opening 3s Order Source slate,
 *   thin 3px outer-edge color-coded polygon, optional post-Unboxing label blur.
 * - Right 30% (576x1080): High-contrast dark slate telemetry panel with unbroken frame counter,
 *   elapsed timer, Provenance/Phase labels, active buyer camera crop + magnified bottom collector-number
 *   inset, Attribution badge, running tally grid, shrinking Missing list, and pinned discrepancy timestamps.
 */
export function draw1080pTelemetryFrame(
  ctx: CanvasRenderingContext2D,
  frame: CompositorFrameContext
): void {
  const W = 1920;
  const H = 1080;
  const LEFT_W = 1344; // Exact 70%
  const RIGHT_X = 1344;
  const RIGHT_W = 576; // Exact 30%

  const running = computeRunningTallyAtTime(
    frame.manifest,
    frame.fullTally,
    frame.currentTimeMs
  );

  let phase: SessionPhase = 'COUNTING';
  if (frame.hasUnboxingPhase && frame.currentTimeMs < frame.countPhaseStartMs) {
    phase = 'UNBOXING';
  } else if (frame.currentTimeMs >= Math.max(frame.durationMs - 400, frame.countPhaseStartMs + 500) && frame.durationMs > 0) {
    phase = 'SUMMARY';
  }

  const activeReveal: ReconciledCardReveal | null =
    running.reveals.length > 0 ? running.reveals[running.reveals.length - 1] : null;

  // 1. Background canvas
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, W, H);

  // 2. Left 70%: Raw Video letterboxed without cropping any part of camera frame
  let drawX = 0;
  let drawY = 0;
  let drawW = LEFT_W;
  let drawH = H;

  if (frame.sourceMedia && frame.sourceWidth > 0 && frame.sourceHeight > 0) {
    const srcAspect = frame.sourceWidth / frame.sourceHeight;
    const dstAspect = LEFT_W / H;
    if (srcAspect > dstAspect) {
      drawW = LEFT_W;
      drawH = Math.round(LEFT_W / srcAspect);
      drawX = 0;
      drawY = Math.round((H - drawH) / 2);
    } else {
      drawH = H;
      drawW = Math.round(H * srcAspect);
      drawX = Math.round((LEFT_W - drawW) / 2);
      drawY = 0;
    }
    ctx.drawImage(frame.sourceMedia, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, LEFT_W, H);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Raw Video Frame Viewport (1344 × 1080)', 420, 540);
  }

  // Optional Post-Unboxing Shipping Label Blur privacy guard
  if (
    frame.privacyPostUnboxingBlurAndMute &&
    frame.currentTimeMs >= frame.countPhaseStartMs &&
    frame.hasUnboxingPhase
  ) {
    ctx.save();
    const rx = drawX + Math.round(drawW * 0.04);
    const ry = drawY + Math.round(drawH * 0.04);
    const rw = Math.round(drawW * 0.28);
    const rh = Math.round(drawH * 0.14);
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText('LABEL REGION BLURRED (POST-UNBOXING)', rx + 14, ry + rh / 2 + 6);
    ctx.restore();
  }

  // Opening 3-second Order Source corner reference slate (left-top, unobtrusive)
  if (frame.currentTimeMs <= 3000) {
    ctx.save();
    const sx = 24;
    const sy = 24;
    const sw = 300;
    const sh = 178;
    ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('ORDER SOURCE REFERENCE', sx + 14, sy + 26);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(
      `${frame.manifest.game}  |  ${frame.manifest.items.length} line items  |  ${frame.fullTally.counts.expectedTotal} cards`,
      sx + 14,
      sy + 48
    );
    if (frame.orderSourceImage && frame.orderSourceImage.complete) {
      ctx.drawImage(frame.orderSourceImage, sx + 14, sy + 58, sw - 28, sh - 70);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx + 14, sy + 60, sw - 28, sh - 74);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      frame.manifest.items.slice(0, 4).forEach((item, idx) => {
        ctx.fillText(
          `${item.expectedQty}x ${item.cardName.slice(0, 22)}`,
          sx + 22,
          sy + 82 + idx * 20
        );
      });
    }
    ctx.restore();
  }

  // Thin 3px outer-edge polygon around active card during Count Phase (strictly outer edges, never covering card text)
  if (
    activeReveal &&
    frame.currentTimeMs >= frame.countPhaseStartMs &&
    Math.abs(frame.currentTimeMs - activeReveal.timestampMs) <= 2200
  ) {
    drawOuterCardPolygon(
      ctx,
      activeReveal.polygon,
      drawX,
      drawY,
      drawW,
      drawH,
      outcomeColorHex(activeReveal.outcome),
      `#${activeReveal.revealIndex} ${activeReveal.outcome.toUpperCase()}`
    );
  }

  // Subtle trial verification watermark if generated on complimentary starter credit
  if (frame.isTrialVerification) {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(24, H - 54, 240, 32);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('TRIAL VERIFICATION', 40, H - 33);
    ctx.restore();
  }

  // 3. Right 30%: High-Contrast Forensic Telemetry Panel (576x1080)
  ctx.fillStyle = '#0D1322';
  ctx.fillRect(RIGHT_X, 0, RIGHT_W, H);
  ctx.fillStyle = '#222D47';
  ctx.fillRect(RIGHT_X, 0, 2, H);

  const px = RIGHT_X + 28;
  const pw = RIGHT_W - 56;
  let y = 34;

  // Top Integrity Bar: Wordmark, Provenance, Phase, Frame Counter, Elapsed Timer
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CROAG', px, y + 6);
  const croagW = ctx.measureText('CROAG').width;
  ctx.fillStyle = '#F5B82E';
  ctx.fillText('HUNT', px + croagW, y + 6);

  ctx.fillStyle = frame.provenance === 'Live-Captured' ? '#668EFF' : '#CBD5E1';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(frame.provenance.toUpperCase(), px + 198, y + 4);

  const phaseText = phase === 'SUMMARY' ? 'FINAL SUMMARY' : phase;
  ctx.fillStyle = phase === 'UNBOXING' ? '#668EFF' : phase === 'COUNTING' ? '#22C55E' : '#F5B82E';
  ctx.font = '700 14px "JetBrains Mono", monospace';
  const phaseWidth = ctx.measureText(phaseText).width;
  ctx.fillText(phaseText, RIGHT_X + RIGHT_W - 28 - phaseWidth, y + 4);

  y += 28;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(px, y, pw, 1);
  y += 26;

  // Unbroken Frame Counter & Elapsed Clock
  const frameNum = Math.max(1, Math.round((frame.currentTimeMs / 1000) * frame.fps));
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('FRAME', px, y);
  ctx.fillText('ELAPSED', px + 200, y);
  ctx.fillText('UNBOXING', px + 390, y);

  y += 28;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(`Frame ${String(frameNum).padStart(6, '0')}`, px, y);
  ctx.fillText(formatElapsedClock(frame.currentTimeMs), px + 200, y);
  ctx.fillStyle = frame.hasUnboxingPhase ? '#22c55e' : '#f59e0b';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText(frame.hasUnboxingPhase ? 'INCLUDED' : 'COUNT-ONLY', px + 390, y - 2);

  y += 24;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(px, y, pw, 1);
  y += 24;

  // Active Card Spotlight (Buyer's own camera crop + magnified bottom-corner collector-number inset)
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('ACTIVE CARD SPOTLIGHT (BUYER CAMERA CROP)', px, y);
  y += 14;

  const spotH = 290;
  ctx.fillStyle = '#111a2e';
  ctx.fillRect(px, y, pw, spotH);
  ctx.strokeStyle = activeReveal ? outcomeColorHex(activeReveal.outcome) : '#1e293b';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, y, pw, spotH);

  if (activeReveal) {
    const cropImg = frame.cropImageCache.get(activeReveal.revealIndex);
    const cropX = px + 14;
    const cropY = y + 14;
    const cropW = 165;
    const cropH = 220;

    if (cropImg && cropImg.complete && cropImg.naturalWidth > 0) {
      ctx.drawImage(cropImg, cropX, cropY, cropW, cropH);

      // Magnified bottom-corner collector-number inset (bottom-left 45% width x 20% height)
      const insetX = px + 194;
      const insetY = y + 174;
      const insetW = pw - 208;
      const insetH = 60;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(insetX, insetY, insetW, insetH);
      ctx.drawImage(
        cropImg,
        0,
        cropImg.naturalHeight * 0.78,
        cropImg.naturalWidth * 0.68,
        cropImg.naturalHeight * 0.2,
        insetX + 2,
        insetY + 2,
        insetW - 4,
        insetH - 4
      );
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(insetX, insetY, insetW, insetH);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText('COLLECTOR CORNER ZOOM', insetX, insetY - 6);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cropX, cropY, cropW, cropH);
    }

    // Metadata beside camera crop
    const tx = px + 194;
    ctx.fillStyle = outcomeColorHex(activeReveal.outcome);
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(
      `#${activeReveal.revealIndex}  ${activeReveal.outcome.toUpperCase()}`,
      tx,
      y + 34
    );

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    const displayName = activeReveal.detectedName || 'Unidentified Card';
    ctx.fillText(displayName.slice(0, 24), tx, y + 66);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(
      formatPrintingLabel(
        activeReveal.detectedSetCode,
        activeReveal.detectedCollectorNumber,
        activeReveal.detectedFinish
      ),
      tx,
      y + 96
    );

    ctx.fillStyle = activeReveal.attribution === 'AI-Verified' ? '#38bdf8' : '#f59e0b';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(
      `${activeReveal.attribution.toUpperCase()}  (${Math.round(activeReveal.confidence * 100)}%)`,
      tx,
      y + 124
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(`@${formatTimestampMMSS(activeReveal.timestampMs)}`, tx, y + 148);

    // Bottom status banner inside spotlight
    ctx.fillStyle = '#090d16';
    ctx.fillRect(px + 1, y + spotH - 42, pw - 2, 41);
    ctx.fillStyle = outcomeColorHex(activeReveal.outcome);
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const bannerMsg =
      activeReveal.discrepancyDetail ||
      `Satisfies Expected Manifest (${activeReveal.detectedName ?? 'Pending'})`;
    ctx.fillText(bannerMsg.slice(0, 56), px + 14, y + spotH - 16);
  } else {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      phase === 'UNBOXING' ? 'Unboxing Phase in Progress' : 'Count Phase Ready',
      px + 24,
      y + 126
    );
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 15px "DM Sans", sans-serif';
    ctx.fillText(
      phase === 'UNBOXING'
        ? 'Capturing sealed mailer & shipping label locally.'
        : 'Awaiting first settled card reveal on the Card Stack.',
      px + 24,
      y + 156
    );
  }

  y += spotH + 22;

  // Running Tally Grid (6 canonical metrics)
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText(
    `RUNNING TALLY (EXPECTED: ${running.counts.expectedTotal})`,
    px,
    y
  );
  y += 12;

  const stats: Array<{ label: string; value: number; color: string }> = [
    { label: 'Revealed', value: running.counts.revealed, color: '#e2e8f0' },
    { label: 'Matched', value: running.counts.matched, color: '#22c55e' },
    { label: 'Missing', value: running.counts.missingRemaining, color: '#ef4444' },
    { label: 'Mismatch', value: running.counts.variantMismatch, color: '#f59e0b' },
    { label: 'Extra', value: running.counts.extra, color: '#3b82f6' },
    { label: 'Unidentified', value: running.counts.unidentified, color: '#f59e0b' },
  ];

  const colW = Math.floor((pw - 16) / 3);
  const cellH = 66;
  stats.forEach((st, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const cx = px + col * (colW + 8);
    const cy = y + row * (cellH + 8);
    ctx.fillStyle = '#111a2e';
    ctx.fillRect(cx, cy, colW, cellH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx, cy, colW, cellH);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "DM Sans", sans-serif';
    ctx.fillText(st.label, cx + 12, cy + 22);
    ctx.fillStyle = st.color;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(String(st.value), cx + 12, cy + 52);
  });

  y += cellH * 2 + 28;

  // Live Shrinking Missing List + Pinned Discrepancy Timestamps
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText(`SHRINKING MISSING LIST (${running.counts.missingRemaining})`, px, y);
  y += 16;

  if (running.missingItems.length === 0) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '600 15px "DM Sans", sans-serif';
    ctx.fillText('All Expected Manifest items accounted for.', px, y + 16);
    y += 32;
  } else {
    running.missingItems.slice(0, 5).forEach((m) => {
      ctx.fillStyle = '#141d31';
      ctx.fillRect(px, y, pw, 34);
      ctx.fillStyle = '#ef4444';
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.fillText(`${m.missingQty}x`, px + 10, y + 22);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 14px "DM Sans", sans-serif';
      ctx.fillText(m.cardName.slice(0, 28), px + 44, y + 22);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12px "JetBrains Mono", monospace';
      const pr = formatPrintingLabel(m.setCode, m.collectorNumber, m.finish);
      const prW = ctx.measureText(pr).width;
      ctx.fillText(pr, px + pw - 10 - prW, y + 22);
      y += 40;
    });
  }

  y += 14;
  const anomalies = running.reveals.filter(
    (r) =>
      r.outcome === 'Variant Mismatch' ||
      r.outcome === 'Extra' ||
      r.outcome === 'Unidentified'
  );
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText(`DISCREPANCY TIMESTAMPS (${anomalies.length})`, px, y);
  y += 16;

  if (anomalies.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 14px "DM Sans", sans-serif';
    ctx.fillText('No discrepancies logged so far.', px, y + 14);
  } else {
    anomalies.slice(0, 4).forEach((a) => {
      if (y > H - 44) return;
      ctx.fillStyle = '#141d31';
      ctx.fillRect(px, y, pw, 38);
      ctx.fillStyle = outcomeColorHex(a.outcome);
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText(`[${formatTimestampMMSS(a.timestampMs)}]`, px + 10, y + 23);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.fillText(
        `${a.outcome}: ${(a.detectedName ?? 'Unidentified').slice(0, 26)}`,
        px + 84,
        y + 23
      );
      y += 44;
    });
  }
}

function drawOuterCardPolygon(
  ctx: CanvasRenderingContext2D,
  polygon: CardPolygon,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  color: string,
  label: string
): void {
  const pts = polygon.corners.map((c) => ({
    x: drawX + c.x * drawW,
    y: drawY + c.y * drawH,
  }));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.closePath();
  ctx.stroke();

  // Outer label strictly above top edge so card text is never covered
  const lx = pts[0].x;
  const ly = Math.max(26, pts[0].y - 10);
  ctx.font = '700 15px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
  ctx.fillRect(lx, ly - 22, tw + 16, 26);
  ctx.fillStyle = color;
  ctx.fillText(label, lx + 8, ly - 4);
  ctx.restore();
}

/**
 * Generates the single-page high-contrast Discrepancy Summary PNG (1400x1800)
 * suitable for TCGplayer, Cardmarket, PayPal, and Discord image-only dispute channels.
 */
export async function renderDiscrepancySummaryPng(params: {
  manifest: ExpectedManifest;
  tally: TallyResult;
  certificate: VerificationCertificate;
  unboxingLabelSnapshotUrl?: string;
}): Promise<{ blob: Blob; dataUrl: string }> {
  const W = 1400;
  const H = 1800;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0A0E19';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#111728';
  ctx.fillRect(0, 0, W, 156);
  ctx.fillStyle = '#222D47';
  ctx.fillRect(0, 155, W, 2);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CROAGHUNT — DISCREPANCY SUMMARY', 56, 68);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(
    `Session ${params.certificate.payload.sessionId}   |   ${params.certificate.payload.provenance}   |   ${params.certificate.payload.certifiedAtUtc}`,
    56,
    108
  );
  ctx.fillStyle = params.certificate.payload.hasUnboxingPhase ? '#22c55e' : '#f59e0b';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(
    params.certificate.payload.hasUnboxingPhase
      ? 'UNBROKEN UNBOXING PHASE INCLUDED'
      : 'COUNT-ONLY SESSION (LOWER EVIDENTIARY WEIGHT)',
    56,
    136
  );

  // Summary KPI Row
  let y = 192;
  const kpis = [
    { label: 'Expected', val: params.tally.counts.expectedTotal, color: '#f8fafc' },
    { label: 'Matched', val: params.tally.counts.matched, color: '#22c55e' },
    { label: 'Missing', val: params.tally.counts.missingRemaining, color: '#ef4444' },
    { label: 'Variant Mismatch', val: params.tally.counts.variantMismatch, color: '#f59e0b' },
    { label: 'Extra', val: params.tally.counts.extra, color: '#3b82f6' },
    { label: 'Unidentified', val: params.tally.counts.unidentified, color: '#f59e0b' },
  ];
  const kw = Math.floor((W - 112 - 5 * 16) / 6);
  kpis.forEach((k, i) => {
    const kx = 56 + i * (kw + 16);
    ctx.fillStyle = '#111a2e';
    ctx.fillRect(kx, y, kw, 96);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(kx, y, kw, 96);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "DM Sans", sans-serif';
    ctx.fillText(k.label, kx + 16, y + 32);
    ctx.fillStyle = k.color;
    ctx.font = '700 36px "JetBrains Mono", monospace';
    ctx.fillText(String(k.val), kx + 16, y + 78);
  });

  y += 132;

  // Missing Table (left) + Unboxing Package Label Snapshot (right)
  const leftW = 840;
  const rightX = 56 + leftW + 32;
  const rightW = W - rightX - 56;

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Missing Items (${params.tally.counts.missingRemaining})`, 56, y);
  ctx.fillText('Unboxing Phase Package Snapshot', rightX, y);
  y += 18;

  // Missing table box
  ctx.fillStyle = '#111a2e';
  ctx.fillRect(56, y, leftW, 280);
  ctx.strokeStyle = '#1e293b';
  ctx.strokeRect(56, y, leftW, 280);

  if (params.tally.missingItems.length === 0) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '600 18px "DM Sans", sans-serif';
    ctx.fillText('No Missing cards on Expected Manifest.', 80, y + 54);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('QTY', 76, y + 32);
    ctx.fillText('CARD NAME', 148, y + 32);
    ctx.fillText('ORDERED PRINTING', 560, y + 32);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(56, y + 44, leftW, 1);

    params.tally.missingItems.slice(0, 6).forEach((m, idx) => {
      const ry = y + 78 + idx * 36;
      ctx.fillStyle = '#ef4444';
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillText(`${m.missingQty}x`, 76, ry);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 16px "DM Sans", sans-serif';
      ctx.fillText(m.cardName.slice(0, 34), 148, ry);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(formatPrintingLabel(m.setCode, m.collectorNumber, m.finish), 560, ry);
    });
  }

  // Unboxing label snapshot box
  ctx.fillStyle = '#111a2e';
  ctx.fillRect(rightX, y, rightW, 280);
  ctx.strokeStyle = '#1e293b';
  ctx.strokeRect(rightX, y, rightW, 280);

  if (params.unboxingLabelSnapshotUrl) {
    try {
      const img = await loadImage(params.unboxingLabelSnapshotUrl);
      ctx.drawImage(img, rightX + 10, y + 10, rightW - 20, 260);
    } catch {
      ctx.fillStyle = '#64748b';
      ctx.font = '500 15px "DM Sans", sans-serif';
      ctx.fillText('Unboxing snapshot captured locally.', rightX + 24, y + 140);
    }
  } else {
    ctx.fillStyle = '#64748b';
    ctx.font = '500 15px "DM Sans", sans-serif';
    ctx.fillText('No Unboxing Phase frame recorded.', rightX + 24, y + 140);
  }

  y += 324;

  // Discrepancy Camera Crops (Buyer's own camera crops — strictly zero stock art)
  const discrepancyReveals = params.tally.reveals.filter(
    (r) => r.outcome !== 'Matched'
  );
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Variant Mismatch, Extra & Unidentified Camera Crops (${discrepancyReveals.length})`,
    56,
    y
  );
  y += 20;

  if (discrepancyReveals.length === 0) {
    ctx.fillStyle = '#111a2e';
    ctx.fillRect(56, y, W - 112, 120);
    ctx.fillStyle = '#22c55e';
    ctx.font = '600 18px "DM Sans", sans-serif';
    ctx.fillText('Zero Variant Mismatch, Extra, or Unidentified reveals in this Verification Session.', 82, y + 66);
    y += 156;
  } else {
    const cardW = 410;
    const cardH = 520;
    const gap = 29;
    const shown = discrepancyReveals.slice(0, 3);
    for (let i = 0; i < shown.length; i++) {
      const rev = shown[i];
      const cx = 56 + i * (cardW + gap);
      ctx.fillStyle = '#111a2e';
      ctx.fillRect(cx, y, cardW, cardH);
      ctx.strokeStyle = outcomeColorHex(rev.outcome);
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, y, cardW, cardH);

      try {
        const cropImg = await loadImage(rev.primaryCropJpegBase64);
        ctx.drawImage(cropImg, cx + 18, y + 18, 220, 294);
      } catch {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx + 18, y + 18, 220, 294);
      }

      ctx.fillStyle = outcomeColorHex(rev.outcome);
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(
        `${rev.outcome.toUpperCase()}  [${formatTimestampMMSS(rev.timestampMs)}]`,
        cx + 18,
        y + 344
      );
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText((rev.detectedName || 'Unidentified Card').slice(0, 28), cx + 18, y + 378);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 14px "JetBrains Mono", monospace';
      ctx.fillText(
        `${formatPrintingLabel(rev.detectedSetCode, rev.detectedCollectorNumber, rev.detectedFinish)}`,
        cx + 18,
        y + 408
      );
      ctx.fillStyle = rev.attribution === 'AI-Verified' ? '#38bdf8' : '#f59e0b';
      ctx.fillText(
        `${rev.attribution}   |   Reveal #${rev.revealIndex}`,
        cx + 18,
        y + 436
      );
      if (rev.discrepancyDetail) {
        ctx.fillStyle = '#f59e0b';
        ctx.font = '500 13px "DM Sans", sans-serif';
        ctx.fillText(rev.discrepancyDetail.slice(0, 48), cx + 18, y + 474);
        if (rev.discrepancyDetail.length > 48) {
          ctx.fillText(rev.discrepancyDetail.slice(48, 96), cx + 18, y + 494);
        }
      }
    }
    y += cardH + 36;
  }

  // Cryptographic Integrity Footer (SHA-256 + Ed25519 Fingerprint + Deterministic Visual Matrix)
  const footerY = H - 270;
  ctx.fillStyle = '#111a2e';
  ctx.fillRect(56, footerY, W - 112, 220);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(56, footerY, W - 112, 220);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('CRYPTOGRAPHIC VERIFICATION CERTIFICATE (Ed25519 + SHA-256)', 84, footerY + 38);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(`Raw Video SHA-256:    ${params.certificate.payload.rawVideoSha256}`, 84, footerY + 76);
  ctx.fillText(`Order Source SHA-256: ${params.certificate.payload.orderSourceSha256}`, 84, footerY + 106);
  ctx.fillText(`Signer Fingerprint:   ${params.certificate.publicKeyFingerprint}`, 84, footerY + 136);
  ctx.fillText(
    `Ed25519 Signature:    ${params.certificate.signatureBase64.slice(0, 56)}...`,
    84,
    footerY + 166
  );
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 14px "DM Sans", sans-serif';
  ctx.fillText(
    'Verify independently with zero video upload by dropping raw video + verification-certificate.json into Croaghunt Verify.',
    84,
    footerY + 198
  );

  // Deterministic visual fingerprint matrix on right of footer
  drawFingerprintMatrix(
    ctx,
    W - 224,
    footerY + 30,
    144,
    params.certificate.signatureBase64
  );

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode Discrepancy Summary PNG'))),
      'image/png'
    );
  });
  return { blob, dataUrl };
}

function drawFingerprintMatrix(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: string
): void {
  const cells = 12;
  const cell = Math.floor(size / cells);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(x - 6, y - 6, cells * cell + 12, cells * cell + 12);
  ctx.fillStyle = '#090d16';
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const idx = (r * cells + c) % Math.max(1, seed.length);
      const code = seed.charCodeAt(idx) + r * 17 + c * 31;
      const isFinder =
        (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      if (isFinder || code % 2 === 0) {
        ctx.fillRect(x + c * cell, y + r * cell, cell - 1, cell - 1);
      }
    }
  }
}

export function buildDisputeMessageText(params: {
  manifest: ExpectedManifest;
  tally: TallyResult;
  certificate: VerificationCertificate;
}): string {
  const lines: string[] = [];
  const orderRef = params.manifest.orderReference
    ? `Order ${params.manifest.orderReference}`
    : 'Recent Trading Card Order';

  lines.push(`Hello, I just completed a recorded Verification Session for ${orderRef}.`);
  lines.push(
    `Expected: ${params.tally.counts.expectedTotal} cards | Matched: ${params.tally.counts.matched} | Missing: ${params.tally.counts.missingRemaining} | Variant Mismatch: ${params.tally.counts.variantMismatch} | Extra: ${params.tally.counts.extra}`
  );
  lines.push('');

  if (params.tally.missingItems.length > 0) {
    lines.push('Missing Cards:');
    for (const m of params.tally.missingItems) {
      lines.push(
        `- ${m.missingQty}x ${m.cardName} (${formatPrintingLabel(m.setCode, m.collectorNumber, m.finish)})`
      );
    }
    lines.push('');
  }

  const mismatches = params.tally.reveals.filter((r) => r.outcome === 'Variant Mismatch');
  if (mismatches.length > 0) {
    lines.push('Variant Mismatches (with video timestamps):');
    for (const r of mismatches) {
      lines.push(
        `- [${formatTimestampMMSS(r.timestampMs)}] ${r.detectedName} — ${r.discrepancyDetail || formatFinishLabel(r.detectedFinish)} (${r.attribution})`
      );
    }
    lines.push('');
  }

  const extras = params.tally.reveals.filter((r) => r.outcome === 'Extra');
  if (extras.length > 0) {
    lines.push('Extra Cards Received (with video timestamps):');
    for (const r of extras) {
      lines.push(
        `- [${formatTimestampMMSS(r.timestampMs)}] ${r.detectedName} (${formatPrintingLabel(r.detectedSetCode, r.detectedCollectorNumber, r.detectedFinish)})`
      );
    }
    lines.push('');
  }

  lines.push(
    `Provenance: ${params.certificate.payload.provenance} (${
      params.certificate.payload.hasUnboxingPhase
        ? 'Unbroken sealed-package Unboxing Phase + Count Phase'
        : 'Count Phase only'
    })`
  );
  lines.push(`Raw Video SHA-256: ${params.certificate.payload.rawVideoSha256}`);
  lines.push(`Certificate Signer: ${params.certificate.publicKeyFingerprint}`);
  lines.push(
    'Attached: Discrepancy Summary image (discrepancy-summary.png) and signed Verification Certificate (verification-certificate.json).'
  );

  return lines.join('\n');
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}
