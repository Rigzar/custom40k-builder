/**
 * Who each price column of an Armory is for (src/data/armoryColumns.ts) and what each buyer pays (src/engine/itemPrice.ts).
 *
 * 1. With the sheets here (Codex/ is not in the repository): the heading of every armoury tab is the one the table says.
 * 2. Always: fixed answers read off the sheets, one per kind of heading, through the loaded codex.
 *
 *   npx tsx scripts/check_armory_columns.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import type { ArmoryColumns, ArmoryItem, FactionData } from '../src/types/data';
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };

const { FACTION_LOADERS } = await import('../src/data/loaders');
const { ARMORY_COLUMNS } = await import('../src/data/armoryColumns');
const { itemPrice, soldToCharactersOnly } = await import('../src/engine/itemPrice');
const { veteranPrice } = await import('../src/components/armoryPrices');

let bad = 0;
const ok = (cond: boolean, what: string) => { if (!cond) { bad++; console.log('FAIL', what); } };

// ── 1. The headings ───────────────────────────────────────────────────────────
const HEADING: [RegExp, ArmoryColumns][] = [
  [/^POINTS \| POINTS CHARACTERS?( MODELS?)?$/, 'unit/character'],
  [/^POINTS CHARACTERS?( MODELS?)?$/, 'character'],
  [/^POINTS$/, 'anyone'],
  [/^POINTS \| POINTS GREATER DA?EMONS?$/, 'unit/greater daemon'],
  [/^POINTS CRYPTEK \| POINTS LORD$/, 'cryptek/lord'],
  [/^POINTS PSYKER \| POINTS AUTARCH$/, 'psyker/autarch'],
  [/^POINTS \| POINTS HQ( MODELS?)?$/, 'unit/hq'],
  [/^POINTS BASIC BIOFORMS? \| POINTS ADV(\.|ANCED) BIOFORMS?$/, 'basic/advanced bioform'],
  [/^POINTS \| POINTS MONSTROUS CREAT\w+ & VEHICLES$/, undefined as never],
];
let tabs = 0;
if (existsSync('Codex')) {
  const X = await import('xlsx'); const read = (X as any).readFile ?? (X as any).default.readFile, utils = (X as any).utils ?? (X as any).default.utils;
  for (const m of readFileSync('scripts/fetch_codex.cjs', 'utf8').matchAll(/^\s*([a-z_]+):\s*\['[A-Za-z0-9_-]+',\s*'([^']+)'/gm)) {
    const [, key, file] = m;
    if (!FACTION_LOADERS[key] || /^(horus_heresy|legio_titanicus|legion_of_the_damned|escalation|tyranids_test)/.test(key) || !existsSync(`Codex/${file}`)) continue;
    const wb = read(`Codex/${file}`), t = ARMORY_COLUMNS[key] ?? {};
    for (const tab of wb.SheetNames.filter((n: string) => /armou?ry/i.test(n))) {
      for (const r of utils.sheet_to_json(wb.Sheets[tab], { header: 1, defval: '', blankrows: false, raw: false }) as string[][]) {
        const heads = r.map(c => String(c).replace(/\s+/g, ' ').trim()).filter(c => /^POINTS/.test(c)), section = String(r[0]).trim();
        // Tables with one column and a buyer of their own inside a general armoury: vehicles, the Exarch, a Scion's Reputation, the biomorphs a datasheet lists.
        if (!heads.length || /^(VEHICLE|DAEMON WEAPONS|KUSTOM JOBS|DOCTRINA|EXARCH POWERS|REPUTATIONS|SPECIAL BIOMORPHS|UNIT)/.test(section)) continue;
        const vet = /^VETERAN/.test(section);
        const general = /^armou?ry$/i.test(tab.trim()), mark = /khorne|nurgle|slaanesh|tzeentch|undivided/i.test(tab) && /chaos/.test(key);
        const legion = typeof t.legions === 'object' ? t.legions[tab.replace(/\s*armou?ry.*/i, '').trim()] : t.legions;
        const want = vet ? t.veterans : (general ? t.general : mark ? t.marks : legion) ?? 'unit/character';
        const known = HEADING.find(([re]) => re.test(heads.join(' | ')));
        tabs++;
        ok(!!known, `${key} > ${tab} > ${section}: heading nobody has read: ${heads.join(' | ')}`);
        if (known) ok(known[1] === want, `${key} > ${tab} > ${section}: the sheet says ${heads.join(' | ')}, the table says ${want ?? '(monsters and vehicles)'}`);
      }
    }
  }
}

// ── 2. Fixed answers ──────────────────────────────────────────────────────────
const person = { character: false, hq: false, monster: false, psyker: false, keywords: [] as string[] };
const find = (d: FactionData, name: string, legion?: string): ArmoryItem => {
  const a: any = legion ? d.armory_legions[legion] : d.armory_general;
  const it = [...(a?.weapons ?? []), ...(a?.equipment ?? []), ...(a?.daemon_weapons ?? [])].find((x: ArmoryItem) => x.name.replace(/[^\x20-\x7e’]+/g, '').trim() === name);
  if (!it) { ok(false, `${d.faction}: no "${name}" in ${legion ?? 'the general Armory'}`); return { name, p_unit: null, p_char: null } as never; }
  return it;
};
const pays = (d: FactionData, name: string, who: string, buyer: Partial<typeof person> & { lordToo?: boolean }, want: number | null, legion?: string) => {
  const got = itemPrice(find(d, name, legion), { ...person, ...buyer });
  ok(got === want, `${d.faction}: ${who} pays ${got ?? '"-"'} for ${name}, the sheet says ${want ?? '"-"'}`);
};
const nec = await FACTION_LOADERS.necrons(), dynasty = Object.keys(nec.armory_legions)[0];
pays(nec, 'Canoptek Cloak', 'a Cryptek', { character: true, keywords: ['cryptek'] }, 12);
pays(nec, 'Canoptek Cloak', 'a Lord', { character: true }, 24);
pays(nec, 'Phylactery', 'a Cryptek', { character: true, keywords: ['cryptek'] }, null);
pays(nec, 'Skorpekh body', 'a Lord', { character: true }, null);
pays(nec, 'Phylactery', 'a Cryptek with Lord equipment (Dynasty Scion)', { character: true, keywords: ['cryptek'], lordToo: true }, 15);
pays(nec, 'Stormshroud', 'a Cryptek', { character: true, keywords: ['cryptek'] }, 10, dynasty);
const tau = await FACTION_LOADERS.tau_empire();
pays(tau, 'Academy Luminary', 'a Kroot Shaper (Character, not HQ)', { character: true }, 15, Object.keys(tau.armory_legions)[0]);
pays(tau, 'Markerlight', 'an HQ', { character: true, hq: true }, null);
const orks = await FACTION_LOADERS.orks();
pays(orks, 'Bionik Oiler', 'a Mek (Character)', { character: true }, 5);
pays(orks, 'Bionik Oiler', 'a vehicle crew', {}, 5);
const inq = await FACTION_LOADERS.inquisition();
pays(inq, 'Carapace armour', 'an Inquisitor', { character: true }, null);
ok(veteranPrice(find(inq, 'Infiltrator'), { isVehicle: false, isMonster: false, isChar: true }) === null, 'Inquisition: a Character buys Infiltrator, the sheet has "-"');
ok(veteranPrice(find(inq, 'Outflank'), { isVehicle: false, isMonster: false, isChar: true }) === 2, 'Inquisition: a Character pays 2 for Outflank');
ok(veteranPrice(find(inq, 'Infiltrator'), { isVehicle: false, isMonster: false, isChar: false }) === 1, 'Inquisition: a squad pays 1 for Infiltrator');
const sm = await FACTION_LOADERS.space_marines();
ok(veteranPrice(find(sm, 'Infiltrator'), { isVehicle: true, isMonster: false, isChar: false }) === null, 'Space Marines: a vehicle buys Infiltrator, the sheet has "-"');
ok(veteranPrice(find(sm, 'Outflank'), { isVehicle: false, isMonster: false, isChar: true }) === 1, 'Space Marines: a Character pays 1 for Outflank (one column for creatures)');
pays(sm, 'Power armor', 'a Captain', { character: true }, null);
const tyr = await FACTION_LOADERS.tyranids(), fleet = Object.keys(tyr.armory_legions)[0];
pays(tyr, 'Hyper-Toxicity', 'a squad (single column)', {}, 10, fleet);
ok(!soldToCharactersOnly(find(tyr, 'Hyper-Toxicity', fleet)), 'Tyranids: a Hive Fleet item works for the whole unit, not for its leader alone');
ok(soldToCharactersOnly(find(sm, 'Iron halo')), 'Space Marines: the Iron halo is the leader’s alone');
const dae = await FACTION_LOADERS.chaos_daemons();
const both = [...dae.armory_general.equipment].find(x => x.p_unit != null && x.p_char != null && x.p_unit !== x.p_char)!;
ok(itemPrice(both, { ...person, monster: true, character: true }) === both.p_char && itemPrice(both, { ...person, character: true }) === both.p_unit, `Chaos Daemons: "${both.name}" costs a Greater Daemon the second price and a Herald the first`);

// ── 3. An item that names its buyer is never closed to all the buyers it names (GH#363). ──
const { buyerRoleNames, normRole, roleMatches } = await import('../src/data/textGates');
const gsc = await FACTION_LOADERS.genestealer_cults();
pays(gsc, 'Pennant of Ascension', 'the Acolyte Iconward', { character: true, hq: true }, 15);
pays(tau, 'Hunting javelin', 'a Kroot Shaper who is no HQ (the Master Shaper can pay, so the columns stand)', { character: true }, null);
for (const [key, load] of Object.entries(FACTION_LOADERS)) {
  if (/(?:^horus_heresy|_test$)/.test(key)) continue;   // drafts still have items without a price
  const d = await load();
  for (const a of [d.armory_general, ...Object.values(d.armory_marks ?? {}), ...Object.values(d.armory_legions ?? {})] as any[]) {
    for (const it of [...(a?.weapons ?? []), ...(a?.equipment ?? []), ...(a?.daemon_weapons ?? [])] as ArmoryItem[]) {
      const named = it.requires_unit_names;
      if (!named?.length || (it.p_unit == null && it.p_char == null)) continue;
      const sold = Object.values(d.units).some(u => {
        const b = { ...person, hq: u.slot === 'HQ', monster: !!u.is_monster, psyker: !!u.is_psyker, keywords: (u.keywords ?? []).map(k => k.toLowerCase()) };
        return (roleMatches(named, buyerRoleNames(u)) && itemPrice(it, { ...b, character: !!u.is_character || !!u.armory_as_character }) != null)
          || ((u.variant_models ?? []).some(v => roleMatches(named, [normRole(v.name)])) && itemPrice(it, { ...b, character: true }) != null);
      });
      ok(sold, `${d.faction}: "${it.name}" is only for ${named.join(' / ')}, and its price is closed to them`);
    }
  }
}

console.log(bad ? `FAIL ${bad}` : `all ok: ${tabs} headings read from the sheets, fixed answers for 9 codexes`);
process.exit(bad ? 1 : 0);
