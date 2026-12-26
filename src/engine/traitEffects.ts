import type { FactionData, Unit } from '../types/data';
import { readsTraitText, traitPicksLegion, traitTextEffects } from './traitText';
import { legionsOfBook } from './codex_horus_heresy/legions';
import { CSM_TRAIT_EFFECTS } from './codex_csm/traits';
import { CD_TRAIT_EFFECTS } from './codex_chaos_daemons/traits';
import { SM_TRAIT_EFFECTS } from './codex_space_marines/traits';
import { SORORITAS_TRAIT_EFFECTS } from './codex_adeptus_sororitas/traits';
import { ORKS_TRAIT_EFFECTS } from './codex_orks/traits';
import { GSC_TRAIT_EFFECTS } from './codex_genestealer_cults/traits';
import { ELDAR_TRAIT_EFFECTS } from './codex_eldar/traits';
import { VOTANN_TRAIT_EFFECTS } from './codex_leagues_of_votann/traits';
import { ADMECH_TRAIT_EFFECTS } from './codex_adeptus_mechanicus/traits';
import { IG_TRAIT_EFFECTS } from './codex_imperial_guard/traits';
import { TAU_TRAIT_EFFECTS } from './codex_tau_empire/traits';
import { NECRONS_TRAIT_EFFECTS } from './codex_necrons/traits';
import { DARK_ELDAR_TRAIT_EFFECTS } from './codex_dark_eldar/traits';
import { HARLEQUIN_TRAIT_EFFECTS } from './codex_harlequins/traits';

export type AppliesTo = 'all' | 'creature' | 'vehicle' | 'character' | 'infantry' | 'monster' | 'psyker';

export type TraitEffect =
  | { type: 'stat_mod';       stat: string; delta: number;                                applies_to: AppliesTo }
  | { type: 'inv_save';       value: number;                                               applies_to: AppliesTo }
  | { type: 'unit_ability';   name: string; desc?: string;                                applies_to: AppliesTo }
  /** `if_ability`: only weapons whose own abilities already name it (AdMech Scarifying Weaponry: "Radiation weapons (any weapon with
   *  the 'Rad' ability) gain Deadly(6+)"). */
  | { type: 'weapon_ability'; name: string; weapon_type?: 'ranged' | 'melee' | 'bolt'; if_ability?: string;
      /** ... and that do not have this one yet: "weapons with AT(X) gains Armorbane(1) if it does not already have Armorbane(X)". */
      unless_ability?: string;
      /** Only weapons whose NAME matches, and none of this type: "with Las weapons. Does not apply to 'Heavy' weapons." */
      weapon_name?: RegExp; not_type?: string; applies_to: AppliesTo }
  /** "The unit's weapons increase their range by 3\"" (Necron Solar Fury): added to every ranged weapon's range. */
  | { type: 'weapon_range'; delta: number; applies_to: AppliesTo }
  /** The unit is a psyker that knows 1 power of its choice (Horus Heresy, Thousand Sons Legion). */
  | { type: 'psyker'; applies_to: AppliesTo }
  /** One Veteran ability more, or one for a unit that has none (Horus Heresy, Alpha Legion "Mutable Tactics"). */
  | { type: 'veteran_ability'; applies_to: AppliesTo }
  /** A range increase named per weapon: "Hand flamers gain 1.5\" range, Flamers gain 3\" range and Heavy flamers gain 6\" range" (Sororitas Rites of
   *  Fire), "All markerlights of the unit increase their range by 12\"" (Tau Blacklight Markers). `name` is matched against the weapon's own name. */
  | { type: 'weapon_range_by_name'; weapons: Array<{ name: RegExp; delta: number }>; applies_to: AppliesTo }
  /**
   * The trait hands the unit an item from its own faction's general Armory, free of charge —
   * e.g. IG "Heavy Infantry": "The unit gains Krak grenades and Plate armor." `item` must match
   * an Armory entry by name; weapons are added to the profile, equipment runs through
   * parseEquipMods like a bought item (so "4+ armor save" text actually moves the save).
   */
  | { type: 'grant_armory_item'; item: string;                                          applies_to: AppliesTo }
  /**
   * The trait gives every unit that carries `replaces` a free swap into `into` — a real option
   * group on the card, not a sentence.
   *
   * ONE trait in the game is worded this way, Imperial Guard's CLOSE COMBAT SPECIALISTS: "Each
   * model may swap their Lasgun for a Las pistol and a Close combat weapon." It was filed as a
   * `unit_ability`, so the text appeared and the swap did not exist. Reported by Skele on
   * Discord, 2026-09-24: "i cannot change the lasgun to las-pistol and ccw in the builder... you
   * say in battle - when 'lasgun' appears in a datasheet i substitute it as 'laspistol', and i
   * have a ccw - though being able to change that in the army builder would be nice."
   *
   * The group is only offered to a unit whose own loadout names `replaces`, which is what the
   * word "their" in the trait text means, and it is appended AFTER the datasheet's own groups so
   * no saved list's option indices move (see [[feedback_reordering_choices_breaks_saved_lists]]).
   */
  | { type: 'grant_option_group'; replaces: string; into: string[]; header: string;      applies_to: AppliesTo };

/**
 * A line of a codex's Trait table: an effect, or `own_text`, which shows the Trait's own sentence as the sheet prints it (for a rule that is played
 * at the table and changes no number). The tables never carry a rule text of their own: an ability the Trait hands out is given by NAME, and its text
 * is the one every other card uses. `scripts/check_trait_texts.ts` holds them to it.
 */
export type TraitRule = TraitEffect | { type: 'own_text'; applies_to: AppliesTo };

function effectApplies(effect: TraitRule, unit: Unit): boolean {
  switch (effect.applies_to) {
    case 'all':       return true;
    case 'creature':  return !unit.is_vehicle;
    case 'vehicle':   return unit.is_vehicle;
    case 'character': return unit.is_character;
    case 'infantry':  return !unit.is_vehicle && !unit.is_monster && !unit.is_character;
    case 'monster':   return unit.is_monster;
    case 'psyker':    return unit.is_psyker;
    default:          return false;
  }
}

/**
 * Traits that say "Select one improvement/Adaptation": the army picks ONE of the listed options (Dominic 2026-11-15: Cursed
 * Founding applies it to the whole army, Abhuman Auxiliaries to the creature units that take the trait). The pick lives in
 * ArmyState.traitSubChoices; until one is picked the trait keeps its summary text and gives nothing.
 * The option names and texts are the sheet's own (data/parsed/<faction>/archetypes.json).
 */
export const TRAIT_SUB_EFFECTS: Record<string, Record<string, TraitRule[]>> = {
  // Space Marines
  'Cursed Founding': {
    'Apparitions': [
      { type: 'own_text', applies_to: 'creature' },
      { type: 'unit_ability', name: 'Deep Strike', applies_to: 'creature' },
      { type: 'unit_ability', name: 'Warded', applies_to: 'creature' },
    ],
    'Aura of Doom': [{ type: 'unit_ability', name: 'Terrifying(-2)', applies_to: 'creature' }],
    'Berserkers': [{ type: 'unit_ability', name: 'Blind Rage', applies_to: 'creature' }],
    'Immolation': [{ type: 'unit_ability', name: 'Retribution(2)', applies_to: 'creature' }],
    'Ossific Blades': [{ type: 'grant_armory_item', item: 'Ossific Blades', applies_to: 'creature' }],
  },
  // Imperial Guard
  'Abhuman Auxiliaries': {
    'Afriel Strain': [{ type: 'unit_ability', name: 'They Shall Know No Fear', applies_to: 'creature' }],
    'Beasts': [{ type: 'unit_ability', name: 'Furious Charge', applies_to: 'creature' }],
    'Gland Warriors': [
      { type: 'stat_mod', stat: 'S', delta: 2, applies_to: 'creature' },
      { type: 'own_text', applies_to: 'creature' },
    ],
    'Nightsiders': [{ type: 'unit_ability', name: 'Acute Senses', applies_to: 'creature' }],
    'Slave Levies': [{ type: 'unit_ability', name: 'Unyielding', applies_to: 'creature' }],
  },
  // T'au Empire (Kroot units only: traitScope.ts reads it from the text)
  'Signature Evolutionary Adaption': {
    'Bold': [{ type: 'stat_mod', stat: 'LD', delta: 1, applies_to: 'all' }],
    'Chameleon': [{ type: 'unit_ability', name: 'Deflect', applies_to: 'all' }],
    'Fast Reflexes': [{ type: 'stat_mod', stat: 'I', delta: 1, applies_to: 'all' }],
    'Hyperactive Nymune Organ': [{ type: 'unit_ability', name: 'Frenzy(2")', applies_to: 'all' }],
    'Ork Hybrid': [{ type: 'stat_mod', stat: 'T', delta: 1, applies_to: 'all' }],
    'Sixth Sense': [{ type: 'inv_save', value: 6, applies_to: 'all' }],
  },
};

/** The options of a "Select one improvement" trait, in sheet order, or the Legions of a "Select one Legion keyword" one; [] for any other trait. */
export function traitSubOptions(traitName: string, codex?: FactionData | null): string[] {
  if (codex && readsTraitText(codex.faction)) return traitPicksLegion(codex.traits.find(t => t.name === traitName)?.desc) ? [...legionsOfBook(codex).values()] : [];
  return Object.keys(TRAIT_SUB_EFFECTS[traitName] ?? {});
}

/**
 * What a Trait of this codex gives the unit. The Horus Heresy books are read from the Trait's own text (traitText.ts); every other codex has its table,
 * by Trait name.
 */
export function getTraitEffects(traitName: string, unit: Unit, subChoice?: string, codex?: FactionData): TraitEffect[] {
  if (codex && readsTraitText(codex.faction)) {
    const desc = codex.traits.find(t => t.name === traitName)?.desc;
    return desc ? traitTextEffects(traitName, desc, unit, subChoice, codex) : [];
  }
  const picked = subChoice ? TRAIT_SUB_EFFECTS[traitName]?.[subChoice] : undefined;
  const rules = picked ?? TRAIT_EFFECTS[traitName] ?? [];
  return rules.filter(e => effectApplies(e, unit)).map(e => e.type !== 'own_text' ? e
    : { type: 'unit_ability', name: picked ? subChoice! : traitName, desc: traitOwnText(codex, traitName, picked ? subChoice : undefined), applies_to: e.applies_to });
}

/** The sentence the sheet prints for a Trait, or for the one improvement picked from its list ("- Gland Warriors: The unit gains ..."). */
export function traitOwnText(codex: Pick<FactionData, 'traits'> | undefined, traitName: string, option?: string): string | undefined {
  const desc = codex?.traits.find(t => t.name === traitName)?.desc;
  if (!desc || !option) return desc;
  return desc.split('\n').find(l => l.startsWith(`- ${option}:`))?.slice(option.length + 3).trim() ?? desc;
}

/**
 * All faction trait effects, keyed by trait name.
 * Each faction lives in its own file under engine/traits/.
 */
export const TRAIT_EFFECTS: Record<string, TraitRule[]> = {
  ...CSM_TRAIT_EFFECTS,
  ...CD_TRAIT_EFFECTS,
  ...SM_TRAIT_EFFECTS,
  ...SORORITAS_TRAIT_EFFECTS,
  ...ORKS_TRAIT_EFFECTS,
  ...GSC_TRAIT_EFFECTS,
  ...ELDAR_TRAIT_EFFECTS,
  ...VOTANN_TRAIT_EFFECTS,
  ...ADMECH_TRAIT_EFFECTS,
  ...IG_TRAIT_EFFECTS,
  ...TAU_TRAIT_EFFECTS,
  ...NECRONS_TRAIT_EFFECTS,
  ...DARK_ELDAR_TRAIT_EFFECTS,
  ...HARLEQUIN_TRAIT_EFFECTS,

  // ── Adeptus Mechanicus ───────────────────────────────────────────────────────
  // (see ./traits/adeptus_mechanicus.ts — spread above)

  // ── Adeptus Sororitas ────────────────────────────────────────────────────────
  // (see ./traits/adeptus_sororitas.ts — spread above)

  // ── Dark Eldar ───────────────────────────────────────────────────────────────
  // (see ./traits/dark_eldar.ts — spread above)

  // ── Eldar ────────────────────────────────────────────────────────────────────
  // (see ./traits/eldar.ts — spread above)

  // ── Genestealer Cults ────────────────────────────────────────────────────────
  // (see ./traits/genestealer_cults.ts — spread above)

  // ── Imperial Guard ───────────────────────────────────────────────────────────
  // (see ./traits/imperial_guard.ts — spread above)

  // ── Leagues of Votann ────────────────────────────────────────────────────────
  // (see ./traits/leagues_of_votann.ts — spread above)

  // ── Necrons ──────────────────────────────────────────────────────────────────
  // (see ./traits/necrons.ts — spread above)

  // ── Orks ─────────────────────────────────────────────────────────────────────
  // (see ./traits/orks.ts — spread above)

  // ── Space Marines ────────────────────────────────────────────────────────────
  // (see ./traits/space-marines.ts — spread above)

  // ── Tau Empire ───────────────────────────────────────────────────────────────
  // (see ./traits/tau_empire.ts — spread above)
};
