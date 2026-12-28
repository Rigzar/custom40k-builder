/**
 * Which weapons a unit really carries: Armory lookup, the "is equipped with" sentence and the weapons left after the chosen options.
 * Split out of resolver.ts without changing a line of logic.
 */
import { weaponKey as wkey, weaponMode, weaponsInChoice } from '../utils/weaponName';
import type { Unit, Model, Weapon, ArmoryItem, FactionData, OptionCondition } from '../types/data';
import type { RosterEntry, ArmorySelection } from '../types/army';
import { getActiveVariant, getPromotedModel } from './points';
import { additionalLoadout, loadoutClause, loadoutClauseFor, loadoutNames, loadoutSentences, weaponsInLoadout } from './loadoutText';
import { weaponsOfChoice } from './optionWeapons';
import { modelsCarrying, swapCopiesPerModel } from './swapPool';
import { squadAndLeader } from './weaponLedger';
export { loadoutClause, loadoutClauseFor } from './loadoutText';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import { CHAOS_MARKS_GOD_STUBS } from '../types/keywords';
import type { ResolvedProfile } from './resolvedProfile';
import type { AllMarks } from './marks';


/**
 * Who a loadout sentence speaks of, as the unit stands. "An Armistos is equipped with: ..." is written for an upgrade: it is nobody's until the
 * Centurion is one, and from then on it is his whole loadout and the Centurion's own sentence is nobody's. The weapon tables and the loadout line both
 * ask here (TeCrisis, 2026-12-28: a Centurion printed a weapon table for each of eleven Consuls, whichever was chosen).
 *   'row'      a model of the unit, or everybody
 *   'upgrade'  an upgrade that has been taken
 *   'nobody'   an upgrade that has not, a model that is not in the squad, or one that has become an upgrade with a sentence of its own
 */
export function loadoutSpeaksOf(unit: Unit, item: RosterEntry, who: string): 'row' | 'upgrade' | 'nobody' {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const active = getActiveVariant(item, unit), variant = active?.variant.name;
  const picked = unit.option_groups.flatMap((g, gi) => g.choices.filter((_, ci) => Number(item.optionQty?.[gi]?.[ci] ?? 0) > 0).map(c => c.name));
  const rows = unit.models.filter(m => same(m.name, who) || who.split(/\s*\band\b\s*|,\s*/i).some(p => same(p, m.name)));
  if (!rows.length) {
    if ((variant && same(variant, who)) || picked.some(n => same(n, who))) return 'upgrade';
    return unit.variant_models.some(v => same(v.name, who)) || unit.option_groups.some(g => g.choices.some(c => same(c.name, who))) ? 'nobody' : 'row';
  }
  if (item.modelSizes && rows.every(m => m.min === 0 && !item.modelSizes![m.name])) return 'nobody';
  const hasOwn = (name: string) => loadoutClause(unit, name) !== undefined, row = rows[0];
  if (active && hasOwn(active.variant.name) && rows.length === 1 && row === getPromotedModel(unit, active)
    && Math.max(item.modelSizes?.[row.name] ?? item.size, row.min) <= active.count) return 'nobody';
  return item.size <= 1 && unit.models.filter(m => m.max > 0).length === 1 && picked.some(n => !same(n, who) && hasOwn(n)) ? 'nobody' : 'row';
}

/** The sentences of the loadout line as the sheet prints them, and who each one speaks of ("A Rhino is a single model and is equipped with: ..." is the Rhino). */
const printedSentences = (unit: Unit) => ((unit.equipped_with ?? '').match(/[^.]+\.?/g) ?? []).map(text => ({
  text, who: text.match(/^\s*(?:Every|Each|An?|The) ([^:]+?) (?:is an? [^:]*?)?(?:is )?(?:additionally )?equipped with:/)?.[1],
}));

/** The loadout line of the datasheet without the sentences that are nobody's. */
export const loadoutNow = (unit: Unit, item: RosterEntry): string => printedSentences(unit)
  .filter(({ who }) => !who || loadoutSpeaksOf(unit, item, who) !== 'nobody').map(x => x.text).join('').trim();

/** What the sheet says an upgrade is equipped with, to read before taking it: "A Chronomancer is equipped with: Aeonstave." */
export const upgradeLoadout = (unit: Unit, upgrade: string): string | undefined => printedSentences(unit)
  .find(({ who, text }) => who?.trim().toLowerCase() === upgrade.trim().toLowerCase() && !/:\s*-?\s*\.?\s*$/.test(text))?.text.trim();

// ── Shared utility ────────────────────────────────────────────────────────────

/**
 * Look up a bought Armory item.
 *
 * `forVehicle` disambiguates a name that appears TWICE in the same section. Every armoury in the
 * game that does this pairs a creature entry with a `category: 'vehicle'` one — 18 pairs, and two
 * of them carry genuinely different rules: the Eldar "Spirit stones" (an extra psychic power for a
 * creature, ignoring the first Crew Shaken for a vehicle) and the Imperial Guard "Vox". Matching on
 * the name alone always returned the first, so a vehicle showed the creature's text. Reported for
 * the Eldar pair; the Guard one had never been noticed.
 *
 * Optional on purpose: the caller has to know who is buying, and most callers do. One that does not
 * gets today's behaviour, which is right for the sixteen pairs whose two entries say the same
 * thing. Derived from the UNIT at read time rather than stored on the selection, so a list saved
 * before this fix heals itself on open.
 */
/** Every armoury an item can be bought from, own codex first (the order findArmoryItem searches them in). */
export function armorySources(data: FactionData) {
  return [
    data.armory_general,
    ...Object.values(data.armory_marks),
    ...Object.values(data.armory_legions),
    // Archetype-granted foreign armory (Traitor Guard → CSM, etc.) searched LAST, so a
    // same-named item in the unit's own codex always wins.
    ...(data.archetype_armory
      ? [data.archetype_armory.general, ...Object.values(data.archetype_armory.marks)]
      : []),
    // Supplements and allied detachments carry their OWN Armory (Legio Titanicus' Arc lance and
    // Mag-inverter shield are in neither the parent codex nor any legion tab). Searched after
    // everything above for the same reason: a same-named item in the primary faction wins.
    // Missing this meant an item bought on a supplement unit was charged and then granted
    // nothing at all — no weapon row, and none of its equipment abilities (user report
    // 2026-08-11: a Secutarii Axiarch paid 11+6 pts for an Arc lance and a Mag-inverter shield
    // and received neither the weapon nor Deflect/Parry).
    ...Object.values(data.allied ?? {}).flatMap(a => [
      a.armory_general,
      ...Object.values(a.armory_marks ?? {}),
      ...Object.values(a.armory_legions ?? {}),
      // What an allied detachment's own archetype grants (an allied Traitor Guard buys from the Chaos armouries too).
      ...(a.archetype_armory ? [a.archetype_armory.general, ...Object.values(a.archetype_armory.marks ?? {})] : []),
    ]).filter((x): x is NonNullable<typeof x> => !!x),
    // Borrow-only armouries (Red Corsairs "Reaver Lord" reaching into the Space Marine codex).
    // Last of all: these are not this army's own gear, they are one item it was allowed to fetch.
    ...Object.values(data.borrowable_armories ?? {}),
  ];
}

export function findArmoryItem(
  data: FactionData, sel: ArmorySelection, forVehicle?: boolean,
): ArmoryItem | undefined {
  const section = sel.section as keyof typeof data.armory_general;
  const sources = armorySources(data);
  for (const armory of sources) {
    const matches = (armory[section] as ArmoryItem[]).filter(a => a.name === sel.itemName);
    if (!matches.length) continue;
    if (matches.length === 1 || forVehicle === undefined) return matches[0];
    // Two entries, one of them the vehicle version: give the buyer the one written for it. If the
    // pair is somehow not split that way, fall back to the first rather than guess.
    return matches.find(a => (a.category === 'vehicle') === forVehicle) ?? matches[0];
  }
  // A saved list stores the item's NAME, so correcting a misspelling in the data orphans every
  // list holding it: the points stay on the selection and are still charged, while the lookup
  // fails and the item grants nothing. Same problem UNIT_RENAMES solves for units.
  const renamed = ARMORY_ITEM_RENAMES[sel.itemName];
  if (renamed) {
    for (const armory of sources) {
      const found = (armory[section] as ArmoryItem[]).find(a => a.name === renamed);
      if (found) return found;
    }
  }
  return undefined;
}

/** "Crack shot: One ranged weapon of the model gets ...": an Exarch power (or any item, or one line of an item's list) with the sentence the sheet prints for it. */
export function namedOwnText(data: FactionData, name: string): string {
  const text = sheetText(data, name);
  return text ? `${name}: ${text}` : name;
}

/** The sentence alone: what the sheet prints for an item, an Exarch power or a line of an item's list. */
export function sheetText(data: FactionData, name: string): string | undefined {
  const items = armorySources(data).flatMap(a => a.equipment ?? []);
  return (items.find(i => i.name === name)?.desc
    ?? items.flatMap(i => (i.desc ?? '').split('\n')).find(line => line.replace(/^\s*-\s*/, '').startsWith(`${name}:`))?.replace(/^\s*-\s*/, '').slice(name.length + 1))?.trim();
}

/** Armoury items whose stored name changed, old → new. See findArmoryItem. */
const ARMORY_ITEM_RENAMES: Record<string, string> = {
  // Relictors relic, misspelled here since the armoury was first imported; the sheet reads
  // "Grimoire Pandaemonica".
  'Grimoire Pandaeomonica': 'Grimoire Pandaemonica',
  // Armory Rows the October 2026 sheets made plural (Arc grenades, Frag grenades, Haywire grenades, Plasma grenades, Shadow bombs, Abyss grenades).
  'Arc grenade': 'Arc grenades', 'Frag grenade': 'Frag grenades', 'Haywire grenade': 'Haywire grenades',
  'Plasma grenade': 'Plasma grenades', 'Shadow bomb': 'Shadow bombs', 'Abyss grenade': 'Abyss grenades',
  'Headlong charge': 'Headlong Charge',
};

/**
 * The squad's built-in Champion/Sergeant/etc. — the second model entry when it's a single
 * fixed model (min===1, max===1) alongside a variable-size squad model. Used both to keep
 * the Champion's own weapon group separate and to decide whether weapon-trait Armory items
 * scope to just this model.
 */
export function getBuiltInChampion(unit: Unit): Model | null {
  if (unit.models.length < 2) return null;
  // The usual shape is squad-then-champion, so models[1] stays the first thing checked and the
  // 94 units that already resolve through it are untouched.
  if (unit.models[1].min === 1 && unit.models[1].max === 1) return unit.models[1];
  // But a datasheet may list an optional add-on model before its champion: the Indomitus Crusader
  // Squad reads Neophyte 0-10, Initiate 4-9, Sword Brother 1-1, and the Space Marine Bike Squad and
  // Outrider Bikes do the same with their Sergeant. Looking only at models[1] found no champion at
  // all, so the Sword Brother — the ONLY model with Armory access on that datasheet — had no row of
  // its own and its purchases were drawn on the Initiates or the Neophytes (Discord, 2026-08-15).
  // Index 0 is deliberately excluded: a fixed model FIRST is a character with attendants (Company
  // Hero and its Animal Companion, Engineseer and Servitors), which is a different shape and is
  // grouped correctly already.
  const hasVariableSquad = unit.models.some(m => m.max > m.min);
  if (!hasVariableSquad) return null;
  for (let i = unit.models.length - 1; i >= 2; i--) {
    const m = unit.models[i];
    if (m.min === 1 && m.max === 1) return m;
  }
  return null;
}

/** True when the unit carries the given keyword (its Chaos Mark or any datasheet keyword). */
function unitHasKeyword(keyword: string, mark: string | null, keywords: string[]): boolean {
  const kw = keyword.toLowerCase();
  if ((mark ?? '').toLowerCase() === kw) return true;
  return keywords.some(k => {
    const lk = k.toLowerCase();
    return lk === kw || lk === `mark of ${kw}`;
  });
}

/**
 * Evaluate a BSData-style availability condition (see OptionCondition). Returns whether the
 * option group is available.
 *   scope 'unit'      → match the keyword against the model's own mark / keywords.
 *   scope 'force'     → match against the host army's faction name (exact, case-insensitive).
 *   scope 'archetype' → match against the army's selected archetype name (exact, case-insensitive).
 *   scope 'roster'    → reserved (treated as force match for now).
 */
export function isOptionAvailable(
  cond: OptionCondition | undefined,
  mark: string | null,
  keywords: string[],
  hostFaction?: string | null,
  archetype?: string | null,
  allMarks: AllMarks = false,
): boolean {
  if (!cond) return true;
  let has: boolean;
  if (cond.scope === 'unit') {
    // A Black Crusade champion (and an Ascended Daemon Prince) has the Mark of EVERY god, so "(Nurgle only)" is open to him (Birdy, Discord 2026-11-21).
    const god = CHAOS_MARKS_GOD_STUBS.includes(cond.keyword.toLowerCase());
    // "If no Mark of Khorne is TAKEN" asks what was bought, not what the model has: the Ascended Daemon Prince's Marks come in its profile.
    if (allMarks === 'given' && god && cond.type === 'notInstanceOf') return true;
    has = (!!allMarks && god) || unitHasKeyword(cond.keyword, mark, keywords);
  } else if (cond.scope === 'archetype') {
    has = (archetype ?? '').toLowerCase() === cond.keyword.toLowerCase();
  } else {
    has = (hostFaction ?? '').toLowerCase() === cond.keyword.toLowerCase();
  }
  return cond.type === 'instanceOf' ? has : !has;
}



/**
 * The weapons the model that is BUYING from the Armory actually carries -- what a weapon-target item ("One ranged
 * weapon of the model gains +1 Strength", Reaver Weapon, Master-crafted weapon, the relics, daemon weapons) may be
 * pointed at. The picker used to list every weapon on the datasheet, so a Champion who only carries a Bolter and a
 * Chainsword was offered the squad's Flamer, Heavy bolter and Plasma gun (Discord, 2026-10-11).
 *   - unit-wide access: what the unit carries after its options (`weaponsToShow`);
 *   - champion-only access: what that model starts with or got from the unit's options and has not traded away (weaponLedger.ts), plus the weapons it
 *     bought from the Armory.
 */
export function armoryWeaponTargets(unit: Unit, item: RosterEntry, profile: ResolvedProfile): Weapon[] {
  const championOnly = !unitHasArmoryAccess(unit) &&
    (!!championHasArmoryAccess(unit) || unit.option_groups.some(g => g.variant_link && /armory/i.test(g.header)));
  if (!championOnly) return profile.weaponsToShow;
  const model = profile.variantActive && profile.variant ? profile.variant : getBuiltInChampion(unit);
  if (!model) return profile.weaponsToShow;
  const his = squadAndLeader(unit, item, profile.modelsToShow.filter(m => m !== model).map(m => m.name), model.name, [...unit.weapons, ...profile.weaponsToShow]).leader;
  const bought = new Set((item.armory ?? []).filter(a => a.section === 'weapons').map(a => wkey(a.itemName)));
  const out = profile.weaponsToShow.filter(w => his.holds.has(wkey(w.name)) || bought.has(wkey(w.name)));
  return out.length ? out : profile.weaponsToShow;
}

/**
 * Filter a weapon list down to what should be displayed: drop optional/choice
 * weapons that were not selected. A weapon counts as optional when it also appears
 * as a choice in some option group; built-in gear (not in any group) is always shown.
 */
export function computeWeaponsToShow(weapons: Weapon[], unit: Unit, item: RosterEntry, armoryGranted: string[] = [], armoryOnly: Set<string> = new Set()): Weapon[] {
  // A weapon bought from the Armory is on the model, full stop. When the datasheet ALSO lists it as
  // a squad swap (the Plague Marines' Plasma gun), it would otherwise stay hidden behind an option
  // the buyer never took — so a Champion could pay for a weapon that then appeared nowhere.
  const boughtFromArmory = new Set(armoryGranted);
  // Multi-profile weapons are stored as several entries named "<Weapon> - <Profile>"
  // (e.g. "Plasma blastgun - Rapid"). An option choice names the parent weapon ("Plasma
  // blastgun"), so match a choice against the weapon name BEFORE the " - " profile suffix.
  const baseName = (n: string) => n.split(' - ')[0];


  // Map each weapon (by normalised key) granted by an option choice to the choice name(s) that
  // unlock it. Compound choices ("Chainsword & Laspistol") are split so both weapons are
  // recognised as optional; the FULL choice name is also kept as a candidate so a weapon whose
  // own name contains "and" ("Shardnet and impaler", "Lash whip and Bonesword") still matches the
  // choice that grants it, instead of the split turning it into a phantom always-shown weapon.
  
const optionalWeapons = new Map<string, Set<string>>();
  for (const [gi, g] of unit.option_groups.entries()) {
    // A tick-box option has no choices at all — the weapon it buys is named only in its header
    // ("May take a Markerlight for +10 points."). With nothing to match, the weapon counted as a
    // fixed default and appeared on the datasheet for free. Tie it to the group's '__inline'
    // pseudo-choice, the same key the tick-box writes into optionQty.
    if (g.choices.length === 0 && g.inline_pts != null) {
      const inHeader = (kk: string) => new RegExp(`\\b${kk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(g.header);
      const namedInHeader = unit.weapons.map(x => wkey(x.name)).filter(inHeader);
      for (const w of unit.weapons) {
        const k = wkey(w.name);
        if (!inHeader(k)) continue;
        // "a Cyclone missile launcher" also contains "missile launcher": the longer weapon is the one the header names, so a shorter
        // weapon that is only a part of its name is not (it put a plain Missile launcher on the Contemptor that bought the Cyclone).
        if (namedInHeader.some(kk => kk.length > k.length && kk.includes(k))) continue;
        if (loadoutNames(unit.equipped_with, baseName(w.name))) continue;   // already a real default
        if (!optionalWeapons.has(k)) optionalWeapons.set(k, new Set());
        // Keyed to THIS group, not to a shared '__inline' token. Reported on the Horus Heresy
        // Legion Tactical Squad: ticking "They Shall Know No Fear" made five Astartes chainswords
        // appear, because the squad has two tick-box groups and only one of them names a weapon —
        // with one token between them, ticking either satisfied the other's weapon.
        optionalWeapons.get(k)!.add(`__inline:${gi}`);
      }
      continue;
    }
    for (const c of g.choices) {
      // What the choice names (utils/weaponName.ts): a bundle is cut in its weapons, a name that is a weapon of its own never is.
      for (const key of weaponsInChoice(unit.weapons, c.name).keys()) {
        // A choice that just re-buys an ADDITIONAL copy of a weapon the unit is already
        // equipped with by default (e.g. Chaos Rhino's base "Combi-bolter" vs. its separate
        // "May be equipped with one of the following: Combi-flamer/Combi-bolter/Combi-melta"
        // second-mount option, same weapon name, no `replaces` link) must NOT hide the default
        // copy just because its name also happens to match a choice name. This check is scoped
        // to groups WITHOUT `replaces` — a replace-group's choices (e.g. Blightlord Terminators'
        // Bubonic axe/Power fist swapping out Balesword) must still be tracked as optional here
        // even though the group has a `replaces` link, since this map is what hides THEM (the
        // new weapon) until bought; `replaces` only handles removing the OLD weapon, separately.
        if (!g.replaces?.length && loadoutNames(unit.equipped_with, key)) continue;
        if (!optionalWeapons.has(key)) optionalWeapons.set(key, new Set());
        optionalWeapons.get(key)!.add(c.name);
      }
      // A choice's effect can grant a weapon under a COMPLETELY DIFFERENT name than the choice
      // itself (Necron Cryptek: choice "Astromancer" grants weapon "Staff of Time" via
      // effect.grants_weapons — no textual relation at all, so the name-matching above can never
      // link them). When the granted name matches one of the unit's OWN datasheet weapons (not a
      // general-armoury lookup — that's the separate pushGrantedWeapon/armoryGrantedWeapons path
      // below), tie it to this choice the same way, so an unselected specialisation's weapon is
      // correctly hidden instead of falling through as a fixed default (all 7 of a Cryptek's
      // possible weapons showed regardless of which specialisation was actually taken).
      // A grant written on the GROUP applies to whichever choice is picked (the Servitor swap hands over the Shock charger whatever gun is chosen); the
      // selection side below already honoured it, this side did not, so the weapon stayed visible unbought.
      for (const grantedName of [...(g.effect?.grants_weapons ?? []), ...(c.effect?.grants_weapons ?? [])]) {
        const gk = wkey(grantedName);
        if (!unit.weapons.some(w => wkey(w.name) === gk)) continue;
        if (!optionalWeapons.has(gk)) optionalWeapons.set(gk, new Set());
        optionalWeapons.get(gk)!.add(c.name);
      }
    }
  }

  // Conditional grants written into equipped_with as "A <specialisation> is additionally equipped
  // with: <weapon>." — the weapon belongs ONLY to that named option choice, not the base loadout, so
  // it must stay hidden until that choice is picked (e.g. the Foetid Virion's Plague
  // sprayer, only when upgraded to Foul Blightspawn). Tie it to the choice like any optional weapon,
  // and remember it so the "always show if in equipped_with" rule below skips it.
  const conditionalGrantWeapons = new Set<string>();
  for (const who of new Set(unit.option_groups.flatMap(g => g.choices.map(c => c.name)))) {
    for (const w of weaponsInLoadout(unit.weapons, additionalLoadout(unit, who))) {
      conditionalGrantWeapons.add(baseName(w.name));
      const ck = wkey(w.name);
      if (!optionalWeapons.has(ck)) optionalWeapons.set(ck, new Set());
      optionalWeapons.get(ck)!.add(who);
    }
  }

  // What only the sentences that are nobody's name: the Heavy bolter of an Attack Bike that is not in the squad, the staves of the Cryptek specialisations
  // not taken, the grenade launcher of a Tauros that has become a Venator. A weapon shared with somebody who is there stays (every Voidscarred has the
  // Plasma grenades of the absent Shade Runner).
  const nobodysWeapons = new Set<string>(), sentences = loadoutSentences(unit).map(s => ({ ...s, nobody: loadoutSpeaksOf(unit, item, s.who) === 'nobody' }));
  if (sentences.some(s => s.nobody)) {
    for (const s of sentences) if (s.nobody) for (const w of weaponsInLoadout(unit.weapons, s.items)) nobodysWeapons.add(w.name);
    for (const s of sentences) if (!s.nobody) for (const w of weaponsInLoadout(unit.weapons, s.items)) nobodysWeapons.delete(w.name);
  }

  // Weapons that belong ONLY to a promoted variant model's own default loadout (e.g. Dire
  // Avenger Exarch's Diresword/Shuriken pistol, vs. the squad's base Avenger shuriken catapult)
  // are stored in the shared weapons[] array since the data model has a single `equipped_with`
  // string per unit (the base model only) — there's no separate slot for a variant's defaults.
  // Detect them: named in some OTHER group's `replaces` (so the engine clearly treats them as a
  // swappable "default" item) but absent from the base unit's own equipped_with text — such a
  // weapon can only be the variant's own default, so only show it once that variant is active.
  const variantOnlyWeapons = new Set<string>();
  // The BASE model's loadout: equipped_with minus the clauses written for a promoted variant model ("The Dire
  // Avenger Exarch is equipped with: Diresword, ..."). The Eldar sheet gained that line, and a weapon named only in
  // it looked like part of the base loadout, so the "variant-only" test below never flagged the Exarch's Diresword
  // and Shuriken pistol: swapping them needed a quantity of five (the squad size) to count as done, i.e. the Exarch's
  // swap changed nothing and the catapult choice looked like it deleted the squad's own catapults (Homicidal Walrus).
  let baseEquippedWith = unit.equipped_with ?? '';
  for (const vm of unit.variant_models ?? []) baseEquippedWith = baseEquippedWith.replace(new RegExp(loadoutClauseFor(vm.name, true).source, 'gi'), '');
  if (unit.variant_models.length > 0) {
    // Compare against equipped_with using the weapon's BARE name — strip a multi-profile suffix,
    // either " - Standard" or " (Bolt ammo)" — because equipped_with names the weapon generically
    // (e.g. "Heavy bolt rifle") while weapons[]/replaces carry the ammo-profile variants
    // ("Heavy bolt rifle (Bolt ammo)"). Without this, a base weapon with ammo profiles is
    // mis-flagged as variant-only and hidden whenever the variant model isn't active (GH#69:
    // Heavy Intercessors' Heavy bolt rifle vanished as soon as a Heavy bolter was added).
    const bare = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim();
    for (const g of unit.option_groups) {
      for (const name of g.replaces ?? []) {
        if (loadoutNames(baseEquippedWith, bare(name)) || !unit.weapons.some(w => w.name === name)) continue;
        /*
         * ...unless ANOTHER group sells it to the squad, in which case it is not the promoted
         * model's private weapon at all and this flag would hide it for good.
         *
         * Ork Boyz (GH#169) are the reported case. They have a Nob variant, one group offers "Any
         * number of models may replace their Choppa and Slugga with a Shoota", another sells a
         * Shoota as an extra, and a third swaps a Shoota for a Big shoota. It is that third
         * group's `replaces: ["Shoota"]` that trips the flag — Shoota is not in `equipped_with`
         * and does exist in `weapons[]` — so the Shoota row never appeared however it was bought,
         * while the Big shoota it swaps into did. Promoting the Nob, meanwhile, conjured a Shoota
         * row nobody had bought.
         *
         * "ANOTHER group" is the whole distinction, and getting it wrong costs the opposite bug.
         * The Dire Avengers' Shuriken pistol IS the Exarch's: the only group naming it is the one
         * that swaps it away ("The Exarch can swap their Diresword and Shuriken pistol" →
         * "Power glaive & Shuriken pistol"), which hands it back rather than selling it. Ignoring
         * that and accepting any mention put the pistol on five ordinary Avengers and took it off
         * the Exarch who actually carries it.
         */
        const soldSeparately = unit.option_groups.some(og =>
          !(og.replaces ?? []).some(r => wkey(r) === wkey(name))
          && og.choices.some(c => weaponsInChoice(unit.weapons, c.name).has(wkey(name))));
        if (soldSeparately) continue;
        variantOnlyWeapons.add(name);
      }
    }
  }
  const variantActive = !!getActiveVariant(item, unit);

  // A firing mode the datasheet SELLS: "may be equipped with additional ammunition: Gas shells, +10 points" (Basilisk, Medusa, Siegebreakers). The choice names
  // the mode, not the weapon, so the mode used to be on the card of a battery that had only paid for the gun. A choice that is a weapon of its own (the
  // Bikers' "Flamer", beside their Combi-flamer) sells that weapon.
  const soldModes = new Map<string, Set<string>>();
  for (const w of unit.weapons) {
    const mode = weaponMode(w.name)?.toLowerCase();
    if (!mode) continue;
    for (const [gi, g] of unit.option_groups.entries()) {
      for (const c of g.choices) if (c.name.trim().toLowerCase() === mode && !unit.weapons.some(x => wkey(x.name) === wkey(c.name))) soldModes.set(w.name, (soldModes.get(w.name) ?? new Set()).add(c.name));
      if (!g.choices.length && g.inline_pts != null && new RegExp(`\\bfor ${mode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(g.header)) soldModes.set(w.name, (soldModes.get(w.name) ?? new Set()).add(`__inline:${gi}`));
    }
  }

  const hasReplaceGroup = unit.option_groups.some(g => g.replaces && g.replaces.length > 0);
  if (optionalWeapons.size === 0 && !hasReplaceGroup && nobodysWeapons.size === 0 && variantOnlyWeapons.size === 0 && soldModes.size === 0) return weapons;

  const selectedChoiceNames = new Set<string>();
  // Sum of qty taken across ALL groups that replace each weapon name — multiple independent
  // groups can each chip away at the same base weapon (e.g. Traitor Guard's "every model's
  // Lasgun may be replaced by Chainsword & Laspistol" AND its separate "per 10 models, one
  // Lasgun may become a Flamer/Melter/Plasma gun" both reduce the same Lasgun count). The
  // weapon is only fully removed once the combined qty reaches the full squad size; below
  // that it stays visible — computeWeaponGroups assigns the correct partial count to each
  // weapon (this function only decides presence, not the displayed "Nx" count).
  const replacedWeaponQty = new Map<string, number>();
  // Per-name override of the removal threshold, default item.size (squad model count). A
  // "one"-constraint swap (single choice, not "every"/"per_n") targeting a variant-exclusive
  // weapon only ever has ONE copy in the whole unit regardless of squad size (it belongs to the
  // single promoted model, e.g. the Exarch) — item.size is the wrong threshold there, it would
  // never fully remove the old weapon on squads larger than 1. The swap is fully resolved as
  // soon as its own qty (max 1) is taken.
  const replacedWeaponThreshold = new Map<string, number>();
  const swapsToEmpty = new Map<string, number>();
  const replacedOwners = new Map<string, Set<string>>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    const groupQty = Object.entries(ch)
      .filter(([ci]) => ci !== '__inline')
      .reduce((sum, [, qty]) => sum + (Number(qty) || 0), 0);
    if (g.replaces?.length && groupQty > 0) {
      for (const name of g.replaces) {
        replacedWeaponQty.set(name, (replacedWeaponQty.get(name) ?? 0) + groupQty);
        if (g.constraint.type === 'one' && (variantOnlyWeapons.has(name) || !!g.applies_to_model || !!g.per_model)) {
          // `per_model` scales this "one"-constraint swap's POINTS cost by item.size (points.ts),
          // but the choice itself is still a single yes/no toggle, not a per-model stepper (only
          // per_n/fixed_max/every groups get one — see UnitCard's canUseQty). Its qty is therefore
          // always 0 or 1 regardless of squad size, so the default item.size threshold could never
          // be reached on a unit bigger than 1 (Tau Sub-Commander, min:1/max:2: toggling "May swap
          // the Pulse rifle" priced and applied correctly for both models, but with item.size=2 the
          // old Pulse rifle stayed on the profile forever, since qty=1 never reaches threshold=2).
          replacedWeaponThreshold.set(name, 1);
        } else if (g.applies_to_model) {
          // A swap scoped to one model group is finished once THAT group's models have all taken
          // it — not once the whole squad has. Guardian Defenders field up to 2 Heavy weapon
          // platforms in a squad of 10; the default threshold of item.size meant both platforms
          // could swap their Scatter laser and the laser stayed on the profile anyway (GH#89).
          // Several scoped groups can replace the SAME weapon (the Jakhals' Chainblade: one Jakhal may take a Mauler chainblade, two Dishonored a Skullsmasher):
          // the weapon is only gone once every model of ALL those groups took a swap, so the owners add up. The last group's count alone made the
          // Chainblades vanish from the whole unit as soon as one swap was bought in each (Discord, 2026-11-05).
          const ownersOf = replacedOwners.get(name) ?? new Set<string>();
          for (const label of Array.isArray(g.applies_to_model) ? g.applies_to_model : [g.applies_to_model]) ownersOf.add(label);
          replacedOwners.set(name, ownersOf);
          const owned = [...ownersOf].reduce((s, label) => {
            const m = unit.models.find(x => x.name === label);
            return s + (item.modelSizes?.[label] ?? m?.min ?? 0);
          }, 0);
          if (owned > 0) replacedWeaponThreshold.set(name, owned);
        } else {
          // How many separate swaps empty the squad of this weapon: the models that carry it, times the copies when the datasheet trades them
          // one at a time. The unit card's limit and the army check ask the same two functions (swapPool.ts), so the three cannot disagree.
          swapsToEmpty.set(name, Math.max(swapsToEmpty.get(name) ?? 0, modelsCarrying(unit, item, [name]) * swapCopiesPerModel(unit, g, name)));
        }
      }
    }
    // A ticked tick-box counts as picking its group's pseudo-choice, so a weapon named only in
    // that group's header (see optionalWeapons above) appears exactly when the box is ticked.
    if (ch['__inline']) selectedChoiceNames.add(`__inline:${gi}`);
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choice = g.choices[parseInt(ci)];
      if (choice) selectedChoiceNames.add(choice.name);
    }
  }
  // What a chosen option hands over stays, whoever traded it away: "Power glaive & Shuriken pistol" replaces the Diresword and the Shuriken pistol and
  // gives the pistol back, and a Leman Russ that trades its hull Heavy bolter for a Lascannon and then buys "two Heavy bolters" has two (GH#152).
  const keptByChoice = new Set<string>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    for (const [ci, qty] of Object.entries(ch)) {
      const choice = qty && ci !== '__inline' ? g?.choices[Number(ci)] : undefined;
      if (choice) for (const key of weaponsOfChoice(unit, unit.weapons, g, choice).keys()) keptByChoice.add(key);
    }
  }
  const replacedWeaponNames = new Set<string>();
  for (const [name, qty] of replacedWeaponQty) {
    if (qty >= (replacedWeaponThreshold.get(name) ?? swapsToEmpty.get(name) ?? item.size) && !keptByChoice.has(wkey(name))) {
      replacedWeaponNames.add(name);
    }
  }
  return weapons.filter(w => {
    // Variant-only weapons: show iff variant active AND not replaced by a choice
    if (variantOnlyWeapons.has(w.name)) return variantActive && !replacedWeaponNames.has(w.name);
    // Bought from the Armory beats a swap that took the datasheet's copy away: the Malcador that swaps both Heavy stubbers for
    // Heavy bolters and then buys the Heavy stubber vehicle upgrade carries a Heavy stubber again (GH#264).
    if (boughtFromArmory.has(w.name)) return true;
    // A weapon row that only an Armory item hands out (the Death Guard's Death Cloud sits on the Cataphractii datasheet): no loadout line and no option names it, so without this it counted as a default and showed unbought.
    if (armoryOnly.has(w.name) && !loadoutNames(unit.equipped_with, baseName(w.name)) && !optionalWeapons.has(wkey(w.name))) return false;
    if (replacedWeaponNames.has(w.name)) return false;
    if (soldModes.has(w.name) && ![...soldModes.get(w.name)!].some(cn => selectedChoiceNames.has(cn))) return false;
    const owningChoices = optionalWeapons.get(wkey(w.name));
    const bought = !!owningChoices && [...owningChoices].some(cn => selectedChoiceNames.has(cn));
    // What nobody carries is hidden, unless the squad has bought the same one: a Voidscarred that swaps
    // its rifle for a "Shuriken pistol and Power sword" carries what the absent Soul Weaver would have.
    if (nobodysWeapons.has(w.name)) return bought || keptByChoice.has(wkey(w.name));
    if (!owningChoices) return true;
    // A weapon that's a default part of equipped_with must always show even if the same weapon
    // name also appears as a swap-upgrade choice (e.g. Ironclad's "Heavy flamer" comes with
    // the Seismic hammer but is also a choice for swapping the Storm bolter — the default copy
    // must not be hidden because the choice copy hasn't been selected).
    if (loadoutNames(unit.equipped_with, baseName(w.name)) && !conditionalGrantWeapons.has(baseName(w.name))) return true;
    return bought;
  });
}
