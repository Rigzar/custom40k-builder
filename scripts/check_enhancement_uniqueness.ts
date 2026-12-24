/**
 * Guard: GH#136 — "Every enhancement is unique per army. Can be taken multiple times."
 *
 * Reported by Rigzar via the in-app form, on the Necrons Tomb world relic: "a second Tomb World
 * Relic can only be taken when you haven't yet closed the window from adding the first one. And
 * when you can click Add Another, it just duplicates the same selection."
 *
 * CANON, Necrons 1.9.ods -> Armory rows 68-73: "Tomb world relic: One weapon of the model gains
 * one of the following: +6" Range (only for ranged weapons) / +1 Strength / -1 AP / +1 AT. Every
 * enhancement is unique per army. Can be taken multiple times."
 *
 * Note the rule is STRONGER than the report asked for: not merely "a different enhancement from
 * the one on this model" but unique across the WHOLE ARMY.
 *
 * NINETEEN relics in the game enumerate enhancements this way; ALL of them carry the "unique per
 * army" line (in TWO wordings) and TEN also say "can be taken multiple times" -- never a Necron bug.
 *
 * Two causes, and the guard asserts both plus the rule itself:
 *   1. the enhancement picker was rendered only while the item was NOT yet bought
 *      (`!(getSelId?.(arm.name))`), so a second copy could never be given its own enhancement;
 *   2. the pending choice is keyed by item NAME in modal state, so "+ Add another" re-used the
 *      first copy's value and duplicated it.
 *
 *   npx tsx scripts/check_enhancement_uniqueness.ts
 */
import { source } from './_sources';
import * as fs from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import {
  isEnumerableWeaponChoice, parseEnumerableWeaponChoices,
  allowsMultipleCopies, enhancementsUniquePerArmy,
} from '../src/engine/equipMods';
import { validateArmy } from '../src/engine/validators';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

/** Strip comments so a source assertion cannot pass on the strength of a comment. */
const code = (p: string) => source(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

(async () => {
  // ── 1. the canon text, read from the data rather than assumed ───────────────
  const necrons: Any = await (FACTION_LOADERS as Any)['necrons']();
  const relic: Any = [...(necrons.armory_general?.weapons ?? []), ...(necrons.armory_general?.equipment ?? [])]
    .find((a: Any) => a.name === 'Tomb world relic');
  if (!relic) fail('Necrons: no "Tomb world relic" in the general armoury');
  else {
    if (!isEnumerableWeaponChoice(relic.desc)) fail('Tomb world relic is not recognised as an enumerable-enhancement item');
    if (!allowsMultipleCopies(relic.desc)) fail('Tomb world relic should allow multiple copies ("Can be taken multiple times")');
    if (!enhancementsUniquePerArmy(relic.desc)) fail('Tomb world relic should be enhancement-unique per army');
    const opts = parseEnumerableWeaponChoices(relic.desc);
    if (opts.length !== 4) fail(`Tomb world relic offers ${opts.length} enhancements, the sheet lists 4 (got ${JSON.stringify(opts)})`);
  }

  // ── 2. it was never a Necron bug — count the whole game ─────────────────────
  const FACTIONS = ['adeptus_custodes','adeptus_mechanicus','adeptus_sororitas','assassins','chaos_daemons',
    'chaos_space_marines','dark_eldar','eldar','genestealer_cults','grey_knights','harlequins','imperial_guard',
    'inquisition','leagues_of_votann','necrons','orks','space_marines','tau_empire','tyranids'];
  let enumerable = 0, multi = 0, uniqArmy = 0;
  for (const f of FACTIONS) {
    let d: Any;
    try { d = await (FACTION_LOADERS as Any)[f](); } catch { continue; }
    const pools = [d.armory_general, ...Object.values<Any>(d.armory_legions ?? {}), ...Object.values<Any>(d.armory_marks ?? {})];
    for (const pool of pools) {
      for (const a of [...(pool?.weapons ?? []), ...(pool?.equipment ?? [])]) {
        if (!isEnumerableWeaponChoice(a.desc)) continue;
        enumerable++;
        if (allowsMultipleCopies(a.desc)) multi++;
        if (enhancementsUniquePerArmy(a.desc)) uniqArmy++;
      }
    }
  }
  if (enumerable !== 19) fail(`${enumerable} enumerable-enhancement relics found; there were 19 when this was written`);
  if (multi !== 11) fail(`${multi} say "can be taken multiple times"; the sheets of 2026-12-24 have 11`);
  // All nineteen carry the rule, in one of TWO wordings: eighteen say "Every enhancement is
  // unique per army" and the Custodes Vault weapon says "Each improvement is unique per army".
  // Asserting all 19 is what would catch a third wording appearing in a future sheet.
  if (uniqArmy !== 19) fail(`${uniqArmy} of ${enumerable} say "unique per army"; all 19 do, in two wordings`);

  // ── 3. the rule, through the REAL validator ─────────────────────────────────
  if (relic) {
    const lordName: string | undefined = Object.keys(necrons.units)
      .find(n => necrons.units[n].is_character && (necrons.units[n].has_armory_access ?? true));
    const holder = lordName ?? Object.keys(necrons.units)[0];
    const u: Any = necrons.units[holder];
    const sel = (id: string, power: string) => ({
      id, itemName: 'Tomb world relic', source: necrons.armory_general?.name ?? '', section: 'equipment',
      points: 10, isCharacter: true, chosenPower: power, targetWeapon: undefined,
    });
    const entry = (id: string, powers: string[]): Any => ({
      id, unitName: holder, slot: u.slot, size: u.default_size ?? 1, optionQty: {},
      armory: powers.map((p, i) => sel(`${id}-${i}`, p)), traits: [], powers: [], prayers: [], pacts: [],
    });
    const base: Any = {
      traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null,
      engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
    };
    const errs = (army: Any[]) => {
      const res: Any = validateArmy({ ...base, army }, necrons, necrons);
      return ((res?.items ?? res ?? []) as Any[]).filter(i => /unique per army/i.test(String(i.text ?? '')) && !/specialisation/i.test(String(i.text ?? '')));
    };
    const A = 'Additional +1 Strength', B = 'Additional -1 AP';
    if (errs([entry('a', [A])]).length) fail('control: ONE relic with one enhancement is legal and was flagged');
    if (errs([entry('a', [A, B])]).length) fail('control: TWO relics with DIFFERENT enhancements on one model is legal and was flagged');
    if (!errs([entry('a', [A, A])]).length) fail('the same enhancement twice on one model was NOT flagged');
    if (!errs([entry('a', [A]), entry('b', [A])]).length) fail('the same enhancement on two different units was NOT flagged — the rule is per ARMY');
  }

  // ── 4. the picker, which is where the player actually hit it ────────────────
  const modal = code('src/components/ArmoryModal.tsx');
  // BOTH pickers, named individually. A bare search for `allowsMultipleCopies(arm.desc)` passed
  // while the ENHANCEMENT gate was still broken, because the WEAPON-TARGET gate one line above
  // matched it -- caught by driving the real modal, not by this guard. A second relic needs both:
  // which weapon it improves, and which improvement.
  if (!/needsTarget[^\n]*allowsMultipleCopies\(arm\.desc\)/.test(modal))
    fail('ArmoryModal.tsx: the WEAPON-TARGET picker does not stay open for a relic that may be taken multiple times');
  if (!/needsPower[^\n]*allowsMultipleCopies\(arm\.desc\)/.test(modal))
    fail('ArmoryModal.tsx: the ENHANCEMENT picker does not stay open for a relic that may be taken multiple times');
  if (!/takenEnhancements\?\.\(arm\)/.test(modal))
    fail('ArmoryModal.tsx: the picker does not disable enhancements already taken in the army');

  console.log(`\n${enumerable} enumerable-enhancement relics; ${multi} may be taken multiple times, ${uniqArmy} are unique per army`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
