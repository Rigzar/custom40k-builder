/**
 * ONE reader for the limit sentences a datasheet prints as an option line with nothing to pick:
 *
 *   unique  "Only one Shield-Captain per army."                                    -> a second copy is an error
 *   cap     "For every Dracon (HQ) selection, the army may include one Kabalite Trueborn unit."  -> at most one per HQ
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
import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';

export type Anchor = { hq: true } | { units: string[] };
export type TextLimit =
  | { kind: 'unique'; label: string }
  | { kind: 'cap'; anchor: Anchor }
  | { kind: 'free'; anchor: Anchor; slot: 'hq' | 'elites' | 'fa' | 'hs' };

/** faction -> unit names whose text limits this reader enforces (see MIGRATION above). */
export const TEXT_DRIVEN: Record<string, { unique?: string[]; cap?: string[]; free?: string[] }> = {
  // Both datasheets print "Only one Shield-Captain per army.": one cap shared by the two (Rigzar, 2026-12-21).
  'Adeptus Custodes': { unique: ['Shield-Captain', 'Shield-Captain on Jetbike'] },
  'Dark Eldar': { cap: ['Court of the Archon', 'Kabalite Trueborn'] },
  'Imperial Guard': { free: ['Preacher'] },
};

const norm = (s: string) => s.replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const SLOT_WORD: Record<string, 'hq' | 'elites' | 'fa' | 'hs'> = { hq: 'hq', elite: 'elites', 'fast attack': 'fa', 'heavy support': 'hs' };

function parseAnchor(raw: string): Anchor {
  const hqMarked = /\(\s*HQ\s*\)/i.test(raw);
  const text = raw.replace(/\(\s*HQ\s*\)/i, '').trim();
  // "Archon" is the Dark Eldar leader title; the sheet means any HQ selection by it and by "Dracon (HQ)".
  if (hqMarked || /^(HQ|Archon)$/i.test(text)) return { hq: true };
  return { units: text.split(/,|\bor\b|\band\b|\//i).map(s => s.trim()).filter(Boolean) };
}

/** The limit sentences of one datasheet that name THIS unit as their subject. */
export function textLimitsOf(unit: Unit): TextLimit[] {
  const out: TextLimit[] = [];
  const me = norm(unit.name);
  for (const g of unit.option_groups ?? []) {
    if ((g.choices ?? []).length > 0 || g.variant_link) continue;
    const h = String(g.header ?? '').trim();
    let m = h.match(/^Only (?:one|1) (.+?) per army\.?$/i) ?? h.match(/^An army may only contain (?:a single|1|one) (.+?)\.?$/i);
    // The sentence names a family ("Shield-Captain"); a unit whose own name starts with it ("Shield-Captain on Jetbike") prints the same
    // sentence and shares ONE cap with the rest of the family, like BattleScribe's `shared` constraints.
    if (m && (norm(m[1]) === me || me.startsWith(norm(m[1]) + ' '))) { out.push({ kind: 'unique', label: m[1].trim() }); continue; }
    m = h.match(/^For (?:every|each) (.+?) selection,? one (.+?) (?:unit )?may be selected that does not occupy an? (Elite|Fast Attack|Heavy Support|HQ)s? slot/i);
    if (m && norm(m[2]) === me) { out.push({ kind: 'free', anchor: parseAnchor(m[1]), slot: SLOT_WORD[m[3].toLowerCase()] }); continue; }
    m = h.match(/^For (?:every|each) (.+?) selection,? the army may include one (.+?) unit\b/i);
    if (m && norm(m[2]) === me) out.push({ kind: 'cap', anchor: parseAnchor(m[1]) });
  }
  return out;
}

export function textDriven(faction: string, unitName: string, kind: 'unique' | 'cap' | 'free'): boolean {
  return !!TEXT_DRIVEN[faction]?.[kind]?.includes(unitName);
}

/** True when the sentence anchors the exemption to "Infantry type unit" selections (Commissar) instead of HQ selections. */
export function infantryAnchored(unit: Unit): boolean {
  return textLimitsOf(unit).some(l => l.kind === 'free' && 'units' in l.anchor && l.anchor.units.some(n => /^infantry type unit$/i.test(n)));
}

/** How many entries of the army the anchor names. `isHq` is the caller's own test for "occupies an HQ selection". */
export function anchorCount(anchor: Anchor, army: RosterEntry[], isHq: (e: RosterEntry) => boolean): number {
  if ('hq' in anchor) return army.filter(e => !e.factionSource && isHq(e)).length;
  const names = new Set(anchor.units.map(norm));
  return army.filter(e => !e.factionSource && names.has(norm(e.unitName))).length;
}
