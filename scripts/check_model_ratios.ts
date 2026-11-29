/**
 * "Per 5 Accursed Cultist models you may set up 1 Torment" / "The unit may contain one Runtherd for every 3 Snotling Herd models":
 * a model type capped by the count of another, read from the unit's own sentence (src/data/modelRatios.ts). The engine's stepper and
 * validator already enforced Model.ratio_per_n, but the data had lost the fields (the unit update script owns the model rows).
 * Rigzar, 2026-11-29: "1-3" means one is included, up to three; the sentence caps one per 5 cultists.
 *   npx tsx scripts/check_model_ratios.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { readModelRatio, ratioModels } from '../src/data/modelRatios';
type Any = any;

(async () => {
  const bad: string[] = [];
  const ok = (c: boolean, m: string) => { if (!c) bad.push(m); };

  // 1. every ratio sentence in the game resolves to two model rows of its unit
  let found = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const [un, u] of Object.entries<Any>(d.units ?? {})) for (const g of u.option_groups ?? []) {
      const s = readModelRatio(g.header ?? ''); if (!s) continue;
      found++;
      const pair = ratioModels(u, s);
      if (!pair) { bad.push(`${fk}/${un}: "${g.header}" names no model row of the unit (${(u.models ?? []).map((m: Any) => m.name).join(' / ')})`); continue; }
      ok(pair.capped.ratio_per_n === s.per && pair.capped.ratio_of === pair.of.name, `${fk}/${un}: ${pair.capped.name} did not get ratio ${s.per} of ${pair.of.name}`);
    }
  }
  ok(found >= 5, `only ${found} ratio sentences found, the check did not look at the data it should`);

  // 2. the cases
  const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
  const cult = csm.units['Accursed Cultists'];
  const torment = cult.models.find((m: Any) => m.name === 'Torment');
  ok(torment.ratio_per_n === 5 && torment.ratio_of === 'Accursed Cultist', 'Torment is capped one per 5 Accursed Cultist');
  ok(torment.min === 1, `the sheet's "1-3 Torment" is kept: one comes with the unit (min 1), got min ${torment.min}`);
  const orks: Any = await (FACTION_LOADERS as Any).orks();
  const rt = (u: string) => orks.units[u].models.find((m: Any) => m.name === 'Runtherd');
  ok(rt('Gretchins').ratio_per_n === 10 && rt('Gretchins').min === 1, 'Gretchins: Runtherd per 10 Gretchin, the sheet minimum of 1 is kept');
  ok(rt('Snotlings').ratio_per_n === 3 && rt('Snotlings').min === 1, 'Snotlings: Runtherd per 3 Snotling Herd, the sheet minimum of 1 is kept');
  const eld: Any = await (FACTION_LOADERS as Any).eldar();
  ok(eld.units['Storm Guardians'].models.find((m: Any) => m.name === 'Serpent scale platform')?.ratio_per_n === 5, 'Storm Guardians: Serpent scale platform per 5 (the header used to say "shield")');
  ok(eld.units['Guardian Defenders'].models.find((m: Any) => m.name === 'Heavy weapon platform')?.ratio_per_n === 5, 'Guardian Defenders: Heavy weapon platform per 5');
  const tg = csm.units['Traitor Guard'];
  ok(!tg.models.find((m: Any) => m.name === 'Chaos Ogryn')?.ratio_per_n, 'Traitor Guard: the current sheet has no ratio sentence for the Chaos Ogryn, none is invented');

  // 3. through the real store: the stepper cap, the surplus taken along, and the validator
  const S = () => useArmyStore.getState();
  S().clearArmy(); S().setData(csm); S().setEngagement('pitched'); S().setPointLimit(3000);
  S().addUnit('Accursed Cultists', 'Troops');
  const id = S().army[0].id;
  ok((S().army[0].modelSizes?.['Torment'] ?? 0) === 1, `a new Accursed Cultists unit starts with its one Torment, got ${S().army[0].modelSizes?.['Torment']}`);
  S().updateModelSize(id, 'Accursed Cultist', 15);
  S().updateModelSize(id, 'Torment', 3);
  ok(S().army[0].modelSizes?.['Torment'] === 3, '15 cultists may have 3 Torments');
  S().updateModelSize(id, 'Accursed Cultist', 12);
  ok(S().army[0].modelSizes?.['Torment'] === 2, `lowering to 12 cultists takes the third Torment along (got ${S().army[0].modelSizes?.['Torment']})`);
  S().updateModelSize(id, 'Accursed Cultist', 10);
  ok(S().army[0].modelSizes?.['Torment'] === 2, '10 cultists keep 2 Torments');
  S().updateModelSize(id, 'Accursed Cultist', 11);
  S().updateModelSize(id, 'Accursed Cultist', 10);
  // an over-cap list (pasted JSON, older save) is still flagged
  const over = { ...S().army[0], modelSizes: { 'Accursed Cultist': 10, Torment: 3 }, size: 13 };
  const state: Any = { ...S(), army: [over] };
  const errs = (validateArmy(state, csm) as Any[]).map(e => String(e.text));
  ok(errs.some(t => /Torment/.test(t) && /(?:per|ratio|max)/i.test(t)), 'the validator flags 3 Torments with 10 cultists');
  const fine = { ...S().army[0], modelSizes: { 'Accursed Cultist': 10, Torment: 2 }, size: 12 };
  ok(!(validateArmy({ ...S(), army: [fine] } as Any, csm) as Any[]).some(e => /Torment/.test(String(e.text)) && /(?:per|ratio|max)/i.test(String(e.text))), 'the validator accepts 2 Torments with 10 cultists');

  console.log(`${found} ratio sentences read`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  every ratio sentence resolves, the Torment keeps the minimum of one the sheet gives it and is capped one per five, and the store and the validator agree');
})();
