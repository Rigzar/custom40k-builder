/**
 * What an archetype says about the units of its own codex: which may be in, which HQ it needs, the Mark they carry. Part of the rules of one
 * detachment (detachmentRules.ts): what the archetype brings from another codex answers to its own rules, never to these lists (GH#353).
 */
import type { ArmyState, RosterEntry } from '../../types/army';
import type { FactionData } from '../../types/data';
import type { ArchetypeRule } from '../archetypes/base';
import type { ValidationItem } from '../validators';
import type { t } from '../../i18n';
import { cleanArchetypeName, getEffectiveSlotFor } from '../archetypes';
import { codexFor } from '../detachment';
import { resolveUnit } from '../points';
import { findArmoryItem } from '../loadout';
import { movementBlockReason } from '../transportGate';
import { ASSASSIN_NAMES } from '../slotUsage';
import { allMarksOf } from '../marks';

type Key = Parameters<typeof t>[1];
type Translate = (key: Key, vars?: Record<string, string | number>) => string;

export function validateArchetypeComposition(rule: ArchetypeRule, state: ArmyState, data: FactionData, T: Translate, items: ValidationItem[]): void {
  const units = state.army.filter(i => !i.factionSource);
  const archetype = cleanArchetypeName(state.archetype ?? '');
  const say = (key: Key, vars: Record<string, string | number>) => items.push({ type: 'error', text: T(key, { archetype, ...vars }) });
  const isHq = (item: RosterEntry) => getEffectiveSlotFor(item, rule) === 'HQ';
  const named = (item: RosterEntry, name: string) => item.unitName.toLowerCase().includes(name.toLowerCase());

  /** Bought in the Armory or chosen on the datasheet. */
  const hasUpgrade = (item: RosterEntry, name: string) => item.armory.some(a => a.itemName === name)
    || !!resolveUnit(item, data)?.option_groups.some((g, gi) => g.choices.some((c, ci) => c.name === name && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));

  for (const item of units) {
    const u = resolveUnit(item, data);
    if (rule.bannedUnits.includes(item.unitName) || rule.bannedKeywords?.some(k => (u?.keywords ?? []).includes(k))) say('valArchetypeUnitNotAllowed', { unit: item.unitName });
    // "No other Troop units may be selected" (Necrons Obeisance Phalanx). The catalogue leaves them out, but the archetype can be switched after the
    // army is built. Read off the PRINTED slot so a remap cannot hide it.
    if (rule.banOtherTroops && u?.slot === 'Troops' && !rule.troopsRemap.includes(item.unitName)) say('valArchetypeUnitNotAllowed', { unit: item.unitName });
  }

  // Only some units allowed (Krumpa Kompany, Tempestus Scions), or none at all of this codex (Legion of the Damned)
  if (rule.allowedUnitsOnly.length > 0 || rule.closedPrimaryRoster) {
    const byItem = (item: RosterEntry) => !!rule.allowedWithItem && item.armory.some(a => a.itemName === rule.allowedWithItem) && !resolveUnit(item, data)?.is_vehicle;
    for (const item of units) if (rule.closedPrimaryRoster || (!rule.allowedUnitsOnly.includes(item.unitName) && !byItem(item))) {
      if (rule.allowedWithItem) say('valArchetypeAllowedWithItem', { unit: item.unitName, item: rule.allowedWithItem });
      else say('valArchetypeNotInAllowedList', { unit: item.unitName });
    }
  }

  // "1x Captain Dreadnought or 1x Lieutenant" (1st Company)
  for (const { units: names, max } of rule.unitCaps ?? []) {
    const n = units.filter(i => names.includes(i.unitName)).length;
    if (n > max) say('valArchetypeUnitCap', { units: names.join(' / '), max, n });
  }

  // "HQ models must gain their "once per army" upgrade, if possible" (1st Company)
  if (rule.hqMustUpgrade) {
    for (const item of units.filter(isHq)) {
      const groups = resolveUnit(item, data)?.option_groups ?? [];
      const gi = groups.findIndex(g => !!g.variant_link && /^One .+ per army (?:can|may) be upgraded to/i.test(g.header));
      if (gi >= 0 && !item.optionQty?.[gi]?.['__inline']) say('valArchetypeMustUpgrade', { unit: item.unitName, upgrade: groups[gi].variant_link! });
    }
  }

  // Slots left out (War Hawks: no Heavy Support)
  for (const item of units) if (rule.bannedSlots.includes(item.slot)) say('valArchetypeSlotNotAllowed', { slot: item.slot, unit: item.unitName });

  // How a unit moves: too slow without a transport (The Swift Blade), too fast (Artillery Company), only what flies or rides (Skyhunter Phalanx)
  for (const item of units) {
    const u = resolveUnit(item, data);
    if (u && movementBlockReason(u, rule, codexFor(item, state.alliedFaction, data))) say('valArchetypeMovement', { unit: item.unitName });
  }

  // The HQs it must have (The First Curse: a Patriarch; The Heroes Path: a Shadowseer, a Death Jester and a Solitaire)
  for (const oneOf of rule.requiresHqUnits ?? []) if (!units.some(i => isHq(i) && oneOf.includes(i.unitName))) say('valArchetypeRequiresHqUnit', { hqUnit: oneOf.join(' / ') });

  // Wargear a unit may only be taken with (Destroyer Cult: Crypteks with a Skorpekh body)
  for (const { item: gear, units: names } of rule.requiresItems ?? []) {
    for (const item of units) if (names.includes(item.unitName) && !hasUpgrade(item, gear)) say('valArchetypeRequiresItem', { unit: item.unitName, item: gear });
  }

  // One Assassin, and only that one (LIIVI)
  if (rule.grantsAssassin) {
    const taken = state.army.filter(i => i.factionSource === 'assassins' && ASSASSIN_NAMES.includes(i.unitName));
    if (taken.length > 1) say('valArchetypeOneAssassin', { unit: rule.grantsAssassin });
  }

  // ... or an HQ with one upgrade, chosen on the datasheet (Cybernetica Cohort: a Datasmith) or bought in the Armory (Stealth Cadre: XV22 Stalker battlesuit)
  if (rule.requiresHqUpgrade) {
    const { unitNameContains, choiceName } = rule.requiresHqUpgrade;
    if (!units.some(item => isHq(item) && named(item, unitNameContains) && hasUpgrade(item, choiceName))) say('valArchetypeRequiresHqUpgrade', { hqUnit: unitNameContains, upgrade: choiceName });
  }

  // The unit it lifts to HQ, when the sheet says the army must take it (Megafauna: a Carnifex with Regeneration(1); Subterranean Assault: a Trygon Prime)
  if (rule.hqPromotion?.required && units.length > 0) {
    const { unitNameContains, requiresChoice } = rule.hqPromotion;
    if (!units.some(item => isHq(item) && named(item, unitNameContains) && (!requiresChoice || hasUpgrade(item, requiresChoice)))) {
      say('valArchetypeRequiresHqUpgrade', { hqUnit: unitNameContains, upgrade: requiresChoice ?? 'HQ' });
    }
  }

  // "All units in the army must be given at least one Veteran ability" (Legionnaire Warband, Veteran Company). A unit that cannot take one stays out,
  // unless the archetype gives them to everyone. A Mark of Chaos is not one of them.
  if (rule.requireVetAbilities) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      if (!u) continue;
      if (!u.has_veteran_abilities && !rule.grantVetAbilitiesToAll) say('valArchetypeNoVetAbilities', { unit: item.unitName });
      else if (!item.armory.some(a => findArmoryItem(data, a, u.is_vehicle)?.category === 'veteran')) say('valWarbandVet', { unit: item.unitName });
    }
  }

  // "All Exarchs must gain two Exarch powers" (Exemplars of the Shrines)
  if (rule.exarchPowersCount) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      const gi = u?.option_groups.findIndex(g => /Exarch Power/i.test(g.header)) ?? -1;
      const promoted = u?.option_groups.some((g, i) => /upgraded to an Exarch/i.test(g.header) && !!item.optionQty?.[i]?.['__inline']) || u?.models[0]?.name.includes('Exarch');
      if (!u || gi < 0 || !promoted) continue;
      const n = Object.entries(item.optionQty?.[gi] ?? {}).filter(([k, q]) => k !== '__inline' && Number(q) > 0).length;
      if (n < rule.exarchPowersCount) say('valArchetypeExarchPowers', { unit: item.unitName, need: rule.exarchPowersCount, n });
    }
  }

  // One Mark for every unit
  if (rule.forcedMark) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      if (!u) continue;
      if (allMarksOf(item, u)) continue;   // it has this one too
      const wrong = u.locked_mark ?? item.mark;
      if (wrong && wrong !== rule.forcedMark) say('valArchetypeForcedMarkConflict', { unit: item.unitName, lockedMark: wrong, forcedMark: rule.forcedMark });
      else if (!wrong && u.option_groups.some(g => g.constraint?.type === 'mark')) {
        items.push({ type: 'warn', text: T('valMustSelectMark', { scope: archetype, unit: item.unitName, mark: rule.forcedMark }) });
      }
    }
  }

  // Only some HQs (Sorcerer Circle)
  if (rule.hqAllowed.length > 0) {
    for (const item of units) if (isHq(item) && !rule.hqAllowed.some(n => named(item, n))) say('valArchetypeHqNotAllowed', { unit: item.unitName, allowed: rule.hqAllowed.join(', ') });
  }
}
