/**
 * The stats of ONE model row, as they stand after everything the unit has: Mark, squad leader, Traits, archetype, wargear and options. Every screen
 * asks here: the unit card (table and promotion panels), the battle view, both printed views and the Tabletop Simulator export. The prints and the
 * export used to do their own sum and disagreed with the card: no print showed what an army Trait changes, the Simple view left out the Marks too.
 *
 * What goes on top of what is `resolveStatValue`; WHICH row gets it (the Armory's buyer, the squad leader) is decided here.
 */
import type { Model, Unit } from '../types/data';
import type { ResolvedProfile } from '../engine/resolvedProfile';
import { CHAOS_MARKS_GOD } from '../types/keywords';
import { equipTargetsModel, isAttendantModel } from './battleProfile';
import { resolveStatValue, type StatMod, type StatSource } from './statPipeline';

/** A character or a champion ("ex. Sergeants"): the promoted model, the lone model of a squad with other rows, or a character unit's own models. */
export function isLeaderModel(u: Unit, m: Model, variant?: Model | null): boolean {
  if (u.is_vehicle || isAttendantModel(u, m)) return false;
  return u.is_character || (!!variant && m === variant) || (u.models.length > 1 && m.min === 1 && m.max === 1);
}

/** The Trait and archetype changes that reach a row: most reach all of them, some only the leaders or only the others. */
export const modsForModel = (mods: StatMod[] | undefined, u: Unit, m: Model, variant?: Model | null): StatMod[] =>
  (mods ?? []).filter(x => !x.rows || (x.rows === 'leaders') === isLeaderModel(u, m, variant));

/** `row` is for a model drawn outside the profile table (the promotion panel of the Build section), which says itself who it is. */
export function modelStat(rp: ResolvedProfile, u: Unit, m: Model, k: string, row?: { favoured: boolean; carriesArmory: boolean }): { display: string; source: StatSource } {
  return resolveStatValue((m.stats as unknown as Record<string, string>)?.[k] ?? '-', k, {
    unit: u,
    marks: rp.blackCrusadeChampion ? CHAOS_MARKS_GOD : rp.statModMark ? [rp.statModMark] : [],
    favouredLeader: row ? row.favoured : !!rp.isFavored && rp.modelsToShow.indexOf(m) === rp.squadLeaderIdx,
    traitStatMods: modsForModel(rp.traitStatMods, u, m, rp.variant),
    optionStatMods: rp.optionStatMods ?? [], optionStatSets: rp.optionStatSets ?? {}, optionStatExact: rp.optionStatExact ?? {},
    equipMods: rp.equipMods, traitEquipMods: rp.traitEquipMods,
    // Only the row the Armory purchase belongs to: a Lieutenant's Plate armor is not the Guardsmen's (GH#208).
    isEquipTarget: row ? row.carriesArmory : equipTargetsModel(u, m, rp.variant),
  });
}

/** Every stat of a row, for the views that only print values. */
export const modelStats = (rp: ResolvedProfile, u: Unit, m: Model): Record<string, string> =>
  Object.fromEntries(Object.keys(m.stats ?? {}).map(k => [k, modelStat(rp, u, m, k).display]));
