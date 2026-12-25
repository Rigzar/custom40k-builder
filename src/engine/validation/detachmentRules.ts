/**
 * The rules of ONE detachment: what its archetype, Legacies, Traits and codex ask of its own units. `validateArmy` runs this once for the main
 * army and once for the allied detachment, each read as an army of its own (engine/detachment.ts, `detachmentsOf`), so a rule written here holds
 * for both and there is no allied copy to forget. What is counted over the whole army (uniques, the Army Organisation Plan) is not here.
 */
import { validateArchetypeComposition } from './archetypeComposition';
import { takesSecondLegacy, traitSlots } from '../detachment';
import { secondTraitGate } from '../../lib/legacyGatedChoices';
import { forcedTraits } from '../forcedTraits';
import { hasAllMarksVariant } from '../slotOverrides';
import { allowedMarksFor } from '../validators';
import type { ValidationItem } from '../validators';
import type { ArchetypeRule } from '../archetypes/base';
import { traitSubOptions } from '../traitEffects';
import type { FactionData, Unit } from '../../types/data';
import type { ArmyState, RosterEntry } from '../../types/army';
import { resolveUnit, effectiveArchetypeFor } from '../points';
import { t } from '../../i18n';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade, deploymentUpgradeCap } from '../deploymentUpgrades';
import { getArchetypeRule, getEffectiveSlotFor, cleanArchetypeName, unlockingLegacies } from '../archetypes';
import { textLimitsOf, textDriven, anchorCount } from '../textLimits';
import { hhLegionKey, hhLegionKeys, hhLegionKeyOfLegacy } from '../codex_horus_heresy/archetypes';
import { resolveUnitProfile } from '../resolver';
import { archetypeRequiredLegacy, unitRequiredLegacy, unitRequiredArchetype, archetypeOpensUnit, primarchOpened } from '../../lib/legacyGatedChoices';
import { ownWardAbilities, wardSave } from '../../lib/wardSave';
import { CSM_LEGACY_ITEM_RESTRICTIONS } from '../codex_csm/legacies';
import { entryHasKeyword } from '../keywords';
import { countsTowardOwnSlot } from '../codex_imperial_guard/platoon';
import { CHAOS_MARKS_GOD } from '../../types/keywords';


export interface ValidateDetachmentCtx {
  rule: ArchetypeRule;
  items: ValidationItem[];
  T: (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => string;
  /** The detachment's own state and codex: no unit of the other detachment is in `state.army`. */
  state: ArmyState;
  data: FactionData;
  isSupplItem: (item: { factionSource?: string | null }) => boolean;
}

export function validateDetachmentRules({ rule, items, T, state, data, isSupplItem }: ValidateDetachmentCtx): void {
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

  if (rule) {
    // Which units it lets in, the HQ it needs and the Mark they carry.
    validateArchetypeComposition(rule, state, data, T, items);

    // Horus Heresy general archetypes: the Legion of the army is the Legion of its Legacy, so there must be one
    if (rule.requiresLegacy && !state.legacy) {
      items.push({ type: 'error', text: `${cleanArchetypeName(state.archetype)}: select a Legacy. The Legion of that Legacy is the Legion of the whole army.` });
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
      const u = resolveUnit(item, data);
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
  if (!rule?.noAnimosity && !state.traitPool.includes('Black Crusade') && !ascendedInArmy && Object.keys(data.animosity).length > 0) {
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

  // Traits and the second Legacy, by the same rules and the same slot count as the picker and the store (detachment.ts).
  for (const tn of state.traitPool) {
    const tr = data.traits.find(t => t.name === tn);
    if (tr?.requires_archetype && tr.requires_archetype !== state.archetype) items.push({ type: 'error', text: T('valOnlyWithArchetype', { name: tn, archetype: tr.requires_archetype }) });
    if (tr?.requires_legacy && tr.requires_legacy !== state.legacy && tr.requires_legacy !== state.legacy2) items.push({ type: 'error', text: T('valTraitNeedsLegacy', { trait: tn, legacy: tr.requires_legacy }) });
  }
  const traitGate = secondTraitGate(data.archetypes.find(x => x.name === state.archetype));
  if (traitGate && state.traitPool.length > 1 && !traitGate.includes(state.traitPool[0])) {
    items.push({ type: 'error', text: T('valSecondTraitGate', { archetype: state.archetype, a: traitGate[0], b: traitGate[1] }) });
  }
  // a Legacy that Skirmish bars for the Traits it names is reported as such below, not as too many Traits
  const maxTraits = traitSlots(data, state, state.engagement, state.campaignTraitBonus ?? 0);
  if (state.traitPool.length > maxTraits && !(state.engagement === 'skirmish' && forcedTraits(state.legacy))) {
    items.push({ type: 'error', text: T('valOnlyTwoTraits', { count: state.traitPool.length, max: maxTraits }) });
  }
  // Imperial Guard "Ministorum World" (1.05): "The army must select two Traits and may then select a third Trait THAT IS PAID PER UNIT (NOT PER
  // MODEL). That Trait is free." The cost table marks a per-model Trait with an asterisk, so the third pick may not carry one; the store
  // prices that slot at 0 either way, which is why it has to be said.
  if (state.legacy === 'Ministorum World' && state.traitPool.length >= 3) {
    const def = data.traits.find(t => t.name === state.traitPool[2]);
    if ([def?.pts_unit, def?.pts_char, def?.pts_monster, def?.pts_veh].some(v => typeof v === 'string' && v.trimEnd().endsWith('*'))) {
      items.push({ type: 'error', text: T('valMinistorumThirdTraitPerUnit', { trait: state.traitPool[2] }) });
    }
  }
  if (state.legacy2 && !takesSecondLegacy(data, state.archetype, state.traitPool)) items.push({ type: 'error', text: T('val2ndLegacyRequiresTrait') });
}
