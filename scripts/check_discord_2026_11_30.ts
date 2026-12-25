/**
 * Discord 2026-11-30: (1) a Commissar in an allied Traitor Guard detachment blanked the page, (2) a Drop Pod Assault army could not take the
 * fifth pod, (3) an Ironclad Dreadnought (13+13+10 = 36) passed Skirmish. Lists: scratch_cx/share_*.json (fetched from /api/rosters?token=).
 * npx tsx scripts/check_discord_2026_11_30.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import fs from 'node:fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy, computeAlliedFreeSlotAdjustments, dedicatedTransportCap } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
let failed = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const S = () => useArmyStore.getState();
const share = (t: string) => JSON.parse(fs.readFileSync(`scratch_cx/share_${t}.json`, 'utf8')).roster.data;

(async () => {
  const L: Any = FACTION_LOADERS;
  const ig: Any = await L.imperial_guard();
  const csm: Any = await L.chaos_space_marines();
  const sm: Any = await L.space_marines();

  // 1. Truesight: the allied slice carries no traits; the engine must not need them.
  {
    const s1 = share('e35df7943a573567b50b72f463a2bcbd');
    S().clearArmy(); S().setData(ig);
    S().setAlliedFaction(s1.alliedFaction); S().setAlliedData(await L[s1.alliedFaction]());
    S().injectArchetypeArmory(csm, true); S().injectArchetypeArmory(csm, true, 'ally');
    S().importRoster(JSON.stringify(s1));
    const slice = S().data!.allied![s1.alliedFaction];
    delete (slice as Any).traits;   // the shape that crashed: the ally is a whole codex since 2026-12-25, and the engine must still not need its traits
    let threw = false;
    try { computeAlliedFreeSlotAdjustments(S().army, slice as Any, s1.alliedFaction, S() as Any); } catch { threw = true; }
    ok(!threw, 'free-slot adjustments over the allied slice do not throw (a Commissar and a Penal Legion Squad in the list)');
    threw = false;
    try { validateArmy(S() as Any, S().data!, S().alliedData); } catch { threw = true; }
    ok(!threw, 'validateArmy does not throw');
  }

  // 2. Rigzar's Drop Pod Assault list: five non-pod units, five pods.
  {
    const s2 = share('446a02d69d5db3e315cd5fdd88969586');
    S().clearArmy(); S().setData(sm);
    S().importRoster(JSON.stringify(s2));
    const rule = getArchetypeRule('Drop Pod Assault');
    ok(!!rule?.everyUnitEmbarks, 'Drop Pod Assault carries everyUnitEmbarks');
    ok(!!getArchetypeRule('Tyrannocyte Assault')?.everyUnitEmbarks && !!getArchetypeRule('Dreadclaw Assault')?.everyUnitEmbarks, 'Tyrannocyte Assault and Dreadclaw Assault carry it too');
    ok(!getArchetypeRule('Armoured Spearhead')?.everyUnitEmbarks, 'an ordinary archetype does not');
    const cap = dedicatedTransportCap(S() as Any, S().data!, rule, false);
    ok(cap === 5, `Dedicated Transport cap is 5 for the five passenger selections (got ${cap})`);
    const bad = validateArmy(S() as Any, S().data!, null).filter(v => v.type === 'error' && /Dedicated Transport/i.test(v.text) && /\b5\b/.test(v.text));
    ok(bad.length === 0, 'no Dedicated Transport over-max error for 5 pods' + (bad.length ? ': ' + bad.map(b => b.text).join(' | ') : ''));
    S().importRoster(JSON.stringify({ ...s2, archetype: '' }));
    const capPlain = dedicatedTransportCap(S() as Any, S().data!, getArchetypeRule(''), false);
    ok(capPlain < 5, `without the archetype the cap stays the Infantry count (${capPlain})`);
  }

  // 3. Skirmish: the Ironclad is out even as the single unit allowed 34.
  {
    S().clearArmy(); S().setData(sm); S().setEngagement('skirmish'); S().setPointLimit(1500);
    S().addUnit('Ironclad Dreadnought', 'Elites');
    const errs = validateArmy(S() as Any, S().data!, null).filter(v => v.type === 'error').map(v => v.text);
    ok(errs.some(e => /combined armour value of 36/.test(e)), 'Skirmish: an Ironclad Dreadnought (36) is an error on its own');
  }
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
