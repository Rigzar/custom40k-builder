/**
 * Split out of validateArmy() in validators.ts without changing a line of logic: this section only reads the locals it is handed in `ctx`
 * and pushes its findings into `ctx.items`.
 */
import type { AopState } from '../slotUsage';
import type { FreeSlotAdjustments } from '../freeSlots';
import type { Engagement } from '../engagements';
import type { ArchetypeRule } from '../archetypes/base';
import type { ValidationItem } from '../validators';
import { isAlliedEntry } from '../../types/army';
import type { FactionData } from '../../types/data';
import { slotLabel } from '../../utils/slotLabel';
import { alliedSlotFactor } from '../navyRules';
import { ironLordGuardKeys, ironLordGuardEligible } from '../ironLordGuard';
import type { ArmyState } from '../../types/army';
import { resolveUnit } from '../points';
import { t, type Language } from '../../i18n';
import { SLOT_ORDER, ALLIED_AOP, maxArmyTraits } from '../engagements';
import { getArchetypeRule, getEffectiveHqLimits, archetypeSlotBonus } from '../archetypes';
import { hasAllMarksVariant } from '../slotOverrides';
import { findArmoryItem } from '../resolver';
import { secondTraitGate } from '../../lib/legacyGatedChoices';
import { wardSaveIn } from '../equipMods';
import { csmLegacySlotBonus, legacySlotBonusOnly } from '../codex_csm/legacies';
import { archetypeAllowedInSkirmish, SKIRMISH_ALLY_TROOPS, SKIRMISH_ALLY_EXTRA_SLOTS, SKIRMISH_ALLY_EXTRA_MAX } from '../skirmishRules';
import { PLATOON_ANCHOR_UNIT, PLATOON_MEMBER_LIMITS } from '../codex_imperial_guard/platoon';
import { getSlotUsage, countEmbarkableSelections, dedicatedTransportCap, AOP_FILL_SLOTS, unitsUnderArchetype, slotUnitsFieldable } from '../slotUsage';
import { computeAlliedFreeSlotAdjustments, freeSlotsFor } from '../freeSlots';
import { allowedMarksFor } from '../validators';

export interface ValidatePlatoonRatiosCtx {
  state: ArmyState;
  items: ValidationItem[];
  T: (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => string;
  rule: ArchetypeRule;
  eng: Engagement;
  data: FactionData;
  alliesShareAop: boolean;
  summoningExcl: string[];
  freeSlots: FreeSlotAdjustments;
  isIntegratedSuppl: boolean;
  aopState: AopState;
  aopMult: number;
  language: Language;
  alliedData: FactionData;
  blackCrusadeActive: boolean;
}

export function validatePlatoonRatios(ctx: ValidatePlatoonRatiosCtx): void {
  const { state, items, T, rule, eng, data, alliesShareAop, summoningExcl, freeSlots, isIntegratedSuppl, aopState, aopMult, language, alliedData, blackCrusadeActive } = ctx;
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
}
