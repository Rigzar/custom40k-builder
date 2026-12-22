/**
 * CORE RULES 1.264, Modifying Profile Values -> Modifying Strength:
 *   "If a model's Strength value changes due to abilities, wargear or other means, it will gain a
 *    temporary minimum AT value when attacking in melee, unless it is already better or equal.
 *    If a model's Strength is 7 or higher, all melee attacks have AT(1), unless it is already
 *    better."
 *
 * FOUND 2026-09-19 in the Core Book coverage audit: the melee cheat sheet has stated this for
 * months and nothing in the engine applied it. The two sentences name no AT value in the first and
 * no table exists, so it was asked rather than guessed — and the author answered (Unwise):
 *
 *   "any weapon that has Strength 7 gains AT(1) if it doesn't have any AT already. This typically
 *    happens for melee units with abilities that increase their strength. For example, a Carnifex
 *    (S6) has a weapon called Monstrous Scything Talons with the profile S:U AP -2 D 2 Extra
 *    Attack(1). If the Carnifex gains 1 strength from somewhere (for example, the toxin sacs
 *    biomorph) its weapon profile ... becomes ... AT(1), Extra Attack(1) because its Strength is
 *    now 7 with that weapon profile. This also applies to ranged weapons, but it's rarer."
 *
 * That answer corrected three things about the first implementation: the threshold is the WEAPON's
 * effective Strength (not the model's printed one), it must be read AFTER modifiers, and it covers
 * ranged weapons too. The document says "melee" in both sentences, so that last divergence is
 * recorded in known-issues rather than hidden.
 *
 *   npx tsx scripts/check_strength_seven_at.ts
 */
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(60)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

const FACTIONS = [
  'chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus',
  'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire',
  'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins',
  'leagues_of_votann', 'tyranids',
];

function mk(key: string, units: Any, slots: Any): Any {
  return {
    faction: key, units, slot_to_units: slots,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: [],
    animosity: {}, unit_versions: {},
  };
}

function rowsFor(data: Any, name: string, optionQty: Any = {}, mark: string | null = null) {
  const unit = resolveUnit({ unitName: name } as Any, data);
  if (!unit?.models?.[0]) return null;
  const e: Any = { id: 's', unitName: name, size: unit.models[0].min, mark, optionQty,
                   armory: [], traits: [], powers: [], prayers: [] };
  const state: Any = {
    archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
    army: [e], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
    alliedTraitPool: [], campaignTraitBonus: 0,
  };
  const rp: Any = resolveUnitProfile(e, unit, state, data);
  return { unit, weapons: (rp.weaponGroups ?? []).flatMap((g: Any) => g.weapons ?? []) as Any[] };
}

async function main() {
  console.log("The author's own example: a modifier pushes the model over the threshold");
  {
    // The author's original example was the Carnifex's Toxin Sacs biomorph. Tyranids 1.12 moved Toxin Sacs to the Armory
    // as a Poison(4+) item with no Strength effect, so the same situation is now the Mark of Khorne on a Monstrous
    // Creature ("+1 Strength"): a Chaos Daemon Prince is Strength 6 and its Malefic talons are written "U".
    const mod: Any = await import('../data/parsed/chaos_space_marines/units/index');
    const data = mk('chaos_space_marines', mod.units, mod.slot_to_units);
    const host: Any = mod.units['Daemon Prince'];
    const talons = (r: Any) => r?.weapons.find((w: Any) => /Malefic talons/i.test(w.name))?.abilities;
    check(`base S${host.models[0].stats.S}: no AT on the talons`,
      /\bAT\(/.test(String(talons(rowsFor(data, host.name)))), false);
    check('with the Mark of Khorne (S7): AT(1) appears on the melee talons',
      /\bAT\(1\)/.test(String(talons(rowsFor(data, host.name, {}, 'Khorne')))), true);
  }

  console.log('\nThe four ways a weapon writes its Strength are all read');
  {
    // Read these across the whole game rather than off one datasheet: the Carnifex writes "x2" and
    // "+2" on weapons that are SWAP OPTIONS, so they never appear in a default loadout and the
    // first version of this check failed on its own probe rather than on the engine.
    let xN = 0, plusN = 0, droppedAT = 0, flatUnderGained = 0;
    for (const key of FACTIONS) {
      const mod: Any = await import(`../data/parsed/${key}/units/index`);
      const data = mk(key, mod.units, mod.slot_to_units);
      for (const u of Object.values<Any>(mod.units)) {
        const r = rowsFor(data, u.name);
        if (!r) continue;
        for (const w of r.weapons) {
          const raw = String(w.s ?? '');
          const base = (u.weapons as Any[])?.find(x => x.name === w.name);
          const hadAT = /\bAT\(\d+\)/i.test(String(base?.abilities ?? ''));
          const hasAT = /\bAT\(/.test(String(w.abilities ?? ''));
          if (/^x\d+$/i.test(raw)) xN++;
          if (/^\+\d+$/.test(raw)) plusN++;
          if (hadAT && !hasAT) droppedAT++;
          if (/^[1-6]$/.test(raw) && !hadAT && /\bAT\(1\)/.test(String(w.abilities ?? ''))) flatUnderGained++;
        }
      }
    }
    console.log(`  (${xN} weapon rows written "xN", ${plusN} written "+N")`);
    check('every "xN" and "+N" shape was seen at all', xN > 0 && plusN > 0, true);
    check('an existing AT is never dropped', droppedAT, 0);
    check('a flat Strength under 7 never gains AT(1)', flatUnderGained, 0);
  }

  console.log('\nAcross the game');
  let gained = 0, keptBetter = 0, underThreshold = 0;
  for (const key of FACTIONS) {
    const mod: Any = await import(`../data/parsed/${key}/units/index`);
    const data = mk(key, mod.units, mod.slot_to_units);
    for (const u of Object.values<Any>(mod.units)) {
      const r = rowsFor(data, u.name);
      if (!r) continue;
      for (const w of r.weapons) {
        const base = (u.weapons as Any[])?.find(x => x.name === w.name);
        const hadAT = /\bAT\(\d+\)/i.test(String(base?.abilities ?? ''));
        const hasAT1 = /\bAT\(1\)/.test(String(w.abilities ?? ''));
        if (hadAT) { keptBetter++; continue; }
        if (hasAT1) gained++;
        else underThreshold++;
      }
    }
  }
  console.log(`  ${gained} weapon rows gained AT(1) · ${keptBetter} already stated one · ${underThreshold} are below the threshold`);
  check('some rows gained it, and not an implausible number', gained >= 5 && gained <= 120, true);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
