/**
 * Split out of validateArmy() in validators.ts without changing a line of logic: this section only reads the locals it is handed in `ctx`
 * and pushes its findings into `ctx.items`.
 */
import { localiseAbility } from '../../data/coreRules';
import type { Engagement } from '../engagements';
import type { ValidationItem } from '../validators';
import type { ArchetypeRule } from '../archetypes/base';
import { isAlliedEntry } from '../../types/army';
import { traitSubOptions } from '../traitEffects';
import type { FactionData, Unit } from '../../types/data';
import { retinueFactionKeys, retinueEligible, isUniqueEquipment, RETINUE_MAX_MODELS } from '../legendaryRetinue';
import { factionLabel } from '../../utils/factionLabel';
import type { ArmyState, RosterEntry } from '../../types/army';
import { computeUnitPoints, resolveUnit, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor, unitMatchesKeyword, factionForEntry } from '../points';
import { t } from '../../i18n';
import { SLOT_ORDER } from '../engagements';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade, deploymentUpgradeCap } from '../deploymentUpgrades';
import { getArchetypeRule, getEffectiveSlotFor, getEffectiveHqLimits, countsTroops, cleanArchetypeName, unlockingLegacies } from '../archetypes';
import { applyVariantSlotOverride, hasAllMarksVariant } from '../slotOverrides';
import { textLimitsOf, textDriven, anchorCount, entryNames } from '../textLimits';
import { markArmoryLost } from '../../utils/armoryGuard';
import { hhLegionKey, hhLegionKeys, hhLegionKeyOfLegacy, HH_LEGION_CHOICE_KEY } from '../codex_horus_heresy/archetypes';
import { findArmoryItem, isOptionAvailable, resolveUnitProfile } from '../resolver';
import { archetypeRequiredLegacy, unitRequiredLegacy, unitRequiredArchetype, archetypeOpensUnit, primarchOpened } from '../../lib/legacyGatedChoices';
import { ownWardAbilities, wardSave } from '../../lib/wardSave';
import { enhancementsUniquePerArmy } from '../equipMods';
import { CSM_LEGACY_ITEM_RESTRICTIONS } from '../codex_csm/legacies';
import { getAssassinAccessAlignment, entryHasKeyword } from '../keywords';
import { FACTION_NAMES } from '../../utils/factionLabel';
import { mobilityEmbarkBlockReason } from '../transportGate';
import { applyPlatoonSlotOverride, countsTowardOwnSlot } from '../codex_imperial_guard/platoon';
import { CHAOS_MARKS_GOD } from '../../types/keywords';
import { ASSASSIN_NAMES, getSlotUsage, getAopState } from '../slotUsage';
import { CTAN_SHARD_NAMES, computeFreeSlotAdjustments } from '../freeSlots';

export interface ValidateArchetypeRulesCtx {
  rule: ArchetypeRule;
  items: ValidationItem[];
  T: (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => string;
  state: ArmyState;
  data: FactionData;
  isSupplItem: (item: { factionSource?: string | null; }) => boolean;
  alliedData: FactionData;
  eng: Engagement;
  alliesShareAop: boolean;
  total: number;
}

export function validateArchetypeRules(ctx: ValidateArchetypeRulesCtx) {
  const { rule, items, T, state, data, isSupplItem, alliedData, eng, alliesShareAop, total } = ctx;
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
      if (n > cap) items.push({ type: 'error', text: T('valPointsCapUnit', { unit: name, cap, pts: state.pointLimit, step: u.max_per_points, n }) });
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
    if (knights > scions) items.push({ type: 'error', text: T('valPilotScion', { knights, scions }) });
    if (state.archetype === 'Freeblade' && (knights > 1 || scions > 1)) items.push({ type: 'error', text: T('valFreebladeSingle', { scions, knights }) });
  }

  // Horus Heresy datasheets that "can only be selected if the army has the Legacy of X".
  for (const item of state.army) {
    if (item.factionSource) continue;
    const need = unitRequiredLegacy(resolveUnit(item, data));
    if (need && !unlockingLegacies(state.archetype, state.legacy, state.legacy2, state.legacy3).includes(need)) items.push({ type: 'error', text: T('valUnitNeedsLegacy', { unit: item.unitName, legacy: need }) });
    const needArch = unitRequiredArchetype(resolveUnit(item, data));
    if (needArch && !archetypeOpensUnit(needArch, state.archetype, state.legacy, data.archetypes)) items.push({ type: 'error', text: T('valUnitNeedsArchetype', { unit: item.unitName, archetype: needArch }) });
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
      const bannedByKeyword = !item.factionSource && !!rule.bannedKeywords?.some(k => (resolveUnit(item, data)?.keywords ?? []).includes(k));
      if (!item.factionSource && (rule.bannedUnits.includes(item.unitName) || bannedByKeyword)) {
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
        const picked = (u.option_groups ?? []).some((g, gi) => g.choices.some((c, ci) => /^cortex controller$/i.test(c.name) && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
        const rp = resolveUnitProfile(item, u, state, data);
        if (picked || /Cortex Controller/i.test(rp.equippedWith ?? '') || (item.armory ?? []).some(a => /^cortex controller$/i.test(a.itemName))) controllers++;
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
            text: T('valMustSelectMark', { scope: cleanArchetypeName(state.archetype), unit: item.unitName, mark: rule.forcedMark }),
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

    // Abaddon's Chosen: at least 4 HQs, and "each of those 4" carries a different Mark. The fifth slot is free of that condition.
    if (state.archetype === "Abaddon's Chosen") {
      const hqMarks = new Set<string>();
      let hqs = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot !== 'HQ') continue;
        const u = resolveUnit(item, data);
        const m = u?.locked_mark ?? item.mark ?? '';
        hqs++;
        if (m) hqMarks.add(m);
      }
      if (hqs - hqMarks.size > 1 || (hqs >= 4 && hqMarks.size < 4)) items.push({ type: 'error', text: T('valAbaddonMarks', { n: hqMarks.size }) });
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
            items.push({ type: 'error', text: T('valSpecOpsVet', { n: vetItems.length }) });
          } else if (!vetItems.some(a => a.itemName.toLowerCase().includes('infiltrator'))) {
            items.push({ type: 'error', text: T('valSpecOpsInfiltrator') });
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
          items.push({ type: 'warn', text: T('valWarbandVet', { unit: item.unitName }) });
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
          text: T('valWhiteshields', { n: otherTroopsCount, platoons: cipCount }),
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
          text: T('valDaemonkinMark', { marks: [...marks].join(', ') }),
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
          text: T('valDaemonkinHq'),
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
          text: T('valDaemonkinBalance', { more, less, n: Math.abs(mainCount - alliedCount) }),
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
          text: T('valDaemonkinAbility', { units: [...lacksDaemon].join(', ') }),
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
        text: T('valPerHqCap', { unit: 'Chosen', cap: hqCount, n: chosenCount }),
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
        items.push({ type: 'error', text: T('valPerHqCap', { unit: u.name, cap: allowed, n: have }) });
      }
    }
  }

  // "Can not be selected without having an Overlord in the army." Read off any datasheet that prints it, for the primary army and, with
  // the ally's own units, for an allied detachment.
  {
    const done = new Set<string>();
    for (const item of state.army) {
      const src = item.factionSource ?? '', key = src + '::' + item.unitName;
      const d = item.factionSource ? alliedData : data;
      if (done.has(key) || !d) continue;
      done.add(key);
      const u = resolveUnit(item, d);
      const lim = u ? textLimitsOf(u).find(l => l.kind === 'requires') : undefined;
      if (!u || !lim || lim.kind !== 'requires' || !('units' in lim.anchor)) continue;
      const own = state.army.filter(e => (e.factionSource ?? '') === src).map(e => ({ ...e, factionSource: undefined }));
      if (anchorCount(lim.anchor, own, () => false, true, e => entryNames(e, resolveUnit(e, d))) === 0) {
        items.push({ type: 'error', text: T('valNeedsInArmy', { unit: u.name, needs: lim.anchor.units.join(' / ') }) });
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
          text: T('valPoxwalkers', { n: poxCount, cap: plagueCount }),
        });
      }
    }
  }

  // Iron Within, Iron Without: only for creature models without an existing ward save
  const ironWithinActive = state.traitPool.includes('Iron Within, Iron Without');
  if (ironWithinActive) {
    for (const item of state.army) {
      if (item.factionSource && !isSupplItem(item)) continue; // trait applies only to primary army units (+ integrated supplement)
      const u = resolveUnit(item, data) ?? (isSupplItem(item) && alliedData ? resolveUnit(item, alliedData) : null);
      if (!u || u.is_vehicle) continue; // vehicles use the Iron Repair effect, not inv save
      // "...do not already have a ward save from their datasheet or Armory": the same sum the unit card shows, without traits and Marks.
      const profile = resolveUnitProfile(item, u, state, data);
      const ward = wardSave({ abilities: ownWardAbilities(u, item), optionAbilities: profile.optionAbilities, equipInvSave: profile.equipMods.invulnSave, equipAbilities: profile.equipMods.grantedAbilities });
      if (ward !== null) {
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
      items.push({ type: 'error', text: T('valArchetypeNeedsLegacy', { archetype: state.archetype, legacy: needLegacy }) });
    }
  }

  // A Legacy tied to an archetype (the Legacy of the Sundered: Blackshields only)
  for (const ln of [state.legacy, state.legacy2]) {
    const need = ln ? data.legacies.find(l => l.name === ln)?.requires_archetype : null;
    if (need && state.archetype !== need) items.push({ type: 'error', text: T('valOnlyWithArchetype', { name: ln, archetype: need }) });
  }

  // a third Legacy only with an archetype that has three (Horus Heresy Shattered Legions)
  // "Select one improvement" traits: the effect only applies once the army has picked one (Dominic 2026-11-15).
  for (const tn of state.traitPool ?? []) {
    if (traitSubOptions(tn).length && !state.traitSubChoices?.[tn]) items.push({ type: 'warn', text: T('valTraitSubChoice', { trait: tn, options: traitSubOptions(tn).join(', ') }) });
  }
  if (state.legacy3 && !rule?.threeLegacies) items.push({ type: 'error', text: T('valThirdLegacy', { legacy: state.legacy3 }) });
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
          text: T('valLegacyMarkRestricted', { legacy: activeMarkRestrictedLegacy, unit: item.unitName, mark }),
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
          text: T('valChoiceNeedsKeyword', { unit: item.unitName, option: c.name, keyword: c.requires_keyword }),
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
        text: T('valOnePerArmy', { unit: name, n: count }),
      });
    }
  }

  // One limit shared by two datasheets: "Only one Leman Russ Tank Commander or Rogal Dorn Tank Commander per army." Each unit is
  // already unique by itself above; this adds the combined count (Imperial Guard 1.9).
  const SHARED_UNIQUE: string[][] = [['Leman Russ Tank Commander', 'Rogal Dorn Tank Commander']];
  for (const names of SHARED_UNIQUE) {
    const have = state.army.filter(i => !i.factionSource && names.includes(i.unitName)).length;
    if (have > 1 && names.every(n => (uniqueUnitCounts[n] ?? 0) <= 1)) {
      items.push({ type: 'error', text: T('valOnePerArmyTotal', { units: names.join(' / '), n: have }) });
    }
  }

  // The purchase-capped upgrades named above: only one unit in the army may have bought each.
  const uniqueInlineCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      // "One Techmarine per army may take one of the following ...": ONE unit of the army picks from the list, whichever choice it is.
      if (g.is_unique_per_army && g.choices.length > 0 && /\bper army\b/i.test(g.header)) {
        if (g.choices.some((_, ci) => (item.optionQty?.[gi]?.[ci] ?? 0) > 0)) {
          const key = `${item.unitName}::${g.header}`;
          uniqueInlineCounts[key] = (uniqueInlineCounts[key] ?? 0) + 1;
        }
        return;
      }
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
      items.push({ type: 'error', text: T('valUpgradeOncePerArmy', { unit: unitName, n: count, option: localiseAbility(header) }) });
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
        text: T('valVariantOncePerArmy', { unit: variant, n: count }),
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
        text: unitName === '*' ? T('valChoiceOncePerArmy', { option: choiceName, n: count }) : T('valUnitChoiceOncePerArmy', { unit: unitName, option: choiceName, n: count }),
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
        text: T('valDeployCap', { rule: deployUpRule.name, cap, pts: state.pointLimit, n: taken }),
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
      items.push({ type: 'error', text: T('valEnhancementUnique', { items: d }) });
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
        text: T('valSpecialWeaponNoTeam', { unit: it.customName || it.unitName }),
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
        text: T('valOneCtan', { n: ctanShardCount }),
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
  return { summoningExcl, freeSlots, aopState, aopMult, blackCrusadeActive };
}
