/**
 * An INLINE option (tick box, no choices) whose header buys a PAIR ("Can be equipped with two Heavy bolters for +27 points",
 * "it may take 2 Volkite calivers for +30 points") must show 2x on the card, not 1x. "May take up to two X for +5 points EACH"
 * is a per-copy count and must stay 1x per tick. Reported by TeCrisis on the HH Krios; Valkyrie x3 and Stormraven x2 had it too.
 *   npx tsx scripts/check_inline_pair_count.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

// [faction, unit, header regex, weapon regex, ticks, expected count]
const CASES: [string, string, RegExp, RegExp, number, number][] = [
  ['horus_heresy_mechanicum', 'Krios Squadron', /Volkite caliver/i, /Volkite caliver/i, 1, 2],
  ['imperial_navy', 'Valkyrie', /Heavy bolter/i, /Heavy bolter/i, 1, 2],
  ['inquisition', 'Valkyrie', /Heavy bolter/i, /Heavy bolter/i, 1, 2],
  ['orks', 'Looted Valkyrie', /Heavy bolter/i, /Heavy bolter/i, 1, 2],
  ['space_marines', 'Stormraven Gunship', /Hurricane bolter/i, /Hurricane bolter/i, 1, 2],
  ['grey_knights', 'Stormraven Gunship', /Hurricane bolter/i, /Hurricane bolter/i, 1, 2],
  // control: "up to two ... for +5 points each" stays one copy per tick
  ['horus_heresy_mechanicum', 'Krios Squadron', /Hunter-killer/i, /Hunter-killer/i, 1, 1],
];

(async () => {
  for (const [fac, name, hdr, wre, ticks, want] of CASES) {
    const data: Any = await (FACTION_LOADERS as Any)[fac]();
    const u = data.units[name];
    const gi = u.option_groups.findIndex((g: Any) => (g.choices ?? []).length === 0 && g.inline_pts != null && hdr.test(g.header));
    const item: Any = { id: 'e', unitName: name, slot: u.slot, size: u.default_size ?? u.models?.[0]?.min ?? 1, mark: null, traits: [], optionQty: { [gi]: { __inline: ticks } }, armory: [], powers: [], prayers: [], pacts: [] };
    const p: Any = resolveUnitProfile(item, u, { ...useArmyStore.getState(), data, traitPool: [] } as Any, data);
    const counts = (p.weaponGroups ?? []).flatMap((g: Any) => (g.weapons ?? []).filter((w: Any) => wre.test(w.name)).map((w: Any) => g.countOverrides?.get(w.name) ?? g.count ?? 1));
    ok(gi >= 0 && counts.length > 0 && counts.every((c: number) => c === want), `${fac} / ${name} / ${hdr}: ${ticks} tick -> ${want}x (got ${counts.join(',') || 'none'})`);
  }
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
