/**
 * One answer for "which Marks does this unit have" (src/engine/marks.ts), asked of both Chaos books. The Index of the Chaos Space Marines and of the
 * Chaos Daemons print the four gods' Marks word for word the same; what differs is the Armouries, the disciplines and Mark of Chaos Undivided.
 * An Ascended Daemon Prince "has all Marks of Chaos", a Black Crusade champion bought all four: both must count as marked by every god everywhere.
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('FAIL', l, x, '!=', y); } };
(async () => {
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { marksOf, allMarksOf } = await import('../src/engine/marks');
  const { effectiveKeywords, isItemMarkBlocked, isItemRequirementsBlocked, MARK_GLYPHS } = await import('../src/engine/keywords');
  const { allowedDisciplines } = await import('../src/engine/disciplineAccess');
  const { isOptionAvailable } = await import('../src/engine/loadout');
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { resolveUnit } = await import('../src/engine/points');
  const { validateArmy } = await import('../src/engine/validators');
  const { computeFreeSlotAdjustments } = await import('../src/engine/freeSlots');
  const { markArmoryLost } = await import('../src/utils/armoryGuard');
  const S = () => useArmyStore.getState() as Any;
  const GODS = ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch'];
  const start = async (f: string) => { const d: Any = await (FACTION_LOADERS as Any)[f](); S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(3000); return d; };
  const see = (d: Any, i = 0) => {
    const e = S().army[i], u = resolveUnit(e, d)!, rp = resolveUnitProfile(e, u, S(), d) as Any;
    const k = effectiveKeywords(u, e, null).map((x: string) => x.toLowerCase());
    const disc = allowedDisciplines(u, e, d, { archetype: '', legacy: '', legacy2: '', unitLegacies: [] }).disciplines.map(([n]: Any) => n);
    const gi = u.option_groups.findIndex((g: Any) => /upgraded to a psyker/i.test(g.header)), cond = u.option_groups[gi]?.available_if;
    return {
      marks: [...marksOf(e, u)].sort(), keywords: GODS.filter(g => k.includes(g.toLowerCase())),
      armouries: GODS.filter(g => d.armory_marks[g] && !markArmoryLost({ ...e, armory: [{ id: 'a', itemName: 'x', source: `${g} Armoury` } as Any] }, u).length),
      glyphs: Object.entries(MARK_GLYPHS).filter(([ch]) => !isItemMarkBlocked({ name: 'x' + ch } as Any, { marks: marksOf(e, u) })).map(([, g]) => g).sort(),
      gods: ['Change', 'Decay', 'Excess'].filter(n => disc.some((x: string) => x.startsWith(n))),
      psyker: !!rp.effectivePsyker, upgrade: !cond || isOptionAvailable(cond, u.locked_mark ?? e.mark, u.keywords, d.faction, null as Any, allMarksOf(e, u)), gi, rp, u, e,
    };
  };
  const errors = (d: Any) => validateArmy(S(), d, null).filter((v: Any) => v.type === 'error' && /mark|psyker/i.test(v.text)).map((v: Any) => v.text);

  // ── Chaos Daemons: the Ascended Daemon Prince, whatever Mark was picked before it ascended ──
  const cd = await start('chaos_daemons');
  for (const mark of [null, ...GODS]) {
    const l = `Ascended Daemon Prince (${mark ?? 'no Mark'} picked)`;
    S().clearArmy(); S().addUnit('Daemon prince', 'Heavy Support'); const id = S().army[0].id;
    if (mark) S().updateUnit(id, { mark });
    const asc = cd.units['Daemon prince'].option_groups.findIndex((g: Any) => /Ascended/.test(g.header));
    S().setOptionQty(id, asc, '__inline', 1);
    let v = see(cd);
    eq(l + ': Marks', v.marks, GODS); eq(l + ': keywords', v.keywords, GODS); eq(l + ': armouries', v.armouries, GODS); eq(l + ': items of one god', v.glyphs, GODS);
    eq(l + ': disciplines of the gods', v.gods, ['Change', 'Decay', 'Excess']);
    eq(l + ': is a psyker', v.psyker, true); eq(l + ': may buy the +5 psyker upgrade', v.upgrade, true);
    eq(l + ': the Mark of Tzeentch wards it', v.rp.injectedAbilities.some((a: string) => /^Mark of Tzeentch: .*Warded/.test(a)), true);
    S().setOptionQty(id, v.gi, '__inline', 1); v = see(cd);
    eq(l + ': with the upgrade it manifests and denies one more', v.rp.injectedAbilities.some((a: string) => /manifest and deny an additional power/.test(a)), true);
    eq(l + ': no Mark or psyker error', errors(cd), []);
  }
  // "For every HQ unit with a Mark of Khorne, you may select one Slaughterbrute without using up a Fast Attack slot"
  const free = () => (computeFreeSlotAdjustments(S().army, cd, null as Any, S()) as Any).fa;
  S().addUnit('Slaughterbrute', 'Fast Attack'); eq('Slaughterbrute is free next to an ascended prince', free(), 1);
  S().clearArmy(); S().addUnit('Daemon prince', 'Heavy Support'); S().updateUnit(S().army[0].id, { mark: 'Khorne' }); S().addUnit('Slaughterbrute', 'Fast Attack');
  eq('Slaughterbrute is not free next to a Heavy Support prince', free(), 0);
  // a plain prince: only the picked god
  for (const mark of GODS) {
    S().clearArmy(); S().addUnit('Daemon prince', 'Heavy Support'); S().updateUnit(S().army[0].id, { mark });
    const v = see(cd); eq(`Daemon prince of ${mark}`, [v.marks, v.keywords, v.armouries, v.upgrade], [[mark], [mark], [mark], mark !== 'Khorne']);
  }

  // ── Chaos Space Marines: same Marks, their own Armouries, plus Undivided and the Black Crusade champion ──
  const csm = await start('chaos_space_marines');
  for (const mark of [...GODS, 'Undivided']) {
    S().clearArmy(); S().addUnit('Daemon Prince', 'HQ'); S().updateUnit(S().army[0].id, { mark });
    const v = see(csm), own = GODS.filter(g => g === mark);
    eq(`CSM Daemon Prince of ${mark}`, [v.marks, v.keywords, v.armouries, v.upgrade], [[mark], own, own, mark !== 'Khorne']);
    eq(`CSM Daemon Prince of ${mark}: psyker by its Mark`, v.psyker, mark === 'Tzeentch');
  }
  S().clearArmy(); S().addUnit('Daemon Prince', 'HQ'); S().updateUnit(S().army[0].id, { blackCrusadeHQ: true });
  const c = see(csm);
  eq('Black Crusade champion', [c.marks, c.keywords, c.armouries, c.gods, c.psyker], [GODS, GODS, GODS, ['Change', 'Decay', 'Excess'], true]);
  eq('Black Crusade champion bought the Mark of Khorne: no +5 upgrade', c.upgrade, false);

  // ── A role the datasheet sells counts once it is bought: the Armory sells it the "Psyker only" and "Priest only" items (GH#362) ──
  const inq = await start('inquisition'); S().addUnit('Inquisitor', 'HQ');
  const role = (re: RegExp, on: number) => { const u = inq.units.Inquisitor; S().setOptionQty(S().army[0].id, u.option_groups.findIndex((g: Any) => re.test(g.header)), '__inline', on); const rp = resolveUnitProfile(S().army[0], u, S(), inq) as Any; return ['Psyker', 'Priest'].filter(k => !isItemRequirementsBlocked({ requires_keywords: [k] } as Any, rp.keywords)); };
  eq('a bare Inquisitor is neither', role(/psyker/i, 0), []); eq('an Inquisitor upgraded to a psyker', role(/psyker/i, 1), ['Psyker']);
  role(/psyker/i, 0); eq('an Inquisitor upgraded to a priest', role(/priest/i, 1), ['Priest']);

  // ── "Clear" and "Start a new army" keep the codex on screen, so they must keep its name: the rules of the codex are looked up by it ──
  for (const f of Object.keys(FACTION_LOADERS)) { const d = await start(f); S().clearArmy(); eq(`${f}: the army is still of its own codex after clearing it`, S().faction, d.faction); }

  // ── Nobody works the Mark out alone: "locked, else forced, else picked" is written once ──
  const ALLOWED: Record<string, string> = {
    'src/engine/marks.ts': 'the answer', 'src/engine/resolver.ts': 'the single Mark whose bonus is added to the stats', 'src/engine/points.ts': 'the Mark that is charged',
    'src/engine/validation/archetypeRules.ts': 'options, asked together with allMarksOf', 'src/engine/validation/archetypeComposition.ts': 'one Mark for all, after allMarksOf',
    'src/engine/validation/heresyRules.ts': 'Horus Heresy Legions', 'src/components/ArmoryModal.tsx': 'the open tab, after allMarks',
  };
  (function walk(dir: string) {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, f.name).replace(/\\/g, '/');
      if (f.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(p) && !ALLOWED[p] && /locked_mark\s*\?\?/.test(readFileSync(p, 'utf8'))) { bad++; console.log('FAIL', p, 'works out the Mark by itself: ask marksOf (src/engine/marks.ts)'); }
    }
  })('src');
  console.log(bad ? `${bad} failure(s)` : 'ok: both Chaos books, one answer about Marks');
  process.exit(bad ? 1 : 0);
})();
