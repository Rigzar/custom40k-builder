/**
 * Which weapons a unit really carries: Armory lookup, the "is equipped with" sentence and the weapons left after the chosen options.
 * Split out of resolver.ts without changing a line of logic.
 */
import type { Unit, Model, Weapon, ArmoryItem, FactionData, OptionCondition } from '../types/data';
import type { RosterEntry, ArmorySelection } from '../types/army';
import { getActiveVariant, getPromotedModel } from './points';
import { weaponCopiesPerModel } from './equipMods';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import { CHAOS_MARKS_GOD_STUBS } from '../types/keywords';
import type { ResolvedProfile } from './resolvedProfile';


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
  allMarks = false,
): boolean {
  if (!cond) return true;
  let has: boolean;
  if (cond.scope === 'unit') {
    // A Black Crusade champion (and an Ascended Daemon Prince) has the Mark of EVERY god, so "(Nurgle only)" is open to him (Birdy, Discord 2026-11-21).
    has = (allMarks && CHAOS_MARKS_GOD_STUBS.includes(cond.keyword.toLowerCase())) || unitHasKeyword(cond.keyword, mark, keywords);
  } else if (cond.scope === 'archetype') {
    has = (archetype ?? '').toLowerCase() === cond.keyword.toLowerCase();
  } else {
    has = (hostFaction ?? '').toLowerCase() === cond.keyword.toLowerCase();
  }
  return cond.type === 'instanceOf' ? has : !has;
}

/**
 * Split the item list of a loadout clause ("Bolt pistol; Frag grenades; Krak grenades") into names.
 *
 * The author separates them with ";", with "and", and on 13 datasheets with a plain comma — the
 * Outrider Bikes sheet writes "Onslaught gatling cannon, Twin bolt rifle", which read as a single
 * name matched no weapon at all, so the Invader-Quad's gear could never be attributed to it.
 * Checked first: no weapon anywhere in the game has a comma in its name, so this cannot split one.
 * Kept in one place because five call sites parse these clauses and drifted regexes here are silent
 * — a name that fails to match simply attributes nothing.
 */
export function splitLoadoutClause(text: string): string[] {
  return text.split(/;|,|\band\b/i).map(s => s.trim()).filter(Boolean);
}

/**
 * Split a clause AND resolve each item to the weapon it names.
 *
 * The author writes loadouts in the plural — "Frag grenades" — while the weapon row is singular,
 * so 160 clause items across the game matched no weapon at all and were swept up as unattributed
 * kit onto the squad's first row. That is why an Indomitus Sword Brother, whose entire printed
 * loadout is "Frag grenades; Krak grenades", got no row of its own.
 *
 * The singular is only tried when the exact name matches nothing; checked across every datasheet,
 * no plural form is itself a real weapon, so this cannot turn one weapon into another. An item that
 * still matches nothing (a multi-profile parent like "Twin bolt rifle", or kit such as "Bionics")
 * comes back untouched, exactly as before.
 */
export function resolveClauseItems(text: string, weapons: { name: string }[]): string[] {
  const byLower = new Map<string, string>();
  for (const w of weapons) byLower.set(w.name.toLowerCase(), w.name);
  return splitLoadoutClause(text).map(item => {
    const exact = byLower.get(item.toLowerCase());
    if (exact) return exact;
    return byLower.get(item.replace(/s$/i, '').toLowerCase()) ?? item;
  });
}

/**
 * Matches "<article> <model> is equipped with: …" for one model, capturing the item list.
 *
 * `loose` also accepts trailing words before "is equipped with" ("Every Outrider Marine and
 * Sergeant is equipped with:"). Only the shared-weapon rescue wants that: matching MORE clauses
 * there can only put a weapon back on the profile, whereas using it to decide what to HIDE would
 * let one model's clause silence another's gear.
 */
export function loadoutClauseFor(modelName: string, loose = false): RegExp {
  // Datasheets introduce a loadout with any of "Every / Each / A / An / The". \b matters: without
  // it the bare "A" alternative matches the last letter of a preceding word, so "Every Alpha Ranger
  // is equipped with" would satisfy a lookup for the model "Ranger".
  const esc = modelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `\\b(?:Every|Each|An|A|The) ${esc}${loose ? '[^.]*?' : ''} is equipped with:\\s*([^.]+)\\.`, 'i');
}

/**
 * The weapons the model that is BUYING from the Armory actually carries -- what a weapon-target item ("One ranged
 * weapon of the model gains +1 Strength", Reaver Weapon, Master-crafted weapon, the relics, daemon weapons) may be
 * pointed at. The picker used to list every weapon on the datasheet, so a Champion who only carries a Bolter and a
 * Chainsword was offered the squad's Flamer, Heavy bolter and Plasma gun (Discord, 2026-10-11).
 *   - unit-wide access: what the unit carries after its options (`weaponsToShow`);
 *   - champion-only access: that model's own loadout clause (its name, else the promoted model's, else the shared
 *     "Every model is equipped with:") plus the weapons it bought from the Armory.
 */
export function armoryWeaponTargets(unit: Unit, item: RosterEntry, profile: ResolvedProfile): Weapon[] {
  const base = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const championOnly = !unitHasArmoryAccess(unit) &&
    (!!championHasArmoryAccess(unit) || unit.option_groups.some(g => g.variant_link && /armory/i.test(g.header)));
  if (!championOnly) return profile.weaponsToShow;
  const active = getActiveVariant(item, unit);
  const model = profile.variantActive && profile.variant ? profile.variant : getBuiltInChampion(unit);
  if (!model) return profile.weaponsToShow;
  const names = [model.name, ...(active ? [getPromotedModel(unit, active).name] : [])];
  const eq = unit.equipped_with ?? '';
  let clause: string | undefined;
  for (const n of names) { clause = eq.match(loadoutClauseFor(n))?.[1]; if (clause) break; }
  if (!clause) clause = eq.match(/equipped with:\s*([^.]+)\./i)?.[1];
  if (!clause) return profile.weaponsToShow;
  const carried = new Set(resolveClauseItems(clause, unit.weapons).map(base));
  const bought = new Set((item.armory ?? []).filter(a => a.section === 'weapons').map(a => base(a.itemName)));
  const out = profile.weaponsToShow.filter(w => carried.has(base(w.name)) || bought.has(base(w.name)));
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

  // Normalised key for linking an option choice to the weapon it grants. Beyond the " - profile"
  // strip above, drop a "(profile)" suffix, a leading count word/number ("two", "2", "a pair of")
  // and a trailing plural "s", then lowercase. Without this, multi-profile weapons named with
  // parentheses ("Plasma gun (Standard)") and count-phrased swap choices ("two Entropy cannons"
  // -> weapon "Entropy cannon") never match their choice, so the weapon is treated as a fixed
  // default and rendered in the live profile even when it was never bought (phantom weapon).
  const wkey = (n: string) => baseName(n)
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toLowerCase()
    .replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/, '')
    .replace(/s$/, '');

  // Map each weapon (by normalised key) granted by an option choice to the choice name(s) that
  // unlock it. Compound choices ("Chainsword & Laspistol") are split so both weapons are
  // recognised as optional; the FULL choice name is also kept as a candidate so a weapon whose
  // own name contains "and" ("Shardnet and impaler", "Lash whip and Bonesword") still matches the
  // choice that grants it, instead of the split turning it into a phantom always-shown weapon.
  /**
 * Does the loadout sentence name this weapon? Compared with punctuation normalised, because the
 * author's own sheets mix the two apostrophes: the Chaos Daemons Plague Drones are "equipped with:
 * Death's heads" in prose and carry a weapon row called "Death’s heads". An exact substring test
 * says no, so a weapon the model always carries was treated as an unowned optional — which looks
 * right on the card and quietly breaks anything that depends on knowing it is a default, such as a
 * swap's replace threshold. Fixed here rather than in the data: the source will keep mixing them.
 */
const PUNCT = /[‘’ʼ]/g;
/**
 * The same problem is not limited to apostrophes. The loadout sentence and the weapon row are
 * written by hand in different cells, and they disagree in every way a person can mistype:
 *
 *   Chaos Space Marines Heldrake   "equipped with: Bale flamer"      row "Baleflamer"
 *   Space Marines Techmarine       "Omnissiah-Power axe"             row "Omnissiah power axe"
 *   Inquisition Valkyrie           "equipped with: Multilaser"       row "Multi-laser"
 *   Tau Sky Ray Gunship            "Seeker missiles rack"            row "Seeker missile rack"
 *
 * Every one of those made a weapon the model always carries look like an unbought option, which is
 * the phantom-weapon class. So the comparison drops case, spaces and hyphens, and tries the weapon
 * name without a trailing plural as well. Kept in the engine rather than corrected in the data for
 * the reason the apostrophe rule already gives: the source will keep mixing them.
 */
const flat = (s: string) => s
  .replace(PUNCT, "'")
  .toLowerCase()
  .split(/[\s\-'"]+/)
  // Singularise EVERY word, not just the last one: the Tau Sky Ray is "equipped with: Seeker
  // missiles rack" against a weapon row "Seeker missile rack", where the plural sits in the
  // middle. Splitting first is what makes that reachable — once the spaces are gone there are no
  // word ends left to find.
  .map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
  .join('');
const loadoutNames = (equipped: string | undefined, name: string): boolean => {
  const hay = flat(equipped ?? ''), needle = flat(name);
  // "Twin multilaser" is a different weapon from "Multilaser": a Multilaser found only behind "Twin" is not in the loadout.
  // The Carnodon carries a Twin multilaser, so its swap for two Multilasers showed a stray Multilaser from the start (GH#260).
  for (let i = hay.indexOf(needle); i >= 0 && needle; i = hay.indexOf(needle, i + 1)) {
    if (!needle.startsWith('twin') && (hay.slice(Math.max(0, i - 4), i) === 'twin' || hay.slice(Math.max(0, i - 10), i) === 'twinlinked')) continue;
    // Same for "Paired shock chargers" (the Servitors' default) against the single "Shock charger" the swap grants.
    if (!needle.startsWith('paired') && hay.slice(Math.max(0, i - 6), i) === 'paired') continue;
    return true;
  }
  return false;
};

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
      // "with" joins a bundle exactly as "&" and "and" do — Grey Knights' Dreadnought is "Must be
      // equipped with two of the following: Dreadnought close combat weapon WITH Storm bolter",
      // two separate weapon rows, and the Orks write their grot-gunner mounts the same way
      // ("Kustom mega-blasta with grot gunner", "Big shoota with Grot Gunner"). Without it those
      // five weapons were claimed by no choice and rendered on every model for free. Safe because
      // of the guard immediately below: a choice whose FULL name is itself a weapon row is never
      // split, which is what protects the Tyranids' "Twin devourer with brainleech worms".
      // "with" joins a bundle exactly as "&" and "and" do: Grey Knights' Dreadnought must be
      // equipped with two of a list whose cheapest entry is "Dreadnought close combat weapon WITH
      // Storm bolter" — two separate weapon rows. Without this the Storm bolter was claimed by no
      // choice, so it counted as a fixed default and appeared on every Dreadnought for free.
      // Safe because of the guard immediately below: a choice whose FULL name is itself a weapon
      // row is never split, which is what protects the Tyranids' "Twin devourer with brainleech
      // worms" and "Twin deathspitter with slimer maggots".
      const rawParts = c.name.split(/\s*(?:&|\band\b|\bwith\b)\s*/i).filter(Boolean);
      // A choice whose FULL name is a weapon row in its own right is ONE weapon, not a bundle, so
      // it must not also be split. The Tyranid "Lash whip and Bonesword" has its own profile
      // (Deadly(5+), Quick(+1)), and splitting it linked the separate "Boneswords" row — different
      // weapon, different abilities — to the same choice, so buying the lash whip printed a pair
      // of boneswords nobody had. Reported on the Warrior Brood; the Tyranid Prime had it too.
      // Swept first: of the 57 compound choice names in the game these are the only two where the
      // full name is a weapon row AND a part resolves to another one, so nothing else changes.
      const parts = unit.weapons.some(w => wkey(w.name) === wkey(c.name)) ? [] : rawParts;
      for (const part of parts.length > 1 ? [c.name, ...parts] : [c.name]) {
        // A choice that just re-buys an ADDITIONAL copy of a weapon the unit is already
        // equipped with by default (e.g. Chaos Rhino's base "Combi-bolter" vs. its separate
        // "May be equipped with one of the following: Combi-flamer/Combi-bolter/Combi-melta"
        // second-mount option, same weapon name, no `replaces` link) must NOT hide the default
        // copy just because its name also happens to match a choice name. This check is scoped
        // to groups WITHOUT `replaces` — a replace-group's choices (e.g. Blightlord Terminators'
        // Bubonic axe/Power fist swapping out Balesword) must still be tracked as optional here
        // even though the group has a `replaces` link, since this map is what hides THEM (the
        // new weapon) until bought; `replaces` only handles removing the OLD weapon, separately.
        if (!g.replaces?.length && loadoutNames(unit.equipped_with, part)) continue;
        // A choice can name the CREW as well as the gun ("Kustom mega-blasta with grot gunner",
        // "Twin-linked Big shoota with Grot Gunner") while the weapon row is just the gun. Try the
        // full name first, and only if nothing matches fall back to the name without that trailing
        // qualifier — otherwise the option never links to its weapon and the gun is treated as a
        // fixed default, shown on the datasheet whether or not it was ever bought.
        const full = wkey(part);
        const stripped = full.replace(/\s+with\s+.+$/, '');
        // Only fall back when the stripped name isn't itself part of the base loadout: a choice
        // reading "Big shoota with Grot Gunner" must not hide a Big shoota the model already
        // carries as standard.
        const candidates = stripped !== full && !unit.equipped_with?.toLowerCase().includes(stripped)
          ? [full, stripped] : [full];
        for (const pk of candidates) {
          if (!unit.weapons.some(w => wkey(w.name) === pk)) continue;
          if (!optionalWeapons.has(pk)) optionalWeapons.set(pk, new Set());
          optionalWeapons.get(pk)!.add(c.name);
          break;
        }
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
  if (unit.equipped_with) {
    const allChoiceNames = new Set(unit.option_groups.flatMap(g => g.choices.map(c => c.name)));
    for (const m of unit.equipped_with.matchAll(/\bAn?\s+([^.]+?)\s+is additionally equipped with:\s*([^.]+)\./gi)) {
      const who = m[1].trim();
      if (!allChoiceNames.has(who)) continue;
      for (const wname of resolveClauseItems(m[2], unit.weapons)) {
        const bn = baseName(wname);
        if (!unit.weapons.some(w => baseName(w.name) === bn)) continue;
        conditionalGrantWeapons.add(bn);
        // optionalWeapons is read back with wkey(), so it must be WRITTEN with wkey() too —
        // keying by baseName here meant the lookup never matched and every "additionally equipped
        // with" weapon was treated as a fixed default, shown on the datasheet from the start.
        const ck = wkey(bn);
        if (!optionalWeapons.has(ck)) optionalWeapons.set(ck, new Set());
        optionalWeapons.get(ck)!.add(who);
      }
    }
  }

  // A specialisation's own loadout clause. The Necron Cryptek's equipped_with reads "A Chronomancer is
  // equipped with: Aeonstave. A Psychomancer is equipped with: Abyssal lance. ..." — one clause per choice,
  // and the choice's effect.grants_weapons names the same weapon. The "default part of equipped_with" rule
  // in the filter below saw all seven staves and lances in that sentence and showed every one of them, so a
  // Cryptek who had taken the Chronomancer upgrade was offered all seven when pointing Master-crafted weapon
  // at "its" weapon (Sophtym, 2026-10-19). A clause that belongs to a choice which itself grants the weapon is
  // that choice's weapon, not the base loadout.
  if (unit.equipped_with) {
    for (const g of unit.option_groups) {
      for (const c of g.choices) {
        const granted = [...(g.effect?.grants_weapons ?? []), ...(c.effect?.grants_weapons ?? [])];
        if (granted.length === 0) continue;
        const esc = String(c.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const clause = unit.equipped_with.match(new RegExp(`\\bAn?\\s+${esc}\\s+is equipped with:\\s*([^.]+)(?:\\.|$)`, 'i'))?.[1];   // the last sentence may have no full stop
        if (!clause) continue;
        for (const gw of granted) {
          if (!unit.weapons.some(w => baseName(w.name) === baseName(gw))) continue;
          if (!loadoutNames(clause, baseName(gw))) continue;
          conditionalGrantWeapons.add(baseName(gw));
        }
      }
    }
  }

  // Weapons exclusive to a secondary model that hasn't been bought yet (e.g. Chaos
  // Ogryn's Power maul before any Ogryn is added) aren't part of the starting loadout.
  // Walks models[0] too: on four datasheets the OPTIONAL model is the first one (Indomitus
  // Crusader Squad's Neophyte, both bike squads' Attack Bike / Invader-Quad, Court of the Archon),
  // and skipping index 0 left an Attack Bike's Heavy bolter on a squad that had bought no Attack
  // Bike. The `m.min > 0` guard below is what actually protects a mandatory base squad, so
  // starting at 0 costs nothing.
  const zeroCountModelWeapons = new Set<string>();
  for (const m of unit.models) {
    if (m.min > 0) continue;
    // Only applies to multi-group units with per-group size tracking (e.g. Traitor Guard's
    // Chaos Ogryn). Units without modelSizes aren't using this "buy extra models" pattern
    // for display purposes, so leave their datasheet weapons untouched.
    if (!item.modelSizes) continue;
    const count = item.modelSizes[m.name] ?? m.min;
    if (count > 0) continue;
    // The Corsair Voidscarred specialists read "A Shade Runner is equipped with:", so matching only
    // "Every" left those clauses parsed by nothing and the specialists' weapons showed on a squad
    // that had taken none of them — hence the shared matcher.
    const equipText = unit.equipped_with.match(loadoutClauseFor(m.name))?.[1];
    if (!equipText) continue;
    for (const name of resolveClauseItems(equipText, unit.weapons)) {
      zeroCountModelWeapons.add(name);
    }
  }
  // A weapon the absent model SHARES with a model that IS present stays on the profile. The
  // Corsair Voidscarred specialists each carry a Plasma grenade, and so does every Voidscarred and
  // Felarch in the squad — hiding it because no Shade Runner was bought would strip a grenade from
  // ten models who have one.
  if (zeroCountModelWeapons.size > 0) {
    for (const m of unit.models) {
      const present = (item.modelSizes?.[m.name] ?? m.min) > 0;
      if (!present) continue;
      const match = unit.equipped_with.match(loadoutClauseFor(m.name, true));
      for (const name of resolveClauseItems(match?.[1] ?? '', unit.weapons)) {
        zeroCountModelWeapons.delete(name);
      }
    }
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
          && (og.choices ?? []).some(c => String(c.name)
            .split(/\s*(?:&|\band\b)\s*/i)
            .some(part => wkey(part.trim()) === wkey(name))));
        if (soldSeparately) continue;
        variantOnlyWeapons.add(name);
      }
    }
  }
  const variantActive = !!getActiveVariant(item, unit);

  const hasReplaceGroup = unit.option_groups.some(g => g.replaces && g.replaces.length > 0);
  if (optionalWeapons.size === 0 && !hasReplaceGroup && zeroCountModelWeapons.size === 0 && variantOnlyWeapons.size === 0) return weapons;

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
  // A weapon with N copies/model is only safe to multiply the threshold by N when the
  // datasheet actually splits the swap into >=N independent per-copy groups (Talos' 2
  // Macro-scalpels, Carnifex Brood's 2 Monstrous scything talons: 2 separate "swap one of
  // their..." groups). Far more common is a single group that replaces ALL N copies in one
  // selection (e.g. Fellblade "may swap their 2 Laser destroyers" -> "2 Quad lascannons",
  // one choice) — there, item.size is already the correct threshold, and multiplying by N
  // would make it unreachable (ki-replaces-swap-manual-review-01 regression, found 2026-06-27).
  const replacedOwners = new Map<string, Set<string>>();
  const replaceGroupCountByName = new Map<string, number>();
  for (const g of unit.option_groups) {
    for (const name of g.replaces ?? []) {
      replaceGroupCountByName.set(name, (replaceGroupCountByName.get(name) ?? 0) + 1);
    }
  }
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
        } else if (!replacedWeaponThreshold.has(name)) {
          // A weapon gated by `requires_choice` (Galatus Contemptor Dreadnought's Infernus
          // incinerators, only granted by a DIFFERENT group's "Achillus dreadspear & 2 Infernus
          // incinerators" choice) never appears in `equipped_with` at all — the copy count only
          // exists in that choice's own name text, so pass it as a fallback source.
          const copies = weaponCopiesPerModel(unit.equipped_with, name, g.requires_choice);
          // Either N independent per-copy groups (Talos/Carnifex), or a single group whose header
          // explicitly swaps just ONE of the N copies ("May replace one Dreadnought close combat
          // weapon" on a model equipped with 2) — both leave the other copies on the datasheet,
          // so the weapon must not vanish after the first swap.
          const singleCopySwap = /\b(one|the other|a)\b/i.test(g.header ?? '');
          // A single group worded "may swap EACH <weapon>" also swaps the copies one at a time —
          // UnitCard reads the same signal to offer N swaps per model (v1.59, GH#81), and the
          // hide-threshold has to agree with it. It did not: an Eldar War Walker carries two
          // Scatter lasers, swapping ONE reached the default threshold of item.size and both
          // vanished from the profile (GH#86). Kept separate from `singleCopySwap` because the
          // wordings mean different things — "each" is every copy individually, "one" is one of
          // them — but they need the same threshold.
          // Checked at the GROUP level (any name in `replaces`, not just this one) because a
          // combo swap like "swap each Telemon caestus with Twin plasma projector" replaces a
          // WHOLE PAIR per action — "each" only sits next to the first name, "Twin plasma
          // projector" has no "2 Twin plasma projector" text of its own to parse a copy count
          // from (it's only implied by trailing "with Twin plasma projector" after "2 Telemon
          // caestus"). Evaluating each name in isolation left the paired weapon on the default
          // item.size threshold, hiding it after only ONE arm swap instead of two (GitHub #106)
          // — UnitCard's own `_perCopyHeader`/`_headerCopies` already work this way for the same
          // reason, this mirrors it so the hide-threshold agrees with what the UI actually let
          // the player pick.
          // "any of the <weapon>" (Ork Mekboy Junka's own .ods wording for its 3 Big shootas) is
          // the same per-copy shape as "each <weapon>" under a different name — the only unit in
          // the game worded this way, added alongside "each" rather than replacing it.
          const perCopySwap = (g.replaces ?? []).some(n => {
            const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`\\b(?:each|any of the)\\s+${esc}`, 'i').test(g.header ?? '');
          });
          const groupCopies = perCopySwap
            ? Math.max(...(g.replaces ?? []).map(n => weaponCopiesPerModel(unit.equipped_with, n, g.requires_choice)))
            : copies;
          // "swap BOTH <weapon>" takes every copy off the model in one action, so the swap is not one-copy-at-a-time even when
          // two groups (a per-N one and an "all remaining models" one, Mounted Pistoleers) replace the same weapon: the weapon is gone
          // once every model took a swap, and the default item.size threshold says exactly that.
          const swapsBoth = /\bboth\b/i.test(g.header ?? '');
          if (groupCopies > 1 && !swapsBoth && ((replaceGroupCountByName.get(name) ?? 0) >= groupCopies || singleCopySwap || perCopySwap)) {
            replacedWeaponThreshold.set(name, item.size * groupCopies);
          }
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
  // Weapons in a `replaces` list that ALSO appear in the selected choice name are net-kept
  // (e.g. "Power glaive & Shuriken pistol" replaces [Diresword, Shuriken pistol] but keeps
  // Shuriken pistol — it appears in both the replaces list and the chosen name). Don't mark
  // these as replaced.
  const keptByChoice = new Set<string>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g?.choices?.length) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (!qty || ci === '__inline') continue;
      const choice = g.choices[parseInt(ci)];
      if (!choice) continue;
      for (const part of choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim())) {
        if (g.replaces?.includes(part)) { keptByChoice.add(part); continue; }
        // A weapon one group swapped away is NOT gone if a DIFFERENT group's selected choice hands
        // it back. A Leman Russ that trades its hull Heavy bolter for a Lascannon and then buys the
        // "two Heavy bolters" sponsons ended up with no Heavy bolter at all: one group said
        // "replaced" and nothing asked whether the player had since bought two more (GH#152). The
        // choice's own multiplier and plural are stripped so "two Heavy bolters" reaches the
        // weapon row "Heavy bolter".
        const bare = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').trim().toLowerCase();
        const hit = unit.weapons.find(w => {
          const b = baseName(w.name).toLowerCase();
          return b === bare || b + 's' === bare;
        });
        if (hit) keptByChoice.add(baseName(hit.name));
      }
    }
  }
  const replacedWeaponNames = new Set<string>();
  for (const [name, qty] of replacedWeaponQty) {
    if (qty >= (replacedWeaponThreshold.get(name) ?? item.size) && !keptByChoice.has(name)) {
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
    if (zeroCountModelWeapons.has(w.name)) return false;
    const owningChoices = optionalWeapons.get(wkey(w.name));
    if (!owningChoices) return true;
    // A weapon that's a default part of equipped_with must always show even if the same weapon
    // name also appears as a swap-upgrade choice (e.g. Ironclad's "Heavy flamer" comes with
    // the Seismic hammer but is also a choice for swapping the Storm bolter — the default copy
    // must not be hidden because the choice copy hasn't been selected).
    if (loadoutNames(unit.equipped_with, baseName(w.name)) && !conditionalGrantWeapons.has(baseName(w.name))) return true;
    return [...owningChoices].some(cn => selectedChoiceNames.has(cn));
  });
}
