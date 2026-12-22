/**
 * Guard for the class of bug that shipped on 2026-09-17.
 *
 * When two or more option groups REPLACE the same weapon on the same models, two separate pieces
 * of code have to agree about how many swaps exist: `computeWeaponGroups` decides when the
 * replaced weapon disappears from the profile, and the cross-group pool rule in `validators.ts`
 * decides when the player has bought too many. I proved the first one on the Tyranid Warrior Brood
 * and never ran the second on the same loadout, so a completely legal brood shipped showing a red
 * error. Resolving a unit is NOT the same as validating it, and a change to one owes a check of
 * the other.
 *
 * It fills every such cluster to the pool that ACTUALLY exists — one swap per copy of the weapon
 * per model — and asserts the army panel reports no over-allocation for it. Filling each group to
 * its own maximum instead is the over-allocation the rule is there to catch, so that version of
 * the check manufactured 16 findings and buried the real one.
 *
 *   npx tsx scripts/check_cross_group_swaps.ts
 */
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';
import { weaponCopiesPerModel } from '../src/engine/equipMods';

type Any = any;

const FACTIONS = [
  'adeptus_custodes', 'adeptus_mechanicus', 'adeptus_sororitas', 'assassins', 'chaos_daemons',
  'chaos_space_marines', 'dark_eldar', 'eldar', 'genestealer_cults', 'grey_knights', 'harlequins',
  'imperial_guard', 'inquisition', 'leagues_of_votann', 'necrons', 'orks', 'space_marines',
  'tau_empire', 'tyranids',
];

const SWAPPY = ['per_n', 'every'];

/** How many swaps this group offers across the whole unit, by its own constraint. */
function groupCapacity(g: Any, size: number): number {
  if (g.constraint?.type === 'per_n') return Math.floor(size / (g.constraint.per_n || 1)) || 0;
  return size;                                        // 'every' — one per model
}

async function main() {
  let clusters = 0, bad = 0;
  for (const f of FACTIONS) {
    let mod: Any;
    try { mod = await import(`../data/parsed/${f}/units/index`); } catch { continue; }
    const data: Any = {
      faction: f, units: mod.units, slot_to_units: mod.slot_to_units,
      armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] }, armory_marks: {}, armory_legions: {},
      archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: {},
      animosity: {}, unit_versions: {},
    };

    for (const u of Object.values<Any>(mod.units)) {
      const groups: Any[] = u.option_groups ?? [];
      // cluster = groups that replace a shared weapon name and can both be used
      const byWeapon = new Map<string, number[]>();
      groups.forEach((g, gi) => {
        if (!g.replaces?.length || !SWAPPY.includes(g.constraint?.type)) return;
        for (const w of g.replaces) {
          if (!byWeapon.has(w)) byWeapon.set(w, []);
          byWeapon.get(w)!.push(gi);
        }
      });

      for (const [weapon, gis] of byWeapon) {
        if (gis.length < 2) continue;
        clusters++;
        const size = u.models?.[0]?.min ?? 1;
        // Fill the cluster to exactly the pool that EXISTS: one swap per copy of the weapon per
        // model. Filling each group to its OWN maximum instead would be the over-allocation the
        // pool rule is there to catch (Ork Boyz: "every Boy may swap his Choppa" plus "for every
        // ten, one may swap his Choppa" is 11 swaps on 10 models, and the error is correct), so
        // asserting that were legal would manufacture 16 findings and hide the real one.
        const copies = weaponCopiesPerModel(u.equipped_with, weapon, groups[gis[0]].requires_choice);
        let budget = size * copies;
        const optionQty: Any = {};
        for (const gi of gis) {
          const take = Math.min(groupCapacity(groups[gi], size), budget);
          if (take <= 0) continue;
          budget -= take;
          if ((groups[gi].choices ?? []).length) optionQty[gi] = { 0: take };
          else optionQty[gi] = { __inline: 1 };
        }
        const entry: Any = {
          id: 'g', unitName: u.name, size, optionQty,
          armory: [], traits: [], powers: [], prayers: [],
        };
        const state: Any = {
          archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 30000,
          army: [entry], traitPool: [], alliedFaction: null, alliedArchetype: '',
          alliedLegacy: '', alliedTraitPool: [], campaignTraitBonus: 0,
        };

        let errs: Any[] = [];
        try {
          errs = (validateArmy(state, data) ?? [])
            // ONLY the over-allocation message. Widening this to every error the unit raises
            // pulls in unrelated rules the harness army cannot satisfy (Legionnaires want a
            // veteran ability) and turns the guard into noise.
            .filter((x: Any) => x.type === 'error' && String(x.text).startsWith(u.name + ':')
              && /swaps selected across multiple options/.test(String(x.text)));
          resolveUnitProfile(entry, u, state, data);          // must not throw either
        } catch (e) {
          console.log(`!! ${f}  ${u.name}  — threw: ${(e as Error).message}`);
          bad++; continue;
        }
        if (errs.length) {
          bad++;
          console.log(`!! ${f}  ${u.name}  (${gis.length} groups replace "${weapon}", size ${size})`);
          for (const e of errs) console.log(`      ${e.text}`);
        }
      }
    }
  }
  console.log(`\n${clusters} cross-group swap cluster(s) checked, ${bad} disagreeing.`);
  process.exit(bad ? 1 : 0);
}
main();
