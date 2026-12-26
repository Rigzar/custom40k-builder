import type { Unit } from '../types/data';

/**
 * Reading the "… is equipped with: …" sentences of a datasheet: which clause belongs to which model, and whether a clause names a weapon.
 */
/**
 * Matches "<article> <model> is equipped with: …" for one model, capturing the item list.
 *
 * `loose` also accepts trailing words before "is equipped with" ("Every Outrider Marine and
 * Sergeant is equipped with:"). Only the shared-weapon rescue wants that: matching MORE clauses
 * there can only put a weapon back on the profile, whereas using it to decide what to HIDE would
 * let one model's clause silence another's gear.
 */
export function loadoutClauseFor(modelName: string, loose = false): RegExp {
  // Datasheets introduce a loadout with any of "Every / Each / A / An / The". \b matters: without
  // it the bare "A" alternative matches the last letter of a preceding word, so "Every Alpha Ranger
  // is equipped with" would satisfy a lookup for the model "Ranger".
  const esc = modelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `\\b(?:Every|Each|An|A|The) ${esc}${loose ? '[^.]*?' : ''} is equipped with:\\s*([^.]+)(?:\\.|$)`, 'i');
}

const SUBJECT = /\b(Every|Each|An|A|The) ([^.:]+?) is equipped with:\s*([^.]+)(?:\.|$)/g;
const cache = new WeakMap<object, string>();

/**
 * The loadout sentences with every one addressed to the model rows it is about, which is what `loadoutClauseFor` looks for:
 *  - "Every other model" (the bike squads) and an "Every model" next to a row with a sentence of its own (Flesh Hounds) are the rows nobody names;
 *  - the one sentence naming no row belongs to the one row without a sentence ("Every Outrider" is the row "Outrider Marine");
 *  - "Gun Drones are equipped with: …" is "Every Gun Drone is …", and a sentence that equips nothing ("-") goes.
 * Read as printed, a bike squad without its Attack Bike lost the pistol, grenades and Twin boltgun of every rider: only the Attack Bike's sentence was
 * understood, and what an absent model carries is taken off the card.
 */
export function loadoutByModel(unit: Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>): string {
  const known = cache.get(unit);
  if (known !== undefined) return known;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  let text = (unit.equipped_with ?? '').replace(/([A-Z][^.:]*?) are equipped with:\s*([^.]+)\./g, (whole: string, subj: string, items: string) => {
    if (items.trim() === '-') return '';
    const rows = subj.split(/,\s*|\s+and\s+/).map(x => x.trim().replace(/s$/i, ''));
    // Only for drones: the other plural sheets (Kroot Carnivores, Farstalkers, Custodes) have always been read as one loadout.
    const named = rows.filter(r => / Drone$/i.test(r) && unit.models.some(m => same(m.name, r)));
    return named.length === rows.length ? named.map(r => `Every ${r} is equipped with: ${items}.`).join(' ') : whole;
  });
  const subjects = [...text.matchAll(SUBJECT)].map(m => m[2].trim());
  const generic = (s: string) => /^(?:other )?models?$/i.test(s);
  const isRow = (s: string) => unit.models.some(m => same(m.name, s));
  const partsOf = (s: string) => s.split(/\s*\band\b\s*|,\s*/i).filter(Boolean);
  const unnamed = unit.models.filter(m => !subjects.some(s => partsOf(s).some(p => same(p, m.name)) || same(s, m.name)));
  const strangers = subjects.filter(s => !generic(s) && !isRow(s) && !partsOf(s).some(isRow) && !(unit.variant_models ?? []).some(v => same(v.name, s)));
  if (subjects.length > 1 && unnamed.length > 0 && subjects.some(isRow)) {
    text = text.replace(SUBJECT, (whole: string, article: string, subj: string, items: string) =>
      generic(subj.trim()) ? unnamed.map(m => `Every ${m.name} is equipped with: ${items}.`).join(' ')
      : strangers.length === 1 && unnamed.length === 1 && same(strangers[0], subj) && !subjects.some(generic) ? `${article} ${unnamed[0].name} is equipped with: ${items}.` : whole);
  }
  cache.set(unit, text);
  return text;
}

/** What the datasheet says one model starts with, or undefined when no sentence names it. */
export const loadoutClause = (unit: Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>, model: string, loose = false): string | undefined =>
  loadoutByModel(unit).match(loadoutClauseFor(model, loose))?.[1];

/**
 * Does the loadout sentence name this weapon? Compared with punctuation normalised, because the
 * author's own sheets mix the two apostrophes: the Chaos Daemons Plague Drones are "equipped with:
 * Death's heads" in prose and carry a weapon row called "Death’s heads". An exact substring test
 * says no, so a weapon the model always carries was treated as an unowned optional — which looks
 * right on the card and quietly breaks anything that depends on knowing it is a default, such as a
 * swap's replace threshold. Fixed here rather than in the data: the source will keep mixing them.
 */
const PUNCT = /[‘’ʼ]/g;
/**
 * The same problem is not limited to apostrophes. The loadout sentence and the weapon row are
 * written by hand in different cells, and they disagree in every way a person can mistype:
 *
 *   Chaos Space Marines Heldrake   "equipped with: Bale flamer"      row "Baleflamer"
 *   Space Marines Techmarine       "Omnissiah-Power axe"             row "Omnissiah power axe"
 *   Inquisition Valkyrie           "equipped with: Multilaser"       row "Multi-laser"
 *   Tau Sky Ray Gunship            "Seeker missiles rack"            row "Seeker missile rack"
 *
 * Every one of those made a weapon the model always carries look like an unbought option, which is
 * the phantom-weapon class. So the comparison drops case, spaces and hyphens, and tries the weapon
 * name without a trailing plural as well. Kept in the engine rather than corrected in the data for
 * the reason the apostrophe rule already gives: the source will keep mixing them.
 */
export const flatName = (s: string) => s
  .replace(PUNCT, "'")
  .toLowerCase()
  .split(/[\s\-'"]+/)
  // Singularise EVERY word, not just the last one: the Tau Sky Ray is "equipped with: Seeker
  // missiles rack" against a weapon row "Seeker missile rack", where the plural sits in the
  // middle. Splitting first is what makes that reachable — once the spaces are gone there are no
  // word ends left to find.
  .map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
  .join('');
export const loadoutNames = (equipped: string | undefined, name: string): boolean => {
  const hay = flatName(equipped ?? ''), needle = flatName(name);
  // "Twin multilaser" is a different weapon from "Multilaser": a Multilaser found only behind "Twin" is not in the loadout.
  // The Carnodon carries a Twin multilaser, so its swap for two Multilasers showed a stray Multilaser from the start (GH#260).
  for (let i = hay.indexOf(needle); i >= 0 && needle; i = hay.indexOf(needle, i + 1)) {
    if (!needle.startsWith('twin') && (hay.slice(Math.max(0, i - 4), i) === 'twin' || hay.slice(Math.max(0, i - 10), i) === 'twinlinked')) continue;
    // Same for "Paired shock chargers" (the Servitors' default) against the single "Shock charger" the swap grants.
    if (!needle.startsWith('paired') && hay.slice(Math.max(0, i - 6), i) === 'paired') continue;
    return true;
  }
  return false;
};
