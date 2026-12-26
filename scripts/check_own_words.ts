/**
 * The cards print the sheet's own sentences, never a summary written in the code. Found 2026-12-26: 133 army Traits, 8 Exarch powers, 4 Chaos Daemons
 * archetypes and the Personal icon of a Favored unit were paraphrases; the last one promised a 6" that is on no sheet, and none of them followed when
 * the sheet changed or had a translation.
 *   npx tsx scripts/check_own_words.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { FACTION_LOADERS } from '../src/data/loaders';
import { localiseAbility, setRuleLanguage } from '../src/data/coreRules';
import { FACTION_INDEX_RULES } from '../src/data/factionIndexRules';
import { markAbilityLine } from '../src/lib/markMods';
import { EXARCH_POWER_EFFECTS } from '../src/engine/equipMods';
import { namedOwnText } from '../src/engine/loadout';
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { TRAIT_EFFECTS, traitOwnText } from '../src/engine/traitEffects';
import { useArmyStore } from '../src/store/army';

type Any = any;
const S = () => useArmyStore.getState() as Any, L = FACTION_LOADERS as Any;
console.warn = () => {};
/** Short references to something printed elsewhere, not rules. */
const KNOWN: string[] = [];
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; console.log('  WRONG ' + msg); } };
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));

(async () => {
  // 1. No rule text in the code: neither in the Trait tables nor pushed onto a card.
  for (const f of files('src/engine')) {
    const src = readFileSync(f, 'utf8');
    if (/codex_\w+[\\/]traits\.ts$/.test(f)) ok(!/\bdesc:/.test(src), `${f} carries a text of its own`);
    for (const m of src.matchAll(/(?:injectedAbilities|injectedRuleNotes|ruleNotes|grantedAbilities|optionAbilities)\.push\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const words = m[2].replace(/\$\{[^}]*\}/g, '').trim().split(/\s+/).filter(w => /^[a-z]{2,}/.test(w));
      ok(words.length < 5 || KNOWN.some(k => m[2].startsWith(k)), `${f} writes a rule by hand: "${m[2].slice(0, 90)}"`);
    }
  }
  // 2. Every Trait of the tables is a Trait of a codex, and what it says is on the sheet.
  const codices: Record<string, Any> = {};
  for (const key of Object.keys(L)) codices[key] = await L[key]();
  const traits = Object.values(codices).flatMap(d => (d.traits ?? []).map((t: Any) => ({ t, d })));
  for (const [name, effects] of Object.entries(TRAIT_EFFECTS)) {
    const at = traits.filter(x => x.t.name === name);
    ok(at.length > 0, `the Trait table has "${name}", no codex does`);
    if ((effects as Any[]).some(e => e.type === 'own_text')) for (const { d } of at) ok(!!traitOwnText(d, name), `"${name}" has no text`);
  }
  // 3. An Exarch power, an item or an archetype: "Name: its sentence".
  const eldar = codices.eldar, printed = (d: Any, name: string) => d.armory_general.equipment.find((e: Any) => e.name === name)?.desc;
  for (const [name, e] of Object.entries(EXARCH_POWER_EFFECTS)) if (printed(eldar, name)) ok(namedOwnText(eldar, name) === `${name}: ${printed(eldar, name).trim()}`, `${name}: "${namedOwnText(eldar, name)}"`);
    else ok(namedOwnText(codices.horus_heresy_loyal, name).length > name.length + 10 || !e.ownText, `${name}: no codex prints it`);
  for (const [key, unit, size] of [['chaos_daemons', 'Bloodletters', 8], ['chaos_space_marines', 'Khorne Berzerkers', 8]] as const) {
    const d = codices[key]; S().clearArmy(); S().setData(d); S().addUnit(unit, d.units[unit].slot); const it = S().army[0], u = resolveUnit(it, S().data)!;
    const squad = u.models.find((m: Any) => m.max > 1)!;
    S().updateModelSize(it.id, squad.name, size - (u.models.length > 1 ? 1 : 0));
    const rp = resolveUnitProfile(S().army[0], u, S(), S().data);
    if (rp.isFavored) ok(rp.injectedAbilities.includes(`Personal icon: ${printed(d, 'Personal icon')}`), `${key}: the Personal icon of a Favored unit is ${rp.injectedAbilities.join(' | ')}`);
    else ok(false, `${key}: ${S().army[0].size} ${unit} are not Favored`);
  }
  // A Mark a unit was given: the sentences of the Index about that kind of unit.
  const index = (m: string) => FACTION_INDEX_RULES['Chaos Space Marines'].find(r => r.name === `Mark of ${m}`)!.text;
  for (const mark of ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch']) for (const [what, unit, o, wants] of [
    ['a trooper', {}, { hq: false, psyker: false }, [/^The model gains/]], ['a character', { is_character: true }, { hq: true, psyker: false }, [/^The model gains/, /character model/]],
    ['a vehicle', { is_vehicle: true }, { hq: false, psyker: false }, [/Vehicles/]], ['a psyker', { is_character: true }, { hq: true, psyker: true }, [mark === 'Tzeentch' ? /already a psyker/ : /character model/]]] as Any[]) {
    const line = markAbilityLine(mark, unit, o)?.slice(`Mark of ${mark}: `.length) ?? '';
    ok(wants.every((w: RegExp) => w.test(line)) && (line.match(/[^.]+\.(?=\s|$)/g) ?? []).every(x => index(mark).includes(x.trim())), `Mark of ${mark} on ${what}: "${line}"`);
    ok(unit.is_vehicle || !/Vehicles/.test(line), `Mark of ${mark} on ${what} says what a vehicle gets`);
  }
  const daemons = codices.chaos_daemons;
  for (const a of daemons.archetypes) for (const ally of [false, true]) {
    S().clearArmy(); if (ally) { S().setData(codices.chaos_space_marines); S().setAlliedFaction('chaos_daemons'); S().setAlliedData(daemons); S().setAlliedArchetype(a.name); } else { S().setData(daemons); S().setArchetype(a.name); }
    let shown = 0;
    for (const u of Object.values(daemons.units) as Any[]) { S().addUnit(u.name, u.slot, ally ? 'chaos_daemons' : undefined); }
    for (const it of S().army) { const u = resolveUnit(it, S().data); if (!u) continue; const notes = resolveUnitProfile(it, u, S(), S().data).injectedRuleNotes.filter((x: string) => x.startsWith(a.name));
      shown += notes.length; for (const x of notes) ok(a.desc.includes(x.slice(a.name.length + 2)), `${a.name} is written as "${x}"`); }
    if (/[ˢᴷᵀᴺ]$/.test(a.name)) ok(shown > 0 && (shown < S().army.length || /^Popping/.test(a.name)), `${a.name}${ally ? ' (ally)' : ''}: shown on ${shown} of ${S().army.length} units`);
  }
  // Every rules text of the public codices reads in the five languages (a Horus Heresy draft waits until it is final).
  const texts = new Map<string, string>();
  for (const [key, d] of Object.entries(codices)) { if (/^horus_heresy/.test(key)) continue;
    for (const x of [...(d.traits ?? []), ...(d.legacies ?? []), ...(d.archetypes ?? []), ...[d.armory_general, ...Object.values(d.armory_marks), ...Object.values(d.armory_legions)].flatMap((a: Any) => [...a.equipment, ...(a.daemon_weapons ?? [])])] as Any[])
      if (x.desc && !/DRAFT, for testing/.test(x.desc)) texts.set(x.desc, `${key}, ${x.name}`); }
  for (const lang of ['de', 'es', 'ru', 'ja']) { setRuleLanguage(lang); for (const [text, at] of texts) ok(localiseAbility(text) !== text || !/[a-z]{3,} [a-z]{3,}/.test(text), `${at}: no ${lang} translation of "${text.slice(0, 80)}"`); }
  setRuleLanguage('en');
  console.log(bad ? `${bad} wrong of ${n}` : `OK  ${n} checks: the cards print the sheets' own words`);
  process.exit(bad ? 1 : 0);
})();



