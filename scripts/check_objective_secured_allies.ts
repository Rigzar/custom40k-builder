/**
 * Guard: "Units that are taken in an allied detachment can never make use of the 'Objective
 * secured!' rule." (Core Rules 1.264, Allies -> Limitation.)
 *
 * THE WORD IS "NEVER", and the ability reaches a unit by three routes. Only the first was gated:
 *   1. the automatic conferral on every Troops selection (resolver.ts);
 *   2. the Eldar Exarch power "STAND FIRM" -- "The model and its unit gain the 'Objective
 *      secured!' ability" -- applied through EXARCH_POWER_EFFECTS.unitAbility;
 *   3. any armoury item whose description QUOTES the ability, which the generic quoted-ability
 *      parser in equipMods picks up: the Grey Knights MANDULIAN RELIQUARY.
 * So an allied Eldar Exarch or an allied Grey Knights character could buy the rule the Core Book
 * says they can never use.
 *
 * The fourth "route" is a red herring worth recording: twelve ARCHETYPE NOTES promise the ability
 * in prose ("All units receive the 'Objective secured!' ability"). Those are display text and
 * grant nothing, so they are correctly untouched here -- but they still read as a promise to a
 * player building an allied detachment.
 *
 * The last case matters as much as the first: an INJECTED SUPPLEMENT unit (Assassins, Horus
 * Heresy) carries its own factionSource WITHOUT being an allied detachment in the rules sense,
 * and must keep the ability. A gate on factionSource alone would pass every other assertion here.
 *
 *   npx tsx scripts/check_objective_secured_allies.ts
 */
import * as fs from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };
const has = (rp: Any) => {
  const pool = [...(rp.abilities ?? []), ...(rp.injectedRuleNotes ?? []), ...(rp.grantedAbilities ?? []),
                ...((rp.equipMods?.grantedAbilities) ?? [])].map(a => typeof a === 'string' ? a : (a?.name ?? ''));
  return pool.some((a: string) => /objective secured/i.test(a));
};

async function profile(faction: string, unitName: string, extra: Any, allied: boolean) {
  const data: Any = await (FACTION_LOADERS as Any)[faction]();
  data.allied = { [faction]: data };
  const u: Any = data.units[unitName];
  if (!u) return null;
  const item: Any = {
    id: 'x', unitName, slot: u.slot, size: u.default_size ?? 1, optionQty: {}, armory: [], traits: [],
    powers: [], prayers: [], pacts: [], ...extra,
    ...(allied ? { factionSource: faction } : {}),
  };
  const state: Any = {
    army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
    hqMark: null, engagement: 'pitched', pointLimit: 3000,
    alliedFaction: allied ? faction : null, alliedArchetype: null,
  };
  return resolveUnitProfile(item, u, state, data);
}

(async () => {
  // ── route 1: the automatic Troops conferral ────────────────────────────────
  const eldar: Any = await (FACTION_LOADERS as Any)['eldar']();
  const troop = (eldar.slot_to_units['Troops'] ?? [])[0];
  if (!troop) fail('no Eldar Troops unit to test the automatic conferral with');
  else {
    const primary = await profile('eldar', troop, {}, false);
    const ally = await profile('eldar', troop, {}, true);
    if (primary && !has(primary)) fail(`control: a PRIMARY Troops selection (${troop}) should have Objective secured! — the probe is measuring nothing`);
    if (ally && has(ally)) fail(`${troop} in an ALLIED detachment still has Objective secured! (automatic conferral)`);
  }

  // ── the case a gate on factionSource ALONE would break ─────────────────────
  // An injected-supplement unit (Assassins, Horus Heresy) carries its own factionSource while a
  // DIFFERENT faction is the ally. It is not an allied detachment, so it keeps the ability.
  if (troop) {
    const data: Any = await (FACTION_LOADERS as Any)['eldar']();
    data.allied = { eldar: data };
    const u: Any = data.units[troop];
    const item: Any = {
      id: 'x', unitName: troop, slot: u.slot, size: u.default_size ?? 1, optionQty: {},
      armory: [], traits: [], powers: [], prayers: [], pacts: [], factionSource: 'assassins',
    };
    const state: Any = {
      army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
      hqMark: null, engagement: 'pitched', pointLimit: 3000,
      alliedFaction: 'eldar', alliedArchetype: null,
    };
    const rp: Any = resolveUnitProfile(item, u, state, data);
    if (!has(rp)) fail(`a supplement-injected Troops unit (factionSource "assassins" while the ALLY is eldar) lost Objective secured! — the gate is reading factionSource alone`);
    else console.log('  ok    a supplement-injected unit keeps it while a different faction is the ally');
  }

  // ── routes 2 and 3: a bought grant ─────────────────────────────────────────
  const grants: [string, string, Any][] = [
    ['eldar', 'Stand firm', { armory: [{ itemName: 'Paragon of war', section: 'equipment', chosenPower: 'Stand firm' }] }],
    ['grey_knights', 'Mandulian Reliquary', { armory: [{ itemName: 'Mandulian Reliquary', section: 'equipment' }] }],
  ];
  for (const [faction, label, extra] of grants) {
    const data: Any = await (FACTION_LOADERS as Any)[faction]();
    // any unit that can actually take it; walk until one shows the ability as a PRIMARY
    let provedPrimary = false, leaked: string | null = null;
    for (const name of Object.keys(data.units)) {
      const p = await profile(faction, name, extra, false);
      if (!p || !has(p)) continue;
      provedPrimary = true;
      const a = await profile(faction, name, extra, true);
      if (a && has(a)) { leaked = name; break; }
    }
    if (!provedPrimary) fail(`control: no ${faction} unit shows Objective secured! from "${label}" even as a PRIMARY — this route is not being exercised`);
    else if (leaked) fail(`"${label}" still grants Objective secured! to ${faction}/${leaked} in an ALLIED detachment`);
    else console.log(`  ok    "${label}" is withheld from an allied detachment and kept for a primary one`);
  }

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  // -- the presentation half ------------------------------------------------
  // The archetype's own sentence on the sheet promises the ability. The engine is right to withhold it, but
  // a panel that promises what the card then does not show is its own bug. Comments are stripped
  // before searching because this file and the component both name the key in their prose.
  const code = (path: string) => fs.readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
  const cfg = code('src/components/ArmyConfig.tsx');
  if (!/isAllied\s*&&\s*\/objective secured\/i\.test\(archetypeDesc\)/.test(cfg))
    fail('ArmyConfig.tsx: the allied archetype notes carry no "Objective secured!" caveat');
  if (!/alliedNoObjectiveSecured/.test(cfg))
    fail('ArmyConfig.tsx: the caveat does not use the alliedNoObjectiveSecured string');
  const i18n = fs.readFileSync('src/i18n/index.ts', 'utf8');
  const langs = (i18n.match(/alliedNoObjectiveSecured:/g) ?? []).length;
  if (langs < 3)
    fail(`alliedNoObjectiveSecured is defined ${langs} times, expected one per language`);

  process.exit(failures === 0 ? 0 : 1);
})();
