/**
 * Guard: the five "set up by Deep Strike / Infiltrators for points per Wound" army rules.
 *
 * Reported by a player (Truesight, 2026-09-20): "how do I spend the point per wound for an Eldar
 * unit to get 'webway strike'?" He could not -- the rule existed only as TEXT in each faction's
 * a notes file no screen read, with no toggle, no cost and no cap. Five factions had the same hole.
 *
 * This asserts the numbers against the Index tabs, the cost through the REAL points engine, the
 * cap through the REAL validator and the ability through the REAL resolver. A table of constants
 * agreeing with itself would prove nothing.
 *
 * "For each STARTED 1000 points" (and the Ork "or part thereof") means CEIL. This codebase has
 * been bitten by the floor/ceil pair before, so the cap is asserted at 1000 AND 1001.
 *
 *   npx tsx scripts/check_deployment_upgrades.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import {
  DEPLOYMENT_UPGRADES, getDeploymentUpgrade, unitMayTakeDeploymentUpgrade,
  deploymentUpgradeCost, deploymentUpgradeCap,
} from '../src/engine/deploymentUpgrades';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };
const eq = (label: string, got: Any, want: Any) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};

/** What the Index tab of each codex says, transcribed once. */
const CANON: Record<string, Any> = {
  'Eldar':            { name: 'Webway strike',    ability: 'Infiltrators', perWound: 1, perHull: undefined, eligible: 'any' },   // Eldar 1.16: 'one unit (and any attached character)'
  'Harlequins':       { name: 'Webway strike',    ability: 'Infiltrators', perWound: 1, perHull: undefined, eligible: 'infantry' },
  'Dark Eldar':       { name: 'Webway raid',      ability: 'Infiltrators', perWound: 1, perHull: undefined, eligible: 'infantry' },
  'Adeptus Custodes': { name: 'Lightning strike', ability: 'Deep Strike',  perWound: 1, perHull: 4, eligible: 'infantryOrWalker' },
  'Orks':             { name: 'Tellyporta',       ability: 'Deep Strike',  perWound: 1, perHull: 4, eligible: 'any' },
};

(async () => {
  // ── 1. the table matches the codices ────────────────────────────────────────
  eq('factions with a deployment rule', Object.keys(DEPLOYMENT_UPGRADES).sort(), Object.keys(CANON).sort());
  for (const [faction, c] of Object.entries(CANON)) {
    const up = getDeploymentUpgrade(faction);
    if (!up) { fail(`${faction} has no deployment rule`); continue; }
    eq(`${faction} name`, up.name, c.name);
    eq(`${faction} ability`, up.ability, c.ability);
    eq(`${faction} points per Wound`, up.pointsPerWound, c.perWound);
    eq(`${faction} points per Hull Point`, up.pointsPerHull, c.perHull);
    eq(`${faction} eligibility`, up.eligible, c.eligible);
    eq(`${faction} per how many points`, up.perPoints, 1000);
  }

  // ── 2. "started" means CEIL, not floor ──────────────────────────────────────
  const eldarUp = getDeploymentUpgrade('Eldar')!;
  eq('cap at 1000 pts', deploymentUpgradeCap(1000, eldarUp), 1);
  eq('cap at 1001 pts', deploymentUpgradeCap(1001, eldarUp), 2);
  eq('cap at 2000 pts', deploymentUpgradeCap(2000, eldarUp), 2);
  eq('cap at 2500 pts', deploymentUpgradeCap(2500, eldarUp), 3);
  eq('cap at 0 pts', deploymentUpgradeCap(0, eldarUp), 0);

  // ── 3. eligibility and the two rates ────────────────────────────────────────
  const inf: Any = { unit_type: 'Infantry', models: [{ stats: { W: '1' } }] };
  const veh: Any = { unit_type: 'Vehicle', is_vehicle: true, models: [{ stats: { HP: '3' } }] };
  const walk: Any = { unit_type: 'Vehicle, Walker', is_vehicle: true, models: [{ stats: { HP: '3' } }] };
  const orkMonster: Any = { unit_type: 'Monstrous Creature', is_monster: true, models: [{ stats: { W: '5' } }] };
  const custodes = getDeploymentUpgrade('Adeptus Custodes')!;
  const orks = getDeploymentUpgrade('Orks')!;
  if (!unitMayTakeDeploymentUpgrade(veh, eldarUp)) fail('Eldar 1.16: Webway strike says "one unit", a Vehicle may take it');
  if (!unitMayTakeDeploymentUpgrade(walk, custodes)) fail('Custodes: a Walker must be eligible');
  if (unitMayTakeDeploymentUpgrade(veh, custodes)) fail('Custodes: a plain Vehicle is not Infantry/Walker');
  if (!unitMayTakeDeploymentUpgrade(veh, orks)) fail('Orks: every unit is eligible');
  eq('Eldar infantry pays per Wound (1 x 1W)', deploymentUpgradeCost(inf, 1, eldarUp), 1);
  eq('Custodes Walker pays per Hull Point (4 x 3HP)', deploymentUpgradeCost(walk, 1, custodes), 12);
  eq('Ork vehicle pays the hull rate (4 x 3HP)', deploymentUpgradeCost(veh, 1, orks), 12);
  eq('Ork monstrous creature pays the hull rate (4 x 5W)', deploymentUpgradeCost(orkMonster, 1, orks), 20);

  // ── 4. the cost, through the REAL points engine ─────────────────────────────
  const eldar: Any = await (FACTION_LOADERS as Any)['eldar']();
  const troopName: string | undefined = (eldar.slot_to_units['Troops'] ?? [])
    .find((n: string) => unitMayTakeDeploymentUpgrade(eldar.units[n], eldarUp));
  if (!troopName) { fail('no eligible Eldar Troops unit to price'); }
  else {
    const u: Any = eldar.units[troopName];
    const size = u.default_size ?? 1;
    const wounds = parseInt(u.models[0]?.stats?.W ?? '1', 10) || 1;
    const expected = 1 * wounds * size;
    if (expected === 0) fail('the expected delta is 0 — this assertion would prove nothing');
    eq(`${troopName} cost (1 x ${wounds}W x ${size})`, deploymentUpgradeCost(u, size, eldarUp), expected);

    const mk = (on: boolean, id = on ? 'on' : 'off'): Any => ({
      id, unitName: troopName, slot: u.slot, size, optionQty: {}, armory: [],
      traits: [], powers: [], prayers: [], pacts: [], ...(on ? { deploymentUpgrade: true } : {}),
    });
    const base = computeUnitPoints(mk(false), u, '', eldar.faction);
    const withUp = computeUnitPoints(mk(true), u, '', eldar.faction);
    eq(`${troopName} points delta through computeUnitPoints`, withUp - base, expected);

    // The resolver prices the SAME entry on its own (`pts`, which is what the unit card shows), so
    // both paths must agree -- resolving and pricing are two paths and a fix can land in one only.
    // NOTE: points.ts's `resolveUnit` is the unit LOOKUP, not a pricing call; its models carry the
    // datasheet's base cost and will never move, which is what the first version of this assertion
    // got wrong.
    const stForPts: Any = {
      army: [mk(true)], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
      hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
    };
    const ptsOn: Any = resolveUnitProfile(mk(true), u, stForPts, eldar);
    const ptsOff: Any = resolveUnitProfile(mk(false), u, stForPts, eldar);
    eq(`${troopName} points delta through the resolver`, (ptsOn.pts ?? 0) - (ptsOff.pts ?? 0), expected);

    // ── 5. the ability reaches the card ───────────────────────────────────────
    const state: Any = {
      army: [mk(true)], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
      hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
    };
    const on: Any = resolveUnitProfile(state.army[0], u, state, eldar);
    const notes: string[] = (on.injectedRuleNotes ?? []).map(String);
    if (!notes.some(n => n.includes('Infiltrators') && n.includes('Webway strike')))
      fail(`${troopName} with the upgrade shows no Infiltrators note (got ${JSON.stringify(notes)})`);
    const off: Any = resolveUnitProfile(mk(false), u, state, eldar);
    if ((off.injectedRuleNotes ?? []).some((n: string) => String(n).includes('Webway strike')))
      fail('control: an entry WITHOUT the upgrade shows the note anyway');

    // ── 6. the cap, through the REAL validator ────────────────────────────────
    const flagged = (n: number, limit: number) => {
      const st: Any = { ...state, army: Array.from({ length: n }, (_, i) => mk(true, `u${i}`)), pointLimit: limit };
      const res: Any = validateArmy(st, eldar, eldar);
      return ((res?.items ?? res ?? []) as Any[]).filter(i => /Webway strike/.test(String(i.text ?? '')));
    };
    if (flagged(2, 2000).length) fail('control: 2 units at 2000 pts is legal and was flagged');
    if (!flagged(3, 2000).length) fail('3 units at 2000 pts exceeds the cap and was NOT flagged');
    if (!flagged(2, 1000).length) fail('2 units at 1000 pts exceeds the cap and was NOT flagged');
    if (flagged(2, 1001).length) fail('2 units at 1001 pts is legal (started 1000s ⇒ ceil) and was flagged');
  }

  console.log(`\n${Object.keys(DEPLOYMENT_UPGRADES).length} factions checked against their Index tabs`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
