import type { ArmyState, RosterEntry } from '../../types/army';
import type { FactionData } from '../../types/data';
import type { ValidationItem } from '../validators';
import { detachmentsOf } from '../detachment';
import { getArchetypeRule } from '../archetypes';
import { findArmoryItem } from '../loadout';
import { legionArmoryKeys } from '../legionArmories';
import { resolveUnit } from '../points';
import { traitTakenByUpTo } from '../traitText';
import { heresyProblems, heresyUnits, heresyView, hhLegionKey, isHeresyBook, legionsOfUnit, HH_LEGION_CHOICE_KEY, type Allegiance, type HeresyView } from '../codex_horus_heresy/legions';

/**
 * Legion and Allegiance (Index of the Horus Heresy books) for the whole army: the main detachment, the allied one, and the units either of them
 * takes from the book as a supplement. Each is one group with its own Army Customisation and the codex it stands with; the army as a whole has one
 * Allegiance. (Draft books, admins and Servitors only: English.)
 */
export interface HeresyGroup {
  book: FactionData;
  entries: RosterEntry[];
  /** The codex the entries are read through (the detachment's own). */
  codex: FactionData;
  choices: Pick<ArmyState, 'archetype' | 'legacy' | 'legacy2' | 'legacy3' | 'traitSubChoices'>;
  /** The codex the book stands with, when it is not the main army itself. */
  host: FactionData | null;
  hostArchetype?: string;
  ally: boolean;
  supplement: boolean;
}

export function heresyGroups(state: ArmyState, data: FactionData): HeresyGroup[] {
  const merged = !!state.alliedFaction && getArchetypeRule(state.archetype)?.alliedFaction === state.alliedFaction;
  return detachmentsOf(state, data, merged).flatMap(d => {
    const out: HeresyGroup[] = [];
    if (isHeresyBook(d.codex.faction)) {
      out.push({ book: d.codex, codex: d.codex, entries: d.state.army.filter(e => !e.factionSource), choices: d.state,
        host: d.ally ? data : null, hostArchetype: d.ally ? state.archetype : undefined, ally: d.ally, supplement: false });
    }
    // The archetypes that open the book as a supplement. Its host's Legacies are not Legacies of the book: only the Legion and Allegiance picks count.
    for (const [slug, book] of Object.entries(d.codex.allied ?? {})) {
      if (!isHeresyBook(book.faction)) continue;
      const entries = d.state.army.filter(e => e.factionSource === slug);
      if (getArchetypeRule(d.state.archetype)?.alliedFaction === slug) out.push({ book: book as FactionData, codex: d.codex, entries,
        choices: { archetype: '', legacy: '', legacy2: '', legacy3: '', traitSubChoices: d.state.traitSubChoices },
        host: d.codex, hostArchetype: d.state.archetype, ally: d.ally, supplement: true });
    }
    return out;
  });
}

const detachmentTraits = (state: ArmyState, g: HeresyGroup): string[] => (g.ally ? state.alliedTraitPool : state.traitPool) ?? [];

const unitsOf = (g: HeresyGroup) => heresyUnits(g.entries, e => resolveUnit(e, g.codex), e => e.armory.map(a => findArmoryItem(g.book, a, false)?.desc));

/** The Legion and Allegiance a group has right now: what the Army Customisation screen shows next to the two pickers. */
export const heresyGroupView = (g: HeresyGroup): HeresyView => heresyView(g.book, g.choices, unitsOf(g), g.host?.faction, g.hostArchetype);

/** "<World Eaters Legion> units must have the Mark of Khorne ... <Night Lords Legion> ... units must have the Mark of Chaos Undivided or no mark." (with the Chaos Space Marines codex) */
const LEGION_MARKS: Record<string, string> = { 'world eaters': 'Khorne', 'emperors children': 'Slaanesh', 'thousand sons': 'Tzeentch', 'death guard': 'Nurgle' };
const UNDIVIDED_LEGIONS = ['night lords', 'word bearers', 'iron warriors', 'alpha'];

export function validateHeresyRules(state: ArmyState, data: FactionData, items: ValidationItem[]): void {
  const say = (text: string) => items.push({ type: 'error', text });
  const sides: Array<{ who: string; side: Allegiance }> = [];
  for (const g of heresyGroups(state, data)) {
    const units = unitsOf(g);
    const of = g.ally ? 'Allied detachment: ' : '';
    for (const p of heresyProblems(g.book, g.choices, units, g.host?.faction, g.hostArchetype)) say(of + p);
    if (!g.supplement) {
      const own = { ...state, ...g.choices, traitPool: detachmentTraits(state, g) };
      for (const e of g.entries) {
        // "... may access that Legacy's Armory": what was bought from the Armory of a Legion the unit or the army has left.
        const open = legionArmoryKeys(e, own, g.codex), shut = e.armory.filter(a => a.source in g.codex.armory_legions && !open.includes(a.source));
        if (shut.length) say(`${of}${e.unitName} has no access to the Armory of ${shut.map(a => `${a.source} (${a.itemName})`).join(', ')}.`);
      }
      for (const name of own.traitPool) {
        const max = traitTakenByUpTo(g.codex.traits.find(t => t.name === name)?.desc), takers = g.entries.filter(e => (e.optInTraits ?? []).includes(name));
        if (max !== null && takers.length > max) say(`${of}up to ${max} units may take ${name}, and ${takers.length} have it: ${takers.map(e => e.unitName).join(', ')}.`);
      }
    }
    const { allegiance } = heresyView(g.book, g.choices, units, g.host?.faction, g.hostArchetype);
    if (allegiance) sides.push({ who: g.ally ? 'the allied detachment' : g.supplement ? 'the supplement' : 'the main army', side: allegiance });
    if (g.supplement && g.host?.faction === 'Chaos Space Marines') {
      const picked = g.choices.traitSubChoices?.[HH_LEGION_CHOICE_KEY];
      g.entries.forEach(e => {
        const unit = resolveUnit(e, g.codex);
        const legion = [...legionsOfUnit(unit, g.book), ...(picked ? [picked] : [])].map(hhLegionKey)[0];
        if (!legion) return;
        const mark = unit?.locked_mark ?? e.mark, need = LEGION_MARKS[legion];
        if (need && mark !== need) say(`${of}${e.unitName} must have the Mark of ${need}: it belongs to the Legion that has it.`);
        if (UNDIVIDED_LEGIONS.includes(legion) && mark && mark !== 'Undivided') say(`${of}${e.unitName} must have the Mark of Chaos Undivided or no Mark: that is what its Legion may take.`);
      });
    }
  }
  const other = sides.find(s => s.side !== sides[0].side);
  if (other) say(`An army is a Traitor army or a Loyalist army, not both: ${sides[0].who} is ${sides[0].side}, ${other.who} is ${other.side}.`);
}
