import type {
  CardFinish,
  ExpectedManifest,
  OrderSourceAsset,
  RawCardIdentification,
} from '../types/domain';

export interface DemoStackCard {
  cardName: string;
  manaOrType: string;
  setCode: string;
  collectorNumber: string;
  finish: CardFinish;
  accentHex: string;
  hasInitialGlare?: boolean;
  demoExpectedOutcome: string;
}

export const SAMPLE_DEMO_STACK_CARDS: DemoStackCard[] = [
  {
    cardName: 'Lightning Bolt',
    manaOrType: 'Instant (R)',
    setCode: '2X2',
    collectorNumber: '117',
    finish: 'NON_FOIL',
    accentHex: '#dc2626',
    demoExpectedOutcome: 'Matched (Copy 1 of 2)',
  },
  {
    cardName: 'Lightning Bolt',
    manaOrType: 'Instant (R)',
    setCode: 'M11',
    collectorNumber: '149',
    finish: 'NON_FOIL',
    accentHex: '#dc2626',
    demoExpectedOutcome: 'Matched (Consecutive duplicate Copy 2 of 2)',
  },
  {
    cardName: 'Sheoldred, the Apocalypse',
    manaOrType: 'Legendary Creature (2BB)',
    setCode: 'DMU',
    collectorNumber: '107',
    finish: 'NON_FOIL', // Ordered FOIL -> triggers Variant Mismatch
    accentHex: '#7c3aed',
    demoExpectedOutcome: 'Variant Mismatch (Ordered Foil, Received Non-Foil)',
  },
  {
    cardName: 'Orcish Bowmasters',
    manaOrType: 'Creature — Orc Archer (1B)',
    setCode: 'LTR',
    collectorNumber: '103',
    finish: 'NON_FOIL',
    accentHex: '#475569',
    hasInitialGlare: true, // Heavy glare -> triggers Unidentified / Post-Count Review
    demoExpectedOutcome: 'Unidentified (High desk glare -> inspect in Post-Count Review)',
  },
  {
    cardName: 'Sol Ring',
    manaOrType: 'Artifact (1)',
    setCode: 'CMM',
    collectorNumber: '410',
    finish: 'NON_FOIL',
    accentHex: '#d97706',
    demoExpectedOutcome: 'Extra (Unlisted on Expected Manifest)',
  },
];

export const SAMPLE_ORDER_RAW_TEXT = `TCGplayer Order #TCG-2026-48192 (Magic: The Gathering)
2x Lightning Bolt - Near Mint
Sheoldred, the Apocalypse [DMU #107] Foil - Near Mint
1x Orcish Bowmasters [LTR #103] Non-Foil - Near Mint
1x The One Ring [LTR #246] Non-Foil - Near Mint`;

export function createSampleManifest(): ExpectedManifest {
  return {
    game: 'MTG',
    orderReference: 'TCG-2026-48192',
    deduplicatedRowCount: 1,
    locked: false,
    items: [
      {
        id: 'demo_m1',
        cardName: 'Lightning Bolt',
        setCode: undefined, // Wildcard set match
        collectorNumber: undefined,
        finish: 'ANY',
        expectedQty: 2,
        qtyWasImplicit: false,
      },
      {
        id: 'demo_m2',
        cardName: 'Sheoldred, the Apocalypse',
        setCode: 'DMU',
        collectorNumber: '107',
        finish: 'FOIL',
        expectedQty: 1,
        qtyWasImplicit: true, // Highlighted amber for buyer confirmation
      },
      {
        id: 'demo_m3',
        cardName: 'Orcish Bowmasters',
        setCode: 'LTR',
        collectorNumber: '103',
        finish: 'NON_FOIL',
        expectedQty: 1,
        qtyWasImplicit: false,
      },
      {
        id: 'demo_m4',
        cardName: 'The One Ring',
        setCode: 'LTR',
        collectorNumber: '246',
        finish: 'NON_FOIL',
        expectedQty: 1,
        qtyWasImplicit: false,
      },
    ],
  };
}

/**
 * Generates a realistic synthetic Order Source screenshot PNG on HTML5 canvas
 * including a mock personal street address ready for testing the Privacy Masking Brush.
 */
export function generateSampleOrderSourceImage(): OrderSourceAsset {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 680;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 960, 680);

  // Top header bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 960, 74);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Marketplace Order Summary  #TCG-2026-48192', 32, 46);

  // Buyer Shipping Address block (target for Privacy Masking Brush)
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(32, 96, 896, 114);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 96, 896, 114);

  ctx.fillStyle = '#92400e';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('SHIPPING ADDRESS (USE PRIVACY MASKING BRUSH TO REDACT BEFORE PARSE)', 50, 122);
  ctx.fillStyle = '#0f172a';
  ctx.font = '600 18px "DM Sans", sans-serif';
  ctx.fillText('Alex Collector — 742 Evergreen Terrace, Apt 4B', 50, 154);
  ctx.fillText('Portland, OR 97205   |   Visa ending in 4242', 50, 184);

  // Line items table
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('QTY', 40, 256);
  ctx.fillText('CARD NAME & PRINTING', 120, 256);
  ctx.fillText('FINISH', 640, 256);
  ctx.fillText('PRICE', 830, 256);

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(32, 268, 896, 2);

  const rows = [
    { qty: '2', name: 'Lightning Bolt (Any Printing)', finish: 'Any Finish', price: '$3.50' },
    {
      qty: '—',
      name: 'Sheoldred, the Apocalypse [DMU #107]',
      finish: 'Foil',
      price: '$92.00',
    },
    { qty: '1', name: 'Orcish Bowmasters [LTR #103]', finish: 'Non-Foil', price: '$46.00' },
    { qty: '1', name: 'The One Ring [LTR #246]', finish: 'Non-Foil', price: '$78.00' },
  ];

  rows.forEach((r, idx) => {
    const ry = 318 + idx * 72;
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
    ctx.fillRect(32, ry - 32, 896, 62);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(32, ry - 32, 896, 62);

    ctx.fillStyle = r.qty === '—' ? '#b45309' : '#0f172a';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(r.qty, 48, ry + 6);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 19px "DM Sans", sans-serif';
    ctx.fillText(r.name, 120, ry + 6);

    ctx.fillStyle = '#334155';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(r.finish, 640, ry + 6);
    ctx.fillText(r.price, 830, ry + 6);
  });

  ctx.fillStyle = '#475569';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText('Order Total: $219.50   |   Seller: EmeraldCitySingles   |   Tracking: 9405 5118 9956 2041', 40, 640);

  const dataUrl = canvas.toDataURL('image/png');
  return {
    id: 'sample_order_img_1',
    name: 'tcgplayer-order-48192-screenshot.png',
    mimeType: 'image/png',
    originalDataUrl: dataUrl,
    maskedDataUrl: dataUrl,
    maskStrokeCount: 0,
  };
}

function drawSyntheticCardOnDesk(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  card: DemoStackCard,
  offsetX: number,
  glareIntensity: number
) {
  // Dark forensic desk mat background
  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, w, h);

  // Subtle desk cutting mat grid lines
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 40; gy < h; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Card dimensions centered on mat (2.5 x 3.5 TCG aspect ratio)
  const cw = 300;
  const ch = 420;
  const cx = Math.round((w - cw) / 2 + offsetX);
  const cy = Math.round((h - ch) / 2);

  // Outer physical card black border (high contrast against desk mat)
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(cx - 4, cy - 4, cw + 8, ch + 8);
  ctx.fillStyle = '#111827';
  ctx.fillRect(cx, cy, cw, ch);

  // Inner card frame
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(cx + 12, cy + 12, cw - 24, ch - 24);

  // Title bar
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx + 18, cy + 18, cw - 36, 42);
  ctx.strokeStyle = card.accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(cx + 18, cy + 18, cw - 36, 42);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(card.cardName, cx + 26, cy + 45);

  // Clean geometric art frame placeholder (zero copyrighted stock card art)
  const grad = ctx.createLinearGradient(cx + 18, cy + 68, cx + cw - 18, cy + 235);
  grad.addColorStop(0, card.accentHex);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(cx + 18, cy + 68, cw - 36, 170);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('PHYSICAL CARD SURFACE', cx + 32, cy + 158);
  ctx.fillText(card.finish === 'FOIL' ? 'FOIL SHEEN' : 'MATTE NON-FOIL', cx + 32, cy + 180);

  // Type line
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(cx + 18, cy + 246, cw - 36, 30);
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.fillText(card.manaOrType, cx + 26, cy + 266);

  // Rules text box
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx + 18, cy + 284, cw - 36, 78);
  ctx.fillStyle = '#334155';
  ctx.font = '500 13px "DM Sans", sans-serif';
  ctx.fillText('English Trading Card Single', cx + 26, cy + 312);
  ctx.fillText(`Finish: ${card.finish.replace('_', ' ')}`, cx + 26, cy + 334);

  // Bottom collector info bar (kept uncovered by mid-side grip)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx + 12, cy + ch - 46, cw - 24, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText(
    `${card.setCode} EN   #${card.collectorNumber}   ${card.finish === 'FOIL' ? '★' : 'NON-FOIL'}`,
    cx + 22,
    cy + ch - 23
  );

  // Specular desk-lamp glare band when testing glare rejection/Post-Count Review
  if (glareIntensity > 0.05) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.92, glareIntensity)})`;
    ctx.beginPath();
    ctx.moveTo(cx + 10, cy + 12);
    ctx.lineTo(cx + cw - 10, cy + 12);
    ctx.lineTo(cx + cw - 30, cy + 240);
    ctx.lineTo(cx - 10, cy + 160);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawUnboxingMailerFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number
) {
  ctx.fillStyle = '#121826';
  ctx.fillRect(0, 0, w, h);

  // Sealed padded bubble mailer
  const mx = 170;
  const my = 70;
  const mw = w - 340;
  const mh = h - 140;

  ctx.fillStyle = '#d6c6a5';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = '#a89673';
  ctx.lineWidth = 4;
  ctx.strokeRect(mx, my, mw, mh);

  // Shipping label
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx + 44, my + 48, 340, 170);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.strokeRect(mx + 44, my + 48, 340, 170);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 18px "JetBrains Mono", monospace';
  ctx.fillText('USPS PRIORITY MAIL', mx + 60, my + 80);
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText('TRK: 9405 5118 9956 2041', mx + 60, my + 112);
  ctx.fillText('ORDER: #TCG-2026-48192', mx + 60, my + 138);

  // Barcode stripes
  for (let b = 0; b < 36; b++) {
    ctx.fillRect(mx + 60 + b * 8, my + 158, b % 3 === 0 ? 4 : 2, 42);
  }

  // Seal cut progress line
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    progress < 0.6
      ? 'UNBOXING PHASE — VERIFYING SEALED MAILER'
      : 'UNBOXING PHASE — OPENING SEALED ENVELOPE',
    mx + 44,
    my + mh - 36
  );

  if (progress >= 0.55) {
    const cutW = Math.round((mw - 80) * ((progress - 0.55) / 0.45));
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(mx + 40, my + 18, cutW, 6);
  }
}

/**
 * Generates a real playable synthetic Demo Card Stack video Blob (Unboxing Phase + 5 physical card peels)
 * so the entire MediaPipelinePort + PeelTrajectoryTracker + 1080p Compositor runs genuinely in-browser.
 */
export async function generateSyntheticDemoStackVideo(
  onProgress?: (pct: number) => void
): Promise<{
  videoBlob: Blob;
  countPhaseStartMs: number;
  expectedRevealTimestampsMs: number[];
}> {
  const width = 960;
  const height = 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const mimeType =
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : 'video/mp4';

  const stream = canvas.captureStream(20);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  // Wall-clock synchronized timeline: 0..1100ms Unboxing Phase, then 5 cards × 1050ms each (700ms settled + 350ms peel)
  const countPhaseStartMs = 1100;
  const cardSlotMs = 1050;
  const totalDurationMs = countPhaseStartMs + SAMPLE_DEMO_STACK_CARDS.length * cardSlotMs + 250;
  const expectedRevealTimestampsMs = SAMPLE_DEMO_STACK_CARDS.map(
    (_, idx) => countPhaseStartMs + idx * cardSlotMs + 420
  );

  // Paint initial Unboxing frame before starting MediaRecorder
  drawUnboxingMailerFrame(ctx, width, height, 0.05);
  recorder.start(100);

  const startWall = performance.now();

  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = performance.now() - startWall;
      if (elapsed >= totalDurationMs) {
        resolve();
        return;
      }

      if (elapsed < countPhaseStartMs) {
        drawUnboxingMailerFrame(ctx, width, height, elapsed / countPhaseStartMs);
      } else {
        const countElapsed = elapsed - countPhaseStartMs;
        const cardIdx = Math.min(
          SAMPLE_DEMO_STACK_CARDS.length - 1,
          Math.floor(countElapsed / cardSlotMs)
        );
        const localMs = countElapsed - cardIdx * cardSlotMs;
        const card = SAMPLE_DEMO_STACK_CARDS[cardIdx];

        if (localMs < 700) {
          const glare =
            card.hasInitialGlare && localMs < 460
              ? 0.86
              : card.hasInitialGlare
                ? 0.14
                : 0.0;
          drawSyntheticCardOnDesk(ctx, width, height, card, 0, glare);
        } else if (cardIdx < SAMPLE_DEMO_STACK_CARDS.length - 1) {
          const peelFrac = (localMs - 700) / 350;
          if (peelFrac < 0.65) {
            drawSyntheticCardOnDesk(ctx, width, height, card, Math.round(peelFrac * 360), 0);
          } else {
            // Brief hand-pass occlusion over dark desk mat
            ctx.fillStyle = '#121826';
            ctx.fillRect(0, 0, width, height);
          }
        } else {
          drawSyntheticCardOnDesk(ctx, width, height, card, 0, 0);
        }
      }

      onProgress?.(Math.min(99, Math.round((elapsed / totalDurationMs) * 100)));
      window.setTimeout(step, 33);
    };
    step();
  });

  recorder.stop();
  const videoBlob = await donePromise;
  onProgress?.(100);

  return {
    videoBlob,
    countPhaseStartMs,
    expectedRevealTimestampsMs,
  };
}

/**
 * Deterministic preview identifications for the built-in Sample Demo Stack when running
 * without an external GEMINI_API_KEY configured, OR when user chooses the instant Demo Stack audit.
 * Real uploaded photos/videos always invoke the live Gemini backend proxy.
 */
export function buildSampleDemoIdentifications(revealCount: number): RawCardIdentification[] {
  return Array.from({ length: Math.min(revealCount, SAMPLE_DEMO_STACK_CARDS.length) }, (_, idx) => {
    const card = SAMPLE_DEMO_STACK_CARDS[idx];
    if (card.hasInitialGlare) {
      return {
        revealIndex: idx + 1,
        detectedName: null,
        detectedSetCode: null,
        detectedCollectorNumber: null,
        detectedFinish: 'ANY',
        confidence: 0.38,
        reasoning:
          'Heavy specular glare across title box on initial frame. Scrub ±1s in Post-Count Review for tilted low-glare angle or assign manually.',
        modelUsed: 'gemini-2.5-flash',
        escalated: true,
        catalogValidated: false,
        catalogMatchNote: 'Awaiting Post-Count Review.',
      };
    }
    return {
      revealIndex: idx + 1,
      detectedName: card.cardName,
      detectedSetCode: card.setCode,
      detectedCollectorNumber: card.collectorNumber,
      detectedFinish: card.finish,
      confidence: card.cardName === 'Sheoldred, the Apocalypse' ? 0.91 : 0.96,
      reasoning:
        card.cardName === 'Sheoldred, the Apocalypse'
          ? 'Escalated to gemini-2.5-flash to verify finish: matte non-foil surface & bullet symbol detected instead of foil star.'
          : 'Clear title and bottom collector line matched against factual MTG catalog.',
      modelUsed:
        card.cardName === 'Sheoldred, the Apocalypse'
          ? 'gemini-2.5-flash'
          : 'gemini-2.5-flash-lite',
      escalated: card.cardName === 'Sheoldred, the Apocalypse',
      catalogValidated: true,
      catalogMatchNote: `Verified factual printing ${card.setCode} #${card.collectorNumber}.`,
    };
  });
}
