/**
 * Purchases, traits and powers that change the profile of weapons already in the table.
 * Split out of resolver.ts without changing a line of logic.
 */
import type { Unit, Weapon } from '../types/data';
import type { RosterEntry } from '../types/army';
import { getActiveVariant } from './points';
import { CHOSEN_WEAPON_GRANT_ITEMS, parseEnhancementDelta, CRUSADE_WEAPON_EFFECTS, EXARCH_POWER_EFFECTS } from './equipMods';
import type { ChosenWeaponEffect } from './equipMods';
import { mergeWeaponAbilities } from './abilityMerge';
import { weaponBaseName } from '../utils/weaponName';
import { markStatMods } from '../lib/markMods';
import type { WeaponGroup, ResolvedProfile } from './resolvedProfile';
import { getBuiltInChampion } from './loadout';


/**
 * Armory items worded "All ranged weapon(s) of the model gain +1 Strength" (optionally capped
 * "…4 or below") — Grey Knights/Inquisition "Psy-ammunition"/"Psybolt ammunition", Tau's
 * "Overdrive Power Systems" (Bork'an Sept relic), Tyranids' "Symbiostorm" (Kronos legacy).
 * Reported for Psy-ammunition (GitHub #92): buying it changed nothing, because the general
 * equipMods stat-delta parser read "+1 Strength" as a bump to the model's own S CHARACTERISTIC —
 * invisible on every weapon here, since none of these units' ranged weapons key their printed S
 * off "U" (user's Strength). The bonus is per-WEAPON, not per-model, so it needs its own pass
 * over the resolved weapon table rather than the shared characteristic-delta path (which now
 * ignores this wording instead — see AURA_PHRASES in equipMods.ts).
 * Melee weapons and non-numeric profiles ("U", "x2", "+2") are left untouched — the sheet says
 * "ranged weapon" and a non-numeric S has nothing for a cap to compare against.
 */
const RANGED_STRENGTH_BOOST_ITEMS: Record<string, number | null> = {
  'Psy-ammunition': 4,
  'Psybolt ammunition': 4,
  'Overdrive Power Systems': null,
  'Symbiostorm': null,
};
export function applyRangedStrengthBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const fromArmory = item.armory.reduce((best: number | null | undefined, a) => {
    if (!(a.itemName in RANGED_STRENGTH_BOOST_ITEMS)) return best;
    const c = RANGED_STRENGTH_BOOST_ITEMS[a.itemName];
    if (best === undefined) return c;
    return c === null || best === null ? null : Math.max(best, c);
  }, undefined);
  // Grey Knights' 7 Psy-ammunition-carrying squads (Strike/Terminator/Ghost Terminator/Paladin/
  // Purifier/Interceptor/Purgator) grant it through the unit's OWN inline option group ("Each
  // model may be equipped with Psy-ammunition for +1 point(s) per model"), not a general Armory
  // purchase — item.armory never holds it for these, only item.optionQty does.
  const fromInlineOption = unit.option_groups.reduce((best: number | null | undefined, g, gi) => {
    const matched = Object.keys(RANGED_STRENGTH_BOOST_ITEMS).find(n => g.header.includes(n));
    if (!matched || !item.optionQty?.[gi]?.['__inline']) return best;
    const c = RANGED_STRENGTH_BOOST_ITEMS[matched];
    if (best === undefined) return c;
    return c === null || best === null ? null : Math.max(best, c);
  }, undefined);
  const cap = fromArmory !== undefined && fromInlineOption !== undefined
    ? (fromArmory === null || fromInlineOption === null ? null : Math.max(fromArmory, fromInlineOption))
    : fromArmory !== undefined ? fromArmory : fromInlineOption;
  if (cap === undefined) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee || !/^\d+$/.test(w.s) || (cap !== null && parseInt(w.s, 10) > cap)) return w;
    return { ...w, s: String(parseInt(w.s, 10) + 1) };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Armory items that boost every weapon in a NAMED FAMILY, rather than every ranged/melee weapon
 * (which applyRangedStrengthBoosts already covers) or one player-chosen weapon (CHOSEN_WEAPON_
 * GRANT_ITEMS). Found via an armory-wide modifier audit (2026-08-31): these were paid for and
 * printed as ability text, but the actual family they modify never got any per-weapon treatment
 * at all, so the bonus was a silent no-op past the points charge — same shape as GH#92.
 * - Adeptus Mechanicus "Enriched rounds": "-1 AP" to weapons carrying the "Rad" ability keyword
 *   (Radium pistol/serpenta/carbine/jezzail, Rad cleanser) — grounded in the .ods, where "Rad" is
 *   a genuine ability tag in the Abilities column, not a name guess.
 * - Imperial Guard / Inquisition "Special energy cells" (worded slightly differently in each
 *   faction's own .ods, hence 2 separate keys): the "laser weapon" family means specifically
 *   Lasgun/Las pistol/Hot-shot lasgun/Hot-shot las pistol/Lasgun array — matched by name PREFIX,
 *   deliberately excluding Lascannon/Multilaser which share the "las" substring but are a
 *   different weapon class entirely in both fluff and this .ods.
 */
const FAMILY_BOOST_ITEMS: Record<string, { match: (w: Weapon) => boolean; apDelta?: number; dDelta?: number; abilities?: string[] }> = {
  'Enriched rounds': { match: w => /\bRad\b/.test(w.abilities ?? ''), apDelta: -1 },
  'Special energy cells (Guard)': { match: w => /^(Lasgun|Las pistol|Hot-shot las)/i.test(w.name), apDelta: -1, dDelta: 1, abilities: ['Overheating'] },
  'Special energy cells (Inquisition)': { match: w => /^(Lasgun|Las pistol|Hot-shot las)/i.test(w.name), dDelta: 1 },
};
// Both factions' "Special energy cells" share one printed name — resolved to the right key by
// which one is actually in this army's own faction armory (findArmoryItem's own p_unit/p_char
// disambiguates the buy, this just needs to know which effect text applies).
export function familyBoostKeyFor(itemName: string, factionArmoryDesc: string | undefined): string | null {
  if (itemName === 'Enriched rounds') return 'Enriched rounds';
  if (itemName !== 'Special energy cells') return null;
  return /overheating/i.test(factionArmoryDesc ?? '') ? 'Special energy cells (Guard)' : 'Special energy cells (Inquisition)';
}
export function applyFamilyBoosts(familyBoostKeys: string[], groups: WeaponGroup[]): WeaponGroup[] {
  const active = familyBoostKeys.map(k => FAMILY_BOOST_ITEMS[k]);
  if (!active.length) return groups;
  const boost = (w: Weapon): Weapon => {
    const matches = active.filter(e => e.match(w));
    if (!matches.length) return w;
    let ap = w.ap, d = w.d, abilities = w.abilities;
    for (const e of matches) {
      if (e.apDelta && /^-?\d+$/.test(ap)) ap = String(parseInt(ap, 10) + e.apDelta);
      if (e.dDelta && /^\d+$/.test(d)) d = String(parseInt(d, 10) + e.dDelta);
      if (e.abilities?.length) {
        const merged = mergeWeaponAbilities(abilities === '-' ? '' : abilities, e.abilities);
        abilities = merged.merged;
      }
    }
    return { ...w, ap, d, abilities };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Ork Kustom Job "Da Booma": "One weapon of the vehicle gains +12\" range and +1 Strength.
 * Vehicle only." The only Kustom Job that names no fixed weapon of its own (see
 * RosterEntry.optionTargetWeapon's doc comment) — the player picks the target from a dropdown
 * next to the choice (UnitCard.tsx), stored there rather than in item.armory since Da Booma is
 * bought via unit.option_groups like every other Kustom Job.
 */
export function applyDaBoomaBoost(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const gi = unit.option_groups.findIndex(g => (g.choices ?? []).some(c => c.name === 'Da Booma'));
  if (gi < 0) return groups;
  const ci = unit.option_groups[gi].choices.findIndex(c => c.name === 'Da Booma');
  if (!((item.optionQty?.[gi]?.[ci] ?? 0) > 0)) return groups;
  const targetName = item.optionTargetWeapon?.[`${gi}-${ci}`];
  if (!targetName) return groups;
  const boost = (w: Weapon): Weapon => {
    if (w.name !== targetName) return w;
    let s = w.s, range = w.range;
    s = addStrength(s, 1);   // same modifier-aware add as every other +1 Strength (GH#134)
    const m = range.match(/^(\d+)"$/);
    if (m) range = `${parseInt(m[1], 10) + 12}"`;
    return { ...w, s, range };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Items/inline options that boost one specific NAMED weapon by text ("All of this model's Squig
 * Launchas receive +1 Strength and -1 AP") rather than the generic "weapon(s) of the model"
 * wording applyRangedStrengthBoosts covers — mirrors NAMED_WEAPON_BOOST_ITEMS in equipMods.ts,
 * which excludes these from the generic model-characteristic stat-delta parse so the two don't
 * double up. Ork "Nitro Squigs" (Warbuggy only): the datasheet's own weapon row is named
 * "Squig launcha" (singular, lowercase) — the item text's plural/capitalized "Squig Launchas" is
 * just descriptive, not a literal weapon name to match against. It's granted through the
 * Warbuggy's own inline "Can get one Kustom job" option group, not a general Armory purchase —
 * same shape as Psy-ammunition's fromInlineOption above, so item.armory never holds it either;
 * checked against unit.option_groups + item.optionQty by matching the choice NAME rather than a
 * hardcoded group/choice index, since those can shift as the sheet changes.
 */
/**
 * Add a Strength delta to a weapon's printed Strength.
 *
 * A melee weapon usually prints a MODIFIER rather than a number — "+2" means two above the
 * wielder's own Strength — and the old test was `/^\d+$/`, which "+2" fails. So every +1 Strength
 * enhancement silently did nothing on exactly the weapons people buy them for: a Skorpekh Lord's
 * melee weapon stayed at +2 with the Tomb World relic applied (GH#134). 103 weapons in five
 * factions alone print Strength this way.
 *
 * "U" is the wielder's own Strength (Core Rules, Strength: "attacks are resolved using the wielder's base
 * Strength value"), and a "+N" profile is that Strength plus N, so "U" with a +1 Strength enhancement is
 * exactly "+1" (TeCrisis, Discord 2026-11-07: a Lord Commissar's S:U melee weapons ignored the Regimental
 * relic). "x2", "D" and "T" are left alone: additive bonuses apply before multiplicative ones, so a
 * "+1" on "x2" cannot be written on the profile, and "D" has no number to add to.
 */
export function addStrength(s: string, delta: number): string {
  if (/^\d+$/.test(s)) return String(parseInt(s, 10) + delta);
  if (/^U$/i.test(s.trim()) && delta > 0) return `+${delta}`;
  const mod = s.match(/^\+(\d+)$/);
  if (mod) return `+${parseInt(mod[1], 10) + delta}`;
  return s;
}

const NAMED_WEAPON_BOOST_ITEMS: Record<string, { weaponName: string; sDelta?: number; apDelta?: number; newType?: string }> = {
  'Nitro Squigs': { weaponName: 'Squig launcha', sDelta: 1, apDelta: -1 },
  // Ork Kustom Jobs — found via an armory-wide modifier audit (2026-08-31): each names one FIXED
  // weapon (no player choice) and rewrites its `type` field's shot count wholesale, e.g. "This
  // model's Kustom mega-blasta changes its type to 'Assault 2'." A flat SET, not a delta — the
  // weapon's base type is unrelated to the new one (Mek speshul: Assault 9 → 14).
  'Enhanced Runt-Sucker': { weaponName: 'Junka Shokk Attack Gun', newType: 'Assault 2' },
  'Souped-up Speshul': { weaponName: 'Mek speshul', newType: 'Assault 14' },
};
/**
 * CORE RULES 1.264, Modifying Profile Values -> Modifying Strength:
 *   "If a model's Strength value changes due to abilities, wargear or other means, it will gain a
 *    temporary minimum AT value when attacking in melee, unless it is already better or equal.
 *    If a model's Strength is 7 or higher, all melee attacks have AT(1), unless it is already
 *    better."
 *
 * The two sentences are one rule, and the author confirmed how to read it (Unwise, 2026-09-19,
 * answering our question): "any weapon that has Strength 7 gains AT(1) if it doesn't have any AT
 * already. This typically happens for melee units with abilities that increase their strength. For
 * example, a Carnifex (S6) ... if [it] gains 1 strength from somewhere (for example, the toxin sacs
 * biomorph) its weapon profile for Monstrous Scything Talons becomes ... AT(1), Extra Attack(1)
 * because its Strength is now 7 with that weapon profile. This also applies to ranged weapons, but
 * it's rarer."
 *
 * So the threshold is the WEAPON's effective Strength, not the model's printed one, and it has to
 * be read AFTER modifiers -- which is exactly the case the first version of this could not see.
 * A weapon writes its Strength as "U" (the model's current value), "+x" (added to it), "x2"
 * (doubled) or a flat number.
 *
 * CORRECTED 2026-10-23: the 2026-09-19 reading above ("this also applies to ranged weapons") was wrong, and the author said so
 * when a Night Scythe's Tesla destructor showed an AT(1) the sheet does not have: "it was always melee only; ranged weapons
 * never gain automatic AT. I usually put AT on them if they have enough S, though. Some weapons don't have AT on purpose."
 * The document says "melee" in both sentences, and now so does the code (see the type check below).
 */
export function applyStrengthSevenAT(
  unit: Unit,
  profile: ResolvedProfile,
  groups: WeaponGroup[],
): WeaponGroup[] {
  // The model's CURRENT Strength: printed value plus every source the card already applies.
  const base = parseInt(String((unit.models?.[0]?.stats as Record<string, string>)?.S ?? ''), 10);
  if (!Number.isFinite(base)) return groups;
  let modelS = base;
  for (const m of markStatMods(profile.statModMark, unit)) if (m.stat === 'S') modelS += m.delta;
  for (const m of profile.traitStatMods ?? []) if (m.stat === 'S') modelS += m.delta;
  for (const m of profile.optionStatMods ?? []) if (m.stat === 'S') modelS += m.delta;
  modelS += profile.equipMods?.statDeltas?.S ?? 0;
  modelS += profile.traitEquipMods?.statDeltas?.S ?? 0;

  /** A weapon's effective Strength, in the four shapes a profile writes it. */
  const weaponStrength = (raw: string): number | null => {
    const v = String(raw ?? '').trim();
    if (/^U$/i.test(v)) return modelS;
    const plus = v.match(/^\+(\d+)$/);
    if (plus) return modelS + parseInt(plus[1], 10);
    const times = v.match(/^x(\d+)$/i);
    if (times) return modelS * parseInt(times[1], 10);
    const flat = v.match(/^(\d+)$/);
    return flat ? parseInt(flat[1], 10) : null;   // "D" and anything else: not a number
  };

  return groups.map(g => ({
    ...g,
    weapons: g.weapons.map(w => {
      // "unless it is already better" -- AT(1) is the weakest AT there is, so ANY stated AT wins.
      if (/\bAT\(\d+\)/i.test(String(w.abilities ?? ''))) return w;
      // Core Rules, Strength: "If the model's (modified) Strength is 7 or higher, its MELEE attacks automatically gain AT(1)".
      // Ranged weapons are left alone (a Tesla destructor at Strength 7 does not gain it; Night Scythe / Doom Scythe report, 2026-10-23).
      if (!/melee/i.test(String(w.type ?? ''))) return w;
      const s = weaponStrength(w.s as string);
      if (s === null || s < 7) return w;
      const had = String(w.abilities ?? '').trim();
      const abilities = !had || had === '-' ? 'AT(1)' : `AT(1), ${had}`;
      return { ...w, abilities };
    }),
  }));
}

/**
 * Legion of the Damned supplement, special rule "Flaming Vengeance" (ods-verbatim): "All melee and ranged attacks
 * made by units from this codex gain cumulative -1 AP and +1 AT." The supplement's units are the roster entries
 * whose factionSource is the supplement; AP "-" counts as 0, and an AT(x) the weapon already has becomes AT(x+1).
 */
export function applyFlamingVengeance(item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  if (item.factionSource !== 'legion_of_the_damned') return groups;
  const bump = (w: Weapon): Weapon => {
    const ap = String(w.ap ?? '').trim();
    const apNum = ap === '-' || ap === '' ? 0 : parseInt(ap, 10);
    const newAp = Number.isFinite(apNum) ? String(apNum - 1) : w.ap;
    const had = String(w.abilities ?? '').trim();
    const at = had.match(/\bAT\((\d+)\)/i);
    const abilities = at
      ? had.replace(/\bAT\((\d+)\)/i, `AT(${parseInt(at[1], 10) + 1})`)
      : (!had || had === '-' ? 'AT(1)' : `AT(1), ${had}`);
    return { ...w, ap: newAp, abilities };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(bump) }));
}

export function applyNamedWeaponBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const active = Object.keys(NAMED_WEAPON_BOOST_ITEMS).filter(name => {
    if (item.armory.some(a => a.itemName === name)) return true;
    return unit.option_groups.some((g, gi) => {
      const ci = (g.choices ?? []).findIndex(c => c.name === name);
      return ci >= 0 && (item.optionQty?.[gi]?.[ci] ?? 0) > 0;
    });
  });
  if (!active.length) return groups;
  const boosts = active.map(name => NAMED_WEAPON_BOOST_ITEMS[name]);
  const boost = (w: Weapon): Weapon => {
    const match = boosts.find(b => b.weaponName.toLowerCase() === w.name.toLowerCase());
    if (!match) return w;
    const s = match.sDelta ? addStrength(w.s, match.sDelta) : w.s;
    const ap = match.apDelta && /^-?\d+$/.test(w.ap) ? String(parseInt(w.ap, 10) + match.apDelta) : w.ap;
    const type = match.newType ?? w.type;
    return { ...w, s, ap, type };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Is a named option-group choice currently selected on this unit — checked against
 * `unit.option_groups` + `item.optionQty` by matching the choice NAME (not a hardcoded group/
 * choice index, since those can shift as the sheet changes), OR against `item.armory` by item
 * name. Tyranid Biomorphs used to be bought only the first way; ki-tyranid-biomorph-shared-
 * armory-01 moved them to a shared Armory list, and this function silently stopped matching them
 * (Discord: Pathogenesis' own +3" range boost, and Infrasonic Roar's Basic/Advanced Bioform
 * tier below, both went dead the same day the option_groups block was deleted) until this second
 * check was added.
 */
export function isNamedChoiceActive(unit: Unit, item: RosterEntry, choiceName: string): boolean {
  if (item.armory.some(a => a.itemName === choiceName)) return true;
  return unit.option_groups.some((g, gi) => {
    const ci = (g.choices ?? []).findIndex(c => c.name === choiceName);
    return ci >= 0 && (item.optionQty?.[gi]?.[ci] ?? 0) > 0;
  });
}

/**
 * Is a named piece of WARGEAR on this unit right now? Broader than `isNamedChoiceActive`, because
 * the same item is written three different ways across the codices and all three have to work:
 *
 *   1. a paid choice named after it      — Hearthkyn Skyriggers / Warriors, Hernkyn Pioneers
 *   2. an inline group that names it in the HEADER, with no choices at all and a tick-box
 *      ("1 Voidscarred may be equipped with a Faolchu for +10 points.")
 *   3. DEFAULT equipment that a "Can replace the X" group can take away — the Hekaton Land
 *      Fortress starts with its Pan spectral scanner and only loses it if that group is used
 */
function isNamedWargearActive(unit: Unit, item: RosterEntry, name: string): boolean {
  if (isNamedChoiceActive(unit, item, name)) return true;
  // Accent-folded throughout: the Eldar item is spelled "Faolchú" in the headers and the ability
  // line, and a plain toLowerCase() comparison against "Faolchu" silently matches nothing.
  const lower = accentFold(name);
  const has = (s: string | undefined) => accentFold(s ?? '').includes(lower);
  // (2) inline tick-box on a group whose header names the item
  const inlineOn = unit.option_groups.some((g, gi) =>
    !(g.choices ?? []).length
    && has(g.header)
    && (item.optionQty?.[gi]?.['__inline'] ?? 0) > 0);
  if (inlineOn) return true;
  // (3) default equipment, unless a replace-group has actually been used to swap it out
  if (!has(unit.equipped_with)) return false;
  const replaced = unit.option_groups.some((g, gi) =>
    /\b(?:can|may)\s+replace\b/i.test(g.header ?? '')
    && has(g.header)
    && Object.entries(item.optionQty?.[gi] ?? {}).some(([, q]) => (q ?? 0) > 0));
  return !replaced;
}

/** Lower-cased and stripped of diacritics, so "Faolchú" and "Faolchu" are the same string. */
const accentFold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Wargear whose ability line reads "All weapons of the unit gain <Ability>" — the ability goes on
 * every weapon row, not just into the ability list. Only the item NAME is listed here; WHAT it
 * grants is read from that unit's own ability text (see the doc on the loop that uses this), so a
 * datasheet the author has not updated yet keeps granting exactly what it prints.
 */
const ALL_WEAPONS_WARGEAR: readonly string[] = [
  'Pan spectral scanner',   // Leagues of Votann - Skyriggers, Warriors, Hernkyn Pioneers, Hekaton
  'Faolchu',                // Eldar - Corsair Voidscarred (matched accent-insensitively below)
];

/** "Sunder(1)", "Deadly(5+)" - a parameterised rules ability, which plain prose never looks like. */
const ABILITY_TOKEN = /gain\s*["'\u201c]?([A-Z][A-Za-z' -]*\(\s*\d+\+?\s*\))/;

/**
 * For each piece of ALL_WEAPONS_WARGEAR the unit actually has, the ability its OWN datasheet says
 * it grants — or nothing, when that datasheet still carries the older hand-written wording.
 */
export function allWeaponsWargearGrants(unit: Unit, item: RosterEntry): string[] {
  const out: string[] = [];
  for (const name of ALL_WEAPONS_WARGEAR) {
    const line = (unit.abilities ?? []).find(a => accentFold(a).startsWith(accentFold(name) + ':'));
    if (!line) continue;
    const ability = line.match(ABILITY_TOKEN)?.[1];
    if (!ability) continue;                       // still on the old prose - grants nothing yet
    if (!isNamedWargearActive(unit, item, name)) continue;
    out.push(ability);
  }
  return out;
}

/**
 * Per-unit options (Tyranid Biomorphs, Ork Kustom Jobs) worded "the unit gains 'X' for all
 * ranged/melee attacks/weapons" — the ability-text half (injected into weaponTraitMap earlier in
 * resolveUnitProfile, right after the per-target Armory-item ability loop). See
 * BIOMORPH_ALL_RANGED_RANGE_BOOSTS below for the numeric-delta sibling (Pathogenesis's own
 * "+3\" to all ranged weapons") — Zzapkrumpaz has no numeric equivalent, ability-only.
 */
/**
 * Read "the unit gains the \"X\" ability for all melee/ranged attacks" out of an upgrade's own
 * codex text, so a grant does not need to be registered by hand to reach the weapon rows.
 *
 * Deliberately strict in two places, both of them load-bearing:
 *
 *  - THE SUBJECT must be the unit or the model. "The target gains ..." is a psychic power buffing
 *    another unit, and there are three of those.
 *  - THE SCOPE must be attacks or weapons. "Favoured Enemy(everything) ... for itself and any
 *    friendly unit in the same melee combat" mentions melee and grants nothing to a weapon; seven
 *    Tyranid datasheets carry it.
 *
 * Anything it does not recognise falls through to PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS,
 * which is the place for oddly worded one-offs (Infrasonic Roar reads the unit's bioform;
 * Monstrous Visages puts two different abilities in one sentence).
 */
export function parseWeaponAbilityGrant(text: string): { ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' } | null {
  let m = text.match(/\b(?:the|this) (?:unit|model)\b[^.]*?\bgains? the ["“]([^"”]+)["”] abilit(?:y|ies) for (?:all )?(?:(melee|ranged)(?:\s+(?:or|and)\s+(melee|ranged))?\s+)?(attacks|weapons)\b/i);
  if (m) {
    const first = m[2]?.toLowerCase() as 'melee' | 'ranged' | undefined;
    if (!first) return { ability: m[1], scope: 'all' };
    return { ability: m[1], scope: m[3] ? 'both' : first };
  }
  // Issue #287 -- Daemonic Venom was not being granted to the weapons due to different wording of the ability description
  m = text.match(/\b(?:all )?(?:(melee|ranged)(?:\s+(?:or|and)\s+(melee|ranged))?\s+)?(attacks|weapons) of \b(?:the|this) (?:unit|model)\b[^.]*?\bgains? (\bthe )*["“]([^"”]+)["”]( \babilit(?:y|ies)\b)*/i);
  if (!m) return null;

  const first = m[1]?.toLowerCase() as 'melee' | 'ranged' | undefined;
  if (!first) return { ability: m[5], scope: 'all' };
  return { ability: m[5], scope: m[2] ? 'both' : first };
}

/**
 * What one datasheet option sentence gives the model's WEAPONS, for the wordings parseWeaponAbilityGrant does not read:
 *   "Melee attacks gain the \"Tank hunter\" ability."            (Lord Discordant Technovirus-Injector)
 *   "All ranged weapons equipped by this vehicle gain the ..."    (Corvus Blackstar Auspex array)
 *   "The model gains the \"Parry\" ability and additionally the \"Gruesome\" ability for all melee weapons."  (Chosen Monstrous Visages;
 *        the first ability belongs to the model and is already shown, only the second one goes on the weapons)
 *   "The model and its attached unit gain \"Deflagrate(5+)\" for all melee attacks."  (T'au Flesh Shaper)
 * A sentence that opens with a condition ("When resolving a Stand & Shoot Order, ...") is not always true and is left alone.
 */
export function parseOptionLineGrants(text: string): Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> {
  const t = text.trim();
  if (/^(?:when|if|during|once|at the)\b/i.test(t)) return [];
  const plain = parseWeaponAbilityGrant(t);
  if (plain) return [plain];
  let m = t.match(/\bthe ["“][^"”]+["”] abilit(?:y|ies) and additionally the ["“]([^"”]+)["”] abilit(?:y|ies) for (?:all )?(melee|ranged) (?:attacks|weapons)/i);
  if (m) return [{ ability: m[1], scope: m[2].toLowerCase() as 'melee' | 'ranged' }];
  m = t.match(/^the (?:model|unit)(?: and its attached unit)? gains? ["“]([^"”]+)["”] for (?:all )?(melee|ranged) (?:attacks|weapons)/i);
  if (m) return [{ ability: m[1], scope: m[2].toLowerCase() as 'melee' | 'ranged' }];
  m = t.match(/^(?:all )?(melee|ranged) (?:attacks|weapons)[^.]*?\bgain (?:the )?["“]([^"”]+)["”]/i);
  if (m) return [{ ability: m[2], scope: m[1].toLowerCase() as 'melee' | 'ranged' }];
  return [];
}

export const PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS: Record<string, {
  ability: string;
  scope: 'ranged' | 'melee';
  /** Value used instead when the unit is a Basic Bioform — see Infrasonic Roar. */
  basicBioform?: string;
  /** Weapon rows that look like melee ('-' range) but are not attacks the grant should touch. */
  excludeWeapons?: string[];
}> = {
  // Codex 2026-09 gives this one TWO values: "All ranged weapons in the unit gain the
  // \"Suppression(3)\" ability against targets within 12\". Basic Bioforms only gain
  // \"Suppression(2)\"." It is the only grant in the game that reads the unit's bioform.
  'Infrasonic Roar': { ability: 'Suppression(3)', scope: 'ranged', basicBioform: 'Suppression(2)' },
  'Zzapkrumpaz': { ability: 'Deadly(6+)', scope: 'melee' },
  // Necron Canoptek Scarabs, October 2026: "Melee attacks gain the Poison(2+) and Rending(5+) abilities."
  // Two abilities in one sentence, which parseWeaponAbilityGrant cannot read.
  'Flensing Scarabs': { ability: 'Poison(2+), Rending(5+)', scope: 'melee', excludeWeapons: ['Scarab explosion'] },
};

/**
 * Tyranid Biomorphs worded "the unit adds +N\" to all of its ranged weapons" — Pathogenesis is
 * the only one with this exact numeric shape (Discord: "pathogenesis should add 3\" to all
 * weapons" — the .ods itself says "ranged weapons" specifically, not literally all). Detected via
 * isNamedChoiceActive (item.armory since ki-tyranid-biomorph-shared-armory-01, unit.option_groups
 * before it), same gap class as GH#92 (Psy-ammunition): the ability text was already stored and
 * paid for, but the weapon's own Range column never reflected it. Mirrors
 * applyExarchAllWeaponsRangeBoost's shape (a flat delta applied to every non-melee weapon with a
 * numeric range), driven by a named biomorph choice instead of an Exarch Power.
 */
const BIOMORPH_ALL_RANGED_RANGE_BOOSTS: Record<string, number> = {
  'Pathogenesis': 3,
};
/** Army traits that lengthen every ranged weapon ("The unit's weapons increase their range by 3\"", Necron Solar Fury). */
export function applyTraitRangeBoost(delta: number | undefined, byName: Array<{ name: RegExp; delta: number }> | undefined, groups: WeaponGroup[]): WeaponGroup[] {
  if (!delta && !byName?.length) return groups;
  const boost = (w: Weapon): Weapon => {
    if (w.range === '-' || /^melee/i.test(w.type ?? '')) return w;
    const m = (w.range ?? '').match(/^(\d+(?:\.\d+)?)"$/);
    if (!m) return w;
    // The weapon's own name: a multi-profile row is "Flamer - Mode" or "Flamer (Mode)", the name before the mode is what the trait names.
    const base = (w.name ?? '').replace(/[ᴀ-ᶿ⁰-ⁿ]+/g, '').split(/\s+-\s+|\s+\(/)[0].trim();
    const own = (byName ?? []).filter(b => b.name.test(base)).reduce((n, b) => n + b.delta, 0);
    const total = parseFloat(m[1]) + (delta ?? 0) + own;
    return total === parseFloat(m[1]) ? w : { ...w, range: `${Number.isInteger(total) ? total : total.toFixed(1)}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

export function applyBiomorphRangeBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const delta = Object.entries(BIOMORPH_ALL_RANGED_RANGE_BOOSTS)
    .reduce((sum, [name, d]) => sum + (isNamedChoiceActive(unit, item, name) ? d : 0), 0);
  if (!delta) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee) return w;
    const m = (w.range ?? '').match(/^(\d+)"$/);
    if (!m) return w;
    return { ...w, range: `${parseInt(m[1], 10) + delta}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Numeric stat deltas (Strength/AP/Damage/Range) from a chosen-weapon Armory item. Three sources:
 * (1) CHOSEN_WEAPON_GRANT_ITEMS — Relic blade, Holy weapon, Cursed blade (+1 Damage), Maelstrom/
 *     Reaver Weapon (+1 Strength), the numeric half of Fire blade (-2 AP) and Sorrow blade (+1
 *     Strength).
 * (2) The ~18 enumerable-choice relics (Relic of the Chapter, Chaos artefact, ...) — the player's
 *     own `chosenPower` ("+6\" Range" / "+1 Strength" / "-1 AP" / "+1 AT") parsed via
 *     parseEnhancementDelta. AT isn't handled here — it lives in the weapon's abilities text
 *     ("AT(2)"), applied earlier in resolveUnitProfile via weaponTraitMap instead.
 * (3) Crusade weapon's "Solarite" enhancement — sets Strength to x3, but only if the weapon's
 *     CURRENT Strength is already "x2" (its own text: "Only for weapons that have a x2 for their
 *     Strength value").
 * The ABILITY-text half of all of these is applied earlier via weaponTraitMap in
 * resolveUnitProfile — this only handles a weapon's own S/AP/D/Range columns, which that map
 * can't carry. Mirrors applyNamedWeaponBoosts's shape, driven by the player's own chosen
 * `targetWeapon` instead of a single hardcoded weapon name.
 */
export function applyChosenWeaponStatBoosts(unit: Unit, item: RosterEntry, profile: ResolvedProfile, groups: WeaponGroup[]): WeaponGroup[] {
  const effectFor = (a: (typeof item.armory)[number]): ChosenWeaponEffect | null => {
    const fixed = CHOSEN_WEAPON_GRANT_ITEMS[a.itemName];
    if (fixed) return fixed;
    if (!a.chosenPower) return null;
    if (a.itemName === 'Crusade weapon') return CRUSADE_WEAPON_EFFECTS[a.chosenPower] ?? null;
    // Not "Crusade weapon" and not in the fixed table — the only OTHER thing `chosenPower` means
    // is one of the 4 "+6\" Range / +1 Strength / -1 AP / +1 AT" enumerable enhancements (Eldar's
    // "Paragon of war" also sets chosenPower, to an Exarch Power name, but none of those start
    // with a digit, so parseEnhancementDelta's regexes simply find nothing and this safely no-ops).
    const { rangeDelta, sDelta, apDelta } = parseEnhancementDelta(a.chosenPower);
    return (rangeDelta || sDelta || apDelta) ? { rangeDelta, sDelta, apDelta } : null;
  };
  const boosts = item.armory
    // CSM Daemon Weapons (Dark/Wrathful) are targeted+numeric exactly like an equipment item, just
    // filed under `section: 'daemon_weapons'` instead — excluding that section here silently
    // dropped their own +N Strength (found via an armory-wide modifier audit: the ability-text
    // half of daemon weapons already applies via weaponTraitMap above, but numeric deltas never
    // had anywhere to go).
    .filter(a => (a.section === 'equipment' || a.section === 'daemon_weapons') && a.targetWeapon)
    .map(a => { const effect = effectFor(a); return effect && { targetWeapon: a.targetWeapon!, effect, champion: (profile.championBoostSelIds ?? []).includes(a.id), key: a.itemName + '|' + (a.chosenPower ?? '') }; })
    .filter((b): b is { targetWeapon: string; effect: ChosenWeaponEffect; champion: boolean; key: string } =>
      !!b && (!!b.effect.sDelta || !!b.effect.apDelta || !!b.effect.dDelta || !!b.effect.rangeDelta || !!b.effect.shotsDelta || !!b.effect.solariteX2ToX3));
  if (!boosts.length) return groups;
  const boostWith = (list: typeof boosts) => (w: Weapon): Weapon => {
    // Match by BASE name. A weapon with several firing modes is stored as one entry per mode,
    // and the picker lists each of them, so choosing "Plasma cannon (Standard)" used to boost
    // that profile alone and leave "(Overheating)" -- the one you actually shoot with --
    // untouched. It is one physical weapon: an enhancement applies to all of its profiles.
    // (GH#115: a Leman Russ Tank Commander's Regimental artefact appeared to do nothing.)
    // One copy of an item per model: two Mekboyz who each bought More Dakka! for their Tellyport blasta have a +2 on EACH blasta, not +4 on both
    // (Birdy, Discord). The same item reaching the same weapon more than once is the several models that bought it, so it counts once.
    const matches = list.filter(b => weaponBaseName(b.targetWeapon) === weaponBaseName(w.name))
      .filter((b, i, all) => all.findIndex(o => o.key === b.key) === i);
    if (!matches.length) return w;
    let s = w.s, ap = w.ap, d = w.d, range = w.range, type = w.type;
    for (const { effect } of matches) {
      if (effect.sDelta) s = addStrength(s, effect.sDelta);
      if (effect.apDelta && /^-?\d+$/.test(ap)) ap = String(parseInt(ap, 10) + effect.apDelta);
      if (effect.dDelta && /^\d+$/.test(d)) d = String(parseInt(d, 10) + effect.dDelta);
      if (effect.rangeDelta) {
        const m = range.match(/^(\d+)"$/);
        if (m) range = `${parseInt(m[1], 10) + effect.rangeDelta}"`;
      }
      if (effect.shotsDelta) {
        const m = type.match(/^(.+?)\s+(\d+)$/);
        if (m) type = `${m[1]} ${parseInt(m[2], 10) + effect.shotsDelta}`;
      }
      if (effect.solariteX2ToX3 && s === 'x2') s = 'x3';
    }
    return { ...w, s, ap, d, range, type };
  };
  const everyone = boostWith(boosts.filter(b => !b.champion));
  const mine = boosts.filter(b => b.champion);
  let out = groups.map(g => ({ ...g, weapons: g.weapons.map(everyone) }));
  if (!mine.length) return out;
  // What the Champion/Sergeant bought changes HIS copy of the weapon only. His own group takes it; a squad that folds him into
  // the common row gets a one-model row of his own, and the common row loses one model.
  const champName = (profile.variantActive && profile.variant ? profile.variant : getBuiltInChampion(unit))?.name;
  if (!champName) return out;
  const champBoost = boostWith(mine);
  const isHis = (g: WeaponGroup) => (g.label ?? '').toLowerCase() === champName.toLowerCase();
  if (out.some(isHis)) return out.map(g => isHis(g) ? { ...g, weapons: g.weapons.map(champBoost) } : g);
  const targets = new Set(mine.map(b => weaponBaseName(b.targetWeapon)));
  const at = out.findIndex(g => g.weapons.some(w => targets.has(weaponBaseName(w.name))));
  if (at < 0) return out;
  const base = out[at];
  if (base.count === 1) return out.map((g, i) => i === at ? { ...g, weapons: g.weapons.map(champBoost) } : g);
  const dec = (n: number | undefined) => (n && n > 1 ? n - 1 : n);
  const rest: WeaponGroup = { ...base, count: base.count != null ? base.count - 1 : null,
    ...(base.countOverrides ? { countOverrides: new Map([...base.countOverrides].map(([k, v]) => [k, dec(v) ?? v] as [string, number])) } : {}) };
  const his: WeaponGroup = { label: champName, count: 1, weapons: base.weapons.map(champBoost), traitMap: base.traitMap };
  out = [...out.slice(0, at), rest, his, ...out.slice(at + 1)];
  return out;
}

/**
 * Names of every Exarch Power currently active on this model, from BOTH purchase paths: Eldar
 * "Paragon of war" (Armory, `chosenPower`) and the 10 Aspect Warrior units' own native "The
 * Exarch can gain one Exarch Power" option group (Dire Avengers, Fire Dragons, Howling Banshees,
 * Shadow Spectres, Striking Scorpions, Shining Spears, Swooping Hawks, Warp Spiders, Crimson
 * Hunter, Dark Reapers). The native choices are bare {name, points} with no `effect` field, so
 * the chosen choice's own NAME is the only signal; matching it against EXARCH_POWER_EFFECTS's
 * keys is safe since no other option choice in the game happens to share one of these 16 names.
 */
export function getActiveExarchPowers(unit: Unit, item: RosterEntry): string[] {
  const powers: string[] = [];
  for (const sel of item.armory) {
    if (sel.itemName === 'Paragon of war' && sel.chosenPower) powers.push(...sel.chosenPower.split(' + ').filter(Boolean));  // Eldar 1.13: two powers, "A + B"
    else if (sel.itemName === 'Orders of the Hekatonystika' && sel.chosenPower) powers.push(sel.chosenPower);   // HH: a single selection
  }
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choiceName = g.choices[parseInt(ci)]?.name;
      if (choiceName && EXARCH_POWER_EFFECTS[choiceName]) powers.push(choiceName);
    }
  }
  return powers;
}

/**
 * Eldar Exarch Power "Reaper's reach": "+6\" range" to every ranged weapon of the model — the
 * only Exarch Power with a numeric (non-ability-text) blanket effect, see EXARCH_POWER_EFFECTS.
 * A separate small function rather than folding into applyChosenWeaponStatBoosts because that one
 * is keyed by a player-CHOSEN single `targetWeapon`; this applies to every ranged weapon at once,
 * with no weapon-target picker involved at all (neither purchase path needs one — Exarch Powers
 * grant to the model, not to a per-weapon bonus).
 */
export function applyExarchAllWeaponsRangeBoost(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  // One model of a squad: the +6" is the Exarch's, shown as his ability (see resolveBase), not added to every weapon of the squad.
  const totalModelsHere = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 1), 0);
  const exarchAloneHere = !!getActiveVariant(item, unit) && totalModelsHere > 1;
  const activePowers = getActiveExarchPowers(unit, item).filter(p => !exarchAloneHere || p === "Reaper's reach");   // that one is "of the model and its attached unit"
  const delta = activePowers.reduce((sum, p) => sum + (EXARCH_POWER_EFFECTS[p]?.allWeapons?.rangeDelta ?? 0), 0);
  if (!delta) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee) return w;
    const m = (w.range ?? '').match(/^(\d+)"$/);
    if (!m) return w;
    return { ...w, range: `${parseInt(m[1], 10) + delta}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}
