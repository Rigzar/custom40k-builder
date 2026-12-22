/**
 * Draws the card of EVERY unit of EVERY faction, at its default size and at its largest, in each of the five languages, with the real
 * store and the real component, and fails when any card throws. This is the "white screen" class: a card that crashes on one datasheet
 * takes the whole page down for whoever adds that unit, and no other check draws anything (a hook after an early return, an option
 * group with no choices, a language that misses a key, were all found by a player first).
 *   npx tsx scripts/check_render_every_card.ts [faction ...]
 * A card that is known to throw goes in scripts/baselines/render_failures.txt; the check fails only on a NEW one.
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).sessionStorage = (globalThis as any).localStorage;
(globalThis as any).document = { documentElement: {}, addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, body: {} };
(globalThis as any).window = { localStorage: (globalThis as any).localStorage, sessionStorage: (globalThis as any).localStorage, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), location: { search: '', hash: '', href: '' }, innerWidth: 1280 };
console.warn = () => {}; console.error = () => {};
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// Two patches that have to be in place BEFORE anything of the app is loaded (Node snapshots the named exports of a CommonJS package when it is
// first imported), which is why the app's modules are imported dynamically further down:
//  - on the server React asks a store for its INITIAL state; this check needs the live one;
//  - the server renderer has no portals (the Print View draws into one): draw its children in place.
const req = createRequire(import.meta.url);
const ReactCjs: any = req('react');
ReactCjs.useSyncExternalStore = (_sub: any, get: any) => get();
req('react-dom').createPortal = (children: any) => children;
(globalThis as any).React = ReactCjs;
type Any = any;

const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'baselines', 'render_failures.txt');
const args = process.argv.slice(2);
const writeBaseline = args.includes('--write-baseline');
const only = args.filter(a => !a.startsWith('--'));
const LANGS = ['en', 'de', 'es', 'ru', 'ja'] as const;

(async () => {
  const { createElement } = ReactCjs;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { useLanguage } = await import('../src/i18n');
  const { UnitCard } = await import('../src/components/UnitCard');
  const { PrintView } = await import('../src/components/PrintView');
  const failures = new Map<string, string>();
  let cards = 0;
  const t0 = Date.now();
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    if (only.length && !only.includes(fk)) continue;
    let d: Any; try { d = await load(); } catch (e: any) { failures.set(`${fk}/(load)`, String(e?.message ?? e).slice(0, 120)); continue; }
    // proof that the check can fail: RENDER_CHECK_BREAK_ONE=1 corrupts one datasheet and the run must then report it
    if (process.env.RENDER_CHECK_BREAK_ONE) { const k = Object.keys(d.units)[0]; d.units[k] = { ...d.units[k], models: null, abilities: 5 }; }
    for (const [uname, u] of Object.entries<Any>(d.units ?? {})) {
      if (!u?.slot) continue;
      const maxTotal = (u.models ?? []).reduce((n: number, m: Any) => n + (m.max ?? m.min ?? 1), 0);
      for (const size of [undefined, maxTotal > (u.default_size || 1) ? maxTotal : undefined]) {
        for (const lang of LANGS) {
          (useLanguage as Any).setState({ language: lang });
          const label = `${fk}/${uname}/${lang}${size ? '/max' : ''}`;
          try {
            const st = useArmyStore.getState() as Any;
            st.clearArmy(); st.setData(d); st.setEngagement('pitched'); st.setPointLimit(4000);
            st.addUnit(uname, u.slot);
            let item = (useArmyStore.getState() as Any).army?.[0];
            if (!item) { failures.set(label, 'the unit could not be added to the army'); continue; }
            if (size) { try { (useArmyStore.getState() as Any).updateModelSize?.(item.id, 0, size); } catch { /* single-group units only */ } item = (useArmyStore.getState() as Any).army?.[0]; }
            cards++;
            const html = renderToStaticMarkup(createElement(UnitCard, { item }));
            if (!html.length) failures.set(label, 'drew nothing');
          } catch (e: any) {
            failures.set(label, String(e?.message ?? e).split('\n')[0].slice(0, 140));
          }
        }
      }
    }
    // the whole army of this faction on the Print View (cards layout), once per language
    for (const lang of LANGS) {
      (useLanguage as Any).setState({ language: lang });
      try {
        const st = useArmyStore.getState() as Any;
        st.clearArmy(); st.setData(d); st.setEngagement('pitched'); st.setPointLimit(4000);
        for (const [uname, u] of Object.entries<Any>(d.units ?? {})) if (u?.slot) st.addUnit(uname, u.slot);
        cards++;
        const html = renderToStaticMarkup(createElement(PrintView, { onClose: () => {} }));
        if (html.length < 5000) failures.set(`${fk}/(print view)/${lang}`, `drew almost nothing (${html.length} characters)`);
      } catch (e: any) { failures.set(`${fk}/(print view)/${lang}`, String(e?.message ?? e).split('\n')[0].slice(0, 140)); }
    }
  }
  const keys = [...failures.keys()].sort();
  console.log(`${cards} cards drawn in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${keys.length} failed`);
  if (writeBaseline) { fs.mkdirSync(path.dirname(BASE), { recursive: true }); fs.writeFileSync(BASE, keys.map(k => `${k} :: ${failures.get(k)}`).join('\n') + '\n'); console.log('baseline written'); process.exit(0); }
  const known = new Set(fs.existsSync(BASE) ? fs.readFileSync(BASE, 'utf8').split('\n').filter(Boolean).map(l => l.split(' :: ')[0]) : []);
  const fresh = keys.filter(k => !known.has(k));
  for (const k of fresh.slice(0, 40)) console.log('  NEW  ' + k + ' :: ' + failures.get(k));
  console.log(fresh.length ? `\n${fresh.length} NEW card failure(s)` : 'OK  no new card failure');
  process.exit(fresh.length ? 1 : 0);
})();
