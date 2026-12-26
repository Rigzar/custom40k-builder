import type { FactionData, Unit } from '../../types/data';
import { getArchetypeRule } from './index';
import type { ArchetypeRule } from './base';
import { loadoutNames } from '../loadoutText';
import { weaponBaseName } from '../../utils/weaponName';

/** Patched unit -> the unit of the codex it was made from. Kept per unit, not per data object, because the data object is
 *  rebuilt whenever an allied detachment is merged in; the unit objects themselves survive that. */
const ORIGINAL = new WeakMap<Unit, Unit>();
/** Unit of the codex -> what each archetype makes of it, so that asking twice gives the same object. */
const MADE = new WeakMap<Unit, Map<string, Unit>>();

function dropNames(line: string, names: string[]): string {
  if (names.length === 0 || line.includes(':')) return line;
  return line.split(',').map(x => x.trim()).filter(x => x && !names.includes(x.toLowerCase())).join(', ');
}

function patchUnit(u: Unit, p: { dropModels?: string[]; dropAbilityPrefixes?: string[]; dropAbilityNames?: string[]; maxModels?: number }): Unit {
  const drop = new Set((p.dropModels ?? []).map(n => n.toLowerCase()));
  const dropped = u.models.filter(m => drop.has(m.name.toLowerCase()));
  const prefixes = (p.dropAbilityPrefixes ?? []).map(x => x.toLowerCase());
  const names = (p.dropAbilityNames ?? []).map(x => x.toLowerCase());
  return {
    ...u,
    models: u.models.map((m, i) => drop.has(m.name.toLowerCase()) ? { ...m, min: 0, max: 0 } : p.maxModels && i === u.models.findIndex(x => x.max > 0) ? { ...m, max: Math.max(m.max, p.maxModels) } : m),
    // A bare name is taken out of the comma-separated keyword line ("Anti-Grav, Mindless, Regeneration(1)"): the C'tan
    // Shard's Mindless is one word inside that line, so dropping by line prefix could not reach it.
    abilities: (u.abilities ?? []).filter(a => !prefixes.some(x => a.toLowerCase().startsWith(x))).map(a => dropNames(a, names)),
    default_size: Math.max(1, u.default_size - dropped.reduce((a, m) => a + m.min, 0)),
    min_cost: u.min_cost - dropped.reduce((a, m) => a + m.min * m.points, 0),
  };
}

const offersBeside = (u: Unit, beside: string) => !u.is_vehicle && u.option_groups.some(g => g.choices.some(c => c.name === beside));

/** The unit with one more choice in every list that offers `beside` (Jungle Fighters: a Heavy flamer for +5 where a Lascannon is offered). It goes last: saved lists store the position of a choice. */
function withChoiceBeside(u: Unit, add: { beside: string; name: string; points: number }, data: FactionData): Unit {
  const profile = u.weapons.find(w => w.name === add.name) ?? Object.values(data.units).flatMap(x => x.weapons).find(w => w.name === add.name);
  return {
    ...u,
    option_groups: u.option_groups.map(g => !g.choices.some(c => c.name === add.beside) ? g
      : { ...g, choices: g.choices.some(c => c.name === add.name) ? g.choices.map(c => c.name === add.name ? { ...c, points: add.points } : c) : [...g.choices, { name: add.name, points: add.points }] }),
    weapons: profile && !u.weapons.includes(profile) ? [...u.weapons, profile] : u.weapons,
  };
}

/**
 * "Any model may exchange their Plasma pistols for Inferno pistols for free." The new weapon goes wherever the datasheet has the old one:
 *   in a list of options   one more choice, last, that buys the new weapon instead ("Astartes chainsword and Plasma pistol" -> "... and Inferno pistol")
 *   in the loadout         one more swap, last, for any model that starts with it
 * Last, both times: saved lists store positions.
 */
function withWeaponSwap(u: Unit, { from, to, points }: { from: string; to: string; points: number }, data: FactionData): Unit {
  const offers = u.option_groups.some(g => g.choices.some(c => c.name.includes(from))), carries = loadoutNames(u.equipped_with ?? '', from);
  if (!offers && !carries) return u;
  const profile = Object.values(data.armory_legions ?? {}).flatMap(a => a.weapons ?? []).find(w => w.name === to);
  if (!profile) return u;
  const { name, range, type, s, ap, d, abilities } = profile;
  const groups = u.option_groups.map(g => {
    const more = g.choices.filter(c => c.name.includes(from)).map(c => ({ ...c, name: c.name.replace(from, to), points: (Number(c.points) || 0) + points }));
    return more.length ? { ...g, choices: [...g.choices, ...more] } : g;
  });
  if (carries) groups.push({ header: `Any model may exchange its ${from} for:`, constraint: { type: 'every' }, replaces: [from], choices: [{ name: to, points }] } as Unit['option_groups'][number]);
  return { ...u, option_groups: groups, weapons: u.weapons.some(w => weaponBaseName(w.name) === to) ? u.weapons : [...u.weapons, { name, range, type, s, ap, d, abilities } as Unit['weapons'][number]] };
}

function make(u: Unit, rule: ArchetypeRule | null, data: FactionData): Unit {
  const patch = rule?.unitPatch;
  let out = patch?.units.includes(u.name) ? patchUnit(u, patch) : u;
  if (rule?.choiceBeside && offersBeside(out, rule.choiceBeside.beside)) out = withChoiceBeside(out, rule.choiceBeside, data);
  for (const swap of rule?.weaponSwaps ?? []) out = withWeaponSwap(out, swap, data);
  return out;
}

/**
 * The faction data as the given archetype sees it. Some archetypes change named datasheets ("may not take Runtherds", "lose Cowardly", "may
 * exchange their chainswords"); unit data is read without the archetype everywhere, so the change is made once, on copies of those units, always
 * from the codex's own datasheet, whenever the archetype or the data changes. Returns the very same object when nothing changes.
 */
export function dataForArchetype(data: FactionData, archetype: string): FactionData {
  const rule = getArchetypeRule(archetype);
  const units: Record<string, Unit> = {};
  let changed = false;
  for (const [n, u] of Object.entries(data.units)) {
    const printed = ORIGINAL.get(u) ?? u;
    let made = MADE.get(printed)?.get(archetype);
    if (!made) {
      made = make(printed, rule, data);
      if (made !== printed) { ORIGINAL.set(made, printed); MADE.set(printed, (MADE.get(printed) ?? new Map()).set(archetype, made)); }
    }
    units[n] = made;
    changed ||= made !== u;
  }
  return changed ? { ...data, units } : data;
}
