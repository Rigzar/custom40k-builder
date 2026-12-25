import type { FactionData, Unit } from '../../types/data';
import { getArchetypeRule } from './index';

/** Patched unit -> the unit it was made from. Kept per unit, not per data object, because the data object is
 *  rebuilt whenever an allied detachment is merged in; the unit objects themselves survive that. */
const ORIGINAL = new WeakMap<Unit, Unit>();

function dropNames(line: string, names: string[]): string {
  if (names.length === 0 || line.includes(':')) return line;
  return line.split(',').map(x => x.trim()).filter(x => x && !names.includes(x.toLowerCase())).join(', ');
}

function patchUnit(u: Unit, p: { dropModels?: string[]; dropAbilityPrefixes?: string[]; dropAbilityNames?: string[]; maxModels?: number }): Unit {
  const drop = new Set((p.dropModels ?? []).map(n => n.toLowerCase()));
  const dropped = u.models.filter(m => drop.has(m.name.toLowerCase()));
  const prefixes = (p.dropAbilityPrefixes ?? []).map(x => x.toLowerCase());
  const names = (p.dropAbilityNames ?? []).map(x => x.toLowerCase());
  const out: Unit = {
    ...u,
    models: u.models.map((m, i) => drop.has(m.name.toLowerCase()) ? { ...m, min: 0, max: 0 } : p.maxModels && i === u.models.findIndex(x => x.max > 0) ? { ...m, max: Math.max(m.max, p.maxModels) } : m),
    // A bare name is taken out of the comma-separated keyword line ("Anti-Grav, Mindless, Regeneration(1)"): the C'tan
    // Shard's Mindless is one word inside that line, so dropping by line prefix could not reach it.
    abilities: (u.abilities ?? []).filter(a => !prefixes.some(x => a.toLowerCase().startsWith(x))).map(a => dropNames(a, names)),
    default_size: Math.max(1, u.default_size - dropped.reduce((a, m) => a + m.min, 0)),
    min_cost: u.min_cost - dropped.reduce((a, m) => a + m.min * m.points, 0),
  };
  ORIGINAL.set(out, u);
  return out;
}

const offersBeside = (u: Unit, beside: string) => !u.is_vehicle && u.option_groups.some(g => g.choices.some(c => c.name === beside));

/** The unit with one more choice in every list that offers `beside` (Jungle Fighters: a Heavy flamer for +5 where a Lascannon is offered). It goes last: saved lists store the position of a choice. */
function withChoiceBeside(u: Unit, add: { beside: string; name: string; points: number }, data: FactionData): Unit {
  const profile = u.weapons.find(w => w.name === add.name) ?? Object.values(data.units).flatMap(x => x.weapons).find(w => w.name === add.name);
  const out: Unit = {
    ...u,
    option_groups: u.option_groups.map(g => !g.choices.some(c => c.name === add.beside) ? g
      : { ...g, choices: g.choices.some(c => c.name === add.name) ? g.choices.map(c => c.name === add.name ? { ...c, points: add.points } : c) : [...g.choices, { name: add.name, points: add.points }] }),
    weapons: profile && !u.weapons.includes(profile) ? [...u.weapons, profile] : u.weapons,
  };
  ORIGINAL.set(out, u);
  return out;
}

/**
 * The faction data as the given archetype sees it. Some archetypes remove a model or an ability
 * from named units ("may not take Runtherds", "lose Cowardly"); unit data is read without the
 * archetype everywhere, so the removal is done once, on copies of those units, whenever the
 * archetype or the data changes. Returns the very same object when nothing changes.
 */
export function dataForArchetype(data: FactionData, archetype: string): FactionData {
  const rule = getArchetypeRule(archetype);
  const patch = rule?.unitPatch;
  let units = data.units;
  for (const [n, u] of Object.entries(data.units)) {
    const orig = ORIGINAL.get(u);
    if (orig && !patch?.units.includes(n) && !(rule?.choiceBeside && offersBeside(orig, rule.choiceBeside.beside))) { if (units === data.units) units = { ...data.units }; units[n] = orig; }
  }
  for (const n of patch?.units ?? []) {
    const u = units[n];
    if (!u || ORIGINAL.has(u)) continue;
    if (units === data.units) units = { ...data.units };
    units[n] = patchUnit(u, patch!);
  }
  if (rule?.choiceBeside) for (const [n, u] of Object.entries(units)) {
    if (ORIGINAL.has(u) || !offersBeside(u, rule.choiceBeside.beside)) continue;
    if (units === data.units) units = { ...data.units };
    units[n] = withChoiceBeside(u, rule.choiceBeside, data);
  }
  return units === data.units ? data : { ...data, units };
}
