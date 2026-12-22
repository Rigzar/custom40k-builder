/**
 * Guard: the Core Book's "Unit Types" section, limited to what a ROSTER BUILDER owns.
 *
 * Most of that section is in-game action — Tank Shock, firing arcs, the Vehicle Damage Chart,
 * Hover Mode — and is correctly prose in the wiki, not engine code. Four of its statements do
 * change something this app prints or decides, and those are asserted here. Core Rules 1.264:
 *
 *   1. Monstrous Creature AND Monstrous Infantry both state, under Movement: "Cannot enter
 *      transport vehicles." `unitHasTransportOption` used to answer by asking whether unit_type
 *      contains "Infantry", which "Monstrous Infantry" does — 33 units were told they could embark.
 *   2. `is_monster` means Monstrous CREATURE (or Gargantuan), not Monstrous Infantry. The canon is
 *      the price header on every Army Customisation sheet: "NORMAL | CHARACTER MODELS | MONSTROUS
 *      CREATURES & VEHICLES" — the third column, which is_monster selects, is for creatures and
 *      vehicles. 53/53 Monstrous Creatures carried it; 2 of 37 Monstrous Infantry wrongly did too.
 *   3. "Vehicles automatically pass Leadership tests as they do not have a Leadership value" — so
 *      no vehicle-type model may print an LD on its datacard.
 *   4. "Walker: Acts like Vehicles" — every Walker must carry is_vehicle, since every vehicle gate
 *      in the engine (armoury access, trait scope, HP-vs-W, points) reads the flag, not the string.
 *
 * Jump Pack Infantry's "Gains the Deep Strike special rule" is the fifth, and already has its own
 * guard: scripts/check_jump_pack_deep_strike.ts.
 *
 *   npx tsx scripts/check_unit_types.ts
 */
import { unitHasTransportOption } from '../src/engine/transportGate';

const FACTIONS = [
  'adeptus_custodes', 'adeptus_mechanicus', 'adeptus_sororitas', 'assassins', 'chaos_daemons',
  'chaos_space_marines', 'dark_eldar', 'eldar', 'genestealer_cults', 'grey_knights',
  'harlequins', 'imperial_guard', 'inquisition', 'leagues_of_votann', 'necrons', 'orks',
  'space_marines', 'tau_empire', 'tyranids',
];

type Any = any;
let failures = 0;
const fail = (claim: string, detail: string) => { failures++; console.log(`  WRONG [${claim}] ${detail}`); };

/** unit_type tokens that make a model a vehicle for the Core Book's purposes (Walker "acts like
 * Vehicles"; a Flyer may be either, so it is judged by its own flag and not by this test). */
const isVehicleType = (t: string) => /\b(vehicle|walker|super-heavy)\b/i.test(t);
const isMonstrousCreature = (t: string) => /monstrous creature|gargantuan/i.test(t);
const isAnyMonstrous = (t: string) => /monstrous|gargantuan/i.test(t);

(async () => {
  let units = 0;
  const counts = { embark: 0, monster: 0, ld: 0, walker: 0 };

  for (const f of FACTIONS) {
    let mod: Any;
    try { mod = await import(`../data/parsed/${f}/units/index`); } catch { continue; }
    for (const u of Object.values<Any>(mod.units)) {
      units++;
      const t: string = u.unit_type || '';
      const where = `${f}/${u.name}  unit_type="${t}"`;

      // 1. Monstrous models cannot enter a transport.
      if (isAnyMonstrous(t) && unitHasTransportOption(u)) {
        fail('embark', `${where} — offered a transport, but its type cannot enter one`);
        counts.embark++;
      }

      // 2. is_monster is Monstrous Creature / Gargantuan, never Monstrous Infantry.
      if (isAnyMonstrous(t)) {
        const shouldBeMonster = isMonstrousCreature(t);
        if (!!u.is_monster !== shouldBeMonster) {
          fail('is_monster', `${where} — is_monster=${!!u.is_monster}, expected ${shouldBeMonster}`);
          counts.monster++;
        }
      } else if (u.is_monster) {
        fail('is_monster', `${where} — is_monster=true on a type that is not monstrous`);
        counts.monster++;
      }

      // 3. Vehicles have no Leadership value.
      if (isVehicleType(t) || u.is_vehicle) {
        for (const m of (u.models ?? [])) {
          const ld = m.stats?.LD ?? m.stats?.Ld;
          const printed = ld != null && String(ld).trim() !== '' && String(ld).trim() !== '-';
          if (printed) { fail('vehicle-ld', `${where} — model "${m.name ?? ''}" prints LD=${ld}`); counts.ld++; }
        }
      }

      // 4. A Walker acts like a Vehicle, so it must carry the flag every vehicle gate reads.
      if (/\bwalker\b/i.test(t) && !u.is_vehicle) {
        fail('walker', `${where} — Walker without is_vehicle`);
        counts.walker++;
      }
    }
  }

  console.log(`\nchecked ${units} datasheets across ${FACTIONS.length} factions`);
  console.log(`  monstrous offered a transport : ${counts.embark}`);
  console.log(`  is_monster disagreeing w/ type: ${counts.monster}`);
  console.log(`  vehicles printing a Leadership: ${counts.ld}`);
  console.log(`  Walkers without is_vehicle    : ${counts.walker}`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
