import { isAlliedEntry } from '../types/army';
import { traitSubOptions } from './traitEffects';
import type { FactionData, Unit } from '../types/data';
import { slotLabel } from '../utils/slotLabel';
import { alliedSlotFactor } from './navyRules';
import { ironLordGuardKeys, ironLordGuardEligible } from './ironLordGuard';
import { broughtProblems } from './broughtUnits';
import { retinueFactionKeys, retinueEligible, isUniqueEquipment, RETINUE_MAX_MODELS } from './legendaryRetinue';
import { factionLabel } from '../utils/factionLabel';
import { jaName } from '../utils/localName';
import type { ArmyState, RosterEntry } from '../types/army';
import { computeUnitPoints, resolveUnit, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor, groupConstraint, swarmControllersBonus, unitMatchesKeyword, factionForEntry } from './points';
import { t, tpl, type Language } from '../i18n';
import { SLOT_ORDER, ALLIED_AOP, maxArmyTraits, engagementFor } from './engagements';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade, deploymentUpgradeCap } from './deploymentUpgrades';
import { getArchetypeRule, getEffectiveSlotFor, getEffectiveHqLimits, archetypeSlotBonus, countsTroops, cleanArchetypeName, unlockingLegacies } from './archetypes';
import { applyVariantSlotOverride, hasSlotOptIn, hasAllMarksVariant } from './slotOverrides';
import { textLimitsOf, textDriven, anchorCount } from './textLimits';
import { removedUnitNote } from './unitRenames';
import { markArmoryLost } from '../utils/armoryGuard';
import { validateSpaceMarines } from './codex_space_marines/validator';
import { hhLegionKey, hhLegionKeys, hhLegionKeyOfLegacy, HH_LEGION_CHOICE_KEY } from './codex_horus_heresy/archetypes';
import { validateDarkEldar } from './codex_dark_eldar/validator';
import { findArmoryItem, isOptionAvailable, resolveUnitProfile } from './resolver';
import { enforcerWeaponBonus, enforcerCount, supportSystemCap, supportSystemsOwned } from '../lib/supportSystems';
import { secondTraitGate, archetypeRequiredLegacy, unitRequiredLegacy, unitRequiredArchetype, archetypeOpensUnit, primarchOpened } from '../lib/legacyGatedChoices';
import { parseInvSaveFromAbilities, wardSaveIn } from './equipMods';
import { ownWardAbilities } from '../lib/wardSave';
import { parseEquipMods, isUniqueItem, weaponCopiesPerModel, enhancementsUniquePerArmy } from './equipMods';
import { CSM_LEGACY_ITEM_RESTRICTIONS, csmLegacySlotBonus, legacySlotBonusOnly } from './codex_csm/legacies';
import { getAssassinAccessAlignment, entryHasKeyword } from './keywords';
import { FACTION_NAMES } from '../utils/factionLabel';
import { skirmishBigWeapons } from './skirmishDamage';
import { archetypeAllowedInSkirmish, skirmishPrintedStats, SKIRMISH_ALLY_TROOPS, SKIRMISH_ALLY_EXTRA_SLOTS, SKIRMISH_ALLY_EXTRA_MAX } from './skirmishRules';
import { mobilityEmbarkBlockReason } from './transportGate';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { SM_LEGACY_DISC_MAP } from './codex_space_marines/legacies';
import { PLATOON_ANCHOR_UNIT, PLATOON_MEMBER_LIMITS, applyPlatoonSlotOverride, countsTowardOwnSlot } from './codex_imperial_guard/platoon';
import { CHAOS_MARKS_GOD, CHAOS_MARKS_GOD_STUBS } from '../types/keywords';

import { ASSASSIN_NAMES, getSlotUsage, countEmbarkableSelections, dedicatedTransportCap, AOP_FILL_SLOTS, getAopState, unitsUnderArchetype, slotUnitsFieldable } from './slotUsage';
import { CTAN_SHARD_NAMES, computeFreeSlotAdjustments, computeAlliedFreeSlotAdjustments, freeSlotsFor } from './freeSlots';
export * from './slotUsage';
export * from './freeSlots';

export interface ValidationItem {
  /**
   * 'info' is NEUTRAL: something the player may want to know that is not wrong. It renders
   * without a tick or a cross and is counted as neither an error nor a warning, so a list
   * that is simply unfinished still reads as Ready.
   */
  type: 'error' | 'warn' | 'ok' | 'info';
  text: string;
}


// ── F1 helpers: mirrors PsychicModal's discipline-filtering logic ─────────────
function _psyDiscIsMarkOnly(name: string): boolean {
  const lc = name.toLowerCase();
  return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && lc.includes('only'));
}
function _psyDiscIsCultOnly(name: string): boolean {
  const lc = name.toLowerCase();
  return lc.includes('cult') && lc.includes('only');
}
function _psyDiscIsLegacy(name: string): boolean {
  return name.includes('(Legacy)');
}
function _getAllowedDiscKeys(
  unit: { name: string; abilities?: string[]; locked_mark?: string; is_cult_initiate?: boolean },
  item: { mark?: string; armory: { itemName: string }[] },
  data: FactionData,
  archetype: string,
  legacy: string,
  legacy2: string,
): Set<string> {
  const rule = getArchetypeRule(archetype);
  const effectiveMark = unit.locked_mark ?? rule?.forcedMark ?? item.mark;
  const hasActiveLegacy = !!(legacy || legacy2);
  // Mirrors PsychicModal (GH#85): the bought "Cult initiate" item ADDS Cult Powers (it exchanges
  // one known power), while the datasheet flag marks a psyker that knows Cult Powers and nothing
  // else. Conflating them made the validator reject every discipline a Sorcerer legally kept.
  const cultPowersOnly = !!unit.is_cult_initiate;
  const canTakeCultPowers = cultPowersOnly || item.armory.some(a => a.itemName === 'Cult initiate');
  const isSMFaction = data.faction === 'Space Marines';

  // Mirrors PsychicModal: a "counts as Chaos" archetype (Traitor Guard, Dark Mechanicum) REPLACES
  // this faction's disciplines with the granting faction's. `data` is the allied faction's own
  // FactionData for allied entries, which never carries archetype_armory — so allies keep theirs.
  const chaosGrant = data.archetype_armory?.grantsMarks ? data.archetype_armory : null;

  const factionDiscs = Object.entries(chaosGrant ? chaosGrant.disciplines : (data.disciplines ?? {})).filter(([name]) => {
    if (_psyDiscIsCultOnly(name)) return canTakeCultPowers;
    if (cultPowersOnly) return false;
    if (_psyDiscIsMarkOnly(name)) {
      if (!effectiveMark || effectiveMark === 'Undivided') return false;
      const lc = name.toLowerCase();
      return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && effectiveMark.toLowerCase() === m);
    }
    if (_psyDiscIsLegacy(name)) {
      if (isSMFaction) {
        const required = SM_LEGACY_DISC_MAP[name];
        if (!required) return hasActiveLegacy;
        return legacy === required || legacy2 === required;
      }
      return hasActiveLegacy;
    }
    return true;
  });

  const generalDiscs = cultPowersOnly ? [] : Object.entries(GENERAL_DISCIPLINES);
  let allowed = [...generalDiscs, ...factionDiscs];

  if (data.faction === 'Chaos Daemons') {
    const psykerLine = (unit.abilities ?? []).find(a => /^psyker:/i.test(a)) ?? '';
    const lc = psykerLine.toLowerCase();
    if (!lc.includes('chosen discipline')) {
      // Interdimensional Knowledge opens the general disciplines for a unit that has none of its own (mirrors PsychicModal)
      const allowsGenerals = lc.includes('all general disciplines') || item.armory.some(a => a.itemName === 'Interdimensional Knowledge');
      allowed = allowed.filter(([discName]) => {
        if (Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName)) return allowsGenerals;
        const dn = discName.toLowerCase();
        if (dn.includes('change')) return lc.includes('discipline of change');
        if (dn.includes('decay'))  return lc.includes('discipline of decay');
        if (dn.includes('excess')) return lc.includes('discipline of excess');
        return true;
      });
    }
  }

  if (data.faction === 'Necrons') {
    allowed = allowed.filter(([discName]) => !Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName));
  }

  if (data.faction === 'Eldar') {
    allowed = allowed.filter(([discName]) => {
      const lc = discName.toLowerCase();
      if (lc.includes('warlocks only')) return unit.name === 'Warlocks';
      if (lc.includes('farseers only')) return unit.name === 'Farseer';
      if (lc.includes('wraithseer only')) return unit.name === 'Wraithseer';
      if (lc.includes('ynnari only')) return archetype === 'Ynnari';
      return true;
    });
  }

  return new Set(allowed.map(([discName]) => discName));
}


// Animosity of the Gods only exists as a mechanic for factions that actually carry a
// `data.animosity` table (CSM/CD) — explicit `mark` param + `data` pair instead of always reading
// `state.hqMark`/the PRIMARY `data`, so the SAME function can validate an Allied Detachment's own
// CSM/CD units against its own `alliedHqMark`/`alliedData`, not the primary's.
function allowedMarksFor(mark: string, data: FactionData): string[] {
  // Try exact key first, then prefix-match for compound keys like "Undivided / Without"
  if (data.animosity[mark]) return data.animosity[mark];
  const match = Object.entries(data.animosity).find(([k]) => k.startsWith(mark));
  return match ? match[1] : [];
}


export function validateArmy(state: ArmyState, data: FactionData, alliedData?: FactionData | null, language: Language = 'en'): ValidationItem[] {
  const eng = engagementFor(state.engagement, data.faction);
  const rule = getArchetypeRule(state.archetype, state.legacy, state.legacy2, state.legacy3);
  const items: ValidationItem[] = [];

  // True when the primary archetype grants a supplement faction (HH, future similar supplements)
  // whose units should be treated as part of the primary army — no Allied-Detachment separation.
  // Legion (CSM) and Legion (SM) both set rule.alliedFaction = 'horus_heresy'.
  const isIntegratedSuppl = !!(rule?.alliedFaction && state.alliedFaction && rule.alliedFaction === state.alliedFaction);
  // Missions (Skirmish): "Allies do not use their own Army Organisation Plan. Instead, all selections are part of the army's regular AOP."
  // So the AOP counts below take the allied units in with the main ones, like an integrated supplement does.
  const alliesShareAop = isIntegratedSuppl || (state.engagement === 'skirmish' && !!state.alliedFaction);
  // Helper: is this item an integrated supplement unit?
  const isSupplItem = (item: { factionSource?: string | null }) =>
    isIntegratedSuppl && isAlliedEntry(item, state.alliedFaction);
  // Names in the message are drawn in the reader's script: slots by their own label, everything else
  // through the katakana table (Japanese only; every other language gets the name as written).
  const T = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => {
    const shown: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(vars ?? {})) {
      if (typeof v !== 'string') { shown[k] = v; continue; }
      const asSlot = slotLabel(language, v);
      shown[k] = asSlot !== v ? asSlot : language === 'ja' ? jaName(v) : v;
    }
    return tpl(t(language, key), shown);
  };

  const total = state.army.reduce((s, i) => {
    const u = resolveUnit(i, data);
    return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
  }, 0);

  // Units that bring units of another codex (Horus Heresy Overseer, engine/broughtUnits.ts): "must be selected for each X" is a minimum and a
  // maximum per copy, and a brought unit whose bringer is gone has nothing to sit under.
  for (const p of broughtProblems(state.army, data.units)) {
    items.push({ type: 'error', text: p.kind === 'orphan' ? T('valBroughtOrphan', { unit: p.unit })
      : p.kind === 'min' ? T('valBroughtMin', { unit: p.unit, label: p.label, min: p.min, count: p.have })
      : T('valBroughtMax', { unit: p.unit, label: p.label, max: p.max, count: p.have }) });
  }

  // ── Entries whose datasheet no longer exists ─────────────────────────────────
  // Every consumer in the app treats an unresolvable unit as `: 0` / `return null`, so without
  // this the entry renders nothing, costs nothing and still holds its slot -- an army that
  // silently got cheaper overnight. This runs FIRST, before any other check, because until it is
  // resolved every points and slot number below it is describing a different army than the
  // player's. Renames are mapped forward on load (engine/unitRenames.ts); what reaches here is a
  // datasheet the codex genuinely dropped.
  {
    const missing = state.army.filter(i => !resolveUnit(i, data));
    const seen = new Set<string>();
    for (const i of missing) {
      if (seen.has(i.unitName)) continue;
      seen.add(i.unitName);
      const note = removedUnitNote(state.faction, i.unitName);
      const count = missing.filter(m => m.unitName === i.unitName).length;
      items.push({
        type: 'error',
        text: note
          ? T('valUnitRemovedFromCodex', { unit: i.unitName, count, note })
          : T('valUnitNotInCodex', { unit: i.unitName, count }),
      });
    }
  }

  // Point ranges. Missions states these as the size of the game — "Skirmish (1000 - 1500
  // points)" — so going OVER the band is an error: you cannot fix it by carrying on.
  //
  // Being UNDER it is not. A list is below its minimum for the entire time you are building it,
  // so an error there fires on every list in the game until the last unit goes in — reported by a
  // player at 2485/2500 in Pitched Battle ("can you make app not angry about 2500 point limit?").
  // It is now a neutral note saying how many points are still missing.
  //
  // An empty army is exempt entirely: a list you have not started is not an unfinished list.
  if (total > 0) {
    // Missions, Nov 2026: the headings are "small / default / big sized games" and "Army size recommendation is 1000-1500 points per player" is only
    // a recommendation, so a points limit outside it is a note and the player's own limit (checked below) is the one that binds.
    if (state.pointLimit < eng.min || state.pointLimit > eng.max) {
      items.push({ type: 'info', text: T('valOutsideRecommended', { limit: state.pointLimit, range: eng.range, name: eng.name }) });
    }
  }

  // Hard point limit
  if (total > state.pointLimit) {
    items.push({ type: 'error', text: T('valOverPointsLimit', { total, limit: state.pointLimit }) });
  } else if (state.army.length > 0) {
    items.push({ type: 'ok', text: T('valWithinLimit', { total, limit: state.pointLimit }) });
  }

  // ── Required option group validation ─────────────────────────────────────
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // The Leviathan Dreadnought prints "Must pick two weapons from this list" TWICE, with different
    // weapons. It has two arms, not four: the two lists are alternative configurations (two from
    // one list, none from the other), so they are judged together and not one by one.
    const pickTwoLists = u.option_groups
      .map((g, gi) => ({ g, gi }))
      .filter(({ g }) => /^\s*must pick two(?![a-z])/i.test(g.header ?? '') && g.constraint.type === 'fixed_max' && (g.constraint.max ?? 1) > 1);
    const altHeaders = new Set(pickTwoLists.map(x => x.g.header).filter(h => pickTwoLists.filter(y => y.g.header === h).length > 1));
    const altLists = pickTwoLists.filter(x => altHeaders.has(x.g.header));
    if (altLists.length > 1) {
      const qtyOf = (gi: number, g: typeof altLists[number]['g']) =>
        g.choices.reduce((s, _, ci) => s + (item.optionQty?.[gi]?.[ci] ?? 0), 0);
      const used = altLists.filter(({ g, gi }) => qtyOf(gi, g) > 0);
      const header = altLists[0].g.header;
      if (used.length === 0) {
        items.push({ type: 'error', text: T('valSelectionRequired', { unit: u.name, header }) });
      } else if (used.length > 1) {
        items.push({ type: 'error', text: T('valSelectionOneListOnly', { unit: u.name, header }) });
      } else {
        const { g, gi } = used[0];
        const have = qtyOf(gi, g);
        const need = g.constraint.max ?? 2;
        if (have < need) {
          items.push({
            type: 'error',
            text: T('valSelectionIncomplete', { unit: u.name, header, choices: g.choices.slice(0, 3).map(c => c.name).join(' / '), need, have }),
          });
        }
      }
    }
    for (const [gi, g] of u.option_groups.entries()) {
      if (altLists.some(x => x.gi === gi)) continue;
      // Through groupConstraint: a promotion can make an optional group mandatory (the Legendary
      // Hive Tyrant MUST take a specialisation where the plain one may).
      if (!groupConstraint(g, item, u).required) continue;
      const hasSelection = g.choices.some((_, ci) => (item.optionQty?.[gi]?.[ci] ?? 0) > 0);
      // "Must pick TWO weapons from this list" is a requirement of two, not of at least one: a
      // Contemptor with a single weapon validated cleanly. Only the Horus Heresy Dreadnoughts
      // print it; every other required group is a single pick.
      // A per-model requirement counts every model: "Every model must pick two weapons" (Deff Dreads, per_n 1 x2) is 2 x the models, and
      // "Must take three big turrets" (Grot Mega Tank) is three per tank.
      const gc = groupConstraint(g, item, u);
      const need = gc.type === 'fixed_max' ? (gc.max ?? 1)
        : gc.type === 'per_n' && gc.per_n ? Math.floor(item.size / gc.per_n) * (gc.count_per_n ?? 1)
        : 1;
      if (need > 1 && hasSelection) {
        const have = g.choices.reduce((s, _, ci) => s + (item.optionQty?.[gi]?.[ci] ?? 0), 0);
        if (have < need) {
          items.push({
            type: 'error',
            text: T('valSelectionIncomplete', { unit: u.name, header: g.header, choices: g.choices.slice(0, 3).map(c => c.name).join(' / '), need, have }),
          });
        }
      }
      if (!hasSelection) {
        items.push({
          type: 'error',
          text: T('valSelectionRequired', { unit: u.name, header: g.header }),
        });
      }
    }
  }

  // ── "If no Heavy weapons team is formed, another Guardsman may take a Special weapon" ──────
  // (Imperial Guard Infantry Squad/Mechanised Infantry, GH#23) — the 2nd special-weapon slot is
  // conditional on the Heavy weapons team group being empty; the data has no cross-group
  // condition primitive for this, so enforce it generically by header text instead.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const conditionalGi = u.option_groups.findIndex(g => /^If no Heavy weapons team is formed/i.test(g.header));
    if (conditionalGi < 0) continue;
    const conditionalHasSelection = u.option_groups[conditionalGi].choices.some(
      (_, ci) => (item.optionQty?.[conditionalGi]?.[ci] ?? 0) > 0,
    );
    if (!conditionalHasSelection) continue;
    const heavyGi = u.option_groups.findIndex((g, gi) => gi !== conditionalGi && /Heavy weapons team/i.test(g.header));
    if (heavyGi < 0) continue;
    const heavyHasSelection = u.option_groups[heavyGi].choices.some(
      (_, ci) => (item.optionQty?.[heavyGi]?.[ci] ?? 0) > 0,
    );
    if (heavyHasSelection) {
      items.push({
        type: 'error',
        text: `${item.customName || u.name}: the second Special weapon requires no Heavy weapons team to be formed.`,
      });
    }
  }

  // ── Single-slot armour (one armour per model) ────────────────────────────
  // A model wears at most one armour (Terminator / Cataphractii / …). Selecting two does not
  // stack — it is an invalid build. See _engine.md §10 (single-slot primitive).
  for (const item of state.army) {
    const armours = item.armory
      .map(a => findArmoryItem(data, a)?.armourKeyword)
      .filter((k): k is string => !!k);
    // The rule is one armour PER MODEL, but each purchase is one model's, so a five-model squad
    // legitimately holds five. Counting selections against 1 called a Chosen squad with five
    // Saturnine armours an error ("Saturnine, Saturnine, Saturnine, Saturnine, Saturnine").
    if (armours.length > Math.max(1, item.size)) {
      const u = resolveUnit(item, data);
      items.push({
        type: 'error',
        text: T('valOnlyOneArmour', { unit: u?.name ?? item.unitName, armours: armours.join(', ') }),
      });
    }
  }

  // ── Character joining (only one per unit, unless "Command Squad") ────────
  // Core Rules glossary, "Command Squad": "Models with this ability can join a squad, or
  // attach to a single character on its own" — the GENERAL rule remains the inverse: only
  // one character may be attached to a unit at a time, and any additional character
  // joining the same unit needs this ability.
  {
    const joinTargets = new Map<string, RosterEntry[]>();
    for (const item of state.army) {
      if (!item.joinedToUnit) continue;
      const list = joinTargets.get(item.joinedToUnit) ?? [];
      list.push(item);
      joinTargets.set(item.joinedToUnit, list);
    }
    for (const [targetId, joiners] of joinTargets) {
      if (joiners.length < 2) continue;
      const target = state.army.find(e => e.id === targetId);
      const targetName = target ? (resolveUnit(target, data)?.name ?? target.unitName) : '?';
      const withoutCommandSquad = joiners.filter(j => {
        const u = resolveUnit(j, data);
        const hasAbility = !!u?.abilities?.some(a => /Command Squad/i.test(a));
        // Each joiner's OWN scope's archetype grants this, not necessarily the primary's.
        const jRule = getArchetypeRule(effectiveArchetypeFor(j, state));
        const grantedByArchetype = !!jRule?.grantsCommandSquad?.includes(j.unitName);
        return !hasAbility && !grantedByArchetype;
      });
      if (withoutCommandSquad.length > 1) {
        const names = joiners.map(j => j.customName || j.unitName).join(', ');
        items.push({
          type: 'error',
          text: T('valOnlyOneCharacterAttached', { unit: targetName, count: joiners.length, names }),
        });
      }
    }

    // Cross-faction join: a character may not attach to a unit from a different faction scope.
    // Exception: integrated supplements (HH) — a primary-army character joining a supplement unit
    // or vice versa is fine because they're treated as one army.
    for (const [targetId, joiners] of joinTargets) {
      const target = state.army.find(e => e.id === targetId);
      if (!target) continue;
      for (const joiner of joiners) {
        if ((joiner.factionSource ?? '') !== (target.factionSource ?? '')) {
          // Allow cross-join if both sides belong to the same integrated supplement pool
          const joinerIsSuppl = isSupplItem(joiner);
          const targetIsSuppl = isSupplItem(target);
          if (isIntegratedSuppl && (joinerIsSuppl || !joiner.factionSource) && (targetIsSuppl || !target.factionSource)) {
            continue;
          }
          // The same holds when the supplement comes from the ARCHETYPE (Legion) rather than from
          // the Allied Detachment picker: the army never has an `alliedFaction`, so the check above
          // never fired and a Chaos Lord could not lead the Legion Terminators the archetype hands
          // him -- the supplement has no characters of its own, so nothing could.
          const grant = rule?.alliedFaction;
          if (grant && !state.alliedFaction
              && (joiner.factionSource === grant || !joiner.factionSource)
              && (target.factionSource === grant || !target.factionSource)) {
            continue;
          }
          const targetName = resolveUnit(target, data)?.name ?? target.unitName;
          items.push({
            type: 'error',
            text: `${joiner.unitName} cannot join ${targetName}: characters may not attach to units from a different faction.`,
          });
        }
      }
    }
  }

  // ── Archetype validation ──────────────────────────────────────────────────
  // `rule` (above) is the PRIMARY army's archetype — every check in this block must only ever
  // evaluate the PRIMARY's own units. An Allied Detachment has its own, separate archetype-
  // composition pass further below (search `allyRule`); without the `!item.factionSource` guard
  // here, the primary's archetype restrictions (banned units, forced mark, etc.) used to wrongly
  // apply to the ally's units too.
  // An archetype limited to an allied detachment of one faction (Votann Demiurg, for the T'au Empire).
  {
    const onlyP = rule?.alliedOnlyTo;
    if (onlyP) items.push({ type: 'error', text: T('valArchetypeAlliedOnly', { archetype: cleanArchetypeName(state.archetype), faction: FACTION_NAMES[onlyP] ?? onlyP }) });
    const allyRuleO = state.alliedFaction ? getArchetypeRule(state.alliedArchetype) : null;
    const onlyA = allyRuleO?.alliedOnlyTo;
    if (onlyA && FACTION_NAMES[onlyA] !== data.faction) items.push({ type: 'error', text: T('valArchetypeAlliedOnly', { archetype: cleanArchetypeName(state.alliedArchetype), faction: FACTION_NAMES[onlyA] ?? onlyA }) });
  }

  // Index army rule: one of this unit for each full N points of game size (HH Praetor).
  {
    const counts = new Map<string, { n: number; u: Unit }>();
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      if (!u?.max_per_points) continue;
      const c = counts.get(u.name) ?? { n: 0, u }; c.n++; counts.set(u.name, c);
    }
    for (const [name, { n, u }] of counts) {
      const cap = Math.floor(state.pointLimit / u.max_per_points!);
      if (n > cap) items.push({ type: 'error', text: `${name}: only ${cap} allowed at ${state.pointLimit} points (one for each full ${u.max_per_points}); the list has ${n}.` });
    }
  }

  // Knight Households. Pilot (Scion): "Each <Knight> unit selected in this AOP must be assigned one Scion/Baron ... Each Scion/Baron may only be
  // assigned to one <Knight> unit", and the Knight Paladin's own line "Only one <Knight> unit may be selected for each <Scion> unit".
  // Freeblade: "A single <Scion> and <Knight> must be selected".
  if (data.faction === 'Knight Households') {
    let knights = 0, scions = 0;
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      if (!u) continue;
      if ((u.keywords ?? []).includes('Knight')) knights++;
      if (u.name === 'Scion') scions++;
    }
    if (knights > scions) items.push({ type: 'error', text: `Pilot: each Knight needs a Scion of its own (${knights} Knight${knights === 1 ? '' : 's'}, ${scions} Scion${scions === 1 ? '' : 's'}).` });
    if (state.archetype === 'Freeblade' && (knights > 1 || scions > 1)) items.push({ type: 'error', text: `Freeblade: a single Scion and a single Knight (the list has ${scions} and ${knights}).` });
  }

  // Horus Heresy datasheets that "can only be selected if the army has the Legacy of X".
  for (const item of state.army) {
    if (item.factionSource) continue;
    const need = unitRequiredLegacy(resolveUnit(item, data));
    if (need && !unlockingLegacies(state.archetype, state.legacy, state.legacy2, state.legacy3).includes(need)) items.push({ type: 'error', text: `${item.unitName} can only be selected if the army has the ${need}.` });
    const needArch = unitRequiredArchetype(resolveUnit(item, data));
    if (needArch && !archetypeOpensUnit(needArch, state.archetype, state.legacy, data.archetypes)) items.push({ type: 'error', text: `${item.unitName} can only be selected with the ${needArch} archetype.` });
    const needPrimarch = resolveUnit(item, data)?.requires_primarch_legacy;
    if (needPrimarch && !primarchOpened(needPrimarch, state.archetype, state.legacy, data.archetypes)) items.push({ type: 'error', text: `${item.unitName} can only be selected with an archetype of the ${needPrimarch} (or Legion Specialists with it).` });
  }

  // Escalation (Dominic, 2026-10-23): the War Dog is a Chaos Elite. In a codex that is not Chaos Space Marines its datasheet is
  // marked requires_archetype_unlock and only exists under an archetype that makes the army Chaos (Traitor Guard, Renegades, Dark Mechanicum).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u?.requires_archetype_unlock) continue;
    const isAlly = !!item.factionSource && isAlliedEntry(item, state.alliedFaction);
    const r = isAlly ? getArchetypeRule(state.alliedArchetype) : rule;
    if (!(r?.unlocksUnits ?? []).includes(item.unitName)) items.push({ type: 'error', text: T('valUnitNeedsChaosArchetype', { unit: item.unitName }) });
  }

  // Horus Heresy Allegiance: <Traitor> and <Loyalist> are mutually exclusive in one army
  { const kwOf = (e: RosterEntry) => resolveUnit(e, data)?.keywords ?? [];
    const traitor = state.army.filter(e => !e.factionSource && kwOf(e).includes('Traitor')), loyal = state.army.filter(e => !e.factionSource && kwOf(e).includes('Loyalist'));
    if (traitor.length && loyal.length) items.push({ type: 'error', text: `An army may contain units with <Traitor> or <Loyalist>, not both: ${traitor.map(e => e.unitName).join(', ')} (Traitor) and ${loyal.map(e => e.unitName).join(', ')} (Loyalist).` }); }

  // Horus Heresy Legion (Index of the Legiones Astartes sheet, 2026-12-20): "Each legacy (except Legacy of the Sundered) confers a Legion
  // Keyword ... A unit may not be chosen which already possesses a Legion keyword which does not match the rest of the army detachment
  // (a Sons of Horus Legion army cannot include a Kakophoni Squad, which has the Emperor's Children Legion keyword)."
  // The Legion of the army is the Legion of each of its Legacies and, in a Legion archetype, the archetype's own. With none chosen yet the
  // units must still share one Legion between them.
  // Blackshields are the exception: the second Legacy only opens its Legion's Armory and the units do not belong to it.
  if (data.faction?.startsWith('Horus Heresy:') && hhLegionKey(cleanArchetypeName(state.archetype ?? '')) !== 'blackshields') {
    const legions = hhLegionKeys(data.faction);
    if (legions.size) {
      const unitLegions = (e: RosterEntry): string[] => (resolveUnit(e, data)?.keywords ?? []).map(hhLegionKey).filter(k => legions.has(k));
      const army = new Set<string>();
      for (const l of [state.legacy, state.legacy2, state.legacy3]) { const k = hhLegionKeyOfLegacy(data.faction, l); if (k) army.add(k); }
      const archKey = hhLegionKey(cleanArchetypeName(state.archetype ?? ''));
      if (legions.has(archKey)) army.add(archKey);
      const legionName = (k: string) => k.replace(/\b\w/g, c => c.toUpperCase());
      const withLegion = state.army.filter(e => !e.factionSource && unitLegions(e).length > 0);
      if (army.size) {
        for (const e of withLegion) {
          const ks = unitLegions(e);
          if (!ks.some(k => army.has(k))) items.push({ type: 'error', text: `${e.unitName} has the <${ks.map(legionName).join('> and <')} Legion> keyword, which does not match the Legion of the army (${Array.from(army).map(legionName).join(' / ')}).` });
        }
      } else if (withLegion.length > 1) {
        let common: Set<string> | null = null;
        for (const e of withLegion) { const ks = unitLegions(e); common = common ? new Set(ks.filter(k => common!.has(k))) : new Set(ks); }
        if (common && common.size === 0) items.push({ type: 'error', text: `Units of different Legions in one army: ${withLegion.map(e => `${e.unitName} (${unitLegions(e).map(legionName).join(' / ')})`).join(', ')}. A unit may not be chosen whose Legion keyword does not match the rest of the army.` });
      }
    }
  }

  // Draft "Legiones Astartes" supplement (admins and Servitors only): the new single Horus Heresy codex inside Space Marines or Chaos Space Marines.
  //   Allegiance: "If taken as an Allied Detachment to the Chaos Space Marines codex, only units without <Loyalist> may be taken. ... to the
  //   Space Marines codex, only units without <Traitor>." Legion: a unit may not carry a Legion keyword other than the army's; the army's Legion is
  //   the one chosen in the army configuration (this supplement has no Legacy of its own to give one).
  if (rule?.alliedFaction === 'horus_heresy_loyal') {
    // The archetype injects the codex's units into the catalogue (factionSource), whatever the allied detachment panel says.
    const supl = state.army.filter(e => e.factionSource === 'horus_heresy_loyal' && !e.ownArmy);
    const kwOfS = (e: RosterEntry) => resolveUnit(e, data)?.keywords ?? [];
    const banned = data.faction === 'Chaos Space Marines' ? 'Loyalist' : data.faction === 'Space Marines' ? 'Traitor' : '';
    if (banned) for (const e of supl) if (kwOfS(e).includes(banned)) items.push({ type: 'error', text: `${e.unitName} has the <${banned}> keyword, which a Horus Heresy supplement to the ${data.faction} codex may not take.` });
    const chosen = (state.traitSubChoices ?? {})[HH_LEGION_CHOICE_KEY] ?? '';
    const legionName = (k: string) => k.replace(/\b\w/g, c => c.toUpperCase());
    const unitLegions = (e: RosterEntry) => kwOfS(e).filter(k => /\bLegion$/i.test(k) || k === 'Alpha Legion').map(hhLegionKey);
    const withLegion = supl.filter(e => unitLegions(e).length > 0);
    // Marks of Chaos (Chaos Space Marines only): "World Eaters must have the Mark of Khorne, Emperor's Children Slaanesh, Thousand Sons Tzeentch, Death Guard Nurgle".
    if (data.faction === 'Chaos Space Marines') {
      const need: Record<string, string> = { 'world eaters': 'Khorne', 'emperors children': 'Slaanesh', 'thousand sons': 'Tzeentch', 'death guard': 'Nurgle' };
      for (const e of supl) {
        const lg = unitLegions(e).find(k => need[k]) ?? (chosen && need[hhLegionKey(chosen)] ? hhLegionKey(chosen) : '');
        if (lg && e.mark !== need[lg]) items.push({ type: 'error', text: `${e.unitName} (${legionName(lg)}) must have the Mark of ${need[lg]}.` });
      }
    }
    if (chosen) {
      for (const e of withLegion) if (!unitLegions(e).includes(hhLegionKey(chosen))) items.push({ type: 'error', text: `${e.unitName} has the <${unitLegions(e).map(legionName).join('> and <')} Legion> keyword, which does not match the Legion of the army (${legionName(hhLegionKey(chosen))}).` });
    } else if (withLegion.length > 1) {
      let common: Set<string> | null = null;
      for (const e of withLegion) { const ks = unitLegions(e); common = common ? new Set(ks.filter(k => common!.has(k))) : new Set(ks); }
      if (common && common.size === 0) items.push({ type: 'error', text: `Units of different Legions in one army: ${withLegion.map(e => e.unitName).join(', ')}. Choose the Legion of the army.` });
    }
  }

  if (rule) {
    // Banned units
    for (const item of state.army) {
      if (!item.factionSource && rule.bannedUnits.includes(item.unitName)) {
        items.push({
          type: 'error',
          text: T('valArchetypeUnitNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
        });
      }
      // "No other Troop units may be selected" (Necrons Obeisance Phalanx). Dropping it from the
      // CATALOGUE stops anyone adding one, and says nothing to the player who already has one in a
      // saved list — which is the case that matters, since the archetype can be switched after the
      // army is built. Read off the PRINTED slot so a remap cannot hide it.
      const printedSlot = !item.factionSource ? resolveUnit(item, data)?.slot : undefined;
      if (rule.banOtherTroops && printedSlot === 'Troops' && !rule.troopsRemap.includes(item.unitName)) {
        items.push({
          type: 'error',
          text: T('valArchetypeUnitNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
        });
      }
    }

    // Whitelist — only specific units allowed (e.g. Krumpa Kompany, Tempestus Scions)
    if (rule.allowedUnitsOnly.length > 0 || rule.closedPrimaryRoster) {
      for (const item of state.army) {
        if (!item.factionSource && (rule.closedPrimaryRoster || !rule.allowedUnitsOnly.includes(item.unitName))) {
          items.push({
            type: 'error',
            text: T('valArchetypeNotInAllowedList', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
          });
        }
      }
    }

    // Banned slots (e.g. War Hawks: no Heavy Support)
    if (rule.bannedSlots.length > 0) {
      for (const item of state.army) {
        if (!item.factionSource && rule.bannedSlots.includes(item.slot)) {
          items.push({
            type: 'error',
            text: T('valArchetypeSlotNotAllowed', { archetype: cleanArchetypeName(state.archetype), slot: item.slot, unit: item.unitName }),
          });
        }
      }
    }

    // Horus Heresy general archetypes: the Legion of the army is the Legion of its Legacy, so there must be one
    if (rule.requiresLegacy && !state.legacy) {
      items.push({ type: 'error', text: `${cleanArchetypeName(state.archetype)}: select a Legacy. The Legion of that Legacy is the Legion of the whole army.` });
    }

    // Horus Heresy Skyhunter Phalanx / Angel's Wrath: a unit already in the list that the archetype does not allow (the archetype can be switched after the army is built)
    if (rule.onlyAntiGravVehicles || rule.everyUnitFliesOrEmbarks) {
      for (const item of state.army) {
        const u = resolveUnit(item, data);
        const why = u && !item.factionSource ? mobilityEmbarkBlockReason(u, rule) : null;
        if (why) items.push({ type: 'error', text: `${item.unitName}: ${why}` });
      }
    }

    // Horus Heresy Brethren of Iron: at least one Cortex Controller for every 3 <Cybernetica> units
    if (rule.cortexPerCybernetica) {
      let cybernetica = 0, controllers = 0;
      for (const item of state.army) {
        const u = resolveUnit(item, data);
        if (!u) continue;
        if ((u.keywords ?? []).includes('Cybernetica')) cybernetica++;
        const picked = (u.option_groups ?? []).some((g, gi) => g.choices.some((c, ci) => c.name === 'Cortex Controller' && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
        const rp = resolveUnitProfile(item, u, state, data);
        if (picked || /Cortex Controller/i.test(rp.equippedWith ?? '') || (item.armory ?? []).some(a => a.itemName === 'Cortex Controller')) controllers++;
      }
      const need = Math.floor(cybernetica / rule.cortexPerCybernetica);
      if (controllers < need) items.push({ type: 'error', text: `${cleanArchetypeName(state.archetype)}: ${cybernetica} Cybernetica units need ${need} model${need === 1 ? '' : 's'} with a Cortex Controller (1 for every ${rule.cortexPerCybernetica}), the army has ${controllers}.` });
    }

    // Required HQ unit type (e.g. LIIVI needs a Farseer, The First Curse needs a Patriarch)
    if (rule.requiresHqUnit) {
      const hasRequiredHq = state.army.some(item => {
        if (item.factionSource) return false;
        const effSlot = getEffectiveSlotFor(item, rule);
        return effSlot === 'HQ' && item.unitName.toLowerCase().includes(rule!.requiresHqUnit!.toLowerCase());
      });
      if (!hasRequiredHq) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresHqUnit', { archetype: cleanArchetypeName(state.archetype), hqUnit: rule.requiresHqUnit! }),
        });
      }
    }

    // Required HQ unit WITH a specific upgrade choice selected (e.g. AdMech Cybernetica Cohort
    // needs a Magos/Archmagos with the Datasmith upgrade, not just any Magos) OR a specific
    // Armory item bought (e.g. Tau Stealth Cadre's Commander with an XV22 Stalker battlesuit —
    // that upgrade is sold through the Armory, not the unit's own option_groups).
    if (rule.requiresHqUpgrade) {
      const { unitNameContains, choiceName } = rule.requiresHqUpgrade;
      const hasRequiredHqUpgrade = state.army.some(item => {
        if (item.factionSource) return false;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot !== 'HQ' || !item.unitName.toLowerCase().includes(unitNameContains.toLowerCase())) return false;
        if (item.armory.some(a => a.itemName === choiceName)) return true;
        const u = resolveUnit(item, data);
        if (!u) return false;
        return u.option_groups.some((g, gi) => g.choices.some((c, ci) =>
          c.name === choiceName && (item.optionQty?.[gi]?.[ci] ?? 0) > 0,
        ));
      });
      if (!hasRequiredHqUpgrade) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresHqUpgrade', { archetype: cleanArchetypeName(state.archetype), hqUnit: rule.requiresHqUpgrade.unitNameContains, upgrade: rule.requiresHqUpgrade.choiceName }),
        });
      }
    }

    // Troops selections OTHER than the anchor unit, capped by how many copies of the anchor are
    // in the army (e.g. IG Whiteshields: 1 other Troop selection per Conscript Infantry Platoon).
    if (rule.troopsRatioCap) {
      const { anchorUnit, perAnchor } = rule.troopsRatioCap;
      let anchorCount = 0;
      let otherCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (getEffectiveSlotFor(item, rule) !== 'Troops') continue;
        if (item.unitName === anchorUnit) { anchorCount++; continue; }
        // A squad linked to a Platoon Command Squad shares the platoon's single Troops choice (#322).
        if (!countsTowardOwnSlot(item, state.army)) continue;
        otherCount++;
      }
      const allowed = anchorCount * perAnchor;
      if (otherCount > allowed) {
        items.push({
          type: 'error',
          text: T('valArchetypeTroopsRatioCap', { archetype: cleanArchetypeName(state.archetype), allowed, have: otherCount, anchorCount, anchorUnit }),
        });
      }
    }

    // Requires >=1 escortUnit selection per troopsUnit selection counted as Troops (e.g. AdMech
    // Servitor Maniple: "For each Servitor unit taken as Troops, the army must also take a
    // Tech-priest"). Distinct from the Servitors rule (read from the sheet by textLimits.ts), which grants the Tech-priest its OWN
    // free Elite slot unconditionally — this is the mandatory count requirement on top.
    if (rule.requiresEscortPerTroopsUnit) {
      const { troopsUnit, escortUnit } = rule.requiresEscortPerTroopsUnit;
      let troopsCount = 0;
      let escortCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (item.unitName === escortUnit) escortCount++;
        else if (item.unitName === troopsUnit && getEffectiveSlotFor(item, rule) === 'Troops') troopsCount++;
      }
      if (troopsCount > escortCount) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresEscort', { archetype: cleanArchetypeName(state.archetype), troopsUnit, escortUnit, troopsCount, escortCount }),
        });
      }
    }

    // Units that count as Troops only up to a MODEL-count ratio against another unit (e.g.
    // Sororitas Penitent Crusade: 1 Penitent Engines per 10 Arco-flagellant models; Tau Stealth
    // Cadre: 1 Ghostkeel Battlesuits per 6 Stealth Shas'ui/Shas've models). troopsRemap already
    // lets cappedUnit count as Troops unconditionally; this adds the ratio ceiling as an error.
    if (rule.troopsModelRatioCap) {
      const { sourceUnits, modelsPerUnit, cappedUnit, also = [] } = rule.troopsModelRatioCap;
      const groups = [{ sourceUnits, modelsPerUnit }, ...also];
      const modelsByGroup = groups.map(() => 0);
      let cappedCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        const gi = groups.findIndex(g => g.sourceUnits.includes(item.unitName));
        if (gi >= 0) modelsByGroup[gi] += item.size;
        else if (item.unitName === cappedUnit) cappedCount++;
      }
      const allowed = groups.reduce((s, g, i) => s + Math.floor(modelsByGroup[i] / g.modelsPerUnit), 0);
      const sourceModels = modelsByGroup.reduce((s, n) => s + n, 0);
      if (cappedCount > allowed) {
        items.push({
          type: 'error',
          text: T('valArchetypeTroopsModelRatioCap', {
            archetype: cleanArchetypeName(state.archetype), allowed, cappedUnit, have: cappedCount, sourceModels,
            sourceUnits: groups.flatMap(g => g.sourceUnits).join('/'), modelsPerUnit: groups.map(g => g.modelsPerUnit).join('/'),
          }),
        });
      }
    }

    // Units banned because they have no vet abilities (Legionnaire Warband)
    if (rule.requireVetAbilities && !rule.grantVetAbilitiesToAll) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (u && !u.has_veteran_abilities) {
          items.push({
            type: 'error',
            text: T('valArchetypeNoVetAbilities', { unit: item.unitName }),
          });
        }
      }
    }

    // Forced mark: validate all units have the correct mark
    if (rule.forcedMark) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (!u) continue;
        const lockedMark = u.locked_mark;
        const chosenMark = item.mark;
        const hasMarkGroup = u.option_groups.some(g => g.constraint?.type === 'mark');
        if (lockedMark && lockedMark !== rule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valArchetypeForcedMarkConflict', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, lockedMark, forcedMark: rule.forcedMark! }),
          });
        } else if (!lockedMark && chosenMark && chosenMark !== rule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valArchetypeForcedMarkConflict', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, lockedMark: chosenMark, forcedMark: rule.forcedMark! }),
          });
        } else if (!lockedMark && hasMarkGroup && !chosenMark) {
          items.push({
            type: 'warn',
            text: `${cleanArchetypeName(state.archetype)}: ${item.unitName} must select the Mark of ${rule.forcedMark}.`,
          });
        }
      }
    }

    // HQ unit restrictions (Sorcerer Circle)
    if (rule.hqAllowed.length > 0) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot === 'HQ') {
          const allowed = rule.hqAllowed.some(name =>
            item.unitName.toLowerCase().includes(name.toLowerCase()),
          );
          if (!allowed) {
            items.push({
              type: 'error',
              text: T('valArchetypeHqNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, allowed: rule.hqAllowed.join(', ') }),
            });
          }
        }
      }
    }

    // Abaddon's Chosen: each HQ must have a different mark
    if (state.archetype === "Abaddon's Chosen") {
      const hqMarks: string[] = [];
      for (const item of state.army) {
        if (item.factionSource) continue;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot !== 'HQ') continue;
        const u = resolveUnit(item, data);
        const m = u?.locked_mark ?? item.mark ?? '';
        if (!m) {
          items.push({ type: 'warn', text: `Abaddon's Chosen: ${item.unitName} needs a Chaos Mark.` });
        } else if (hqMarks.includes(m)) {
          items.push({ type: 'error', text: `Abaddon's Chosen: Mark ${m} repeated (each HQ needs a different mark).` });
        } else {
          hqMarks.push(m);
        }
      }
    }

    // Special Operations: Cultists need 2 vet abilities including Infiltrator
    // Veteran abilities are armory items with category='veteran', NOT item.traits (army traits)
    if (state.archetype === 'Special Operations') {
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (item.unitName === 'Cultists') {
          const vetItems = item.armory.filter(a => {
            const found = data.armory_general.equipment.find(e => e.name === a.itemName);
            return found?.category === 'veteran';
          });
          if (vetItems.length < 2) {
            items.push({ type: 'error', text: `Special Operations: Cultists need 2 veteran abilities (have ${vetItems.length}).` });
          } else if (!vetItems.some(a => a.itemName.toLowerCase().includes('infiltrator'))) {
            items.push({ type: 'error', text: 'Special Operations: Cultists must include the "Infiltrator" ability.' });
          }
        }
      }
    }

    // Legionnaire Warband: every eligible unit must have at least 1 veteran ability selected.
    // Marks of Chaos do not count (rule 4). Vet abilities live in item.armory with category='veteran'.
    if (state.archetype === 'Legionnaire Warband') {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (!u?.has_veteran_abilities) continue; // already caught by requireVetAbilities above
        const vetCount = item.armory.filter(a => {
          const found = data.armory_general.equipment.find(e => e.name === a.itemName);
          return found?.category === 'veteran';
        }).length;
        if (vetCount < 1) {
          items.push({ type: 'warn', text: `Legionnaire Warband: ${item.unitName} must have at least 1 veteran ability (Marks of Chaos do not count).` });
        }
      }
    }

    // Whiteshields: "only one other Troop selection per Conscript Infantry Platoon" (rules-owner
    // clarification 2026-06-22: 1 OTHER Troops slot PER CIP, not a single flat +1 — 2 CIPs allow
    // 2 other Troops selections; the CIP itself doesn't count toward that "other" total).
    if (state.archetype === 'Whiteshields') {
      const cipCount = state.army.filter(i => !i.factionSource && i.unitName === 'Conscript Infantry Platoon').length;
      const otherTroopsCount = state.army.filter(i =>
        !i.factionSource &&
        i.unitName !== 'Conscript Infantry Platoon' &&
        getEffectiveSlotFor(i, rule) === 'Troops' &&
        countsTowardOwnSlot(i, state.army)
      ).length;
      if (otherTroopsCount > cipCount) {
        items.push({
          type: 'error',
          text: `Whiteshields: only 1 other Troop selection per Conscript Infantry Platoon (have ${otherTroopsCount} other Troops, ${cipCount} Conscript Infantry Platoon).`,
        });
      }
    }

    // No legacy/traits when archetype forbids them
    if (rule.noLegacy && (state.legacy || state.legacy2)) {
      items.push({ type: 'error', text: T('valNoLegacyAllowed', { archetype: cleanArchetypeName(state.archetype) }) });
    }
    if (rule.noTraits && state.traitPool.length > 0) {
      items.push({ type: 'error', text: T('valNoTraitsAllowed', { archetype: cleanArchetypeName(state.archetype) }) });
    }

    // Daemonkin: all units must share the same Chaos Mark
    // Only check PRIMARY units — the archetype-injected Daemon units (factionSource ===
    // rule.alliedFaction, i.e. 'chaos_daemons') can have different gods' marks (e.g.
    // Bloodletters=Khorne alongside Plaguebearers=Nurgle is valid for the Daemon side). A
    // GENUINELY separate, user-picked Allied Detachment (factionSource === state.alliedFaction,
    // a completely different mechanism — see the same isTrueAllyUnit/isTrueAllyEntry distinction
    // used elsewhere for HH/Legio Titanicus) is neither side of this CSM/Daemon split and must
    // stay out of both counts below, not get miscounted as "the Daemon side" just because it also
    // carries a factionSource.
    if (state.archetype === 'Daemonkin') {
      const isDaemonkinDaemon = (i: RosterEntry) => i.factionSource === rule.alliedFaction;
      const isDaemonkinMain = (i: RosterEntry) => !i.factionSource;
      const marks = new Set<string>();
      for (const item of state.army) {
        if (!isDaemonkinMain(item)) continue;
        const u = resolveUnit(item, data);
        const m = u?.locked_mark ?? item.mark;
        if (m) marks.add(m);
      }
      if (marks.size > 1) {
        items.push({
          type: 'error',
          text: `Daemonkin: all units must share the same Chaos Mark (found: ${[...marks].join(', ')}).`,
        });
      }
      // At least 1 HQ from each codex (CSM and allied Daemons). The Daemon side has no archetype
      // selection of its own in this UI — state.alliedArchetype only reflects a genuinely separate
      // Allied Detachment's archetype, which is '' (→ no slot remap) in the common Daemonkin case.
      const alliedRule = getArchetypeRule(state.alliedArchetype);
      const hasMainHq = state.army.some(i =>
        isDaemonkinMain(i) && getEffectiveSlotFor(i, rule) === 'HQ',
      );
      const hasAlliedHq = state.army.some(i =>
        isDaemonkinDaemon(i) && getEffectiveSlotFor(i, alliedRule) === 'HQ',
      );
      if (state.army.length > 0 && !(hasMainHq && hasAlliedHq)) {
        items.push({
          type: 'warn',
          text: 'Daemonkin: requires at least 1 HQ from each Codex (CSM and Daemons).',
        });
      }
      // Codex balance: no more than +1 unit from one codex over the other
      const mainCount = state.army.filter(isDaemonkinMain).length;
      const alliedCount = state.army.filter(isDaemonkinDaemon).length;
      if (Math.abs(mainCount - alliedCount) > 1) {
        const more = mainCount > alliedCount ? 'CSM' : 'Daemons';
        const less = mainCount > alliedCount ? 'Daemons' : 'CSM';
        // The real difference, not the excess over the limit: GitHub #285 had 2 more units and the message said 1.
        items.push({
          type: 'error',
          text: `Daemonkin: ${more} has ${Math.abs(mainCount - alliedCount)} more unit(s) than ${less} — max difference is 1.`,
        });
      }
      // "All units in the army must have or purchase the 'Daemon' or 'Greater Daemon' ability" (GitHub #280). The Chaos Space Marine
      // side gets it from its datasheet (Possessed, Adept of Possession), an option (Exalted Eightbound) or an Armory item (Daemonic
      // aura, Daemonic possession, Doombike); the Chaos Daemons side always has it.
      const isDaemonAbility = (a: string) => /^(Greater )?Daemon$/i.test(a.trim());
      const lacksDaemon = new Set<string>();
      for (const item of state.army) {
        if (!isDaemonkinMain(item)) continue;
        const u = resolveUnit(item, data);
        if (!u) continue;
        const native = (u.abilities ?? []).some(a => String(a).split(/,(?![^(]*\))/).some(t => isDaemonAbility(t.split(':')[0])));
        if (native) continue;
        // "If it has the 'Daemon' (or 'Greater Daemon') keyword for any reason it is a valid unit choice" (Unwise, 2026-11-21).
        if (entryHasKeyword(u, item, 'Daemon', rule) || entryHasKeyword(u, item, 'Greater Daemon', rule)) continue;
        const rp = resolveUnitProfile(item, u, state, data);
        const bought = rp.equipMods.grantedAbilities.some(isDaemonAbility)
          || rp.optionAbilities.some(t => /["“](Greater )?Daemon["”]/i.test(t));
        if (!bought) lacksDaemon.add(item.unitName);
      }
      if (lacksDaemon.size > 0) {
        items.push({
          type: 'error',
          text: `Daemonkin: every unit must have or buy the "Daemon" or "Greater Daemon" ability — missing on: ${[...lacksDaemon].join(', ')}.`,
        });
      }
    }
  }

  // Chosen: limited to 1 unit per HQ selection ("For every HQ selection, 1 Chosen unit allowed")
  const chosenCount = state.army.filter(i => !i.factionSource && i.unitName === 'Chosen').length;
  if (chosenCount > 0) {
    const hqCount = state.army.filter(i =>
      !i.factionSource && getEffectiveSlotFor(i, rule) === 'HQ',
    ).length;
    if (chosenCount > hqCount) {
      items.push({
        type: 'error',
        text: `Chosen: you may include ${hqCount} Chosen unit(s) — one per HQ selection (have ${chosenCount}).`,
      });
    }
  }

  // Per-selection caps read off the datasheet sentence ("For every Dracon (HQ) selection, the army may include one Kabalite
  // Trueborn unit."), for the units that had no block of their own like Chosen above. An archetype may lift the cap
  // (Dark Eldar "Trueborn Raid": no longer limited to one per Dracon).
  {
    const isHq = (e: RosterEntry) => getEffectiveSlotFor(e, rule) === 'HQ';
    const doneCap = new Set<string>();
    for (const item of state.army) {
      if (item.factionSource || doneCap.has(item.unitName)) continue;
      const u = resolveUnit(item, data);
      if (!u || !textDriven(data.faction, u.name, 'cap')) continue;
      doneCap.add(item.unitName);
      if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueLimit?.includes(item.unitName)) continue;
      const lim = textLimitsOf(u).find(l => l.kind === 'cap');
      if (!lim || lim.kind !== 'cap') continue;
      const have = state.army.filter(e => !e.factionSource && e.unitName === item.unitName).length;
      const allowed = anchorCount(lim.anchor, state.army, isHq);
      if (have > allowed) {
        items.push({ type: 'error', text: `${u.name}: you may include ${allowed} ${u.name} unit(s) — one per HQ selection (have ${have}).` });
      }
    }
  }

  // Poxwalkers: Slaves of Darkness — cannot outnumber Plague Marine units
  if (data.faction === 'Chaos Space Marines') {
    const poxCount = state.army.filter(i => !i.factionSource && i.unitName === 'Poxwalkers').length;
    if (poxCount > 0) {
      const plagueCount = state.army.filter(i => !i.factionSource && i.unitName === 'Plague Marines').length;
      if (poxCount > plagueCount) {
        items.push({
          type: 'error',
          text: `Slaves of Darkness: Poxwalkers units (${poxCount}) cannot exceed Plague Marine units (${plagueCount}).`,
        });
      }
    }
  }

  // Iron Within, Iron Without: only for creature models without an existing ward save
  const ironWithinActive = state.traitPool.includes('Iron Within, Iron Without');
  if (ironWithinActive) {
    // Armory items that grant a ward save
    const INV_SAVE_ARMORY_ITEMS = new Set(['Bionics', 'Daemonic aura', 'Daemonic possession', 'Cataphractii armor', 'Terminator armor']);
    for (const item of state.army) {
      if (item.factionSource && !isSupplItem(item)) continue; // trait applies only to primary army units (+ integrated supplement)
      const u = resolveUnit(item, data) ?? (isSupplItem(item) && alliedData ? resolveUnit(item, alliedData) : null);
      if (!u || u.is_vehicle) continue; // vehicles use the Iron Repair effect, not inv save
      // Check datasheet abilities for inv save — uses parseInvSaveFromAbilities for consistency
      // with the InvSv stat display (same source of truth).
      const hasInvFromDatasheet = parseInvSaveFromAbilities(ownWardAbilities(u, item)) !== null;
      // Check armory selections for inv-save items
      const hasInvFromArmory = item.armory.some(a => INV_SAVE_ARMORY_ITEMS.has(a.itemName));
      if (hasInvFromDatasheet || hasInvFromArmory) {
        items.push({
          type: 'warn',
          text: T('valIronWithin', { unit: item.unitName }),
        });
      }
    }
  }

  // Choice mark restrictions — "(X only)" in choice names (e.g. "Plague spewer (Nurgle only)")
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const mark = u.locked_mark ?? (rule?.forcedMark ?? null) ?? item.mark;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if ((item.optionQty?.[gi]?.[ci] ?? 0) === 0) return;
        const restriction = c.name.match(/\((\w+)\s+only\)/i)?.[1];
        if (!restriction) return;
        if (restriction.toLowerCase() !== (mark ?? '').toLowerCase()) {
          items.push({
            type: 'error',
            text: T('valChoiceMarkRestriction', { unit: item.unitName, choice: c.name, requiredMark: restriction, currentMark: mark ?? 'none' }),
          });
        }
      });
    });
  }

  // Keyword-gated option groups (available_if): a selected option whose condition fails is invalid.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // Use the same priority as the resolver: locked mark > archetype forcedMark > chosen mark.
    // Scoped to the item's OWN detachment: an allied unit's forcedMark and scope-'archetype'
    // conditions come from the ALLY's archetype, never the primary's.
    const itemRule = effectiveRuleFor(item, state);
    const mark = u.locked_mark ?? (itemRule?.forcedMark ?? null) ?? item.mark;
    u.option_groups.forEach((g, gi) => {
      if (!g.available_if) return;
      const selected = Object.entries(item.optionQty?.[gi] ?? {}).some(([, v]) => (v ?? 0) > 0);
      if (selected && !isOptionAvailable(g.available_if, mark, u.keywords, data.faction, effectiveArchetypeFor(item, state), !!item.blackCrusadeHQ || hasAllMarksVariant(item, u))) {
        const reason = g.available_if.scope === 'unit'
          // "(Nurgle only)" is an instanceOf: the option NEEDS the mark. Only a notInstanceOf ("if no Mark of Khorne is taken") is "not available with" it.
          ? T(g.available_if.type === 'instanceOf' ? 'valOptionRequiresMark' : 'valOptionNotAvailableMark', { unit: item.unitName, header: g.header, mark: g.available_if.keyword })
          : g.available_if.scope === 'archetype'
            ? T('valOptionRequiresArchetype', { unit: item.unitName, header: g.header, archetype: g.available_if.keyword })
            : T('valOptionOnlyInArmy', { unit: item.unitName, header: g.header, keyword: g.available_if.keyword });
        items.push({ type: 'error', text: reason });
      }
    });
    // Inquisitor: "May be upgraded to ONE of the following: Priest +5, Psyker +5." Production
    // carries them as two independent inline toggles, so both could be ticked for +10. Enforced
    // here rather than by merging the two groups into one: `optionQty` is keyed by group INDEX,
    // and renumbering them would silently drop the upgrade (and its points) from every saved list
    // that already has one.
    if (u.name === 'Inquisitor') {
      const ticked = u.option_groups
        .map((g, gi) => ({ g, gi }))
        .filter(({ g, gi }) => /upgraded to a (priest|psyker)/i.test(g.header)
          && !!item.optionQty?.[gi]?.['__inline']);
      if (ticked.length > 1) {
        items.push({ type: 'error', text: T('valInquisitorOneUpgrade', { unit: item.unitName }) });
      }
    }
    // Selection-gated groups (requires_choice): a swap for a weapon the model does not start with
    // is only legal once a choice that grants it is selected. The UI hides the group, so this only
    // fires on a list loaded or imported with the selection already in it.
    u.option_groups.forEach((g, gi) => {
      if (!g.requires_choice?.length) return;
      const selected = Object.entries(item.optionQty?.[gi] ?? {}).some(([, v]) => (v ?? 0) > 0);
      if (!selected) return;
      const granted = u.option_groups.some((og, ogi) => og !== g && og.choices.some((c, ci) =>
        g.requires_choice!.includes(c.name) && (item.optionQty?.[ogi]?.[ci] ?? 0) > 0));
      if (!granted) {
        items.push({ type: 'error', text: T('valOptionRequiresChoice', {
          unit: item.unitName, header: g.header, choices: g.requires_choice.join(' / '),
        }) });
      }
    });
  }

  // Black Crusade trait: one chosen HQ carries all four Chaos god marks simultaneously
  const blackCrusadeActive = state.traitPool.includes('Black Crusade');
  if (blackCrusadeActive) {
    const bcChampions = state.army.filter(item => {
      if (item.factionSource) return false;
      const effSlot = getEffectiveSlotFor(item, rule);
      return effSlot === 'HQ' && item.blackCrusadeHQ;
    });

    if (bcChampions.length === 0) {
      items.push({
        type: 'warn',
        text: T('valBlackCrusadeNoChampion'),
      });
    } else if (bcChampions.length > 1) {
      items.push({
        type: 'error',
        text: T('valBlackCrusadeTooMany', { count: bcChampions.length }),
      });
    } else {
      const champion = bcChampions[0];
      const u = resolveUnit(champion, data);
      if (u?.locked_mark) {
        items.push({
          type: 'error',
          text: T('valBlackCrusadeLockedMark', { unit: champion.unitName }),
        });
      } else {
        items.push({
          type: 'ok',
          text: T('valBlackCrusadeChampionOk', { unit: champion.unitName }),
        });
      }
    }
  }

  // Horus Heresy: an archetype that "can only be selected with the Legacy of X" (data-driven, see lib/legacyGatedChoices.ts).
  // The traits are open to every Legion (Rigzar 2026-11-01).
  {
    const needLegacy = archetypeRequiredLegacy(data.archetypes.find(a => a.name === state.archetype), data.faction);
    if (needLegacy && needLegacy !== state.legacy) {
      items.push({ type: 'error', text: `${state.archetype} can only be selected with the ${needLegacy}.` });
    }
  }

  // A Legacy tied to an archetype (the Legacy of the Sundered: Blackshields only)
  for (const ln of [state.legacy, state.legacy2]) {
    const need = ln ? data.legacies.find(l => l.name === ln)?.requires_archetype : null;
    if (need && state.archetype !== need) items.push({ type: 'error', text: `${ln} can only be taken with the ${need} archetype.` });
  }

  // a third Legacy only with an archetype that has three (Horus Heresy Shattered Legions)
  // "Select one improvement" traits: the effect only applies once the army has picked one (Dominic 2026-11-15).
  for (const tn of state.traitPool ?? []) {
    if (traitSubOptions(tn).length && !state.traitSubChoices?.[tn]) items.push({ type: 'warn', text: `${tn}: choose its improvement in the army setup (${traitSubOptions(tn).join(', ')}).` });
  }
  if (state.legacy3 && !rule?.threeLegacies) items.push({ type: 'error', text: `A third Legacy (${state.legacy3}) can only be taken with an archetype that allows three Legacies.` });
  // 2nd legacy requires a "enables_second_legacy" trait to be active
  if (state.legacy2 && !rule?.twoLegacies && !state.traitPool.some(n => data.traits.find(t => t.name === n)?.enables_second_legacy)) {
    items.push({ type: 'error', text: T('val2ndLegacyRequiresTrait') });
  }

  // Legacy mark restriction: Alpha Legion, Iron Warriors, Night Lords can only take Undivided or no-mark units.
  const MARK_RESTRICTED_LEGACIES = new Set(['Legacy of the Hydra', 'Legacy of the Iron Lord', 'Legacy of the Night Haunter', 'Legacy of the Tyrant']);
  const activeMarkRestrictedLegacy = [state.legacy, state.legacy2].find(l => l && MARK_RESTRICTED_LEGACIES.has(l));
  if (activeMarkRestrictedLegacy) {
    const FORBIDDEN_MARKS: Set<string> = new Set(CHAOS_MARKS_GOD);
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      const mark = u?.locked_mark ?? item.mark;
      if (mark && FORBIDDEN_MARKS.has(mark)) {
        items.push({
          type: 'error',
          text: `${activeMarkRestrictedLegacy}: ${item.unitName} has the Mark of ${mark} — only Undivided or no mark is allowed with this Legacy.`,
        });
      }
    }
  }

  // Mixed Warband: each unit may only select items from ONE legacy armory
  const isMixedWarbandActive = !!rule?.twoLegacies || state.traitPool.some(n =>
    data.traits.find(t => t.name === n)?.enables_second_legacy
  );
  if (isMixedWarbandActive && state.legacy2) {
    const legacyArmoryKeys = new Set(
      [state.legacy, state.legacy2]
        .filter(Boolean)
        .map(name => data.legacies.find(l => l.name === name)?.armory_key)
        .filter((k): k is string => !!k && k in data.armory_legions)
    );
    for (const entry of state.army) {
      const legionSources = new Set(
        entry.armory
          .filter(a => legacyArmoryKeys.has(a.source))
          .map(a => a.source)
      );
      if (legionSources.size > 1) {
        items.push({
          type: 'error',
          text: T('valMixedWarbandMultiLegacy', { unit: entry.unitName }),
        });
      }
    }
  }

  // A Mark's Armoury is open only while the unit carries that Mark (DemonGyro, Discord 2026-12-03:
  // Khorne + Slaanesh gear left on a Nurgle Chaos Lord, no error). The store drops these when the Mark
  // changes; this catches a list saved or imported before it did.
  for (const entry of state.army) {
    const lost = markArmoryLost(entry, resolveUnit(entry, data));
    if (lost.length === 0) continue;
    items.push({
      type: 'error',
      text: T('valMarkArmoryStale', { unit: entry.unitName, items: lost.map(a => `${a.itemName} (${a.source})`).join(', ') }),
    });
  }

  // Legacy of the Alien Hunters: RETIRED v0.71 — the 2026-06-14 .ods redefined this Legacy to
  // be a plain armory+universal-equipment grant only ("The army has access to the Death Watch
  // Armory and each model may receive the 'Special ammunition' equipment..."), no longer
  // mentioning Inquisitors/Inquisition/Ordo Xenos at all. The old "must select Ordo Xenos"
  // validator and `grants_faction: 'inquisition'` are both removed; Inquisition access now
  // comes from the new "Chamber Militant" archetype below (see chamberMilitantOrdo() in
  // engine/keywords.ts).

  // Chamber Militant (Space Marines): "Must select 'Legacy of the Alien Hunters'."
  // SOURCE: 2026-06-14 .ods Army Customisation sheet R6.
  if (state.archetype === 'Chamber Militant' && data.faction === 'Space Marines') {
    if (![state.legacy, state.legacy2].includes('Legacy of the Alien Hunters')) {
      items.push({
        type: 'error',
        text: T('valChamberMilitantNoLegacy'),
      });
    }
  }

  // Demon Hunters (Grey Knights): RETIRED v0.71 — superseded by the "Chamber Militant"
  // archetype (2026-06-14 .ods Army Customisation sheet R5), which is opt-in and grants
  // Inquisition access "as if 'Ordo Malleus' was selected as Legacy" automatically (no
  // per-model armory pick required). See chamberMilitantOrdo() in engine/keywords.ts.

  // Witch hunters (Adepta Sororitas): RETIRED v0.71 — superseded by the "Chamber Militant"
  // archetype (2026-06-14 .ods Army Customisation sheet R5), which is opt-in and grants
  // Inquisition access "as if 'Ordo Hereticus' was selected as Legacy" automatically (no
  // per-model armory pick required). See chamberMilitantOrdo() in engine/keywords.ts.

  // Inquisition: the old per-model "Ordo Hereticus/Malleus/Xenos" armory-item pick (and its
  // mutual-exclusivity validator, ki-inquisition-ordo-exclusivity-01) was REMOVED 2026-06-23
  // per ki-inquisition-army-customisation-replace-01 — the canonical Inquisition.ods has no
  // such items at all; the army-wide Legacy (Ordo Hereticus/Malleus/Xenos/Minoris) is the sole
  // mechanism now, via inquisitionLegacyOrdoUnlocks() (engine/keywords.ts). Nothing to validate
  // here anymore — a single `legacy` field is structurally exclusive by construction.

  // Inquisition: Ordo Minoris — each Character may select at most 1 item total from the
  // combined Ordo Hereticus/Malleus/Xenos Armory.
  // SOURCE: archetypes.json Legacy "Ordo Minoris" — "Every character model in the army may
  // select a single item from either the Ordo Hereticus, Malleus or Xenos Armory."
  // (The Legacy's second clause — "...the army may include a single Ordo Hereticus, Malleus
  // or Xenos Warband" — is now MOOT: v0.66 merged the 3 per-Ordo Warbands into one
  // Ordo-agnostic "Henchman Warband" with no Ordo gating, so there is nothing left to cap;
  // see ki-inquisition-ordo-minoris-caps-unenforced-01 resolution.)
  if (data.faction === 'Inquisition' && [state.legacy, state.legacy2].includes('Ordo Minoris')) {
    const ORDO_GATED_ITEMS = new Set<string>();
    for (const section of ['weapons', 'equipment', 'daemon_weapons'] as const) {
      for (const item of data.armory_general[section] ?? []) {
        if (item.requires_army_item && ['Ordo Hereticus', 'Ordo Malleus', 'Ordo Xenos'].includes(item.requires_army_item)) {
          ORDO_GATED_ITEMS.add(item.name);
        }
      }
    }
    for (const item of state.army) {
      const u = resolveUnit(item, data);
      if (!u?.is_character || item.retinue) continue;   // Inquisition 1.4: the Legacy "Does not apply to Legendary Retinue"
      const picked = item.armory.filter(a => ORDO_GATED_ITEMS.has(a.itemName));
      if (picked.length > 1) {
        items.push({
          type: 'error',
          text: T('valOrdoMinorisExcess', { unit: item.customName || item.unitName, items: picked.map(a => a.itemName).join(', ') }),
        });
      }
    }
  }

  // Henchman Warband: dynamic specialist-model cap (6, or 12 if attached to an Inquisitor Lord).
  // SOURCE: Inquisition.ods "Henchman Warband" — "An Inquisitor may select up to 6 specialist
  // models for their Warband. An Inquisitor Lord may select up to 12 specialist models for
  // their Warband."
  {
    const hasInquisitorLord = state.army.some(item => {
      if (item.unitName !== 'Inquisitor') return false;
      const u = resolveUnit(item, data);
      if (!u) return false;
      return u.option_groups.some((g, gi) =>
        g.variant_link === 'Inquisitor Lord' && !!(item.optionQty?.[gi]?.['__inline']),
      );
    });
    // Inquisition "Sector Lord" (Army Customisation; the archetype the author added in August 2026
    // as "Sector Protector" and renamed with the September 2026 codex 1.01 — see
    // RENAMED_ARCHETYPES). Codex 1.01, verbatim: "Henchman Warbands consisting of 5+ Acolytes can
    // be taken without requiring an Inquisitor and when done so have a size of 5-10 specialists."
    // That replaces the Inquisitor-derived cap outright — the Warband no longer hangs off an
    // Inquisitor at all, so neither the 6 nor the Lord's 12 apply. The 5+ ACOLYTES clause is new in
    // 1.01: the old wording asked only for 5 specialists of any kind.
    const sectorLord = state.archetype === 'Sector Lord';
    // Imperial Navy: "A Rogue Trader may select up to 6 specialist models for their Warband. A Rogue
    // Trader Majoris may select up to 12." and "Every Rogue Trader may select a single Henchman Warband".
    const hasMajoris = state.army.some(item => {
      if (item.unitName !== 'Rogue Trader') return false;
      const u = resolveUnit(item, data);
      return !!u && u.option_groups.some((g, gi) => g.variant_link === 'Rogue Trader Majoris' && !!(item.optionQty?.[gi]?.['__inline']));
    });
    const cap = sectorLord ? 10 : (hasInquisitorLord || hasMajoris ? 12 : 6);
    if (data.faction === 'Imperial Navy') {
      const warbands = state.army.filter(i => i.unitName === 'Henchman Warband').length;
      const traders = state.army.filter(i => i.unitName === 'Rogue Trader').length;
      if (warbands > traders) items.push({ type: 'error', text: T('valNavyWarbandPerTrader', { warbands, traders }) });
    }
    for (const item of state.army) {
      if (item.unitName !== 'Henchman Warband') continue;
      if (sectorLord && item.size < 5) {
        items.push({ type: 'error', text: T('valSectorProtectorWarbandMin', { count: item.size }) });
      }
      if (sectorLord) {
        const acolytes = item.modelSizes?.['Acolyte'] ?? 0;
        if (acolytes < 5) {
          items.push({ type: 'error', text: T('valSectorLordAcolytes', { count: acolytes }) });
        }
      }
      if (item.size > cap) {
        items.push({
          type: 'error',
          text: T(data.faction === 'Imperial Navy' && hasMajoris ? 'valHenchmanWarbandCapMajoris' : hasInquisitorLord || hasMajoris ? 'valHenchmanWarbandCapLord' : 'valHenchmanWarbandCap', { cap, count: item.size }),
        });
      }
    }
  }

  // Legendary Retinue (Imperial Navy 1.1 / Inquisition 1.3, HQ): up to 4 Infantry HQ models of other codices, at
  // most one per codex, none unique per army, shopping only in their own armouries and never for unique equipment.
  {
    const members = state.army.filter(e => e.retinue);
    if (members.length > 0) {
      const allowed = retinueFactionKeys(data.faction, state.archetype);
      // Inquisition sheet 1.6: "Can only be selected if an Inquisitor is selected as well."
      // Inquisition 1.6: "Can only be selected if an Inquisitor is selected as well."; Imperial Navy 1.3: "...if a Rogue Trader is...".
      const retinueLead = data.faction === 'Inquisition' ? 'Inquisitor' : data.faction === 'Imperial Navy' ? 'Rogue Trader' : null;
      if (retinueLead && !state.army.some(e => !e.retinue && !e.factionSource && e.unitName === retinueLead)) {
        items.push({ type: 'error', text: T('valRetinueNeedsInquisitor', { unit: retinueLead }) });
      }
      // "You may select up to 4 MODELS": each member is one model, never a squad (a T'au Sub-commander has a 1-2 range of its own).
      for (const m of members) {
        const mu = data.allied?.[m.factionSource ?? '']?.units[m.unitName];
        const least = Math.max(1, (mu?.models ?? []).reduce((n, x) => n + x.min, 0));
        if ((m.size ?? 1) > least) items.push({ type: 'error', text: T('valRetinueOneModel', { unit: m.customName || m.unitName, count: m.size }) });
      }
      if (members.length > RETINUE_MAX_MODELS) items.push({ type: 'error', text: T('valRetinueMax', { max: RETINUE_MAX_MODELS, count: members.length }) });
      const perFaction = new Map<string, number>();
      for (const m of members) perFaction.set(m.factionSource ?? '', (perFaction.get(m.factionSource ?? '') ?? 0) + 1);
      for (const [key, n] of perFaction) if (n > 1) items.push({ type: 'error', text: T('valRetinueFactionTwice', { faction: factionLabel(key), count: n }) });
      for (const m of members) {
        const key = m.factionSource ?? '';
        const name = m.customName || m.unitName;
        if (!allowed.includes(key)) { items.push({ type: 'error', text: T('valRetinueFactionNotAllowed', { unit: name, faction: factionLabel(key) }) }); continue; }
        if (key === state.alliedFaction) items.push({ type: 'error', text: T('valRetinueSameAsAlly', { faction: factionLabel(key) }) });
        const fd = data.allied?.[key];
        const u = fd?.units[m.unitName];
        if (fd && u && (!(fd.slot_to_units['HQ'] ?? []).includes(m.unitName) || !retinueEligible(u))) {
          items.push({ type: 'error', text: T('valRetinueUnitNotAllowed', { unit: name }) });
        }
        const armoury = [...(fd?.armory_general?.weapons ?? []), ...(fd?.armory_general?.equipment ?? [])];
        const unique = m.armory.filter(a => {
          const it = armoury.find(x => x.name === a.itemName);
          return !!it && (isUniqueEquipment(it.desc) || isUniqueEquipment(it.abilities));
        }).map(a => a.itemName);
        if (unique.length > 0) items.push({ type: 'error', text: T('valRetinueUnique', { unit: name, items: unique.join(', ') }) });
      }
    }
  }

  // Legacy armory item restrictions — "Only for X" text in armory items (grounded in each armory HTML).
  // e.g. Iron Warriors: "Only for Warpsmiths"; Word Bearers: "Only for Dark Apostles";
  //      Black Legion: "Only for models with the Mark of Khorne".
  // Applies when the relevant legacy is active (primary or secondary).
  for (const [armoryKey, restrictions] of Object.entries(CSM_LEGACY_ITEM_RESTRICTIONS)) {
    const legacyActive = [state.legacy, state.legacy2].some(leg => {
      const l = data.legacies.find(x => x.name === leg);
      return l?.armory_key === armoryKey;
    });
    if (!legacyActive) continue;
    for (const { itemName, restriction, unitFilter } of restrictions) {
      for (const entry of state.army) {
        if (!entry.armory.some(a => a.itemName === itemName && a.source === armoryKey)) continue;
        const unit = resolveUnit(entry, data);
        if (!unit) continue;
        // Mark-based restriction (Heavy bolter Black Legion)
        if (armoryKey === 'Black Legion' && itemName === 'Heavy bolter') {
          const effMark = unit.locked_mark ?? entry.mark;
          if (effMark !== 'Khorne') {
            items.push({ type: 'error', text: T('valCsmLegacyKhorne', { armory: armoryKey, item: itemName, unit: entry.unitName, mark: effMark ?? 'none' }) });
          }
          continue;
        }
        // Unit-name restriction (Only for Warpsmiths / Only for Dark Apostles)
        if (!unitFilter(entry.unitName)) {
          items.push({ type: 'error', text: T('valCsmLegacyUnitRestrict', { armory: armoryKey, item: itemName, restriction, unit: entry.unitName }) });
        }
      }
    }
  }

  // Keyword-gated option choices (Tyranid bioforms). The UI refuses to ADD these, but a list
  // saved before the gate existed can still carry one — Tyranids 1.02 made five Advanced
  // Biomorphs unavailable to Basic Bioform units. Say so instead of quietly pricing an illegal
  // pick: the choice stays selectable-to-remove so the player can clear it themselves.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if (!c.requires_keyword) return;
        if ((item.optionQty?.[gi]?.[ci] ?? 0) <= 0) return;
        if (unitMatchesKeyword(u, c.requires_keyword)) return;
        items.push({
          type: 'error',
          text: `${item.unitName}: "${c.name}" needs the ${c.requires_keyword} keyword — remove it.`,
        });
      });
    });
  }

  // Units that are inherently unique (is_unique_per_army group with no variant_link) — e.g. Greater Daemons
  const uniqueUnitCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // An archetype may lift a unit's 1-per-army cap (GK "Chamber of Purity"/"Hall of Champions" —
    // Purifier/Paladin Squads are no longer limited to 1 per army). Use the item's OWN detachment
    // archetype so an ally's rule doesn't leak onto the primary and vice versa.
    if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueLimit?.includes(item.unitName)) continue;
    // A group that is ONE UPGRADE with nothing to pick ("One Kroot Master Shaper per army may be upgraded
    // to a Shaman", "One Mek Boss per army may be equipped with a Shokk attack gun") caps the PURCHASE, not
    // the unit: any number of Master Shapers is fine, only one of them takes the upgrade. It used to make the
    // whole unit unique, so a Kroot army could not field two Master Shapers (reported by Dennis_W).
    const isUniqueUnit = u.option_groups.some(
      g => g.is_unique_per_army && !g.variant_link && g.constraint.type === 'unique_upgrade'
        && !(g.inline_pts != null && g.choices.length === 0),
    );
    // Horus Heresy Primarch: "Each Primarch has the Unique ability (only one of him per army)".
    // "Only one Shield-Captain per army." printed as a line with nothing to pick, with no `is_unique_per_army` flag behind it.
    const uniqueText = textDriven(data.faction, u.name, 'unique') ? textLimitsOf(u).find(l => l.kind === 'unique') : undefined;
    const uniqueByText = !!uniqueText;
    if (isUniqueUnit || u.requires_primarch_legacy || uniqueByText) {
      // A cap named by a family sentence is counted under the family ("Shield-Captain" covers the Jetbike too).
      const capKey = !isUniqueUnit && !u.requires_primarch_legacy && uniqueText?.kind === 'unique' ? uniqueText.label : item.unitName;
      uniqueUnitCounts[capKey] = (uniqueUnitCounts[capKey] ?? 0) + 1;
    }
  }
  for (const [name, count] of Object.entries(uniqueUnitCounts)) {
    if (count > 1) {
      items.push({
        type: 'error',
        text: `${name}: only 1 allowed per army (have ${count}).`,
      });
    }
  }

  // One limit shared by two datasheets: "Only one Leman Russ Tank Commander or Rogal Dorn Tank Commander per army." Each unit is
  // already unique by itself above; this adds the combined count (Imperial Guard 1.9).
  const SHARED_UNIQUE: string[][] = [['Leman Russ Tank Commander', 'Rogal Dorn Tank Commander']];
  for (const names of SHARED_UNIQUE) {
    const have = state.army.filter(i => !i.factionSource && names.includes(i.unitName)).length;
    if (have > 1 && names.every(n => (uniqueUnitCounts[n] ?? 0) <= 1)) {
      items.push({ type: 'error', text: `${names.join(' / ')}: only 1 allowed per army in total (have ${have}).` });
    }
  }

  // The purchase-capped upgrades named above: only one unit in the army may have bought each.
  const uniqueInlineCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!g.is_unique_per_army || g.variant_link || g.constraint.type !== 'unique_upgrade') return;
      if (!(g.inline_pts != null && g.choices.length === 0)) return;
      if (item.optionQty?.[gi]?.['__inline']) {
        const key = `${item.unitName}::${g.header}`;
        uniqueInlineCounts[key] = (uniqueInlineCounts[key] ?? 0) + 1;
      }
    });
  }
  for (const [key, count] of Object.entries(uniqueInlineCounts)) {
    if (count > 1) {
      const [unitName, header] = key.split('::');
      items.push({ type: 'error', text: `${unitName}: only 1 may take this upgrade per army (have ${count}): ${header}` });
    }
  }

  // Unique variant upgrades: only 1 per army (e.g. Chaos Lord, Master of Possession)
  const uniqueVariantCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!g.is_unique_per_army || !g.variant_link) return;
      if (item.optionQty?.[gi]?.['__inline']) {
        uniqueVariantCounts[g.variant_link] = (uniqueVariantCounts[g.variant_link] ?? 0) + 1;
      }
    });
  }
  for (const [variant, count] of Object.entries(uniqueVariantCounts)) {
    if (count > 1) {
      items.push({
        type: 'error',
        text: `${variant}: only 1 may be upgraded per army (have ${count}).`,
      });
    }
  }

  // Unique CHOICES per army (e.g. Necrons Cryptek: "Each specialisation is unique per army" —
  // multiple Crypteks are fine, just never two with the SAME named choice). Keyed by
  // (unitName, choice.name) so it never collides with an unrelated unit's same-named choice.
  const uniqueChoiceCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // Necrons "Canoptek Court" lifts the Cryptek specialisation cap ("Cryptek specialisations are
    // no longer unique"). Read from the item's OWN detachment so an ally's archetype can't lift it.
    if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueChoices?.includes(item.unitName)) continue;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if (!c.unique_per_army) return;
        if (item.optionQty?.[gi]?.[ci]) {
          const key = c.unique_across_units ? `*::${c.name}` : `${item.unitName}::${c.name}`;
          uniqueChoiceCounts[key] = (uniqueChoiceCounts[key] ?? 0) + 1;
        }
      });
    });
  }
  for (const [key, count] of Object.entries(uniqueChoiceCounts)) {
    if (count > 1) {
      const [unitName, choiceName] = key.split('::');
      items.push({
        type: 'error',
        text: unitName === '*' ? `Only 1 "${choiceName}" is allowed per army (have ${count}).` : `${unitName}: only 1 may take "${choiceName}" per army (have ${count}).`,
      });
    }
  }

  // The faction's deployment rule -- Webway strike / Webway raid / Lightning strike / Tellyporta.
  // "For each STARTED 1000 points of game size, one ... unit may be set up..." -- started, so the
  // cap is Math.ceil, never floor. Counts entries whose unit still QUALIFIES, because points.ts
  // and the resolver both ignore the flag on a unit that does not, and a cap that counted them
  // would report an over-spend the player is not being charged for.
  const deployUpRule = getDeploymentUpgrade(data.faction);
  if (deployUpRule) {
    const taken = state.army.filter(i => {
      if (!i.deploymentUpgrade) return false;
      const u = resolveUnit(i, data);
      return !!u && unitMayTakeDeploymentUpgrade(u, deployUpRule);
    }).length;
    const cap = deploymentUpgradeCap(state.pointLimit, deployUpRule);
    if (taken > cap) {
      items.push({
        type: 'error',
        text: `${deployUpRule.name}: only ${cap} unit(s) may be set up this way at ${state.pointLimit} points (have ${taken}).`,
      });
    }
  }

  // "Every enhancement is unique per army." Nineteen relics enumerate 3-4 enhancements (+6" Range,
  // +1 Strength, -1 AP, +1 AT) and say that line; ten of them ALSO say "Can be taken multiple
  // times", so the same model may hold two -- but never the same enhancement, and never one
  // another model in the army has already taken. Reported as GH#136 on the Necrons Tomb world
  // relic: a second copy duplicated the first one's enhancement instead of offering the rest.
  // Checked here rather than only in the picker because a list SAVED before the fix carries the
  // duplicate, and the picker cannot retro-flag it.
  {
    const seen = new Map<string, string>();   // "item|enhancement" -> the unit that has it
    const dupes: string[] = [];
    for (const it of state.army) {
      const u = resolveUnit(it, data);
      if (!u) continue;
      for (const sel of it.armory ?? []) {
        if (!sel.chosenPower) continue;
        const armItem = findArmoryItem(data, sel, !!u.is_vehicle);
        if (!armItem || !enhancementsUniquePerArmy(armItem.desc)) continue;
        const key = `${sel.itemName}|${sel.chosenPower}`;
        const prev = seen.get(key);
        if (prev) dupes.push(`${sel.itemName} "${sel.chosenPower}" (${prev} and ${it.unitName})`);
        else seen.set(key, it.unitName);
      }
    }
    for (const d of dupes) {
      items.push({ type: 'error', text: `Every enhancement is unique per army: ${d}.` });
    }
  }

  // "If no Heavy weapons team is formed, another Guardsman may be equipped with a Special weapon."
  // (Imperial Guard 1.05.ods, Index row 35 + the Infantry Squad and Conscript Infantry Platoon
  // sheets.) The second Special-weapon group EXISTS in our data and its header states the
  // condition in words, but nothing enforced it: a squad could form the Heavy weapons team AND
  // still take the extra Special weapon. Found by the faction-rule coverage sweep, reading the
  // "Weapon team crews" army rule.
  //
  // Driven by the header wording rather than a hand-written unit list, so a third datasheet
  // carrying the same sentence is covered the day it appears. Only TWO have it today.
  for (const it of state.army) {
    const u = resolveUnit(it, data);
    if (!u) continue;
    const groups = u.option_groups ?? [];
    const condIdx = groups.findIndex(g => /if no heavy weapons team is formed/i.test(g.header ?? ''));
    if (condIdx < 0) continue;
    const teamIdx = groups.findIndex(g => /form a heavy weapons team/i.test(g.header ?? ''));
    if (teamIdx < 0) continue;
    const taken = (gi: number) =>
      Object.entries((it.optionQty ?? {})[gi] ?? {}).some(([ci, q]) => ci !== '__inline' && !!q);
    if (taken(teamIdx) && taken(condIdx)) {
      items.push({
        type: 'error',
        text: `${it.unitName}: the extra Special weapon is only available if no Heavy weapons team is formed.`,
      });
    }
  }


  // "An army can contain only one C'tan Shard" (any kind, ods-verbatim on all 4 datasheets) —
  // defense in depth alongside the catalogue's ctanShardCapBlockReason disable.
  if (data.faction === 'Necrons') {
    const ctanShardCount = state.army.filter(i => CTAN_SHARD_NAMES.includes(i.unitName)).length;
    if (ctanShardCount > 1) {
      items.push({
        type: 'error',
        text: `An army can contain only one C'tan Shard, any kind combined (have ${ctanShardCount}).`,
      });
    }
  }

  const freeSlots = computeFreeSlotAdjustments(state.army, data, rule, state);

  // Missions (Skirmish, Unit Restrictions): "All units occupy an Army Organisation slot, even if
  // their rules state otherwise." `slotAdj` below is forced to 0 in Skirmish accordingly — but
  // these notes were printed regardless, so the panel showed a green "Clamavus: 1 of 1 unit
  // exempted from the Elite slot (1 per 500pts of game size, 1250pts → max 2)" directly above the
  // error refusing the list. The player believed the exemption existed and that the count was
  // simply wrong (GitHub #76 — the second report of this shape after #70). The rule was right and
  // the explanation was a lie; say what is actually happening instead.
  if (state.engagement === 'skirmish') {
    if (freeSlots.notes.length > 0) {
      items.push({ type: 'ok', text: T('valSkirmishNoFreeSlots') });
    }
  } else {
    for (const note of freeSlots.notes) {
      items.push({ type: 'ok', text: note });
    }
  }

  // "Cults Abominatioe"/"Execution Force" (Assassins' OWN canonical special rules,
  // data/source/Assassins ENG/Index.html, verbatim): the army may field EITHER a single
  // Assassin (any one of the 4 types, exactly one model) OR one of each of the 4 — no
  // other combination is legal. (The slot-collapse above only models the "counts as a
  // single Elite slot" half of the rule; this enforces the composition itself.)
  const assassinAlignment = getAssassinAccessAlignment(data.faction);
  if (assassinAlignment) {
    const assassinCounts: Record<string, number> = {};
    for (const item of state.army) {
      if (item.factionSource !== 'assassins') continue;
      if (ASSASSIN_NAMES.includes(item.unitName)) {
        assassinCounts[item.unitName] = (assassinCounts[item.unitName] ?? 0) + 1;
      }
    }
    const assassinTypes = Object.keys(assassinCounts);
    const assassinTotal = Object.values(assassinCounts).reduce((a, b) => a + b, 0);
    const isSingleAssassin = assassinTotal === 1;
    const isOneOfEach = assassinTypes.length === 4 && Object.values(assassinCounts).every(c => c === 1);
    if (assassinTotal > 0 && !isSingleAssassin && !isOneOfEach) {
      const ruleName = assassinAlignment === 'chaos' ? 'Cults Abominatioe' : 'Execution Force';
      items.push({
        type: 'error',
        text: T('valAssassinSelectionRule', { ruleName }),
      });
    }
  }

  // AOP slot mins (main faction only — exclude allied units)
  // Summoning (CSM, digest §4b): "Daemons can't fill mandatory AOP selections" — Chaos Daemons
  // codex units (own-army native access via cult archetypes' alliedFaction injection, not a true
  // Allied Detachment, so they aren't caught by the state.alliedFaction/countAllied exclusion
  // above) must not count toward these minimums. Daemonkin explicitly "ignores Summoning"
  // (its ≥1-HQ-from-each-codex rule requires the Daemon HQ to count), so it's exempted.
  const summoningExcl = (data.faction === 'Chaos Space Marines' && state.archetype !== 'Daemonkin')
    ? ['chaos_daemons']
    : undefined;
  const aopState = getAopState(state.army, data, state.engagement, rule, state.alliedFaction,
    state.engagement === 'skirmish' ? undefined : freeSlots, state);
  const aopMult = aopState.taken;
  for (const slot of SLOT_ORDER) {
    if (slot === 'Lords of War') continue; // Escalation: Epic-only + 33% pts cap, handled separately
    const hqLimits = getEffectiveHqLimits(rule, eng.aop.HQ);
    const min = slot === 'HQ' ? hqLimits[0] : eng.aop[slot][0];
    // For integrated supplements (HH Legion), count both primary and supplement units toward the primary AOP.
    const rawUsed = getSlotUsage(state.army, data, slot, rule, state.alliedFaction, alliesShareAop ? undefined : false, state.engagement, summoningExcl, true, state);
    // Skirmish (Missions, Unit Restrictions): "All units occupy an Army Organisation slot, even if
    // their rules state otherwise." That is every free-slot mechanism in the game, not only the
    // Advisor one getSlotUsage already switches off — Royal Court, the Daemon heralds, Geminae
    // Superia, Tyrant Guard, Ethereal Guard, Spiritseer, the Assassins' shared Elite slot, and the
    // rest. At 0-1 Elite and 0-1 HQ a single leaked exemption doubles what the list may field, so
    // the whole adjustment is zeroed rather than each function being taught the engagement.
    const slotAdj = state.engagement === 'skirmish' ? 0
      : slot === 'HQ' ? freeSlots.hq
      : slot === 'Fast Attack' ? freeSlots.fa
      : slot === 'Heavy Support' ? freeSlots.hs
      : slot === 'Elites' ? freeSlots.elites
      : slot === 'Troops' ? freeSlots.troops
      : 0;
    const used = Math.max(0, rawUsed - slotAdj);
    // The minimums grow with the AOPs the list has EARNED, never with the ones it merely overflows into: a list that is
    // over its Elite cap uses a second AOP it has not earned, and asking it for 2 HQ and 4 Troops (a third AOP: 3 HQ
    // and 6 Troops, more HQ than the first AOP's cap even lets it take) only buried the real error under unreachable ones.
    const scaledMin = eng.multiAop ? min * Math.min(aopMult, aopState.unlocked) : min;
    if (scaledMin > 0 && used < scaledMin) {
      items.push({ type: 'error', text: T('valNeedAtLeastSlot', { min: scaledMin, slot, used }) });
      // "Need at least 1 HQ (have 0)" while a Great Unclean One sits in the HQ slot reads like a
      // bug, and was reported as one (GitHub #88). It is the Summoning rule doing its job —
      // "Chaos Daemons can not be used to fulfill mandatory AOP selections" — but the count alone
      // never says so. Same lesson as GH#76: the rule was right and the message taught the player
      // the wrong thing. Only added when a Daemon unit is actually sitting in the slot being
      // complained about, so it explains a specific list rather than lecturing in general.
      if (summoningExcl && state.army.some(i =>
        i.factionSource === 'chaos_daemons' &&
        getEffectiveSlotFor(i, rule) === slot)) {
        items.push({ type: 'warn', text: T('valSummoningNoMandatoryAop', { slot }) });
      }
    }
  }

  // Troops 25% — archetype may restrict which Troops count (main faction only)
  if (state.army.length > 0 && total > 0) {
    // Troops from the Allied Detachment DO count towards the requirement (rules clarification): the
    // primary and allied detachments share ONE common 25% of the point limit — they do not each
    // fulfil 25% individually. So every Troops-slot unit counts, using its OWN detachment's
    // archetype for the slot remap / "only X Troops count" restriction (allied units use the allied
    // archetype, which normally has no such restriction).
    const baseTroopsPts = state.army
      .filter(i => {
        const u = resolveUnit(i, data) ?? (isSupplItem(i) && alliedData ? resolveUnit(i, alliedData) : null);
        if (!u) return false;
        const iRule = getArchetypeRule(effectiveArchetypeFor(i, state));
        // The SAME effective slot the rest of the engine uses, opt-ins included. Necron Canoptek
        // Scarabs "may be selected as Troops"; their printed slot is Fast Attack, so reading only
        // the printed slot meant a Scarab unit that IS a Troops selection contributed nothing to
        // the 25% requirement (GH#130). The codex's other half -- "Can't be a mandatory unit
        // selection" -- is about the AOP MINIMUM and is enforced separately, by `excludeSlotOptIns`
        // in getSlotUsage; it is not about the points share.
        const slot = applyPlatoonSlotOverride(i, state.army, applyVariantSlotOverride(i, u, getEffectiveSlotFor(i, iRule), iRule));
        if (slot !== 'Troops') return false;
        return countsTroops(i.unitName, u.locked_mark, iRule);
      })
      .reduce((s, i) => {
        const u = resolveUnit(i, data) ?? (isSupplItem(i) && alliedData ? resolveUnit(i, alliedData) : null);
        return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
      }, 0);
    // Transport vehicles "from Mechanised Infantry" count toward the 25% Troops requirement
    // (Imperial Guard 1.01.ods): 50% of their point cost BY DEFAULT, raised to 75% by the
    // "Mechanised Company" archetype. Transports aren't parent-linked in the roster model, so
    // this counts up to (number of Mechanised Infantry units) Dedicated Transport entries —
    // each Mechanised Infantry "must select a transport" — taking the most expensive ones.
    const isImperialGuard = data.faction === 'Imperial Guard';
    const mechInfCount = isImperialGuard
      ? state.army.filter(i =>
          i.unitName === 'Mechanised Infantry' &&
          !(state.alliedFaction && isAlliedEntry(i, state.alliedFaction) && !isSupplItem(i)),
        ).length
      : 0;
    const transportPct = state.archetype === 'Mechanised Company' ? 0.75 : 0.5;
    const transportBonus = mechInfCount > 0
      ? state.army
          .filter(i => {
            if (state.alliedFaction && isAlliedEntry(i, state.alliedFaction) && !isSupplItem(i)) return false;
            return i.slot === 'Dedicated Transport';
          })
          .map(i => {
            const u = resolveUnit(i, data);
            return u ? computeUnitPoints(i, u, state.archetype, factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0;
          })
          .sort((a, b) => b - a)
          .slice(0, mechInfCount)
          .reduce((s, pts) => s + Math.floor(pts * transportPct), 0)
      : 0;
    const troopsPts = baseTroopsPts + transportBonus;
    // Canon (Missions.txt: "25% of the point limit"; Core Rules 1.261 now says the same, having
    // previously said "25% of the played points" — the two documents agree as of this revision) —
    // the denominator is the agreed GAME SIZE, not the points currently mustered. A half-built
    // 1688/2500 army must still plan its Troops against 2500, so basing the % on the running total
    // is misleading (reported by a player). The primary + allied detachments share ONE common
    // requirement against the full limit (allied Troops are in the numerator above), so the
    // denominator is the whole point limit. Falls back to the current total if no limit is set.
    const ratioBase = state.pointLimit > 0 ? state.pointLimit : total;
    const ratio = ratioBase > 0 ? troopsPts / ratioBase : 1;
    const label = (rule && rule.troopsCount !== 'all')
      ? `Qualifying Troops (${rule.troopsCount === 'locked' ? 'locked mark' : rule.troopsRemap.join('/')})`
      : 'Troops';
    // Reported as a bug and it is not one, but the wording caused it: the percentage is Troops
    // over the POINT LIMIT, and a reader takes it as Troops over the army. An army of nothing but
    // Cultists was told it was "9% Troops", which is plainly false — it was 100% Troops and 9% of
    // a 1000-point game. Say it in points instead, where there is nothing to misread.
    // An archetype can lower the share ("The army only needs to spend 15% of its points on Troops").
    const minRatio = rule?.troopsMinRatio ?? eng.minTroopsRatio;
    const needPts = Math.ceil(ratioBase * minRatio);
    if (ratio < minRatio) {
      items.push({
        type: 'error',
        text: T('valTroopsRatioFail', { label, havePts: troopsPts, needPts, limit: ratioBase, pct: Math.round(minRatio * 100) }),
      });
    } else {
      items.push({ type: 'ok', text: T('valTroopsRatioOk', { label, havePts: troopsPts, needPts, limit: ratioBase }) });
    }
  }

  // ── Allied Detachment's OWN archetype composition rules ──────────────────
  // The primary army's archetype validation above (forcedMark, Troops 25%, noLegacy/noTraits)
  // only ever ran against `state.archetype`/`state.army` as a whole, with no equivalent pass for
  // the ally's OWN `state.alliedArchetype` against its own units (`item.factionSource ===
  // state.alliedFaction`) — so picking e.g. Plaguehost as the ALLY's archetype never enforced
  // "all units must carry the Mark of Nurgle" or "only Mark-of-Nurgle units count towards the
  // ally's own 25% Troops requirement" at all. Mirrors the primary checks, scoped to the ally's
  // own sub-army and its own points total (the ally is excluded from the PRIMARY's 25% Troops
  // calculation above, so it needs this separate calculation against its own total, not the
  // combined one). Reported live 2026-06-23.
  // FOLLOW-UP (2026-06-23): added the remaining primary-side archetype rule types this block
  // used to skip — bannedUnits/bannedSlots/allowedUnitsOnly/requiresHqUnit/hqAllowed — mirroring
  // their primary equivalents above 1:1, scoped to `allyItems`/`allyRule` instead of the whole
  // army/primary rule.
  if (state.alliedFaction && state.alliedArchetype) {
    const allyRule = getArchetypeRule(state.alliedArchetype);
    const allyItems = state.army.filter(i => isAlliedEntry(i, state.alliedFaction));
    const allyLabel = cleanArchetypeName(state.alliedArchetype);

    if (allyRule) {
      for (const item of allyItems) {
        if (allyRule.bannedUnits.includes(item.unitName)) {
          items.push({ type: 'error', text: T('valAllyArchetypeUnitNotAllowed', { archetype: allyLabel, unit: item.unitName }) });
        }
      }
      if (allyRule.allowedUnitsOnly.length > 0 || allyRule.closedPrimaryRoster) {
        for (const item of allyItems) {
          if (allyRule.closedPrimaryRoster || !allyRule.allowedUnitsOnly.includes(item.unitName)) {
            items.push({ type: 'error', text: T('valAllyArchetypeNotInAllowedList', { archetype: allyLabel, unit: item.unitName }) });
          }
        }
      }
      if (allyRule.bannedSlots.length > 0) {
        for (const item of allyItems) {
          if (allyRule.bannedSlots.includes(item.slot)) {
            items.push({ type: 'error', text: T('valAllyArchetypeSlotNotAllowed', { archetype: allyLabel, slot: item.slot, unit: item.unitName }) });
          }
        }
      }
      if (allyRule.requiresHqUnit) {
        const hasRequiredHq = allyItems.some(item => {
          const effSlot = getEffectiveSlotFor(item, allyRule);
          return effSlot === 'HQ' && item.unitName.toLowerCase().includes(allyRule.requiresHqUnit!.toLowerCase());
        });
        if (!hasRequiredHq) {
          items.push({ type: 'error', text: T('valAllyArchetypeRequiresHqUnit', { archetype: allyLabel, hqUnit: allyRule.requiresHqUnit }) });
        }
      }
      if (allyRule.hqAllowed.length > 0) {
        for (const item of allyItems) {
          const effSlot = getEffectiveSlotFor(item, allyRule);
          if (effSlot === 'HQ') {
            const allowed = allyRule.hqAllowed.some(name => item.unitName.toLowerCase().includes(name.toLowerCase()));
            if (!allowed) {
              items.push({ type: 'error', text: T('valAllyArchetypeHqNotAllowed', { archetype: allyLabel, unit: item.unitName, allowed: allyRule.hqAllowed.join(', ') }) });
            }
          }
        }
      }
      if (allyRule.requiresHqUpgrade) {
        const { unitNameContains, choiceName } = allyRule.requiresHqUpgrade;
        const hasRequiredHqUpgrade = allyItems.some(item => {
          const effSlot = getEffectiveSlotFor(item, allyRule!);
          if (effSlot !== 'HQ' || !item.unitName.toLowerCase().includes(unitNameContains.toLowerCase())) return false;
          if (item.armory.some(a => a.itemName === choiceName)) return true;
          const u = resolveUnit(item, data);
          if (!u) return false;
          return u.option_groups.some((g, gi) => g.choices.some((c, ci) =>
            c.name === choiceName && (item.optionQty?.[gi]?.[ci] ?? 0) > 0,
          ));
        });
        if (!hasRequiredHqUpgrade) {
          items.push({ type: 'error', text: `${allyLabel}: requires an HQ "${unitNameContains}" with the "${choiceName}" upgrade.` });
        }
      }
      if (allyRule.requireVetAbilities) {
        for (const item of allyItems) {
          const u = resolveUnit(item, data);
          if (u && !u.has_veteran_abilities) {
            items.push({ type: 'error', text: T('valAllyArchetypeNoVetAbilities', { archetype: allyLabel, unit: item.unitName }) });
          }
        }
      }
    }

    if (allyRule?.forcedMark) {
      for (const item of allyItems) {
        const u = resolveUnit(item, data);
        if (!u) continue;
        const lockedMark = u.locked_mark;
        const chosenMark = item.mark;
        const hasMarkGroup = u.option_groups.some(g => g.constraint?.type === 'mark');
        if (lockedMark && lockedMark !== allyRule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valAllyArchetypeForcedMarkConflict', { archetype: allyLabel, unit: item.unitName, lockedMark, forcedMark: allyRule.forcedMark }),
          });
        } else if (!lockedMark && chosenMark && chosenMark !== allyRule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valAllyArchetypeForcedMarkConflict', { archetype: allyLabel, unit: item.unitName, lockedMark: chosenMark, forcedMark: allyRule.forcedMark }),
          });
        } else if (!lockedMark && hasMarkGroup && !chosenMark) {
          items.push({
            type: 'warn',
            text: `${allyLabel}: ${item.unitName} must select the Mark of ${allyRule.forcedMark}.`,
          });
        }
      }
    }

    if (allyRule?.noLegacy && state.alliedLegacy) {
      items.push({ type: 'error', text: T('valAllyNoLegacy', { archetype: allyLabel }) });
    }
    if (allyRule?.noTraits && state.alliedTraitPool.length > 0) {
      items.push({ type: 'error', text: T('valAllyNoTraits', { archetype: allyLabel }) });
    }

    // NOTE: Core Rules L1476 "At least 25% of the played points have to be spent on Troop units"
    // applies ONLY to the primary army's AOP. The Allied Detachment AOP (L1825-1832) only requires
    // 1-2 Troop units by count — no percentage minimum. The count minimum is enforced above by the
    // ALLIED_AOP slot minimum (min=1). No percentage check is applied here.
  }

  // Core Rules 1.39, Extra Attack(x): "A model may only benefit from extra attacks from one Armoury weapon." Buying two such weapons
  // (two Pairs of lightning claws, claws plus a Servo arm) is legal, but only one of them adds attacks, so the second is money for nothing.
  for (const item of state.army) {
    if (item.armory.length < 2) continue;
    const names = item.armory
      .filter(sel => sel.section === 'weapons')
      .map(sel => findArmoryItem(data, sel))
      .filter((ai): ai is NonNullable<typeof ai> => !!ai && /Extra Attack/i.test(String((ai as { abilities?: string }).abilities ?? '')))
      .map(ai => ai.name);
    if (names.length > 1) items.push({ type: 'warn', text: T('valExtraAttackOneArmory', { unit: item.unitName, weapons: names.join(', ') }) });
  }

  // Skirmish stat caps
  // Grounded in missions_text.txt L17-31 (Skirmish restrictions) + core L868 (Unique = once per army).
  if (eng.statCaps) {
    // "Unique" armory items: only 1 across the whole army (missions L17; core L868).
    const uniqueArmoryCount: Record<string, number> = {};
    for (const item of state.army) {
      for (const sel of item.armory) {
        const ai = findArmoryItem(data, sel);
        if (ai && isUniqueItem(ai.desc)) {
          uniqueArmoryCount[ai.name] = (uniqueArmoryCount[ai.name] ?? 0) + 1;
        }
      }
    }
    // Only 1 unique item across the entire army (missions L17 "select one unique item from the Armory").
    const totalUnique = Object.values(uniqueArmoryCount).reduce((s, n) => s + n, 0);
    if (totalUnique > 1) {
      const names = Object.keys(uniqueArmoryCount).join(', ');
      items.push({ type: 'error', text: T('valSkirmishUniqueLimit', { count: totalUnique, names }) });
    }

    // Missions, Nov 2026: "A single unit in your army may have Toughness 8. All remaining units may not exceed Toughness 7" and the same for a
    // combined armour value of 34 (it used to bar every unit). The first offender in the list is the one allowed; each further one is an error.
    const t8Offenders: Array<{ id: string; text: string }> = [];
    const av34Offenders: Array<{ id: string; text: string }> = [];
    const noteOffender = (list: Array<{ id: string; text: string }>, id: string, text: string) => { if (!list.some(o => o.id === id)) list.push({ id, text }); };

    for (const item of state.army) {
      const u = resolveUnit(item, data);
      if (!u) continue;
      const pts = computeUnitPoints(item, u, effectiveArchetypeFor(item, state), factionForEntry(item, data), state.pointLimit, effectiveLegacyFor(item, state));
      const effSlot = getEffectiveSlotFor(item, effectiveRuleFor(item, state));
      if (effSlot === 'HQ' && pts > 150) {
        items.push({ type: 'error', text: T('valSkirmishHqExceeds', { unit: item.unitName, pts }) });
      }
      if (effSlot !== 'Troops' && pts > 300) {
        items.push({ type: 'error', text: T('valSkirmishUnitExceeds', { unit: item.unitName, pts }) });
      }
      // "HQ models may not take 'once per army' upgrades" — an upgrade is a datasheet option
      // group the codex caps at one per army (`unique_upgrade`), such as the Necron Lord's
      // promotion to Overlord. Armory "Unique" items are the OTHER Skirmish rule, capped at one
      // for the whole army above, and are not restricted by slot.
      // The upgrade that MAKES the unit an HQ counts too (Chief Apothecary, Master of the Forge, Ascended Daemon Prince): Dominic
      // ruled it once per army like the Lieutenant's Captain, so it is barred in Skirmish (TeCrisis, Discord 2026-11-16).
      // Missions, Nov 2026: "Models may not take 'once per army' upgrades" (it used to say HQ models), so it is every unit now.
      {
        u.option_groups.forEach((g, gi) => {
          if (g.constraint.type !== 'unique_upgrade') return;
          const picked = item.optionQty?.[gi];
          if (picked && Object.values(picked).some(q => q > 0)) {
            items.push({ type: 'error', text: T('valSkirmishHqOncePerArmy', { unit: item.unitName, upgrade: g.header }) });
          }
        });
      }
      // Missions, Skirmish / Unit Restrictions: "Units with the 'Squadron' rule may only field one
      // model per slot." Read from the datasheet text, not from the `is_squadron` flag: the flag
      // was set on 6 units while 101 carry the rule — two Killa Kanz were legal in Skirmish
      // (Discord, JackdawJack). The rule is printed in one of two places depending on the sheet,
      // the ABILITIES keyword line (97 units) or the UNIT TYPE line (4, e.g. the Destroyer Tank
      // Hunter's "Squadron, Vehicle"), and no unit states it in both. The flag stays as a third
      // source so nothing can lose the restriction.
      // Henchman Warband is excluded from the abilities-text scan below: its own Inquisition.ods
      // sheet has NO "Squadron" text at all (just the recruitment rules, and "All models form a
      // single unit together and can't detach individually" — the opposite premise of a vehicle
      // squadron). The word only appears in henchman_warband.ts's `abilities` array because that
      // list is a CONSTRUCTED summary of what each included specialist grants ("Command Squad,
      // Squadron: granted by Penitent/Sage/..."), copied from those specialists' OWN standalone
      // Elite sheets (which do genuinely print "Squadron"). Scanning that summary text caught the
      // word out of context and capped the whole 6-12-model Warband at 1 model in Skirmish
      // (Discord: Stu — "I believe that's an issue with the app as they shouldn't have squadron
      // from what I can see on the excel sheet"). A standalone Penitents/Sages/Exorcists/Mystics/
      // Alien World Scouts/Archaeotech Researchers/Crusaders squad keeps the restriction — their
      // own sheets print "Squadron" directly, unlike the Warband's derived text.
      const SQUADRON_RE = /\bsquadron\b/i;
      const isSquadron = u.is_squadron === true
        || (u.name !== 'Henchman Warband' && (u.abilities ?? []).some(a => SQUADRON_RE.test(String(a))))
        || SQUADRON_RE.test(u.unit_type ?? '');
      if (isSquadron && item.size > 1) {
        items.push({ type: 'error', text: T('valSkirmishSquadronMax', { unit: item.unitName, size: item.size }) });
      }

      // Combined armour value cap (Missions.txt L82, ki-skirmish-restrictions-unenforced-01 #2):
      // "No unit may have a combined armour value of 34 or better (sum of Front + Side + Rear;
      // include Quantum Shielding for Necron vehicles)." Static datasheet check — no engine
      // mechanism modifies FRONT/SIDE/REAR (grepped: zero stat_mod entries target them, and
      // "Quantum Shielding" doesn't exist as an item/ability in any faction's data), so the
      // canonical "include Quantum Shielding" clause is a no-op here; base stats are final.
      // The datasheet half of these caps lives in skirmishPrintedStats, shared with the catalogue's "hide units not legal in Skirmish" switch.
      const printed = skirmishPrintedStats(u, item);
      const vStats = u.models[0]?.stats;
      if (printed.combinedArmour !== null && vStats) {
        const combined = printed.combinedArmour;
        // "A single unit in your army may have a combined armour value of 34": 34 is the CEILING of that one unit, not a licence for any
        // larger number (an Ironclad Dreadnought, 13+13+10 = 36, is out even as the single unit - Birdy, Discord 2026-11-30).
        if (combined > 34) {
          items.push({ type: 'error', text: T('valSkirmishCombinedArmourOver', { unit: item.unitName, combined, front: vStats.FRONT, side: vStats.SIDE, rear: vStats.REAR }) });
        } else if (combined >= 34) {
          noteOffender(av34Offenders, item.id, T('valSkirmishCombinedArmour', { unit: item.unitName, combined, front: vStats.FRONT, side: vStats.SIDE, rear: vStats.REAR }));
        }
      }

      // Equipment stat/profile caps (missions L26-31): a unit may not GAIN via equipment:
      //  - 2+ armour save or better  → Terminator armor, Daemonic armor, Master-crafted armor
      //  - 4+ invuln save or better  → Iron halo, Daemonic aura, etc.
      //  - Toughness 8 or higher (base T + equipment delta)
      //  - Weapon Damage 3 or higher on any bought weapon
      // The author settled the reading on 2026-09-19 ("Yes, datasheet included — no Custodes,
      // no murder clowns, no Tzeentch Terminators"), so the PRINTED profile is checked first,
      // below, and these equipment checks then catch a unit that only becomes illegal once it
      // buys something. 105 of 666 datasheets are barred by the printed-profile half.
      // ── the printed datasheet, per the author's ruling ──────────────────────────────────
      // Only the models that are really in the list: the Henchman Warband's optional "Crusader 0-4" (SV 2+) made every Warband illegal in
      // Skirmish although none was taken (TeCrisis, Discord).
      const bestSv = printed.bestSv;
      if (bestSv !== null && bestSv <= 2) {
        items.push({ type: 'error', text: T('valSkirmishArmourSaveBase', { unit: item.unitName, sv: bestSv }) });
      }

      // A ward save from the datasheet's OWN abilities. Equipment-granted ones stay with the
      // equipment check below, so a unit is never reported twice for the same save.
      // Only the abilities the unit really has: the lines of an upgrade nobody bought (the Magos' Technoarchaeologist "Warded") are not its ward save (TeCrisis 2026-11-05).
      const wardBase = printed.wardBase;
      if (wardBase !== null && wardBase <= 4) {
        items.push({ type: 'error', text: T('valSkirmishInvSaveBase', { unit: item.unitName, sv: wardBase }) });
      }

      const bestT = printed.bestT;
      // Same shape as the armour value: the one unit may have Toughness 8, nothing above it.
      if (bestT !== null && bestT > 8) {
        items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: bestT }) });
      } else if (bestT !== null && bestT >= 8) {
        noteOffender(t8Offenders, item.id, T('valSkirmishToughnessBase', { unit: item.unitName, t: bestT }));
      }

      // Saves and Toughness that an OPTION, an Armory item's effect or a Trait improves through a stat modifier (Tyranid Hardened Carapace:
      // "improves its armor save by +1" is SV -1): the checks below only read the text of equipment, so a Tyrant Guard with Hardened
      // Carapace reached a 2+ armour save with no error (GitHub #288, Dave). The resolved profile has every source, so ask it.
      {
        const rpSk = resolveUnitProfile(item, u, state, data);
        // Weapons with Damage 3 or better that the unit carries from its datasheet or bought from its own options (Armory weapons are named by item below).
        // The conversion beamer's long range is D3 and a Mining laser is D3: a Skirmish list with either was accepted (TeCrisis, Discord 2026-12-15).
        for (const bw of skirmishBigWeapons(rpSk)) {
          items.push({ type: 'error', text: T('valSkirmishDamageBase', { unit: item.unitName, weapon: bw.name, d: bw.d }) });
        }
        const sumMods = (stat: string) => [...(rpSk.optionStatMods ?? []), ...(rpSk.traitStatMods ?? [])]
          .filter(m => m.stat === stat).reduce((n, m) => n + m.delta, 0);
        const culpritFor = (stat: string, sign: number): string => {
          const names: string[] = [];
          u.option_groups.forEach((g, gi) => g.choices.forEach((c, ci) => {
            if ((item.optionQty?.[gi]?.[ci] ?? 0) > 0 && (c.effect?.stat_mod ?? []).some(m => m.stat === stat && Math.sign(m.delta) === sign)) names.push(c.name);
          }));
          for (const a of item.armory) {
            const ai = findArmoryItem(data, a);
            if ((ai?.effect?.stat_mod ?? []).some(m => m.stat === stat && Math.sign(m.delta) === sign)) names.push(a.itemName);
          }
          return names.join(', ') || 'an upgrade';
        };
        // SV is stored in printed-number space, so an improvement is a NEGATIVE delta.
        const svDelta = sumMods('SV');
        if (bestSv !== null && bestSv > 2 && svDelta < 0 && bestSv + svDelta <= 2) {
          items.push({ type: 'error', text: T('valSkirmishArmourSaveGain', { unit: item.unitName, culprit: culpritFor('SV', -1) }) });
        }
        const baseTopt = parseInt(String(u.models[0]?.stats?.T ?? '0'));
        const tDelta = sumMods('T');
        if (baseTopt > 0 && baseTopt < 8 && tDelta > 0 && baseTopt + tDelta > 8) {
          items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: baseTopt + tDelta }) });
        } else if (baseTopt > 0 && baseTopt < 8 && tDelta > 0 && baseTopt + tDelta >= 8) {
          noteOffender(t8Offenders, item.id, T('valSkirmishToughnessGain', { unit: item.unitName, t: baseTopt + tDelta }));
        }
      }

      if (item.armory.length > 0) {
        const equipItems = item.armory
          .filter(a => a.section === 'equipment')
          .map(a => {
            const found = findArmoryItem(data, a);
            return { name: a.itemName, desc: found?.desc ?? '', armourKeyword: found?.armourKeyword, typeEffect: found?.effect };
          });
        const mods = parseEquipMods(equipItems, u.armourKeyword);

        // 2+ armour save gained from equipment
        if (mods.armorSave !== null && mods.armorSave <= 2) {
          const culprit = item.armory.find(a => {
            const ai = findArmoryItem(data, a);
            return ai?.desc && /2\+\s+armo/i.test(ai.desc);
          });
          items.push({ type: 'error', text: T('valSkirmishArmourSaveGain', { unit: item.unitName, culprit: culprit?.itemName ?? 'equipment' }) });
        }

        // 4+ or better invuln save gained from equipment
        if (mods.invulnSave !== null && mods.invulnSave <= 4) {
          const culprit = item.armory.find(a => {
            const ai = findArmoryItem(data, a);
            const v = wardSaveIn(ai?.desc);
            return v !== null && v <= 4;
          });
          items.push({ type: 'error', text: T('valSkirmishInvSaveGain', { unit: item.unitName, culprit: culprit?.itemName ?? 'equipment' }) });
        }

        // Toughness 8+ from equipment delta
        const baseT = parseInt(String(u.models[0]?.stats?.T ?? '0'));
        const gainedT = mods.statDeltas['T'] ?? 0;
        if (baseT > 0 && baseT + gainedT > 8) {
          items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: baseT + gainedT }) });
        } else if (baseT > 0 && baseT + gainedT >= 8) {
          noteOffender(t8Offenders, item.id, T('valSkirmishToughnessGain', { unit: item.unitName, t: baseT + gainedT }));
        }

        // Weapon Damage 3+ from any bought weapon item
        for (const sel of item.armory.filter(a => a.section === 'weapons')) {
          const ai = findArmoryItem(data, sel);
          if (!ai) continue;
          const checkD = (d: string | undefined) => d && parseInt(d) >= 3;
          if (checkD(ai.d) || (ai.profiles ?? []).some(p => checkD(p.d))) {
            items.push({ type: 'error', text: T('valSkirmishDamageGain', { unit: item.unitName, item: sel.itemName }) });
          }
        }
      }
    }
    for (const o of t8Offenders.slice(1)) items.push({ type: 'error', text: o.text });
    for (const o of av34Offenders.slice(1)) items.push({ type: 'error', text: o.text });
  }

  // XV85 Enforcer: "it may select one more weapon OR support system" -- the extra is ONE, taken as either, so weapons beyond the base three
  // and support systems beyond the base two together may not exceed the number of Enforcer suits.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const n = enforcerCount(u, item);
    if (n === 0) continue;
    const wg = u.option_groups.findIndex(g => enforcerWeaponBonus(u, item, g) > 0);
    const cap = supportSystemCap(u, item, data, state.traitPool);
    if (wg < 0 || cap === null) continue;
    const g = u.option_groups[wg];
    const baseW = g.constraint.type === 'fixed_max' ? (g.constraint.max ?? 0) : (g.constraint.count_per_n ?? 1) * Math.floor(item.size / (g.constraint.per_n ?? 1));
    const usedW = Object.entries(item.optionQty?.[wg] ?? {}).reduce((s, [k, v]) => (k === '__inline' ? s : s + (Number(v) || 0)), 0);
    const extraS = Math.max(0, supportSystemsOwned(u, item, data) - (cap - n));
    if (Math.max(0, usedW - baseW) + extraS > n) items.push({ type: 'error', text: T('valEnforcerOneExtra', { unit: item.customName || item.unitName }) });
  }

  // Per_n and fixed_max constraint sums
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (g.constraint?.type === 'per_n') {
        // Mirrors UnitCard.tsx's groupMax: per_n_pool overrides the divisor to a model-group
        // subset (e.g. Kroot Farstalkers' "every 5 non-Kroot-hound models" excludes Kroot
        // Hounds), and applies_to_model caps the numerator to whoever can actually receive it.
        const poolSize = (g.per_n_pool && item.modelSizes)
          ? g.per_n_pool.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : item.size;
        const applyNames = Array.isArray(g.applies_to_model) ? g.applies_to_model : g.applies_to_model ? [g.applies_to_model] : null;
        const modelCap = (applyNames && item.modelSizes)
          ? applyNames.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : null;
        const perNRaw = (g.constraint.count_per_n ?? 1) * Math.floor(poolSize / (g.constraint.per_n ?? 1)) + enforcerWeaponBonus(u, item, g);
        const max = modelCap !== null ? Math.min(perNRaw, modelCap) : perNRaw;
        const used = Object.entries(item.optionQty?.[gi] ?? {}).reduce((s, [k, v]) => {
          return k === '__inline' ? s : s + (v ?? 0);
        }, 0);
        if (used > max) {
          items.push({
            type: 'error',
            text: T('valPerNExceeded', { unit: item.unitName, header: g.header.substring(0, 50), used, max, size: item.size }),
          });
        }
      }
      const gc = groupConstraint(g, item, u);
      if (gc?.type === 'fixed_max') {
        // `independent_choices`: each choice has its own allowance rather than one shared pool, so
        // the check is per choice and the cap is 1 (Tyranid Biomorphs — "any number" means any
        // number of DIFFERENT biomorphs, each bought once; the ods Armory sheet is explicit that
        // "Point costs are paid per unit," not per model). Summing them would re-impose the very
        // shared budget the flag exists to remove.
        // An `independent_choices` group caps EVERY choice at 1, `per_model` included: that flag
        // scales the price by headcount, it does not let a second copy be bought.
        const perChoiceCap = (_ci?: string) => 1;
        const max = (gc.max ?? (g.independent_choices ? 1 : 0)) + swarmControllersBonus(g, data.drones, state.traitPool) + enforcerWeaponBonus(u, item, g);
        const qtys = Object.entries(item.optionQty?.[gi] ?? {}).filter(([k]) => k !== '__inline');
        if (g.independent_choices) {
          const over = qtys.find(([k, v]) => (v ?? 0) > perChoiceCap(k));
          if (over) {
            items.push({
              type: 'error',
              text: T('valFixedMaxExceeded', {
                unit: item.unitName, header: g.header.substring(0, 50),
                used: over[1] ?? 0, max: perChoiceCap(over[0]),
              }),
            });
          }
        }
        const used = g.independent_choices
          ? qtys.reduce((m, [k, v]) => Math.max(m, (v ?? 0) > perChoiceCap(k) ? 0 : v ?? 0), 0)
          : qtys.reduce((s, [, v]) => s + (v ?? 0), 0);
        // "Two DIFFERENT specialisations": the pool is shared AND no single choice may take it all.
        if (gc.max_per_choice != null) {
          const over = qtys.find(([, v]) => (v ?? 0) > gc.max_per_choice!);
          if (over) {
            items.push({
              type: 'error',
              text: T('valFixedMaxExceeded', {
                unit: item.unitName, header: g.header.substring(0, 50),
                used: over[1] ?? 0, max: gc.max_per_choice,
              }),
            });
          }
        }
        if (used > max) {
          items.push({
            type: 'error',
            text: T('valFixedMaxExceeded', { unit: item.unitName, header: g.header.substring(0, 50), used, max }),
          });
        }
      }
    });
  }

  // Disjoint legal size range ("1 or 4-10" — see Model.squad_min): defense in depth alongside
  // the stepper's min↔squad_min jump, for sizes that land in the illegal gap some other way
  // (e.g. an externally-edited/pasted army JSON).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    const squadMin = u && u.models.length === 1 ? u.models[0].squad_min : undefined;
    if (squadMin && item.size > u!.models[0].min && item.size < squadMin) {
      items.push({
        type: 'error',
        text: T('valDisjointSquadSize', { unit: item.unitName, min: u!.models[0].min, squadMin, max: u!.models[0].max, size: item.size }),
      });
    }
  }

  // Dynamic ratio cap for a secondary model group (see Model.ratio_per_n/ratio_of, e.g. CSM
  // Traitor Guard "1 Chaos Ogryn per 10 Traitor Guardsman"): defense in depth alongside the
  // stepper's dynamic max, for counts that exceed the ratio some other way (e.g. the primary
  // model group was reduced after the secondary count was already set, or a pasted army JSON).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u || !item.modelSizes) continue;
    for (const m of u.models) {
      if (!m.ratio_per_n || !m.ratio_of) continue;
      const primaryCount = item.modelSizes[m.ratio_of] ?? 0;
      const ratioMax = Math.floor(primaryCount / m.ratio_per_n);
      const have = item.modelSizes[m.name] ?? 0;
      if (have > ratioMax) {
        items.push({
          type: 'error',
          text: T('valRatioPerNExceeded', { unit: item.unitName, model: m.name, ratioPerN: m.ratio_per_n, ratioOf: m.ratio_of, have, max: ratioMax, primaryCount }),
        });
      }
    }
  }

  // Cross-group shared pool over-allocation (defense in depth alongside UnitCard's
  // groupRemaining math) — independent option groups that replace the SAME base weapon on the
  // SAME scoped model group draw from one shared pool, e.g. Traitor Guard's "every Lasgun may
  // be replaced" + "for each 10 models, one Lasgun may be replaced by a special weapon" both
  // consume Lasgun-carrying Traitor Guardsmen and together must not exceed that model count.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // One pool PER REPLACED WEAPON. A group that swaps two weapons at once ("swap their Aeldari chainsword and Shuriken pistol")
    // draws from the chainsword pool AND the pistol pool, but the two pools are separate: summing every group that shares ANY weapon
    // read 4 + 6 + 6 = 16 chainsword swaps on a ten-model Storm Guardian squad that had swapped 10 (GH#257).
    const seen = new Set<string>();
    u.option_groups.forEach(g => {
      if (!g.replaces?.length || !['per_n', 'every'].includes(g.constraint.type)) return;
      const applyNames = Array.isArray(g.applies_to_model) ? g.applies_to_model : g.applies_to_model ? [g.applies_to_model] : null;
      const sameScope = (other: typeof g) => {
        const otherNames = Array.isArray(other.applies_to_model) ? other.applies_to_model : other.applies_to_model ? [other.applies_to_model] : null;
        return (applyNames === null && otherNames === null) ||
          (applyNames !== null && otherNames !== null && applyNames.length === otherNames.length && applyNames.every(n => otherNames!.includes(n)));
      };
      for (const weapon of g.replaces!) {
        const key = `${weapon}|${(applyNames ?? []).join(',')}`;
        if (seen.has(key)) continue;
        const cluster = u.option_groups
          .map((other, oi) => ({ other, oi }))
          .filter(({ other }) => ['per_n', 'every'].includes(other.constraint.type) && other.replaces?.includes(weapon) && sameScope(other));
        if (cluster.length < 2) continue;
        seen.add(key);
        const models = (applyNames && item.modelSizes)
          ? applyNames.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : item.size;
        // The pool is one SWAP per copy of the weapon, not one per model. A Tyranid Warrior carries
        // TWO Scything talons and each of its two groups swaps one of them, so a 3-model brood has
        // six swaps available, not three — the panel called a completely legal loadout an error.
        // `weaponCopiesPerModel` is the same reader `computeWeaponGroups` uses for the mirror-image
        // decision (when the replaced weapon disappears from the profile), so the two agree by
        // construction instead of by coincidence; a weapon with one copy is unchanged.
        const copies = weaponCopiesPerModel(u.equipped_with, weapon, g.requires_choice);
        const poolSize = models * copies;
        const used = cluster.reduce((s, { oi }) => s + Object.entries(item.optionQty?.[oi] ?? {}).reduce(
          (s2, [k, v]) => k === '__inline' ? s2 : s2 + (v ?? 0), 0
        ), 0);
        if (used > poolSize) {
          items.push({
            type: 'error',
            text: T('valCrossGroupPoolExceeded', { unit: item.unitName, used, weapon, pool: poolSize }),
          });
        }
      }
    });
  }

  // "Must pick one weapon from this list" is a REQUIREMENT, not an offer: a unit whose datasheet
  // prints it has no weapon of its own until one is chosen (Field Ordnance Battery, Heavy
  // Ordnance Carriage, the Dreadnought patterns). Nothing checked it, so a battery with no gun
  // validated cleanly and priced at its crew alone.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!/^\s*must pick one\b/i.test(g.header ?? '') || !g.choices?.length) return;
      const picked = Object.entries(item.optionQty?.[gi] ?? {}).reduce((s, [k, v]) => k === '__inline' ? s : s + (v ?? 0), 0);
      if (picked < 1) items.push({ type: 'error', text: T('valMustPickWeapon', { unit: item.customName || item.unitName }) });
    });
  }

  // ── Necrons: Canoptek Scarabs as Troops (codex 1.11) ─────────────────────────
  // `Codex/Necrons 1.11.ods`, Canoptek Scarabs / OPTIONS, verbatim: "For each \"Warriors\" unit,
  // one \"Canoptek Scarabs\" unit may be selected as Troops. Can't be a mandatory unit selection."
  // The slot move itself is in slotOverrides.ts and the "not mandatory" half is handled by the AOP
  // minimum above; this is the one-per-Warriors-unit cap. Counted over the whole roster rather than
  // per detachment because the sentence does not scope itself to one.
  if (data.faction === 'Necrons') {
    const scarabsAsTroops = state.army.filter(i => {
      if (i.unitName !== 'Canoptek Scarabs') return false;
      const u = resolveUnit(i, data);
      return hasSlotOptIn(i, u ?? undefined, getEffectiveSlotFor(i, effectiveRuleFor(i, state)));
    }).length;
    if (scarabsAsTroops > 0) {
      const warriors = state.army.filter(i => i.unitName === 'Warriors').length;
      if (scarabsAsTroops > warriors) {
        items.push({
          type: 'error',
          text: T('valScarabsAsTroopsCap', { count: scarabsAsTroops, warriors }),
        });
      }
    }
  }

  // ── Lords of War (Escalation): Epic Battle only + 33% of points cap ──────────
  // missions_text.txt: only Epic has the "0+ Lords of War" slot; "A total of 33% of the
  // point limit may be spent on Lord of War units."
  {
    const lowUnits = state.army.filter(i => {
      const u = resolveUnit(i, data);
      const effSlot = applyVariantSlotOverride(i, u ?? undefined, getEffectiveSlotFor(i, effectiveRuleFor(i, state)), effectiveRuleFor(i, state));
      return effSlot === 'Lords of War';
    });
    if (lowUnits.length > 0) {
      if (state.engagement !== 'epic') {
        items.push({
          type: 'error',
          text: T('valLowEpicOnly', { count: lowUnits.length }),
        });
      } else {
        const lowPts = lowUnits.reduce((s, i) => {
          const u = resolveUnit(i, data);
          return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
        }, 0);
        const cap = Math.floor(total * 0.33);
        if (lowPts > cap) {
          items.push({
            type: 'error',
            text: T('valLowExceeds33', { pts: lowPts, cap }),
          });
        } else {
          items.push({
            type: 'ok',
            text: T('valLowOk', { pts: lowPts, cap }),
          });
        }
      }
    }
  }

  // ── Imperial Guard "Platoon" grouping ratios (ki-45b) ────────────────────────
  // Rules-owner clarification 2026-06-20: per Platoon Command Squad, 2-5 Infantry Squads,
  // 0-1 Conscript Infantry Platoon, 0-2 Special Weapon Squads, 0-3 Heavy Weapon Teams may be
  // linked — together they occupy that PCS's single Troops slot. Validate the linked counts
  // per PCS instance (unlinked members aren't part of any platoon, so they're not checked here
  // — they each cost their own normal slot per countsTowardOwnSlot()).
  {
    // An Infantry Squad is a platoon member with min 2 — it has no legal existence outside a
    // platoon, so an unlinked one is an error (reported on Discord 2026-07-18: they could sit in
    // an "independent" Troops slot forever). The other three members have min 0 and their own
    // printed slot, so unlinked copies of those stay legal.
    // Allied Guard detachments are checked too. They used to be skipped entirely, which is why the
    // whole platoon mechanism was missing for them (player report); the anchor still has to be in
    // the SAME detachment, so the id match below does the scoping on its own.
    const orphanInfantry = state.army.filter(i =>
      i.unitName === 'Infantry Squad' &&
      !state.army.some(p => p.id === i.platoonId && p.unitName === PLATOON_ANCHOR_UNIT)
    ).length;
    if (orphanInfantry > 0) {
      items.push({ type: 'error', text: T('valPlatoonUnlinkedInfantry', { count: orphanInfantry }) });
    }

    const pcsUnits = state.army.filter(i => i.unitName === PLATOON_ANCHOR_UNIT);
    for (const pcs of pcsUnits) {
      for (const [memberName, { min, max }] of Object.entries(PLATOON_MEMBER_LIMITS)) {
        const linkedCount = state.army.filter(i => i.unitName === memberName && i.platoonId === pcs.id).length;
        if (linkedCount < min || linkedCount > max) {
          items.push({
            type: 'error',
            text: T('valPlatoonLinkedCount', { pcs: `${pcs.unitName} (${pcs.customName ?? pcs.id.slice(0, 6)})`, count: linkedCount, member: memberName, min, max }),
          });
        }
      }
    }
  }

  // AOP slot maxes (main faction only — exclude allied units)
  for (const slot of SLOT_ORDER) {
    if (slot === 'Lords of War') continue; // Escalation: handled by the dedicated block above
    const hqLimits = getEffectiveHqLimits(rule, eng.aop.HQ);
    const engMax = slot === 'HQ' ? hqLimits[1] : eng.aop[slot][1];
    const rawUsed = getSlotUsage(state.army, data, slot, rule, state.alliedFaction, alliesShareAop ? undefined : false, state.engagement, summoningExcl, undefined, state);
    // Skirmish (Missions, Unit Restrictions): "All units occupy an Army Organisation slot, even if
    // their rules state otherwise." That is every free-slot mechanism in the game, not only the
    // Advisor one getSlotUsage already switches off — Royal Court, the Daemon heralds, Geminae
    // Superia, Tyrant Guard, Ethereal Guard, Spiritseer, the Assassins' shared Elite slot, and the
    // rest. At 0-1 Elite and 0-1 HQ a single leaked exemption doubles what the list may field, so
    // the whole adjustment is zeroed rather than each function being taught the engagement.
    const slotAdj = state.engagement === 'skirmish' ? 0
      : slot === 'HQ' ? freeSlots.hq
      : slot === 'Fast Attack' ? freeSlots.fa
      : slot === 'Heavy Support' ? freeSlots.hs
      : slot === 'Elites' ? freeSlots.elites
      : slot === 'Troops' ? freeSlots.troops
      : 0;
    const used = Math.max(0, rawUsed - slotAdj);
    // Dedicated Transport's Pitched/Epic cap is dynamic ("1 per Infantry-type selection"), not
    // the flat eng.aop value (Skirmish's flat "0-1" is correct as-is and untouched).
    const rawEffMax = (slot === 'Dedicated Transport' && (state.engagement === 'pitched' || state.engagement === 'epic'))
      ? dedicatedTransportCap(state, data, rule, false) + (isIntegratedSuppl ? countEmbarkableSelections(state, data, true) : 0)   // an integrated supplement's Infantry earn transports too (Legion of the Damned Rhino)
      : (slot === 'HQ' && rule?.hqOverride)
        ? engMax
        : (eng.multiAop ? engMax * aopState.unlocked : engMax);
    const capOv = rule?.slotCapOverride?.slot === slot ? rule.slotCapOverride.max : (rule?.slotCaps ?? []).find(c => c.slot === slot)?.max;
    const cappedMax = capOv != null ? Math.min(rawEffMax, capOv) : rawEffMax;
    // Legacy extras (CSM Hydra: +1 Elite, Night Haunter: +1 Fast Attack, per AOP).
    const effMax = cappedMax + csmLegacySlotBonus([state.legacy, state.legacy2], slot) * (eng.multiAop ? aopState.unlocked : 1) + archetypeSlotBonus(rule, slot);
    if (used > effMax) {
      items.push({ type: 'error', text: T('valSlotOverMax', { slot, used, max: effMax }) });
    }
    // The extra selection of a Legacy that names one datasheet (World Eaters: Rampager Squads) cannot be used by anything else.
    const onlyUnit = legacySlotBonusOnly([state.legacy, state.legacy2], slot);
    if (onlyUnit && used <= effMax) {
      const others = Math.max(0, used - state.army.filter(i => i.unitName === onlyUnit && !i.factionSource).length);
      if (others > cappedMax) items.push({ type: 'error', text: `${slot}: the additional selection of ${state.legacy} can only be used for ${onlyUnit}s (${others} other selections, ${cappedMax} allowed).` });
    }
  }
  if (eng.multiAop && aopMult > 1) {
    items.push({ type: 'ok', text: T('valUsingAops', { n: aopMult }) });
  }
  if (eng.multiAop && aopState.taken > aopState.unlocked) {
    // The slot is over the first AOP, and the second one only opens once the whole first is filled.
    // What the first AOP must hold before another opens: the slots THIS army has units for, at the earned AOP's caps.
    const fillList = AOP_FILL_SLOTS.filter(sl => slotUnitsFieldable(data, sl, state.engagement, rule).length > 0).map(sl => {
      const cap = sl === 'HQ' && rule?.hqOverride ? getEffectiveHqLimits(rule, eng.aop.HQ)[1] : eng.aop[sl][1] * aopState.unlocked;
      return `${cap} ${slotLabel(language, sl)}`;
    }).join(', ');
    items.push({ type: 'warn', text: T('valSecondAopNeedsFull', { list: fillList }) });
  }

  // Legacy of the Iron Lord (CSM 1.11): "The army may include a single vehicle Heavy Support choice from codex Imperial Guard per AOP."
  {
    const picks = state.army.filter(e => e.ironLordGuard);
    if (picks.length > 0) {
      const keys = ironLordGuardKeys(data.faction, state.legacy, state.legacy2);
      const perAop = eng.multiAop ? aopState.unlocked : 1;
      if (picks.length > perAop) items.push({ type: 'error', text: T('valIronLordGuardMax', { max: perAop, count: picks.length }) });
      for (const m of picks) {
        const name = m.customName || m.unitName;
        const key = m.factionSource ?? '';
        if (!keys.includes(key)) { items.push({ type: 'error', text: T('valIronLordGuardNoLegacy', { unit: name }) }); continue; }
        if (key === state.alliedFaction) items.push({ type: 'error', text: T('ironLordGuardSameAsAlly') });
        const fd = data.allied?.[key];
        const u = fd?.units[m.unitName];
        if (fd && u && (!(fd.slot_to_units['Heavy Support'] ?? []).includes(m.unitName) || !ironLordGuardEligible(u))) items.push({ type: 'error', text: T('valIronLordGuardUnit', { unit: name }) });
      }
    }
  }

  // Allied detachment AOP validation — skip for integrated supplements (HH Legion); their units
  // are already counted in the primary AOP block above.
  if (state.alliedFaction && !isIntegratedSuppl && state.engagement !== 'skirmish') {
    const alliedUnits = state.army.filter(e => isAlliedEntry(e, state.alliedFaction));
    if (alliedUnits.length > 0) {
      // The ALLY's own archetype rule (e.g. a troopsRemap-style slot effect) governs how its OWN
      // units' slots resolve here, never the primary's `rule` — getSlotUsage's getEffectiveSlot
      // call needs the matching rule for whichever side it's counting.
      const allyRuleForAop = getArchetypeRule(state.alliedArchetype);
      // Core Rules L1832 (Allied AOP): "For each Troop unit, one Elite, Fast Attack, or Heavy
      // Support unit may be chosen." User ruling 2026-07-10 (rules author): the per-slot cap for
      // Elites/Fast Attack/Heavy Support SCALES with the number of allied Troop units — 2 Troops
      // means up to 2 Elites AND 2 Fast Attack AND 2 Heavy Support (each slot independently), not a
      // flat 1. Codex may override Core (FAQ #5). So these three slots are NOT capped by the flat
      // ALLIED_AOP max of 1 — their effective max is the allied Troop count.
      // SUPERSEDED 2026-11-06 (rules author, atypicalhero): "Two non troops in total, in any combination but
      // not more than 1 of each battlefield role, and each of these requires a Troop unit to unlock." So the
      // three slots share ONE allowance equal to the Troop count, and each holds at most 1 (x Warrant of Trade).
      const troopScaledSlots: readonly string[] = ['Elites', 'Fast Attack', 'Heavy Support'];
      // The ally's own unit rules that take a unit out of a slot (Hexmark Destroyer, Royal Court, Commissar...), worked out inside that detachment.
      const allyFree = computeAlliedFreeSlotAdjustments(state.army, alliedData, state.alliedFaction, state);
      for (const note of allyFree.notes) items.push({ type: 'ok', text: `${T('valAlliedDetachmentPrefix')} ${note}` });
      const alliedUsed = (sl: string) => Math.max(0, getSlotUsage(state.army, data, sl, allyRuleForAop, state.alliedFaction, true, state.engagement) - freeSlotsFor(allyFree, sl));
      // A slot the ally's archetype leaves with no unit to take counts as filled (Freeblade has no Troops, so its Knight is not held back by a Troop it can never have).
      const alliedFieldable = (sl: string) => !alliedData?.slot_to_units || unitsUnderArchetype(alliedData.slot_to_units[sl] ?? [], sl, allyRuleForAop).length > 0;
      const alliedTroops = alliedFieldable('Troops') ? alliedUsed('Troops') : Math.max(alliedUsed('Troops'), ALLIED_AOP['Troops'][1]);
      const extrasUsed = troopScaledSlots.reduce((n, sl) => n + alliedUsed(sl), 0);
      if (extrasUsed > alliedTroops * alliedSlotFactor(data.faction)) {
        items.push({ type: 'error', text: T('valAlliedRatioExceedsTroops', { slot: troopScaledSlots.join(' / '), used: extrasUsed, troops: alliedTroops }) });
      }
      for (const slot of SLOT_ORDER) {
        const [min, baseMax] = slot === 'HQ'
          ? getEffectiveHqLimits(allyRuleForAop, ALLIED_AOP['HQ'] as [number, number])
          : ALLIED_AOP[slot];
        // Imperial Navy, Warrant of Trade: the army doubles its available slots for allied detachments.
        const max = baseMax * alliedSlotFactor(data.faction);
        const used = alliedUsed(slot);
        if (min > 0 && used < min && alliedFieldable(slot)) {
          items.push({ type: 'error', text: T('valAlliedNeedAtLeast', { min, slot, used }) });
        }
        if (slot === 'Dedicated Transport') {
          const alliedMax = countEmbarkableSelections(state, data, true);
          if (used > alliedMax) {
            items.push({ type: 'error', text: T('valAlliedTransportOverMax', { used, max: alliedMax }) });
          }
        } else if (troopScaledSlots.includes(slot) && used > max) {
          items.push({ type: 'error', text: T('valAlliedSlotOverMax', { slot, used, max }) });
        } else if (max === 0 && used > 0) {
          items.push({ type: 'error', text: T('valAlliedSlotNotAllowed', { slot, used }) });
        } else if (max > 0 && used > max) {
          items.push({ type: 'error', text: T('valAlliedSlotOverMax', { slot, used, max }) });
        }
      }
    }
  }

  // Animosity / mark checks — skipped for Black Crusade (it has its own 4-mark validation above).
  // Animosity of the Gods is a CSM/CD-only mechanic (it only exists where `data.animosity` is
  // populated) — this used to run unconditionally against EVERY army's `data.animosity` (empty
  // `{}` for any other faction), which made `allowedMarks` return `[]` and falsely flag every
  // unit with a mark as "not allowed" — including Imperial Guard's Traitor Guard archetype, which
  // legitimately grants its own units a Mark of Chaos with no Animosity restriction at all (it's
  // purely a cost/ability mechanic for IG, never gated by the rivalry table). Guard on the table
  // actually existing before running this PRIMARY-scoped pass, restricted to primary-scope units.
  // An Ascended Daemon Prince "always counts as the HQ unit with the highest points value" for Animosity and has
  // every Mark, so the army's Mark restricts nothing while one is in the list.
  const ascendedInArmy = state.army.some(i => !i.factionSource && hasAllMarksVariant(i, resolveUnit(i, data)));
  if (!rule?.noAnimosity && !blackCrusadeActive && !ascendedInArmy && Object.keys(data.animosity).length > 0) {
    const allowed = allowedMarksFor(state.hqMark, data);
    for (const item of state.army) {
      if (item.factionSource) continue;
      if (item.mark && !allowed.includes(item.mark)) {
        items.push({
          type: 'error',
          text: T('valMarkNotAllowedHq', { unit: item.unitName, mark: item.mark, hqMark: state.hqMark }),
        });
      }
      const u = resolveUnit(item, data);
      if (u?.locked_mark && !allowed.includes(u.locked_mark)) {
        if (!rule?.requireForcedMarkOnly) {
          items.push({
            type: 'error',
            text: T('valLockedMarkIncompatibleHq', { unit: item.unitName, mark: u.locked_mark, hqMark: state.hqMark }),
          });
        }
      }
    }
  }

  // Same check, scoped to the Allied Detachment's OWN units against ITS OWN army mark — only
  // meaningful when the ally's own faction is CSM/CD (has its own animosity table). An Allied
  // Detachment with Black Crusade isn't a thing (that trait is primary-archetype-only), so no
  // equivalent exemption is needed here.
  if (state.alliedFaction && alliedData && Object.keys(alliedData.animosity).length > 0) {
    const allyRuleForAnimosity = getArchetypeRule(state.alliedArchetype);
    if (!allyRuleForAnimosity?.noAnimosity) {
      const allyAllowed = allowedMarksFor(state.alliedHqMark ?? 'Undivided', alliedData);
      for (const item of state.army) {
        if (!isAlliedEntry(item, state.alliedFaction)) continue;
        if (item.mark && !allyAllowed.includes(item.mark)) {
          items.push({
            type: 'error',
            text: T('valMarkNotAllowedAllyHq', { unit: item.unitName, mark: item.mark, hqMark: state.alliedHqMark ?? 'Undivided' }),
          });
        }
        const u = resolveUnit(item, data);
        if (u?.locked_mark && !allyAllowed.includes(u.locked_mark) && !allyRuleForAnimosity?.requireForcedMarkOnly) {
          items.push({
            type: 'error',
            text: T('valLockedMarkIncompatibleAllyHq', { unit: item.unitName, mark: u.locked_mark, hqMark: state.alliedHqMark ?? 'Undivided' }),
          });
        }
      }
    }
  }

  // Army trait limit (base 2, plus Legacy/archetype/campaign bonus slots, minus any hard ceiling
  // the engagement imposes -- Skirmish is capped at 1 Trait). Shared with the store so the picker
  // and the panel can never disagree about the number.
  const maxTraits = maxArmyTraits(
    state.engagement,
    data.legacies.find(lg => lg.name === state.legacy)?.trait_slot_bonus ?? 0,
    rule?.archetypeTraitBonus ?? 0,
    state.campaignTraitBonus ?? 0,
    data.faction,
  );
  for (const tn of state.traitPool) {
    const tr = data.traits.find(t => t.name === tn);
    if (tr?.requires_archetype && tr.requires_archetype !== state.archetype) items.push({ type: 'error', text: `${tn} can only be taken with the ${tr.requires_archetype} archetype.` });
    if (tr?.requires_legacy && tr.requires_legacy !== state.legacy && tr.requires_legacy !== state.legacy2) items.push({ type: 'error', text: `${tn} requires the ${tr.requires_legacy} Legacy.` });
  }
  const traitGate = secondTraitGate(data.archetypes.find(x => x.name === state.archetype));
  if (traitGate && state.traitPool.length > 1 && !traitGate.includes(state.traitPool[0])) {
    items.push({ type: 'error', text: `${state.archetype} can only take a second trait if the first one is "${traitGate[0]}" or "${traitGate[1]}".` });
  }
  if (state.traitPool.length > maxTraits) {
    items.push({ type: 'error', text: T('valOnlyTwoTraits', { count: state.traitPool.length, max: maxTraits }) });
  }

  // Imperial Guard "Ministorum World" (codex 1.05): "The army must select two Traits and may then
  // select a third Trait THAT IS PAID PER UNIT (NOT PER MODEL). That Trait is free." The cost table
  // marks a per-model Trait with a trailing asterisk ("If point costs are marked with *, then they
  // must be paid for every Wound or Hull point in the unit"), so the third pick may not carry one.
  // The store already prices that slot at 0 either way, which is exactly why this needs saying out
  // loud: without the check a player would get an illegal Trait for free and never be told.
  if (state.legacy === 'Ministorum World' && state.traitPool.length >= 3) {
    const third = state.traitPool[2];
    const def = data.traits.find(t => t.name === third);
    const perModel = [def?.pts_unit, def?.pts_char, def?.pts_monster, def?.pts_veh]
      .some(v => typeof v === 'string' && v.trimEnd().endsWith('*'));
    if (perModel) {
      items.push({ type: 'error', text: T('valMinistorumThirdTraitPerUnit', { trait: third }) });
    }
  }

  // veteran_required: unit must have at least 1 veteran ability bought from the armory
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (u?.veteran_required) {
      const hasVetItem = item.armory.some(sel => findArmoryItem(data, sel)?.category === 'veteran');
      if (!hasVetItem) {
        items.push({ type: 'error', text: T('valVeteranRequired', { unit: item.unitName }) });
      }
    }
  }

  // Legacy mark restriction (Hydra, Iron Lord, Night Haunter = Undivided only)
  const undividedLegacies = ['Legacy of the Hydra', 'Legacy of the Iron Lord', 'Legacy of the Night Haunter', 'Legacy of the Tyrant'];
  const legacies = [state.legacy, state.legacy2].filter(Boolean);
  const hasUndividedLegacy = legacies.some(l => undividedLegacies.includes(l));
  if (hasUndividedLegacy) {
    for (const item of state.army) {
      if (item.factionSource) continue; // allied units are not subject to the primary army's legacy mark restriction
      const u = resolveUnit(item, data);
      const m = u?.locked_mark ?? item.mark;
      if (m && m !== 'Undivided') {
        const restrictingLegacy = legacies.find(l => undividedLegacies.includes(l));
        items.push({
          type: 'error',
          text: T('valUndividedLegacyRestriction', { legacy: restrictingLegacy!, unit: item.unitName, mark: m }),
        });
      }
    }
  }

  // Iron Within, Iron Without: warn if unit already has a ward save from its datasheet
  if (data.faction === 'Chaos Space Marines' && state.traitPool.includes('Iron Within, Iron Without')) {
    const INV_SAVE_PATTERNS = { test: (a: string) => wardSaveIn(a) !== null };
    for (const entry of state.army) {
      if (!entry.traits.some(t => t.name === 'Iron Within, Iron Without')) continue;
      const u = resolveUnit(entry, data);
      if (!u || u.is_vehicle) continue; // vehicle portion (repair) always applies
      if (u.abilities.some(a => INV_SAVE_PATTERNS.test(a))) {
        items.push({
          type: 'warn',
          text: `Iron Within, Iron Without: ${entry.unitName} already has a ward save — the 6+ ward save bonus does not apply (rules restriction).`,
        });
      }
    }
  }

  // Skirmish (Missions, Army Building Basics): "Only Archetypes that are available in Skirmish may be selected" (the codex's
  // AVAILABLE IN SKIRMISH? column), and (Allies) "Allies do not use their own AOP ... Must include 1 Troops unit. May include
  // up to one of the following: 1 Elite unit. 1 Fast Attack unit. 1 Heavy Support unit."
  if (state.engagement === 'skirmish' && state.archetype && !archetypeAllowedInSkirmish(data, state.archetype)) {
    items.push({ type: 'error', text: T('valSkirmishArchetypeNotAllowed', { name: state.archetype }) });
  }
  if (state.engagement === 'skirmish' && state.alliedFaction) {
    if (state.alliedArchetype && !archetypeAllowedInSkirmish(alliedData, state.alliedArchetype)) {
      items.push({ type: 'error', text: T('valSkirmishArchetypeNotAllowed', { name: state.alliedArchetype }) });
    }
    const allyRule = getArchetypeRule(state.alliedArchetype);
    const alliedIn = (slot: string) => getSlotUsage(state.army, data, slot, allyRule, state.alliedFaction, true, state.engagement);
    const alliedAny = state.army.some(i => isAlliedEntry(i, state.alliedFaction));
    const troops = alliedIn('Troops');
    const allyFactor = alliedSlotFactor(data.faction);
    const troopsCap = SKIRMISH_ALLY_TROOPS * allyFactor, extrasCap = SKIRMISH_ALLY_EXTRA_MAX * allyFactor;
    if (alliedAny && (troops < SKIRMISH_ALLY_TROOPS || troops > troopsCap)) {
      items.push({ type: 'error', text: T('valSkirmishAllyTroops', { need: troopsCap === SKIRMISH_ALLY_TROOPS ? SKIRMISH_ALLY_TROOPS : `${SKIRMISH_ALLY_TROOPS}-${troopsCap}`, have: troops }) });
    }
    const extras = SKIRMISH_ALLY_EXTRA_SLOTS.reduce((n, slot) => n + alliedIn(slot), 0);
    if (extras > extrasCap) {
      items.push({ type: 'error', text: T('valSkirmishAllyExtras', { max: extrasCap, have: extras }) });
    }
    for (const slot of SLOT_ORDER) {
      if (slot === 'Troops' || SKIRMISH_ALLY_EXTRA_SLOTS.includes(slot) || slot === 'Lords of War') continue;
      const used = alliedIn(slot);
      if (used > 0) items.push({ type: 'error', text: T('valAlliedSlotNotAllowed', { slot, used }) });
    }
  }

  // ── F1: Psychic discipline-scope validation ───────────────────────────────
  // Guards against pasted/imported JSON with powers on non-psykers or from
  // disciplines the unit cannot access (scope mirrors PsychicModal filtering).
  for (const entry of state.army) {
    if (!entry.powers.length) continue;
    // A genuine, user-picked Allied Detachment only — NOT a same-army supplement injection
    // (Horus Heresy, Legio Titanicus, Daemonkin, ...), which stays scoped to the primary's own
    // data/archetype/legacy (its units already live in data.allied[factionSource], merged in by
    // injectArchetypeFaction — see effectiveArchetypeFor/effectiveLegacyFor in points.ts for the
    // same distinction, and ArmoryModal.tsx's isTrueAllyUnit for the identical fix there).
    const isTrueAllyEntry = !!(state.alliedFaction && isAlliedEntry(entry, state.alliedFaction));
    const entryData = isTrueAllyEntry ? (alliedData ?? data) : data;
    const entryArchetype = effectiveArchetypeFor(entry, state);
    const entryLegacy = effectiveLegacyFor(entry, state);
    const entryLegacy2 = isTrueAllyEntry ? '' : state.legacy2;

    const u = resolveUnit(entry, entryData);
    if (!u) continue;

    // `u.is_psyker` is the raw datasheet flag — a unit can BECOME a psyker at roster time
    // (Mark of Tzeentch on a Character, or a paid "may be a psyker" option group), and the
    // profile resolver is the only place that knows. Checking the raw flag wrongly invalidated
    // every legal Tzeentch character carrying powers (Discord 2026-07-18).
    if (!resolveUnitProfile(entry, u, state, entryData).effectivePsyker) {
      items.push({ type: 'error', text: `${entry.unitName}: has psychic powers selected but is not a psyker.` });
      continue;
    }

    const allowedKeys = _getAllowedDiscKeys(u, entry, entryData, entryArchetype, entryLegacy, entryLegacy2);
    for (const pw of entry.powers) {
      if (!allowedKeys.has(pw.disciplineName)) {
        items.push({
          type: 'error',
          text: pw.powerName === '__discipline__'
            ? `${entry.unitName}: discipline "${pw.disciplineName}" is not available to this unit.`
            : `${entry.unitName}: power "${pw.powerName}" (discipline "${pw.disciplineName}") is not available to this unit.`,
        });
      }
    }
  }

  // ── Faction-specific validators ──────────────────────────────────────────
  if (state.faction === 'Space Marines') {
    items.push(...validateSpaceMarines(state, data, language));
  }
  if (state.faction === 'Dark Eldar') {
    items.push(...validateDarkEldar(state, data, language));
  }

  if (items.length === 0) items.push({ type: 'ok', text: T('valArmyValid') });
  return items;
}

export { allowedMarksFor };
