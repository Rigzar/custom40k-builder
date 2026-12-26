/**
 * The stats of ONE model row, as they stand after everything the unit has: Mark, squad leader, Traits, archetype, wargear and options. Every screen
 * asks here: the unit card (table and promotion panels), the battle view, both printed views and the Tabletop Simulator export. The prints and the
 * export used to do their own sum and disagreed with the card: no print showed what an army Trait changes, the Simple view left out the Marks too.
 *
 * What goes on top of what is `resolveStatValue`; WHICH row gets it (the Armory's buyer, the squad leader) is decided here.
 */
import type { Model, Unit } from '../types/data';
import type { ResolvedProfile, WeaponGroup } from '../engine/resolvedProfile';
import { countWarded, type EquipMods } from '../engine/equipMods';
import type { ArmorySelection, RosterEntry } from '../types/army';
import { CHAOS_MARKS_GOD } from '../types/keywords';
import { equipTargetsModel, isAttendantModel } from './battleProfile';
import { carriersOf } from './weaponRows';
import { weaponBaseName } from '../utils/weaponName';
import { resolveStatValue, type StatMod, type StatSource } from './statPipeline';
import { markWardedCount, ownWardAbilities, wardSources } from './wardSave';

/** A character or a champion ("ex. Sergeants"): the promoted model, the lone model of a squad with other rows, or a character unit's own models. */
export function isLeaderModel(u: Unit, m: Model, variant?: Model | null): boolean {
  if (u.is_vehicle || isAttendantModel(u, m)) return false;
  return u.is_character || (!!variant && m === variant) || (u.models.length > 1 && m.min === 1 && m.max === 1);
}

/** The Trait and archetype changes that reach a row: most reach all of them, some only the leaders or only the others. */
export const modsForModel = (mods: StatMod[] | undefined, u: Unit, m: Model, variant?: Model | null): StatMod[] =>
  (mods ?? []).filter(x => !x.rows || (x.rows === 'leaders') === isLeaderModel(u, m, variant));

/** A line of the profile table: so many models of one kind that carry the same purchases. */
export interface ProfileRow { model: Model; /** Its place in `modelsToShow`. */ index: number; count: number; kit: EquipMods; items: ArmorySelection[] }

/** Two groups of models are one line when the statline cannot tell them apart (only one of four carries a Combi-melta). */
const statline = (m: EquipMods) => JSON.stringify([Object.entries(m.statDeltas).filter(([, v]) => v).sort(), Object.entries(m.statSets).sort(), m.armorSave, m.invulnSave, m.skillCap ?? null, countWarded(m.grantedAbilities)]);

/**
 * The lines of the profile table. A kind of model is one line, unless its models carry different things from the Armory: a copy of an item improves
 * the model that paid for it, so four Chosen with one Daemonic essence are "1x" with 3 Wounds and "3x" with 2.
 */
export function profileRows(rp: ResolvedProfile, u: Unit): ProfileRow[] {
  const out: ProfileRow[] = [];
  for (const r of equippedRows(rp, u)) {
    const last = out[out.length - 1];
    if (last && last.index === r.index && statline(last.kit) === statline(r.kit)) last.count += r.count; else out.push({ ...r });
  }
  return out;
}

/** The same with a line for each different equipment, whether the statline shows it or not. The leaders take the first copies. */
export function equippedRows(rp: ResolvedProfile, u: Unit): ProfileRow[] {
  const all = rp.modelsToShow.map((model, index) => ({ model, index, count: rp.modelRowCounts[index] ?? 1 }));
  const buys = (r: { model: Model }) => equipTargetsModel(u, r.model, rp.variant);
  const left = rp.kits.map(k => ({ ...k })), lines = new Map<number, ProfileRow[]>();
  for (const r of all.filter(buys).sort((a, b) => Number(isLeaderModel(u, b.model, rp.variant)) - Number(isLeaderModel(u, a.model, rp.variant)) || a.index - b.index)) {
    const mine: ProfileRow[] = [];
    let need = r.count;
    while (need > 0 && left.length) {
      const take = left.length === 1 ? need : Math.min(need, left[0].count);
      mine.push({ ...r, count: take, kit: left[0].equipMods, items: left[0].items });
      need -= take; left[0].count -= take;
      if (left[0].count <= 0 && left.length > 1) left.shift();
    }
    lines.set(r.index, mine.length ? mine : [{ ...r, kit: rp.equipMods, items: rp.kits[0]?.items ?? [] }]);
  }
  return all.flatMap(r => lines.get(r.index) ?? [{ ...r, kit: rp.sharedMods, items: rp.sharedItems }]);
}

/** The lines whose models carry a group of weapons: by its label (or the kinds it spans), else the one unlabelled group is everybody's. */
export function linesOfGroup(g: WeaponGroup, rp: ResolvedProfile, u: Unit, rows: ProfileRow[]): number[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const named = (names: string[]) => rows.flatMap((r, i) => (names.some(n => same(n, r.model.name)) ? [i] : []));
  if (g.models?.length) return named(g.models);
  if (!g.label) return rows.map((_, i) => i);
  const own = named([g.label]);
  // The model was promoted ("Sister Superior" -> "Veteran Superior"): its row carries the promoted name while the loadout clause still names the original.
  if (!own.length && rp.variantActive && rp.variant && u.models.some(m => same(m.name, g.label!))) return named([rp.variant.name]);
  return own;
}

/** The ward save of a line, with what each source gives (see lib/wardSave.ts). */
export const rowWard = (rp: ResolvedProfile, u: Unit, item: RosterEntry, row: Pick<ProfileRow, 'kit'>) => wardSources({
  abilities: ownWardAbilities(u, item), equipInvSave: row.kit.invulnSave,
  optionAbilities: rp.optionAbilities, traitAbilities: rp.traitAbilities, equipAbilities: row.kit.grantedAbilities,
  markWarded: markWardedCount(rp.effectiveMark, rp.blackCrusadeChampion, u.abilities),
});

/** The ward save of every line, and the single one when all have the same: a view with room for one number prints that, or else one per line. */
export function rowWards(rp: ResolvedProfile, u: Unit, item: RosterEntry, rows: ProfileRow[]): { each: (number | null)[]; same: boolean } {
  const each = rows.map(r => rowWard(rp, u, item, r).value);
  return { each, same: each.every(w => w === each[0]) };
}

/** A stat of a line of the table, or of a model drawn outside it (the promotion panel of the Build section), which says itself who it is. */
export function modelStat(rp: ResolvedProfile, u: Unit, row: ProfileRow | { model: Model; favoured: boolean; carriesArmory: boolean }, k: string): { display: string; source: StatSource } {
  const m = row.model;
  return resolveStatValue((m.stats as unknown as Record<string, string>)?.[k] ?? '-', k, {
    unit: u,
    marks: rp.blackCrusadeChampion ? CHAOS_MARKS_GOD : rp.statModMark ? [rp.statModMark] : [],
    favouredLeader: 'favoured' in row ? row.favoured : !!rp.isFavored && row.index === rp.squadLeaderIdx,
    traitStatMods: modsForModel(rp.traitStatMods, u, m, rp.variant),
    optionStatMods: rp.optionStatMods ?? [], optionStatSets: rp.optionStatSets ?? {}, optionStatExact: rp.optionStatExact ?? {},
    equipMods: 'kit' in row ? row.kit : rp.equipMods, traitEquipMods: rp.traitEquipMods,
    // A line carries its own purchases; in the promotion panel, a Lieutenant's Plate armor is not the Guardsmen's (GH#208).
    isEquipTarget: 'kit' in row || row.carriesArmory,
  });
}

/** Every stat of a line, for the views that only print values. */
export const modelStats = (rp: ResolvedProfile, u: Unit, row: ProfileRow): Record<string, string> =>
  Object.fromEntries(Object.keys(row.model.stats ?? {}).map(k => [k, modelStat(rp, u, row, k).display]));

/** The Strength a line shows, null when it has none (vehicles). */
export function strengthOf(rp: ResolvedProfile, u: Unit, row: ProfileRow | undefined): number | null {
  const s = row ? parseInt(modelStat(rp, u, row, 'S').display, 10) : NaN;
  return Number.isFinite(s) ? s : null;
}

/** How many of the models that buy from the Armory carry a weapon: that many can have it improved, one purchase each. */
export function buyersHolding(rp: ResolvedProfile, u: Unit, weapon: string): number {
  const rows = profileRows(rp, u);
  return rp.weaponGroups.reduce((sum, g) => {
    const first = g.weapons.find(w => weaponBaseName(w.name) === weaponBaseName(weapon));
    if (!first) return sum;
    const named = linesOfGroup(g, rp, u, rows), mine = (named.length ? named : rows.map((_, i) => i)).map(i => rows[i]);
    const count = (list: ProfileRow[]) => list.reduce((n, r) => n + r.count, 0), models = count(mine);
    // One firing mode is enough to count it, and the improved copies are rows of their own.
    const copies = g.weapons.filter(w => w.name === first.name).reduce((n, w) => n + (carriersOf(g, w) ?? models), 0);
    return sum + Math.min(copies > models ? Math.ceil(copies / Math.ceil(copies / models)) : copies, count(mine.filter(r => equipTargetsModel(u, r.model, rp.variant))));
  }, 0);
}
