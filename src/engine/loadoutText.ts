import type { Unit } from '../types/data';
import { leadingCount, withoutCount } from '../utils/numberWords';
import { weaponBaseName } from '../utils/weaponName';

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
const ADDITIONALLY = /\b(?:Every|Each|An|A|The) ([^.:]+?) is additionally equipped with:\s*([^.]+)(?:\.|$)/g;
/** "... equipped with: Injector pistol A Foul Blightspawn is additionally ..." (Foetid Virion): the full stop is missing on the sheet. */
const NO_FULL_STOP = /([^.\s])\s+(?=(?:Every|Each|An?|The) [A-Z][^.;:]*? (?:is|are) [^.;:]*?equipped with:)/g;
const cache = new WeakMap<object, string>();

/**
 * The loadout sentences with every one addressed to the model rows it is about, which is what `loadoutClauseFor` looks for:
 *  - "Every other model" (the bike squads) and an "Every model" next to a row with a sentence of its own (Flesh Hounds) are the rows nobody names;
 *  - the one sentence naming no row belongs to the one row without a sentence ("Every Outrider" is the row "Outrider Marine");
 *  - "Farstalkers and Kill-Brokers are equipped with: …" next to "Kroot Hounds are …" is "Every Farstalker and Kill-Broker is …" (a sheet with one plural
 *    sentence for everybody is one loadout and stays as it is), and a sentence that equips nothing ("-") goes.
 *  - "Every Atalan Wolfquad is additionally equipped with: Heavy stubber" is that row's whole sentence: what everybody has, and the Heavy stubber.
 * Read as printed, a bike squad without its Attack Bike lost the pistol, grenades and Twin boltgun of every rider: only the Attack Bike's sentence was
 * understood, and what an absent model carries is taken off the card.
 */
export function loadoutByModel(unit: Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>): string {
  const known = cache.get(unit);
  if (known !== undefined) return known;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // "A Repulsor is a single model and is equipped with", "A Succubus is a single character model and equipped with": the same sentence with an aside in it.
  const isRow = (s: string) => unit.models.some(m => same(m.name, s)), several = (unit.equipped_with ?? '').split('equipped with:').length > 2;
  let text = (unit.equipped_with ?? '').replace(NO_FULL_STOP, '$1. ').replace(/\bis a (?:single )?(?:character )?(?:model )?(?:and )?(?:is )?equipped with:/g, 'is equipped with:').replace(/([A-Z][^.:]*?) are equipped with:\s*([^.]+)\./g, (whole: string, subj: string, items: string) => {
    if (items.trim() === '-') return '';
    const rows = subj.split(/,\s*|\s+and\s+/).map(x => x.trim().replace(/s$/i, ''));
    return several && rows.every(isRow) ? `Every ${rows.join(' and ')} is equipped with: ${items}.` : whole;
  });
  const generic = (s: string) => /^(?:other )?models?$/i.test(s);
  const everybody = [...text.matchAll(SUBJECT)].find(m => generic(m[2].trim()))?.[3];
  text = text.replace(ADDITIONALLY, (whole: string, who: string, more: string) => {
    const items = [everybody, more].join('; ');
    return isRow(who) && everybody ? `Every ${who} is equipped with: ${items}.` : whole;
  });
  const subjects = [...text.matchAll(SUBJECT)].map(m => m[2].trim());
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

type Sheet = Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>;
const sentencesOf = (unit: Sheet) => [...loadoutByModel(unit).matchAll(SUBJECT)].map(m => ({ who: m[2].trim().toLowerCase(), items: m[3] }));

/** The sentence written for one model alone, the Henchman Warband's "Missionary/Mystic/Exorcist: ..." included; undefined when it shares one. */
export function ownLoadout(unit: Sheet, model: string): string | undefined {
  const name = model.trim().toLowerCase();
  return sentencesOf(unit).find(s => s.who === name)?.items
    ?? (unit.equipped_with ?? '').split('.').map(x => x.split(':')).find(([names]) => names.split('/').some(n => n.trim().toLowerCase() === name))?.[1]?.replace(/,/g, ';');
}

/**
 * What a model row starts with: the sentence that names it, alone or with others ("Every Voidscarred and Felarch is equipped with: ..."), else the one
 * for everybody ("Every model is ..."). Undefined when the sheet gives it none.
 */
export function loadoutOf(unit: Sheet, model: string): string | undefined {
  const name = model.trim().toLowerCase(), all = sentencesOf(unit);
  return ownLoadout(unit, model) ?? (all.find(s => s.who.split(/\s*\band\b\s*|,\s*/).includes(name)) ?? all.find(s => /^(?:other )?models?$/.test(s.who)))?.items;
}

/** What a model gets on top of its loadout once it is upgraded: "A Foul Blightspawn is additionally equipped with: Plague sprayer." */
export const additionalLoadout = (unit: Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>, who: string): string | undefined =>
  [...loadoutByModel(unit).matchAll(ADDITIONALLY)].find(m => m[1].trim().toLowerCase() === who.trim().toLowerCase())?.[2];

/** Every loadout sentence of the datasheet but those: what the unit has before any upgrade. */
export const baseLoadout = (unit: Pick<Unit, 'equipped_with' | 'models' | 'variant_models'>): string => loadoutByModel(unit).replace(ADDITIONALLY, '');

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
  .join('')
  // "2 Twin lascannonn" (Land Raider): a letter typed twice is the same word.
  .replace(/(.)\1+/g, '$1');

/** Copies by `flatName`, one map for every sentence of a text. */
const listed = new Map<string, Map<string, number>[]>();
/**
 * What a loadout sentence (or an option's name) lists, item by item: "2 Fragstorm grenade launcher; Heavy onslaught gatling cannon" is two launchers and
 * one cannon. Looking for the name anywhere in the text instead gave the Repulsor an Onslaught gatling cannon (it carries the HEAVY one), the Repulsor
 * Executioner an Ironhail heavy stubber (a TWIN ICARUS one) and the Fighta-Bommer a bomm, out of its own name. An item that joins several weapons
 * ("Seismic hammer with Heavy flamer") lists itself and each of them.
 */
function listedItems(text: string): Map<string, number>[] {
  const known = listed.get(text);
  if (known) return known;
  const sentences = text.replace(NO_FULL_STOP, '$1. ').split('.');
  const out = sentences.map(sentence => {
    const items = new Map<string, number>();
    const add = (item: string) => { const name = flatName(withoutCount(item)); if (name) items.set(name, (items.get(name) ?? 0) + leadingCount(item)); };
    for (const raw of sentence.replace(/^[\s\S]*\bequipped with:/, '').split(/[;,:]/)) {
      const item = raw.replace(/\s*\([^)]*\)/g, '').trim(), parts = item.split(/\s*(?:&|\band\b|\bwith(?: an?)?(?: in-?built)?\b)\s*/i).map(p => p.trim()).filter(Boolean);
      add(item);
      if (parts.length > 1) parts.forEach(add);
    }
    return items;
  });
  listed.set(text, out);
  return out;
}

/** How many copies of a weapon a loadout sentence lists for each model (the most of any sentence, when the text has one for every kind of model); 0 when none does. */
export const loadoutCopies = (equipped: string | undefined, name: string): number => {
  const key = flatName(name);
  return Math.max(0, ...listedItems(equipped ?? '').map(items => items.get(key) ?? 0));
};
export const loadoutNames = (equipped: string | undefined, name: string): boolean => loadoutCopies(equipped, name) > 0;

/** The weapon rows a loadout sentence lists, every firing mode of each, in the order of the datasheet. */
export const weaponsInLoadout = <W extends { name: string }>(weapons: W[], text: string | undefined): W[] => weapons.filter(w => loadoutNames(text, weaponBaseName(w.name)));
