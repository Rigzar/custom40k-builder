import type { FactionData, Unit } from '../types/data';

/**
 * "The unit may contain one Runtherd for every 3 Snotling Herd models" / "Per 5 Accursed Cultist models you may set up 1 Torment":
 * one model type is capped by how many of another the unit holds. The engine already enforces it (Model.ratio_per_n / ratio_of: the
 * stepper's maximum in UnitCard and the validator), but nothing in the data carried the two fields any more. They had been written by hand
 * on the model rows, and the unit update script owns those rows (`models`), so a sheet update dropped them. The limit is now read from the
 * unit's own sentence at load time, so a sheet update or the script cannot take it away, exactly as textGates.ts does for "Kroot only".
 * A model with NO such sentence has no ratio: the Traitor Guard's Chaos Ogryn is a plain "0-3" on the sheet, and that is the rule.
 *
 *   "The unit may contain <1> X for every N Y."          -> X: ratio_per_n N, ratio_of Y
 *   "Per N Y models you may set up|select|take <1> X."   -> the same
 * The sheet's own minimum stays in both: the Accursed Cultists' "1-3 Torment" means one comes with the unit and up to three are allowed
 * (Rigzar, 2026-11-29: "from 1 to 3 means one is included"), so the cap never lowers the minimum. Only a count of one is read (every sentence in the game says one). A sentence whose names match no model row of the unit is NOT applied
 * and is reported by scripts/check_model_ratios.ts (the Storm Guardians' "Serpent shield platform" against the row "Serpent scale platform").
 */

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const num = (s: string): number | undefined => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase()]);

/** lowercase, no "model(s)", no apostrophes, a plural "s" dropped: "Guardian Defenders" and "Guardian Defender" are the same name. */
export const ratioName = (s: string): string =>
  s.toLowerCase().replace(/\bmodels?\b/g, '').replace(/['’`]/g, '').replace(/\s+/g, ' ').trim().replace(/s$/, '');

const CONTAIN = /^the unit may contain (\w+) (.+?) for every (\w+) (.+?)\.?$/i;
const PER = /^per (\w+) (.+?) models? you may (?:set up|select|take|include) (\w+) (.+?)\.?$/i;

export type ModelRatioSentence = { header: string; count: number; per: number; capped: string; of: string; optional: boolean };

/** The model-ratio sentence of one option header, or null when the header is not one. */
export function readModelRatio(header: string): ModelRatioSentence | null {
  const h = String(header).replace(/\s+/g, ' ').trim();
  let m = CONTAIN.exec(h);
  if (m) { const count = num(m[1]), per = num(m[3]); return count && per ? { header: h, count, per, capped: m[2], of: m[4], optional: false } : null; }
  m = PER.exec(h);
  if (m) { const per = num(m[1]), count = num(m[3]); return count && per ? { header: h, count, per, capped: m[4], of: m[2], optional: true } : null; }
  return null;
}

/** The pair of model rows a ratio sentence names, or null when one of the two is not a model of the unit. */
export function ratioModels(unit: Unit, s: ModelRatioSentence) {
  const find = (name: string) => (unit.models ?? []).find(m => ratioName(m.name) === ratioName(name));
  const capped = find(s.capped), of = find(s.of);
  return capped && of && capped !== of && capped.max > 0 ? { capped, of } : null;
}

export function applyModelRatios(data: FactionData): void {
  for (const unit of Object.values(data.units ?? {})) {
    for (const g of unit.option_groups ?? []) {
      const s = readModelRatio(g.header ?? '');
      if (!s || s.count !== 1) continue;
      const pair = ratioModels(unit, s);
      if (!pair || pair.capped.ratio_per_n) continue;
      pair.capped.ratio_per_n = s.per;
      pair.capped.ratio_of = pair.of.name;
    }
  }
}
