/**
 * Space Marines sheet 1.18 (Dominic, Discord 2026-12-05): Techmarine may take Flamer + Plasma cutter for +13,
 * Thunderfire Cannon gets Armory access and one Veteran ability, Salamanders Armory gains Forgefather (15) and
 * Miraculous constitution (12). Also CSM "Revoltingly Resilient" 12/15 and Votann "Skimmer bike" 83 without Vanguard.
 *   npx tsx scripts/check_sm_sheet_118.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeUnitPoints } from '../src/engine/points';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const sm: Any = await (FACTION_LOADERS as Any)['space_marines']();
  const mk = (name: string, u: Any, optionQty: Any = {}): Any => ({ id: 'e', unitName: name, slot: u.slot, size: u.default_size ?? 1, mark: null, traits: [], optionQty, armory: [], powers: [], prayers: [], pacts: [] });
  const weaponNames = (p: Any) => (p.weaponGroups ?? []).flatMap((g: Any) => (g.weapons ?? []).map((w: Any) => w.name));

  // Techmarine
  const t = sm.units['Techmarine'];
  ok(['Flamer', 'Plasma cutter'].every(n => t.weapons.some((w: Any) => w.name === n)), 'Techmarine carries the Flamer and Plasma cutter profiles');
  const gi = t.option_groups.findIndex((g: Any) => (g.choices ?? []).some((c: Any) => c.name === 'Flamer, Plasma cutter and a second Servo arm' && c.points === 20));
  ok(gi >= 0, 'Techmarine has the "Flamer, Plasma cutter and a second Servo arm" +20 choice (sheet 1.21; was +13 in 1.18)');
  const base = mk('Techmarine', t);
  const withPair = mk('Techmarine', t, { [gi]: { 0: 1 } });
  const st: Any = { ...useArmyStore.getState(), data: sm, traitPool: [] };
  const p0: Any = resolveUnitProfile(base, t, st, sm), p1: Any = resolveUnitProfile(withPair, t, st, sm);
  ok(!weaponNames(p0).includes('Flamer') && !weaponNames(p0).includes('Plasma cutter'), 'without the choice: no Flamer, no Plasma cutter');
  ok(weaponNames(p1).includes('Flamer') && weaponNames(p1).includes('Plasma cutter'), 'with the choice: Flamer and Plasma cutter appear');
  const pts0 = computeUnitPoints(base, t, '', 'space_marines', 2000), pts1 = computeUnitPoints(withPair, t, '', 'space_marines', 2000);
  ok(pts1 - pts0 === 20, `the set costs +20 (got ${pts1 - pts0})`);

  // Thunderfire Cannon
  const tf = sm.units['Thunderfire Cannon'];
  ok(tf.has_armory_access === true && tf.has_veteran_abilities === true && tf.veteran_max === 1, 'Thunderfire Cannon: armory access + one veteran ability');
  ok(tf.is_character === false, 'Thunderfire Cannon is still not a character');

  // Salamanders
  const sal = (sm.armory_legions['Salamanders'] ?? Object.values(sm.armory_legions).find((l: Any) => /Salamanders/i.test(l.name))) as Any;
  const eq = (n: string) => (sal.equipment as Any[]).find(a => a.name === n);
  ok(eq('Forgefather')?.p_char === 15 && eq('Forgefather')?.p_unit == null && /Unique\.$/.test(eq('Forgefather').desc), 'Salamanders Forgefather: 15 pts, character only, Unique');
  ok(eq('Miraculous constitution')?.p_char === 12 && /Regeneration\(1\)/.test(eq('Miraculous constitution').desc), 'Salamanders Miraculous constitution: 12 pts, Regeneration(1)');
  ok(['Forgefather', 'Miraculous constitution'].every(n => eq(n)?.term_compat && eq(n)?.gravis_compat), 'both are available in Gravis and Terminator armour (sheet marks them G T)');

  // CSM + Votann cells
  const csm: Any = await (FACTION_LOADERS as Any)['chaos_space_marines']();
  const rr = Object.values(csm.armory_legions ?? {}).flatMap((l: Any) => l.equipment ?? []).concat(csm.armory_general?.equipment ?? []).find((a: Any) => a.name === 'Revoltingly Resilient') as Any;
  const nur = (Object.values(csm.armory_marks ?? {}) as Any[]).flatMap((m: Any) => m.equipment ?? []).find((a: Any) => a.name === 'Revoltingly Resilient') ?? rr;
  ok(nur?.p_unit === 12 && nur?.p_char === 15, `CSM Armory of Nurgle: Revoltingly Resilient 12 / 15 (got ${nur?.p_unit}/${nur?.p_char})`);
  const vo: Any = await (FACTION_LOADERS as Any)['leagues_of_votann']();
  const sk = (vo.armory_general.equipment as Any[]).find(a => a.name === 'Skimmer bike');
  ok(sk?.p_char === 83 && !/Vanguard/.test(sk.desc), 'Votann Skimmer bike: 83 pts, no Vanguard');

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
