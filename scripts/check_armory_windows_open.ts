/**
 * Every button of the unit card that opens the Armory opens on something to buy: the general Armory, the Veteran abilities and the Vehicle
 * equipment, for every datasheet of every codex and for the units a supplement brings, in the main army and in an allied detachment.
 * GH#358-#360: the Legion of the Damned prints no Armory of its own, and its window opened on an empty list while the Space Marines one sat
 * behind another tab; the Vehicle equipment window of any supplement was empty.   npx tsx scripts/check_armory_windows_open.ts [part parts]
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
(globalThis as any).React = ReactCjs;
type Any = any;
const [part = 0, parts = 1] = process.argv.slice(2).map(Number);

(async () => {
  const { createElement } = ReactCjs;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { resolveUnit } = await import('../src/engine/points');
  const { getArchetypeRule } = await import('../src/engine/archetypes');
  const { UnitCard } = await import('../src/components/UnitCard');
  const { ArmoryModal } = await import('../src/components/ArmoryModal');
  const L = FACTION_LOADERS as Any, S = () => useArmyStore.getState() as Any, cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  let bad = 0, windows = 0;
  /** The buttons as the card words them, and the window each opens. */
  const BUTTONS: Array<[RegExp, string | undefined]> = [[/<\/span>\s*Armory\b/, undefined], [/★<\/span>\s*Veteran\b/, 'veteran'], [/<\/span>\s*Vehicle equipment\b/, 'vehicle']];
  const look = (where: string, name: string, slot: string, src?: string, nested?: string) => {
    useArmyStore.setState({ army: [] } as Any); S().addUnit(name, slot, src, nested);
    const item = S().army[0]; if (!item) return;
    const unit = resolveUnit(item, S().data); if (!unit) return;
    const card = renderToStaticMarkup(createElement(UnitCard, { item }));
    for (const [button, filterCategory] of BUTTONS) {
      if (!button.test(card)) continue;
      const html = renderToStaticMarkup(createElement(ArmoryModal, { item, unit, filterCategory, onClose() {} }));
      windows++;
      if (/No items in this section/.test(html) || !/\bpts\b|\+\d/i.test(html)) { bad++; console.log(`FAIL ${where}, ${name}: the ${filterCategory ?? 'Armory'} window opens on nothing`); }
    }
  };
  const start = (main: Any, ally?: string, allyData?: Any) => {
    useArmyStore.setState({ data: null, army: [] } as Any); S().clearArmy(); S().setData(main); S().setPointLimit(2500);
    if (ally) { S().setAlliedFaction(ally); S().setAlliedData(allyData); }
  };
  const jobs: Array<() => Promise<void>> = [];
  for (const f of Object.keys(L)) jobs.push(async () => {
    const codex = await get(f); start(codex);
    // a supplement is only ever opened by an archetype or as an ally, never as an army of its own
    if (!codex.inherits_parent_armory) for (const u of Object.values(codex.units) as Any[]) look(f, u.name, u.slot);
    // what each archetype brings from another codex, for the main army and for an ally of the same codex and archetype
    for (const a of codex.archetypes ?? []) {
      const key = getArchetypeRule(a.name)?.alliedFaction; if (!key || !L[key]) continue;
      const lent = await get(key), host = await get(f === 'imperial_guard' ? 'space_marines' : 'imperial_guard');
      for (const ally of [false, true]) {
        start(ally ? host : codex, ally ? f : undefined, codex);
        if (ally) S().setAlliedArchetype(a.name); else S().setArchetype(a.name);
        S().injectArchetypeFaction(key, lent, getArchetypeRule(a.name)?.sharedSupplementArmory, ally ? 'ally' : 'main');
        for (const u of Object.values(lent.units) as Any[]) look(`${f}${ally ? ' as ally' : ''}, ${a.name}`, u.name, u.slot, ally ? f : key, ally ? key : undefined);
      }
    }
  });
  for (const [n, job] of jobs.entries()) if (n % parts === part) await job();
  console.log(`${windows} windows opened, ${bad ? `${bad} FAILED` : 'every one has something to buy'}`);
  process.exit(bad || !windows ? 1 : 0);
})();
