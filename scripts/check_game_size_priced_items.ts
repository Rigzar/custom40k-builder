/**
 * Guard: the one armoury item in the game whose price is a SENTENCE, not a number.
 *
 * Tau Empire 1.4.ods -> Armory row 46, "Tactical philosophiesᴵ". Its price cell reads
 * "10p per 500p game size". Every other price in all 21 codices is a plain number -- swept to be
 * certain -- so the parser had nowhere to put this one and stored null, and the item could be
 * bought FOR FREE. At a 2500-point game it costs 50.
 *
 * Found by `audit_faction_rule_coverage.cjs`: the Tau "Tactical philosophies" army rule was named
 * nowhere the engine could act on it, and reading it led to the price rather than the rule.
 *
 * It scales with GAME SIZE, not with the unit's models or Wounds, so it cannot ride on
 * `ArmorySelection.scaling` and `pointLimit` had to be threaded into the points chain -- REQUIRED,
 * not defaulted, for the same reason `faction` is: a forgotten call site would under-charge in
 * silence rather than fail to compile. The compiler named twelve.
 *
 *   npx tsx scripts/check_game_size_priced_items.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeUnitPoints, gameSizePrice } from '../src/engine/points';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };
const eq = (label: string, got: Any, want: Any) => {
  if (got !== want) fail(`${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};

(async () => {
  // ── the rate, straight from the sheet's wording ────────────────────────────
  eq('500-point game',  gameSizePrice('Tactical philosophies', 500), 10);
  eq('1000-point game', gameSizePrice('Tactical philosophies', 1000), 20);
  eq('2000-point game', gameSizePrice('Tactical philosophies', 2000), 40);
  eq('2500-point game', gameSizePrice('Tactical philosophies', 2500), 50);
  // The sheet's own superscript marker must not stop it matching.
  eq('with the sheet\'s superscript', gameSizePrice('Tactical philosophiesᴵ', 2500), 50);
  eq('an ordinary item is unaffected', gameSizePrice('Teleport homing beacon', 2500), null);
  eq('no game size yet', gameSizePrice('Tactical philosophies', 0), null);

  // ── and it reaches the points engine ───────────────────────────────────────
  const d: Any = await (FACTION_LOADERS as Any)['tau_empire']();
  const pool = [...(d.armory_general?.weapons ?? []), ...(d.armory_general?.equipment ?? [])];
  const it: Any = pool.find((a: Any) => /tactical philosoph/i.test(a.name));
  if (!it) { fail('Tau: "Tactical philosophies" is not in the general armoury at all'); }
  else {
    if (it.p_unit != null || it.p_char != null)
      fail(`the sheet prices this in words, so both columns should be null (got ${it.p_unit}/${it.p_char}) — if the sheet now has a number, delete the special case`);
    const holder = Object.entries<Any>(d.units).find(([, u]) => u.is_character && (u.has_armory_access ?? true));
    if (!holder) fail('no Tau character with armoury access to price it on');
    else {
      const [name, u] = holder;
      const mk = (buy: boolean): Any => ({
        id: 'x', unitName: name, slot: u.slot, size: u.default_size ?? 1, optionQty: {},
        armory: buy ? [{ id: 'a', itemName: it.name, source: d.armory_general.name, section: 'equipment', points: 0, isCharacter: true }] : [],
        traits: [], powers: [], prayers: [], pacts: [],
      });
      for (const [limit, want] of [[1000, 20], [2500, 50]] as [number, number][]) {
        const delta = computeUnitPoints(mk(true), u, '', d.faction, limit) - computeUnitPoints(mk(false), u, '', d.faction, limit);
        eq(`${name} points delta at ${limit} pts`, delta, want);
      }
    }
  }

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
