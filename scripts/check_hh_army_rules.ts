/**
 * Horus Heresy "Legiones Astartes" draft (admins and Servitors only): every sentence of its Index special rules and of its Army Customisation tab
 * against the app, for the main army and for an allied detachment.
 *   npx tsx scripts/check_hh_army_rules.ts
 *
 * Two halves:
 *   1. COVERAGE. Each sentence of each archetype, Legacy and Trait must match a line of the table below: either the app applies it (`does`, tested
 *      here) or it is a rule for the table and stays as text (`text`). A new sentence on the sheet matches nothing and fails, so a change of the
 *      draft can not slip in unread.
 *   2. BEHAVIOUR. The real store, catalogue, army check and live profile are asked whether the sentence holds.
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { getRelationship, allySide } from '../src/data/alliedMatrix';
import { computeUnitPoints, resolveUnit } from '../src/engine/points';
import { detachmentUnits } from '../src/engine/catalogue';
import { detachmentsOf, traitSlots } from '../src/engine/detachment';
import { getArchetypeRule } from '../src/engine/archetypes';
import { dedicatedTransportCap } from '../src/engine/slotUsage';
import { allowedDisciplines } from '../src/engine/disciplineAccess';
import { legionArmoryKeys } from '../src/engine/legionArmories';
import { HH_ALLEGIANCE_CHOICE_KEY, HH_LEGION_CHOICE_KEY, legionOfLegacy, legionsOfBook, legionsOfUnit, allegiancesOfUnit } from '../src/engine/codex_horus_heresy/legions';
import { traitLines, traitTextReaches } from '../src/engine/traitText';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';
import { isLeaderModel, modelStats, profileRows } from '../src/lib/modelStats';
import { computeTraitSelections, useArmyStore } from '../src/store/army';

console.warn = () => {};
type Any = any;
let bad = 0, good = 0;
const ok = (label: string, pass: boolean, got?: unknown) => { if (pass) good++; else { bad++; console.log('FAIL', label, got === undefined ? '' : JSON.stringify(got)?.slice(0, 400)); } };

/** Every sentence of the archetypes and Legacies the app knows. `does` = applied and tested below; `text` = a rule for the table, printed as it is. */
const KNOWN: Array<[RegExp, 'does' | 'text']> = [
  [/^Must select (a Legacy|"Legacy of [^"]+")\.$/, 'does'],
  [/(can|may) be taken as (Troops|Elites|Dedicated Transports)\.$/, 'does'],
  [/become Troops\.$/, 'does'],
  [/^Only a single Heavy Support choice (and a single Fast Attack choice )?may be taken in this army\.$/, 'does'],
  [/^The army has access to all <Cybernetica> units from the Horus Heresy Mechanicum supplement\.$/, 'does'],
  [/^Only .+ units count towards the 25% Troops limitation\.+$/, 'does'],
  [/make up the 25% Troop requirement\.$/, 'does'],
  [/^At least 1 model must have a Cortex Controller for every 3 <Cybernetica> units\.$/, 'does'],
  [/^All units without Anti-Grav or Flyer must start embarked/, 'does'],
  [/^Units which cannot be embarked aboard a transport may not be taken\.$/, 'does'],
  [/^All units must start the game as passengers inside a Legion (Drop Pod|Termite)\.$/, 'does'],
  [/^Half of all Legion (Drop Pods|Termites) in the army/, 'text'],
  [/^The army may take 1-3 HQ units in the first AOP\.$/, 'does'],
  [/^Techmarines and Apothecaries cannot be promoted to a Forge Lord or a Primus Medicae\.$/, 'does'],
  [/^Outflanking units may be deployed on turn 1\.$/, 'text'],
  [/^All units with less than 12" Movement must start the game as passengers inside a transport\.$/, 'does'],
  [/^Units that have no transport option and less than 12" Movement cannot be taken at all\.$/, 'does'],
  [/^May only take vehicles with the Anti-grav ability or Flyer unit type\.$/, 'does'],
  [/^Infantry without the Anti-grav ability must start the game embarked aboard a transport\.$/, 'text'],
  [/^May not (use|take) an Allied Detachment\.$/, 'does'],
  [/lose the Support Unit rule\.$/, 'does'],
  [/^Once per battle, the army may re-roll the roll-off/, 'text'],
  [/^Heavy Support units must start the game in reserves/, 'text'],
  [/^The army cannot take Fortifications\.$/, 'does'],
  [/^A unit of one Contemptor dreadnought must be taken, and must take the "Venerable Ancient" upgrade/, 'does'],
  [/become 1-3 and gain the Squadron ability/, 'does'],
  [/^Any model may exchange their .+ for .+ for (free|\+\d points each)\.$/, 'does'],
  [/^This army has no access to the special units of any Legion\.$/, 'does'],
  [/^This army has no HQ slots but gains \+2 Elite slots\.$/, 'does'],
  [/^All Character and Champion models \(ex\. Sergeants\) gain/, 'does'],
  [/^Non-character non-champion creature models in this army have -1 Leadership\.$/, 'does'],
  [/can be taken as Troops and count towards the 25% Troops limitation\.$/, 'does'],
  [/^Rules which target or can only affect <Traitor> or <Loyalist> models/, 'text'],
  [/this army is always treated as Allies of Convenience\.$/, 'does'],
  [/^Must choose three Legacies \(except "Legacy of the Sundered"\)\.$/, 'does'],
  [/^Legion keywords are not mutually exclusive, but must belong to one of the three chosen Legacies\.$/, 'does'],
  [/^All units must choose one of the three chosen Legacies to benefit from\./, 'does'],
  [/^Legions marked red against each other in the Legion alliances tab may be chosen together/, 'does'],
  [/^The army has access to one non-Legion Army Trait\.$/, 'does'],
  // Legacies
  [/^The army has access to the .+ Armory( and the .+ psychic discipline)?\.$/, 'does'],
  [/^The army (must|may) choose an Allegiance \(see Index\)\.$/, 'does'],
  [/^The army has the .+ Army Trait, and may not select another Army Trait\.$/, 'does'],
  [/^The army has access to <?.+ Legion> units\.$/, 'does'],
  [/^Units with the Psyker ability have access to the Malignant psychic discipline\.$/, 'does'],
];
/** The Index "Special rules", by name. A new one, or a changed text, has to be read before it is added here. */
const INDEX_RULES = ['They Shall Know No Fear', 'Support Unit', 'Battlesmith(X)', 'Legion', 'Allegiance', 'Allied Supplements'];

const SLUG = 'horus_heresy_loyal';
interface Setup { archetype?: string; legacies?: string[]; traits?: string[]; sub?: Record<string, string>; host?: Any; hostArchetype?: string }

(async () => {
  const load = (f: string) => (FACTION_LOADERS as Any)[f]() as Promise<Any>;
  const [hh, mech, orks, sm, csm] = await Promise.all([load(SLUG), load('horus_heresy_mechanicum'), load('orks'), load('space_marines'), load('chaos_space_marines')]);
  const S = () => useArmyStore.getState() as Any;

  /** An army of the book, as the main army or as an allied detachment of `host` (Orks: a codex the Index says nothing about). */
  const arm = (ally: boolean, c: Setup = {}) => {
    useArmyStore.setState({ army: [], alliedFaction: undefined, alliedData: null, archetype: '', legacy: '', legacy2: '', legacy3: '', traitPool: [], traitSubChoices: {},
      alliedArchetype: '', alliedLegacy: '', alliedLegacy2: '', alliedLegacy3: '', alliedTraitPool: [] } as Any);
    S().setData(ally ? c.host ?? orks : hh);
    S().setEngagement('epic'); S().setPointLimit(4000);
    if (ally) { if (c.hostArchetype) S().setArchetype(c.hostArchetype); S().setAlliedFaction(SLUG); S().setAlliedData(hh); }
    const set = (name: string, v: string) => S()[`set${ally ? 'Allied' : ''}${name}`](v);
    if (c.archetype) set('Archetype', c.archetype);
    (c.legacies ?? []).forEach((l, i) => set(['Legacy', 'Legacy2', 'Legacy3'][i], l));
    if (c.traits) S()[ally ? 'setAlliedTraitPool' : 'setTraitPool'](c.traits);
    for (const [k, v] of Object.entries(c.sub ?? {})) S().setTraitSubChoice(k, v, ally ? 'ally' : 'main');
  };
  const side = (ally: boolean) => detachmentsOf(S(), S().data).find(d => d.ally === ally)!;
  const add = (ally: boolean, name: string, slot?: string) => {
    const before = new Set(S().army.map((e: Any) => e.id));
    S().addUnit(name, slot ?? hh.units[name].slot, ally ? SLUG : undefined);
    return S().army.find((e: Any) => !before.has(e.id));
  };
  const entry = (id: string) => S().army.find((e: Any) => e.id === id);
  const live = (id: string) => { const e = entry(id), u = resolveUnit(e, S().data)!; return { e, u, rp: resolveUnitProfile(e, u, S(), S().data) }; };
  const errors = (kind = 'error') => validateArmy(S(), S().data, S().alliedData).filter((i: Any) => i.type === kind).map((i: Any) => i.text as string);
  const says = (re: RegExp, kind = 'error') => errors(kind).some(t => re.test(t));
  const offered = (ally: boolean) => {
    const d = side(ally), rule = getArchetypeRule(d.state.archetype);
    return detachmentUnits(d.codex, d.state, rule, d.state.army, ally ? { faction: S().data.faction, archetype: S().archetype } : undefined);
  };
  const slotsOf = (ally: boolean, name: string) => Object.entries(offered(ally)).filter(([, us]) => us.some(u => u.name === name)).map(([s]) => s);
  const has = (rp: Any, ability: string) => JSON.stringify([rp.injectedAbilities, rp.traitAbilities, rp.unitAbilities, rp.abilities]).includes(JSON.stringify(ability).slice(1, -1));

  // 1. COVERAGE
  const sentences = (desc: string) => desc.split('\n').map(l => l.trim().replace(/^-\s*/, '')).filter(Boolean);
  for (const x of [...hh.archetypes, ...hh.legacies]) for (const s of sentences(x.desc)) ok(`nobody read this sentence of ${x.name}: ${s}`, KNOWN.some(([re]) => re.test(s)));
  for (const [re] of KNOWN) ok(`no archetype or Legacy says this any more: ${re}`, [...hh.archetypes, ...hh.legacies].some((x: Any) => sentences(x.desc).some(s => re.test(s))));
  for (const a of hh.archetypes) ok(`archetype "${a.name}" has a rule`, !!getArchetypeRule(a.name));
  ok('Index special rules', JSON.stringify((hh.index_rules ?? []).map((r: Any) => r.name)) === JSON.stringify(INDEX_RULES), (hh.index_rules ?? []).map((r: Any) => r.name));
  for (const book of [hh, mech]) for (const t of book.traits) {
    const lines = traitLines(t.name, t.desc);
    for (const l of lines) ok(`${book.faction}, Trait ${t.name}: nobody read who this speaks to: ${l.text}`, !l.unread);
    ok(`${book.faction}, Trait ${t.name} reaches some unit`, Object.values(book.units).some((u: Any) => traitTextReaches(t.name, t.desc, u)));
  }

  const legions = legionsOfBook(hh), sameLegion = (a: string, b: string | null) => a === b;
  ok('18 Legions', legions.size === 18, [...legions.values()]);
  const legionUnits = Object.values(hh.units).filter((u: Any) => legionsOfUnit(u, hh).length) as Any[];
  for (const l of legions.values()) ok(`${l} has units of its own`, legionUnits.some(u => legionsOfUnit(u, hh).some(x => sameLegion(x, l))));
  const LEGACIES = hh.legacies.filter((l: Any) => legionOfLegacy(hh, l.name)) as Any[];

  for (const ally of [false, true]) {
    const who = ally ? 'allied detachment' : 'main army';

    // 2. LEGACIES
    for (const l of LEGACIES) {
      const legion = legionOfLegacy(hh, l.name)!, at = `${who}, ${l.name}`;
      arm(ally, { legacies: [l.name] });
      const squad = add(ally, 'Legion Tactical Squad');
      ok(`${at}: "must choose an Allegiance" is asked for`, says(/Allegiance/i), errors());
      S().setTraitSubChoice(HH_ALLEGIANCE_CHOICE_KEY, 'Loyalist', ally ? 'ally' : 'main');
      ok(`${at}: ... and answered`, !says(/must choose an Allegiance|choose .*Allegiance/i), errors());
      const d = side(ally);
      ok(`${at}: its Army Trait, and no other`, JSON.stringify(d.state.traitPool) === JSON.stringify([`${legion.replace(/ Legion$/, '')} Legion`]) || d.state.traitPool.length === 1 && d.state.traitPool[0] === legion, d.state.traitPool);
      S()[ally ? 'setAlliedTraitPool' : 'setTraitPool'](['Eye of the Storm', 'Swift Action']);
      ok(`${at}: ... whatever the player picks`, JSON.stringify(side(ally).state.traitPool) === JSON.stringify(d.state.traitPool), side(ally).state.traitPool);
      const { rp, u, e } = live(squad.id);
      ok(`${at}: confers <${legion}>`, rp.keywords.includes(legion.toLowerCase()), rp.keywords);
      ok(`${at}: opens its own Armory only`, JSON.stringify(legionArmoryKeys(d.state.army[0], d.state, d.codex)) === JSON.stringify([l.armory_key]), legionArmoryKeys(d.state.army[0], d.state, d.codex));
      const trait = hh.traits.find((t: Any) => t.name === d.state.traitPool[0]);
      ok(`${at}: the squad pays for the Trait`, computeTraitSelections(u, e, d.state.traitPool, hh.traits, hh)[0]?.points === (trait && traitTextReaches(trait.name, trait.desc, u) ? Number(trait.pts_unit) : undefined), computeTraitSelections(u, e, d.state.traitPool, hh.traits, hh));
      for (const [n, column] of [['Legion Tactical Squad', 'pts_unit'], ['Centurion', 'pts_char'], ['Legion Rhino', 'pts_monster']] as const) {
        const x = n === 'Legion Tactical Squad' ? squad : add(ally, n), withIt = live(x.id), reached = traitTextReaches(trait.name, trait.desc, withIt.u);
        const cost = computeTraitSelections(withIt.u, withIt.e, d.state.traitPool, hh.traits, hh).reduce((sum, t) => sum + t.points, 0);
        ok(`${at}: ${n} pays ${trait[column]} once, as the ${column} column says`, cost === (reached && trait[column] !== '-' ? Number(trait[column]) : 0), cost);
        if (reached && trait[column] !== '-') {
          const plain = resolveUnitProfile({ ...withIt.e, traits: [] }, withIt.u, { ...S(), [ally ? 'alliedLegacy' : 'legacy']: '', [ally ? 'alliedTraitPool' : 'traitPool']: [] }, S().data);
          ok(`${at}: ${trait.name} shows on ${n}`, JSON.stringify([withIt.rp.traitAbilities, withIt.rp.injectedAbilities, [...withIt.rp.weaponTraitMap], withIt.rp.vetMax, withIt.rp.effectivePsyker]) !== JSON.stringify([plain.traitAbilities, plain.injectedAbilities, [...plain.weaponTraitMap], plain.vetMax, plain.effectivePsyker]));
        }
      }
      const names = new Set(Object.values(offered(ally)).flat().map(x => x.name));
      const wrong = legionUnits.filter(x => names.has(x.name) !== (legionsOfUnit(x, hh).includes(legion) && allegiancesOfUnit(x).every(a => a === 'Loyalist'))).map(x => x.name);
      ok(`${at}: offers the units of its Legion (Loyalist army) and no other Legion's`, !wrong.length, wrong);
      const own = /and the (.+) psychic discipline/.exec(l.desc)?.[1];
      const psyker = hh.units.Librarian, entryL = add(ally, 'Librarian');
      const open = allowedDisciplines(psyker, entryL, hh, { archetype: '', legacy: l.name, legacy2: '', unitLegacies: [l.name] }).disciplines.map(([n]) => n);
      const byLegacy = Object.keys(hh.disciplines).filter(n => LEGACIES.concat(hh.legacies.at(-1)).some((x: Any) => x.desc.includes(`the ${n.replace(/ \(.*/, '')} psychic discipline`)));
      ok(`${at}: a Librarian knows ${own ?? 'no Legion discipline'}`, JSON.stringify(open.filter(n => byLegacy.includes(n)).map(n => n.replace(/ \(.*/, ''))) === JSON.stringify(own ? [own] : []), open);
      add(ally, legionUnits.find(x => legionsOfUnit(x, hh).includes(legion))!.name);
      ok(`${at}: a unit of its own Legion is fine`, !says(/does not match the Legion|different Legions/), errors());
      const foreign = legionUnits.find(x => !legionsOfUnit(x, hh).includes(legion) && !allegiancesOfUnit(x).length)!;
      add(ally, foreign.name);
      ok(`${at}: ${foreign.name} (another Legion) is an error`, says(new RegExp(foreign.name.replace(/[^\w ]/g, '.'))), errors());
    }

    // ALLEGIANCE
    arm(ally, { sub: { [HH_ALLEGIANCE_CHOICE_KEY]: 'Loyalist' } });
    const traitors = legionUnits.filter(u => allegiancesOfUnit(u).includes('Traitor')), loyal = legionUnits.filter(u => allegiancesOfUnit(u).includes('Loyalist'));
    ok(`${who}: the book has Traitor units to test with`, traitors.length > 0);
    ok(`${who}: a Loyalist army is not offered Traitors`, traitors.every(u => !slotsOf(ally, u.name).length));
    arm(ally); add(ally, traitors[0].name);
    ok(`${who}: a Traitor unit makes it a Traitor army: no Loyalist offered`, loyal.every(u => !slotsOf(ally, u.name).length));
    // No datasheet of the draft prints <Loyalist> yet: the keyword is put on one for this test, the way a datasheet would carry it.
    const other = legionUnits.find(u => !allegiancesOfUnit(u).length && legionsOfUnit(u, hh).some(l => legionsOfUnit(traitors[0], hh).includes(l))) ?? hh.units['Legion Tactical Squad'];
    const printedKeywords = other.keywords; other.keywords = [...printedKeywords, 'Loyalist'];
    ok(`${who}: ... nor the same with the keyword on it`, !slotsOf(ally, other.name).length);
    add(ally, other.name);
    ok(`${who}: Traitor and Loyalist together are an error`, says(/<Traitor>|Traitor.*Loyalist|Loyalist.*Traitor/), errors());
    other.keywords = printedKeywords;
    // LEGION without a Legacy
    arm(ally, { sub: { [HH_LEGION_CHOICE_KEY]: [...legions.values()][5] } });
    const sq = add(ally, 'Legion Tactical Squad');
    ok(`${who}: a picked Legion is the units' keyword`, live(sq.id).rp.keywords.includes([...legions.values()][5].toLowerCase()), live(sq.id).rp.keywords);
    arm(ally);
    const [first, second] = [legionUnits[0], legionUnits.find(x => !legionsOfUnit(x, hh).some(l => legionsOfUnit(legionUnits[0], hh).includes(l)))!];
    add(ally, first.name); add(ally, second.name);
    ok(`${who}: units of two Legions are an error (${first.name}, ${second.name})`, says(/different Legions|Legion of the army|Legion/), errors());

    // 3. ARCHETYPES
    for (const a of hh.archetypes as Any[]) {
      const at = `${who}, ${a.name}`, lines = sentences(a.desc), rule = getArchetypeRule(a.name)!;
      const named = /^Must select "(Legacy of [^"]+)"/m.exec(lines[0])?.[1];
      const three = lines.some(s => /^Must choose three Legacies/.test(s));
      const legacies = named ? [named] : three ? LEGACIES.slice(0, 3).map(l => l.name) : [LEGACIES[6].name];
      if (!three) { arm(ally, { archetype: a.name }); ok(`${at}: a Legacy is asked for`, says(/Legacy|Legacies/), errors()); }
      if (named) { arm(ally, { archetype: a.name, legacies: [hh.legacies.find((l: Any) => l.name !== named && !l.requires_archetype).name] }); ok(`${at}: another Legacy than ${named} is an error`, says(/Legacy/), errors()); }
      arm(ally, { archetype: a.name, legacies });
      ok(`${at}: takes its Legacy`, side(ally).state.legacy === legacies[0], side(ally).state.legacy);
      const unitNamed = (s: string) => { const k = s.toLowerCase().replace(/castra-ferrum/g, 'castra ferrum').replace(/reconnaissance squads/g, 'legion reconnaissance squad').replace(/scout squads/g, 'legion scout squad'); return Object.keys(hh.units).filter(n => k.includes(n.toLowerCase().replace(/s$/, ''))).filter((n, _, all) => !all.some(o => o !== n && o.toLowerCase().includes(n.toLowerCase()))); };
      for (const s of lines) {
        const slot = /(?:can|may) be taken as (Troops|Elites|Dedicated Transports)/.exec(s)?.[1] ?? (/become Troops/.test(s) ? 'Troops' : null);
        if (slot) {
          const units = unitNamed(s.split(/ units? | can | may | become /)[0] + ' ' + s);
          ok(`${at}: names units (${s})`, units.length > 0);
          for (const n of units) ok(`${at}: ${n} in ${slot}`, slotsOf(ally, n).includes(slot === 'Dedicated Transports' ? 'Dedicated Transport' : slot), slotsOf(ally, n));
        }
        const single = /^Only a single Heavy Support choice (and a single Fast Attack)?/.exec(s);
        if (single) for (const sl of ['Heavy Support', ...(single[1] ? ['Fast Attack'] : [])]) {
          const n = (offered(ally)[sl] ?? []).find(x => !legionsOfUnit(hh.units[x.name] ?? {}, hh).length)!.name;
          arm(ally, { archetype: a.name, legacies }); add(ally, n, sl); const before = errors().length; add(ally, n, sl);
          ok(`${at}: a second ${sl} choice is an error`, errors().length > before && says(new RegExp(sl)), errors());
          arm(ally, { archetype: a.name, legacies });
        }
        const swap = /exchange their (.+?)s? for (.+?)s? for (free|\+(\d) points each)/.exec(s);
        if (swap) {
          const from = swap[1].toLowerCase(), users = Object.values(side(ally).codex.units).filter((u: Any) => u.weapons.some((w: Any) => w.name.toLowerCase().startsWith(from))) as Any[];
          const offers = users.filter(u => u.option_groups.some((g: Any) => g.choices.some((c: Any) => c.name.toLowerCase().includes(swap[2].toLowerCase().slice(0, 9)))));
          ok(`${at}: the units with a ${swap[1]} are offered the ${swap[2]}`, offers.length > 5 && offers.length === users.filter(u => u.option_groups.some((g: Any) => g.choices.some((c: Any) => c.name.toLowerCase().includes(from))) || new RegExp(from, 'i').test(u.equipped_with ?? '')).length, [offers.length, users.length]);
        }
        if (/^May not (use|take) an Allied Detachment/.test(s) && !ally) {
          S().setAlliedFaction('orks'); S().setAlliedData(orks);
          ok(`${at}: an Allied Detachment is an error`, says(/may not take an Allied Detachment/), errors());
          arm(ally, { archetype: a.name, legacies });
        }
        if (/Techmarines and Apothecaries cannot be promoted/.test(s)) for (const [n, up] of [['Techmarine', 'Forge Lord'], ['Apothecary', 'Primus Medicae']]) {
          const e = add(ally, n), groups: Any[] = hh.units[n].option_groups;
          const gi = groups.findIndex(g => g.variant_link === up || g.choices.some((c: Any) => c.name === up)), ci = groups[gi].variant_link === up ? '__inline' : groups[gi].choices.findIndex((c: Any) => c.name === up);
          const price = () => { const x = entry(e.id), st = side(ally).state; return computeUnitPoints(x, resolveUnit(x, S().data)!, st.archetype, hh.faction, 4000, st.legacy); };
          const base = price(); S().setOptionQty(e.id, gi, ci, 1);
          ok(`${at}: ${n} is not promoted to ${up}`, price() === base && !live(e.id).rp.variant, [base, price()]);
          if (ally) S().setAlliedArchetype(''); else S().setArchetype('');
          ok(`${at}: ... and is without the archetype`, price() !== base, [base, price()]);
          arm(ally, { archetype: a.name, legacies });
        }
        if (/lose the Support Unit rule/.test(s)) for (const n of rule.unitPatch!.units) ok(`${at}: ${n} has no Support Unit`, !side(ally).codex.units[n].abilities.some((x: string) => /Support Unit/.test(x)), side(ally).codex.units[n].abilities);
        if (/become 1-3 and gain the Squadron ability/.test(s)) for (const n of rule.unitPatch!.units) { const u = side(ally).codex.units[n]; ok(`${at}: ${n} 1-3 with Squadron`, u.models[0].max === 3 && u.abilities.some((x: string) => /Squadron/.test(x)), [u.models[0].max, u.abilities]); }
        if (/must take the "Venerable Ancient" upgrade/.test(s)) ok(`${at}: the Venerable Ancient is demanded`, says(/Contemptor|Venerable/), errors());
        if (/1-3 HQ units/.test(s) && !ally) ok(`${at}: 1-3 HQ`, JSON.stringify(rule.hqOverride) === '[1,3]');
        if (/cannot take Fortifications/.test(s)) ok(`${at}: no Fortifications`, rule.bannedSlots.includes('Fortifications') && !(offered(ally).Fortifications ?? []).length);
        if (/^May only take vehicles with the Anti-grav/.test(s)) { const left = Object.values(offered(ally)).flat().filter(x => !x.disabledReason).map(x => x.name).filter(n => hh.units[n]?.is_vehicle && !/Flyer/.test(hh.units[n].unit_type) && !hh.units[n].abilities.some((x: string) => /Anti-grav/i.test(x))); ok(`${at}: no vehicle without Anti-grav or Flyer`, !left.length, left); }
        // Who rides what is settled at the table; the list has to leave room for it: a pod for every unit, and no unit that can not ride.
        if (/passengers inside a Legion (Drop Pod|Termite)/.test(s)) { add(ally, 'Legion Tactical Squad'); add(ally, 'Legion Contemptor Dreadnought'); ok(`${at}: room for a pod for every unit, Dreadnoughts too`, dedicatedTransportCap(S(), S().data, rule, ally) === 2, dedicatedTransportCap(S(), S().data, rule, ally)); arm(ally, { archetype: a.name, legacies }); }
        if (/^Units (which cannot be embarked|that have no transport option)/.test(s)) {
          // The Dreadclaw and the Drop Pod carry "1 Dreadnought", so a Dreadnought does have a transport option; a Rapier Battery has none.
          if (/no transport option/.test(s)) ok(`${at}: a Dreadnought may be taken`, !Object.values(offered(ally)).flat().find(x => x.name === 'Legion Contemptor Dreadnought')?.disabledReason);
          const n = 'Rapier Battery', shown = Object.values(offered(ally)).flat().find(x => x.name === n);
          ok(`${at}: a unit that can not ride is closed (${n})`, !!shown?.disabledReason && !Object.values(offered(ally)).flat().find(x => x.name === 'Legion Tactical Squad')?.disabledReason, shown);
          add(ally, n); ok(`${at}: ... and an error in the list`, says(new RegExp(n)), errors()); arm(ally, { archetype: a.name, legacies });
        }
        if (/access to all <Cybernetica> units/.test(s)) { const want = Object.values(mech.units).filter((u: Any) => u.keywords.includes('Cybernetica')).map((u: Any) => u.name).sort(); ok(`${at}: every <Cybernetica> unit of the Mechanicum book, and no other`, JSON.stringify([...(rule.alliedUnitsOnly ?? [])].sort()) === JSON.stringify(want) && rule.alliedFaction === 'horus_heresy_mechanicum', [rule.alliedUnitsOnly, want]); }
      }
    }

    // BLACKSHIELDS
    arm(ally, { archetype: 'Blackshields', legacies: ['Legacy of the Sundered'], traits: ['Precise Killers', 'Venomous Rounds'] });
    ok(`${who}, Blackshields: two Traits`, side(ally).state.traitPool.length === 2, side(ally).state.traitPool);
    ok(`${who}, Blackshields: no unit of any Legion offered`, legionUnits.every(u => !slotsOf(ally, u.name).length), legionUnits.filter(u => slotsOf(ally, u.name).length).map(u => u.name));
    ok(`${who}, Blackshields: Legion Veteran Squads are Troops`, slotsOf(ally, 'Legion Veteran Squad').includes('Troops'));
    const vets = add(ally, 'Legion Veteran Squad', 'Troops');
    ok(`${who}, Blackshields: no HQ is asked for`, !says(/at least 1 HQ/) || ally, errors());
    { for (let i = 0; i < (ally ? 0 : 5); i++) add(ally, 'Rapier Battery', 'Elites'); ok(`${who}, Blackshields: five Elites (three and two more)`, ally || !says(/Elites/), errors());
      const hq = add(ally, 'Centurion'); ok(`${who}, Blackshields: an HQ is an error`, says(/HQ/), errors()); S().removeUnit(hq.id); }
    ok(`${who}, Blackshields: the leader's bonus is asked for`, says(/choose the bonus/, 'warn'), errors('warn'));
    S().updateUnit(vets.id, { leaderPick: '+1 Strength' });
    ok(`${who}, Blackshields: ... and answered`, !says(/choose the bonus/, 'warn'), errors('warn'));
    { const { u, rp } = live(vets.id); const num = (x: string) => parseInt(x, 10);
      for (const row of profileRows(rp, u)) { const m = row.model, s: Any = modelStats(rp, u, row), p: Any = m.stats, lead = isLeaderModel(u, m, rp.variant);
        ok(`${who}, Blackshields: ${m.name} ${lead ? '+1 W, +1 LD, +1 S' : '-1 LD'}`, num(s.LD) - num(p.LD) === (lead ? 1 : -1) && num(s.W) - num(p.W) === (lead ? 1 : 0) && num(s.S) - num(p.S) === (lead ? 1 : 0), [p, s]); }
      ok(`${who}, Blackshields: the squad has a leader and others`, u.models.some(m => isLeaderModel(u, m)) && u.models.some(m => !isLeaderModel(u, m)));
      ok(`${who}, Blackshields: Rending(5+) in melee, Poison(4+) on bolt weapons`, ['Rending(5+)', 'Poison(4+)'].every(x => JSON.stringify([...rp.weaponTraitMap]).includes(x)), [...rp.weaponTraitMap]); }
    const lib = add(ally, 'Librarian');
    ok(`${who}, Blackshields: Malignant for psykers`, allowedDisciplines(hh.units.Librarian, lib, hh, { archetype: 'Blackshields', legacy: 'Legacy of the Sundered', legacy2: '', unitLegacies: ['Legacy of the Sundered'] }).disciplines.some(([n]) => /^Malignant/.test(n)));
    arm(ally, { archetype: 'Blackshields', legacies: ['Legacy of the Sundered'], traits: ['Panoply of Old'], sub: { 'Panoply of Old': 'Iron Hands' } });
    add(ally, 'Legion Champion');
    { const d = side(ally); ok(`${who}, Panoply of Old: the Armory of the Legion picked, beside the Blackshields'`, JSON.stringify(legionArmoryKeys(d.state.army[0], d.state, d.codex).sort()) === JSON.stringify(['Blackshields', 'Iron Hands']), legionArmoryKeys(d.state.army[0], d.state, d.codex)); }
    arm(ally, { legacies: [LEGACIES[0].name], traits: ['Death Seekers'] });
    ok(`${who}: a "Blackshields only" Trait needs the Blackshields`, !side(ally).state.traitPool.includes('Death Seekers'), side(ally).state.traitPool);

    // SHATTERED LEGIONS
    const trio = LEGACIES.slice(3, 6);
    arm(ally, { archetype: 'Shattered Legions', legacies: [trio[0].name, trio[1].name] });
    ok(`${who}, Shattered Legions: two Legacies are not enough`, says(/three Legacies/), errors());
    arm(ally, { archetype: 'Shattered Legions', legacies: trio.map(l => l.name), traits: ['Precise Killers'] });
    ok(`${who}, Shattered Legions: three are`, !says(/three Legacies/), errors());
    ok(`${who}, Shattered Legions: one non-Legion Trait`, traitSlots(hh, side(ally).state, 'epic') === 1 && side(ally).state.traitPool.join() === 'Precise Killers', [traitSlots(hh, side(ally).state, 'epic'), side(ally).state.traitPool]);
    { const three = trio.map(l => legionOfLegacy(hh, l.name)!), names = new Set(Object.values(offered(ally)).flat().map(x => x.name));
      const wrong = legionUnits.filter(x => names.has(x.name) !== legionsOfUnit(x, hh).some(l => three.includes(l))).map(x => x.name);
      ok(`${who}, Shattered Legions: units of the three Legions, no others`, !wrong.length, wrong);
      const e = add(ally, 'Legion Champion');
      for (const l of trio) {
        S().updateUnit(e.id, { unitLegacy: l.name });
        const d = side(ally), { rp } = live(e.id), legion = legionOfLegacy(hh, l.name)!;
        ok(`${who}, Shattered Legions: a unit of ${l.name} has its Armory`, JSON.stringify(legionArmoryKeys(d.state.army[0], d.state, d.codex)) === JSON.stringify([l.armory_key]), legionArmoryKeys(d.state.army[0], d.state, d.codex));
        ok(`${who}, Shattered Legions: ... and its keyword, no other Legion's`, rp.keywords.includes(legion.toLowerCase()) && !three.some(x => x !== legion && rp.keywords.includes(x.toLowerCase())), rp.keywords);
      } }

    // 4. TRAITS that change numbers, weapons or powers, on the live profile
    const withTrait = (trait: string, unit: string) => { arm(ally, { traits: [trait], ...(hh.traits.find((t: Any) => t.name === trait).desc.startsWith('Blackshields only') ? { archetype: 'Blackshields', legacies: ['Legacy of the Sundered'] } : {}) }); const e = add(ally, unit); return live(e.id); };
    for (const [trait, unit, ability] of [['Eye of the Storm', 'Legion Tactical Squad', 'Vanguard'], ['Without Remorse, Without Relent', 'Legion Tactical Squad', 'Frenzy(1")'], ['Exemplars of War', 'Legion Predator', 'Haste(2")'],
      ['By Wing and Talon', 'Legion Tactical Squad', 'Infiltrator'], ['By Wing and Talon', 'Legion Assault Squad', 'Furious Charge'], ['Only in Death does Duty End', 'Legion Tactical Squad', 'They Shall Know No Fear'], ['Death Seekers', 'Legion Tactical Squad', 'Warded']] as const) {
      const { rp } = withTrait(trait, unit); ok(`${who}, ${trait}: ${unit} has ${ability}`, has(rp, ability), rp.injectedAbilities); }
    { const { rp } = withTrait('Without Remorse, Without Relent', 'Legion Predator'); ok(`${who}: "Only for creature models and Walkers": a Predator has no Frenzy`, !has(rp, 'Frenzy') && !(entry(rp && S().army[0].id).traits ?? []).length, S().army[0].traits); }
    { const { rp } = withTrait('Bolter Drill', 'Legion Tactical Squad'); ok(`${who}, Bolter Drill: a Tactical Squad has Deflagrate(4+), not (5+)`, JSON.stringify(rp).includes('Deflagrate(4+)') && !JSON.stringify([...rp.weaponTraitMap]).includes('Deflagrate(5+)')); }
    { const { rp } = withTrait('Mutable Tactics', 'Legion Tactical Squad'); const plain = (arm(ally), live(add(ally, 'Legion Tactical Squad').id)).rp; ok(`${who}, Mutable Tactics: one more Veteran ability`, (rp.effectiveHasVetAbilities ? rp.vetMax : 0) === (plain.effectiveHasVetAbilities ? plain.vetMax : 0) + 1, [rp.vetMax, plain.vetMax]); }
    arm(ally, { traits: ['Sorcerous Translocation'] });
    { const ids = Array.from({ length: 7 }, () => add(ally, 'Legion Tactical Squad').id); ids.forEach(id => S().updateUnit(id, { optInTraits: ['Sorcerous Translocation'] }));
      ok(`${who}, Sorcerous Translocation: seven units are too many`, says(/up to 6 units may take/), errors());
      S().updateUnit(ids[0], { optInTraits: [] }); ok(`${who}, Sorcerous Translocation: six are fine`, !says(/up to 6 units may take/));
      ok(`${who}, Sorcerous Translocation: Deep strike for the units that take it`, has(live(ids[1]).rp, 'Deep strike') && !has(live(ids[0]).rp, 'Deep strike')); }
    arm(ally, { legacies: ['Legacy of the Crimson King'] });
    { const champ = live(add(ally, 'Legion Champion').id); ok(`${who}, Thousand Sons: a character becomes a psyker`, champ.rp.effectivePsyker, champ.rp.effectivePsyker);
      const tank = live(add(ally, 'Legion Predator').id); ok(`${who}, Thousand Sons: a tank does not`, !tank.rp.effectivePsyker); }
  }

  // 5. The army as a whole, and the codices the book stands with
  arm(true, { host: csm }); add(true, 'Legion Tactical Squad');
  const loyalUnit = hh.units['Legion Breacher Squad']; loyalUnit.keywords = [...loyalUnit.keywords, 'Loyalist'];   // as above: no datasheet prints it yet
  const traitorUnit = Object.values(hh.units).find((u: Any) => u.keywords.includes('Traitor')) as Any;
  ok('allied to Chaos Space Marines: no <Loyalist> offered', !slotsOf(true, loyalUnit.name).length && slotsOf(true, traitorUnit.name).length > 0);
  add(true, loyalUnit.name); ok('allied to Chaos Space Marines: a <Loyalist> unit is an error', says(/<Loyalist>/), errors());
  arm(true, { host: sm }); add(true, traitorUnit.name); ok('allied to Space Marines: a <Traitor> unit is an error', says(/<Traitor>/), errors());
  arm(true, { host: sm }); ok('allied to Space Marines: no <Traitor> offered', !slotsOf(true, traitorUnit.name).length && slotsOf(true, loyalUnit.name).length > 0);
  ok('Blackshields allied: always Allies of Convenience', ['space_marines', 'orks', 'chaos_space_marines', 'tyranids'].every(f => getRelationship(f, SLUG, undefined, allySide(getArchetypeRule('Blackshields'))) === 'Y'));
  ok('... but not as the main army', getRelationship(SLUG, 'space_marines', allySide(getArchetypeRule('Blackshields')), undefined) === getRelationship(SLUG, 'space_marines'));

  console.log(`${good} checks hold${bad ? `, ${bad} FAILED` : ''}`);
  process.exit(bad ? 1 : 0);
})();
