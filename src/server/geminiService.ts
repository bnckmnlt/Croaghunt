import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  CardFinish,
  CardGame,
  ExpectedManifest,
  ExpectedManifestItem,
  RawCardIdentification,
} from '../types/domain';
import { normalizeCardName, normalizeCode } from '../engine/tallyReconciler';
import { validateAgainstFactualCatalog } from './factualCatalog';

export interface OrderSourceInput {
  images?: Array<{ mimeType: string; base64Data: string; name?: string }>;
  rawText?: string;
  gameHint?: CardGame;
}

export interface ParsedOrderOutput {
  game: CardGame;
  orderReference?: string;
  items: ExpectedManifestItem[];
  deduplicatedRowCount: number;
  modelUsed: string;
}

export interface CardIdentifyInput {
  revealIndex: number;
  primaryCropJpegBase64: string;
  secondaryGlareCropJpegBase64?: string;
  glareScore?: number;
  manifest: ExpectedManifest;
  forceEscalation?: boolean;
}

export interface GeminiClientAdapter {
  parseOrderSource(input: OrderSourceInput): Promise<ParsedOrderOutput>;
  identifyCard(input: CardIdentifyInput): Promise<RawCardIdentification>;
}

const FLASH_PRIMARY_MODEL = process.env.GEMINI_FLASH_MODEL || 'gemini-2.5-flash';
const FLASH_FALLBACK_MODEL = 'gemini-4-hydrogen';
const FLASH_LITE_PRIMARY_MODEL = process.env.GEMINI_FLASH_LITE_MODEL || 'gemini-2.5-flash-lite';
const FLASH_LITE_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export const ESCALATION_CONFIDENCE_THRESHOLD = 0.82;

function stripDataUrlPrefix(b64: string): string {
  const idx = b64.indexOf(',');
  return idx >= 0 ? b64.slice(idx + 1) : b64;
}

function isNotFoundModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('not found');
}

function normalizeFinish(val: unknown): CardFinish {
  if (val === 'FOIL' || val === 'NON_FOIL' || val === 'REVERSE_HOLO' || val === 'ANY') {
    return val;
  }
  const s = String(val || '').toUpperCase();
  if (s.includes('REVERSE')) return 'REVERSE_HOLO';
  if (s.includes('NON')) return 'NON_FOIL';
  if (s.includes('FOIL') || s.includes('HOLO')) return 'FOIL';
  return 'ANY';
}

/**
 * Deterministic overlap deduplication safety net for scrolling screenshot parses.
 * Merges consecutive identical rows only when marked as overlap or exact duplicate signature
 * across screenshot boundaries while preserving intentional distinct printing rows.
 */
export function postProcessParsedItems(
  rawItems: Array<{
    cardName: string;
    setCode?: string | null;
    collectorNumber?: string | null;
    finish?: string | null;
    expectedQty?: number | null;
    qtyWasImplicit?: boolean;
    wasScrollOverlapDuplicate?: boolean;
  }>
): { items: ExpectedManifestItem[]; deduplicatedRowCount: number } {
  const deduped: ExpectedManifestItem[] = [];
  let deduplicatedRowCount = 0;

  for (const row of rawItems) {
    const cleanName = (row.cardName || '').trim();
    if (!cleanName) continue;

    if (row.wasScrollOverlapDuplicate) {
      deduplicatedRowCount++;
      continue;
    }

    const setCode = row.setCode && row.setCode.trim() ? row.setCode.trim().toUpperCase() : undefined;
    const collectorNumber =
      row.collectorNumber && row.collectorNumber.trim()
        ? row.collectorNumber.trim().replace(/^#/, '')
        : undefined;
    const finish = normalizeFinish(row.finish);
    const hasExplicitQty =
      typeof row.expectedQty === 'number' &&
      Number.isFinite(row.expectedQty) &&
      row.expectedQty > 0 &&
      !row.qtyWasImplicit;

    const expectedQty = hasExplicitQty ? Math.round(row.expectedQty!) : 1;
    const qtyWasImplicit = Boolean(row.qtyWasImplicit) || !row.expectedQty || row.expectedQty <= 0;

    // Check adjacent scroll overlap duplicate: exact same cardName + setCode + collectorNumber + finish + qty
    const prev = deduped[deduped.length - 1];
    if (
      prev &&
      normalizeCardName(prev.cardName) === normalizeCardName(cleanName) &&
      normalizeCode(prev.setCode) === normalizeCode(setCode) &&
      normalizeCode(prev.collectorNumber) === normalizeCode(collectorNumber) &&
      prev.finish === finish &&
      prev.expectedQty === expectedQty
    ) {
      deduplicatedRowCount++;
      continue;
    }

    deduped.push({
      id: `item_${crypto.randomBytes(4).toString('hex')}`,
      cardName: cleanName,
      setCode,
      collectorNumber,
      finish,
      expectedQty,
      qtyWasImplicit,
    });
  }

  return { items: deduped, deduplicatedRowCount };
}

export class GeminiVerificationService implements GeminiClientAdapter {
  private getClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.'
      );
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  private async runJsonInteraction(params: {
    primaryModel: string;
    fallbackModel: string;
    systemInstruction: string;
    input: Array<Record<string, unknown>> | string;
    schema: Record<string, unknown>;
  }): Promise<{ text: string; modelUsed: string }> {
    const ai = this.getClient();
    const attempt = async (model: string) => {
      const interaction = await ai.interactions.create({
        model,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: params.input as any,
        system_instruction: params.systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: params.schema,
        },
      });
      return {
        text: interaction.output_text?.trim() || '{}',
        modelUsed: model,
      };
    };

    try {
      return await attempt(params.primaryModel);
    } catch (err) {
      if (isNotFoundModelError(err) && params.fallbackModel !== params.primaryModel) {
        return await attempt(params.fallbackModel);
      }
      throw err;
    }
  }

  public async parseOrderSource(input: OrderSourceInput): Promise<ParsedOrderOutput> {
    const blocks: Array<Record<string, unknown>> = [];

    if (input.images && input.images.length > 0) {
      for (const img of input.images) {
        const cleanData = stripDataUrlPrefix(img.base64Data);
        if (img.mimeType === 'application/pdf') {
          blocks.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: cleanData,
          });
        } else {
          blocks.push({
            type: 'image',
            mime_type: img.mimeType || 'image/png',
            data: cleanData,
          });
        }
      }
    }

    const instructionText = [
      'Parse this trading card Order Source into a structured Expected Manifest for English Magic: The Gathering (MTG) or Pokemon TCG.',
      input.gameHint ? `Hinted game: ${input.gameHint}.` : '',
      'Rules:',
      '1. Deduplicate overlapping rows across consecutive scrolling screenshots and report deduplicatedRowCount.',
      '2. If a line omits an explicit quantity, set expectedQty = 1 and qtyWasImplicit = true.',
      '3. If a line omits a set code or collector number, omit or return null so it acts as a wildcard printing match.',
      '4. Finish must be one of NON_FOIL, FOIL, REVERSE_HOLO, or ANY (if unspecified).',
      '5. Ignore redacted/blacked-out street addresses, shipping totals, and taxes.',
      input.rawText ? `\nOrder Source text / CSV:\n${input.rawText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    blocks.push({ type: 'text', text: instructionText });

    const schema = {
      type: 'object',
      properties: {
        game: { type: 'string', enum: ['MTG', 'POKEMON'] },
        orderReference: { type: 'string' },
        deduplicatedRowCount: { type: 'integer' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              cardName: { type: 'string' },
              setCode: { type: 'string' },
              collectorNumber: { type: 'string' },
              finish: {
                type: 'string',
                enum: ['NON_FOIL', 'FOIL', 'REVERSE_HOLO', 'ANY'],
              },
              expectedQty: { type: 'integer' },
              qtyWasImplicit: { type: 'boolean' },
            },
            required: ['cardName', 'finish', 'expectedQty', 'qtyWasImplicit'],
          },
        },
      },
      required: ['game', 'items'],
    };

    const { text, modelUsed } = await this.runJsonInteraction({
      primaryModel: FLASH_PRIMARY_MODEL,
      fallbackModel: FLASH_FALLBACK_MODEL,
      systemInstruction:
        'You are a forensic TCG order manifest parser. Extract exact English MTG or Pokemon card line items accurately without hallucinating printings.',
      input: blocks,
      schema,
    });

    const parsed = JSON.parse(text) as {
      game?: CardGame;
      orderReference?: string;
      deduplicatedRowCount?: number;
      items?: Array<{
        cardName: string;
        setCode?: string;
        collectorNumber?: string;
        finish?: string;
        expectedQty?: number;
        qtyWasImplicit?: boolean;
      }>;
    };

    const { items, deduplicatedRowCount: postDedupCount } = postProcessParsedItems(
      parsed.items ?? []
    );

    return {
      game: parsed.game === 'POKEMON' ? 'POKEMON' : 'MTG',
      orderReference: parsed.orderReference,
      items,
      deduplicatedRowCount: Math.max(parsed.deduplicatedRowCount ?? 0, postDedupCount),
      modelUsed,
    };
  }

  public async identifyCard(input: CardIdentifyInput): Promise<RawCardIdentification> {
    const manifestContext = input.manifest.items
      .map(
        (i) =>
          `- ${i.cardName} | Set: ${i.setCode ?? 'ANY'} | #${i.collectorNumber ?? 'ANY'} | Finish: ${i.finish} | Qty: ${i.expectedQty}`
      )
      .join('\n');

    const baseBlocks: Array<Record<string, unknown>> = [
      {
        type: 'image',
        mime_type: 'image/jpeg',
        data: stripDataUrlPrefix(input.primaryCropJpegBase64),
      },
    ];

    if (input.secondaryGlareCropJpegBase64) {
      baseBlocks.push({
        type: 'image',
        mime_type: 'image/jpeg',
        data: stripDataUrlPrefix(input.secondaryGlareCropJpegBase64),
      });
    }

    baseBlocks.push({
      type: 'text',
      text: [
        `Identify the English ${input.manifest.game} trading card shown in this cropped camera frame.`,
        'Inspect the card title, bottom set code, collector number, and whether foil/holo sheen or star symbol indicates FOIL / REVERSE_HOLO / NON_FOIL.',
        'If glare, motion blur, or occlusion prevents reliable reading, set detectedName to null and confidence < 0.50.',
        `Locked Expected Manifest context:\n${manifestContext}`,
      ].join('\n'),
    });

    const schema = {
      type: 'object',
      properties: {
        detectedName: { type: 'string' },
        detectedSetCode: { type: 'string' },
        detectedCollectorNumber: { type: 'string' },
        detectedFinish: {
          type: 'string',
          enum: ['NON_FOIL', 'FOIL', 'REVERSE_HOLO', 'ANY'],
        },
        confidence: { type: 'number' },
        reasoning: { type: 'string' },
      },
      required: ['detectedFinish', 'confidence', 'reasoning'],
    };

    const shouldSkipLite =
      Boolean(input.forceEscalation) || Boolean(input.secondaryGlareCropJpegBase64);

    let resultJson: {
      detectedName?: string | null;
      detectedSetCode?: string | null;
      detectedCollectorNumber?: string | null;
      detectedFinish?: string;
      confidence?: number;
      reasoning?: string;
    };
    let modelUsed: string;
    let escalated = false;

    if (!shouldSkipLite) {
      const liteRes = await this.runJsonInteraction({
        primaryModel: FLASH_LITE_PRIMARY_MODEL,
        fallbackModel: FLASH_LITE_FALLBACK_MODEL,
        systemInstruction:
          'You are a high-precision TCG card OCR verifier. Read the exact printed name, set code, collector number, and foil finish from the cropped card photo.',
        input: baseBlocks,
        schema,
      });
      resultJson = JSON.parse(liteRes.text);
      modelUsed = liteRes.modelUsed;

      const liteConfidence =
        typeof resultJson.confidence === 'number' ? resultJson.confidence : 0;

      // Auto-escalate to Flash if confidence < 0.82 or subtle variant printing conflict
      const matchesManifestByName =
        resultJson.detectedName &&
        input.manifest.items.some(
          (m) =>
            normalizeCardName(m.cardName) === normalizeCardName(resultJson.detectedName)
        );
      const subtlePrintingCheck =
        Boolean(matchesManifestByName) &&
        (!resultJson.detectedSetCode || !resultJson.detectedCollectorNumber);

      if (liteConfidence < ESCALATION_CONFIDENCE_THRESHOLD || subtlePrintingCheck) {
        escalated = true;
        const flashRes = await this.runJsonInteraction({
          primaryModel: FLASH_PRIMARY_MODEL,
          fallbackModel: FLASH_FALLBACK_MODEL,
          systemInstruction:
            'You are an escalated forensic TCG verifier. Carefully distinguish subtle set codes, collector numbers, and foil vs non-foil finishes.',
          input: baseBlocks,
          schema,
        });
        resultJson = JSON.parse(flashRes.text);
        modelUsed = flashRes.modelUsed;
      }
    } else {
      escalated = true;
      const flashRes = await this.runJsonInteraction({
        primaryModel: FLASH_PRIMARY_MODEL,
        fallbackModel: FLASH_FALLBACK_MODEL,
        systemInstruction:
          'You are an escalated forensic TCG verifier. Combine both angle crops if present to read through foil glare and confirm exact printing/finish.',
        input: baseBlocks,
        schema,
      });
      resultJson = JSON.parse(flashRes.text);
      modelUsed = flashRes.modelUsed;
    }

    const cleanName =
      resultJson.detectedName &&
      resultJson.detectedName.trim() !== '' &&
      resultJson.detectedName.toLowerCase() !== 'null' &&
      resultJson.detectedName.toLowerCase() !== 'unknown'
        ? resultJson.detectedName.trim()
        : null;

    const catalogCheck = validateAgainstFactualCatalog({
      game: input.manifest.game,
      cardName: cleanName,
      setCode: resultJson.detectedSetCode,
      collectorNumber: resultJson.detectedCollectorNumber,
    });

    return {
      revealIndex: input.revealIndex,
      detectedName: catalogCheck.canonicalName ?? cleanName,
      detectedSetCode: resultJson.detectedSetCode?.trim().toUpperCase() || null,
      detectedCollectorNumber:
        resultJson.detectedCollectorNumber?.trim().replace(/^#/, '') || null,
      detectedFinish: normalizeFinish(resultJson.detectedFinish),
      confidence: Math.max(0, Math.min(1, Number(resultJson.confidence ?? 0))),
      reasoning: resultJson.reasoning || 'Card evaluated via Gemini verification proxy.',
      modelUsed,
      escalated,
      catalogValidated: catalogCheck.validated,
      catalogMatchNote: catalogCheck.note,
    };
  }
}
