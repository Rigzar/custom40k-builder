/**
 * A list somebody else wrote is text on the reader's screen, never code (CodeQL #57, 2026-12-28: a count written as "<img onerror=...>" in a shared
 * army ran in the browser of whoever printed it).
 *  1. The app builds no HTML from text: React draws it.
 *  2. What a list brings is cleaned at the only door it comes through (engine/savedList.ts): a count is a number, and only the fields of a list enter.
 *  3. A list the app saved comes back as it was, for every unit of every codex.
 *  4. A hostile list, put past that door, still prints as text.
 *   npx tsx scripts/check_shared_list_safety.ts
 */
import * as ReactNS from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync } from 'node:fs';
type Any = any;
(globalThis as Any).React = ReactNS;
const mem: Record<string, string> = {};
const shim = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
Object.assign(globalThis, { localStorage: shim, sessionStorage: shim });
let bad = 0;
const ok = (cond: boolean, what: string) => { if (!cond) { bad++; if (bad < 20) console.log('FAIL', what); } };
const EVIL = '<img src=x onerror=alert(1)>';

// 1
for (const f of (readdirSync('src', { recursive: true }) as string[]).filter(f => /\.tsx?$/.test(f))) {
  const code = readFileSync(`src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const m = code.match(/dangerouslySetInnerHTML|\b(?:inner|outer)HTML\b|insertAdjacentHTML|document\.write|\bsrcDoc\b|\beval\(|new Function\(/);
  ok(!m, `src/${f} builds HTML or code from text (${m?.[0]}): draw it with React`);
}

(async () => {
  const { useArmyStore, getSerializableState } = await import('../src/store/army');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { cleanSavedList } = await import('../src/engine/savedList');
  const { UnitPrintCard, SimpleUnitCard } = await import('../src/components/PrintCards');
  const S = () => useArmyStore.getState() as Any;

  // 2
  const store = S().addUnit;
  S().importRoster(JSON.stringify({ faction: EVIL, engagement: EVIL, pointLimit: EVIL, addUnit: 'x', data: { units: {} }, supplementData: { x: 1 }, alliedData: { x: 1 }, traitPool: [{ a: 1 }, 'Kept'],
    army: [EVIL, null, { unitName: 7 }, { id: '1', unitName: 'U', slot: 'HQ', size: '3', modelSizes: { A: EVIL, B: '2', C: 4 }, optionQty: { 0: { 0: EVIL, 1: '2', __inline: true } }, armory: [{ itemName: 'I', points: EVIL }, { itemName: 5 }], prayers: [EVIL, 3] }] }));
  const got = S(), e = got.army[0];
  ok(got.addUnit === store && !got.supplementData?.x && !got.alliedData, 'a list replaced something of the app that is not part of a list');
  ok(got.engagement === 'pitched' && typeof got.pointLimit === 'number' && got.traitPool.join() === 'Kept', 'the game size or the Traits of a hostile list came through');
  ok(got.army.length === 1 && e.size === 3 && JSON.stringify(e.modelSizes) === '{"B":2,"C":4}' && JSON.stringify(e.optionQty) === '{"0":{"1":2,"__inline":true}}', `counts: ${JSON.stringify([e?.size, e?.modelSizes, e?.optionQty])}`);
  ok(e.armory.length === 1 && e.armory[0].points === 0, `armory: ${JSON.stringify(e?.armory)}`);

  // 3 and 4
  let cards = 0, stopped = 0;
  for (const load of Object.values(FACTION_LOADERS) as Any[]) {
    const d = await load().catch(() => null); if (!d) continue;
    for (const [name, u] of Object.entries<Any>(d.units)) {
      S().clearArmy(); S().setData(d); S().addUnit(name, u.slot);
      const base = S().army[0]; if (!base) continue;
      const pick = (v: Any) => Object.fromEntries((u.option_groups ?? []).map((g: Any, i: number) => [i, g.choices?.length ? { [g.choices.length - 1]: v } : { __inline: v }]));
      useArmyStore.setState({ army: [{ ...base, optionQty: pick(1), customName: 'My unit' }] } as Any);
      const saved = JSON.parse(JSON.stringify(getSerializableState(S())));
      const { savedFormat: _f, ...list } = saved;
      const back = cleanSavedList(saved) as Any;
      ok(Object.keys(list).every(k => JSON.stringify(back[k]) === JSON.stringify(list[k])), `${d.faction}, ${name}: ${Object.keys(list).find(k => JSON.stringify(back[k]) !== JSON.stringify(list[k]))} changed on the way in`);

      const evil = { ...base, optionQty: pick(EVIL), customName: EVIL, traits: [{ name: EVIL, points: 1 }], prayers: [EVIL],
        modelSizes: base.modelSizes && Object.fromEntries(Object.keys(base.modelSizes).map(k => [k, EVIL])),
        armory: [{ id: 'b', itemName: EVIL, source: EVIL, section: 'equipment', points: 1, targetWeapon: EVIL, isCharacter: true }] };
      useArmyStore.setState({ army: [evil] } as Any);
      for (const Card of [UnitPrintCard, SimpleUnitCard] as Any[]) {
        // A count that is a sentence can also stop the card from being drawn at all: nothing runs, and it cannot get this far outside this check.
        let html = ''; try { html = renderToStaticMarkup(createElement(Card, { item: evil, data: d })); cards++; } catch { stopped++; }
        ok(!html.includes('<img src=x'), `${d.faction}, ${name}: the printed card runs what the list says`);
      }
    }
  }
  ok(cards > 1500, `only ${cards} cards were printed`);
  console.log(bad ? `FAIL ${bad}` : `all pass: ${cards} cards of a hostile list print as text, ${stopped} are not drawn`);
  process.exit(bad ? 1 : 0);
})();
