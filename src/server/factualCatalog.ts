import type { CardFinish, CardGame } from '../types/domain';
import { normalizeCardName, normalizeCode } from '../engine/tallyReconciler';

/**
 * Zero-stock-art factual text-only card catalog.
 * Contains strictly factual identifiers (card names, set codes, collector numbers, valid finishes)
 * for English Magic: The Gathering and Pokemon TCG. Zero image URLs or copyrighted artwork.
 */
export interface FactualCatalogEntry {
  game: CardGame;
  cardName: string;
  setCode: string;
  collectorNumber: string;
  validFinishes: CardFinish[];
}

const FACTUAL_CATALOG: FactualCatalogEntry[] = [
  // Magic: The Gathering (English)
  { game: 'MTG', cardName: 'Lightning Bolt', setCode: '2X2', collectorNumber: '117', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Lightning Bolt', setCode: 'M11', collectorNumber: '149', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Lightning Bolt', setCode: 'A25', collectorNumber: '141', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Lightning Bolt', setCode: 'STA', collectorNumber: '42', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Sheoldred, the Apocalypse', setCode: 'DMU', collectorNumber: '107', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Sheoldred, the Apocalypse', setCode: 'DMU', collectorNumber: '369', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'The One Ring', setCode: 'LTR', collectorNumber: '246', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'The One Ring', setCode: 'LTR', collectorNumber: '451', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Orcish Bowmasters', setCode: 'LTR', collectorNumber: '103', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Orcish Bowmasters', setCode: 'LTR', collectorNumber: '433', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Rhystic Study', setCode: 'WOT', collectorNumber: '25', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Rhystic Study', setCode: 'PCY', collectorNumber: '45', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Rhystic Study', setCode: 'JMP', collectorNumber: '169', validFinishes: ['NON_FOIL'] },
  { game: 'MTG', cardName: 'Sol Ring', setCode: 'CMM', collectorNumber: '410', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Sol Ring', setCode: 'C21', collectorNumber: '263', validFinishes: ['NON_FOIL'] },
  { game: 'MTG', cardName: 'Ragavan, Nimble Pilferer', setCode: 'MH2', collectorNumber: '138', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Ragavan, Nimble Pilferer', setCode: 'MUL', collectorNumber: '21', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Force of Will', setCode: 'DMR', collectorNumber: '50', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Force of Will', setCode: '2XM', collectorNumber: '51', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Cyclonic Rift', setCode: 'RVR', collectorNumber: '40', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Dockside Extortionist', setCode: '2X2', collectorNumber: '107', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Smothering Tithe', setCode: 'WOT', collectorNumber: '13', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Demonic Tutor', setCode: 'CMM', collectorNumber: '150', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Mana Crypt', setCode: 'LCI', collectorNumber: '17', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Swords to Plowshares', setCode: 'DMR', collectorNumber: '31', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Counterspell', setCode: 'CMM', collectorNumber: '81', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Fatal Push', setCode: '2XM', collectorNumber: '93', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Thoughtseize', setCode: '2XM', collectorNumber: '109', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Fable of the Mirror-Breaker', setCode: 'NEO', collectorNumber: '141', validFinishes: ['NON_FOIL', 'FOIL'] },
  { game: 'MTG', cardName: 'Atraxa, Grand Unifier', setCode: 'ONE', collectorNumber: '196', validFinishes: ['NON_FOIL', 'FOIL'] },

  // Pokemon TCG (English)
  { game: 'POKEMON', cardName: 'Charizard ex', setCode: 'OBF', collectorNumber: '125', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Charizard ex', setCode: 'OBF', collectorNumber: '223', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Charizard ex', setCode: 'MEW', collectorNumber: '199', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Umbreon VMAX', setCode: 'EVS', collectorNumber: '215', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Umbreon VMAX', setCode: 'EVS', collectorNumber: '95', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Pikachu ex', setCode: 'SSP', collectorNumber: '238', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Giratina V', setCode: 'LOR', collectorNumber: '186', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Iono', setCode: 'PAL', collectorNumber: '185', validFinishes: ['NON_FOIL', 'REVERSE_HOLO'] },
  { game: 'POKEMON', cardName: 'Iono', setCode: 'PAL', collectorNumber: '269', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Mew ex', setCode: 'MEW', collectorNumber: '151', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Nest Ball', setCode: 'SVI', collectorNumber: '181', validFinishes: ['NON_FOIL', 'REVERSE_HOLO'] },
  { game: 'POKEMON', cardName: 'Boss\'s Orders', setCode: 'PAL', collectorNumber: '172', validFinishes: ['NON_FOIL', 'REVERSE_HOLO', 'FOIL'] },
  { game: 'POKEMON', cardName: 'Lugia V', setCode: 'SIT', collectorNumber: '186', validFinishes: ['FOIL'] },
  { game: 'POKEMON', cardName: 'Rayquaza VMAX', setCode: 'EVS', collectorNumber: '218', validFinishes: ['FOIL'] },
];

export interface CatalogValidationResult {
  validated: boolean;
  canonicalName?: string;
  note: string;
}

export function validateAgainstFactualCatalog(params: {
  game: CardGame;
  cardName: string | null;
  setCode?: string | null;
  collectorNumber?: string | null;
}): CatalogValidationResult {
  if (!params.cardName || !params.cardName.trim()) {
    return { validated: false, note: 'No card name detected.' };
  }

  const normName = normalizeCardName(params.cardName);
  const nameMatches = FACTUAL_CATALOG.filter(
    (entry) => entry.game === params.game && normalizeCardName(entry.cardName) === normName
  );

  if (nameMatches.length === 0) {
    return {
      validated: false,
      note: 'Card name outside local factual index; accepted from model OCR.',
    };
  }

  const normSet = normalizeCode(params.setCode);
  const normNum = normalizeCode(params.collectorNumber);

  if (normSet && normNum) {
    const exact = nameMatches.find(
      (e) =>
        normalizeCode(e.setCode) === normSet &&
        normalizeCode(e.collectorNumber) === normNum
    );
    if (exact) {
      return {
        validated: true,
        canonicalName: exact.cardName,
        note: `Verified factual printing ${exact.setCode} #${exact.collectorNumber}.`,
      };
    }
    return {
      validated: true,
      canonicalName: nameMatches[0].cardName,
      note: `Card name verified (${nameMatches[0].cardName}); printing ${normSet} #${normNum} not in local subset.`,
    };
  }

  return {
    validated: true,
    canonicalName: nameMatches[0].cardName,
    note: `Card name verified against English ${params.game} factual catalog.`,
  };
}
