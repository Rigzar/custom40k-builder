import { isAlliedEntry } from '../types/army';
import { useState, useEffect, useRef, Fragment } from 'react';
import { mergeWeaponAbilities } from '../engine/abilityMerge';
import { armoryDataFor } from '../engine/armorySource';
import type { RosterEntry, Mark, ArmorySelection, TraitSelection } from '../types/army';
import type { Unit, Weapon, Choice, ArmoryItem, FactionData, Model } from '../types/data';
import { useArmyStore, type ArmyStore } from '../store/army';
import { resolveUnit, liveArmoryPoints, effectiveArchetypeFor, effectiveLegacyFor, groupConstraint, unitMatchesKeyword, variantPromotionCap, perOwnedWeaponCap, inlinePerModelCap, swarmControllersBonus as swarmControllersBonusFor } from '../engine/points';
import { localiseAbility, parseAbility } from '../data/coreRules';
import { isWeaponTrait, extractWeaponGains, weaponCopiesPerModel, isOrkKustomJob } from '../engine/equipMods';
import { wardSources, ownWardAbilities, markWardedCount } from '../lib/wardSave';
import { resolveUnitProfile, isOptionAvailable, loadoutClauseFor, resolveClauseItems, findArmoryItem, removedAbilityNames, dropRemovedAbilities } from '../engine/resolver';
import { armoryItemsLostByDeselecting, dropLegacyArmory, markArmoryLost } from '../utils/armoryGuard';
import { OPT_IN_TRAITS, optInTraitApplies } from '../store/army';
import { usesReputations, factionSymbolFile } from '../utils/factionLabel';
import { powerMetaByName, powerEffectByName } from '../utils/psychicFormat';
import { weaponBaseName, weaponMode, isModeRow, resolveChoiceWeapons, traitsFor } from '../utils/weaponName';
import { getArchetypeRule, promotionFragment } from '../engine/archetypes';
import { isSupportSystemGroup, supportSystemCap, supportSystemsOwned, enforcerWeaponBonus } from '../lib/supportSystems';
import { markAccess } from '../lib/markAccess';
import { ArmoryWeaponTag } from './ArmoryWeaponTag';
import { hasAllMarksVariant, ascendedKeywordLine } from '../engine/slotOverrides';
import { isAttendantModel, armoryTypeHolders } from '../lib/battleProfile';
import { isPlatoonMemberUnit, listPlatoonAnchors, PLATOON_ANCHOR_UNIT } from '../engine/codex_imperial_guard/platoon';
import { IG_INFANTRY_ORDERS, IG_VEHICLE_ORDERS, IG_LEGACY_ORDERS } from '../engine/codex_imperial_guard/special-abilities';
import { getArmySymbolUrl } from '../utils/getArmySymbolUrl';
import { SACRED_NUMBERS } from '../engine/codex_chaos_daemons/resolver';
import { unitSubfactions, DE_SUBFACTIONS } from '../engine/codex_dark_eldar/subfaction';
import { DARK_ELDAR_COMBAT_DRUGS, hasCombatDrugs } from '../engine/codex_dark_eldar/combatDrugs';
import { freeVeteranCap, veteranAbilityItems } from '../engine/freeVeterans';
import { hhMarkFor } from '../engine/codex_horus_heresy/archetypes';
import { MarkBadge } from './MarkBadge';
import { ArmoryModal } from './ArmoryModal';
import { TraitsModal } from './TraitsModal';
import { PsychicModal } from './PsychicModal';
import { hasMarkStatMods } from '../lib/markMods';
import { resolveStatValue } from '../lib/statPipeline';
import { getFactionCat, HDR_BG, HDR_BORDER } from '../lib/factionTheme';
import { useT, tpl, useLanguage } from '../i18n';
import { slotLabel } from '../utils/slotLabel';
import { unitTypeLabel } from '../utils/unitTypeLabel';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade, deploymentUpgradeCost, deploymentUpgradeCap } from '../engine/deploymentUpgrades';
import { nm, eqText } from '../utils/localName';
import { AbilityTokens, WeaponTypeTip, RuleText, UnitTypeTip, KeywordTip } from './AbilityTokens';
import { knowsEveryPower } from '../engine/knownPowers';

// NOTE: marks shown per unit come from the unit's mark option_group choices[], not this array.
// This array is kept only for the Black Crusade champion display which needs all 4 god marks.

const MARK_ICON: Record<string, string> = {
  Khorne:    '/mark-icons/khorne.svg',
  Nurgle:    '/mark-icons/nurgle.svg',
  Slaanesh:  '/mark-icons/slaanesh.svg',
  Tzeentch:  '/mark-icons/tzeentch.svg',
  Undivided: '/mark-icons/undivided.svg',
};
const MARK_STYLE: Record<string, { idle: string; active: string; filter: string }> = {
  Khorne:    { idle: 'border-red-900    text-red-400/70',    active: 'border-red-600    bg-red-900/50    text-red-300',    filter: 'brightness(0) invert(1) sepia(1) saturate(8) hue-rotate(300deg)' },
  Nurgle:    { idle: 'border-green-900  text-green-400/70',  active: 'border-green-700  bg-green-900/50  text-green-300',  filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(80deg)' },
  Slaanesh:  { idle: 'border-purple-900 text-purple-400/70', active: 'border-purple-700 bg-purple-900/50 text-purple-300', filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(220deg)' },
  Tzeentch:  { idle: 'border-blue-900   text-blue-400/70',   active: 'border-blue-700   bg-blue-900/50   text-blue-300',   filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(180deg)' },
  Undivided: { idle: 'border-zinc-700   text-zinc-400/70',   active: 'border-amber-700  bg-amber-900/30  text-amber-300',  filter: 'brightness(0) invert(1) sepia(1) saturate(2) hue-rotate(-15deg)' },
};

const STAT_ICONS: Partial<Record<string, string>> = {
  M:    '/stat-icons/move.svg',
  WS:   '/stat-icons/weapon-skill.svg',
  BS:   '/stat-icons/ballistic-skill.svg',
  S:    '/stat-icons/strength.svg',
  STR:  '/stat-icons/strength.svg',
  T:    '/stat-icons/toughness.svg',
  W:    '/stat-icons/wounds.svg',
  HP:   '/stat-icons/wounds.svg',
  A:    '/stat-icons/attacks.svg',
  LD:   '/stat-icons/leadership.svg',
  SV:   '/stat-icons/save.svg',
  I:    '/stat-icons/initiative.svg',
  AP:   '/stat-icons/armour-penetration.svg',
  D:    '/stat-icons/damage.svg',
  Range: '/stat-icons/range.svg',
};

const WEAPON_TYPE_ICONS: Partial<Record<string, string>> = {
  'Rapid Fire': '/weapon-type-icons/rapid-fire.svg',
  Assault:      '/weapon-type-icons/assault.svg',
  Heavy:        '/weapon-type-icons/heavy.svg',
  Pistol:       '/weapon-type-icons/pistol.svg',
  Grenade:      '/weapon-type-icons/grenade.svg',
  Melee:        '/weapon-type-icons/melee.svg',
};

// Theme-resolved (see --icon-tint in index.css). These two cover ~30 icons between them:
// the stat header, the model rows and every weapon-table column.
const STAT_ICON_FILTER = 'var(--icon-tint-gold)';
const TYPE_ICON_FILTER  = 'var(--icon-tint)';

// getFactionCat / HDR_BG / HDR_BORDER moved to lib/factionTheme.ts so the battle view wears the
// same colours instead of a third copy of these hex values.

const MARK_BONUSES: Record<string, { inf: string; char: string; veh: string }> = {
  Khorne:    { inf: '+1 Attack',       char: '+1 Strength (character)',          veh: 'Tank Shock: double hit' },
  Nurgle:    { inf: '+1 Toughness',    char: '+1 Wound (character)',             veh: 'Recover damage in Reinforce (2D6, 7+)' },
  Slaanesh:  { inf: '+1 Initiative',   char: '+2" Move (character)',             veh: '-1/-2 enemy Leadership (18"/9")' },
  Tzeentch:  { inf: '"Warded"',        char: 'Psyker +1 power/turn (character)', veh: 'Warpflamer 9" Assault4 S4 AP-1' },
  Undivided: { inf: 'Gains mark benefits when destroying enemy units', char: '', veh: '' },
};

// The Mark stat table moved to lib/markMods.ts, so the unit card, the printed card and the
// battle view all read one copy of the codex's own wording (GH#128).

// applyDelta moved to lib/statPipeline.ts as applyStatDelta, so the unit card and the battle
// view round and floor stats the same way.
const STAT_KEYS_INF = ['M','WS','BS','S','T','W','I','A','LD','SV'] as const;
const STAT_KEYS_VEH = ['M','BS','S','FRONT','SIDE','REAR','I','A','HP'] as const;

interface Props {
  item: RosterEntry;
  /**
   * "Collapse all" / "Expand all", driven from `ArmyList`. A COUNTER, not a boolean: pressing the
   * same button twice has to work, and a card the player has since opened by hand must still
   * follow the next press. The card sets itself to `collapseAll` whenever the counter changes and
   * is otherwise free to answer its own header.
   */
  collapseSignal?: number;
  collapseAll?: boolean;
}

function isMarkGroup(g: { constraint: { type: string } }) {
  return g.constraint.type === 'mark';
}

function unitMinSize(u: Unit) {
  if (!u.models.length) return 1;
  return Math.max(1, u.models.reduce((s, m) => s + m.min, 0));
}
function unitMaxSize(u: Unit) {
  if (!u.models.length) return 1;
  return u.models.reduce((s, m) => s + m.max, 0) || 1;
}

const CAP_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "up to three" is the sheet's number; when a promotion (Yngir) raises the cap the header states the cap in force. */
function headerForPromotedCap(header: string, g: { constraint: { max?: number }; promoted_constraint?: unknown }, gc: { max?: number }): string {
  if (!g.promoted_constraint || gc !== g.promoted_constraint) return header;
  const from = g.constraint.max, to = gc.max;
  if (from == null || to == null || from === to || !CAP_WORDS[from]) return header;
  return header.replace(new RegExp('\\b' + CAP_WORDS[from] + '\\b', 'i'), CAP_WORDS[to] ?? String(to));
}

export function UnitCard({ item, collapseSignal, collapseAll }: Props) {
  const t = useT();
  const { language: uiLang } = useLanguage();
  const store: ArmyStore = useArmyStore();
  const { data, alliedData, alliedFaction, supplementData, traitPool, alliedTraitPool, removeUnit, duplicateUnit, updateUnit, updateModelSize, setOptionQty, setUnitCustomName, setPlatoonLink, army, legacy, legacy2, archetype, addArmoryItem, removeArmoryItem } = store;
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [vetOpen, setVetOpen] = useState(false);
  const [vehOpen, setVehOpen] = useState(false);
  const [traitsOpen, setTraitsOpen] = useState(false);
  const [psyOpen, setPsyOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [editingName, setEditingName] = useState(false);
  // Follow "collapse all"/"expand all" when the counter moves. Skips the first render so a card
  // added to the list does not snap shut. Above the early return below, deliberately.
  const firstCollapseSignal = useRef(true);
  useEffect(() => {
    if (firstCollapseSignal.current) { firstCollapseSignal.current = false; return; }
    setCollapsed(!!collapseAll);
    // `collapseAll` is read, not watched: the counter is what says "the player pressed it".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseSignal]);

  if (!data) return null;
  const uPlain = resolveUnit(item, data);
  if (!uPlain) return null;
  // An archetype HQ promotion that grants Armory access (Tyranids Megafauna / Subterranean Assault: "The model gains access to the
  // Hive Fleet Armory") is priced and offered like a Character: the Hive Fleet items are Character-only (p_char), and the Carnifex already reaches the Armory through champion_has_armory.
  const rule = getArchetypeRule(effectiveArchetypeFor(item, store));
  const promoRule = item.archetypeHqUpgrade ? rule?.hqPromotion : null;
  const u = promoRule?.grantsArmoryAccess && promotionFragment(promoRule, uPlain.name) ? { ...uPlain, armory_as_character: true } : uPlain;
  // Look up an armory item's full data (range, type, stats) across all armory sources — the same ones the resolver
  // searches, including the foreign armory an archetype grants (Traitor Guard: the Chaos Space Marines Armory and the
  // Mark armories), supplements, allies and borrowed armories. The card had its own shorter list, so an item that only
  // exists in a foreign armory (Juggernaut of Khorne, Daemonic armor...) was found for nothing: no description under it,
  // no veteran/vehicle category (Discord, 2026-10-20).
  // Nineteen armoury items exist twice under one name: once for models and once as the VEHICLE
  // version (Black Templars' Blessed hull, IG's Vox, T'au's Target lock...). Looking one up without
  // saying who is asking returned the first, so a vehicle's upgrade was filed under "general
  // equipment" and left out of the Vehicle upgrades list on its own card.
  const findArmoryItemData = (d: FactionData, sel: ArmorySelection): ArmoryItem | undefined => findArmoryItem(d, sel, !!u.is_vehicle);

  const rp = resolveUnitProfile(item, u, store, data);
  const {
    pts, effectiveSlot,
    effectiveMark, markIsForced, statModMark, markUsesVetSlot, vetMax,
    variant, variantActive, modelsToShow, squadLeaderIdx, referenceModels,
    effectivePsyker, psykerGroupIdx,
    isFavored, effectiveHasVetAbilities, equippedWith, weaponsToShow, weaponGroups, weaponTraitMap,
    injectedAbilities, hiddenUpgradeAbilityLabels, hiddenUpgradeAbilityLines, injectedRuleNotes, equipMods, traitEquipMods,
    traitStatMods, traitAbilities,
    blackCrusadeChampion,
    optionStatMods, optionStatSets, optionStatExact, optionAddedUnitTypes, optionSetUnitType, optionAbilities,
    attachedDrones, keywords
  } = rp;
  const ctanYngirActive = keywords.some(k => k.match(/\byngir\b/i));
  const baseTypeDisplay = optionSetUnitType ?? u.unit_type;
  const unitTypeDisplay = [baseTypeDisplay, ...optionAddedUnitTypes].filter(Boolean).join(', ');
  const factionCat = getFactionCat(data.faction);

  // Bug 1: vehicles with WS (e.g. Soul Grinder) need WS in the stat display
  // A vehicle whose printed WS is "-" gets one from an option (Triarch Stalker's Reinforced forelimbs: "gains WS 3+"), and
  // the column has to exist for it to show.
  const vehicleHasWS = u.is_vehicle && (!!optionStatSets?.WS || modelsToShow.some(m => m.stats?.WS && m.stats.WS !== '-'));
  // "Transport: This model has a transport capacity of 10 infantry models, excluding …" — the
  // number is what a player checks while building, so it is surfaced on the profile header. The
  // sentence itself stays in Abilities, since it carries the exclusions.
  const transportAbility = (u.abilities ?? []).find(a => /transport capacity of\s*\d+/i.test(a)) ?? null;
  // A bought upgrade can change it ("Lugga: ... its transport capacity to 20 infantry models"). A line that makes the
  // number depend on the weapon ("When equipped with a Kannon ... 10") is left to the text.
  const upgradedCapacity = (injectedAbilities ?? []).map(l => /when equipped/i.test(l) ? null : l.match(/transport capacity to\s*(\d+)/i)).find(Boolean);
  const transportCapacity = upgradedCapacity
    ? Number(upgradedCapacity[1]) || null
    : transportAbility
    ? Number(transportAbility.match(/transport capacity of\s*(\d+)/i)?.[1]) || null
    : null;
  // InvSv stat: best of base-ability + equipment + ACTIVE TRAITS inv saves.
  // SOURCE (core_rules_text.txt): Ward Save is unaffected by AP, used after armor save fails.
  // Unconditional sources all update the stat column:
  //   - base abilities (Daemon=5+, Greater Daemon=4+, Seal of corruption=4+…)
  //   - equipment (Terminator armor=5+, Cataphractii=4+…)
  //   - traits: Iron Within inv_save effect, Berserk(5+) from Laboratory Experiments
  // Conditional ones (Desecration "near objectives") stay only in Abilities section text.
  // The whole derivation lives in lib/wardSave.ts so the printed datacard and the Battle View
  // can run the same one. It used to be here and only here, which is why a Daemon printed a
  // card with no ward save on it (163 datasheets across all 18 factions).
  const ward = wardSources({
    abilities: ownWardAbilities(u, item), equipInvSave: equipMods.invulnSave,
    optionAbilities, traitAbilities, equipAbilities: equipMods.grantedAbilities,
    markWarded: markWardedCount(effectiveMark, blackCrusadeChampion, u.abilities),
  });
  const effectiveInvSv = ward.value;
  // Source markers for the ◆ indicator — the card's own tie-breaking, unchanged: equipment
  // claims a tie with the datasheet, a trait does not claim a tie with equipment.
  const invSvFromEquip = ward.equipment !== null && (ward.datasheet === null || ward.equipment <= (ward.datasheet ?? 99)) && ward.equipment === effectiveInvSv;
  const invSvFromTrait = ward.trait !== null && ward.trait === effectiveInvSv && ward.equipment !== effectiveInvSv;

  // A vehicle can carry a ward save too (Daemonic possession gives it the Daemon ability's 5+): the column was only added for infantry,
  // so the save was bought and never shown (GH#316, Sophtym).
  const statKeys: readonly string[] = u.is_vehicle
    ? [...(vehicleHasWS ? ['M','WS','BS','S','FRONT','SIDE','REAR','I','A','HP'] : STAT_KEYS_VEH), ...(effectiveInvSv !== null ? ['InvSv'] : [])]
    : [...STAT_KEYS_INF, ...(effectiveInvSv !== null ? ['InvSv'] : [])];
  // The stat cell of a model profile shown OUTSIDE the main Profile table (the promotion / add-on model panels of the Build
  // section). It used to print the datasheet value: Aspiring Champion showed neither his Mark's bonus nor the Favoured +1
  // Attack, while the Profile table did (GH#309, DemonGyro). Same pipeline, same inputs.
  const sideStat = (leader: boolean, equip: boolean) => (raw: string, k: string) => resolveStatValue(raw, k, {
    unit: u,
    marks: blackCrusadeChampion ? ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch'] : statModMark ? [statModMark] : [],
    favouredLeader: leader,
    traitStatMods, optionStatMods, optionStatSets, optionStatExact,
    equipMods, traitEquipMods,
    isEquipTarget: equip,
    ctanYngirActive,
  });
  const minSize = unitMinSize(u);
  // A Legendary Retinue member is taken at its MINIMUM size, never a bigger squad ("up to 4 models"): one model, or the pair a datasheet
  // fixes (Geminae Superia, Ethereal Guard), whatever size range its own datasheet has.
  const maxSize = item.retinue ? minSize : unitMaxSize(u);
  // Disjoint legal range ("1 or 4-10", e.g. Necrons Lychguard) — see Model.squad_min. Only
  // meaningful for single-model-group units; multi-group units use the modelSizes stepper instead.
  const squadMin = u.models.length === 1 ? u.models[0].squad_min : undefined;
  // Dynamic ratio cap for a secondary model group (e.g. Traitor Guard "1 Chaos Ogryn per 10
  // Traitor Guardsman") — see Model.ratio_per_n/ratio_of. Falls back to the static max when unset.
  const effectiveModelMax = (m: typeof u.models[number]) => {
    if (!m.ratio_per_n || !m.ratio_of) return m.max;
    const primaryCount = item.modelSizes?.[m.ratio_of] ?? 0;
    return Math.min(m.max, Math.floor(primaryCount / m.ratio_per_n));
  };
  // Only count mark groups whose host condition holds — a Horus Heresy unit's Mark-of-Chaos
  // group (available_if: Chaos Space Marines force) must not show under a Space Marine host.
  // scope 'archetype' conditions must check the archetype governing THIS item's own detachment
  // (ally archetype for allied-scope units — e.g. Kroot Master Shaper's "Kroot Hunting Pack"
  // option when Tau is the ALLY); scope 'force' stays on the PRIMARY faction by design (its only
  // data user is the integrated HH supplement, whose host is the primary army).
  const itemArchetype = effectiveArchetypeFor(item, store);
  const hhLegionMark = data.faction.startsWith('Horus Heresy:') && !item.factionSource ? hhMarkFor(effectiveLegacyFor(item, store), data.faction, u) : null;
  const itemLegacies = [effectiveLegacyFor(item, store), item.factionSource && isAlliedEntry(item, store.alliedFaction) ? '' : (getArchetypeRule(store.archetype ?? '')?.legacy2ArmoryOnly ? '' : store.legacy2)].filter(Boolean) as string[];
  const hasMarkGroup = u.option_groups.some(g =>
    g.constraint.type === 'mark' &&
    isOptionAvailable(g.available_if, effectiveMark ?? null, keywords, data.faction, itemArchetype, !!item.blackCrusadeHQ || hasAllMarksVariant(item, u)));
  // Whether this unit may be given a Mark, and which ones. NOT `data.animosity` alone: that
  // table exists only for CSM and Chaos Daemons, so the two archetypes whose whole point is
  // letting a non-Chaos army buy Marks could never show a button. See lib/markAccess.ts.
  // An ALLIED Chaos Space Marines unit asks whether ITS OWN faction fields Marks (its animosity table), not the primary's: under a
  // Space Marines or Imperial Guard host `data.animosity` is empty, so no allied CSM unit could ever take a Mark (Stu, Discord 2026-10-22).
  const markData = (alliedFaction && isAlliedEntry(item, alliedFaction) && alliedData) ? alliedData : data;
  const markPick = markAccess(u, markData, getArchetypeRule(itemArchetype), effectiveSlot, markIsForced, hasMarkGroup);
  // Armory access gated behind a variant promotion (e.g. Traitor Sergeant, Aspiring Champion —
  // header says "...gains access to [weapons and gear from] the Armory") is shown inside that
  // variant's own collapsible block, not in the global action row.
  // Armory in a variant block is surfaced inside that block — the global action-row button
  // must not also appear. Detect: any variant_link group when champion_has_armory is true,
  // OR a variant_link whose header explicitly mentions "armory".
  const armoryGatedByVariant = u.option_groups.some(g =>
    g.variant_link && (/armory/i.test(g.header) || u.champion_has_armory)
  );
  // A built-in champion/leader model (e.g. Plague Champion: min===1, max===1 in models[1]) with
  // its own Armory access gets a dedicated profile+Armory block (see squad-size section below)
  // instead of the generic bottom Armory button.
  const builtInChampion = u.models.length > 1 && u.models[1].min === 1 && u.models[1].max === 1 ? u.models[1] : null;
  const championArmoryInOwnBlock = !!builtInChampion && u.champion_has_armory && !armoryGatedByVariant;
  // NOTE: a bare `variantActive` fallback (any promoted variant model gets Armory access,
  // regardless of has_armory_access/champion_has_armory) used to live here. Audited 2026-06-21
  // against every faction's variant_models units: zero genuinely need it — Eldar Exarchs/Klaivex
  // etc. have their own fixed-cost option_groups for wargear, no Armory mechanic. Removed; if a
  // promoted variant genuinely needs Armory, set champion_has_armory/has_armory_access explicitly.
  // Uncategorized ("regular") equipment is always personal wargear (relics, armor, banners…) —
  // every faction's regular list has zero p_veh pricing, so a non-character vehicle never has
  // anything to do there. Used below to hide the generic Armory button for those units instead
  // of leaving a dead-end that duplicates "Vehicle equipment"/"Veteran" (GitHub #15 follow-up).
  // Vehicle-bodied characters (is_character: true) keep access, since relics are priced via p_char.
  // Reads all faction data sources (primary, allied detachment, all supplements) since this only
  // needs to know whether ANY regular item exists anywhere in the faction, allied or not.
  // What a non-character VEHICLE can still find in the general sections. Nothing, in every faction
  // but Orks: 178 vehicle datasheets across the live sheets grant "vehicle equipment from the
  // Armory" and none grants general access, and the general sections carry no vehicle price column.
  // Ork Kustom jobs are the exception — their own section, flat-priced, and 13 Ork vehicle
  // datasheets say "Can get one Kustom job". Mirrors the filter in ArmoryModal; without this the
  // button would open an empty window for every other faction's tanks.
  const vehicleHasGeneralItems = [data, alliedData, ...Object.values(supplementData)].filter(Boolean).some(d =>
    [d!.armory_general, ...Object.values(d!.armory_marks), ...Object.values(d!.armory_legions)]
      .some(src => [...(src.weapons as ArmoryItem[]), ...(src.equipment as ArmoryItem[])]
        .some(a => !a.category && isOrkKustomJob(a.name)))
  );
  // "Any model may pick up to two SUPPORT SYSTEMS from the armory" (the Remora Stealth Drones): the group is there to be bought from the Armory, so the button is too,
  // even though the datasheet carries no general access flag (Sedroc 2026-11-05: "Remoras can't take any upgrades. There is no button for that.").
  const hasSupportSystemGroup = (u.option_groups ?? []).some(g => isSupportSystemGroup(g));
  // Armory access that belongs to a model TYPE of a mixed unit (the Sslyth of a Court of the Archon): the button shows
  // while at least one model of that type is in the unit.
  const hasArmoryTypeHolder = !u.has_armory_access && armoryTypeHolders(u, item.modelSizes) > 0;
  const showArmory = (u.has_armory_access || hasArmoryTypeHolder || hasSupportSystemGroup || (u.champion_has_armory && !armoryGatedByVariant && !championArmoryInOwnBlock))
    && (!u.is_vehicle || u.is_character || vehicleHasGeneralItems);
  // When Armory access is gated to a single champion/promoted-variant model (not the whole unit),
  // the live profile's equipment stat-mods (T/Sv/etc. from `item.armory`) must only land on THAT
  // model's row — applying them to every row would bleed e.g. a Nob's Mega armor onto the base
  // squad's stats too (GH#6 bug report).
  const equipModsScopedToChampion = !u.has_armory_access && (championArmoryInOwnBlock || armoryGatedByVariant);

  // Legacy of the Alien Hunters: "Each model can receive the 'Special ammunition' equipment,
  // regardless of whether it has access to the armory." — universal toggle bypassing showArmory.
  // SOURCE: space_marines/archetypes.json "Legacy of the Alien Hunters" desc.
  const alienHuntersActive = [legacy, legacy2].includes('Legacy of the Alien Hunters');
  const specialAmmunition = alienHuntersActive
    ? Object.values(data.armory_legions).flatMap(l => l.equipment as ArmoryItem[]).find(a => a.name === 'Special ammunition')
    : undefined;
  const specialAmmoSelection = specialAmmunition
    ? item.armory.find(a => a.itemName === 'Special ammunition')
    : undefined;

  // For allied units, use their own faction's armory for capability checks.
  // alliedData = user-selected allied detachment; supplementData = primary faction supplementals.
  // A genuine, user-picked Allied Detachment only — NOT a same-army supplement injection (Horus
  // Heresy, Legio Titanicus, Daemonkin, ...), which stays scoped to the primary's own trait pool.
  // Mirrors ArmoryModal.tsx's isTrueAllyUnit / resolver.ts's isAlliedDetachmentUnit.
  const isTrueAllyUnit = !!(alliedFaction && isAlliedEntry(item, alliedFaction));
  const effectiveArmData = armoryDataFor(item, data, alliedFaction, alliedData, supplementData);
  // The rule text of an option choice that has no weapon of its own (an upgrade like Magos "Manipulus",
  // a piece of gear like "Omnispex"): the unit's own ability that opens with the choice's name, else
  // the Armory item of that name. Without it the picker showed a bare name (Discord, 2026-10-24).
  const choiceBlurb = (name: string): string | null => {
    const key = name.trim().toLowerCase();
    for (const ab of u.abilities) {
      const t = ab.trimStart();
      if (!t.toLowerCase().startsWith(key)) continue;
      const rest = t.slice(key.length);
      if (!/^\s*[:\n]/.test(rest)) continue;
      const body = rest.replace(/^[\s:]+/, '').trim();
      if (body.length > 10) return localiseAbility(body);
    }
    for (const section of ['equipment', 'weapons'] as const) {
      const arm = findArmoryItemData(effectiveArmData, { itemName: name, section } as any);
      if (arm?.desc && !arm.profiles?.length && !arm.range) return localiseAbility(arm.desc);
    }
    return null;
  };
  // "Swarm Controllers" Army Trait (ki-tau-swarmcontrollers-unmodelled-01): "Models with access to
  // drones may buy up to three drones in any combination instead of two" — raises the Drone
  // controller option_group's fixed_max by +1. Uses the allied trait pool for an allied Tau unit.
  const effectiveTraitPool = (isTrueAllyUnit && alliedData) ? alliedTraitPool : traitPool;
  // A Horus Heresy/Legio Titanicus-sourced unit's own `armory_general` never carries Veteran
  // Ability items (armoryDataFor/armorySource.ts keeps it deliberately un-merged with the host's,
  // so the two render as separate tabs instead of one mixed list) — only the HOST codex's General
  // armory has them. Mirrors ArmoryModal.tsx's `inheritsHostArmory`/`ownArmoryGenerals`: without
  // this, the ★ Veteran button never appeared for ANY HH/Legio unit with `veteran_max` set (found
  // 2026-08-26 while testing the veteran-remove fix, on Legion Terminator Cataphractii Squad).
  const inheritsHostArmory = !!item.factionSource && !!(isTrueAllyUnit
    ? alliedData?.inherits_parent_armory
    : supplementData[item.factionSource]?.inherits_parent_armory);
  const allArmories = [
    effectiveArmData.armory_general,
    ...(inheritsHostArmory ? [data.armory_general] : []),
    ...Object.values(effectiveArmData.armory_marks),
    ...Object.values(effectiveArmData.armory_legions),
  ];
  const hasFactionVeteranItems = effectiveHasVetAbilities &&
    allArmories.some(src => (src.equipment as ArmoryItem[]).some(a => a.category === 'veteran'));
  const hasFactionVehicleItems = u.is_vehicle &&
    allArmories.some(src => (src.equipment as ArmoryItem[]).some(a => a.category === 'vehicle'));

  const vetItemsCount = item.armory.filter(a => findArmoryItemData(effectiveArmData, a)?.category === 'veteran').length;
  const vehItemsCount = item.armory.filter(a => findArmoryItemData(effectiveArmData, a)?.category === 'vehicle').length;

  const isMainFaction = item.unitName in data.units;
  const showTraits = isMainFaction && item.traits.length > 0;
  const hasTraitConflict = false;

  const hasEquipEffects = Object.keys(equipMods.statDeltas).length > 0 || equipMods.armorSave !== null || equipMods.invulnSave !== null
    || Object.keys(traitEquipMods.statDeltas).length > 0 || traitEquipMods.armorSave !== null;

  function setQty(gi: number, ci: string | number, qty: number) {
    // "one" constraint = exclusive pick (radio), not independent checkboxes — selecting a new
    // choice must clear any other choice already on in this group, or the player ends up able
    // to buy every option in a "may be equipped with one of the following" group at once.
    // Exception: Eldar "Exemplars of the Shrines" lets an Exarch take TWO Exarch Powers, so the
    // "one Exarch Power" group is allowed up to `exarchPowersCount` selections instead of 1.
    const g = u.option_groups[gi];
    if (groupConstraint(g, item, u).type === 'one' && qty > 0 && ci !== '__inline') {
      const isExarchPowerGroup = /Exarch Power/i.test(g.header);
      const oneMax = isExarchPowerGroup
        ? (getArchetypeRule(effectiveArchetypeFor(item, store))?.exarchPowersCount ?? 1)
        : 1;
      const current = item.optionQty?.[gi] ?? {};
      const others = Object.keys(current).filter(
        o => o !== String(ci) && o !== '__inline' && current[Number(o)] > 0,
      );
      // Keep at most (oneMax − 1) other selections on; clear the excess.
      for (const otherCi of others.slice(0, Math.max(0, others.length - (oneMax - 1)))) {
        setOptionQty(item.id, gi, Number(otherCi), 0);
      }
    }
    setOptionQty(item.id, gi, ci, qty);
  }

  return (
    <div className={`bg-zinc-900 border border-zinc-700 mb-3 overflow-hidden unit-card${u.is_character ? ' unit-card-char' : ''}`}>
      {/* ── Header ── */}
      <div className="unit-card-holo flex justify-between items-start px-3 py-2.5 border-b-2"
        style={{ background: HDR_BG[factionCat], borderBottomColor: HDR_BORDER[factionCat] }}
      >
        <div className="flex-1 min-w-0 flex items-start gap-2">
          {/* Army symbol */}
          {(() => {
            const sym = getArmySymbolUrl(data.faction, archetype ?? null, legacy ?? null, legacy2 ?? null);
            const src = sym ?? factionSymbolFile(data.faction);
            return (
              <img src={src} alt="" aria-hidden="true" className="shrink-0 mt-0.5 opacity-60"
                style={{ width: 44, height: 44, filter: 'var(--icon-tint-fixed)' }} />
            );
          })()}
          <div className="flex-1 min-w-0">
          {/* Unit name */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {editingName ? (
              <input
                autoFocus
                type="text"
                defaultValue={item.customName ?? ''}
                placeholder={u.name}
                onBlur={(e) => { setUnitCustomName(item.id, e.target.value); setEditingName(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditingName(false); }}
                className="bg-zinc-700 border border-amber-600 text-amber-200 px-1.5 py-0 text-base font-bold rounded focus:outline-none w-48"
              />
            ) : (
              <>
                {/* A promoted CHARACTER variant (e.g. Chaos Sorcerer → Master of Sorcery) REPLACES
                    the model itself, so the card title shows the evolved name — no arrow. On a
                    SQUAD, a variant promotes one member (Sergeant/Champion), so the squad keeps
                    its own name and the promotion stays visible only inside its option block. */}
                {(() => {
                  const evolvedName = (variant && u.is_character) ? variant.name : u.name;
                  return (
                    <>
                      <span className="font-cinzel text-white font-bold text-base uppercase tracking-wider leading-tight">
                        {item.customName || nm(evolvedName)}
                      </span>
                      {item.customName && (
                        <span className="text-zinc-500 font-normal text-[10px]">({nm(evolvedName)})</span>
                      )}
                      {variant && u.is_character && !item.customName && (
                        <span className="text-zinc-500 font-normal text-[10px]">({nm(u.name)})</span>
                      )}
                    </>
                  );
                })()}
                <button
                  onClick={() => setEditingName(true)}
                  className="text-zinc-600 hover:text-amber-400 text-[11px] leading-none"
                  title={t('setCustomNameTitle')}
                >✎</button>
              </>
            )}
          </div>
          {/* Slot · Type · Marks */}
          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest">
              {effectiveSlot !== item.slot
                ? <><span className="line-through text-zinc-600">{slotLabel(uiLang, item.slot)}</span> → {slotLabel(uiLang, effectiveSlot)}</>
                : slotLabel(uiLang, effectiveSlot)}
            </span>
            <span className="text-zinc-600 text-[10px]">·</span>
            <span className="text-[10px] text-zinc-500 uppercase tracking-wide">
              {optionSetUnitType && optionSetUnitType !== u.unit_type
                ? <><span className="line-through text-zinc-600">{unitTypeLabel(uiLang, u.unit_type)}</span> → <span className="text-violet-400">{unitTypeLabel(uiLang, [optionSetUnitType, ...optionAddedUnitTypes].join(', '))}</span></>
                : optionAddedUnitTypes.length > 0
                  ? <><span>{unitTypeLabel(uiLang, u.unit_type)}</span><span className="text-violet-400">, {unitTypeLabel(uiLang, optionAddedUnitTypes.join(', '))}</span></>
                  : <UnitTypeTip lang={uiLang} raw={unitTypeDisplay} />}
            </span>
            {blackCrusadeChampion ? (
              <span className="inline-flex items-center gap-0.5 ml-1">
                {(['Khorne','Nurgle','Slaanesh','Tzeentch'] as const).map(m => (
                  <MarkBadge key={m} mark={m} />
                ))}
                <span className="text-[10px] text-amber-400 ml-0.5">⚜</span>
              </span>
            ) : effectiveMark ? (
              <span className="ml-1">
                <MarkBadge
                  mark={effectiveMark}
                  suffix={u.locked_mark ? t('lockedSuffix') : markIsForced ? t('archetypeSuffix') : undefined}
                />
              </span>
            ) : null}
            {hhLegionMark && (
              <span className="ml-1" title={hhLegionMark.legionTerm.note}>
                <MarkBadge mark={hhLegionMark.legion} suffix={u.requires_legacy ? t('lockedSuffix') : undefined} />
              </span>
            )}
            {isFavored && (
              <span className="text-[9px] bg-amber-900/60 text-amber-300 border border-amber-700/60 px-1.5 py-px uppercase tracking-wide font-semibold rounded-sm">
                {t('favoredBadge')}
              </span>
            )}
          </div>
          </div>{/* /flex-1 inner */}
        </div>
        {/* Right: slot badge + controls + pts */}
        <div className="flex flex-col items-end gap-1.5 ml-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="font-cinzel text-[9px] uppercase tracking-widest px-2 py-0.5 border bg-black/30 text-amber-400"
              style={{ borderColor: HDR_BORDER[factionCat] }}
            >
              {slotLabel(uiLang, effectiveSlot)}
            </span>
            <button
              onClick={() => setCollapsed(c => !c)}
              className="text-zinc-500 hover:text-zinc-200 text-xs px-1 py-0.5 border border-zinc-700 hover:border-zinc-500"
            >
              {collapsed ? '▼' : '▲'}
            </button>
            <button
              onClick={() => duplicateUnit(item.id)}
              title={t('copyUnitTitle')}
              className="text-zinc-500 hover:text-amber-400 border border-zinc-700 hover:border-amber-800 px-2 py-0.5 text-[11px]"
            >⧉</button>
            <button
              onClick={() => removeUnit(item.id)}
              className="text-zinc-500 hover:text-red-400 border border-zinc-700 hover:border-red-800 px-2 py-0.5 text-[11px]"
            >✕</button>
          </div>
          <span className="text-amber-400 font-bold text-base">{pts}<span className="text-amber-700 text-[11px] font-normal ml-0.5">pts</span></span>
        </div>
      </div>

      {/* The "which unit does this character join" picker was removed in v1.56 at the designer's
          request (Discord): joining and detaching is decided during the game each round, so it is
          not a list-building choice. The disabled markup that used to sit here was deleted in
          v1.57 once he confirmed the rule is not coming back.
          The `joinedToUnit` FIELD stays, and so do its engine consumers (the Command Squad check,
          the CSM Zombie-lord aura, the Chaos Daemons resolver, IG platoon grouping, the print
          view) — saved lists still carry the field, and dropping it would change how they
          resolve. ── */}

      {/* ── Platoon link (Imperial Guard "Platoon" grouping, ki-45b) ──
           Infantry Squad / Conscript Infantry Platoon / Special Weapon Squad / Heavy Weapon
           Squad linked to a live Platoon Command Squad fold into that PCS's single Troops
           slot instead of each costing their own. */}
      {(item.factionSource ? item.factionSource === 'imperial_guard' : data?.faction === 'Imperial Guard')
        && isPlatoonMemberUnit(item.unitName) && (() => {
        // The entry's OWN detachment, not the army's primary faction: an allied Guard detachment
        // builds its platoon the same way, folded into one of its own 1-2 Troops slots.
        const anchors = listPlatoonAnchors(army, item.factionSource);
        // The picker is shown even with no Platoon Command Squad in the list. Hiding it was a trap
        // (Discord, a first-time Guard player): the validator says "every Infantry Squad must be
        // linked to a Platoon Command Squad", and the control that would do the linking was not on
        // the card, because the anchor it needs did not exist yet. An empty dropdown that names
        // the missing piece answers the error where the error sends you looking.
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
            <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('platoonLabel')}</span>
            <select
              value={item.platoonId ?? ''}
              onChange={e => setPlatoonLink(item.id, e.target.value || null)}
              disabled={anchors.length === 0}
              className="flex-1 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700 disabled:text-zinc-500 disabled:border-zinc-700"
            >
              {anchors.length === 0
                ? <option value="">{t('platoonNoAnchorOption')}</option>
                : <option value="">{t('independentOwnSlotOption')}</option>}
              {anchors.map(a => (
                <option key={a.id} value={a.id}>
                  {a.customName || PLATOON_ANCHOR_UNIT} ({a.id.slice(0, 6)})
                </option>
              ))}
            </select>
          </div>
        );
      })()}

      {/* ── Traitor Guard Mark of Chaos (IG units have no native mark group of their own) ──
           ods-verbatim "point cost per model and per Wound": Khorne/Slaanesh +1, Nurgle/Tzeentch
           +2 per model per Wound; vehicles flat +10 any mark. Counts as the unit's veteran
           ability (rules owner, 2026-06-20) — already wired via grantsMarkPurchase in
           resolver.ts/ArmoryModal.tsx's hasMarkGroup, no extra UI needed for that part. */}
      {data?.faction === 'Imperial Guard' && archetype === 'Traitor Guard' && !item.factionSource && !u.locked_mark && (
        <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
          <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('markOfChaosLabel')}</span>
          <select
            value={item.mark ?? ''}
            onChange={e => updateUnit(item.id, { mark: (e.target.value || null) as typeof item.mark })}
            className="flex-1 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700"
          >
            <option value="">{t('noneOption')}</option>
            {u.is_vehicle ? (
              <>
                <option value="Khorne">Khorne {t('costFlat10Suffix')}</option>
                <option value="Slaanesh">Slaanesh {t('costFlat10Suffix')}</option>
                <option value="Nurgle">Nurgle {t('costFlat10Suffix')}</option>
                <option value="Tzeentch">Tzeentch {t('costFlat10Suffix')}</option>
              </>
            ) : (
              <>
                <option value="Khorne">Khorne {t('costPerWound1Suffix')}</option>
                <option value="Slaanesh">Slaanesh {t('costPerWound1Suffix')}</option>
                <option value="Nurgle">Nurgle {t('costPerWound2Suffix')}</option>
                <option value="Tzeentch">Tzeentch {t('costPerWound2Suffix')}</option>
              </>
            )}
          </select>
        </div>
      )}

      {/* ── The faction's deployment rule: Webway strike / Webway raid / Lightning strike /
           Tellyporta. "For each STARTED 1000 points of game size, one ... unit may be set up
           using the rules for Infiltrators / Deep Strike for +1 point per Wound." Only shown for
           a faction that HAS one and a unit that qualifies; the price is computed live from the
           CURRENT size and Wounds, so resizing the squad after ticking it re-prices on the spot
           rather than leaving a stale number. Disabled once the army is at its cap, in the same
           shape as the Yngir toggle below: refuse the click, do not merely warn. */}
      {(() => {
        const up = getDeploymentUpgrade(data?.faction);
        if (!up || !unitMayTakeDeploymentUpgrade(u, up)) return null;
        const checked = !!item.deploymentUpgrade;
        const cap = deploymentUpgradeCap((store as any).pointLimit ?? 0, up);
        const taken = army.filter(e => e.deploymentUpgrade).length;
        const atCap = !checked && taken >= cap;
        const pts = deploymentUpgradeCost(u, item.size, up);
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
            <label
              onClick={() => { if (!atCap || checked) updateUnit(item.id, { deploymentUpgrade: !checked }); }}
              className={`flex items-center gap-2 text-[11px] ${atCap ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
            >
              <div className={`w-3.5 h-3.5 border flex-shrink-0 flex items-center justify-center transition-colors ${checked ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600'}`}>
                {checked && <span className="text-[8px] text-white leading-none">✓</span>}
              </div>
              <span className="text-zinc-300">
                {tpl(t('deploymentUpgradeLabel'), { ability: up.ability, rule: up.name, pts })}
              </span>
            </label>
            {atCap && <span className="text-[10px] text-red-400/80">{t('deploymentUpgradeFull')}</span>}
          </div>
        );
      })()}

      {/* An opt-in trait (Purity above All) is paid for and applies only on the units that use it. */}
      {isMainFaction && !item.factionSource && [...OPT_IN_TRAITS].filter(tn => traitPool.includes(tn) && optInTraitApplies(tn, u)).map(tn => {
        const def = data.traits.find(x => x.name === tn); const pts = parseInt(String(def?.pts_unit ?? ''), 10); const on = (item.optInTraits ?? []).includes(tn);
        return (
          <div key={tn} className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700">
            <label onClick={() => updateUnit(item.id, { optInTraits: on ? (item.optInTraits ?? []).filter(x => x !== tn) : [...(item.optInTraits ?? []), tn] })} className="flex items-center gap-2 text-[11px] cursor-pointer">
              <div className={`w-3.5 h-3.5 border flex-shrink-0 flex items-center justify-center transition-colors ${on ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600'}`}>{on && <span className="text-[8px] text-white leading-none">✓</span>}</div>
              <span className="text-zinc-300">{tpl(t('optInTraitLabel'), { trait: tn, pts: isNaN(pts) ? 0 : pts })}</span>
            </label>
            {def?.desc && <div className="text-[10px] text-zinc-500 mt-0.5 pl-5">{def.desc}</div>}
          </div>
        );
      })}

      {/* ── The archetype's own HQ promotion: "One X ... becomes a HQ selection" (GH#168) ──
           One entry in the army claims it, so the toggle disables once another already has it,
           the same hard enforcement the Yngir C'tan uses. Shown only on the unit the active
           archetype names. */}
      {(() => {
        const promo = getArchetypeRule(itemArchetype)?.hqPromotion;
        if (item.factionSource || !promo) return null;
        const frag = promotionFragment(promo, u.name);
        if (!frag) return null;
        const otherActive = army.some(e => e.id !== item.id && e.archetypeHqUpgrade
          && e.unitName.toLowerCase().includes(frag));
        const tooBig = !!promo.singleModel && (item.size ?? 1) !== 1;
        const checked = !!item.archetypeHqUpgrade;
        const needed = promo.requiresChoice;
        // The upgrade the sheet ties the promotion to, if any — REPORTED rather than enforced by
        // hiding the toggle, so the reason is visible instead of the control silently missing.
        const missingChoice = !!needed && !(u.option_groups ?? []).some((g, gi) =>
          (g.choices ?? []).some((c, ci) => c.name === needed && !!item.optionQty?.[gi]?.[ci]));
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
            <label
              onClick={() => { if ((!otherActive && !tooBig) || checked) updateUnit(item.id, promo.grantsArmoryAccess && checked && data ? { ...dropLegacyArmory(item, data), archetypeHqUpgrade: false } : { archetypeHqUpgrade: !checked }); }}
              className={`flex items-center gap-2 text-[11px] ${(otherActive || tooBig) && !checked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
            >
              <div className={`w-3.5 h-3.5 border flex-shrink-0 flex items-center justify-center transition-colors ${checked ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600'}`}>
                {checked && <span className="text-[8px] text-white leading-none">✓</span>}
              </div>
              <span className="text-zinc-300">↳ {itemArchetype}: HQ selection</span>
            </label>
            {otherActive && !checked && (
              <span className="text-[10px] text-red-400/80">Another {frag} already has it</span>
            )}
            {tooBig && !checked && (
              <span className="text-[10px] text-red-400/80">Single model only</span>
            )}
            {checked && missingChoice && (
              <span className="text-[10px] text-amber-400/80">Needs “{needed}”</span>
            )}
          </div>
        );
      })()}

      {/* ── Gue'vesa Lasgun/Hot-shot lasgun → Pulse rifle swap (per model, ods-verbatim) ── */}
      {(item.factionSource ? item.factionSource === 'imperial_guard' : data?.faction === 'Imperial Guard') && itemArchetype === 'Gue\'vesa' && !u.is_vehicle && (() => {
        const hasLasgun = (u.equipped_with ?? '').includes('Lasgun');
        const hasHotshot = (u.equipped_with ?? '').includes('Hot-shot lasgun');
        if (!hasLasgun && !hasHotshot) return null;
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex flex-col gap-1">
            {hasLasgun && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0 flex-1">{t('lasgunSwapLabel')}</span>
                <input
                  type="number" min={0} max={item.size}
                  value={item.gueVesaLasgunSwaps ?? 0}
                  onChange={e => updateUnit(item.id, { gueVesaLasgunSwaps: Math.max(0, Math.min(item.size, parseInt(e.target.value, 10) || 0)) })}
                  className="w-14 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700"
                />
              </div>
            )}
            {hasHotshot && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0 flex-1">{t('hotshotSwapLabel')}</span>
                <input
                  type="number" min={0} max={item.size}
                  value={item.gueVesaHotshotSwaps ?? 0}
                  onChange={e => updateUnit(item.id, { gueVesaHotshotSwaps: Math.max(0, Math.min(item.size, parseInt(e.target.value, 10) || 0)) })}
                  className="w-14 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700"
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Dark Eldar sub-faction picker — for units that can CHOOSE a sub-faction: the shared
           vehicles/flyers (all three keywords) and the mercenary "-" units with no sub-faction of
           their own (Incubi, Mandrakes, Scourges). A unit locked to a single sub-faction keyword
           shows no picker. Narrows which sub-faction's traits apply (codex_dark_eldar/subfaction). ── */}
      {data?.faction === 'Dark Eldar' && !item.factionSource && (() => {
        const subs = unitSubfactions(u.keywords);   // the DATASHEET's own: the picked one is added to `keywords` and must not hide the picker
        if (subs.length === 1) return null;                    // fixed sub-faction — no choice
        const options = subs.length > 1 ? subs : [...DE_SUBFACTIONS]; // no keyword → offer all three
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
            <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('subfactionLabel')}</span>
            <select
              value={item.subfaction ?? ''}
              onChange={e => updateUnit(item.id, { subfaction: e.target.value || null })}
              className="flex-1 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700"
            >
              <option value="">{t('noneOption')}</option>
              {options.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        );
      })()}

      {/* ── Dark Eldar Combat Drugs — free army-rule pick for units with the "Combat drugs"
           ability. Base cap 1, +1 per equipped "Stimulant supply". ── */}
      {hasCombatDrugs(u.abilities) && (() => {
        const selected = item.combatDrugs ?? [];
        const stim = item.armory.filter(a => a.itemName === 'Stimulant supply').length;
        // Master Succubus: "The model may select a second Combat drug." (GH#246) - read off the upgrade's own text.
        const second = optionAbilities.some(ab => /second combat drug/i.test(ab)) ? 1 : 0;
        const cap = 1 + stim + second;
        const toggle = (name: string) => {
          const has = selected.includes(name);
          if (has) updateUnit(item.id, { combatDrugs: selected.filter(d => d !== name) });
          else if (selected.length < cap) updateUnit(item.id, { combatDrugs: [...selected, name] });
        };
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('combatDrugsLabel')}</span>
              <span className="text-[10px] text-zinc-600">{selected.length}/{cap}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {DARK_ELDAR_COMBAT_DRUGS.map(d => {
                const active = selected.includes(d.name);
                const disabled = !active && selected.length >= cap;
                return (
                  <button
                    key={d.name}
                    onClick={() => toggle(d.name)}
                    disabled={disabled}
                    title={d.desc}
                    className={`text-[10px] px-2 py-0.5 border transition-colors ${active
                      ? 'bg-fuchsia-900/60 border-fuchsia-600 text-fuchsia-200'
                      : disabled
                        ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                        : 'bg-zinc-800 border-zinc-600 text-zinc-300 hover:border-fuchsia-700'}`}
                  >
                    {nm(d.name)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ── Free Veteran abilities — "can assign (a | two) free Veteran abilit(y|ies) to himself and a friendly unit" (Custodes
           Shield-Captain "Battle Tactics", Chaos Lieutenant, SM / GK Captain, Lieutenant, Centurion...). Free, and not counted
           against the veteran limit. The friendly unit gets the same ones: the note says so, the player applies them. ── */}
      {(() => {
        const cap = freeVeteranCap(u.abilities, variantActive ? variant?.name : null);
        const options = cap > 0 ? veteranAbilityItems(data?.armory_general) : [];
        if (!cap || options.length === 0) return null;
        const selected = (item.freeVeterans ?? []).filter(n => options.some(o => o.name === n));
        const toggle = (name: string) => {
          if (selected.includes(name)) updateUnit(item.id, { freeVeterans: selected.filter(d => d !== name) });
          else if (selected.length < cap) updateUnit(item.id, { freeVeterans: [...selected, name] });
        };
        return (
          <div className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('freeVeteransLabel')}</span>
              <span className="text-[10px] text-zinc-600">{selected.length}/{cap}</span>
              <span className="text-[10px] text-zinc-600 italic">{t('freeVeteransNote')}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {options.map(o => {
                const active = selected.includes(o.name);
                const disabled = !active && selected.length >= cap;
                return (
                  <button
                    key={o.name}
                    onClick={() => toggle(o.name)}
                    disabled={disabled}
                    title={o.desc}
                    className={`text-[10px] px-2 py-0.5 border transition-colors ${active
                      ? 'bg-amber-900/50 border-amber-600 text-amber-200'
                      : disabled
                        ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                        : 'bg-zinc-800 border-zinc-600 text-zinc-300 hover:border-amber-700'}`}
                  >
                    {nm(o.name)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {!collapsed && (
        <div className="space-y-0 md:grid md:grid-cols-2 md:items-start">
          {/* Horus Heresy Shattered Legions / Blackshields: which of the army's two Legacies (Legions) this unit belongs to. */}
          {!item.factionSource && getArchetypeRule(archetype ?? '')?.twoLegacies && !getArchetypeRule(archetype ?? '')?.legacy2ArmoryOnly && (
            <div className="md:col-span-2 px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex items-center gap-2">
              <span className="text-[10px] text-zinc-500 uppercase tracking-widest shrink-0">{t('hhLegionLabel')}</span>
              <select
                value={itemLegacies[0] ?? ''}
                onChange={e => updateUnit(item.id, { unitLegacy: e.target.value || undefined })}
                className="flex-1 bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700"
              >
                {[store.legacy, store.legacy2, getArchetypeRule(archetype ?? '')?.threeLegacies ? store.legacy3 : ''].filter(Boolean).map(l => {
                  // the unit takes the Legion of this Legacy and pays its mark (the Legion benefits of the Index)
                  const lm = hhMarkFor(l, data.faction, u); const lt = lm?.legionTerm;
                  const cost = !lt ? '' : u.is_vehicle ? lt.vehicleFlat : u.is_character ? lt.perCharacter : lt.perModel;
                  return <option key={l} value={l}>{lm ? lm.legion : l}{cost ? ` (+${cost} ${u.is_vehicle || u.is_character ? 'pts' : 'pts/model'})` : ''}</option>;
                })}
              </select>
            </div>
          )}
          {/* Default loadout */}
          {equippedWith && (
            <div className="md:col-span-2 px-3 py-1.5 bg-zinc-800/50 border-b border-zinc-700/60 text-[11px] text-zinc-400">
              <span className="text-zinc-500 text-[10px] uppercase tracking-widest mr-1.5">{t('defaultLoadoutLabel')}</span>
              {eqText(equippedWith)}
            </div>
          )}

          {/* ── Live profile (stat block + weapons) — right column on wide screens ── */}
          <div className="md:col-start-2 md:row-start-2 md:border-l md:border-zinc-700/60">
          <div className="px-2 pt-1.5 hidden md:block">
            <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">{t('liveProfileLabel')}</span>
          </div>
          {/* ── Stat profile ── */}
          <div className="border-b border-zinc-700/60">
            <div className="px-3 pt-2 pb-0">
            <div className="text-[10px] text-amber-700/80 uppercase tracking-widest mb-1 flex items-center gap-3">
              <span>{t('profileLabel')}</span>
              {(isFavored || blackCrusadeChampion || hasMarkStatMods(statModMark, u)) && (
                <span className="ml-2 text-blue-400 normal-case font-normal text-[10px]">{t('markBonusAsteriskNote')}</span>
              )}
              {traitStatMods.length > 0 && (
                <span className="ml-2 text-emerald-400 normal-case font-normal text-[10px]">{t('traitBonusDaggerNote')}</span>
              )}
              {hasEquipEffects && (
                <span className="ml-2 text-violet-400 normal-case font-normal text-[10px]">{t('equipmentDiamondNote')}</span>
              )}
              {/* Transport capacity, in the profile rather than only in the rules list underneath —
                  requested on Discord: it is what you check while building, not a rule you read
                  once. 80 datasheets carry it, all worded "transport capacity of N infantry
                  models"; the full sentence (with its exclusions) stays in Abilities and is on the
                  chip's tooltip. */}
              {transportCapacity !== null && (
                <span
                  title={transportAbility ?? undefined}
                  className="ml-auto normal-case font-normal text-[10px] px-1.5 py-0.5 border border-sky-800/70 bg-sky-950/40 text-sky-300 shrink-0"
                >
                  {t('transportCapacityLabel')} {transportCapacity}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
            {/* Deliberately NOT table-fixed. It was, briefly, to stop the Pts column falling off a
                phone — but equal columns are wrong for this table: a vehicle profile is twelve
                columns of very different widths, and forcing 33px each made "FRONT" spill over
                "SIDE" and the header row overlap itself. Auto layout gives each header the room it
                needs; the scroll below is the honest answer for a table this wide. The padding is
                still trimmed on small screens so it fits outright far more often. */}
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-zinc-700/50 border-b border-zinc-600">
                  <th className="text-left text-zinc-300 font-semibold py-2 px-2 text-[11px] uppercase tracking-wide">{t('modelHeader')}</th>
                  {statKeys.map(k => {
                    const label = k === 'InvSv' ? nm('Ward') : k;
                    const icon = STAT_ICONS[k];
                    return (
                      <th key={k} className={`font-bold text-center py-1.5 px-0.5 sm:px-1 text-[10px] uppercase tracking-wide min-w-[1.6rem] sm:min-w-[2rem] ${k === 'InvSv' ? 'text-violet-400' : 'text-amber-500'}`}>
                        {icon ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <img src={icon} alt="" aria-hidden="true"
                              style={{ filter: STAT_ICON_FILTER, opacity: 0.85, width: 14, height: 14 }}
                            />
                            <span>{label}</span>
                          </div>
                        ) : label}
                      </th>
                    );
                  })}
                  <th className="text-right text-zinc-500 font-normal py-2 pr-2 text-[10px] uppercase">{t('ptsHeader')}</th>
                </tr>
              </thead>
              <tbody>
                {modelsToShow.map((m, i) => {
                  const isVar = variant && m === variant;
                  // The model row actually entitled to the Armory's stat-mod effects (see
                  // equipModsScopedToChampion above) — every row when access is unit-wide,
                  // otherwise only the promoted variant / built-in champion row.
                  const isEquipTarget = !isAttendantModel(u, m) && (u.armory_model_types?.length && !u.has_armory_access
                    ? u.armory_model_types.includes(m.name)
                    : (!equipModsScopedToChampion || isVar || m === builtInChampion));
                  // Row count: variant-split count (modelCounts) takes priority, then per-group
                  // size for multi-model units (Traitor Guard's Guardsman/Ogryn), then the plain
                  // squad-size stepper for a single-model-row unit (e.g. Chaos Space Marines).
                  // Single fixed-size characters (m.max === 1) stay uncounted — "1x" adds no value.
                  // Always counted, even a lone character ("1x Overlord"): Rigzar, 2026-10-10.
                  const rowCount = rp.modelRowCounts[i];
                  return (
                    <tr key={i} className={`border-b border-zinc-700/40 ${i % 2 !== 0 ? 'bg-zinc-800/40' : ''} ${isVar ? 'text-amber-300' : 'text-zinc-100'}`}>
                      <td className="font-semibold py-2 px-2 whitespace-nowrap text-xs">{rowCount != null ? `${rowCount}x ` : ''}{nm(m.name)}{isVar ? ' ★' : ''}</td>
                      {statKeys.map(k => {
                        // InvSv is a derived stat — not in m.stats, computed at unit level
                        if (k === 'InvSv') {
                          const marker = invSvFromEquip ? '◆' : invSvFromTrait ? '†' : '';
                          return (
                            <td key="InvSv" className={`text-center py-2 px-2 text-xs font-mono ${invSvFromEquip ? 'text-violet-300' : invSvFromTrait ? 'text-emerald-300' : 'text-amber-200'}`}>
                              {effectiveInvSv}+{marker}
                            </td>
                          );
                        }
                        const raw = (m.stats as Record<string, string>)[k] ?? '-';
                        // The whole chain lives in lib/statPipeline.ts so the battle view applies
                        // exactly the same sources in the same order. Reported the day that view
                        // shipped: Toxin Sacs raised Strength here and not there, because there
                        // only Marks were applied.
                        const _sv = resolveStatValue(raw, k, {
                          unit: u,
                          marks: blackCrusadeChampion
                            ? ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch']
                            : statModMark ? [statModMark] : [],
                          favouredLeader: isFavored && i === squadLeaderIdx,
                          traitStatMods, optionStatMods, optionStatSets, optionStatExact,
                          equipMods, traitEquipMods,
                          isEquipTarget,
                          ctanYngirActive,
                        });
                        const display = _sv.display;
                        const markBoosted = _sv.source.mark;
                        const traitBoosted = _sv.source.trait;
                        const equipBoosted = _sv.source.equip;
                        const optionBoosted = _sv.source.option;

                        const cellClass = markBoosted
                          ? 'text-blue-400 font-bold'
                          : traitBoosted
                            ? 'text-emerald-400 font-bold'
                            : equipBoosted
                              ? 'text-violet-400 font-bold'
                              : optionBoosted
                                ? 'text-cyan-400 font-bold'
                                : '';
                        const suffix = markBoosted ? '*' : traitBoosted ? '†' : equipBoosted ? '◆' : optionBoosted ? '‡' : '';
                        return (
                          <td key={k} className={`text-center py-2 px-2 font-mono text-xs ${cellClass || 'text-zinc-100'}`}>
                            {display}{suffix}
                          </td>
                        );
                      })}
                      <td className="text-right text-amber-700 py-2 pr-2 text-xs">{m.points}</td>
                    </tr>
                  );
                })}
                {/* Models the datasheet lists at 0 (a Blue Horror's Brimstone Horror): not in the squad and
                    not priced, shown so the player has the profile at hand (Dominic/Unwise, 2026-10-08). */}
                {referenceModels.map(m => (
                  <tr key={'ref-' + m.name} className="border-b border-zinc-700/40 text-zinc-500 italic">
                    <td className="py-2 px-2 whitespace-nowrap text-xs">{nm(m.name)} <span className="not-italic text-[10px] uppercase tracking-wide text-zinc-600">({t('referenceModelTag')})</span></td>
                    {statKeys.map(k => (
                      <td key={k} className="text-center py-2 px-2 font-mono text-xs">{k === 'InvSv' ? '-' : ((m.stats as Record<string, string>)[k] ?? '-')}</td>
                    ))}
                    <td className="text-right py-2 pr-2 text-xs">-</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {/* Attached Tau Drones — bought via a "Drone controller" option group, rendered as
                their own mini-model (stats + weapons + abilities) rather than a plain wargear line,
                since they fight with their own profile per the Tau Drones datasheet. */}
            {attachedDrones.map(({ drone, count }) => (
              <div key={drone.name} className="mt-2 border border-sky-900/50 bg-sky-950/10">
                <div className="px-3 py-1 text-[10px] uppercase tracking-wide text-sky-400/90 font-cinzel">
                  🛰 {count}x {nm(drone.name)}
                </div>
                <ModelProfileRow m={{ name: drone.name, points: (drone.points ?? 0) * count, min: 0, max: 0, stats: drone.stats }} statKeys={STAT_KEYS_INF} />
                {drone.weapons.length > 0 && <WeaponTable weapons={drone.weapons} count={count} />}
                {drone.abilities.length > 0 && (
                  <div className="px-3 pb-2 text-[10px] text-sky-300/80 leading-snug space-y-0.5">
                    {drone.abilities.map((a, i) => <div key={i}>{a}</div>)}
                  </div>
                )}
              </div>
            ))}
            {/* Equipment granted abilities (inv save now shown in stats table) */}
            {/* Equipment-granted abilities are shown in the Abilities section below */}
            </div>{/* close px-3 */}
          </div>{/* close stat section */}

          {/* ── Weapons ── */}
          {weaponsToShow.length > 0 && (() => {
            const showGroupLabels = weaponGroups.length > 1;
            return (
              <div className="border-b border-zinc-700/60">
                {weaponGroups.map((g, gi) => {
                  if (g.weapons.length === 0) return null;
                  const ranged = g.weapons.filter(w => w.range && w.range !== '-' && w.type !== 'Melee');
                  const melee  = g.weapons.filter(w => !w.range || w.range === '-' || w.type === 'Melee');
                  return (
                    <div key={gi}>
                      {showGroupLabels && (
                        <div className="px-3 pt-2.5 text-[11px] text-zinc-300 font-semibold uppercase tracking-wide">
                          {g.label}
                        </div>
                      )}
                      {ranged.length > 0 && (
                        <div>
                          <div className="px-3 pt-2.5 pb-1 text-[10px] text-amber-600 uppercase tracking-widest font-bold flex items-center gap-2">
                            <span className="w-3 h-px bg-amber-800 inline-block" />
                            {t('rangedWeaponsHeader')}
                            <span className="flex-1 h-px bg-zinc-700/60 inline-block" />
                          </div>
                          <WeaponTable weapons={ranged} traitMap={g.traitMap ?? weaponTraitMap} count={g.count} countOverrides={g.countOverrides} />
                        </div>
                      )}
                      {melee.length > 0 && (
                        <div>
                          <div className="px-3 pt-2.5 pb-1 text-[10px] text-amber-600 uppercase tracking-widest font-bold flex items-center gap-2">
                            <span className="w-3 h-px bg-amber-800 inline-block" />
                            {t('meleeWeaponsHeader')}
                            <span className="flex-1 h-px bg-zinc-700/60 inline-block" />
                          </div>
                          <WeaponTable weapons={melee} traitMap={g.traitMap ?? weaponTraitMap} count={g.count} countOverrides={g.countOverrides} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
          </div>{/* close live profile column */}

          {/* ── Builder section (interactive) — left column on wide screens ── */}
          <div className="md:col-start-1 md:row-start-2 px-3 py-2 space-y-3">
          <div className="hidden md:block -mx-3 -mt-2 mb-1 px-2 pt-1.5">
            <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-semibold">{t('buildLabel')}</span>
          </div>

          {/* Tyrant Guard Brood: "the army MAY include one... that does not take up an HQ slot"
              is permissive, not mandatory — a player short on real HQ picks can decline the
              freebie here and let this one occupy a normal HQ slot instead (Discord). */}
          {item.unitName === 'Tyrant Guard Brood' && (
            <div className="mb-2">
              <button
                onClick={() => store.setDeclineFreeSlot(item.id, !item.declineFreeSlot)}
                className={`w-full text-left text-[11px] px-3 py-1.5 border transition-colors
                  ${item.declineFreeSlot
                    ? 'bg-amber-900/40 border-amber-600 text-amber-300 font-semibold'
                    : 'bg-zinc-900 border-zinc-600 text-zinc-400 hover:border-amber-700 hover:text-amber-400'
                  }`}
              >
                {item.declineFreeSlot
                  ? t('tyrantGuardDeclineActiveLabel')
                  : t('tyrantGuardDeclineToggleOff')}
              </button>
              <div className="text-[10px] text-zinc-500 mt-0.5 pl-2 border-l border-amber-900">
                {t('tyrantGuardDeclineDesc')}
              </div>
            </div>
          )}

          {/* Advisor ("does not take up a slot") is optional: a player may still want the unit to fill its slot. */}
          {u.advisor && item.unitName !== 'Tyrant Guard Brood' && (
            <div className="mb-2">
              <button
                onClick={() => store.setDeclineFreeSlot(item.id, !item.declineFreeSlot)}
                className={`w-full text-left text-[11px] px-3 py-1.5 border transition-colors
                  ${item.declineFreeSlot
                    ? 'bg-amber-900/40 border-amber-600 text-amber-300 font-semibold'
                    : 'bg-zinc-900 border-zinc-600 text-zinc-400 hover:border-amber-700 hover:text-amber-400'
                  }`}
              >
                {item.declineFreeSlot ? t('advisorDeclineActiveLabel') : t('advisorDeclineToggleOff')}
              </button>
              <div className="text-[10px] text-zinc-500 mt-0.5 pl-2 border-l border-amber-900">
                {t('advisorDeclineDesc')}
              </div>
            </div>
          )}

          {/* Squad size — per-group when modelSizes is available, single slider otherwise */}
          {item.modelSizes ? (
            <div className="space-y-1">
              {u.models.filter(m => m.min > 0).map(m => {
                const count = item.modelSizes![m.name] ?? m.min;
                const max = effectiveModelMax(m);
                const isFixed = m.min === max;
                return (
                  <div key={m.name} className="flex items-center gap-2 text-[12px] text-zinc-400">
                    <span className="w-40 truncate text-zinc-300">{nm(m.name)}:</span>
                    {isFixed ? (
                      <span className="text-zinc-500">{m.min} <span className="text-zinc-600 text-[11px]">{t('fixedLabel')}</span></span>
                    ) : (
                      <>
                        <div className="flex items-center">
                          <button onClick={() => updateModelSize(item.id, m.name, Math.max(m.min, count - 1))} disabled={count <= m.min}
                            className="w-6 h-6 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-base leading-none">−</button>
                          <span className="w-7 text-center text-zinc-100 font-mono text-[12px]">{count}</span>
                          <button onClick={() => updateModelSize(item.id, m.name, Math.min(max, count + 1))} disabled={count >= max}
                            className="w-6 h-6 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-base leading-none">+</button>
                        </div>
                        <span className="text-zinc-600 text-[10px]">{m.min}–{max}</span>
                      </>
                    )}
                  </div>
                );
              })}
              <div className="text-[11px] text-zinc-500 pt-0.5">{t('totalLabel')} {item.size} {t('modelsWord')}</div>
              {variantActive && (
                <div className="text-[11px] text-amber-600/90">
                  {modelsToShow.map((m, i) => {
                    return `${rp.modelRowCounts[i]}x ${nm(m.name)}`;
                  }).join(' + ')}
                </div>
              )}
            </div>
          ) : null}

          {/* Built-in champion/leader (e.g. Plague Champion) with its own Armory access — profile
              is already shown in the table above, this block just surfaces the Armory link. */}
          {championArmoryInOwnBlock && builtInChampion && (
            <details open className="text-[12px] border border-zinc-700 bg-zinc-900/40">
              <summary className="cursor-pointer px-2 py-1 select-none text-zinc-300">▲ {nm(builtInChampion.name)}</summary>
              <div className="px-2 pb-2 text-[11px] text-zinc-400 flex items-center gap-2 flex-wrap">
                <span>{t('theWord')} {nm(builtInChampion.name)} {t('armoryAccessSuffix')}</span>
                <button
                  onClick={() => { setArmoryOpen(true); }}
                  className="text-[11px] px-2 py-1 bg-zinc-900 border border-zinc-600 text-amber-500 hover:bg-zinc-700 uppercase tracking-wide"
                >
                  {t('armory')} ({item.armory.length})
                </button>
              </div>
            </details>
          )}

          {/* Optional extra models (e.g. Chaos Ogryn, min:0) — collapsible profile/abilities/weapons block.
              Built-in models (min>0, e.g. Plague Champion) are shown in the Profile table above and by
              the min>0 stepper block, so they're excluded here by the min===0 filter — no positional
              slice (the optional model can be at index 0, e.g. the Indomitus Crusader Squad's Neophyte,
              and slicing the first model dropped its stepper entirely, so it couldn't be added). */}
          {item.modelSizes && u.models.filter(m => m.min === 0 && m.max > 0).map(m => {
            const count = item.modelSizes![m.name] ?? m.min;
            const max = effectiveModelMax(m);
            // Same matcher/splitter the engine uses, so this preview can't disagree with the weapon
            // table it is previewing: matching only "Every" and splitting only on ";" showed no gear
            // at all for models whose clause opens with "A"/"The" or separates with commas.
            const equipText = u.equipped_with.match(loadoutClauseFor(m.name))?.[1]?.trim();
            const equipNames = equipText ? resolveClauseItems(equipText, u.weapons) : [];
            const mWeapons = equipNames
              .map(n => u.weapons.find(w => w.name.toLowerCase() === n.toLowerCase()))
              .filter((w): w is Weapon => !!w);
            const mRanged = mWeapons.filter(w => w.range && w.range !== '-' && w.type !== 'Melee');
            const mMelee = mWeapons.filter(w => !w.range || w.range === '-' || w.type === 'Melee');
            const mAbilities = u.abilities.filter(a => a.includes(`(${m.name}`));
            const headerText = nm(m.name);
            return (
              <details key={m.name} className="border border-zinc-700 bg-zinc-900/40 text-[12px]">
                <summary className="cursor-pointer px-2 py-1.5 select-none flex items-center gap-2 bg-zinc-800/40 border-b border-zinc-700/60">
                  <span className="font-cinzel text-[11px] text-zinc-100 uppercase tracking-wider flex-1">{headerText}</span>
                  <span className="font-cinzel text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-emerald-700/60 bg-emerald-900/20 text-emerald-400 shrink-0">{t('addOnBadge')}</span>
                  <div className="flex items-center shrink-0" onClick={e => e.stopPropagation()}>
                    <button onClick={() => updateModelSize(item.id, m.name, Math.max(m.min, count - 1))} disabled={count <= m.min || (!!u.min_unit_size && item.size <= u.min_unit_size)}
                      className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">−</button>
                    <span className="w-6 text-center text-zinc-100 font-mono text-[11px]">{count}</span>
                    <button onClick={() => updateModelSize(item.id, m.name, Math.min(max, count + 1))} disabled={count >= max || (!!u.max_unit_size && item.size >= u.max_unit_size)}
                      className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">+</button>
                  </div>
                  <span className="text-zinc-500 normal-case text-[10px]">/{max}</span>
                </summary>
                <div className="px-2 pb-2 space-y-2">
                  {equipText && (
                    <div className="text-zinc-400 text-[11px]">{t('everyWord')} {nm(m.name)} {t('isEquippedWithSuffix')} {equipText}.</div>
                  )}
                  <ModelProfileRow m={m} statKeys={STAT_KEYS_INF} resolve={sideStat(false, false)} />
                  {mAbilities.length > 0 && (
                    <div>
                      <div className="text-[10px] text-amber-700 uppercase tracking-widest mb-0.5">{t('abilities')}</div>
                      {mAbilities.map((a, i) => (
                        <div key={i} className="text-[11px] text-zinc-400">{a}</div>
                      ))}
                    </div>
                  )}
                  {mRanged.length > 0 && (
                    <div>
                      <div className="text-[10px] text-amber-600 uppercase tracking-widest mb-0.5">{t('rangedWeaponsHeader')}</div>
                      <WeaponTable weapons={mRanged} />
                    </div>
                  )}
                  {mMelee.length > 0 && (
                    <div>
                      <div className="text-[10px] text-amber-600 uppercase tracking-widest mb-0.5">{t('meleeWeaponsHeader')}</div>
                      <WeaponTable weapons={mMelee} />
                    </div>
                  )}
                </div>
              </details>
            );
          })}

          {maxSize > 1 && !item.modelSizes && (
            <div className="flex items-center gap-3">
              <span className="font-cinzel text-[10px] uppercase tracking-widest text-zinc-500">{t('size')}</span>
              <div className="flex items-center">
                <button
                  onClick={() => updateUnit(item.id, { size: squadMin && item.size === squadMin ? minSize : Math.max(minSize, item.size - 1) })}
                  disabled={item.size <= minSize}
                  className="w-6 h-6 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-base leading-none">−</button>
                <span className="w-8 text-center text-zinc-100 font-mono text-sm">{item.size}</span>
                <button
                  onClick={() => updateUnit(item.id, { size: squadMin && item.size === minSize ? squadMin : Math.min(maxSize, item.size + 1) })}
                  disabled={item.size >= maxSize}
                  className="w-6 h-6 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-base leading-none">+</button>
              </div>
              <span className="text-zinc-600 text-[10px]">{squadMin ? `${minSize} or ${squadMin}–${maxSize}` : `${minSize}–${maxSize}`}</span>
            </div>
          )}

          {/* Mark selection — units with a mark group, OR any HQ in a chaos faction */}
          {markPick.show && !hasAllMarksVariant(item, u) && (
            <div>
              {/* Black Crusade Champion toggle — only shown for non-locked HQs when BC is active */}
              {traitPool.includes('Black Crusade') && effectiveSlot === 'HQ' && (
                <div className="mb-2">
                  <button
                    onClick={() => {
                      if (item.blackCrusadeHQ) {
                        const lost = markArmoryLost({ ...item, blackCrusadeHQ: undefined }, u);
                        if (lost.length > 0 && !confirm(tpl(t('armoryLostOnMarkChangeConfirm'), {
                          count: lost.length, items: lost.map(a => a.itemName).join(', '),
                        }))) return;
                      }
                      store.setBlackCrusadeHQ(item.id, !item.blackCrusadeHQ);
                    }}
                    className={`w-full text-left text-[11px] px-3 py-1.5 border transition-colors
                      ${item.blackCrusadeHQ
                        ? 'bg-amber-900/40 border-amber-600 text-amber-300 font-semibold'
                        : 'bg-zinc-900 border-zinc-600 text-zinc-400 hover:border-amber-700 hover:text-amber-400'
                      }`}
                  >
                    {item.blackCrusadeHQ
                      ? t('blackCrusadeChampionActiveLabel')
                      : t('blackCrusadeChampionToggleOff')}
                  </button>
                  {item.blackCrusadeHQ && (
                    <div className="text-[10px] text-zinc-500 mt-0.5 pl-2 border-l border-amber-900">
                      {t('blackCrusadeChampionDesc')}
                    </div>
                  )}
                </div>
              )}

              {/* Regular mark buttons — derived from the unit's mark option_group choices[].
                  SOURCE: each unit's datasheet lists exactly which marks it can take.
                  e.g. Chaos Sorcerer has Undivided/Slaanesh/Nurgle/Tzeentch but NOT Khorne. */}
              {!item.blackCrusadeHQ && (() => {
                const availableMarks = markPick.marks as Mark[];
                return (
                  <div>
                    <div className="text-[10px] text-amber-700/80 uppercase tracking-widest mb-1.5 font-cinzel">{t('chaosMarkLabel')}</div>
                    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(availableMarks.length, 5)}, minmax(0, 1fr))` }}>
                      {availableMarks.map(m => {
                        const active = item.mark === m;
                        const st = MARK_STYLE[m] ?? MARK_STYLE['Undivided'];
                        return (
                          <button
                            key={m}
                            onClick={() => {
                              // The old Mark's Armoury goes with it (Discord 2026-12-03): say so before it does.
                              const nextMark = active ? null : m;
                              const lost = markArmoryLost({ ...item, mark: nextMark }, u);
                              if (lost.length > 0 && !confirm(tpl(t('armoryLostOnMarkChangeConfirm'), {
                                count: lost.length, items: lost.map(a => a.itemName).join(', '),
                              }))) return;
                              updateUnit(item.id, { mark: nextMark });
                            }}
                            className={`flex flex-col items-center gap-1 py-1.5 px-1 border transition-colors ${active ? st.active : `bg-zinc-950 ${st.idle} hover:bg-zinc-800/60`}`}
                          >
                            {MARK_ICON[m] && (
                              <img src={MARK_ICON[m]} alt="" aria-hidden="true"
                                style={{ width: 18, height: 18, filter: active ? st.filter : 'var(--icon-tint) opacity(0.3)' }} />
                            )}
                            <span className="font-cinzel text-[9px] uppercase tracking-wide leading-none">{m}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
          {markIsForced && (
            <div className="text-[10px] text-amber-700/60 border-l-2 border-amber-900 pl-2 italic">
              {t('markForcedPrefix')} {effectiveMark}
            </div>
          )}
          {/* Mark stat bonus — shown for player-chosen or archetype-forced marks (never for locked) */}
          {blackCrusadeChampion ? (
            <div className="text-[10px] text-blue-400/80 border-l-2 border-blue-900 pl-2 mt-0.5">
              <span className="font-semibold">{t('allChaosMarksLabel')}</span>{' '}
              {u.is_vehicle
                ? t('allMarksVehicleBonus')
                : u.is_character
                  ? t('allMarksCharacterBonus')
                  : t('allMarksInfantryBonus')
              }
            </div>
          ) : statModMark && MARK_BONUSES[statModMark] ? (
            <div className="text-[10px] text-blue-400/80 border-l-2 border-blue-900 pl-2 mt-0.5">
              <span className="font-semibold">{t('mark')} {statModMark}:</span>{' '}
              {u.is_vehicle
                ? MARK_BONUSES[statModMark].veh
                : u.is_character
                  ? `${MARK_BONUSES[statModMark].inf}${MARK_BONUSES[statModMark].char ? ` · ${MARK_BONUSES[statModMark].char}` : ''}`
                  : MARK_BONUSES[statModMark].inf
              }
              {item.mark && !markIsForced && (
                <span className="text-zinc-500"> {t('vetSlotSuffix')}</span>
              )}
            </div>
          ) : statModMark === 'Undivided' ? (
            <div className="text-[10px] text-zinc-400/80 border-l-2 border-zinc-600 pl-2 mt-0.5">
              <span className="font-semibold">{t('markOfChaosUndividedLabel')}</span>{' '}
              {t('undividedKillProgressionText')}
            </div>
          ) : null}
          {isFavored && effectiveMark && SACRED_NUMBERS[effectiveMark] && (
            <div className="text-[10px] text-amber-400/80 border-l-2 border-amber-700 pl-2 mt-0.5">
              <span className="font-semibold">{t('favoredOfPrefix')} {effectiveMark}</span>{' '}
              {t('favoredOfSizePrefix')} {SACRED_NUMBERS[effectiveMark]}{t('favoredOfSizeSuffix')}
            </div>
          )}

          {/* Option groups */}
          {u.option_groups.filter(g => (!isMarkGroup(g) && !g.variant_link || g.variant_link)
            // A group the datasheet only has because an army TRAIT grants it (IG Close Combat
            // Specialists). `realGi` below is an index into the unfiltered array, so hiding it
            // here moves nothing.
            && (!g.requires_trait || effectiveTraitPool?.includes(g.requires_trait))
            // A Legion option (Horus Heresy) is only shown with its own archetype.
            && (!g.requires_archetype || g.requires_archetype === (effectiveArchetypeFor(item, store) ?? ''))
            && (!g.requires_legacy || itemLegacies.includes(g.requires_legacy))).map((g) => {
            const realGi = u.option_groups.indexOf(g);
            if (isMarkGroup(g)) return null;
            // Host-gated branches (BSData condition, scope:'force') — e.g. a Horus Heresy squad's
            // "if part of a Space Marine army" option is hidden under a Chaos Space Marine host.
            // Unit-scope conditions stay visible-but-disabled below (validated UX); force-scope is hidden.
            if ((g.available_if?.scope === 'force' || g.available_if?.scope === 'archetype') &&
                !isOptionAvailable(g.available_if, effectiveMark ?? null, keywords, data.faction, itemArchetype, !!item.blackCrusadeHQ || hasAllMarksVariant(item, u))) return null;

            // A swap for a weapon the model does not start with: hidden until something you picked
            // actually gives you one (see OptionGroup.requires_choice).
            //
            // But NEVER hide it while it still holds a selection. Pick the Dreadnought claw, buy
            // the Storm bolter swap, then deselect the claw: the requirement lapses, and hiding the
            // group outright stranded a paid-for Heavy flamer that was still on the bill with no
            // way to reach it. The group stays visible so it can be cleared, and the validator
            // explains why it is wrong — the same visible-but-flagged treatment `available_if`
            // gives its unit-scope conditions.
            if (g.requires_choice?.length) {
              const granted = u.option_groups.some((og, ogi) => og !== g && og.choices.some((c, ci) =>
                g.requires_choice!.includes(c.name) && (item.optionQty?.[ogi]?.[ci] ?? 0) > 0));
              const chosen = Object.values(item.optionQty?.[realGi] ?? {}).some(q => (q ?? 0) > 0);
              // Shown, not hidden: the sheet lists the swap, so the list has to as well. It just cannot be used yet.
              if (!granted && !chosen) return (
                <div key={`needs-${realGi}`} className="px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 opacity-70">
                  <div className="text-[11px] text-zinc-400">{g.header}</div>
                  <div className="text-[10px] text-zinc-500 italic">{tpl(t('needsChoiceFirst'), { choice: g.requires_choice!.join(', ') })}</div>
                  {/* The choices as the sheet lists them, with their price, so nothing of the rule is missing from the card. */}
                  <ul className="mt-1 space-y-0.5">
                    {g.choices.map(c => (
                      <li key={c.name} className="flex justify-between text-[11px] text-zinc-500"><span>{nm(c.name)}</span><span>{c.points > 0 ? `+${c.points}` : c.points}</span></li>
                    ))}
                  </ul>
                </div>
              );
            }

            // Required OG warning: show if nothing is selected
            const isRequired = groupConstraint(g, item, u).required;
            const hasSelection = isRequired && g.choices.some((_, ci) => (item.optionQty?.[realGi]?.[ci] ?? 0) > 0);

            // True when the header already states the cost (e.g. "…for +15 points.") — avoids showing pts twice.
            const headerHasPts = (pts: number) =>
              new RegExp(`\\+?${pts}\\s+points?`, 'i').test(g.header);

            if (g.variant_link) {
              const active = !!(item.optionQty?.[realGi]?.['__inline']);
              const promotionMax = variantPromotionCap(g, item.size);
              const promotionQty = Math.min(Number(item.optionQty?.[realGi]?.['__inline'] ?? 0) || 0, promotionMax);
              const variantModel = u.variant_models.find(vm => vm.name === g.variant_link);
              // "Unique per army" variant promotions (datasheet-verbatim, e.g. Master of Sorcery):
              // once ANY other entry in the roster (primary or allied — Core L1837: allying with
              // the same faction still counts as one army for "once per army" upgrades) has this
              // variant active, block picking it here instead of only flagging a validation error.
              const uniqueTakenElsewhere = !!g.is_unique_per_army && !active && army.some(e => {
                if (e.id === item.id) return false;
                const eu = resolveUnit(e, data);
                if (!eu) return false;
                return eu.option_groups.some((og, ogi) =>
                  og.is_unique_per_army && og.variant_link === g.variant_link && !!e.optionQty?.[ogi]?.['__inline']);
              });
              return (
                <details key={realGi} open className="text-[12px] border border-zinc-700 bg-zinc-900/40">
                  <summary className="cursor-pointer px-2 py-1.5 flex items-center gap-2 select-none bg-zinc-800/60 border-b border-zinc-700/60">
                    {/* Almost every promotion is one model, but the Ork Burna Boyz and Lootas read
                        "Up to three … may be upgraded to Spannas" (author, 2026-08-16: "up to three
                        per unit"), so those get a quantity instead of a checkbox. Keyed on the
                        group's own cap, which is 1 for the other 104 promotions in the game. */}
                    {promotionMax > 1 ? (
                      <div className="flex items-center shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => {
                            const next = promotionQty - 1;
                            if (next === 0) {
                              const lost = armoryItemsLostByDeselecting(item, u, realGi, data);
                              if (lost.length > 0 && !confirm(tpl(t('armoryLostOnDowngradeConfirm'), {
                                count: lost.length, items: lost.map(a => a.itemName).join(', '),
                              }))) return;
                            }
                            setQty(realGi, '__inline', Math.max(0, next));
                          }}
                          disabled={promotionQty <= 0}
                          className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">−</button>
                        <span className="w-6 text-center text-zinc-100 font-mono text-[11px]">{promotionQty}</span>
                        <button
                          onClick={() => setQty(realGi, '__inline', Math.min(promotionMax, promotionQty + 1))}
                          disabled={promotionQty >= promotionMax || uniqueTakenElsewhere}
                          className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">+</button>
                        <span className="text-zinc-500 text-[10px] ml-1">/{promotionMax}</span>
                      </div>
                    ) : (
                    <input
                      type="checkbox"
                      checked={active}
                      disabled={uniqueTakenElsewhere || promotionMax < 1}
                      onClick={e => e.stopPropagation()}
                      onChange={() => {
                        if (uniqueTakenElsewhere) return;
                        // Switching the upgrade off takes its Armory purchases with it (the store
                        // prunes them). Never destroy something the player paid for without asking.
                        if (active) {
                          const lost = armoryItemsLostByDeselecting(item, u, realGi);
                          if (lost.length > 0 && !confirm(tpl(t('armoryLostOnDowngradeConfirm'), {
                            count: lost.length, items: lost.map(a => a.itemName).join(', '),
                          }))) return;
                          // Ascended Daemon Prince: the upgrade is every Mark, so the Mark armouries go with it.
                          const markLost = markArmoryLost({ ...item, optionQty: { ...item.optionQty, [realGi]: { ...(item.optionQty?.[realGi] ?? {}), __inline: 0 } } }, u);
                          if (markLost.length > 0 && !confirm(tpl(t('armoryLostOnMarkChangeConfirm'), {
                            count: markLost.length, items: markLost.map(a => a.itemName).join(', '),
                          }))) return;
                        }
                        setQty(realGi, '__inline', active ? 0 : 1);
                      }}
                    />
                    )}
                    <span className={`font-cinzel text-[11px] uppercase tracking-wider flex-1 ${uniqueTakenElsewhere ? 'text-zinc-600' : 'text-zinc-100'}`}>{g.variant_link ? nm(g.variant_link) : localiseAbility(g.header)}</span>
                    {uniqueTakenElsewhere && (
                      <span className="font-cinzel text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-zinc-700 bg-zinc-900/60 text-zinc-500 shrink-0">{t('uniqueTakenBadge')}</span>
                    )}
                    {(u.champion_has_armory || /armory|champion|sergeant|leader/i.test(g.header)) && (
                      <span className="font-cinzel text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-amber-700/60 bg-amber-900/20 text-amber-400 shrink-0">{t('championBadge')}</span>
                    )}
                    {g.inline_pts != null && !headerHasPts(g.inline_pts) && (
                      <span className="text-amber-600 text-[11px]">
                        {g.inline_pts >= 0 ? '+' : ''}{g.inline_pts} pts
                      </span>
                    )}
                  </summary>
                  {variantModel && (
                    <div className="px-2 pb-2 space-y-2">
                      <ModelProfileRow m={variantModel} statKeys={STAT_KEYS_INF}
                        resolve={sideStat(isFavored && !!variant && variantModel === variant, !equipModsScopedToChampion || (!!variant && variantModel === variant))} />
                      {/* A unit with unit-wide Armory access (Necron Lord, Lootas) already has the global button; repeating it here behind the promotion read as if the Overlord title unlocked the Armory. */}
                      {(u.champion_has_armory || /armory/i.test(g.header)) && (
                        <div className="text-[11px] text-zinc-400 flex items-center gap-2 flex-wrap">
                          <span>{t('theWord')} {nm(variantModel.name)} {t('armoryAccessSuffix')}</span>
                          {active ? (
                            <button
                              onClick={() => { setArmoryOpen(true); }}
                              className="text-[11px] px-2 py-1 bg-zinc-900 border border-zinc-600 text-amber-500 hover:bg-zinc-700 uppercase tracking-wide"
                            >
                              {t('armory')} ({item.armory.length})
                            </button>
                          ) : (
                            <span className="text-zinc-600 italic">{t('selectToEnableArmory')}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </details>
              );
            }

            // Option group with a cost but no sub-choices (e.g. "Can be equipped with
            // a Storm bolter for +11 pts.") — render as a simple on/off toggle.
            if (g.choices.length === 0 && g.inline_pts != null) {
              const active = !!(item.optionQty?.[realGi]?.['__inline']);
              // Keyword-gated availability (BSData condition primitive). effectiveMark is the
              // resolver output — covers locked mark, archetype-forced mark, and chosen mark.
              const blocked = !isOptionAvailable(g.available_if, effectiveMark ?? null, keywords, data.faction, itemArchetype, !!item.blackCrusadeHQ || hasAllMarksVariant(item, u));
              // "One Guardsman PER Heavy Weapons Team may take a Vox": a count, not a tick-box.
              // "Can be equipped with a Staff of change" on a unit of two: each model may take it, so it is a count too (GH#313/#318).
              const perModelCap = inlinePerModelCap(u, g, item.size);
              if (g.constraint?.type === 'per_n' || perModelCap !== null) {
                const cMax = perModelCap ?? (g.constraint.count_per_n ?? 1) * Math.floor(item.size / (g.constraint.per_n ?? 1));
                const cQty = Math.min(Number(item.optionQty?.[realGi]?.['__inline'] ?? 0) || 0, cMax);
                return (
                  <div key={realGi} className={`border-l-2 ${cQty > 0 ? 'border-amber-700/70' : 'border-zinc-700/50'} ${blocked ? 'opacity-50' : ''}`}>
                    <div className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]">
                      <div className="flex items-center shrink-0">
                        <button onClick={() => setQty(realGi, '__inline', Math.max(0, cQty - 1))} disabled={blocked || cQty <= 0}
                          className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">−</button>
                        <span className="w-6 text-center text-zinc-100 font-mono text-[11px]">{cQty}</span>
                        <button onClick={() => setQty(realGi, '__inline', Math.min(cMax, cQty + 1))} disabled={blocked || cQty >= cMax}
                          className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none">+</button>
                        <span className="text-zinc-500 text-[10px] ml-1">/{cMax}</span>
                      </div>
                      <span className="text-zinc-300 flex-1">{localiseAbility(g.header)}</span>
                      {!headerHasPts(g.inline_pts) && <span className="text-[11px] font-mono shrink-0 text-zinc-500">+{g.inline_pts}</span>}
                    </div>
                  </div>
                );
              }
              return (
                <div key={realGi} className={`border-l-2 ${active ? 'border-amber-700/70' : 'border-zinc-700/50'} ${blocked ? 'opacity-50' : ''} transition-colors`}>
                  <label
                    onClick={() => { if (!blocked) setQty(realGi, '__inline', active ? 0 : 1); }}
                    className={`flex items-center gap-2 px-2.5 py-1.5 text-[12px] ${blocked ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-zinc-800/40'} transition-colors`}
                  >
                    <div className={`w-3.5 h-3.5 border flex-shrink-0 flex items-center justify-center transition-colors ${active ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600'}`}>
                      {active && <span className="text-[8px] text-white leading-none">✓</span>}
                    </div>
                    <span className="text-zinc-300 flex-1">{localiseAbility(g.header)}</span>
                    {!headerHasPts(g.inline_pts) && (
                      <span className={`text-[11px] font-mono shrink-0 ${active ? 'text-amber-400' : 'text-zinc-500'}`}>
                        {g.inline_pts >= 0 ? '+' : ''}{g.inline_pts}
                      </span>
                    )}
                  </label>
                  {blocked && g.available_if && (
                    <div className="text-[10px] text-red-400/80 pb-1 pl-8">{t('notAvailableWithMarkPrefix')} {g.available_if.keyword}.</div>
                  )}
                </div>
              );
            }

            // Through groupConstraint, not g.constraint: a promotion can change what this group
            // allows (Legendary Hive Tyrant — one specialisation becomes up to two, mandatory).
            const gc = groupConstraint(g, item, u);
            const isPerN = gc.type === 'per_n';
            const isEvery = gc.type === 'every';
            const isFixedMax = gc.type === 'fixed_max';
            const applyModelNames = Array.isArray(g.applies_to_model)
              ? g.applies_to_model
              : g.applies_to_model ? [g.applies_to_model] : null;
            const sumModelGroups = (names: string[] | null) => (names && item.modelSizes)
              ? names.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
              : null;
            // per_n max = slots from the per_n pool (total size, or a named subset of model
            // groups when the datasheet's "for every N X models" explicitly excludes others —
            // e.g. Kroot Farstalkers' "every 5 NON-Kroot-hound models"), capped by
            // applies_to_model count when set. e.g. "2 Dishonored may swap per 8 models" →
            // max = min(slots×2, dishonored_count)
            const perNPoolSize = isPerN ? (sumModelGroups(g.per_n_pool ?? null) ?? item.size) : null;
            const perNRaw = isPerN
              ? (g.constraint.count_per_n ?? 1) * Math.floor((perNPoolSize ?? 0) / (g.constraint.per_n ?? 1)) + enforcerWeaponBonus(u, item, g)
              : null;
            const modelGroupCap = sumModelGroups(applyModelNames);
            // Drone controller groups (their choices are all named Tau Drones, see
            // computeAttachedDrones) get +1 to their fixed_max when "Swarm Controllers" is active.
            const swarmControllersBonus = isFixedMax ? swarmControllersBonusFor(g, effectiveArmData.drones, effectiveTraitPool ?? []) : 0;
            // A swap group can be PER COPY, and the header is what says so: "may swap EACH Scatter
            // laser" is one swap per copy carried, while "may swap BOTH Storm bolters" / "their two
            // Power fists" is a single selection covering all of them. Only the first multiplies
            // the allowance — the War Walkers carry 2 Scatter lasers each and could only ever
            // replace one per model (GitHub #81). Checked across the game: 6 groups are worded
            // "each <weapon>", 54 cover all copies at once and are deliberately left alone.
            // "any of the <weapon>" (Ork Mekboy Junka's 3 Big shootas) is the same per-copy shape
            // under different wording — the only unit worded this way, so it's matched alongside
            // "each" rather than replacing it; mirrors resolver.ts's own perCopySwap check so the
            // hide-threshold agrees with what this stepper actually lets the player pick.
            const _perCopyHeader = !!g.replaces?.length && g.replaces.some(w =>
              new RegExp(`\\b(?:each|any of the)\\s+${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(g.header));
            // A weapon gated by `requires_choice` (Galatus Contemptor Dreadnought's Infernus
            // incinerators) never appears in `equipped_with` — the copy count only exists in the
            // granting choice's own name text, so pass it as a fallback source.
            const _headerCopies = _perCopyHeader
              ? Math.max(...g.replaces!.map(w => weaponCopiesPerModel(u.equipped_with, w, g.requires_choice)))
              : 1;
            // A SWAP CAPPED BY WHAT YOU ACTUALLY BOUGHT. A Dreadnought's `equipped_with` is "-":
            // every arm comes from its "must pick two weapons from this list" group, and two of
            // those entries carry a Storm bolter. So "may swap each Storm bolter" is capped by how
            // many Storm bolters you PICKED, which no static max can express. Ruled by the author
            // on Discord, 2026-09-22: "'Can swap a Storm bolter' should mean that it can swap any
            // Storm bolter it has, not just exactly one. Dreadnoughts of all colours." Only
            // applies when the replaced weapon is in no loadout line at all — otherwise the
            // ordinary copies-per-model rule above already has the answer.
            const _replacedInLoadout = !!g.replaces?.length &&
              g.replaces.some(w => (u.equipped_with ?? '').toLowerCase().includes(w.toLowerCase()));
            const ownedFromOtherGroups = (!!g.replaces?.length && !_replacedInLoadout)
              ? Math.max(...g.replaces!.map(w => {
                  const needle = w.toLowerCase();
                  let owned = 0;
                  (u.option_groups ?? []).forEach((og, ogi) => {
                    if (og === g) return;
                    for (const [ci, qty] of Object.entries(item.optionQty?.[ogi] ?? {})) {
                      if (ci === '__inline' || !qty) continue;
                      const ch = og.choices?.[parseInt(ci)];
                      if (ch && ch.name.toLowerCase().includes(needle)) owned += Number(qty);
                    }
                  });
                  return owned;
                }))
              : null;
            // "May pick up to two SUPPORT SYSTEMS from the armory" has no choices of its own: the cap comes from the line and
            // the count from what the Armory holds (GH#243).
            const supportCap = isSupportSystemGroup(g) && data ? supportSystemCap(u, item, data, traitPool) : null;
            const groupMax = supportCap !== null ? supportCap : perNRaw !== null
              ? (modelGroupCap !== null ? Math.min(perNRaw, modelGroupCap) : perNRaw)
              : isEvery
                ? (perOwnedWeaponCap(u, item, g) ?? (modelGroupCap !== null ? modelGroupCap : item.size) * _headerCopies)
                : isFixedMax
                  ? Math.min(
                      modelGroupCap !== null
                        ? Math.min((gc.max ?? item.size) + swarmControllersBonus + (isFixedMax ? enforcerWeaponBonus(u, item, g) : 0), modelGroupCap)
                        : (gc.max ?? item.size) + swarmControllersBonus + (isFixedMax ? enforcerWeaponBonus(u, item, g) : 0),
                      ownedFromOtherGroups ?? Infinity)
                  : null;
            // "every"/"fixed_max" groups (not just per_n) share a combined budget across all their
            // choices — e.g. Kroot Farstalkers' Kroot pistol/Kroot scattergun swap, or Raptors'
            // "two Raptors may swap their chainsword+pistol for Flamer/Meltagun/Plasma gun" can't
            // independently hit the cap on each choice, they must add up to no more than the max.
            // `independent_choices` groups do NOT share one pool — each choice is capped on its
            // own, so a full set of one biomorph cannot lock out every other one. Their per-choice
            // remaining is computed inside qtyControl instead (see there).
            const groupUsed = supportCap !== null && data ? supportSystemsOwned(u, item, data)
              : (isPerN || isEvery || isFixedMax) && !g.independent_choices
              ? Object.entries(item.optionQty?.[realGi] ?? {}).reduce(
                  (s, [k, v]) => k === '__inline' ? s : s + (v ?? 0), 0
                )
              : null;
            // Independent sibling groups that replace the SAME base weapon, on the SAME scoped
            // model group, also draw from one shared pool — e.g. Traitor Guard's "every model's
            // Lasgun may be replaced" and "for each 10 models, one Lasgun may be replaced by a
            // special weapon" both consume Lasgun-carrying Traitor Guardsmen; together they must
            // not exceed that model count, even though each group's OWN max allows it alone.
            const sameApplyScope = (otherNames: string[] | null) =>
              (applyModelNames === null && otherNames === null) ||
              (applyModelNames !== null && otherNames !== null &&
                applyModelNames.length === otherNames.length &&
                applyModelNames.every(n => otherNames.includes(n)));
            const siblingGroups = (g.replaces?.length && (isPerN || isEvery || isFixedMax))
              ? u.option_groups.filter((other, oi) => oi !== realGi && other.replaces?.some(w => g.replaces!.includes(w)) &&
                  sameApplyScope(Array.isArray(other.applies_to_model) ? other.applies_to_model : other.applies_to_model ? [other.applies_to_model] : null))
              : [];
            const siblingUsed = siblingGroups.reduce((s, other) => {
              const oi = u.option_groups.indexOf(other);
              return s + Object.entries(item.optionQty?.[oi] ?? {}).reduce(
                (s2, [k, v]) => k === '__inline' ? s2 : s2 + (v ?? 0), 0
              );
            }, 0);
            // Mirror resolver's N-copies-per-model threshold: if the replaced weapon appears
            // N times per model (e.g. "2 Monstrous scything talons") and there are N sibling
            // groups to cover all copies, each group gets its own full-size pool (not shared).
            const _siblingCopies = siblingGroups.length > 0 && g.replaces?.length
              ? Math.max(...g.replaces.map(w => weaponCopiesPerModel(u.equipped_with, w)))
              : 1;
            const _totalGroupsForWeapon = 1 + siblingGroups.length;
            const _copiesMultiplier = _headerCopies > 1
              ? _headerCopies
              : (_siblingCopies > 1 && _totalGroupsForWeapon >= _siblingCopies ? _siblingCopies : 1);
            const sharedPoolSize = modelGroupCap !== null ? modelGroupCap : item.size * _copiesMultiplier;
            const groupRemainingOwn = groupMax !== null && groupUsed !== null ? groupMax - groupUsed : null;
            const groupRemainingShared = siblingGroups.length > 0 && groupUsed !== null
              ? sharedPoolSize - groupUsed - siblingUsed
              : null;
            const groupRemaining = groupRemainingOwn !== null && groupRemainingShared !== null
              ? Math.min(groupRemainingOwn, groupRemainingShared)
              : groupRemainingOwn;

            // Choices that map to actual weapon profiles get rendered as a weapon-stat
            // table (Range/Type/S/AP/D/Abilities/Pts) instead of a plain chip — lets the
            // player compare the swap options without opening the Armory.
            // Match choice names against the unit's ORIGINAL catalog weapons (u.weapons), never
            // the archetype-renamed rp.weapons — renamed names ("Combi-plague belcher") no longer
            // equal the choice's generic name ("Combi-flamer"), which would silently zero out the
            // match. Apply the same display-only rename/ability injection AFTER resolving, so the
            // picker shows the renamed weapon with its bonus ability without breaking the match.
            const choiceWeaponsList = g.choices.map(c => {
              const resolved = resolveChoiceWeapons(u.weapons, c.name);
              const weapons = rp.weaponDisplayOverride ? rp.weaponDisplayOverride(resolved.weapons) : resolved.weapons;
              return { weapons, compound: resolved.compound };
            });
            const groupHasWeapons = choiceWeaponsList.some(ws => ws.weapons.length > 0);
            // "Every model's X may be replaced by Y" — a single choice applying to the whole
            // unit gets ONE quantity control in the group header, not per-row.
            const singleChoiceEvery = g.constraint.type === 'every' && g.choices.length === 1 && groupHasWeapons;

            function qtyControl(ci: number, c: Choice) {
              const qty = item.optionQty?.[realGi]?.[ci] ?? 0;
              // "All models may swap / remove / be equipped with..." is ONE decision for the whole unit: a toggle that takes every model at once, never a count one by one
              // ("Every Terminator may..." keeps its stepper: there each model decides). Taking one entry of such a list drops the others.
              const allOrNothing = isEvery && /^(all|the whole)\b/i.test(String(g.header).trim()) && groupMax != null && !_perCopyHeader;
              const canUseQty = ['per_n', 'fixed_max', 'every'].includes(gc.type) && !allOrNothing;
              // Independent choices measure against their own quantity, capped at 1 each — Tyranid
              // Biomorphs are a one-time flat buy per unit ("Point costs are paid per unit," ods
              // Armory sheet), not one copy per model, so a choice is either bought or not.
              // `max_per_choice` narrows the shared pool per choice — "pick two DIFFERENT
              // specialisations" is a pool of 2 with a cap of 1 each, which neither fixed_max nor
              // independent_choices expresses on its own.
              //
              // A `per_model` choice is capped at 1 like any other. "Paid per model" is about the
              // PRICE, not about how many models take it: the author's own example applies one
              // Advanced Biomorph to a whole 30-model brood and charges 30, and Living Battering
              // Ram is explicitly "per model, but it gives the weapon to every model in the unit".
              const remaining = g.independent_choices
                ? 1 - qty
                : g.per_choice_pool && groupMax != null
                  // Each choice draws on its own full pool: three Spyders may each take a Dark
                  // prison, and taking three must not lock out the claw arrays (GH#132).
                  ? groupMax - qty
                : gc.max_per_choice != null && groupRemaining != null
                  ? Math.min(groupRemaining, gc.max_per_choice - qty)
                  : gc.max_per_choice != null
                    ? gc.max_per_choice - qty
                    : groupRemaining;
              const inputMax = remaining !== null ? qty + remaining : undefined;
              // Detect "(X only)" mark restrictions embedded in choice names
              const choiceMarkReq = c.name.match(/\((\w+)\s+only\)/i)?.[1] ?? null;
              const choiceMarkBlocked = choiceMarkReq != null
                && choiceMarkReq.toLowerCase() !== (effectiveMark ?? '').toLowerCase();
              // Keyword gate (Tyranid bioforms): the choice stays in the list so saved lists keep
              // their indices, but a unit without the keyword cannot buy it. Unlike the mark gate
              // this leaves "−" live, so a selection made before the keyword existed can be
              // cleared instead of stranding the player on an illegal list.
              const choiceKeywordBlocked = c.requires_keyword != null
                && !unitMatchesKeyword({keywords: keywords}, c.requires_keyword);
              const addBlocked = choiceMarkBlocked || choiceKeywordBlocked;
              const blockTitle = choiceMarkBlocked
                ? `${t('requiresMarkOfPrefix')} ${choiceMarkReq}`
                : choiceKeywordBlocked ? `${t('requiresKeywordPrefix')} ${c.requires_keyword}` : undefined;
              const control = canUseQty ? (
                <div className="flex items-center shrink-0" onClick={e => e.stopPropagation()}>
                  <button
                    onClick={() => { if (!choiceMarkBlocked) setQty(realGi, ci, Math.max(0, qty - 1)); }}
                    disabled={choiceMarkBlocked || qty <= 0}
                    title={blockTitle}
                    className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none"
                  >−</button>
                  <span className="w-6 text-center text-zinc-100 font-mono text-[11px]">{qty}</span>
                  <button
                    onClick={() => { if (!addBlocked) setQty(realGi, ci, inputMax !== undefined ? Math.min(inputMax, qty + 1) : qty + 1); }}
                    disabled={addBlocked || (inputMax !== undefined && qty >= inputMax)}
                    title={blockTitle}
                    className="w-5 h-5 flex items-center justify-center bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 hover:text-amber-400 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none"
                  >+</button>
                </div>
              ) : (
                <div
                  title={blockTitle}
                  onClick={e => {
                    e.stopPropagation();
                    if (choiceMarkBlocked) return;
                    // A keyword-blocked choice can still be turned OFF (legacy selection).
                    if (addBlocked && qty === 0) return;
                    if (allOrNothing) {
                      if (qty > 0) { setQty(realGi, ci, 0); return; }
                      g.choices.forEach((_, oi) => { if (oi !== ci && Number(item.optionQty?.[realGi]?.[oi] ?? 0) > 0) setQty(realGi, oi, 0); });
                      setQty(realGi, ci, groupMax as number);
                      return;
                    }
                    setQty(realGi, ci, qty > 0 ? 0 : 1);
                  }}
                  className={`w-4 h-4 border flex-shrink-0 flex items-center justify-center transition-colors
                    ${qty > 0 ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600 hover:border-zinc-400'}
                    ${choiceMarkBlocked || (addBlocked && qty === 0) ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
                    ${choiceMarkBlocked ? 'pointer-events-none' : ''}`}
                >
                  {qty > 0 && <span className="text-[8px] text-white leading-none">✓</span>}
                </div>
              );
              return { control, choiceMarkBlocked: addBlocked, choiceMarkReq, blockTitle };
            }

            const headerQty = singleChoiceEvery ? qtyControl(0, g.choices[0]) : null;

            return (
              <details key={realGi} open className="border border-zinc-800 bg-zinc-900/30 text-[12px]">
                <summary className="cursor-pointer px-2.5 py-1.5 flex items-center gap-2 select-none hover:bg-zinc-800/50 transition-colors border-l-2 border-amber-800/50 group">
                  <span className="font-cinzel text-[10px] uppercase tracking-wide text-zinc-300 flex-1 group-open:text-amber-300/80 transition-colors">{headerForPromotedCap(localiseAbility(g.header), g, gc)}</span>
                  {headerQty?.control}
                  {/* "Can select one Doctrina Imperative." has no choices of its own: they are Armory veteran items. The line was bare text
                      and the picker is a button further down, so players could not find where to choose (Discord, DemonGyro). */}
                  {g.choices.length === 0 && /doctrina imperative/i.test(g.header) && hasFactionVeteranItems && (
                    <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); setVetOpen(true); }}
                      className="shrink-0 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 border border-yellow-800 text-yellow-400 hover:bg-yellow-900/30 transition-colors">
                      <span className="opacity-70">★</span>{t('veteranLabel')}{vetItemsCount > 0 ? ` (${vetItemsCount})` : ''}
                    </button>
                  )}
                  {(isPerN || isFixedMax) && groupMax !== null && !g.independent_choices && (
                    <span className={`font-mono text-[10px] px-1.5 py-0.5 border shrink-0 ${groupUsed! >= groupMax ? 'border-red-800 text-red-400 bg-red-900/20' : 'border-amber-900/60 text-amber-600 bg-amber-900/10'}`}>
                      {groupUsed}/{groupMax}
                    </span>
                  )}
                  {isRequired && !hasSelection && (
                    <span className="text-[10px] font-semibold text-red-400 animate-pulse shrink-0">⚠</span>
                  )}
                </summary>
                <div className="px-2 pb-2">
                {groupHasWeapons ? (
                  <div className="overflow-x-auto bg-zinc-900 border border-zinc-600">
                    {/* NOT table-fixed. It was tried, to stop long weapon names pushing the Pts
                        column out of view — but this table lives in the narrow option panel, and
                        forcing the declared percentages there gives "RANGE" about 22px, so the
                        headers pile on top of each other and the names overlap their own values
                        (user report, twice). The percentages are only a hint under auto layout,
                        which is what makes the header readable; the scroll is the honest cost. */}
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-600">
                          <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 pr-2 text-[10px] uppercase tracking-wide w-[26%]">{t('weapon')}</th>
                          <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[9%]">{t('rangeFullLabel')}</th>
                          <th className="text-left text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[13%]">{t('typeFullLabel')}</th>
                          <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">S</th>
                          <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">AP</th>
                          <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">D</th>
                          <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 text-[10px] uppercase tracking-wide">{t('abilities')}</th>
                          <th className="text-right text-zinc-500 font-normal py-1.5 px-2 text-[10px] uppercase w-[8%]">{t('ptsHeader')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.choices.map((c: Choice, ci: number) => {
                          if ((c.requires_archetype && c.requires_archetype !== (itemArchetype ?? '')) || (c.requires_legacy && !(/benefits of the Legion of the army/i.test(g.header) ? itemLegacies.slice(0, 1) : itemLegacies).includes(c.requires_legacy))) return null;
                          const { weapons, compound } = choiceWeaponsList[ci];
                          const { control, choiceMarkBlocked, blockTitle } = qtyControl(ci, c);
                          const ptsLabel = `${c.points >= 0 ? '+' : ''}${c.points}`;
                          const rowClass = `border-b border-zinc-700/40 ${choiceMarkBlocked ? 'opacity-50' : ''}`;
                          const showRowControl = !singleChoiceEvery;
                          if (weapons.length === 0) {
                            return (
                              <tr key={ci} className={rowClass} title={blockTitle}>
                                <td colSpan={7} className="py-1.5 pl-2 pr-2 font-medium text-zinc-100">
                                  {showRowControl ? (
                                    <span className="inline-flex items-center gap-1.5">{control}<span>{nm(c.name)}</span></span>
                                  ) : nm(c.name)}
                                  {(() => { const blurb = choiceBlurb(c.name); return blurb ? <div className="text-[10px] font-normal text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{blurb}</div> : null; })()}
                                </td>
                                <td className="py-1.5 px-2 text-right text-amber-600">{ptsLabel}</td>
                              </tr>
                            );
                          }
                          // Multi-profile weapons ("Plasma gun - Standard"/"- Overcharged") get a
                          // banner row with the shared base name + counter + total Pts, then each
                          // fire-mode profile gets its own full stat row beneath it. The base name
                          // is read off the resolved weapon itself, not the choice's generic c.name
                          // — an archetype override (e.g. Plaguehost's "Combi-flamer" → "Combi-plague
                          // belcher") renames the weapon but not the choice, so they can differ.
                          const resolvedBaseName = weapons.length > 0 ? weapons[0].name.split(' - ')[0] : c.name;
                          const profileName = (w: Weapon) =>
                            (weapons.length > 1 && w.name.startsWith(`${resolvedBaseName} - `))
                              ? w.name.slice(resolvedBaseName.length + 3)
                              : w.name;
                          const rows = weapons.map((w, wi) => (
                            <tr key={`${ci}-${wi}`} className={rowClass} title={blockTitle}>
                              <td className="py-1.5 pl-2 pr-2 font-medium text-zinc-100 whitespace-nowrap">
                                {weapons.length > 1 ? <span className="text-zinc-400 pl-2">{nm(profileName(w))}</span> : (
                                  <span className="inline-flex items-center gap-1.5">{showRowControl && control}<span>{nm(profileName(w))}</span></span>
                                )}
                              </td>
                              <td className="py-1.5 px-1 font-mono text-center text-zinc-300">{w.range || '—'}</td>
                              <td className="py-1.5 px-1 text-zinc-400 text-[11px] break-words">
                                {(() => {
                                  const typeKey = Object.keys(WEAPON_TYPE_ICONS).find(k => w.type?.toLowerCase().startsWith(k.toLowerCase()));
                                  const icon = typeKey ? WEAPON_TYPE_ICONS[typeKey] : undefined;
                                  return (
                                    <span className="flex flex-wrap items-center gap-x-1 leading-tight">
                                      {icon && <img src={icon} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.6, width: 13, height: 13, flexShrink: 0 }} />}
                                      <span><WeaponTypeTip type={w.type} /></span>
                                    </span>
                                  );
                                })()}
                              </td>
                              <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.s}</td>
                              <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.ap}</td>
                              <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.d}</td>
                              <td className="py-1.5 pl-2 text-[11px] text-zinc-500 break-words">{(w.abilities && w.abilities !== '-') ? <AbilityTokens text={w.abilities} /> : '—'}</td>
                              {compound ? (
                                // The banner row above carries the one price for the whole pairing.
                                <td className="py-1.5 px-2" />
                              ) : weapons.length === 1 ? (
                                <td className="py-1.5 px-2 text-right text-amber-600">{ptsLabel}</td>
                              ) : null}
                            </tr>
                          ));
                          if (weapons.length > 1) {
                            rows.unshift(
                              <tr key={`${ci}-banner`} className="border-b border-zinc-700/40 bg-zinc-800/60">
                                <td colSpan={7} className="py-1 pl-2 pr-2 font-semibold text-zinc-200">
                                  <span className="inline-flex items-center gap-1.5">{showRowControl && control} {nm(compound ? c.name : resolvedBaseName)}</span>
                                </td>
                                <td className="py-1 px-2 text-right text-amber-600">{ptsLabel}</td>
                              </tr>
                            );
                          }
                          return rows;
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-800/60 -mx-2 -mb-2">
                    {g.choices.map((c: Choice, ci: number) => {
                      if ((c.requires_archetype && c.requires_archetype !== (itemArchetype ?? '')) || (c.requires_legacy && !(/benefits of the Legion of the army/i.test(g.header) ? itemLegacies.slice(0, 1) : itemLegacies).includes(c.requires_legacy))) return null;
                      const { control, choiceMarkBlocked, blockTitle } = qtyControl(ci, c);
                      const active = (item.optionQty?.[realGi]?.[ci] ?? 0) > 0;
                      return (
                        <div
                          key={ci}
                          className={`flex items-center gap-2.5 px-2.5 py-1.5 transition-colors
                            ${choiceMarkBlocked ? 'opacity-40 cursor-not-allowed' : 'hover:bg-zinc-800/40 cursor-pointer'}
                            ${active ? 'bg-amber-900/10' : ''}`}
                          title={blockTitle}
                          onClick={() => {
                            // Blocked choices stay clickable while active so an already-bought
                            // one can be cleared; only adding is refused.
                            if (choiceMarkBlocked && !active) return;
                            if (!['per_n','fixed_max','every'].includes(g.constraint.type)) setQty(realGi, ci, active ? 0 : 1);
                          }}
                        >
                          {control}
                          <span className={`flex-1 text-[12px] ${active ? 'text-zinc-100' : 'text-zinc-300'}`}>
                            {nm(c.name)}
                            {(() => { const blurb = choiceBlurb(c.name); return blurb ? <span className="block text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{blurb}</span> : null; })()}
                          </span>
                          {/* Ork "Da Booma" ("One weapon of the vehicle gains +12\" range and
                              +1 Strength") is the one Kustom Job that names no fixed weapon of
                              its own — every other one either affects a single named weapon or
                              the whole unit, so this stays a narrow, one-item picker rather than
                              a speculative general mechanism. Found unfixable via a hardcoded
                              target during an armory-wide modifier audit (2026-08-31): with no
                              way to say WHICH weapon, the bonus had nowhere to go. */}
                          {c.name === 'Da Booma' && active && (() => {
                            const candidates = rp.weaponsToShow.filter(w => w.range !== '-' && !/^melee/i.test(w.type ?? ''));
                            if (!candidates.length) return null;
                            const targetKey = `${realGi}-${ci}`;
                            return (
                              <select
                                value={item.optionTargetWeapon?.[targetKey] ?? ''}
                                onClick={e => e.stopPropagation()}
                                onChange={e => updateUnit(item.id, {
                                  optionTargetWeapon: { ...item.optionTargetWeapon, [targetKey]: e.target.value },
                                })}
                                className="bg-zinc-800 border border-zinc-600 text-zinc-300 text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-amber-700 shrink-0"
                              >
                                <option value="">{t('noneOption')}</option>
                                {candidates.map(w => <option key={w.name} value={w.name}>{w.name}</option>)}
                              </select>
                            );
                          })()}
                          {c.points !== 0 && (
                            <span className={`font-mono text-[11px] shrink-0 ${active ? 'text-amber-400' : 'text-zinc-500'}`}>
                              {c.points >= 0 ? '+' : ''}{c.points}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                </div>
              </details>
            );
          })}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-1.5 pt-2 border-t-2 border-zinc-800/80 mt-1">
            {showArmory && (
              <button onClick={() => { setArmoryOpen(true); }}
                className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                  ${item.armory.filter(a => !['veteran','vehicle'].includes(findArmoryItemData(effectiveArmData,a)?.category??'')).length > 0
                    ? 'border-amber-700 bg-amber-900/20 text-amber-300 hover:bg-amber-900/40'
                    : 'border-zinc-700 bg-zinc-900 text-amber-500/80 hover:border-amber-700 hover:text-amber-400'}`}
              >
                <span className="text-[11px] opacity-70">⚔</span>
                {t('armory')}
                {item.armory.filter(a => !['veteran','vehicle'].includes(findArmoryItemData(effectiveArmData,a)?.category??'')).length > 0 && (
                  <span className="text-[9px] bg-amber-800/60 text-amber-200 px-1 py-px rounded-sm">
                    {item.armory.filter(a => !['veteran','vehicle'].includes(findArmoryItemData(effectiveArmData,a)?.category??'')).length}
                  </span>
                )}
              </button>
            )}
            {specialAmmunition && !showArmory && (() => {
              const ammoPts = (u.is_character ? (specialAmmunition.p_char ?? specialAmmunition.p_unit) : specialAmmunition.p_unit) ?? 0;
              // "Each model may receive the 'Special ammunition' equipment" — this toggle covers
              // the whole unit at once, so its cost scales with the unit's model count (scaling:
              // 'perModel', same live-recompute as veteran abilities) rather than a single flat
              // charge regardless of squad size.
              const ammoTotal = ammoPts * item.size;
              return (
                <button
                  onClick={() => {
                    if (specialAmmoSelection) {
                      removeArmoryItem(item.id, specialAmmoSelection.id);
                    } else {
                      addArmoryItem(item.id, {
                        id: 'arm-' + (globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2))),
                        itemName: specialAmmunition.name,
                        source: 'Death Watch',
                        section: 'equipment',
                        points: ammoPts,
                        scaling: 'perModel',
                        isCharacter: u.is_character,
                      });
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                    ${specialAmmoSelection ? 'border-amber-600 bg-amber-900/30 text-amber-300' : 'border-zinc-700 bg-zinc-900 text-amber-500/80 hover:border-amber-700 hover:text-amber-400'}`}
                >
                  <span className="text-[11px] opacity-70">◎</span>
                  {t('ammoLabel')} {specialAmmoSelection ? '✓' : `+${ammoTotal}`}
                </button>
              );
            })()}
            {hasFactionVeteranItems && (
              <button onClick={() => setVetOpen(true)}
                className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                  ${vetItemsCount > 0
                    ? 'border-yellow-700 bg-yellow-900/20 text-yellow-300 hover:bg-yellow-900/30'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-yellow-800 hover:text-yellow-400'}`}
              >
                <span className="text-[11px] opacity-70">★</span>
                {t('veteranLabel')}
                <span className="flex gap-0.5 ml-0.5">
                  {Array.from({ length: vetMax }).map((_, i) => (
                    <span key={i} className={`inline-block w-1.5 h-1.5 rounded-full ${i < vetItemsCount ? 'bg-yellow-400' : 'bg-zinc-700'}`} />
                  ))}
                </span>
              </button>
            )}
            {hasFactionVehicleItems && (
              <button onClick={() => setVehOpen(true)}
                className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                  ${vehItemsCount > 0
                    ? 'border-blue-700 bg-blue-900/20 text-blue-300 hover:bg-blue-900/30'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-blue-800 hover:text-blue-400'}`}
              >
                <span className="text-[11px] opacity-70">⚙</span>
                {t('vehicleEquipmentLabel')} {vehItemsCount > 0 && <span className="text-[9px] bg-blue-800/60 text-blue-200 px-1 py-px rounded-sm">{vehItemsCount}</span>}
              </button>
            )}
            {hasTraitConflict && (
              <button onClick={() => setTraitsOpen(true)}
                className="inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border border-red-800 bg-red-900/20 text-red-400 hover:bg-red-900/30 transition-colors"
              >
                <span className="text-[11px]">⚠</span>
                {t('traitsCountLabel')} ({item.traits.length}/{vetMax})
              </button>
            )}
            {(() => {
              // A psyker can always pick from the SIX GENERAL DISCIPLINES, which are not part of
              // FactionData -- so gating this section on the faction having disciplines of its own
              // hid it completely from the one unit in the game whose only pool is the general
              // list: the TAU KROOT MASTER SHAPER upgraded to a Shaman under Kroot Hunting Pack.
              // Its codex line is explicit -- "A Kroot Shaman is a Psyker and can cast 1 power and
              // deny 1 power per battle round. It knows two powers from either the Biomancy or
              // Divination disciplines" -- and Tau have no faction discipline at all, so the +10
              // points were charged, `effectivePsyker` went true, and no power picker ever opened.
              // Measured: it is the only unit in the game in that position.
              // A psyker can always pick from the SIX GENERAL DISCIPLINES, which are not part of
              // FactionData -- so gating this section on the faction having disciplines of its own
              // hid it completely from the one unit in the game whose only pool is the general
              // list: the TAU KROOT MASTER SHAPER upgraded to a Shaman under Kroot Hunting Pack.
              // Its codex line is explicit -- "A Kroot Shaman is a Psyker and can cast 1 power and
              // deny 1 power per battle round. It knows two powers from either the Biomancy or
              // Divination disciplines" -- and Tau have no faction discipline at all, so the +10
              // points were charged, `effectivePsyker` went true, and no power picker ever opened.
              // Measured: it is the only unit in the game in that position.
              const hasDiscs = Object.keys(data.disciplines ?? {}).length > 0
                || Object.keys(GENERAL_DISCIPLINES).length > 0;
              const hasPowers = effectivePsyker && hasDiscs;
              const hasPrayers = u.is_priest && (data.prayers ?? []).length > 0;
              const hasPacts = u.uses_pacts && (data.pacts ?? []).length > 0;
              if (!hasPowers && !hasPrayers && !hasPacts) return null;
              const pactCount = (item.pacts ?? []).length;
              const realPowers = item.powers.filter(p => p.powerName !== '__discipline__').length;
              const hasChosenDisc = item.powers.some(p => p.powerName === '__discipline__');
              const chosenDiscName = item.powers.find(p => p.powerName === '__discipline__')?.disciplineName;
              const knowsSmiteUnit = u.is_psyker && (u.abilities ?? []).some(a => /(psyker|shaman):/i.test(a) && a.toLowerCase().includes('smite'));
              const totalCount = realPowers + item.prayers.length + pactCount;
              const hasAny = totalCount > 0;
              const label = hasPacts && !hasPowers && !hasPrayers
                ? `${t('pactsCountLabel')} (${pactCount})`
                : u.is_cult_initiate
                  ? `${t('cultPowersLabel')} (${realPowers})`
                  : hasPowers && hasPrayers
                    ? `${t('powersPrayersLabel')} (${totalCount})`
                    : hasPrayers
                      ? `${t('prayers')} (${item.prayers.length})`
                      : hasChosenDisc
                        ? `${t('powersLabel')} · ${nm(chosenDiscName ?? '')}`
                        : knowsSmiteUnit
                          ? `${t('powersLabel')} (${nm('Smite')}${realPowers > 0 ? ` +${realPowers}` : ''})`
                          : `${t('powersLabel')} (${realPowers})`;
              return (
                <button onClick={() => setPsyOpen(true)}
                  className={`inline-flex items-center gap-1.5 font-cinzel text-[10px] uppercase tracking-widest px-2.5 py-1.5 border transition-colors
                    ${hasAny
                      ? 'border-cyan-700 bg-cyan-900/20 text-cyan-300 hover:bg-cyan-900/30'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-cyan-800 hover:text-cyan-400'}`}
                >
                  <span className="text-[11px] opacity-70">✦</span>
                  {label}
                </button>
              );
            })()}
          </div>

          {/* Equipped armory items — split by category */}
          {item.armory.length > 0 && (() => {
            const regular = item.armory.filter(a => {
              const d = findArmoryItemData(effectiveArmData, a);
              return !d?.category;
            });
            const veterans = item.armory.filter(a => findArmoryItemData(effectiveArmData, a)?.category === 'veteran');
            const vehicles = item.armory.filter(a => findArmoryItemData(effectiveArmData, a)?.category === 'vehicle');

            // identical copies of one item (ten Storm shields) are one row "×10" (players asked for the card to take less room)
            const stack = (list: ArmorySelection[]) => {
              const out: { a: ArmorySelection; copies: ArmorySelection[] }[] = [];
              for (const a of list) {
                const k = [a.itemName, a.section, a.source, a.chosenPower ?? '', a.targetWeapon ?? ''].join('|');
                const g = out.find(x => [x.a.itemName, x.a.section, x.a.source, x.a.chosenPower ?? '', x.a.targetWeapon ?? ''].join('|') === k);
                if (g) g.copies.push(a); else out.push({ a, copies: [a] });
              }
              return out;
            };
            function ArmoryRow({ a, copies = [a] }: { a: ArmorySelection; copies?: ArmorySelection[] }) {
              const armItem = findArmoryItemData(effectiveArmData, a);
              const isDaemonWeaponTrait = a.section === 'daemon_weapons';
              const isArmoryWeapon = a.section === 'weapons';
              // Daemon weapon traits that target a weapon: show on the weapon, not as standalone item
              const weaponTargetingTrait = isDaemonWeaponTrait && isWeaponTrait(armItem?.desc) && a.targetWeapon;
              // Extra traits applied to this armory weapon
              const extraTraitsForWeapon = isArmoryWeapon ? (weaponTraitMap.get(a.itemName) ?? []) : [];
              const livePts = copies.reduce((s, c) => s + liveArmoryPoints(c, item, u), 0);
              return (
                <div key={a.id} className="bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                  <div className="flex justify-between items-center">
                    <span className={`font-medium ${weaponTargetingTrait ? 'text-violet-300' : 'text-zinc-300'}`}>{nm(a.itemName)}{copies.length > 1 && <span className="text-amber-500 ml-1">×{copies.length}</span>}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-amber-600">{livePts >= 0 ? '+' : ''}{livePts} pts</span>
                      <button
                        onClick={() => useArmyStore.getState().removeArmoryItem(item.id, copies[copies.length - 1].id)}
                        title={copies.length > 1 ? 'Remove one' : undefined}
                        className="text-red-500 hover:text-red-300 text-[11px]"
                      >✕</button>
                    </div>
                  </div>
                  {/* Armory weapon: show stats + any extra daemon weapon traits applied to it */}
                  {isArmoryWeapon && armItem && (
                    <>
                      <EquippedWeaponStats armItem={armItem} extraTraits={extraTraitsForWeapon} />
                    </>
                  )}
                  {/* Daemon weapon trait targeting a weapon: show which weapon + what it grants */}
                  {weaponTargetingTrait && (
                    <div className="text-[10px] text-violet-400/80 mt-0.5 pl-1">
                      → {a.targetWeapon}{t('gainsSuffix')} {extractWeaponGains(armItem?.desc ?? '').join(', ')}
                    </div>
                  )}
                  {/* Daemon weapon trait / equipment: show description (only if not a weapon-targeting trait already displayed) */}
                  {isDaemonWeaponTrait && !weaponTargetingTrait && armItem?.desc && (
                    <div className="text-[10px] text-zinc-500 mt-0.5 pl-1 italic">{localiseAbility(armItem.desc)}</div>
                  )}
                  {!isArmoryWeapon && !isDaemonWeaponTrait && armItem?.desc && (
                    <div className="text-[10px] text-zinc-500 mt-0.5 pl-1 italic">{localiseAbility(armItem.desc)}</div>
                  )}
                  {/* Eldar "Paragon of war" — show the chosen Exarch Power */}
                  {a.itemName === 'Paragon of war' && a.chosenPower && (
                    <div className="text-[10px] text-violet-400/80 mt-0.5 pl-1">
                      {t('exarchPowerPrefix')} {a.chosenPower}
                    </div>
                  )}
                  {/* Horus Heresy "Crusade weapon", or one of the ~18 Range/Strength/AP/AT relics
                      — show the chosen enhancement */}
                  {a.itemName !== 'Paragon of war' && a.chosenPower && (
                    <div className="text-[10px] text-violet-400/80 mt-0.5 pl-1">
                      {t('enhancementPrefix')} {a.chosenPower}
                    </div>
                  )}
                  <div className="text-[9px] text-zinc-600 mt-0.5">{a.source}</div>
                </div>
              );
            }

            return (
              <div className="space-y-2">
                {regular.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-amber-700 uppercase tracking-widest">{t('equipment')}</div>
                    {stack(regular).map(g => <ArmoryRow key={g.a.id} a={g.a} copies={g.copies} />)}
                  </div>
                )}
                {veterans.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-amber-700 uppercase tracking-widest">{usesReputations(data.faction) ? t('reputationsLabel') : t('veteranAbilities')}</div>
                    {stack(veterans).map(g => <ArmoryRow key={g.a.id} a={g.a} copies={g.copies} />)}
                  </div>
                )}
                {vehicles.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-amber-700 uppercase tracking-widest">{t('armoryTitleVehicle')}</div>
                    {stack(vehicles).map(g => <ArmoryRow key={g.a.id} a={g.a} copies={g.copies} />)}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Auto-applied army traits (read-only) */}
          {showTraits && (
            <div className="space-y-1">
              <div className="text-[10px] text-amber-700 uppercase tracking-widest flex items-center gap-2">
                {t('armyTraitsLabel')}
                {hasTraitConflict && (
                  <span className="text-amber-500 normal-case">
                    ({item.traits.length}/{vetMax} {t('clickToChooseSuffix')})
                  </span>
                )}
              </div>
              {item.traits.length > 0 ? (
                item.traits.map((t: TraitSelection) => {
                  const traitDef = data.traits.find(def => def.name === t.name);
                  return (
                    <div key={t.name} className="bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-zinc-300">{nm(t.name)}</span>
                        <span className="text-amber-600 whitespace-nowrap">+{t.points}{t.perWound ? '/W' : ''} pts</span>
                      </div>
                      {traitDef?.desc && (
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed">{localiseAbility(traitDef.desc)}</div>
                      )}
                    </div>
                  );
                })
              ) : (
                hasTraitConflict && (
                  <div className="text-[10px] text-amber-600 italic px-2">
                    {t('cannotTakeAllTraits')}
                  </div>
                )
              )}
            </div>
          )}

          {/* Powers list */}
          {(u.is_psyker || item.powers.length > 0) && (
            <div className="space-y-1">
              <div className="text-[10px] text-amber-700 uppercase tracking-widest">{t('psychicPowers')}</div>
              {/* Smite — always known, shown as fixed (not removable) */}
              {u.is_psyker && (u.abilities ?? []).some(a => /(psyker|shaman):/i.test(a) && a.toLowerCase().includes('smite')) && (
                <div className="flex justify-between items-center bg-amber-900/20 border border-amber-800/40 px-2 py-1 text-[11px]">
                  <span className="text-amber-400">{nm('Smite')} <span className="text-amber-700">{t('smiteAlwaysKnownSuffix')}</span></span>
                </div>
              )}
              {/* Selected powers — filter out internal __discipline__ marker */}
              {/* v1.70 gave prayers and pacts their full line here and POWERS WERE LEFT BEHIND:
                  the two blocks below format through `powerMetaByName`/`powerEffectByName` while
                  this one printed the bare name and its discipline, so the card never told you a
                  power's range, cast value, target or duration — the same complaint v1.70 fixed,
                  on the one kind of entry it missed. Same formatter as the modal and Print View. */}
              {item.powers.filter(p => p.powerName !== '__discipline__').map((p, i) => {
                const meta = powerMetaByName(p.powerName, data, keywords);
                const eff = powerEffectByName(p.powerName, data);
                return (
                  <div key={i} className="flex justify-between items-start gap-2 bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-zinc-300">{nm(p.powerName)} <span className="text-zinc-600">({nm(p.disciplineName)})</span></div>
                      {meta && <div className="text-[10px] text-amber-600/90 uppercase tracking-wide">{meta}</div>}
                      {eff && <div className="text-[10px] text-zinc-500 leading-snug">{eff}</div>}
                    </div>
                    {!knowsEveryPower(u) && (
                      <button
                        onClick={() => useArmyStore.getState().removePower(item.id, p.disciplineName, p.powerName)}
                        className="text-red-500 hover:text-red-300 shrink-0"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
              {/* For all_from_one mode: show chosen discipline */}
              {item.powers.find(p => p.powerName === '__discipline__') && (() => {
                const disc = item.powers.find(p => p.powerName === '__discipline__')!;
                return (
                  <div className="flex justify-between items-center bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                    <span className="text-violet-300">{t('allOfPrefix')} <span className="text-zinc-300">{nm(disc.disciplineName)}</span></span>
                    <button
                      onClick={() => useArmyStore.getState().removePower(item.id, disc.disciplineName, '__discipline__')}
                      className="text-red-500 hover:text-red-300"
                    >✕</button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Prayers list */}
          {item.prayers.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-amber-700 uppercase tracking-widest">{t('prayers')}</div>
              {/* Prayers used to render as a bare name, so the unit card never told you a prayer's
                  range, target or duration — the reported v1.70 bug. Full line now, via the shared
                  formatter so the modal and Print View can't drift from this. */}
              {item.prayers.map((prayer, i) => {
                const meta = powerMetaByName(prayer, data, keywords);
                const eff = powerEffectByName(prayer, data);
                return (
                  <div key={i} className="flex justify-between items-start gap-2 bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-zinc-300">{prayer}</div>
                      {meta && <div className="text-[10px] text-amber-600/90 uppercase tracking-wide">{meta}</div>}
                      {eff && <div className="text-[10px] text-zinc-500 leading-snug">{eff}</div>}
                    </div>
                    <button
                      onClick={() => useArmyStore.getState().removePrayer(item.id, prayer)}
                      className="text-red-500 hover:text-red-300 shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pacts list */}
          {(item.pacts ?? []).length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-amber-700 uppercase tracking-widest">{t('infernalPactsLabel')}</div>
              {(item.pacts ?? []).map((pact, i) => {
                const meta = powerMetaByName(pact, data, keywords);
                const eff = powerEffectByName(pact, data);
                return (
                  <div key={i} className="flex justify-between items-start gap-2 bg-zinc-900 border border-zinc-700 px-2 py-1 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-zinc-300">{pact}</div>
                      {meta && <div className="text-[10px] text-amber-600/90 uppercase tracking-wide">{meta}</div>}
                      {eff && <div className="text-[10px] text-zinc-500 leading-snug">{eff}</div>}
                    </div>
                    <button
                      onClick={() => useArmyStore.getState().removePact(item.id, pact)}
                      className="text-red-500 hover:text-red-300 shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Abilities */}
          {(() => {
            // Equipment-granted abilities (veterans, daemonic items) — deduplicated vs base abilities
            const equipAbilities = equipMods.grantedAbilities.filter(
              ab => !u.abilities.some(a => a.toLowerCase().includes(ab.toLowerCase()))
            );
            // injectedAbilities (choice.abilities, e.g. Chaos Marks) is usually text that ISN'T
            // already in the base datasheet abilities — but a choice whose OWN ability text is
            // copied verbatim from a line already printed in u.abilities (Necron Cryptek: each
            // specialisation's ability text lives in BOTH places, so the base-list filter below can
            // hide the other 7 while keeping the selected one) would otherwise render TWICE: once
            // kept in the base list, once again here with its own "Mark" badge. PrintView.tsx
            // already guards against this (`injectedAbilities.filter(ab => !u.abilities.some(...))`)
            // — mirror that same dedup here.
            const dedupedInjectedAbilities = injectedAbilities.filter(
              ab => !u.abilities.some(a => a.toLowerCase().includes(ab.toLowerCase()))
            );
            // Filter base abilities: hide unselected-weapon abilities, choice-gated abilities not yet
            // purchased, and psyker ability when the optional psyker upgrade hasn't been bought.
            const _shownWeaponBaseNames = new Set(weaponsToShow.map(w => w.name.split(' - ')[0]));
            const _unselectedOptionalWeapons = new Set<string>();
            const _allChoiceAbilityTexts = new Set<string>();
            for (const g of u.option_groups) {
              for (const c of g.choices) {
                const parts = c.name.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean);
                for (const part of (parts.length > 1 ? parts : [c.name])) {
                  if (u.weapons.some(w => w.name.split(' - ')[0] === part) && !_shownWeaponBaseNames.has(part)) {
                    _unselectedOptionalWeapons.add(part.toLowerCase());
                  }
                }
                for (const ab of (c.abilities ?? [])) {
                  _allChoiceAbilityTexts.add(ab.toLowerCase());
                }
              }
            }
            const _selectedChoiceAbilityTexts = new Set(injectedAbilities.map(a => a.toLowerCase()));
            const _hasPsykerOption = psykerGroupIdx >= 0 && !effectivePsyker;
            // Henchman Warband: its 24 abilities are each conditional on a SPECIFIC specialist
            // type being present ("While a Penitent is alive...", "Every Servitor has...") — all
            // 17 possible specialists' rule text prints regardless of which were actually taken.
            // Discord (Stu, on the same "Squadron" report thread): "the abilities page is just a
            // bit of a mess due to the complexity of the warband... probably only be for that
            // unit" — Rigzar confirmed wanting it looked at ("esto se resolvio a fondo?"). This is
            // NOT the same shape as Stu's own comparison (a CSM Sorcerer showing both its base and
            // Master Sorcerer upgrade abilities correctly, unconditionally, to explain what ONE
            // model's upgrade does) — Henchman Warband's 17 specialists are independent unit
            // choices, not one model's upgrade tree, so showing all of them regardless of squad
            // composition is genuinely just noise, not documentation of an available upgrade.
            // Scoped to this one unit by name (same convention as its weapon-list gating,
            // ki-henchman-warband-weapon-list-not-gated-01) — a line is hidden only when it names
            // a specific specialist AND that specialist has zero models in the built unit; a line
            // naming no specialist at all (e.g. "Narthecium") always shows, so this can never hide
            // something it isn't sure about.
            const _henchmanSpecialistNames = u.name === 'Henchman Warband' ? u.models.map(m => m.name) : [];
            const _henchmanAbilityKeep = (ab: string) => {
              if (_henchmanSpecialistNames.length === 0) return true;
              const mentioned = _henchmanSpecialistNames.filter(name => {
                const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return new RegExp(`\\b${esc}s?\\b`, 'i').test(ab);
              });
              return mentioned.length === 0 || mentioned.some(name => (item.modelSizes?.[name] ?? 0) > 0);
            };
            const ascendedAll = hasAllMarksVariant(item, u);
            const filteredAbilities = u.abilities.map(ab => dropRemovedAbilities(ab, removedAbilityNames(u, item))).map(ab => (ascendedAll ? ascendedKeywordLine(ab) : ab)).filter(ab => {
              if (ab === '') return false;
              if (/^\d+$/.test(ab.trim()) || ab.trim() === '-') return false;
              // An ability the sheet marks "Only with the X archetype" (Horus Heresy) is shown only with that archetype.
              { const ga = ab.match(/Only with the (Legacy of [^.]+)./); if (ga && !itemLegacies.includes(ga[1].trim())) return false; }
              const ci = ab.indexOf(':');
              const label = ci > 0 ? ab.substring(0, ci).trim().toLowerCase() : ab.trim().toLowerCase();
              if (_unselectedOptionalWeapons.has(label)) return false;
              // An upgrade's own rules text, printed under the upgrade's name, when that upgrade
              // has not been bought (GH#149).
              if (hiddenUpgradeAbilityLabels.some(h => h.toLowerCase() === label)) return false;
              if (hiddenUpgradeAbilityLines.includes(ab)) return false;
              if (_allChoiceAbilityTexts.has(ab.toLowerCase()) && !_selectedChoiceAbilityTexts.has(ab.toLowerCase())) return false;
              if (_hasPsykerOption && label === 'psyker') return false;
              if (!_henchmanAbilityKeep(ab)) return false;
              return true;
            });
            const totalAbilityCount = filteredAbilities.length + traitAbilities.length + dedupedInjectedAbilities.length + injectedRuleNotes.length + optionAbilities.length + equipAbilities.length;
            if (totalAbilityCount === 0) return null;
            return (
            <details>
              <summary className="text-[10px] text-amber-600 uppercase tracking-widest cursor-pointer select-none flex items-center gap-2 py-2 border-t border-zinc-700/40 hover:text-amber-400 transition-colors">
                <span className="w-3 h-px bg-amber-800 inline-block" />
                <span className="font-bold">{t('abilities')}</span>
                <span className="text-zinc-600 font-normal normal-case tracking-normal text-[10px]">
                  ({totalAbilityCount})
                </span>
                <span className="flex-1 h-px bg-zinc-700/60 inline-block" />
                <span className="text-zinc-600 text-[10px]">▾</span>
              </summary>
              <div className="mt-2 space-y-2">
                {filteredAbilities.flatMap((a, i) =>
                  parseAbility(a).map((part, j) => {
                    // Canticles of the Omnissiah is a round-by-round Command-phase choice, not a
                    // build-time pick — there's nothing to "select" in the army list. Surface the
                    // 6 base Canticles' verbatim name+effect as reference text instead, so the
                    // player knows their options at the table (ki-admech-canticles-unwired-01).
                    const baseCanticles = part.displayName.toLowerCase() === 'canticles of the omnissiah'
                      ? (data.canticles ?? []).filter(c => c.type === 'base')
                      : [];
                    return (
                      <div key={`n-${i}-${j}`} className="border-b border-zinc-700/40 pb-1.5">
                        <div className="text-[11px] text-zinc-200 font-medium">{nm(part.displayName)}</div>
                        {part.description && (
                          <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line"><RuleText text={part.description} /></div>
                        )}
                        {/* The orders an Imperial Guard officer can issue. They lived only on the Print View, so
                            nothing in the builder told a Guard player what an "order" is; grouped the way the
                            sheet files them (infantry and creatures / vehicles) with the army's own Legacy order. */}
                        {data.faction === 'Imperial Guard' && part.displayName.toLowerCase() === 'officer' && (
                          <div className="mt-1 space-y-1.5">
                            {([
                              [t('prOrdersInfantry'), IG_INFANTRY_ORDERS],
                              [t('prOrdersVehicles'), IG_VEHICLE_ORDERS],
                              [t('prOrdersLegacy'), IG_LEGACY_ORDERS.filter(o => o.legacyGrant === legacy || o.legacyGrant === legacy2)],
                            ] as const).filter(([, list]) => list.length > 0).map(([label, list]) => (
                              <div key={label}>
                                <div className="text-[9px] uppercase tracking-widest text-amber-700">{label}</div>
                                <ul className="text-[10px] text-zinc-500 leading-relaxed space-y-0.5 list-none">
                                  {list.map(o => (
                                    <li key={o.name}><span className="text-zinc-400">{nm(o.name)}</span> <span className="italic">{o.when}</span> {o.effect}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        )}
                        {baseCanticles.length > 0 && (
                          <ul className="text-[10px] text-zinc-500 mt-1 leading-relaxed space-y-0.5 list-none">
                            {baseCanticles.map(c => (
                              <li key={c.name}><span className="text-zinc-400">{nm(c.name)}:</span> {localiseAbility(c.effect)}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })
                )}
                {traitAbilities.map((ta, i) => (
                  <div key={`ta-${i}`} className="border-b border-zinc-700/40 pb-1.5">
                    <div className="text-[11px] text-zinc-200 font-medium flex items-center gap-1.5">
                      {nm(ta.name)}
                      <span className="text-[9px] bg-emerald-900/50 text-emerald-400 border border-emerald-800/50 px-1 py-px rounded-sm font-normal uppercase tracking-wide">{t('traitBadge')}</span>
                    </div>
                    {ta.desc && (
                      <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed">{localiseAbility(ta.desc)}</div>
                    )}
                  </div>
                ))}
                {/* traitWeaponAbilities are now shown directly in the weapon table rows (◆ marker).
                    No separate Abilities section entry — avoids duplicate display. */}
                {dedupedInjectedAbilities.flatMap((a, i) =>
                  parseAbility(a).map((part, j) => (
                    <div key={`ma-${i}-${j}`} className="border-b border-zinc-700/40 pb-1.5">
                      <div className="text-[11px] text-zinc-200 font-medium flex items-center gap-1.5">
                        {nm(part.displayName)}
                        <span className="text-[9px] bg-blue-900/50 text-blue-400 border border-blue-800/50 px-1 py-px rounded-sm font-normal uppercase tracking-wide">{t('mark')}</span>
                      </div>
                      {part.description && (
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{part.description}</div>
                      )}
                    </div>
                  ))
                )}
                {injectedRuleNotes.flatMap((a, i) =>
                  parseAbility(a).map((part, j) => (
                    <div key={`rn-${i}-${j}`} className="border-b border-zinc-700/40 pb-1.5">
                      <div className="text-[11px] text-zinc-200 font-medium flex items-center gap-1.5">
                        {nm(part.displayName)}
                        <span className="text-[9px] bg-amber-900/50 text-amber-400 border border-amber-800/50 px-1 py-px rounded-sm font-normal uppercase tracking-wide">{t('ruleBadge')}</span>
                      </div>
                      {part.description && (
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{part.description}</div>
                      )}
                    </div>
                  ))
                )}
                {optionAbilities.flatMap((a, i) =>
                  parseAbility(a).map((part, j) => (
                    <div key={`oa-${i}-${j}`} className="border-b border-zinc-700/40 pb-1.5">
                      <div className="text-[11px] text-zinc-200 font-medium flex items-center gap-1.5">
                        {nm(part.displayName)}
                        <span className="text-[9px] bg-cyan-900/50 text-cyan-400 border border-cyan-800/50 px-1 py-px rounded-sm font-normal uppercase tracking-wide">{t('optionBadge')}</span>
                      </div>
                      {part.description && (
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{part.description}</div>
                      )}
                    </div>
                  ))
                )}
                {/* Equipment-granted abilities (veteran abilities, daemonic items) */}
                {equipAbilities.flatMap((ab, i) =>
                  parseAbility(ab).map((part, j) => (
                    <div key={`eq-${i}-${j}`} className="border-b border-zinc-700/40 pb-1.5">
                      <div className="text-[11px] text-zinc-200 font-medium flex items-center gap-1.5">
                        {nm(part.displayName)}
                        <span className="text-[9px] bg-violet-900/50 text-violet-400 border border-violet-800/50 px-1 py-px rounded-sm font-normal uppercase tracking-wide">{t('equipBadge')}</span>
                      </div>
                      {part.description && (
                        <div className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed whitespace-pre-line">{part.description}</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </details>
            );
          })()}

          </div>{/* close px-3 builder section */}

          {/* ── Keywords ── */}
          {keywords.length > 0 && (
            <div className="md:col-span-2 px-3 py-2.5 border-t border-zinc-700 bg-zinc-800/50">
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-[9px] text-zinc-500 uppercase tracking-widest shrink-0 font-semibold">{t('keywords')}</span>
                <span className="text-zinc-700 text-[9px]">|</span>
                {keywords.map((kw, i) => (
                  <span key={i} className="text-[10px] uppercase tracking-wider text-zinc-400 font-medium">
                    {i > 0 && <span className="text-zinc-700 mr-1.5">·</span>}<KeywordTip keyword={kw} />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {armoryOpen && <ArmoryModal item={item} unit={u} effectiveHasVetAbilities={effectiveHasVetAbilities} effectiveSlot={effectiveSlot} onClose={() => setArmoryOpen(false)} />}
      {vetOpen && <ArmoryModal item={item} unit={u} effectiveHasVetAbilities={effectiveHasVetAbilities} effectiveSlot={effectiveSlot} filterCategory="veteran" onClose={() => setVetOpen(false)} />}
      {vehOpen && <ArmoryModal item={item} unit={u} effectiveSlot={effectiveSlot} filterCategory="vehicle" onClose={() => setVehOpen(false)} />}
      {traitsOpen && <TraitsModal item={item} unit={u} markUsesSlot={markUsesVetSlot} onClose={() => setTraitsOpen(false)} />}
      {psyOpen && <PsychicModal item={item} unit={effectivePsyker && !u.is_psyker ? { ...u, is_psyker: true } : u} onClose={() => setPsyOpen(false)} />}
    </div>
  );
}

function EquippedWeaponStats({ armItem, extraTraits = [] }: { armItem: ArmoryItem; extraTraits?: string[] }) {
  const t = useT();
  const cls = 'text-[10px] text-zinc-500 mt-0.5 pl-1 border-l border-amber-900/40';
  function appendTraits(base: string | undefined): string {
    const b = (base && base !== '-') ? base : '';
    return extraTraits.length > 0
      ? [b, ...extraTraits.map(t => `${t} ◆`)].filter(Boolean).join(', ')
      : b;
  }
  if (armItem.profiles && armItem.profiles.length > 0) {
    return (
      <div className={`${cls} space-y-0.5`}>
        {armItem.profiles.map((p, i) => (
          <div key={i}>
            <span className="text-zinc-600 italic">{nm(p.name)}:</span>{' '}
            {p.range} · {p.type} · S{p.s} AP{p.ap} D{p.d}
            {(p.abilities && p.abilities !== '-' || extraTraits.length > 0) && (
              <span className={extraTraits.length > 0 ? 'text-violet-400' : 'text-zinc-600'}> · {appendTraits(p.abilities)}</span>
            )}
          </div>
        ))}
      </div>
    );
  }
  if (armItem.range) {
    const merged = appendTraits(armItem.abilities);
    return (
      <div className={cls}>
        {armItem.range} · {armItem.type} · S{armItem.s} AP{armItem.ap} D{armItem.d}
        {merged && (
          <span className={extraTraits.length > 0 ? 'text-violet-400' : 'text-zinc-600'}> · {merged}</span>
        )}
      </div>
    );
  }
  if (armItem.abilities) {
    return <div className={`${cls} italic`}>{appendTraits(armItem.abilities)}</div>;
  }
  return <div className="text-[10px] text-zinc-600 mt-0.5 pl-1 italic">{t('seeFactionRulesPlain')}</div>;
}

/** Single-row stat table for a supplementary model (Chaos Ogryn, Traitor Sergeant, etc.) —
 * same columns as the main Profile table but without mark/trait/equip bonus annotations. */
function ModelProfileRow({ m, statKeys, resolve }: { m: Model; statKeys: readonly string[]; resolve?: (raw: string, k: string) => { display: string; source: { mark: boolean; trait: boolean; equip: boolean; option: boolean } } }) {
  const t = useT();
  return (
    <div className="overflow-x-auto">
    <table className="w-full text-xs border-collapse">
      <thead>
        <tr className="bg-zinc-700/50 border-b border-zinc-600">
          <th className="text-left text-zinc-300 font-semibold py-2 px-2 text-[11px] uppercase tracking-wide">{t('modelHeader')}</th>
          {statKeys.map(k => {
            const icon = STAT_ICONS[k];
            return (
              <th key={k} className="font-bold text-center py-1.5 px-1 text-[10px] uppercase tracking-wide min-w-[2rem] text-amber-500">
                {icon ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <img src={icon} alt="" aria-hidden="true"
                      style={{ filter: STAT_ICON_FILTER, opacity: 0.85, width: 14, height: 14 }}
                    />
                    <span>{k}</span>
                  </div>
                ) : k}
              </th>
            );
          })}
          <th className="text-right text-zinc-500 font-normal py-2 pr-2 text-[10px] uppercase">{t('ptsHeader')}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-b border-zinc-700/40 text-zinc-100">
          <td className="font-semibold py-2 px-2 whitespace-nowrap text-xs">{nm(m.name)}</td>
          {statKeys.map(k => {
            const raw = (m.stats as Record<string, string>)[k] ?? '-';
            const r = resolve ? resolve(raw, k) : null;
            const src = r?.source;
            const boosted = !!src && (src.mark || src.trait || src.equip || src.option);
            const cls = !src ? 'text-zinc-100' : src.mark ? 'text-blue-400 font-bold' : src.trait ? 'text-emerald-400 font-bold' : src.equip ? 'text-violet-400 font-bold' : src.option ? 'text-cyan-400 font-bold' : 'text-zinc-100';
            const suffix = !src || !boosted ? '' : src.mark ? '*' : src.trait ? '†' : src.equip ? '◆' : '‡';
            return (
              <td key={k} className={`text-center py-2 px-2 font-mono text-xs ${cls}`}>
                {(r ? r.display : raw)}{suffix}
              </td>
            );
          })}
          <td className="text-right text-amber-700 py-2 pr-2 text-xs">{m.points}</td>
        </tr>
      </tbody>
    </table>
    </div>
  );
}

function WeaponTable({ weapons, traitMap, count, countOverrides }: { weapons: Weapon[]; traitMap?: Map<string, string[]>; count?: number | null; countOverrides?: Map<string, number> }) {
  const t = useT();
  return (
    <div className="px-3 pb-2 overflow-x-auto">
      {/* NOT table-fixed — see the option table above for what happened when it was. The declared
          percentages are a hint under auto layout, and that is what keeps the headers legible when
          the card is narrow. The `break-words` on the text cells stays: it lets a long weapon name
          or ability list wrap, which is what stopped the table stretching in the first place, and
          it costs nothing where there is room. */}
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-zinc-600">
            <th className="text-left text-zinc-400 font-semibold py-1.5 pr-2 text-[10px] uppercase tracking-wide w-[32%]">{t('weapon')}</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[10%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['Range']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>{t('rangeFullLabel')}</span>
              </div>
            </th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[14%]">
              <div className="flex flex-col items-start gap-0.5">
                <img src="/weapon-type-icons/type.svg" alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>{t('typeFullLabel')}</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['S']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>S</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['AP']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>AP</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['D']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>D</span>
              </div>
            </th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 text-[10px] uppercase tracking-wide">{t('abilities')}</th>
          </tr>
        </thead>
        <tbody>
          {weapons.map((w: Weapon, i: number) => {
            const rowCountRaw = countOverrides?.get(w.name) ?? count;
            if (rowCountRaw === 0) return null;
            // A weapon with several firing modes is stored as one entry per mode ("Knight melee
            // weapon - Strike"/"- Sweep", "Plasma cannon - Standard"/"- Overcharged"). Present it
            // the way the codex does — the weapon named once, with its modes listed beneath —
            // instead of repeating the full name and the quantity on every mode.
            // Shared with Print View and the resolver so the two views cannot disagree about
            // what counts as a firing mode -- they used to, for every "(Standard)"-style name.
            const base = weaponBaseName(w.name);
            const modeRow = isModeRow(weapons, i);
            const startsModeGroup = modeRow && !(i > 0 && weaponBaseName(weapons[i - 1].name) === base);
            const rowCount = modeRow ? null : rowCountRaw;
            const displayName = modeRow ? `— ${nm(weaponMode(w.name))}` : nm(w.name);
            const extraTraits = traitsFor(traitMap, w.name);
            const baseAbilities = (w.abilities && w.abilities !== '-') ? w.abilities : '';
            // Merge: keeps best value per ability type. Returns improved (replaced) + added (new).
            // Both get ◆ marker so the player knows the source.
            const { merged: allAbilities, improved, added } = mergeWeaponAbilities(baseAbilities, extraTraits);
            const hasTraitEffect = extraTraits.length > 0;
            const markedSet = new Set([...improved, ...added].map(s => s.toLowerCase().trim()));
            const displayAbilities = hasTraitEffect
              ? allAbilities
                  .split(', ')
                  .map(ab => markedSet.has(ab.toLowerCase().trim()) ? `${ab} ◆` : ab)
                  .join(', ') || '—'
              : allAbilities || '—';
            return (
              <Fragment key={i}>
              {startsModeGroup && (
                <tr className="border-b border-zinc-700/40">
                  <td className="pt-1.5 pr-2 font-medium text-zinc-100 break-words">
                    {rowCountRaw != null ? `${rowCountRaw}x ` : ''}{nm(base)}{w.fromArmory && <ArmoryWeaponTag />}
                  </td>
                  <td colSpan={6} />
                </tr>
              )}
              <tr className={`border-b border-zinc-700/40 ${i % 2 !== 0 ? 'bg-zinc-800/30' : ''}`}>
                <td className={`py-1.5 pr-2 font-medium break-words ${modeRow ? 'pl-3 text-zinc-400 text-[11px]' : 'text-zinc-100'}`}>{rowCount != null ? `${rowCount}x ` : ''}{displayName}{w.fromArmory && !modeRow && <ArmoryWeaponTag />}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-300">{w.range || '—'}</td>
                <td className="py-1.5 px-1 text-zinc-400 text-[11px] break-words">
                  {(() => {
                    const typeKey = Object.keys(WEAPON_TYPE_ICONS).find(k => w.type?.toLowerCase().startsWith(k.toLowerCase()));
                    const icon = typeKey ? WEAPON_TYPE_ICONS[typeKey] : undefined;
                    return (
                      <span className="flex items-center gap-1">
                        {icon && <img src={icon} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.6, width: 13, height: 13, flexShrink: 0 }} />}
                        <span><WeaponTypeTip type={w.type} /></span>
                      </span>
                    );
                  })()}
                </td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.s}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.ap}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.d}</td>
                <td className={`py-1.5 pl-2 text-[11px] break-words ${hasTraitEffect ? 'text-violet-300' : 'text-zinc-500'}`}>{displayAbilities === '—' ? '—' : <AbilityTokens text={displayAbilities} />}</td>
              </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
