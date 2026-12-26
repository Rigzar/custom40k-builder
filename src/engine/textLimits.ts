/**
 * ONE reader for the limit sentences a datasheet prints as an option line with nothing to pick:
 *
 *   unique  "Only one Shield-Captain per army."                                    -> a second copy is an error
 *   cap     "For every Dracon (HQ) selection, the army may include one Kabalite Trueborn unit."  -> at most one per HQ
 *   requires "Can not be selected without having an Overlord in the army.", "Can't be selected without a Platoon Command Squad."
 *                                                                                       -> an error without one (every unit, no opt-in list)
 *   free    "For each HQ selection, one Preacher may be selected that does not occupy an Elite slot."  -> no slot used
 *
 * Until now the engine enforced these four ways, every one written by hand per unit: a flag on the option group
 * (`is_unique_per_army`), about thirty `compute...FreeSlots` functions in validators.ts, a one-off block for Chosen, and a
 * slot opt-in list. A sheet that added a sentence of this kind kept it as text until somebody noticed (the Custodes
 * Shield-Captain, the Dark Eldar Court of the Archon and Kabalite Trueborn and the Imperial Guard Preacher all read as rules and
 * enforced nothing). This module derives the same facts from the sentence itself, so the sheet is the single source.
 *
 * MIGRATION: `TEXT_DRIVEN` lists the units this reader is allowed to act for. Those units are the ones that had NO enforcement
 * before; the older per-unit functions keep the rest until `scripts/check_text_limits_shadow.ts` shows the reader reproduces
 * them, and then a unit moves here and its function goes. Do not add a unit that an old function already covers: it would be
 * counted twice.
 */
import { numberOf } from '../utils/numberWords';
import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';

/** `points`: "For every 500 points of game size" floors, "For each STARTED 500 points" rounds up (the two wordings mean different things). */
/** `mark`: only the HQ units with that Mark of Chaos ("For every HQ unit with a Mark of Khorne"). */
export type Anchor = { hq: true; mark?: string } | { units: string[] } | { points: number; started: boolean };
type SlotKey = 'hq' | 'elites' | 'fa' | 'hs';
export type TextLimit =
  | { kind: 'unique'; label: string }
  | { kind: 'cap'; anchor: Anchor }
  | { kind: 'requires'; anchor: Anchor }
  /** "Can only be selected if at least one other "Troops" unit is being taken." (Tau Support Turrets) */
  | { kind: 'beside'; slot: 'Troops' }
  | { kind: 'free'; anchor: Anchor; slot: SlotKey }
  /** "If an Overlord is present, up to four Crypteks can be chosen that do not occupy an HQ slot. If a Lord is present, up to two ..." */
  | { kind: 'court'; steps: Array<{ present: string; upTo: number }>; slot: SlotKey }
  /** "You may select up to two units with this ability for a single HQ slot. Each unit may only be taken once." */
  | { kind: 'share'; ability: string; per: number; slot: SlotKey };

/** faction -> unit names whose text limits this reader enforces (see MIGRATION above). */
export const TEXT_DRIVEN: Record<string, { unique?: string[]; cap?: string[]; free?: string[] }> = {
  // Both datasheets print "Only one Shield-Captain per army.": one cap shared by the two (Rigzar, 2026-12-21).
  'Adeptus Custodes': { unique: ['Shield-Captain', 'Shield-Captain on Jetbike'] },
  'Dark Eldar': { cap: ['Court of the Archon', 'Kabalite Trueborn'] },
  // Same exemption, anchored to units instead of HQ (the old per-unit functions counted exactly these names).
  'Adeptus Mechanicus': { free: ['Servitors'] },
  'Tau Empire': { free: ['Sub-Commander', 'Ethereal Guard', 'Kroot Lone-Spear', 'Krootox Riders', 'Krootox Rampagers', 'Kroot Hounds', 'Kroot Shaper'] },
  'Eldar': { free: ['Spiritseer', 'Warlocks'] },
  'Chaos Daemons': { free: ['Slaughterbrute'] },
  // "For every 500 points of game size, one X may be included ... that does not take up an Elite slot": a cap by game size, each unit on its own.
  'Genestealer Cults': { free: ['Abominant', 'Benefictus', 'Biophagus', 'Clamavus', 'Kelermorph', 'Locus', 'Nexos', 'Sanctus', 'Reductus Saboteur'] },
  'Chaos Space Marines': { free: ['Cultist Firebrand', 'Slaughterbound'] },
  'Necrons': { free: ['Cryptothralls', 'Hexmark Destroyer', 'Catacomb Command Barge', 'Plasmacyte'] },
  'Orks': { free: ['Big Mek Dakkarig'] },
  'Space Marines': { unique: ['Legion of the Damned'] },
  'Imperial Guard': { free: ['Preacher'] },
  // Read from the sheet since 2026-12-22. The Concession line on Arco-flagellants is word for word the Crusaders one and was never enforced.
  'Adeptus Sororitas': { free: ['Crusaders', 'Arco-flagellants', 'Geminae Superia'] },
  'Leagues of Votann': { free: ['Einhyr Champion'] },
  'Tyranids': { free: ['Tyrant Guard Brood'] },
  'Imperial Navy': { free: ['Voidmaster'] },
};

/** Units whose anchor names are exact unit names: the sheet lists every type ("Lord or Skorpekh Lord"), so the Ancient Destructor Lord is not one of them. */
export const EXACT_ANCHORS: Record<string, string[]> = { 'Necrons': ['Hexmark Destroyer', 'Catacomb Command Barge'], 'Orks': ['Big Mek Dakkarig'] };
export const exactAnchor = (faction: string, unitName: string) => !!EXACT_ANCHORS[faction]?.includes(unitName);

const norm = (s: string) => s.replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const count = (w: string) => numberOf(w) ?? Number(w);

const SLOT_WORD: Record<string, SlotKey> = { hq: 'hq', elite: 'elites', 'fast attack': 'fa', 'heavy support': 'hs' };

/** "Servitor squad" is the unit "Servitors": compare the names without the plural and the word squad / unit. */
const stem = (n: string) => norm(n).replace(/\b(unit of|squad|unit|brood)\b/g, '').replace(/s\b/g, '').replace(/[^a-z0-9]/g, '');
function sameUnit(a: string, b: string): boolean { return norm(a) === norm(b) || stem(a) === stem(b); }

function parseAnchor(raw: string): Anchor {
  const marked = raw.match(/^HQ units? with an? Mark of (\w+)$/i);
  if (marked) return { hq: true, mark: marked[1] };
  const hqMarked = /\(\s*HQ\s*\)/i.test(raw);
  const text = raw.replace(/\(\s*HQ\s*\)/i, '').replace(/\s+in the army$/i, '').replace(/\s+taken in an? [\w ]+ slot$/i, '').trim();
  // "Archon" is the Dark Eldar leader title; the sheet means any HQ selection by it and by "Dracon (HQ)".
  if (hqMarked || /^(HQ|Archon)$/i.test(text)) return { hq: true };
  // "Master Shaper or unit of Kroot Carnivores", "Cultists unit": the anchor is the unit name without the filler words.
  return { units: text.split(/,|\bor\b|\band\b|\//i).map(s => s.trim().replace(/^unit of\s+/i, '').replace(/(^|type)?\s+units?$/i, (m, before) => (before ? m : '')).trim()).filter(Boolean) };
}

/** The limit sentences of one datasheet that name THIS unit as their subject. */
export function textLimitsOf(unit: Unit): TextLimit[] {
  const out: TextLimit[] = [];
  const me = norm(unit.name);
  for (const g of unit.option_groups ?? []) {
    if ((g.choices ?? []).length > 0 || g.variant_link) continue;
    const h = String(g.header ?? '').trim();
    let m = h.match(/^Only (?:one|1) (.+?)(?: unit)? per army\.?$/i) ?? h.match(/^An army may only contain (?:a single|1|one) (.+?)\.?$/i);
    // The sentence names a family ("Shield-Captain"); a unit whose own name starts with it ("Shield-Captain on Jetbike") prints the same
    // sentence and shares ONE cap with the rest of the family, like BattleScribe's `shared` constraints.
    if (m && (norm(m[1]) === me || me.startsWith(norm(m[1]) + ' '))) { out.push({ kind: 'unique', label: m[1].trim() }); continue; }
    // "Can not be selected without having an Overlord in the army. Does not use up an HQ slot." (Catacomb Command Barge, Big Mek Dakkarig)
    // and "Can't be selected without a Platoon Command Squad." (Infantry Squad, Conscript Infantry Platoon).
    m = h.match(/^Can(?: ?not|['’]t) be (?:selected|taken) without (?:having )?an? ([^.]+?)(?: in the army\b|\.|$)/i);
    if (m) {
      const anchor = parseAnchor(m[1]);
      out.push({ kind: 'requires', anchor });
      const slot = h.match(/\bdoes not (?:use up|take up|occupy) an? (Elite|Fast Attack|Heavy Support|HQ)s?[ -]slot/i);
      if (slot) out.push({ kind: 'free', anchor, slot: SLOT_WORD[slot[1].toLowerCase()] });
      continue;
    }
    m = h.match(/^Can only be (?:selected|taken) if at least one other ["“]?(Troops)["”]? unit is being taken/i);
    if (m) { out.push({ kind: 'beside', slot: 'Troops' }); continue; }
    // The same exemption is worded four ways across the sheets; every wording names the subject, the anchor and the slot.
    const SLOT = '(Elite|Fast Attack|Heavy Support|HQ)s?[ -]slot';
    const freeForms: Array<[RegExp, number, number, number]> = [
      // [pattern, group of the subject, group of the anchor, group of the slot]
      [new RegExp('^For (?:every|each) (?:unit of )?(.+?)(?: selection)?,? one (.+?) (?:unit |squad )?may be (?:selected|taken) (?:that does not occupy|without using) an? ' + SLOT, 'i'), 2, 1, 3],
      [new RegExp('^(?:1|one) unit of (.+?) can be taken for (?:each|every) (.+?)\\.\\s*Does not occupy an? ' + SLOT, 'i'), 1, 2, 3],
      [new RegExp('^For (?:every|each) (.+?) you may select a unit of (.+?) that take up no ' + SLOT, 'i'), 2, 1, 3],
      // "For every Living Saint, the army may include one Geminae Superia unit that does not take up an HQ slot."  /  "... a single Einhyr Champion may be included in the army that does not take up an Elite slot."
      [new RegExp('^For (?:every|each) (?!(?:started )?\\d+ points)(?:unit of )?(.+?)(?: selection)?(?: taken in an? [\\w ]+ slot)?,? (?:the army may include )?(?:one|a single) (.+?) (?:unit |squad |brood )?(?:may be included in the army )?that does not (?:take up|occupy) an? ' + SLOT, 'i'), 2, 1, 3],
    ];
    let hit = false;
    for (const [re, si, ai, sl] of freeForms) {
      m = h.match(re);
      if (m && sameUnit(m[si], unit.name)) { out.push({ kind: 'free', anchor: parseAnchor(m[ai]), slot: SLOT_WORD[m[sl].toLowerCase()] }); hit = true; break; }
    }
    if (hit) continue;
    // "For every 500 points of game size, one Abominant may be included in the army that does not take up an Elite slot."
    m = h.match(new RegExp('^For (?:every|each)( started)? (\\d+) points(?: of)?(?: game size)?,? (?:one|a single) (.+?) (?:unit )?may be (?:included in the army|selected|taken) (?:that does not take up|that does not occupy|without using up|without using) an? ' + SLOT, 'i'));
    if (m && sameUnit(m[3], unit.name)) { out.push({ kind: 'free', anchor: { points: Number(m[2]), started: !!m[1] }, slot: SLOT_WORD[m[4].toLowerCase()] }); continue; }
    m = h.match(/^For (?:every|each) (.+?) selection,? the army may include one (.+?) unit\b/i);
    if (m && norm(m[2]) === me) out.push({ kind: 'cap', anchor: parseAnchor(m[1]) });
  }
  // The same exemptions are sometimes printed as an ability line: "Concession: One unit of Crusaders can be selected for each Missionary or
  // Preacher that does not occupy an Elite slot." / "Seneschal: For each Rogue Trader in the army, one Voidmaster may be selected that does not occupy an HQ slot."
  const SLOT_A = '(Elite|Fast Attack|Heavy Support|HQ)s?[ -]slot';
  for (const raw of unit.abilities ?? []) {
    const body = String(raw).replace(/^\s*[A-Za-z' -]{2,40}:\s*/, '').trim();
    let m = body.match(new RegExp('^One unit of (.+?) can be selected for (?:each|every) (.+?) that does not occupy an? ' + SLOT_A, 'i'));
    if (m && sameUnit(m[1], unit.name)) { out.push({ kind: 'free', anchor: parseAnchor(m[2]), slot: SLOT_WORD[m[3].toLowerCase()] }); continue; }
    // "For each Lord or Skorpekh Lord, a Hexmark Destroyer can be chosen that does not occupy an elite slot." (Royal Assassin)
    m = body.match(new RegExp('^For (?:every|each) (.+?)(?: in the army)?, (?:one|an?|a single) (.+?) (?:unit |squad )?(?:may|can) be (?:selected|taken|chosen) that does not occupy an? ' + SLOT_A, 'i'));
    if (m && sameUnit(m[2], unit.name)) { out.push({ kind: 'free', anchor: parseAnchor(m[1]), slot: SLOT_WORD[m[3].toLowerCase()] }); continue; }
    // Royal Court (Necrons) and Ringleader (Genestealer Cults): see the two kinds above.
    const steps = [...body.matchAll(new RegExp('\\bIf an? (.+?) is present, up to (\\w+) (.+?) (?:can|may) be chosen that do not occupy an? ' + SLOT_A, 'gi'))].filter(s => sameUnit(s[3], unit.name));
    if (steps.length) { out.push({ kind: 'court', steps: steps.map(s => ({ present: s[1], upTo: count(s[2]) })), slot: SLOT_WORD[steps[0][4].toLowerCase()] }); continue; }
    m = String(raw).trim().match(new RegExp('^([A-Za-z\' -]{2,40}):\\s*You may select up to (\\w+) units with this ability for a single ' + SLOT_A, 'i'));
    if (m) { out.push({ kind: 'share', ability: m[1].trim(), per: count(m[2]), slot: SLOT_WORD[m[3].toLowerCase()] }); continue; }
    // "For every \"Eightbound\" unit, you may select one Slaughterbound without using up an Elite slot." (Possessed Lord)
    m = body.match(new RegExp('^For (?:every|each) ["“]?(.+?)["”]?(?: unit)?, you may select one (.+?) without using up an? ' + SLOT_A, 'i'));
    if (m && sameUnit(m[2], unit.name)) out.push({ kind: 'free', anchor: parseAnchor(m[1]), slot: SLOT_WORD[m[3].toLowerCase()] });
  }
  return out;
}

export function textDriven(faction: string, unitName: string, kind: 'unique' | 'cap' | 'free'): boolean {
  return !!TEXT_DRIVEN[faction]?.[kind]?.includes(unitName);
}

/** True when the sentence anchors the exemption to "Infantry type unit" selections (Commissar) instead of HQ selections. */
/**
 * "They do not pay points for any army traits" (Geminae Superia, Bound by Faith, GH#350): a datasheet that says its models pay nothing for
 * the army's Traits. The unit still carries them, it is only not charged, so the price comes off at the one place the Traits are priced.
 * Read from the datasheet's own text, like the limits above: another sheet that prints the sentence gets the same reading with no code.
 */
export function paysNoTraitPoints(unit: Unit): boolean {
  return (unit.abilities ?? []).some(a => /\bdo(?:es)? not pay (?:any )?points for (?:any |the |all )?(?:army )?traits?\b/i.test(a));
}

export function infantryAnchored(unit: Unit): boolean {
  return textLimitsOf(unit).some(l => l.kind === 'free' && 'units' in l.anchor && l.anchor.units.some(n => /^infantry type unit$/i.test(n)));
}

/**
 * The names a roster entry answers to: its own, and the rank it bought ("One Lord per army can be upgraded to an Overlord for +15 points."
 * bought on a Lord makes it an Overlord too), so a sentence that names the rank finds it and a plain Lord does not count as one.
 */
export function entryNames(e: RosterEntry, unit: Unit | null | undefined): string[] {
  const names = [e.unitName];
  (unit?.option_groups ?? []).forEach((g, gi) => {
    const m = String(g.header ?? '').match(/^One .+? per army\s+(?:can|may) be upgraded to an? (.+?)(?: for \+.*)?\.?$/i);
    if (m && e.optionQty?.[gi]?.['__inline']) names.push(m[1]);
  });
  return names;
}

/** How many entries of the army the anchor names. `isHq` is the caller's own test for "occupies an HQ selection". */
export function anchorCount(anchor: Anchor, army: RosterEntry[], isHq: (e: RosterEntry) => boolean, exact = false, namesOf: (e: RosterEntry) => string[] = e => [e.unitName], markOf: (e: RosterEntry) => string | null | undefined = e => e.mark): number {
  if ('points' in anchor) return 0; // counted against the game size by the caller, see pointsCap
  if ('hq' in anchor) return army.filter(e => !e.factionSource && isHq(e) && (!anchor.mark || markOf(e) === anchor.mark)).length;
  const names = anchor.units.map(norm);
  // The sheet may say "Master Shaper" for the unit "Kroot Master Shaper": a trailing word-aligned match counts too.
  return army.filter(e => !e.factionSource && namesOf(e).map(norm).some(own => names.some(n => own === n || (!exact && own.endsWith(' ' + n))))).length;
}

/** How many copies a points-based exemption allows at this game size (0 = no limit set, the caller treats every copy as free). */
export function pointsCap(anchor: { points: number; started: boolean }, pointLimit: number): number {
  return (anchor.started ? Math.ceil : Math.floor)(pointLimit / anchor.points);
}
