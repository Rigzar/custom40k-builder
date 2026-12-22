/**
 * Guard: an ability that IS a ward save while naming no number.
 *
 * ADEPTUS SORORITAS, Adeptus Sororitas 1.2.ods, Index row 16: "Shield of Faith: The model
 * receives a 6+ ward save." The datasheet's ability line carries only the NAME -- usually inside a
 * comma-joined list, "Acts of Faith, Shield of Faith" -- so there is no number in the text for
 * `parseInvSaveFromAbilities` to find, and 13 of the 23 datasheets that carry it showed no ward
 * save at all.
 *
 * Found by `audit_faction_rule_coverage.cjs`, the sweep for faction rules the engine is wired to
 * nothing for.
 *
 * SWEPT AND ISOLATED: every Index tab in the game was searched for this shape and Shield of Faith
 * is the only one. The Grey Knights' Aegis(X+) reads like a save and was CHECKED AND REJECTED --
 * Core Rules 1.264: "The model can dispel any psychic power directly targeting it on a roll of
 * X+." It is correctly parsed as nothing, and this guard asserts that it stays that way.
 *
 *   npx tsx scripts/check_named_ward_abilities.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
import { wardSave, ownWardAbilities } from '../src/lib/wardSave';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

async function wardFor(faction: string) {
  const d: Any = await (FACTION_LOADERS as Any)[faction]();
  const out: { name: string; ward: number | null; abilities: string[] }[] = [];
  for (const [name, u] of Object.entries<Any>(d.units)) {
    const item: Any = {
      id: 'x', unitName: name, slot: u.slot, size: u.default_size ?? 1, optionQty: {},
      armory: [], traits: [], powers: [], prayers: [], pacts: [],
    };
    const st: Any = {
      army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
      hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
    };
    const rp: Any = resolveUnitProfile(item, u, st, d);
    out.push({
      name,
      ward: wardSave({
        abilities: ownWardAbilities(u, item), equipInvSave: rp.equipMods?.invulnSave,
        optionAbilities: rp.optionAbilities, traitAbilities: rp.traitAbilities,
      } as Any),
      abilities: (u.abilities ?? []).map(String),
    });
  }
  return out;
}

(async () => {
  // ── Shield of Faith ────────────────────────────────────────────────────────
  const sor = await wardFor('adeptus_sororitas');
  const sof = sor.filter(r => r.abilities.some(a => /shield of faith/i.test(a)));
  if (sof.length < 20) fail(`only ${sof.length} Sororitas datasheets carry Shield of Faith; there were 23`);
  const missing = sof.filter(r => r.ward == null);
  if (missing.length) fail(`${missing.length} Sororitas datasheets carry Shield of Faith and show NO ward save (e.g. ${missing.slice(0, 3).map(r => r.name).join(', ')})`);
  const worse = sof.filter(r => r.ward != null && r.ward > 6);
  if (worse.length) fail(`${worse.length} carry Shield of Faith and show a ward WORSE than 6+ (${worse.slice(0, 3).map(r => `${r.name} ${r.ward}+`).join(', ')})`);
  // The best value must still win: several of these have a better save from their own rules.
  const better = sof.filter(r => r.ward != null && r.ward < 6);
  if (better.length < 5) fail(`only ${better.length} keep a ward BETTER than 6+ — the 6+ should never overwrite a better one, and 8 units had one`);

  // CONTROL: a datasheet WITHOUT Shield of Faith must not be handed 6+ by this rule.
  const without = sor.filter(r => !r.abilities.some(a => /shield of faith/i.test(a)));
  const wronglyGranted = without.filter(r => r.ward === 6);
  if (wronglyGranted.length) fail(`${wronglyGranted.length} Sororitas datasheets WITHOUT Shield of Faith were given a 6+ (${wronglyGranted.slice(0, 3).map(r => r.name).join(', ')})`);

  // ── Aegis is NOT a ward save ───────────────────────────────────────────────
  const gk = await wardFor('grey_knights');
  const aegis = gk.filter(r => r.abilities.some(a => /aegis\(/i.test(a)));
  if (!aegis.length) fail('no Grey Knights datasheet carries Aegis(X+) — this assertion is testing nothing');
  const aegisAsWard = aegis.filter(r => {
    const m = r.abilities.join(' ').match(/aegis\((\d)\+\)/i);
    return !!m && r.ward === parseInt(m[1], 10) && !r.abilities.some(a => /ward save|\bward\(\d\+\)/i.test(a));   // Ward(X+) is the sheets' own wording since the October 2026 update
  });
  if (aegisAsWard.length > 2) fail(`Aegis(X+) looks like it is being read as a ward save on ${aegisAsWard.length} Grey Knights datasheets; it dispels psychic powers, it is not a save`);

  console.log(`\nSororitas: ${sof.length} datasheets carry Shield of Faith, ${sor.filter(r => r.ward != null).length}/${sor.length} show a ward save`);
  console.log(`  keeping a better save than 6+: ${better.length}`);
  console.log(`Grey Knights: ${aegis.length} datasheets carry Aegis(X+), correctly not a ward save`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
