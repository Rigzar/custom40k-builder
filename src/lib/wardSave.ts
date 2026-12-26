import { parseInvSaveFromAbilities, countWarded } from '../engine/equipMods';
import { boughtAbilityLines } from './upgradeGroups';
import { indexGrants } from '../engine/indexEffects';

/**
 * A unit's effective Ward Save, from every source that grants one unconditionally.
 *
 * CORE RULES 1.264: "Ward saves (if available) are unaffected by AP and may be attempted if the
 * normal save fails." A unit can be handed one by four different things, and they are NOT
 * interchangeable — each arrives on a different field:
 *
 *   datasheet   the unit's own printed abilities        Daemon 5+, Greater Daemon 4+, Warded 6+
 *   equipment   something bought from the Armory        Terminator armor 5+, Cataphractii 4+
 *   options     an option-group choice that grants one  Wildork 6+, Fortress on Wheels 5+
 *   traits      an army trait's inv_save effect         Iron Within, Berserk(5+)
 *
 * This lived inside `UnitCard` and nowhere else, so the UNIT CARD was the only place a ward save
 * appeared. The printed datacard read `equipMods.invulnSave` alone — equipment only — and the
 * Battle View did not look at all. Measured before fixing: **163 of 666 datasheets across all 18
 * factions** state a ward save in their own abilities, so every daemon, every Custodian, every
 * Harlequin and every C'tan printed a card with no ward on it and showed none mid-game. Same shape
 * as the Toxin Sacs report the day before, which is why the whole derivation moves out here rather
 * than the one missing source being added to each view.
 *
 * Lower is better, so the best available value wins.
 */
export interface WardSources {
  /** The unit's own datasheet abilities. */
  abilities?: string[] | null;
  /** `equipMods.invulnSave` — from purchased Armory equipment. */
  equipInvSave?: number | null;
  /**
   * Abilities granted by a selected option-group choice (the resolver's `optionAbilities`) --
   * e.g. a Dire Avenger Exarch's purchased Shimmershield. These are gated on the option actually
   * being SELECTED, unlike the datasheet's own `abilities`, which is why they are a separate
   * field rather than folded in with them.
   */
  optionAbilities?: string[] | null;
  /** Trait-granted abilities; an `inv_save` effect arrives as "5+ Ward Save", Berserk as its own name. */
  traitAbilities?: Array<{ name: string }> | null;
  /**
   * Instances of "Warded" the roster entry gains from a MARK (Mark of Tzeentch). Not an ability on
   * the datasheet and not injected into any list the ward derivation reads, so it was never
   * applied: a Traitor Guard Primaris Psyker with the Mark showed no ward save at all. It is a
   * modifier, so it lands AFTER the best flat source -- see `applyMarkWarded`.
   */
  markWarded?: number;
  /**
   * Abilities an Armory item grants (`equipMods.grantedAbilities`). Only "Warded" matters here, and like the Mark's it
   * is a MODIFIER, not a value: Red Corsairs' Armor of Badab ("The model and its attached unit gain the 'Warded'
   * ability") gave its wearer nothing on the card, the print or the TTS export.
   */
  equipAbilities?: string[] | null;
}

/** 0 or 1: the Mark of Tzeentch's "Warded", unless the datasheet already carries its own. Takes the EFFECTIVE mark, locked ones too: a Rubric Marine / Pink Horror has Tzeentch locked and was passed `statModMark`, which is null for those (GH#308). */
export function markWardedCount(
  marks: string[],
  ownAbilities: string[] | null | undefined,
): number {
  if (!marks.includes('Tzeentch')) return 0;
  return countWarded(ownAbilities ?? []) ? 0 : 1;
}

/** "Gains a 6+ ward save, or improves an existing one by +1, to a maximum of 4+." */
function applyMarkWarded(best: number | null, n: number | undefined): number | null {
  if (!n) return best;
  return Math.max(4, best === null ? Math.min(6, 7 - n) : best - n);
}

/**
 * Trait-granted ward saves arrive as an ability NAME, in two shapes: an `inv_save` effect is
 * written "5+ Ward Save" (see resolver.ts), and Berserk(X+) names no save at all -- per the Core
 * Rules it simply IS an X+ ward save, so it has to be recognised on its own.
 */
function fromTraitAbilities(traits: Array<{ name: string }> | null | undefined): number | null {
  let best: number | null = null;
  for (const t of traits ?? []) {
    const ward = t.name.match(/^(\d)\+\s+(?:Ward|Invulnerability)/i);
    const berserk = t.name.match(/^Berserk\((\d)\+\)/i);
    const m = ward ?? berserk;
    if (!m) continue;
    const v = parseInt(m[1], 10);
    if (best === null || v < best) best = v;
  }
  return best;
}

/**
 * Every "Warded" the model has, from ANY source: its datasheet, an option it took, its equipment, a Mark, an army trait. The ability is a modifier on
 * the best save ("improves an existing ward save by +1... Cumulative with itself"), so it is counted here and applied once, after
 * the flat sources have settled -- applied per source, a Bladeguard Honor Guard's own Warded gave 6+ and a Refractor field's 5+ won
 * outright instead of the two making 4+ (Unwise, Discord 2026-12-03).
 */
function wardedInstances(src: WardSources): number {
  // An army trait that hands out "Warded" (Space Marines Cursed Founding > Apparitions, GH#346) arrives as an ability NAME too.
  // The line of a bought upgrade ("Bladeguard: The model gains the "Warded" ability.") stands in the datasheet AND among the option's abilities: one Warded, not two.
  const own = src.abilities ?? [], options = (src.optionAbilities ?? []).filter(a => !(a.includes(':') && own.includes(a)));
  return (src.markWarded ?? 0) + countWarded(src.equipAbilities ?? []) + countWarded(own) + countWarded(options) + countWarded((src.traitAbilities ?? []).map(t => t.name));
}

/** The save a list of ability lines states, by its number or by the name of an Index rule that is one (Shield of Faith: "The model receives Ward(6+)"). "Warded" is not in it unless asked for. */
function statedWard(abilities: string[] | null | undefined, withWarded: boolean): number | null {
  const values = [parseInvSaveFromAbilities(abilities ?? [], withWarded), indexGrants(abilities).ward].filter((v): v is number => v !== null);
  return values.length ? Math.min(...values) : null;
}

/**
 * The ward save, plus what each source gives by itself, so a caller can say WHICH one won without re-deriving any of them. The unit card's little
 * source marker has its own tie-breaking rule (equipment wins a tie with the datasheet, a trait does not win a tie with equipment) and that rule is
 * the card's, not this module's, so the values are handed back rather than a verdict.
 *
 * The ONE derivation: `wardSave` below is its `value`. They used to be two, and only one of them knew Shield of Faith, so the print and the Battle
 * View showed the Sisters' 6+ and the unit card showed nothing (GH#355).
 */
export function wardSources(src: WardSources): {
  value: number | null;
  datasheet: number | null;
  equipment: number | null;
  option: number | null;
  trait: number | null;
} {
  const equipment = src.equipInvSave ?? null;
  const trait = fromTraitAbilities(src.traitAbilities);
  // "Warded" is pooled across every source (see wardedInstances), so the flat saves it improves are read without it.
  const flat = [statedWard(src.abilities, false), equipment, statedWard(src.optionAbilities, false), trait].filter((v): v is number => v !== null);
  return {
    value: applyMarkWarded(flat.length ? Math.min(...flat) : null, wardedInstances(src)),
    datasheet: statedWard(src.abilities, true), equipment, option: statedWard(src.optionAbilities, true), trait,
  };
}

/** A unit's effective ward save, or null when it has none. */
export const wardSave = (src: WardSources): number | null => wardSources(src).value;

/**
 * The datasheet's abilities this entry really has, for the ward save: "Weavefield crest: The model gains a 4+ ward save." sits one line under
 * "Exo-armor: The model gains a 5+ ward save.", and only the second is free (GH#139; Shield-Captain's Allarus armour, 2026-12-26).
 */
export const ownWardAbilities = boughtAbilityLines;
