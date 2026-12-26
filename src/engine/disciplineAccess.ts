import { isLegacyPowerList } from './legacies';
import type { FactionData, Power, Unit } from '../types/data';
import type { RosterEntry } from '../types/army';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { CHAOS_MARKS_GOD_STUBS } from '../types/keywords';
import { getArchetypeRule } from './archetypes';
import { SM_LEGACY_DISC_MAP } from './codex_space_marines/legacies';
import { hasAllMarksVariant } from './slotOverrides';

/**
 * Which psychic disciplines a unit may take powers from. ONE answer for the powers window (what it offers) and the army check (what it accepts). They
 * were two copies of the same list of exceptions, and the check did not know that an Ascended Daemon Prince has every Mark: it reported a discipline
 * the window had offered.
 */
export interface DisciplineContext {
  archetype: string;
  legacy: string;
  legacy2: string;
  /** The Legacies the unit itself belongs to: those of its detachment, or the one of a Shattered Legions unit. */
  unitLegacies: string[];
}

export const isGeneralDiscipline = (name: string): boolean => Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, name);

const only = (name: string, word: string) => { const lc = name.toLowerCase(); return lc.includes(word) && lc.includes('only'); };
export const isCultOnlyDiscipline = (name: string): boolean => only(name, 'cult');

export function allowedDisciplines(
  unit: Unit, item: RosterEntry, data: FactionData, c: DisciplineContext,
): { disciplines: Array<[string, Power[]]>; itemOnlyGeneral: Set<string> } {
  const effectiveMark = unit.locked_mark ?? getArchetypeRule(c.archetype)?.forcedMark ?? item.mark;
  const allMarks = hasAllMarksVariant(item, unit) || !!item.blackCrusadeHQ;
  const has = (name: string) => item.armory.some(a => a.itemName === name);
  // GH#85: the Armory item "Cult initiate" is an EXCHANGE, it adds the Cult Powers to what the psyker already has. Only a unit that is a cult
  // initiate on its DATASHEET (Dark Commune) knows Cult Powers and nothing else.
  const cultPowersOnly = !!unit.is_cult_initiate;
  const canTakeCultPowers = cultPowersOnly || has('Cult initiate');
  // "Counts as Chaos" archetypes (Traitor Guard, Dark Mechanicum): the Chaos disciplines REPLACE the codex's own (author, 2026-07-19).
  const grant = data.archetype_armory?.grantsMarks ? data.archetype_armory : null;

  const own = Object.entries((grant ? grant.disciplines : data.disciplines) ?? {}).filter(([name]) => {
    if (isLegacyPowerList(data, name)) return false;   // known through the Legacy, never chosen
    if (isCultOnlyDiscipline(name)) return canTakeCultPowers;
    if (cultPowersOnly) return false;
    const god = CHAOS_MARKS_GOD_STUBS.find(m => only(name, m));
    if (god) return allMarks || effectiveMark?.toLowerCase() === god;
    if (name.includes('(Legacy)')) {
      const required = data.faction === 'Space Marines' ? SM_LEGACY_DISC_MAP[name] : undefined;
      return required ? c.legacy === required || c.legacy2 === required : !!(c.legacy || c.legacy2);
    }
    return !data.faction.startsWith('Horus Heresy:') || heresyDisciplineOpen(name, unit, item, data, c);
  }) as Array<[string, Power[]]>;

  // 'General' holds only Smite, which every psyker knows already.
  const general = (cultPowersOnly ? [] : Object.entries(GENERAL_DISCIPLINES).filter(([, ps]) => ps.some(p => p.name !== 'Smite'))) as Array<[string, Power[]]>;
  let list = [...general, ...own];
  const itemOnlyGeneral = new Set<string>();

  if (data.faction === 'Chaos Daemons') {
    // Each datasheet says which disciplines it knows ("the discipline of Change"); "a chosen discipline" and "any discipline" (Mark of Tzeentch) are all. "Interdimensional Knowledge"
    // ("2 additional psychic powers from any general psychic discipline") opens the general ones for a unit that has none: power by power, never whole.
    const line = ((unit.abilities ?? []).find(a => /^psyker:/i.test(a)) ?? '').toLowerCase();
    if (line && !/(?:chosen|any) discipline/.test(line)) {
      const nativeGenerals = line.includes('all general disciplines'), byItem = has('Interdimensional Knowledge');
      if (!nativeGenerals && byItem) for (const [d] of general) itemOnlyGeneral.add(d);
      list = list.filter(([name]) => {
        if (isGeneralDiscipline(name)) return nativeGenerals || byItem;
        const own = ['change', 'decay', 'excess'].find(d => name.toLowerCase().includes(d));
        return !own || line.includes(`discipline of ${own}`);
      });
    }
  }
  // "Powers of the C'tan: ... knows all the powers from the list of C'tan powers": no Necron psyker has a general discipline.
  if (data.faction === 'Necrons') list = list.filter(([name]) => !isGeneralDiscipline(name));
  if (data.faction === 'Eldar') {
    const owner: Record<string, boolean> = {
      'warlocks only': unit.name === 'Warlocks', 'farseers only': unit.name === 'Farseer', 'wraithseer only': unit.name === 'Wraithseer', 'ynnari only': c.archetype === 'Ynnari',
    };
    list = list.filter(([name]) => { const k = Object.keys(owner).find(o => name.toLowerCase().includes(o)); return !k || owner[k]; });
  }
  return { disciplines: list, itemOnlyGeneral };
}

/** Horus Heresy: "Bladesinging (Khenetai upgrade)", "Numerology (Legion Tactical Squad)", "Stormcalling (White Scars)": who the brackets say it is for. */
function heresyDisciplineOpen(name: string, unit: Unit, item: RosterEntry, data: FactionData, c: DisciplineContext): boolean {
  const [, title, forWhom] = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(name) ?? [];
  if (!forWhom || forWhom === 'Anathemata') return true;   // the Esoterist's own discipline is open to any psyker
  const upgrade = /^(.+) upgrade$/.exec(forWhom)?.[1];
  if (upgrade) return unit.option_groups.some((g, gi) => g.choices.some((ch, ci) => ch.name === upgrade && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
  if (Object.prototype.hasOwnProperty.call(data.units, forWhom)) return unit.name === forWhom;
  // "The army has access to the White Scars Armory and the Stormcalling psychic discipline."
  return c.unitLegacies.some(l => data.legacies.find(x => x.name === l)?.desc?.includes(`the ${title} psychic discipline`));
}
