import type { ArchetypeRule } from '../archetypes/base';
import { BASE, dropPodArchetype } from '../archetypes/base';

const r = (over: Partial<ArchetypeRule>): ArchetypeRule => ({ ...BASE, ...over });


/**
 * Horus Heresy Loyal / Traitor books (alpha): the slot effects of each archetype that the rule table can carry, with the names the sheets use now
 * (the nine general archetypes of Custom40k plus one per Legion). Only structure is modelled here (which units count as Troops, slot caps); movement,
 * reserve, weapon-swap and ability lines stay as the sheet's text. "Drop Pod Assault" carries a " (HH)" suffix (see scratch_cx/hh_codex/build_customisation.cjs)
 * so the lookup by name cannot confuse it with the Space Marines archetype. The Legion archetypes force their Legacy through their own text ('Must select "Legacy of X"').
 */
export const HH_ARCHETYPES: Record<string, ArchetypeRule> = {
  'Armoured Spearhead': r({ requiresLegacy: true, troopsRemap: ['Legion Predator'], elitesRemap: ['Legion Sicaran'], slotCaps: [{ slot: 'Heavy Support', max: 1 }] }),   // "Only a single Heavy Support choice may be taken"
  'Brethren of Iron': r({ requiresLegacy: true, alliedFaction: 'horus_heresy_mechanicum', alliedMarkFilter: 'all', alliedUnitsOnly: ['Castellax Battle-Automata', 'Domitar Battle-Automata', 'Arlatax Battle-Automata', 'Vorax Battle-Automata', 'Vulturax Stratos-Automata', 'Thanatar Siege-Automata'], cortexPerCybernetica: 3 }),   // "access to all <Cybernetica> units from the Horus Heresy Mechanicum supplement" (the Mechanicum book, not Forces of the Machine God)
  // TeCrisis's draft of 2026-12-13 replaced Death from Above with these three. Only structure is modelled; the transport / embark / reserve / Allied Detachment lines stay as the sheet's text.
  "Angel's Wrath": r({ requiresLegacy: true, transportRemap: ['Storm Eagle'], everyUnitFliesOrEmbarks: true }),   // "Storm Eagle Gunships may be taken as Dedicated Transports"; the embark lines stay as the sheet's text
  'Skyhunter Phalanx': r({ requiresLegacy: true, troopsRemap: ['Legion Sky-hunter Squadron', 'Proteus Land Speeder Squadron'], onlyAntiGravVehicles: true }),   // "Sky-hunter Squadrons and Proteus Land speeder squadrons become Troops"
  'Fury of the Ancients': r({ requiresLegacy: true, requiresHqUnits: [['Legion Contemptor Dreadnought']], unitPatch: { units: ['Legion Contemptor Dreadnought', 'Castra Ferrum Dreadnought'], maxModels: 3 }, hqPromotion: { unitNameContains: 'Contemptor Dreadnought', grantsAbilities: ['Ward(4+)'] }, slotCaps: [{ slot: 'Heavy Support', max: 1 }, { slot: 'Fast Attack', max: 1 }] }),   // "Only a single Heavy Support choice and a single Fast Attack choice"
  'Drop Pod Assault (HH)': { ...dropPodArchetype('Legion Drop Pod'), requiresLegacy: true },
  'Legion Specialists': r({ requiresLegacy: true, hqOverride: [1, 3] }),   // 1-3 HQ in the first AOP (the extra Elite is gone, 13 Nov)
  'Outrider Phalanx': r({ requiresLegacy: true, troopsRemap: ['Outrider Squadron', 'Legion Sky-hunter Squadron'], lowMoveMustEmbark: {} }),
  'Pride of the Legion': r({ requiresLegacy: true, troopsRemap: ['Legion Veteran Squad', 'Legion Terminator Cataphractii Squad', 'Legion Tartaros Terminator Squad'], troopsCount: 'remap', transportRemap: ['Land Raider Carrier'], slotCaps: [{ slot: 'Heavy Support', max: 1 }, { slot: 'Fast Attack', max: 1 }] }),
  'Recon Demi-Company': r({ requiresLegacy: true, troopsRemap: ['Legion Scout Squad', 'Seeker Squad'], troopsCount: 'remap', slotCaps: [{ slot: 'Fortification', max: 0 }] }),
  'Underworld Assault': { ...dropPodArchetype('Legion Termite'), requiresLegacy: true },
  // the Legion archetypes: their weapon and ability lines are text; the ones that make a unique unit of the Legion Troops (and the only one that counts towards the 25%) are in the table
  'Dark Angels': r({ troopsRemap: ['Dreadwing Interemptor Squad'], troopsCount: 'remap' }),
  'White Scars': r({ troopsRemap: ["Falcon's Claws Squad"], troopsCount: 'remap' }),
  'Imperial Fists': r({ troopsRemap: ['Phalanx Warder Squad'], troopsCount: 'remap' }),
  'Blood Angels': r({ troopsRemap: ['Crimson Paladins Squad'], troopsCount: 'remap' }),
  'Iron Hands': r({ troopsRemap: ['Medusan Immortal Squad'], troopsCount: 'remap' }),
  'Salamanders': r({ troopsRemap: ['Pyroclast Squad'], troopsCount: 'remap' }),
  'Raven Guard': r({ troopsRemap: ['Dark Fury Squad'], troopsCount: 'remap' }),
  "Emperor's Children": r({ troopsRemap: ['Kakophoni Squad'], troopsCount: 'remap' }),
  'Iron Warriors': r({ troopsRemap: ['Iron Circle Maniple'], troopsCount: 'remap' }),
  'Night Lords': r({ troopsRemap: ['Night Raptor Squad'], troopsCount: 'remap' }),
  'World Eaters': r({ troopsRemap: ['Rampager Squad'], troopsCount: 'remap' }),
  'Word Bearers': r({ troopsRemap: ['Gal Vorbak'], troopsCount: 'remap' }),
  'Death Guard': r({ troopsRemap: ['Legion Veteran Squad'], troopsCount: 'remap' }),
  'Alpha Legion': r({ troopsRemap: ['Headhunter Kill Team'], troopsCount: 'remap' }),
  'Thousand Sons': r({ troopsRemap: ['Castellax-Achea Automata'], troopsCount: 'remap' }),
  // Space Wolves, Ultramarines and Sons of Horus have a unique unit that is Troops by itself (Grey Slayer Pack, Praetorian Breacher Squad, Reaver Attack Squad): their archetype has no Troops line; the rule is empty on purpose (it exists so the table is complete)
  'Space Wolves': r({}),
  'Ultramarines': r({}),
  'Sons of Horus': r({}),
  // The Mechanicum book (alpha): what the rule table can carry; the ratio lines (more Cybernetica than not, more Castellax/Vorax than other Troops) stay as the sheet's text.
  // "Dark Mechanicum (HH)" carries the suffix because the Adeptus Mechanicus archetype of the same name already exists.
  'Dark Mechanicum (HH)': r({ bannedKeywords: ['Ordo Reductor'] }),   // the four W Orders are no longer Armory items (the sheet moved them to the Magos Prime): they are gated by the Servants of the Warmaster Legacy, see build_mech_options.cjs
  // Sheet (TeCrisis draft, 2026-12-10): "Ursarax Cohort units become Troops choices. Only Thallax Cohort and Ursarax Cohort units count towards the 25% Troops limitation."
  'Ordo Reductor War Covenant': r({ requiresHqUnits: [['Magos Reductor']], troopsRemap: ['Ursarax Cohort', 'Thallax Cohort'], troopsCount: 'remap' }),
  'Legio Cybernetica Battle Cohort': r({ requiresHqUnits: [['Magos Dominus']], bannedKeywords: ['Ordo Reductor'] }),
  'Mandate of the Archmandrite': r({}),
  // "Only <Skitarii> or <Secutarii> units count towards the 25% Troops limitation": the three Troops units with those keywords.
  'Magii of the Autokratoris': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Ordinator' }, bannedKeywords: ['Cybernetica'], troopsRemap: ['Secutarii Hoplites', 'Secutarii Peltasts', 'Skitarii Battle-Pilgrym Corpus'], troopsCount: 'remap' }),
  // "Vorax Battle-Automata may be taken as Troops ... May take only one Heavy Support." (the Castellax/Vorax majority stays the sheet's text)
  // Tech-Priest Auxilia as Troops "must take the Enginseer upgrade" stays the sheet's text.
  'Magii of the Macrotek': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Makrotek' }, bannedKeywords: ['Cybernetica'], troopsRemap: ['Tech-Priest Auxilia'], slotBonus: [{ slot: 'Fortification', add: 1 }] }),
  // "A single Thanatar Siege-Automata may be taken as a HQ choice. This unit must take the Thanatar Calix Siege-Automata upgrade."
  'Cult of the Myrmidon': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Myrmidax' }, bannedKeywords: ['Ordo Reductor'], bannedSlots: ['Flyers'], troopsRemap: ['Myrmidon Secutor Host'], elitesRemap: ['Myrmidon Destructor Host'], hqPromotion: { unitNameContains: 'Thanatar', requiresChoice: 'Thanatar Calix Siege-Automata' } }),
  'Stataraga': r({ bannedKeywords: ['Ordo Reductor'], troopsRemap: ['Vorax Battle-Automata'], slotCaps: [{ slot: 'Heavy Support', max: 1 }] }),
  // Shattered Legions: three Legacies and ONE Trait ("The army has access to one Trait only, instead of the usual two"); Blackshields: the Legacy of the Sundered plus the Armory of one Legion (second Legacy, only its Armory)
  'Shattered Legions': r({ twoLegacies: true, threeLegacies: true, archetypeTraitBonus: -1 }),
  'Blackshields': r({ twoLegacies: true, legacy2ArmoryOnly: true, archetypeTraitBonus: -1, troopsRemap: ['Legion Veteran Squad'], troopsCount: 'remap' }),
};

/** The Legacies of these books give no Troops of their own any more (the Legion archetypes do). Kept as an empty table for the lookup in archetypes/index.ts. */
export const HH_LEGACY_TROOPS: Record<string, string[]> = {};

// ---------------------------------------------------------------------------------------------------------------------------------
// The mark of the Legion. The Legacy of the army gives it to EVERY unit, with all it brings (stats, abilities, its price), like a Mark of Chaos in the Chaos
// Space Marines; a special unit of a Legion has that Legion's mark locked. The values come from the Index of the sheet (build_customisation.cjs -> legion_marks).
// ---------------------------------------------------------------------------------------------------------------------------------
export interface LegionMark {
  legionTerm: NonNullable<ArchetypeRule['legionTerm']>;
  statMods: NonNullable<ArchetypeRule['statMods']>;
  /** Abilities every creature / every vehicle gains with the mark (Warded, Infiltrator for infantry only...). */
  creatureAbilities: string[];
  vehicleAbilities: string[];
  infantryOnlyAbilities: boolean;
  /** A character model, squad leader or Monstrous Creature becomes a psyker (Thousand Sons, Word Bearers). */
  makesPsykerChars: boolean;
  /** The Legion this mark belongs to (the mark badge of the card). */
  legion: string;
}

const REGISTRY = new Map<string, { legionOfLegacy: Record<string, string>; marks: Record<string, LegionMark> }>();

/** Called by the loader of a Horus Heresy book with its archetypes.json: the Legacy -> Legion map and the marks. */
export function registerHhMarks(faction: string, legacies: Array<{ name: string; armory_key?: string | null; legion?: string | null }>, legionMarks: Record<string, any> | undefined): void {
  const legionOfLegacy: Record<string, string> = {};
  for (const l of legacies) if (l.legion || l.armory_key) legionOfLegacy[l.name] = (l.legion || l.armory_key) as string;
  const marks: Record<string, LegionMark> = {};
  for (const [legion, m] of Object.entries<any>(legionMarks ?? {})) {
    const statMods: NonNullable<ArchetypeRule['statMods']> = [
      ...(m.all?.stat_mod ?? []).map((s: any) => ({ stat: s.stat, delta: s.delta, creatureOnly: true })),
      ...(m.char?.stat_mod ?? []).map((s: any) => ({ stat: s.stat, delta: s.delta, characterOrMonsterOnly: true, creatureOnly: true })),
      ...(m.veh?.stat_mod ?? []).map((s: any) => ({ stat: s.stat, delta: s.delta, vehicleOnly: true })),
    ];
    marks[legion] = {
      legion,
      legionTerm: { name: legion, abbr: m.abbr, note: m.note, perWound: 0, perModel: m.cost.unit, perCharacter: m.cost.char, vehicleFlat: m.cost.vehicle },
      statMods,
      creatureAbilities: m.all?.grants_abilities ?? [],
      vehicleAbilities: m.veh?.grants_abilities ?? [],
      infantryOnlyAbilities: !!m.all?.infantry_only,
      makesPsykerChars: !!m.char?.makes_psyker,
    };
  }
  REGISTRY.set(faction, { legionOfLegacy, marks });
}

/** Where the Legion an army picks WITHOUT a Legacy is kept: a sub-choice of the army, so it travels with every save, export and cloud save. */
export const HH_LEGION_CHOICE_KEY = '__hh_legion__';

/** The name a Legion keyword and a Legacy's Legion share: lower case, no apostrophe, no trailing "Legion" ("<Night Lords Legion>" and "Night Lords", "Alpha Legion" and "Alpha"). */
export function hhLegionKey(name: string): string {
  return name.toLowerCase().replace(/[\u2019']/g, '').replace(/\s+legion$/, '').trim();
}

/** The Legions of a book, as hhLegionKey names: the Legion of every Legacy that has one. Empty for a book that is not registered. */
export function hhLegionKeys(faction: string): Set<string> {
  return new Set(Object.values(REGISTRY.get(faction)?.legionOfLegacy ?? {}).map(hhLegionKey));
}

/** The Legion a Legacy confers, as a hhLegionKey name; null when the Legacy confers none (Legacy of the Sundered) or the book is not registered. */
export function hhLegionKeyOfLegacy(faction: string, legacy: string | null | undefined): string | null {
  const l = REGISTRY.get(faction)?.legionOfLegacy[legacy ?? ''];
  return l && hhLegionKey(l) !== 'blackshields' ? hhLegionKey(l) : null;
}

/**
 * The mark that applies to a unit of an army: the Legion of the army's Legacy (the Legacy of the unit itself in Shattered Legions / Blackshields), or the Legion
 * a special unit belongs to (its mark is locked). Only the two alpha books have them.
 */
export function hhMarkFor(legacy: string | null | undefined, faction: string, unit?: { requires_legacy?: string; name?: string } | null): LegionMark | null {
  if (!faction?.startsWith('Horus Heresy:')) return null;
  const reg = REGISTRY.get(faction);
  if (!reg) return null;
  const legion = reg.legionOfLegacy[unit?.requires_legacy ?? legacy ?? ''];
  const mark = legion ? reg.marks[legion] ?? null : null;
  // a special unit of a Legion (it needs that Legacy): its mark is locked and its profile and price already include it - it carries the mark, no second bonus and no second charge
  if (mark && unit?.requires_legacy) {
    return { ...mark, statMods: [], creatureAbilities: [], vehicleAbilities: [], makesPsykerChars: false, legionTerm: { ...mark.legionTerm, perModel: 0, perCharacter: 0, vehicleFlat: 0 } };
  }
  return mark;
}

