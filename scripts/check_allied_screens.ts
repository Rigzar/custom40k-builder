/**
 * The unit card, the Armory, the psychic picker, the printed list and the battle view of an allied unit, DRAWN by the real components, show the same as the same unit in a main army with the same
 * archetype, Legacy and Traits. `check_allied_parity.ts` compares what the engine answers; this one compares what the player sees and can
 * click, where a screen that reads the main army's codex or customisation for an allied unit gives itself away.
 *   npx tsx scripts/check_allied_screens.ts [part parts] [--all]     a sample by default; --all prints every difference
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).sessionStorage = (globalThis as any).localStorage;
(globalThis as any).document = { documentElement: {}, addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, body: {} };
(globalThis as any).window = { localStorage: (globalThis as any).localStorage, sessionStorage: (globalThis as any).localStorage, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
console.warn = () => {}; console.error = () => {};
import { createRequire } from 'node:module';
// See check_render_every_card.ts: both patches must be in place before the app is loaded.
const req = createRequire(import.meta.url);
const ReactCjs: any = req('react');
ReactCjs.useSyncExternalStore = (_sub: any, get: any) => get();
req('react-dom').createPortal = (children: any) => children;
// The Armory opens on its General tab and the Print View on its cards; the check looks at the others too.
let tab = 'general', mode = 'cards';
const useState = ReactCjs.useState;
ReactCjs.useState = (init: any) => useState(init === 'general' ? tab : init === 'cards' ? mode : init);
(globalThis as any).React = ReactCjs;
type Any = any;
const nums = process.argv.slice(2).filter(a => /^\d+$/.test(a)).map(Number);
const part = nums[0] ?? 0, parts = nums[1] ?? 1, all = process.argv.includes('--all');
const nameOf = (x: Any) => typeof x === 'string' ? x : x.name;

(async () => {
  const { createElement } = ReactCjs;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { resolveUnit } = await import('../src/engine/points');
  const { getArchetypeRule } = await import('../src/engine/archetypes');
  const { UnitCard } = await import('../src/components/UnitCard');
  const { ArmoryModal } = await import('../src/components/ArmoryModal');
  const { PsychicModal } = await import('../src/components/PsychicModal');
  const { PrintView } = await import('../src/components/PrintView');
  const { PlayView } = await import('../src/components/PlayView');
  const L = FACTION_LOADERS as Any, S = () => useArmyStore.getState() as Any, cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  const keys = Object.keys(L).filter(k => !/horus|legio_tit|escalation|assassins|legion_of_the_damned/.test(k));
  const wrong: Record<string, { n: number; ex: string }> = {}; let asked = 0;

  // What is meant to differ: "Objective secured!" (an ally can never use it) and the number of abilities it adds to; the badge that says a unit is allied.
  // The printed list writes a unit's abilities on one line, and heads its rules only when there is one to explain.
  const EXPECTED = /^Description$|^Rules:$|^\(\d+\)$|^Objective secured!?$|^Effect If an objective is captured or controlled|^(Rule|Abilities|▾)$|^OBJ SEC$|^Allied$/i;
  const text = (html: string) => html.replace(/ id="[^"]*"/g, '').replace(/<option[^>]*>/g, '<option>').replace(/>/g, '>\n').replace(/</g, '\n<').split('\n').map(s => s.trim().replace(/, Objective secured!(?=,|$)/, '')).filter(s => s && !s.startsWith('<')).join('\n');
  /** Labels of the cover page, which gives the allied detachment one line of its own, and the title of the summary page. */
  const COVER = /^(Archetype|Legacy|Traits)$| — Army Overview$/;
  const start = (main: Any, ally: string | null, allyData: Any) => {
    useArmyStore.setState({ data: null, army: [] } as Any);
    S().clearArmy(); S().setData(main); S().setPointLimit(2500);
    if (ally) { S().setAlliedFaction(ally); S().setAlliedData(allyData); }
  };
  const compare = (where: string, unit: string, a: string, b: string) => {
    asked++;
    if (a === b) return;
    const count = (t: string) => { const m = new Map<string, number>(); for (const l of t.split('\n')) if (!EXPECTED.test(l)) m.set(l, (m.get(l) ?? 0) + 1); return m; };
    const x = count(a), y = count(b);
    const only = (p: Map<string, number>, q: Map<string, number>) => [...p].filter(([l, n]) => n > (q.get(l) ?? 0)).map(([l]) => l).join(' / ').slice(0, 170);
    // A printed list also has the main army's own pages, so there the ally's lines must all be IN it, and nothing is said of the rest.
    const pages = /^(print|battle)/.test(where);
    const m = pages ? [...x.keys()].filter(l => !COVER.test(l) && !b.includes(l)).join(' / ').slice(0, 170) : only(x, y), n = pages ? '' : only(y, x);
    if (!m && !n) return;
    const k = `${where} | main [${m}] ally [${n}]`; (wrong[k] ??= { n: 0, ex: unit }).n++;
  };

  for (const [ki, f] of keys.entries()) {
    if (ki % parts !== part) continue;
    const d = await get(f), host = await get(f === 'imperial_guard' ? 'space_marines' : 'imperial_guard');
    const units = Object.entries<Any>(d.units).map(([name, u]) => ({ name, slot: u.slot, u })).filter(u => u.slot);
    const cfgs: Any[] = [{ k: 'nothing picked' }, ...(d.archetypes ?? []).map((x: Any) => ({ k: `archetype ${nameOf(x)}`, a: nameOf(x) })),
      ...(d.legacies ?? []).map((x: Any) => ({ k: `Legacy ${nameOf(x)}`, l: nameOf(x) })), ...(d.traits ?? []).map((x: Any) => ({ k: `Trait ${nameOf(x)}`, t: nameOf(x) }))];
    for (const [ci, c] of cfgs.entries()) {
      const step = c.k === 'nothing picked' ? 2 : c.a ? 9 : 25;
      const some: Any[] = units.filter((u, i) => (i + ci) % step === 0);
      // The units another codex lends to this archetype, Legacy or codex, as src/hooks/useSupportCodices.ts loads them.
      const rule = c.a ? getArchetypeRule(c.a) : null;
      const lent = [...new Set([rule?.alliedFaction, c.l && d.legacies?.find((l: Any) => l.name === c.l)?.grants_faction, ...(c.k === 'nothing picked' ? d.intrinsic_allies ?? [] : [])].filter(k => k && L[k]) as string[])];
      for (const k of lent) { const from = await get(k); some.push(...Object.entries<Any>(from.units).map(([name, u]) => ({ name, slot: u.slot, u, from: k })).filter(u => u.slot).filter((_, i) => (i + ci) % 14 === 0)); }
      // `bystander`: the main army with an ally chosen that has no units yet, whose codex must not leak into the main army's screens.
      const side = (ally: boolean, bystander?: string) => {
        start(ally ? host : d, ally ? f : bystander ?? null, bystander ? cache[bystander] : d);
        const s = S();
        if (ally) { if (c.l) s.setAlliedLegacy(c.l); if (c.a) s.setAlliedArchetype(c.a); if (c.t) s.setAlliedTraitPool([c.t]); }
        else { if (c.l) s.setLegacy(c.l); if (c.a) s.setArchetype(c.a); if (c.t) s.setTraitPool([c.t]); }
        for (const k of lent) s.injectArchetypeFaction(k, cache[k], rule?.alliedFaction === k ? rule?.sharedSupplementArmory : undefined, ally ? 'ally' : 'main');
        return some.map(({ name, slot, from }, n) => {
          useArmyStore.setState({ army: [] } as Any); S().addUnit(name, slot, ally ? f : from, ally ? from : undefined);
          const item = S().army[0]; if (!item) return null;
          const out: Record<string, string> = {};
          const draw = (k: string, el: () => Any) => { try { out[k] = text(renderToStaticMarkup(el())); } catch (e: any) { out[k] = `THROWS ${String(e?.message ?? e).slice(0, 120)}`; } };
          draw('card', () => createElement(UnitCard, { item }));
          const u = resolveUnit(item, S().data);
          if (u && (u.has_armory_access || u.champion_has_armory)) for (const x of ['general', 'mark', 'legion', 'authority', 'archetypeArmory']) { tab = x; draw(`Armory ${x}`, () => createElement(ArmoryModal, { item, unit: u, onClose() {} })); tab = 'general'; }
          if (u && (u.is_psyker || u.is_priest || u.uses_pacts)) draw('powers', () => createElement(PsychicModal, { item, unit: u, onClose() {} }));
          if (n === 0 || from) {
            for (const x of ['cards', 'simple', 'list']) { mode = x; draw(`print ${x}`, () => createElement(PrintView, { onClose() {} })); mode = 'cards'; }
            draw('battle view', () => createElement(PlayView, { onClose() {} }));
          }
          return out;
        });
      };
      const a = side(false), b = side(true), other = f === 'eldar' ? 'orks' : 'eldar';
      if (lent.length || ci === 0) {
        await get(other); const z = side(false, other);
        some.forEach((u, i) => { for (const k of Object.keys(a[i] ?? {})) if (a[i]![k] !== z[i]?.[k]) { asked++; const w = `${k} | ${f} | ${c.k} | changes when an ally is chosen`; (wrong[w] ??= { n: 0, ex: u.name }).n++; } });
      }
      some.forEach((u, i) => { for (const k of new Set([...Object.keys(a[i] ?? {}), ...Object.keys(b[i] ?? {})])) compare(`${k} | ${f} | ${c.k}`, u.name, a[i]?.[k] ?? '(not drawn)', b[i]?.[k] ?? '(not drawn)'); });
    }
  }
  const list = Object.entries(wrong).sort((p, q) => q[1].n - p[1].n);
  if (list.length) {
    console.log(`FAIL  ${list.length} differences in ${asked} screens`);
    for (const [k, v] of all ? list : list.slice(0, 40)) console.log(`${v.n}x ${v.ex} :: ${k}`);
    process.exit(1);
  }
  console.log(`OK  ${asked} screens of allied units show what the main army's show`);
  process.exit(0);
})();
