import { isAlliedEntry } from '../types/army';
import { buyerRoleNames, roleMatches, ownsItem, ownsOption } from '../data/textGates';
import { useState, useEffect, createContext, useContext, useMemo } from 'react';
import { localiseAbility } from '../data/coreRules';
import type { RosterEntry } from '../types/army';
import type { Unit, ArmoryItem, FactionData } from '../types/data';
import { usesReputations } from '../utils/factionLabel';
import { useArmyStore } from '../store/army';
import { weaponBaseName } from '../utils/weaponName';
import { getArchetypeRule } from '../engine/archetypes';
import { hhMarkFor } from '../engine/codex_horus_heresy/archetypes';
import { effectiveLegacyFor } from '../engine/points';
import { armoryDataFor, withArmoryUnlocks } from '../engine/armorySource';
import { isWeaponTrait, isUniqueItem, isUnwieldyItem, isMultipleAllowed, multiplesPerModel, isPerWeaponPurchase, requiresWeaponTarget, isOrkKustomJob, isEnumerableWeaponChoice, parseEnumerableWeaponChoices, parseNamedChoices, namedWeaponsBlockedBy, allowsMultipleCopies, weaponTargetKind, enhancementsUniquePerArmy, isBiomorph, isAdvancedBiomorph } from '../engine/equipMods';
import { findArmoryItem, resolveUnitProfile, armoryWeaponTargets } from '../engine/resolver';
import { boughtFamilies, itemFamily } from '../engine/itemFamilies';
import { getActiveVariant, gameSizePrice, liveArmoryPoints, vetPoolIsDoctrina } from '../engine/points';
import { FACTION_LOADERS } from '../data/loaders';
import {
  itemRequiredMark, stripMarkGlyph, isTerminatorArmourName,
  modelRestrictsToTermSubset, modelRestrictsToGravisSubset, isItemMarkBlocked, isItemRequirementsBlocked, isArmyItemGateBlocked,
  isItemTermCompat, isItemGravisCompat, inquisitionLegacyOrdoUnlocks, chamberMilitantOrdo,
  glyphArmourRestriction,
} from '../engine/keywords';
import { legacyItemAllowed } from '../lib/legacyGate';
import { useT } from '../i18n';
import { nm, rl } from '../utils/localName';
import { AbilityTokens, WeaponTypeTip, RuleText } from './AbilityTokens';
import { armoryAccessorCount, championArmoryBuyers, armoryTypeHolders } from '../lib/battleProfile';
import { supportSystemCap, supportSystemsOwned, isSupportSystemGroup } from '../lib/supportSystems';
import { unitHasArmoryAccess } from '../data/armoryAccess';
import { CHAOS_MARKS_GOD } from '../types/keywords';

// "Authority of the Inquisition" (Inquisition Index special rule, ki-inquisition-authority-
// unenforced-01): every model with Armory access may select a single item from any Imperial
// faction's general Armory. Rules-owner clarification 2026-06-22: "Imperial" here = these 6
// factions (Assassins also count per the rule's letter, but have no Armory of their own, so
// there's nothing to browse — omitted from the picker as moot).
const IMPERIAL_AUTHORITY_FACTIONS: { key: string; label: string }[] = [
  { key: 'adeptus_custodes',   label: 'Adeptus Custodes' },
  { key: 'adeptus_mechanicus', label: 'Adeptus Mechanicus' },
  { key: 'adeptus_sororitas',  label: 'Adeptus Sororitas' },
  { key: 'grey_knights',       label: 'Grey Knights' },
  { key: 'imperial_guard',     label: 'Imperial Guard' },
  { key: 'space_marines',      label: 'Space Marines' },
];
// Inquisition archetypes (1.01): "Heretic" - the single item may come from any CHAOS faction
// "instead of from Imperial factions"; "Iconoclast" - from any XENOS faction. Both factions
// lists only name codices that have an Armory of their own to browse.
const CHAOS_AUTHORITY_FACTIONS: { key: string; label: string }[] = [
  { key: 'chaos_space_marines', label: 'Chaos Space Marines' },
  { key: 'chaos_daemons',       label: 'Chaos Daemons' },
];
const XENOS_AUTHORITY_FACTIONS: { key: string; label: string }[] = [
  { key: 'dark_eldar',        label: 'Dark Eldar' },
  { key: 'eldar',             label: 'Eldar' },
  { key: 'genestealer_cults', label: 'Genestealer Cults' },
  { key: 'harlequins',        label: 'Harlequins' },
  { key: 'leagues_of_votann', label: 'Leagues of Votann' },
  { key: 'necrons',           label: 'Necrons' },
  { key: 'orks',              label: 'Orks' },
  { key: 'tau_empire',        label: 'Tau Empire' },
  { key: 'tyranids',          label: 'Tyranids' },
];
const AUTHORITY_SOURCE = 'Authority of the Inquisition';

/**
 * Eldar "Paragon of war" (general armory, p_char-only — ki-eldar-paragon-of-war-partial-stats-01):
 * "...It can chose a single Exarch power." Not scoped to one squad's own Exarch Power list — the
 * full pool, verified identical (same 16 names, same 5pt price) across all 10 Aspect Warrior/
 * Exarch-bearing squads (Dire Avengers, Fire Dragons, Howling Banshees, Shadow Spectres, Striking
 * Scorpions, Shining Spears, Swooping Hawks, Warp Spiders, Crimson Hunter, Dark Reapers).
 */
const ELDAR_EXARCH_POWERS = [
  'Bladestorm', 'Burning heat', 'Crack shot', 'Crushing blows', 'Defensive stance',
  "Dragon's bite", 'Graceful avoidance', 'Heartstrike', 'Lightning attacks', 'Piercing strike',
  'Rapid redeployment', "Reaper's reach", "Scorpion's sting", 'Skyhunter', 'Stand firm',
  'Surprise assault',
];

/** Horus Heresy "Crusade weapon" (ᵀ, +10 pts): the item's own desc names 5 mutually-exclusive
 *  enhancements ("One melee weapon of the model gains one of the following: Chain / Charnabal /
 *  Nocturne masterwork / Phoenix / Solarite...") but was previously just a flat +10 pt buy with no
 *  way to say WHICH one — the model gained nothing (user report 2026-08-24: "no da opcion de
 *  elegir el bono que quieres"). Reuses the same chosenPower picker mechanism as Eldar's "Paragon
 *  of war" below — a fixed named pool is the same shape either way. The desc's own "Every
 *  enhancement in the army must be the same" is not cross-checked (no other army-wide "all X must
 *  match" purchase constraint is enforced anywhere else in this engine either); left as a manual
 *  table-rule for the player, same treatment as every other such army-wide consistency clause. */
const CRUSADE_WEAPON_ENHANCEMENTS = ['Chain', 'Charnabal', 'Nocturne masterwork', 'Phoenix', 'Solarite'];

interface Props {
  item: RosterEntry;
  unit: Unit;
  onClose: () => void;
  filterCategory?: 'veteran' | 'vehicle';
  /** Overrides unit.has_veteran_abilities — used when an archetype grants vet access to a normally ineligible unit. */
  effectiveHasVetAbilities?: boolean;
  /** The unit's effective slot (post archetype/variant remap), as computed by resolveUnitProfile
   *  in UnitCard. Used for the Skirmish "HQ models may not take 'once per army' upgrades" check —
   *  see skirmishHqUniqueBlocked. */
  effectiveSlot?: string;
}

// Collision-proof id (same reasoning as newId in store/army.ts): a reset-on-reload counter would
// clash with armory-item ids from a persisted army, so removeArmoryItem could drop the wrong item.
function selId() {
  return 'arm-' + (globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
}

type ArmoryTab = 'general' | 'hostGeneral' | 'mark' | 'legion' | 'authority' | 'archetypeArmory';
/** Items that buy the right to take ONE item out of another armoury (Red Corsairs Reaver Lord,
 *  Blood Ravens I.O.U) — the item fetched is added as its own selection, tagged borrowedVia. */
const BORROW_GATEWAYS = ['Reaver Lord', 'I.O.U'];
type Section = 'weapons' | 'equipment' | 'daemon_weapons';

function parsePrice(v: number | null | undefined | string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return isNaN(n) ? null : n;
}

/** An armory item whose point cost equals the weapon it enhances (the .ods prices it "Special").
 *  Holy weapon (Sororitas), Relic blade (SM), Cursed blade (CSM), Crescendo (Harlequins). The app
 *  can't compute a weapon-dependent cost, so it treats these as selectable at 0 pts and shows the
 *  price as "Special"; the item's own description states the true cost. */
function isWeaponCostSpecial(desc?: string): boolean {
  // Items whose price is not a number on the sheet because it is decided by something else you
  // pick. Two shapes:
  //  · "...cost ... is the same as for the weapon that it enhances" (Holy weapon / Relic blade /
  //    Cursed blade) and "...cost is the same as the weapon that gets this equipment"
  //    (Harlequins Crescendo) — priced off a weapon.
  //  · Red Corsairs "Reaver Lord": "Select a single item from any Space Marine or Chaos Space
  //    Marine Armory for the stated cost" — priced off the item you choose (CSM 1.03).
  // Without the second case the item has no price, so it renders greyed out and unbuyable, which
  // is worse than showing "Special" and letting the player add the chosen item's cost by hand.
  return !!desc && (
    /cost\b[^.]*\bis the same as\b[^.]*\bweapon\b/i.test(desc) ||
    /\bfor the stated cost\b/i.test(desc) ||
    // Blood Ravens "I.O.U": "Select one weapon or equipment item from the (Legacy) Armory of any
    // other army" — same shape as the Reaver Lord, priced off the item it fetches.
    /\bselect one weapon or equipment item from the \(legacy\) armory of any other army\b/i.test(desc)
  );
}

/**
 * Eldar's general Armory ("Armory" sheet, Eldar ENG.ods) prices character buyers from two
 * separate columns, "POINTS PSYKER"/"POINTS AUTARCH" (e.g. Witchblade is Psyker-only, Aspect
 * armor is Autarch-only) — the parser mapped these onto the generic `p_unit`/`p_char` fields
 * (Psyker→p_unit, Autarch→p_char) since that's all 2 numeric slots the schema had, which means
 * a SQUAD buyer (e.g. a Warlocks unit, is_psyker:true) already prices correctly off `p_unit` by
 * accident — but a lone CHARACTER buyer (Autarch/Farseer/Spiritseer/Wraithseer) needs to pick
 * the column matching ITS OWN role, not always prefer p_char (`cp ?? up`) like every other
 * faction does. Scoped to Eldar only — every other faction's p_unit/p_char keep their normal
 * squad/character meaning.
 *
 * Craftworld/Ynnari sub-armories are a DIFFERENT sheet shape: a single "POINTS CHARACTER"
 * column (parsed into `p_char`, `p_unit` never present at all — no key, not even null) meant
 * for ANY character regardless of role. Blindly preferring `p_unit` for a psyker made every
 * Craftworld/Ynnari item unbuyable to a Farseer/Spiritseer/Wraithseer (Discord: "Psyker
 * characters cannot take Craftworld Armory items"). Distinguished from a genuine
 * psyker-vs-autarch restriction (general Armory's own "-" cells, which the parser stores as an
 * explicit `p_unit: null` / `p_char: null` — a real "not available to this role") by checking
 * key PRESENCE, not just truthiness: `'p_unit' in arm` is false only when the sheet never had
 * that column for this item at all, so falling back to whatever price DOES exist is safe there
 * and only there. Exarch Powers (single "POINTS" column too, same shape) are unaffected either
 * way — they're filtered out of every Eldar character's list entirely, further down.
 */
function resolveEldarCharPrice(arm: ArmoryItem, unit: Unit): number | null {
  const preferred = unit.is_psyker ? arm.p_unit : arm.p_char;
  const fallback = unit.is_psyker ? arm.p_char : arm.p_unit;
  const preferredKey = unit.is_psyker ? 'p_unit' : 'p_char';
  if (preferred == null && !(preferredKey in arm)) return parsePrice(fallback);
  return parsePrice(preferred);
}

// ── Mark restriction helpers ──────────────────────────────────────────────────
// The gating helpers (itemRequiredMark / stripMarkGlyph / isTerminatorArmourName /
// modelRestrictsToTermSubset / isItemMarkBlocked) live in engine/keywords.ts — the single
// keyword-derivation seam. Only the badge styling stays local here.
const MARK_BADGE: Record<string, string> = {
  Slaanesh: 'bg-pink-900/60 text-pink-300 border-pink-700',
  Khorne:   'bg-red-900/60 text-red-300 border-red-700',
  Tzeentch: 'bg-sky-900/60 text-sky-300 border-sky-700',
  Nurgle:   'bg-green-900/60 text-green-300 border-green-700',
};

/**
 * How many copies of an item the unit holds and how many it may hold, looked up by a selection id. Read by the
 * rows in the weapon table and in the card lists so both draw the same [-] n/cap [+] control: a squad where
 * every model has Armory access may buy one copy per model (GH#231: the Nobz player could not tell that a
 * ticked box could be clicked again).
 */
const ArmoryCountsContext = createContext<{
  countOf: (selId: string) => number;
  capOf: (arm: ArmoryItem, selId: string) => number;
  /** Why this item cannot be added to the weapon table right now, in words (null when it can). */
  reasonOf: (arm: ArmoryItem) => string | null;
  /** The weapons this item has already been bought for (a per-weapon purchase may not be repeated on the same gun). */
  targetsTakenOf: (armName: string) => string[];
} | null>(null);

/** Waits for the codex, so everything below runs its hooks in the same order on every render. */
export function ArmoryModal(props: Props) {
  const data = useArmyStore(s => s.data);
  return data ? <ArmoryModalBody {...props} data={data} /> : null;
}

function ArmoryModalBody({ item, unit, onClose, filterCategory, effectiveHasVetAbilities, data }: Props & { data: FactionData }) {
  // Retrieve army store and resolve unit profile
  const { alliedData, alliedFaction, supplementData, legacy, legacy2, alliedLegacy, archetype, alliedArchetype, traitPool, alliedTraitPool, addArmoryItem, removeArmoryItem, setLegacyArmoryLock, army, pointLimit } = useArmyStore();
  const unitProfile = resolveUnitProfile(item, unit, useArmyStore.getState(), data);

  const t = useT();
  const [tab, setTab] = useState<ArmoryTab>('general');
  const [section, setSection] = useState<Section>('weapons');
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  // Weapon picker for daemon-weapon traits: itemName → chosen weapon name
  const [dwTargetWeapon, setDwTargetWeapon] = useState<Record<string, string>>({});
  // Weapon picker for equipment items that target a specific weapon (Chaos artifact, Obsidian blade, etc.)
  const [eqTargetWeapon, setEqTargetWeapon] = useState<Record<string, string>>({});
  // Eldar "Paragon of war" Exarch Power picker (ki-eldar-paragon-of-war-partial-stats-01)
  const [eqExarchPower, setEqExarchPower] = useState<Record<string, string>>({});
  // "Authority of the Inquisition" tab state — which foreign faction is browsed + its lazy-loaded data
  const [authorityFaction, setAuthorityFaction] = useState<string | null>(null);
  const [authorityCache, setAuthorityCache]     = useState<Record<string, FactionData>>({});
  const [authorityLoading, setAuthorityLoading] = useState(false);
  useEffect(() => {
    if (!authorityFaction || authorityCache[authorityFaction]) return;
    setAuthorityLoading(true);
    FACTION_LOADERS[authorityFaction]()
      .then(fd => setAuthorityCache(prev => ({ ...prev, [authorityFaction]: fd })))
      .finally(() => setAuthorityLoading(false));
  }, [authorityFaction, authorityCache]);
  // Archetype-granted cross-faction armory (ki-ig-traitor-guard-archetype-01) — a FIXED foreign
  // faction (no player choice, unlike Authority of the Inquisition), uncapped use. Lazy-loaded
  // once per archetype the same way.
  // An allied detachment that is ITSELF Traitor Guard / Dark Mechanicum gets the same grant from its own archetype (Truesight, 2026-11-29).
  const isAllied = !!item.factionSource;
  const isTrueAllyUnit = !!(alliedFaction && isAlliedEntry(item, alliedFaction));
  const archetypeRuleForArmory = getArchetypeRule(isTrueAllyUnit ? (alliedArchetype ?? '') : archetype);
  /** The foreign armoury is reachable: by the primary army's units, and by a true allied detachment's own units. */
  const foreignArmoryApplies = !isAllied || isTrueAllyUnit;
  const [archetypeArmoryData, setArchetypeArmoryData] = useState<FactionData | null>(null);
  const [archetypeArmoryLoading, setArchetypeArmoryLoading] = useState(false);
  useEffect(() => {
    const fk = archetypeRuleForArmory?.armoryOnlyFaction;
    if (!fk) { setArchetypeArmoryData(null); return; }
    setArchetypeArmoryLoading(true);
    FACTION_LOADERS[fk]()
      .then(fd => setArchetypeArmoryData(fd))
      .finally(() => setArchetypeArmoryLoading(false));
  }, [archetypeRuleForArmory?.armoryOnlyFaction]);
  // For allied units use their own faction's armory data.
  // alliedData = user-selected allied detachment; supplementData = primary faction's
  // supplemental/native-ally factions (Assassins, Inquisition, HH, Daemonkin, etc.).
  // (isAllied / isTrueAllyUnit are declared above, next to the archetype rule they decide.)
  // A genuine, user-picked Allied Detachment — NOT a same-army supplement injection (Horus
  // Heresy via 'Legion'/'Legion (Space Marines)', Legio Titanicus via 'Taghmata', Daemonkin,
  // cult archetypes, etc. all carry their own factionSource without being an "ally" in the
  // rules sense; see resolver.ts's isAlliedDetachmentUnit for the same distinction). Anything
  // that decides ally-DETACHMENT-scoped rules (trait pool, forced mark, mark-purchase/veteran-
  // slot rule, Legacy armory access) must use this, not the bare isAllied above — isAllied
  // itself stays correct for "which faction's raw armory/unit DATA to read" (armoryDataFor and
  // the archetype-armory-tab gates below), since a supplement item still reads foreign data.
  const activeData = withArmoryUnlocks(armoryDataFor(item, data, alliedFaction, alliedData, supplementData), archetypeRuleForArmory);
  // Horus Heresy / Legio Titanicus only: the raw supplement/ally FactionData this item's own
  // armory ultimately comes from, before armoryDataFor merges in marks/legions. Its own
  // `armory_general` (HH's 5 items) stays separate from the host's (Chaos Space Marines'/Space
  // Marines'/Adeptus Mechanicus') — each gets its own tab below (Rigzar, live 2026-08-26: "se
  // tiene que ver como se ve ahi [Scout Squad] no la armeria general mezclada con la de hh" — a
  // native unit already shows its host Armory and an archetype-granted foreign Armory as two
  // clean separate tabs; an HH-sourced unit should look the same, not one flattened list).
  const inheritsHostArmory = isAllied && !!(isTrueAllyUnit ? alliedData?.inherits_parent_armory
    : supplementData[item.factionSource!]?.inherits_parent_armory);
  // Every armory_general this unit can actually buy from, for LOOKUPS (Terminator-armour
  // conflict, veteran-slot counting, Daemon-weapon gateway pool) — not for display, where the
  // host's General stays its own separate "hostGeneral" tab (inheritsHostArmory above). Without
  // both entries here, an item bought from that tab would be invisible to these checks even
  // though it's genuinely in the unit's Armoury.
  const ownArmoryGenerals = inheritsHostArmory
    ? [activeData.armory_general, data.armory_general]
    : [activeData.armory_general];

  // Always read armory from the live store so Unique checks stay current after additions
  const currentArmory = (army.find(e => e.id === item.id) ?? item).armory;

  // "Authority of the Inquisition" — Inquisition-only, capped at 1 item per model regardless
  // of which faction/section it came from.
  // The UNIT's own faction, not the primary army's. Keying off `data` meant that when
  // Inquisition was the ALLIED detachment `data.faction` read the primary faction and the
  // Authority tab never appeared for the Inquisition units entitled to it (GH#124).
  // `activeData` is the data this item's armoury comes from (the sibling gates below use it too).
  const isInquisition = activeData.faction === 'Inquisition';
  // (Imperial Navy 1.1 dropped the single-item pick from the Warrant of Trade: only the Inquisition keeps this tab.)
  // Inquisition 1.4: Heretic and Iconoclast "Does not apply to Legendary Retinue" - a retinue keeps the Imperial list.
  // Adeptus Mechanicus sheet 1.7, archetype "Xenarites": the same single-item pick, from any XENOS faction.
  const unitArchetype = activeData === alliedData ? alliedArchetype : archetype;
  const isXenarite = activeData.faction === 'Adeptus Mechanicus' && unitArchetype === 'Xenarites';
  const hasAuthorityTab = isInquisition || isXenarite;
  const authorityCapReached = currentArmory.some(a => a.source === AUTHORITY_SOURCE);
  const authorityFactions = isXenarite ? XENOS_AUTHORITY_FACTIONS : item.retinue ? IMPERIAL_AUTHORITY_FACTIONS
    : archetype === 'Heretic' ? CHAOS_AUTHORITY_FACTIONS : archetype === 'Iconoclast' ? XENOS_AUTHORITY_FACTIONS : IMPERIAL_AUTHORITY_FACTIONS;

  // Level 1 — once per model: blocked once the squad already holds one copy per model (item.size),
  // unless desc says "Can be taken multiple times". For a true Character (is_character:true) or any
  // single-model entry, item.size is 1 so this still means "can't add the same item twice" as before.
  // For a multi-model squad where every model individually has Armory access (canonical OPTIONS text
  // "All models got access to weapons and gear from the Armory", e.g. Orks Nobz — GitHub #3), each
  // model may carry its own copy, so the cap scales with squad size.
  // For champion-only access (champion_has_armory:true without has_armory_access:true), only 1 model
  // (the sergeant/champion) has access — cap is 1 regardless of squad size. Vehicles always use
  // item.size so vehicle squadrons can equip each vehicle individually (ki-armory-champion-cap-01).
  // "Waaagh! Coast Kustoms" Army Trait (ki-orks-waaaghcoastkustoms-unmodelled-01): "Each Kustom
  // job can be taken one additional time" — raises the per-vehicle cap on the 16 named Kustom Job
  // items by +1. Uses the allied trait pool when this item belongs to an allied Orks detachment.
  const effectiveTraitPool = (isTrueAllyUnit && alliedData) ? alliedTraitPool : traitPool;
  /** How many copies of this item the unit may hold (Infinity when the item says it can be taken multiple times). */
  function copyCap(arm: ArmoryItem, _sec: Section): number {
    if (isMultipleAllowed(arm.desc)) return Infinity;
    // Biomorphs are bought once for the WHOLE unit no matter its size or squadron count (the
    // codex's own "Point costs are paid per unit/model" is about price, never quantity) — never
    // scale the cap by item.size the way an ordinary has_armory_access squad's gear would.
    if (isBiomorph(arm.desc)) return 1;
    // A veteran ability is ONE purchase for the whole unit: the sheet says "Point costs must be paid for every model in the unit and per
    // Wound or Hull point of the model", and liveArmoryPoints() already multiplies by the squadron size. A vehicle squadron used to be
    // allowed one copy per vehicle, which then charged each copy for every vehicle (GH#342).
    if (isVehicle && arm.category === 'veteran') return 1;
    const accessorCount = isVehicle ?
        item.size : 
        (!unitHasArmoryAccess(unit) && unit.armory_model_types?.length) ? 
            armoryTypeHolders(unit, item.modelSizes) : 
            (unitHasArmoryAccess(unit) || (unit.option_groups ?? []).some(g => isSupportSystemGroup(g))) ? 
                armoryAccessorCount(unit, item.size) : 
                championArmoryBuyers(unit, item.modelSizes);
    const cap = (isOrkKustomJob(arm.name) && effectiveTraitPool?.includes('Waaagh! Coast Kustoms'))
      ? accessorCount + 1
      // "Must be purchased separately for each weapon" (Master-crafted weapon, Forgewrought
      // weapon): the cap is one purchase per WEAPON the model can point it at, not one per model.
      // Reported for Imperial Guard - the second purchase was refused although the item's own
      // text invites it. `availableWeapons` is the very list the "apply to" picker offers, so the
      // cap can never allow a purchase the player has nowhere to put.
      : isPerWeaponPurchase(arm.desc)
        ? accessorCount * Math.max(1, availableWeapons.length)
        : accessorCount * multiplesPerModel(arm.desc);
    return cap;
  }
  function oncePerModelBlocked(arm: ArmoryItem, sec: Section): boolean {
    const cap = copyCap(arm, sec);
    if (cap === Infinity) return false;
    const owned = currentArmory.filter(a => a.itemName === arm.name && a.section === sec).length;
    return owned >= cap;
  }
  // Level 2 — Unique: once per army; blocked if any OTHER unit in the army already has it
  /**
   * "Every enhancement is unique per army." Which of an enumerable relic's enhancements are
   * already spoken for, anywhere in the army INCLUDING this unit's other copies -- ten of these
   * relics may be taken multiple times, so the second pick has to know what the first one took
   * (GH#136: it did not, and "+ Add another" simply repeated it).
   */
  function takenEnhancementsFor(arm: ArmoryItem): string[] {
    if (!enhancementsUniquePerArmy(arm.desc)) return [];
    const out: string[] = [];
    for (const e of army) {
      for (const a of e.armory ?? []) {
        if (a.itemName === arm.name && a.chosenPower) out.push(a.chosenPower);
      }
    }
    return out;
  }

  function uniqueArmyBlocked(arm: ArmoryItem, sec: Section): boolean {
    // "Every Kustom job is unique." — the Orks Armory prints that once at the FOOT of the KUSTOM
    // JOBS section rather than on each of the sixteen entries, so `isUniqueItem(arm.desc)` never
    // saw it and the same Kustom job could be bought by every unit in the army.
    if (!isUniqueItem(arm.desc) && !isOrkKustomJob(arm.name)) return false;
    return army.filter(e => e.id !== item.id).some(e => e.armory.some(a => a.itemName === arm.name && a.section === sec));
  }
  // "Can get one Kustom job." — the datasheet line grants exactly one, whatever the unit's size.
  // Without this a Trukk could buy all sixteen, since each is a different item and so never trips
  // the per-item cap. The Waaagh! Coast Kustoms trait raises the per-ITEM cap (above), not this one:
  // it says each job may be taken one additional time across the army, not that a unit gets two.
  function kustomJobSlotFull(arm: ArmoryItem): boolean {
    if (!isOrkKustomJob(arm.name)) return false;
    if (currentArmory.some(a => a.itemName === arm.name)) return false;   // already this one — removal still allowed
    return currentArmory.some(a => isOrkKustomJob(a.itemName));
  }
  // Level 2b — Unwieldy: once per MODEL (Core Rules glossary, ki-unwieldy-permodel-unenforced-01).
  // Blocked if this model's own armory already carries a (different) Unwieldy item.
  function unwieldyModelBlocked(arm: ArmoryItem, sec: Section): boolean {
    if (!isUnwieldyItem(arm.desc)) return false;
    return currentArmory.some(a => {
      if (a.itemName === arm.name && a.section === sec) return false; // same item — oncePerModelBlocked already covers it
      // Falls back to the host's own data when this item came from the "hostGeneral" tab
      // (ownArmoryGenerals doc above) — activeData alone no longer carries the host's items.
      const found = findArmoryItem(activeData, a) ?? (inheritsHostArmory && !!data ? findArmoryItem(data, a) : undefined);
      return !!found && isUnwieldyItem(found.desc);
    });
  }
  // Skirmish's "HQ models may not take 'once per army' upgrades" used to be enforced here, as a
  // ban on Armory "Unique" items for HQ-slot units. That was the wrong half of the rule: the Core
  // Rules name them separately — "'Unique' equipment or 'once per army' upgrades (like for HQ
  // selections)" — so an upgrade is a datasheet option group (`unique_upgrade`, e.g. the Necron
  // Lord's promotion to Overlord), not an Armory item. Banning both here also made Skirmish's
  // other rule, "the army may select one unique item from the Armory", unreachable for the very
  // models that buy relics. The upgrade half now lives in validators.ts; the Armory item half is
  // the army-wide cap of one, also in validators.ts.
  // Level 3 — terminator armor conflict: can't stack two Terminator-type armors
  function isTerminatorArmor(arm: ArmoryItem): boolean {
    return isTerminatorArmourName(arm.name);
  }
  // Mark armories. Normally the unit's own faction supplies them, but an archetype that grants
  // Marks of Chaos to a mark-less faction (IG "Traitor Guard", AdMech "Dark Mechanicum") also
  // grants the granting faction's Mark armories — creator ruling 2026-07-19: "if they can pick a
  // Mark they get its armoury and its psychic powers, because they count as Chaos". Own faction
  // wins whenever it has any, so this only ever fills a genuine gap.
  //
  // MUST stay above allArmorySources(): that function reads markArmories and is called during
  // render by getBoughtArmourKws(). Declaring it further down left it in the temporal dead zone,
  // which threw "Cannot access 'markArmories' before initialization" and blanked the whole
  // Armoury modal for every faction (Discord 2026-07-19).
  const markArmories = Object.keys(activeData.armory_marks).length > 0
    ? activeData.armory_marks
    : (foreignArmoryApplies && archetypeRuleForArmory?.armoryOnlyFaction ? (archetypeArmoryData?.armory_marks ?? {}) : {});

  /** Every armory the unit can currently buy from — own faction plus, when an archetype grants a
   *  foreign one (Traitor Guard → CSM), that faction's sheets too. Name lookups over bought items
   *  must see the foreign sheets or a cross-faction purchase looks like an unknown item. */
  function allArmorySources() {
    return [
      ...ownArmoryGenerals,
      ...Object.values(markArmories),
      ...Object.values(activeData.armory_legions),
      ...(archetypeArmoryData && foreignArmoryApplies && archetypeRuleForArmory?.armoryOnlyFaction
        ? [archetypeArmoryData.armory_general]
        : []),
    ];
  }
  function armorConflict(arm: ArmoryItem): boolean {
    if (!isTerminatorArmor(arm)) return false;
    const allSrcs = allArmorySources();
    return currentArmory.some(sel => {
      if (sel.section !== 'equipment') return false;
      for (const src of allSrcs) {
        const found = (src.equipment as ArmoryItem[]).find(x => x.name === sel.itemName);
        if (found && found.name !== arm.name && isTerminatorArmor(found)) return true;
      }
      return false;
    });
  }
  
  // Collect armour-class keywords from already-bought equipment (for effectiveKeywords).
  function getBoughtArmourKws(): string[] {
    const kw: string[] = [];
    const allSrcs = allArmorySources();
    for (const sel of currentArmory) {
      if (sel.section !== 'equipment') continue;
      for (const src of allSrcs) {
        const found = (src?.equipment ?? []).find((x: ArmoryItem) => x.name === sel.itemName);
        if (found?.armourKeyword) { kw.push(found.armourKeyword); break; }
      }
    }
    return kw;
  }
  // _effectiveKws: single source of truth for all keyword-based gating for armour
  // Combines unit profile keywords (using effectiveKeywords) + bought armour keywords
  // isItemRequirementsBlocked compares in LOWER CASE, and the armour keyword of a bought item is written "Cataphractii": it never matched, so the
  // weapons that need that armour (Manreaper, Twin plague spewer...) stayed closed after buying it (GitHub #292, Chi). A Cataphractii or
  // Tartaros suit also counts as Terminator armour, as it does when the unit wears it from its datasheet (effectiveKeywords).
  const _boughtArmourKws = getBoughtArmourKws()
    .flatMap(k => (isTerminatorArmourName(k) && k.toLowerCase() !== 'terminator') ? [k, 'Terminator'] : [k])
    .map(k => k.toLowerCase());
  const _effectiveKws = [...unitProfile.keywords, ..._boughtArmourKws];

  // "Can not be taken together with other plagues", "Limit one crest per model": see engine/itemFamilies.ts.
  function familyBlocked(arm: ArmoryItem, sec: Section): boolean {
    const family = itemFamily(arm.desc);
    if (!family || !activeData) return false;
    return (boughtFamilies(item, activeData).get(family)?.length ?? 0) >= copyCap(arm, sec);
  }

  // T'au support systems stop at the datasheet's cap ("up to two SUPPORT SYSTEMS from the armory", GH#243).
  function supportCapBlocked(arm: ArmoryItem, sec: Section): boolean {
    if (sec !== 'equipment' || !arm.support_system || !activeData) return false;
    const cap = supportSystemCap(unit, item, activeData, traitPool);
    return cap !== null && supportSystemsOwned(unit, item, activeData) >= cap;
  }

  /**
   * WHY an item can never be bought by THIS unit (as opposed to "not right now"). These used to filter the item OUT of the
   * list, so a player looking for it just saw it missing with no explanation (Rigzar, 2026-10-18: nothing hidden, every
   * item that cannot be bought says why). Items already bought stay out of this so they remain removable.
   */
  function structuralReason(arm: ArmoryItem, sec: Section): string | null {
    if (boughtItemNames.has(arm.name)) return null;
    if (arm.category === 'veteran' || arm.category === 'vehicle') return null;
    if (termRestricted && !isItemTermCompat(arm)) return t('armReasonTerm');
    if (gravisRestricted && !isItemGravisCompat(arm)) return t('armReasonGravis');
    if (glyphArmourGlyph && !arm.name.includes(glyphArmourGlyph)) return t('armReasonGlyph').replace('{g}', glyphArmourGlyph);
    if (isTauPlainInfantry && !arm.name.includes('ᴵ')) return t('armReasonTau');
    if (isVehicle && !unit.is_character && !isOrkKustomJob(arm.name)) return t('armReasonVehicleShop');
    if (sec === 'weapons' && meleeOnlyNoSlowUnwieldy && !isMeleeNoSlowUnwieldy(arm)) return t('armReasonMeleeOnly');
    if (isArmyItemGateBlocked(arm, rosterArmoryItemNames)) return t('armReasonOrdo').replace('{x}', arm.requires_army_item ?? '');
    if (sec === 'equipment' && activeData.faction === 'Eldar' && isChar && ELDAR_EXARCH_POWERS.includes(arm.name)) return t('armReasonExarch');
    return null;
  }

  // Role and "needs another item" gates read from the item text at load time (data/textGates.ts).
  function textRoleBlocked(arm: ArmoryItem): boolean {
    if (!arm.requires_unit_names?.length || boughtItemNames.has(arm.name)) return false;
    return !roleMatches(arm.requires_unit_names, buyerRoleNames(unit, activeVariant?.variant.name));
  }
  function textRoleLabel(arm: ArmoryItem): string {
    return (arm.requires_unit_names ?? []).map(n => n.replace(/\b\w/g, c => c.toUpperCase())).join(' / ');
  }
  function textOwnedBlocked(arm: ArmoryItem): boolean {
    const req = arm.requires_owned_item;
    if (!req || boughtItemNames.has(arm.name)) return false;
    const low = req.toLowerCase();
    if (unit.armourKeyword?.toLowerCase() === low || (unit.equipped_with ?? '').toLowerCase().includes(low)) return false;
    if (ownsOption(unit, item.optionQty as never, req)) return false;
    return !ownsItem(req, currentArmory.map(a => a.itemName));
  }

  // Combined: is adding this item blocked for any reason?
  function isAddBlocked(arm: ArmoryItem, sec: Section): boolean {
    if (structuralReason(arm, sec)) return true;
    if (oncePerModelBlocked(arm, sec)) return true;
    if (familyBlocked(arm, sec)) return true;
    if (supportCapBlocked(arm, sec)) return true;
    if (uniqueArmyBlocked(arm, sec)) return true;
    if (kustomJobSlotFull(arm)) return true;
    if (unwieldyModelBlocked(arm, sec)) return true;
    if (sec === 'equipment' && armorConflict(arm)) return true;
    if (sec === 'equipment' && daemonGatewayConflict(arm)) return true;
    // instanceOf gate: requires_keywords checked against effectiveKeywords (BSData model)
    if (isItemRequirementsBlocked(arm, _effectiveKws)) return true;
    if (textRoleBlocked(arm) || textOwnedBlocked(arm)) return true;
    // For regular (non-veteran/vehicle) equipment: enforce mark restriction and null price
    if (!arm.category) {
      if (isMarkBlocked(arm)) return true;
      if (getItemPts(arm) === null) return true;
    }
    return false;
  }
  /**
   * WHY an item cannot be added, in words. Mirrors isAddBlocked in the same order, so a greyed-out row says what to
   * change instead of just fading (Rigzar, 2026-10-09: the select/deselect system had to be clearer).
   */
  function blockReason(arm: ArmoryItem, sec: Section): string | null {
    const structural = structuralReason(arm, sec);
    if (structural) return structural;
    if (oncePerModelBlocked(arm, sec)) return t('armReasonCap').replace('{n}', String(copyCap(arm, sec)));
    if (familyBlocked(arm, sec)) return t('armReasonFamily').replace('{x}', itemFamily(arm.desc) ?? '');
    if (supportCapBlocked(arm, sec)) return t('armReasonSupport').replace('{n}', String(supportSystemCap(unit, item, activeData!, traitPool) ?? 0));
    if (uniqueArmyBlocked(arm, sec)) return t('armReasonUnique');
    if (kustomJobSlotFull(arm)) return t('armReasonKustom');
    if (unwieldyModelBlocked(arm, sec)) return t('armReasonUnwieldy');
    if (sec === 'equipment' && armorConflict(arm)) return t('armReasonArmour');
    if (sec === 'equipment' && daemonGatewayConflict(arm)) return t('armReasonDaemon');
    if (isItemRequirementsBlocked(arm, _effectiveKws)) {
      // Name who CAN buy it ("Only for Mek") instead of the generic "does not meet its requirements".
      const lacks = !!arm.requires_keywords?.length && !arm.requires_keywords.some(k => _effectiveKws.includes(k.toLowerCase()));
      const lacksAll = !!arm.requires_all_keywords?.some(k => !_effectiveKws.includes(k.toLowerCase()));
      const who = (lacks ? arm.requires_keywords! : lacksAll ? [arm.requires_all_keywords!.join(' ')] : [])
        .map(k => k.replace(/\b\w/g, c => c.toUpperCase()));
      return who.length ? t('armReasonOnly').replace('{kw}', who.join(' / ')) : t('armReasonNeeds');
    }
    if (textRoleBlocked(arm)) return t('armReasonOnly').replace('{kw}', textRoleLabel(arm));
    if (textOwnedBlocked(arm)) return t('armReasonOnly').replace('{kw}', arm.requires_owned_item!);
    if (!arm.category) {
      if (isMarkBlocked(arm)) return t('armReasonMark');
      if (getItemPts(arm) === null) {
        // Name the real cause: the sheet prices most weapons in two columns (unit / character model) and leaves one empty.
        const unitPrice = parsePrice(arm.p_unit), charPrice = parsePrice(arm.p_char);
        // A Biomorph with no Basic Bioform price is for Advanced Bioform units, not for "Character models" (Discord, tick 2026-12-04).
        if (isAdvancedBiomorph(arm.desc) && unitPrice == null) return t('armReasonAdvBioform');
        if (!isChar && charPrice != null && unitPrice == null) return t('armReasonCharOnly');
        if (isChar && unitPrice != null && charPrice == null) return t('armReasonNotChar');
        return t('armReasonNoPrice');
      }
    }
    return null;
  }
  function getSelId(itemName: string, sec: Section): string | undefined {
    return currentArmory.find(a => a.itemName === itemName && a.section === sec)?.id;
  }
  /**
   * HOW MANY copies of this item the unit has bought, not merely whether it has one.
   *
   * The weapon table's control used to be a checkbox: ticked when owned, and a click on a ticked
   * box REMOVED it. So a second copy was unreachable — the click that should have bought it gave
   * back the first (GH#170, GH#171: "only one item is added, and I can't add more", "the ability
   * to add multiple weapons from the armory has been lost"). The store has always appended, so
   * nothing but the control stood in the way.
   */
  function getSelCount(itemName: string, sec: Section): number {
    return currentArmory.filter(a => a.itemName === itemName && a.section === sec).length;
  }
  function removeItem(armId: string) { removeArmoryItem(item.id, armId); }

  // An Ascended Daemon Prince "has all Marks of Chaos" (datasheet), so it reaches all four Mark
  // armouries and every item that wants a particular Mark, exactly like a Black Crusade champion.
  // It had none of that: with no Mark chosen there was no Mark tab at all (reported by Rigzar).
  const ascendedDaemonPrince = unit.option_groups.some((g, gi) =>
    g.variant_link === 'Ascended Daemon Prince'
    && !!(army.find(e => e.id === item.id) ?? item).optionQty?.[gi]?.['__inline']);
  const itemRule = isTrueAllyUnit && !!alliedArchetype ? getArchetypeRule(alliedArchetype) : getArchetypeRule(archetype);
  const effectiveMark = unit.locked_mark ?? itemRule?.forcedMark ?? item.mark;
  // "Has access to gear from the Armory like a Character model" (Sororitas Canoness in Paragon
  // Warsuit, Dogmata on Throne of Condemnation): grants Character-tier armory pricing/items
  // without making is_character true (that would wrongly add the "Character" keyword for
  // joining/sniper-targeting purposes — the .ods scopes this strictly to the Armory).
  // T'au price their Armory by SLOT, not by type: the sheet's columns are "POINTS" / "POINTS HQ" (Ethereal Guard, an HQ that is not a
  // Character, pays the HQ column; the Elites Kroot Shaper, a Character, pays the plain one). Every other faction keys it on Character.
  const isChar = activeData.faction === 'Tau Empire' ? unit.slot === 'HQ' : (unit.is_character || !!unit.armory_as_character);
  const isVehicle = unit.is_vehicle;

  const activeVariant = getActiveVariant(item, unit);

  // CD-specific: Greater Daemons pay from the p_char column ("POINTS GREATER DEMON");
  // all other units (Heralds, Daemon Prince, Soul Grinder) pay from p_unit ("POINTS").
  const isCD = activeData.faction === 'Chaos Daemons';
  // Chaos Mark glyphs (ᴷ Khorne, ᴺ Nurgle, ˢ Slaanesh, ᶻ Tzeentch) in item names are ONLY
  // meaningful for the two factions that actually use Chaos Marks: Chaos Space Marines and Chaos
  // Daemons. Every other faction is mark-less here, so a trailing glyph must never be read as a
  // Mark. This resolves a real collision: Dark Eldar uses ᴷ for its <Kabal> sub-faction (and ᶜᵒ
  // Coven / ᶜᵘ Cult), so "Blasterᴷ" etc. were wrongly tagged/gated as Mark of Khorne. Horus Heresy
  // is likewise mark-less (a trailing ᵀ there is Terminator-compat, not Tzeentch — ki-hh-tcollision-01).
  const MARK_FACTIONS = new Set(['Chaos Space Marines', 'Chaos Daemons']);
  // The "hostGeneral" tab (Horus Heresy/Legio Titanicus only — see inheritsHostArmory) shows the
  // HOST's own items, not the supplement's, so its markless-ness is the host's too: a Legion
  // Tactical Squad's General tab is genuinely Chaos Space Marines gear and must gate on Marks
  // like any native CSM unit, not fall back to Horus Heresy's own mark-less ᵀ-only reading.
  const isMarklessFaction = !MARK_FACTIONS.has(tab === 'hostGeneral' ? data.faction : activeData.faction);
  /** True when the given legion-armory key is the archetype-granted supplement (e.g. Horus Heresy). */
  const legMarkless = (legName: string): boolean =>
    isMarklessFaction || legName === itemRule?.sharedSupplementArmory;
  // Use is_monster as the CD proxy for Greater Daemon (avoids false-positive on Heralds whose
  // Entourage ability text references "Greater Daemon" without the unit being one).
  const isGreaterDaemon = isCD && unit.is_monster;

  /** Returns the correct pts for this unit, or null if the item cannot be purchased ("-"). */
  function getItemPts(arm: ArmoryItem): number | null {
    // "Cost = the same as the weapon it enhances" items (Sororitas Holy weapon, SM Relic blade,
    // CSM Cursed blade, Harlequins Crescendo). The .ods prices these "Special"; the parser dropped
    // that to null, so getItemPts returned null and isAddBlocked greyed them out — a legal upgrade
    // no one could pick (GH#71). The app can't know the enhanced weapon's cost, so it adds 0 and
    // the item's own description states the real cost; the row shows "Special" rather than "+0".
    if (isWeaponCostSpecial(arm.desc)) return 0;
    // Tau "Tactical philosophies" is priced by GAME SIZE ("10p per 500p game size"), a sentence the
    // sheet parser had nowhere to put, so both columns are null. The points engine already charges
    // it (gameSizePrice), but this picker saw no price and greyed it out: no HQ could take it
    // (GH#209). Same function, so the row, the total and the engine cannot disagree.
    const bySize = gameSizePrice(arm.name, pointLimit);
    if (bySize !== null) return bySize;
    const cp = parsePrice(arm.p_char);
    const up = parsePrice(arm.p_unit);
    // Tyranid Advanced Biomorphs: the sheet's two price columns are "Basic Bioform" (p_unit) vs
    // "Adv. Bioform" (p_char) buyer — an axis of the BUYING UNIT's own keyword, not the
    // is_character split every other faction's two-column armoury uses below. Reported on Discord
    // (Unwise): Acid Blood charged a Hormagaunt Brood (Basic Bioform) 5pts/model instead of 1.
    // A null column (e.g. Tusked's p_unit) already means "not for this buyer" via the null-price
    // block in isAddBlocked, so this alone also covers the five items only Advanced Bioforms may
    // take at all — no separate requires_keywords needed for that axis.
    // _effectiveKws is LOWER CASE (effectiveKeywords), so the comparison must be too: with 'Advanced Bioform' it never matched and every buyer,
    // Trygons included, paid the Basic column (Discord, tick 2026-12-04: Acid Blood +1 on a Trygon instead of +5; Tusked shut for everyone).
    if (isAdvancedBiomorph(arm.desc)) return _effectiveKws.includes('advanced bioform') ? cp : up;
    if (isCD) return isGreaterDaemon ? cp : up;
    // Eldar: a lone character buyer (Autarch/Farseer/Spiritseer/Wraithseer) prices off the
    // column matching its own role — see resolveEldarCharPrice. A squad buyer (e.g. Warlocks)
    // still falls through to the generic `up` branch below, which already happens to be correct.
    if (activeData.faction === 'Eldar' && isChar) return resolveEldarCharPrice(arm, unit);
    // Necrons Cryptek: "POINTS CRYPTEK" (p_unit) / "POINTS LORD" (p_char) are mutually exclusive
    // tiers, not a character/squad split — most rows only have ONE of the two columns filled in
    // (Lord-exclusive gear like "War scythe"/"Lord of the Storm" has no Cryptek price at all).
    // "Dynasty Scion: ...has access to Lord equipment in the Armory, instead of Cryptek" means a
    // base Cryptek must price off p_unit only (and Lord-exclusive items become unbuyable, since
    // their p_unit is null), while Dynasty Scion flips to p_char only (ki-necrons-cryptek-
    // dynastyscion-novariant-01). Without this, `isChar` alone (true either way) always preferred
    // p_char, wrongly letting a base Cryptek buy Lord-exclusive gear.
    if (activeData.faction === 'Necrons' && unit.name === 'Cryptek') return activeVariant ? cp : up;
    // GH#52: Other Necron character units (Lord, Royal Warden, Skorpekh Lord, Ancient Destructor
    // Lord) price off the LORD column (p_char) only. Without this guard they fall through to
    // `isChar ? (cp ?? up) : up` below, and the `?? up` fallback lets them buy Cryptek-only items
    // (those with p_char:null, p_unit:set) at the Cryptek price — which is wrong per the ODS.
    if (activeData.faction === 'Necrons' && isChar) return cp;
    // Single-column tables (e.g. "DAEMON WEAPONS": one "POINTS" header, no "POINTS CHARACTER
    // MODELS" split at all) have no `p_unit` key in the data — anyone with access (gated
    // separately, e.g. by already owning the "Daemon weapon" gateway item) pays the one listed
    // price, regardless of is_character. Must check the KEY's presence, not parsePrice's result
    // (parsePrice already collapses null and undefined to the same `null`).
    if (arm.p_unit === undefined && cp != null) return cp;
    // Two-column tables ("POINTS" / "POINTS CHARACTER MODELS"): true Character models
    // (`is_character: true`) use p_char; everyone else uses p_unit ONLY. Confirmed against the
    // canonical .ods itself: a "-" in the unit column (e.g. Cataphractii armor, p_unit: null,
    // p_char: 76) means truly unavailable outside true Characters — NOT a fallback to the
    // Character price for a squad's built-in Champion or promoted variant (Plague Champion,
    // Traitor Sergeant, etc.), even though those have their own Armory access; they aren't
    // Character models, just squad leaders with a personal wargear allowance
    // (ki-armory-pchar-truechar-only-01 — this reverts the v0.66 "Force axe on Traitor Sergeant"
    // decision, which incorrectly treated a squad's character-scoped buyer as equivalent to
    // is_character for this column).
    return isChar ? (cp ?? up) : up;
  }

  /** True when the item requires a mark the unit doesn't have. markless (HH supplement) carries no
   *  marks — a trailing ᵀ is Terminator-compat, never Tzeentch (ki-hh-tcollision-01). */
  function isMarkBlocked(arm: ArmoryItem): boolean {
    // the Black Crusade champion has all four Marks too, so a "Nurgle only" item is open to him (Birdy, Discord 2026-11-19)
    return isItemMarkBlocked(arm, { markless: isMarklessFaction, effectiveMark, allMarks: ascendedDaemonPrince || !!(army.find(e => e.id === item.id) ?? item).blackCrusadeHQ });
  }

  // Faction capability flags — use activeData (allied faction's armory for allied units)
  const hasMark = Object.keys(markArmories).length > 0;
  const hasLegionData = Object.keys(activeData.armory_legions).length > 0;
  // Label for the legacy/legion/clan tab — use the first armory_legions key as the name
  // legionTabLabel kept as fallback reference (unused now that tab only shows when legacy is active)
  // const legionTabLabel = Object.keys(data.armory_legions)[0] ?? 'Legacy';
  // Daemon weapon abilities ("Dark"/"Kai"/"Unstoppable" etc.): the gateway items "Daemon weapon"
  // (pick 1) / "Greater Daemon weapon" (pick 2, mutually exclusive with the first) live in
  // armory_general's equipment list, but the ability pool itself is split across general.json
  // PLUS each mark's own json — the gateway's desc text ("the Daemon weapons section") treats it
  // as one combined pool, so aggregate general + the unit's active mark here rather than making
  // the player hunt across tabs for it.
  function getDaemonWeaponPool(): ArmoryItem[] {
    const sources = [
      ...ownArmoryGenerals,
      ...(ascendedDaemonPrince
        ? CHAOS_MARKS_GOD.flatMap(m => (markArmories[m] ? [markArmories[m]] : []))
        : effectiveMark && markArmories[effectiveMark] ? [markArmories[effectiveMark]] : []),
    ];
    const pool = sources.flatMap(src => src.daemon_weapons as ArmoryItem[]);
    // The Daemon-weapon picker offers only what can actually be taken (it is a choice list, not the armoury table).
    return pool.filter(arm => !structuralReason(arm, 'weapons'));
  }
  const daemonWeaponSelections = currentArmory.filter(a => a.section === 'daemon_weapons');
  /** "Daemon weapon" and "Greater Daemon weapon" can't be combined — each gateway's own desc says so. */
  function daemonGatewayConflict(arm: ArmoryItem): boolean {
    if (arm.name !== 'Daemon weapon' && arm.name !== 'Greater Daemon weapon') return false;
    const other = arm.name === 'Daemon weapon' ? 'Greater Daemon weapon' : 'Daemon weapon';
    return currentArmory.some(a => a.section === 'equipment' && a.itemName === other);
  }

  // Veteran slot tracking for armory items — independent of whether the faction has traits
  const armoryVetEnabled = effectiveHasVetAbilities ?? unit.has_veteran_abilities;
  // Marks count as 1 veteran ability for ALL units — locked-mark units use veteran_max:1 in data instead
  // grantsMarkPurchase is an archetype grant — read the archetype governing THIS item's own
  // detachment (ally rule for a genuine allied-detachment unit only; a same-army supplement
  // item like Horus Heresy/Legio Titanicus stays governed by the primary archetype).
  const hasMarkGroup = unit.option_groups.some(g => g.constraint.type === 'mark') || !!itemRule?.grantsMarkPurchase;
  const hhMarkUsesVet = !!data?.faction.startsWith('Horus Heresy:') && !item.factionSource && !unit.requires_legacy && !!hhMarkFor(effectiveLegacyFor(item, { legacy, legacy2, alliedLegacy, alliedFaction, archetype } as never), data.faction, unit);
  const markUsesVetSlot = (!!(hasMarkGroup && !unit.locked_mark && effectiveMark) || hhMarkUsesVet) && !vetPoolIsDoctrina(unit);
  // Henchman Warband: every specialist sheet grants "one Veteran ability" PER SPECIALIST TYPE
  // present in the unit, not a flat per-unit pool — count distinct model types with count > 0.
  const isHenchmanWarband = unit.name === 'Henchman Warband';
  const henchmanVetSlots = isHenchmanWarband
    ? Object.values(item.modelSizes ?? {}).filter(n => n > 0).length
    : null;
  const armoryVetMax = armoryVetEnabled
    ? (isHenchmanWarband ? (henchmanVetSlots ?? 0) : Math.max(0, (unit.veteran_max ?? 2) - (markUsesVetSlot ? 1 : 0)))
    : null;

  // Abilities already baked into the unit's profile — these don't consume a veteran slot
  const profileAbilityNames: Set<string> = new Set(
    (unit.abilities ?? []).map(a => a.split(':')[0].trim().toLowerCase())
  );

  const veteranItemsUsed = armoryVetMax !== null
    ? item.armory.filter(a => {
        // Abilities already in the unit's profile don't count toward the slot limit
        if (profileAbilityNames.has(a.itemName.toLowerCase())) return false;
        const sources = [
          ...ownArmoryGenerals,
          ...Object.values(markArmories),
          ...Object.values(activeData.armory_legions),
        ];
        for (const src of sources) {
          for (const sec of ['weapons', 'equipment', 'daemon_weapons'] as const) {
            const found = (src[sec] as ArmoryItem[]).find(x => x.name === a.itemName && x.category === 'veteran');
            if (found) return true;
          }
        }
        return false;
      }).length
    : 0;
  const veteranSlotsFull = armoryVetMax !== null && veteranItemsUsed >= armoryVetMax;

  // Wound/HP count for per-wound cost calculation (veteran abilities on vehicles/monsters)
  const baseModel = unit.models.find(m => m.max > 0) ?? unit.models[0];
  const woundCount = isVehicle
    ? (parseInt(String(baseModel?.stats?.HP ?? '1'), 10) || 1)
    : (parseInt(String(baseModel?.stats?.W ?? '1'), 10) || 1);

  // Terminator / Cataphractii armour restriction — fires on the innate armour keyword OR on a
  // dynamically-bought Terminator/Cataphractii armor equipment item (both gate to the ᵀ subset).
  // One model of a squad putting on Terminator armour does not bar the others from the rest of the Armory (GH#269): the gate
  // only applies once EVERY model wears it (one purchase per model), or when the unit is a single model.
  const allEquipment = currentArmory.filter(a => a.section === 'equipment').map(a => a.itemName);
  const boughtArmourNames = allEquipment.filter((n, _i, arr) =>
    (item.size ?? 1) <= 1 || arr.filter(x => x === n).length >= (item.size ?? 1));
  const termRestricted = modelRestrictsToTermSubset(unit, boughtArmourNames);
  // Gravis armour gates to the ᴳ subset, exactly like Terminator gates to ᵀ (SM Armory.html L69:
  // "Models wearing Gravis armor can only receive equipment with ᴳ"). Mutually exclusive with ᵀ.
  const gravisRestricted = modelRestrictsToGravisSubset(unit, boughtArmourNames);
  // Keep already-bought items visible even when non-ᵀ/ᴳ, so they stay removable (the armour item
  // that triggers the gate is itself non-ᵀ/ᴳ and would otherwise vanish from the list).
  const boughtItemNames = new Set(currentArmory.map(a => a.itemName));
  // Veteran Abilities are a wholly separate table on every canonical Armory sheet — laid out AFTER
  // the ᵀ/ᴳ restriction notes, with its own header/columns, and none of its own items ever carry a
  // ᵀ/ᴳ glyph (SM Armory.html: rows 102-103 "Models wearing Gravis/Terminator armor can only
  // receive equipment with ᴳ/ᵀ" sit directly above the WEAPONS/EQUIPMENT tables they gate; row 104
  // "VETERAN ABILITIES" starts a fresh, ungated table right after). The restriction is about
  // wargear bulk/fit, not about tactical doctrines a model already knows — a model in Terminator
  // armor still keeps access to every Veteran Ability. Reported live 2026-08-26: taking Terminator
  // armor as a Lieutenant's veteran pick made the Veteran Abilities picker show "No items in this
  // section" for every OTHER ability, since none of them carry ᵀ.
  function filterTermCompat(armItems: ArmoryItem[]): ArmoryItem[] {
    return armItems; // shown, not removed: structuralReason() says why
  }
  function filterGravisCompat(armItems: ArmoryItem[]): ArmoryItem[] {
    return armItems;
  }

  // Orks "Mega armor" (ᴹ) / Leagues of Votann "Exo-armor" (ᴱ): same shape as ᵀ/ᴳ above, but these
  // two factions never got a structured armour_compat/term_compat field for the glyph — the gate
  // is keyed off the bought item's literal name and a name-suffix glyph check on candidate items
  // (codex_orks/keywords.ts + codex_leagues_of_votann/keywords.ts CAVEAT). Found unenforced during
  // the 2026-06-28 sweep, same family as the Tau ᴵ-glyph fix (GH#18). Same Veteran-Abilities
  // exemption as above applies here too.
  const glyphArmourGlyph = glyphArmourRestriction(activeData.faction, boughtArmourNames);
  function filterGlyphArmourCompat(armItems: ArmoryItem[]): ArmoryItem[] {
    return armItems;
  }

  // Tau Empire ("Armory" sheet): "Infantry models may only use equipment marked with ᴵ" — applies
  // to bare unit_type "Infantry" only (NOT "Jump Pack Infantry"/"Monstrous Infantry", which are the
  // battlesuit pilots the rule doesn't restrict). Production encodes the glyph as a name suffix
  // (e.g. "Shield generatorᴵ") rather than a dedicated field — GH#18: Kroot Shaper (the sole non-HQ
  // Tau character) was getting unfiltered access to the whole general Armory, including battlesuit-
  // only relics like Dawn blade/Onager gauntlet/XV-suit upgrades that make no sense for it.
  const isTauPlainInfantry = activeData.faction === 'Tau Empire' &&
    unit.unit_type.split(',').map(s => s.trim()).includes('Infantry');

  // (Inquisition 1.3 / Imperial Navy 1.1 dropped "Acolyte Specialists can only receive weapons marked with ˢ": no weapon is marked any more, so Acolytes take the whole Armory.)

  // Horus Heresy Palatine Blade Squad ("Armory" sheet): "Every model got access to melee weapons
  // from the Armory. May not select weapons with the 'Slow' or 'Unwieldy' rule." Scoped to the
  // WEAPONS section only (equipment is untouched by this rule) — restricts to melee-type profiles
  // and excludes anything carrying Slow/Unwieldy in its ability text, same "keep already-bought
  // items visible" exception as every other armour/glyph gate above.
  const meleeOnlyNoSlowUnwieldy = unit.armory_melee_only === true;
  function isMeleeNoSlowUnwieldy(arm: ArmoryItem): boolean {
    if (!(arm.type ?? '').toLowerCase().includes('melee')) return false;
    return !/\b(slow|unwieldy)\b/i.test(arm.abilities ?? '');
  }
  function filterMeleeOnlyNoSlowUnwieldy(armItems: ArmoryItem[]): ArmoryItem[] {
    return armItems;
  }

  // Filter items by unit type and category
  function filterByUnitType(armItems: ArmoryItem[]): ArmoryItem[] {
    return armItems.filter(arm => {
      // A row with no price in ANY column is a profile printed for reference (Tau Markerlight / Seeker missile / Krootox fist): it
      // is bought some other way (an equipment item, a unit), so nobody can take it from here. Do not list what cannot be taken
      // (Sedroc, Discord) - unless it is already owned, so it stays removable.
      if (!arm.category && parsePrice(arm.p_unit) == null && parsePrice(arm.p_char) == null && parsePrice(arm.p_veh) == null
        && !isWeaponCostSpecial(arm.desc) && gameSizePrice(arm.name, 1) === null && !boughtItemNames.has(arm.name)) return false;
      if (arm.category === 'vehicle') return isVehicle;
      if (arm.category === 'veteran') {
        if (!armoryVetEnabled) return false;
        // Infiltrator / Vanguard etc. have p_veh:null — not available to vehicles/monsters
        if (arm.flat_price) return true;
        if (isVehicle || unit.is_monster) return arm.p_veh != null;
        return true;
      }
      // A vehicle cannot shop the general WEAPON/EQUIPMENT sections. Checked against every live
      // sheet: 178 vehicle datasheets say "Has access to vehicle equipment from the Armory" and
      // NOT ONE grants general access. The sheets say it structurally too — the general sections
      // are priced "POINTS / POINTS CHARACTER MODELS", with no vehicle column, while VEHICLE
      // UPGRADES has its own. Until now `showArmory` let any vehicle in as long as the faction had
      // regular items anywhere, so a Rhino was offered a power sword.
      //
      // The single exception is an Ork Kustom job: its own section on the sheet, flat-priced
      // rather than per hull point (which is why these are not modelled as veteran items), and
      // Ork vehicle datasheets explicitly say "Can get one Kustom job" — 13 of them do.
      // Character-bodied vehicles keep full access: their relics are priced via p_char.
      return true;
    });
  }

  // Allied units don't have access to the main army's legacy armories
  const twoLegaciesRule = getArchetypeRule(archetype)?.twoLegacies && !getArchetypeRule(archetype)?.legacy2ArmoryOnly;   // Blackshields: the second Legacy is the Armory of one Legion only
  const unitOwnLegacy = twoLegaciesRule ? (item.unitLegacy && [legacy, legacy2, useArmyStore.getState().legacy3].includes(item.unitLegacy) ? item.unitLegacy : legacy) : null;
  const legacyLegionKeys = (unitOwnLegacy ? [unitOwnLegacy] : [legacy, legacy2])
    .filter(Boolean)
    .map(name => data.legacies.find(l => l.name === name)?.armory_key)
    .filter((k): k is string => !!k && k in data.armory_legions);
  // A supplement-granting archetype (e.g. Legion → 'Horus Heresy') exposes its armory to the
  // whole army as a legion tab — gated by access only, no mark. Mirrors a Legacy grant.
  const archetypeArmoryKey = itemRule?.sharedSupplementArmory;
  const grantedArchetypeKeys = archetypeArmoryKey && archetypeArmoryKey in data.armory_legions
    ? [archetypeArmoryKey] : [];
  // Allied units' OWN legacy armory (from the ally's selected alliedLegacy) — separate from the
  // primary's legacyLegionKeys. A same-army supplement unit (Horus Heresy, Legio Titanicus,
  // Daemonkin, ...) is NOT in ally scope (isTrueAllyUnit false), so it falls through to the
  // primary's own legacyLegionKeys/grantedArchetypeKeys below, same as any other primary unit
  // (ki-hh-legacy-armory-ungated-01 — these units were previously always routed here and always
  // got [], losing all Legacy armory access regardless of the primary army's own Legacy).
  const allyLegacyLegionKeys = (isTrueAllyUnit && alliedData)
    ? [alliedLegacy ?? '']
        .filter(Boolean)
        .map(name => alliedData.legacies.find(l => l.name === name)?.armory_key)
        .filter((k): k is string => !!k && k in alliedData.armory_legions)
    : [];
  const activeLegionKeys = isTrueAllyUnit ? allyLegacyLegionKeys : [...legacyLegionKeys, ...grantedArchetypeKeys];
  const hasLegion = activeLegionKeys.length > 0;
  // Eight factions keep every Legacy armoury in ONE file and separate the items with a line in
  // the item's own text ("Alaitoc only.", "Ymyr Conglomerate only."). Nothing enforced it, so
  // picking any Legacy handed you all of them. The mapping comes from each Legacy's own
  // description, and only gates naming one of THIS faction's Legacy armouries are enforced --
  // "Psyker only." and "One use only." are different restrictions and must pass through.
  const legacySource = isTrueAllyUnit && alliedData ? alliedData : data;
  const activeLegacyNames = (isTrueAllyUnit ? [alliedLegacy ?? ''] : [legacy, legacy2]).filter(Boolean) as string[];
  const allowedByLegacy = legacyItemAllowed(legacySource.legacies ?? [], activeLegacyNames);

  // Mixed Warband: when 2 legacy armories are active, each unit may only use ONE.
  // Scoped to the item's OWN detachment — an allied unit reads its ally trait pool + faction data,
  // never the primary army's (a same-faction ally could otherwise inherit the primary's Mixed
  // Warband state, or an allied CSM unit miss its own). Deliberately NOT activeData: for a same-army
  // supplement-injected unit (Legion → Horus Heresy, Taghmata → Legio Titanicus, ...), activeData is
  // the supplement's OWN FactionData (armoryDataFor), which has no traits of its own (HH's `traits`
  // is []) — "Mixed Warband" lives on the PRIMARY army's trait list, same list effectiveTraitPool's
  // names were drawn from. Looking it up in activeData.traits always missed, so isMixedWarband was
  // always false for these units: the "pick one Legacy armory" lock never appeared, and both active
  // Legacies' items rendered together under a tab labelled with only the first Legacy's name — read
  // as "the second Legacy never got added" (Rigzar, live: Legion archetype + Hydra + Warmaster).
  const traitPoolData = (isTrueAllyUnit && alliedData) ? alliedData : data;
  const isMixedWarband = !!twoLegaciesRule || effectiveTraitPool?.some(n =>
    traitPoolData.traits.find(t => t.name === n)?.enables_second_legacy
  );
  const hasTwoLegacies = activeLegionKeys.length >= 2;
  const mixedWarbandActive = isMixedWarband && hasTwoLegacies;

  // The lock for THIS unit (reads from live store entry)
  const liveItem = army.find(e => e.id === item.id) ?? item;
  const unitLegacyLock = liveItem.legacyArmoryLock ?? null;

  // Black Crusade champion: has all 4 marks → show all 4 mark armories
  const isBlackCrusadeChampion = !!(liveItem.blackCrusadeHQ) || ascendedDaemonPrince;

  function getArmory() {
    if (tab === 'mark') {
      if (isBlackCrusadeChampion) return null; // rendered inline as 4 sections
      if (effectiveMark) return markArmories[effectiveMark];
    }
    if (tab === 'legion') return null;
    // See inheritsHostArmory: the host's own General armory, kept as its own tab rather than
    // merged into the supplement's.
    if (tab === 'hostGeneral') return data ? data.armory_general : null;
    // The Veteran Ability picker (filterCategory='veteran') has no tab bar of its own — the whole
    // block above is hidden behind `!filterCategory` — so it can never reach the "hostGeneral" tab
    // a Horus Heresy/Legio Titanicus unit would otherwise need. Its OWN armory_general never
    // carries veteran items (armorySource.ts keeps it deliberately un-merged with the host's, so
    // the two stay separate tabs instead of one mixed list) — only the host codex's General armory
    // has them. Without this, the ★ Veteran button opened on nothing for every such unit (found
    // 2026-08-26 testing Legion Terminator Cataphractii Squad). Safe to merge here specifically:
    // this view already filters down to category 'veteran' rows only, so there is no "mixed list"
    // to avoid the way there is when browsing the full armoury.
    if (filterCategory === 'veteran' && inheritsHostArmory) {
      return {
        ...activeData.armory_general,
        weapons: [...activeData.armory_general.weapons, ...data?.armory_general.weapons ?? []],
        equipment: [...activeData.armory_general.equipment, ...data?.armory_general.equipment ?? []],
      };
    }
    return activeData.armory_general;
  }

  // All weapons available to this unit (built-in + already-selected armory weapons),
  // DEDUPED BY BASE NAME. A weapon with several firing modes is one entry per mode, so the
  // "apply to" dropdown used to list "Plasma cannon (Standard)" and "(Overheating)" as if
  // they were two guns; picking one applied the enhancement to that profile alone and the
  // other stayed unchanged, which read as the item doing nothing (GH#115). The resolver now
  // matches by base name, so storing the base name here is what the engine expects.
  // The weapons the model that is buying carries (a Champion's own loadout, not the whole squad's kit), so
  // "One ranged weapon of the model gains +1 Strength" cannot be pointed at a Flamer the Champion never holds.
  const carriedTargets = armoryWeaponTargets(unit, item, unitProfile);
  const isMeleeTarget = (w: { name: string; type?: string; range?: string }) => /melee/i.test(w.type ?? '') || !w.range || w.range === '-';
  const availableWeapons: string[] = [...new Set([
    ...carriedTargets.map(w => weaponBaseName(w.name)),
    ...item.armory.filter(a => a.section === 'weapons').map(a => weaponBaseName(a.itemName)),
  ])];
  const meleeWeapons: string[] = [...new Set(carriedTargets.filter(isMeleeTarget).map(w => weaponBaseName(w.name)))];
  // Core Rules, Master-crafted: "Can't be used on 'Grenade' type weapons or weapons with the 'Ammo(x)' ability" (TeCrisis, Discord).
  const cannotMc = (w?: { type?: string; abilities?: string }) => !!w && (/grenade/i.test(w.type ?? '') || /\bAmmo\(/i.test(w.abilities ?? ''));
  const notMasterCraftable: string[] = [...new Set([
    ...carriedTargets.filter(cannotMc).map(w => weaponBaseName(w.name)),
    ...item.armory.filter(a => a.section === 'weapons').filter(a => cannotMc(findArmoryItem(data, a) as never)).map(a => weaponBaseName(a.itemName)),
  ])];

  function add(arm: ArmoryItem, src: string, sec: Section, targetWeapon?: string, chosenPower?: string) {
    let pts: number;
    let scaling: 'perWound' | 'perModel' | undefined;
    if (arm.category === 'veteran' && arm.flat_price) {
      // Flat price off the sheet (Knight Households Reputations): no Wound / Hull Point scaling.
      pts = parsePrice(arm.p_unit) ?? 0;
    } else if (arm.category === 'veteran') {
      // Cost is per wound per model, characters included (rule verbatim: "paid for every model in
      // the unit and per Wound or Hull point of the model" — GH#26: this was missed for Character
      // buyers, who paid a flat p_char/p_unit with no Wound scaling; Daemon Prince happened to
      // dodge the bug because is_monster routes it through the vehicle/monster branch instead).
      // Store the BASE rate + scaling flag — liveArmoryPoints() multiplies by the CURRENT
      // size/wounds on every render, so resizing the squad after buying doesn't leave a stale cost.
      if (isVehicle || unit.is_monster) {
        pts = parsePrice(arm.p_veh) ?? 0;
        scaling = 'perWound';
      } else if (isChar) {
        pts = parsePrice(arm.p_char) ?? parsePrice(arm.p_unit) ?? 0;
        scaling = 'perWound';
      } else {
        pts = parsePrice(arm.p_unit) ?? 0;
        scaling = 'perWound';
      }
    } else if (arm.category === 'vehicle') {
      // Flat cost per vehicle (squadron size, no wound scaling)
      pts = parsePrice(arm.p_unit) ?? 0;
      scaling = 'perModel';
    } else {
      pts = getItemPts(arm) ?? 0;
      // Advanced Biomorphs price "per model" — pts stays the flat per-model rate off the sheet,
      // and liveArmoryPoints() multiplies it by the unit's current size on every render (Basic
      // Biomorphs are a flat unit-wide price and get no scaling flag).
      if (isAdvancedBiomorph(arm.desc)) scaling = 'perModel';
      // "The point cost for this equipment is the same as for the weapon that it enhances."
      // (SM Relic blade, Sororitas Holy weapon, CSM Cursed blade, Harlequins Crescendo.) The
      // sheet prices these "Special" and the app charged 0 for them (GH#142). Once the player has
      // named the weapon in the "apply to" picker, that cost IS knowable: it is the same weapon's
      // own Armory price for this buyer, read through getItemPts so every faction's column rules
      // (character/psyker/Cryptek/Greater Daemon...) apply exactly as they would to buying it.
      // A weapon the Armory does not sell still has no price, so the item stays at 0 and the row
      // keeps saying "Special" rather than inventing a number.
      if (pts === 0 && isWeaponCostSpecial(arm.desc) && targetWeapon) {
        const base = weaponBaseName(targetWeapon).toLowerCase();
        const src = (armory?.weapons ?? []) as ArmoryItem[];
        // Armoury rows carry superscript restriction glyphs ("Relic bladeᴳ ᵀ"), which are not
        // part of the weapon's name — strip anything outside plain ASCII before comparing.
        const plain = (x: string) => weaponBaseName(stripMarkGlyph(x)).replace(/[^ -~]/g, '').trim().toLowerCase();
        const match = src.find(w => plain(w.name) === plain(base));
        if (match) pts = getItemPts(match) ?? 0;
      }
    }
    // A per-weapon item may be bought several times, but never twice for the SAME weapon -
    // raising the cap without this would let one gun be master-crafted five times over.
    if (isPerWeaponPurchase(arm.desc) && targetWeapon
      && currentArmory.some(a => a.itemName === arm.name && a.section === sec && a.targetWeapon === targetWeapon)) {
      return;
    }
    addArmoryItem(item.id, {
      id: selId(),
      itemName: arm.name,
      source: src,
      section: sec,
      points: pts,
      scaling,
      isCharacter: isChar,
      targetWeapon: targetWeapon,
      chosenPower: chosenPower,
    });
    setLastAdded(arm.name);
    setTimeout(() => setLastAdded(null), 1500);
  }

  const armory = getArmory();

  /**
   * Red Corsairs "Reaver Lord" — the pool it may reach into, and the single item it has fetched.
   *
   * Pool = every Space Marine armoury (parked as borrow-only by App when the Legacy of the Tyrant
   * is active) plus this army's own Chaos armouries, which is exactly what the sheet allows:
   * "any Space Marine or Chaos Space Marine Armory". Only entries a character can actually be
   * charged for are offered — an item priced "-" for characters cannot be selected, per the
   * Armory's own preamble.
   */
  // `currentArmory`, not `item.armory` — the prop is the snapshot the modal opened with, so
  // reading it would not see the Reaver Lord until the modal was closed and reopened.
  const reaverSel = currentArmory.find(a => BORROW_GATEWAYS.includes(a.itemName));
  const borrowedSel = reaverSel ? currentArmory.find(a => a.borrowedVia === reaverSel.id) : undefined;
  const reaverLordCtx = (() => {
    if (!reaverSel) return undefined;
    const pools: Record<string, ArmoryItem[]> = {};
    const usable = (list?: ArmoryItem[]) =>
      (list ?? []).filter(a => !BORROW_GATEWAYS.includes(a.name) && parsePrice(a.p_char) != null
        // "one WEAPON OR EQUIPMENT item": Tyranid Basic/Special/Advanced Biomorphs are a category
        // of their own (their sheet text says so), the same way Vehicle Equipment is — not offered.
        && !/^\s*(basic|special|advanced) biomorph\b/i.test(a.desc ?? ''));
    const addPool = (label: string, arm?: { weapons?: ArmoryItem[]; equipment?: ArmoryItem[] }) => {
      const items = [...usable(arm?.weapons as ArmoryItem[]), ...usable(arm?.equipment as ArmoryItem[])];
      if (items.length) pools[label] = items;
    };
    addPool(`${data.faction} — General`, data.armory_general);
    for (const [k, v] of Object.entries(data.armory_legions ?? {})) addPool(`${data.faction} — ${k}`, v);
    // The Reaver Lord's sheet text limits the pool to Space Marine and Chaos Space Marine armouries.
    // `borrowable_armories` is a shared parking spot (the Blood Ravens I.O.U parks EVERY codex
    // there), so a stale or foreign pool must never widen it. I.O.U keeps the full pool.
    const reaverOnly = reaverSel.itemName === 'Reaver Lord';
    for (const [k, v] of Object.entries(data.borrowable_armories ?? {})) {
      if (reaverOnly && !/^(Chaos )?Space Marines — /.test(k)) continue;
      addPool(k, v);
    }
    return {
      pools,
      chosen: borrowedSel
        ? { id: borrowedSel.id, itemName: borrowedSel.itemName, source: borrowedSel.source, points: borrowedSel.points }
        : null,
      onChoose: (arm: ArmoryItem, source: string) => {
        const pts = parsePrice(arm.p_char) ?? 0;
        addArmoryItem(item.id, {
          id: selId(),
          itemName: arm.name,
          source: `${reaverSel.itemName} · ${source}`,
          // A borrowed WEAPON has to land in the weapons section or the resolver will not turn it
          // into a profile row; everything else is equipment.
          section: (arm.profiles?.length || arm.range) ? 'weapons' : 'equipment',
          points: pts,
          isCharacter: true,
          borrowedVia: reaverSel.id,
        });
      },
      onClear: (id: string) => removeItem(id),
      // "Requirements like 'Only for psykers' must be met" — the same keyword gate every other
      // purchase goes through — plus the army-wide unique check. Deliberately NOT the full
      // isAddBlocked: its mark test belongs to this codex's own armouries and would wrongly
      // reject a Space Marine item for having no Chaos mark.
      // The Blood Ravens I.O.U is the exception: "If the chosen item has a rule that states that it
      // is 'only for xy', this rule may be ignored", so its pool skips the requirement gate.
      isTakenElsewhere: (arm: ArmoryItem) =>
        uniqueArmyBlocked(arm, 'equipment')
        || (reaverOnly && isItemRequirementsBlocked(arm, _effectiveKws)),
    };
  })();

  // Flattened item names across the WHOLE roster — backs the army-wide gate (requires_army_item):
  // e.g. picking "Ordo Xenos" on any Inquisitor unlocks Ordo Xenos equipment for every model.
  // Plus any "Ordo X" names unlocked by the selected Army Customisation Legacy (Inquisition),
  // or by the "Chamber Militant" archetype's fixed Ordo Legacy-equivalent unlock.
  const chamberMilitantOrdoName = chamberMilitantOrdo(data.faction, archetype);
  const rosterArmoryItemNames = [
    ...army.flatMap(e => e.armory.map(a => a.itemName)),
    ...inquisitionLegacyOrdoUnlocks(legacy),
    // Allied Inquisition uses its OWN Army Customisation Legacy (alliedLegacy), not the primary
    // army's — so its Ordo Hereticus/Malleus/Xenos wargear (Purified weapon etc.) is unlocked from
    // there. Without this, an allied Inquisition never saw any Ordo-gated armory item (reported:
    // IG + Inquisition ally, "Purified weapon not selectable"). Only Inquisition units carry
    // Ordo-gated items, so adding these army-wide names is harmless to the primary faction.
    ...inquisitionLegacyOrdoUnlocks(alliedLegacy),
    ...(chamberMilitantOrdoName ? inquisitionLegacyOrdoUnlocks(chamberMilitantOrdoName) : []),
  ];

  const isWeaponsOnly = unit.armory_weapons_only === true;
  const isGearOnly = unit.armory_gear_only === true;

  function getItems(sec: Section): ArmoryItem[] {
    if (!armory) return [];
    if (sec === 'equipment' && isWeaponsOnly) return [];
    if (sec === 'weapons' && isGearOnly) return [];
    let list = filterByUnitType(filterGlyphArmourCompat(filterGravisCompat(filterTermCompat(armory[sec] as ArmoryItem[]))));
    // Eldar: the 16 Exarch Powers sit in the general armoury as individual +5pt equipment rows so
    // an Aspect squad's Exarch can buy one directly. Their p_char is null (= "not for Character
    // models"), but Eldar psyker characters (Farseer/Spiritseer/Wraithseer) price the general
    // armoury off the p_unit/"POINTS PSYKER" column (resolveEldarCharPrice), which collides with
    // the Exarch pool's p_unit:5 and wrongly exposed all 16 to them (reported for Farseer). A
    // character only ever gains an Exarch Power via the "Paragon of war" item (its own picker), so
    // hide the raw power rows from any Eldar character.
    if (sec === 'weapons') list = filterMeleeOnlyNoSlowUnwieldy(list);
    return list;
  }

  // Split equipment into groups
  function splitEquipment(items: ArmoryItem[]) {
    return {
      regular: items.filter(a => !a.category),
      veteran: items.filter(a => a.category === 'veteran'),
      vehicle: items.filter(a => a.category === 'vehicle'),
    };
  }

  // A WEAPONS/EQUIPMENT sub-tab is pointless when the ACTIVE armoury tab has no items in that
  // section — e.g. the Eldar Craftworld Armory is relics-only (no weapons), and some mark/archetype
  // armouries are one-sided too. Compute what the current tab actually offers, then hide the empty
  // sub-tab and open on the non-empty one. Generic across every faction and every armoury tab.
  // Reported for the Eldar Autarch opening the Craftworld tab on an empty WEAPONS section.
  const filterArmoryList = (list: ArmoryItem[] | undefined): ArmoryItem[] =>
    filterByUnitType(filterGlyphArmourCompat(filterGravisCompat(filterTermCompat((list ?? []) as ArmoryItem[]))));
  const legionSources = tab === 'legion'
    ? Object.entries(activeData.armory_legions)
        .filter(([k]) => activeLegionKeys.includes(k))
        .map(([, v]) => v)
    : [];
  function activeTabSectionItems(sec: Section): ArmoryItem[] {
    let list: ArmoryItem[];
    if (tab === 'general') list = filterArmoryList(activeData.armory_general[sec] as ArmoryItem[]);
    else if (tab === 'mark') {
      list = isBlackCrusadeChampion
        ? CHAOS_MARKS_GOD.flatMap(m => filterArmoryList(markArmories[m]?.[sec] as ArmoryItem[]))
        : effectiveMark ? filterArmoryList(markArmories[effectiveMark]?.[sec] as ArmoryItem[]) : [];
    }
    else if (tab === 'legion') list = legionSources.flatMap(s => filterArmoryList((s[sec] as ArmoryItem[])?.filter(allowedByLegacy)));
    else if (tab === 'archetypeArmory') list = filterArmoryList(archetypeArmoryData?.armory_general?.[sec] as ArmoryItem[]);
    else return [];
    return sec === 'weapons' ? filterMeleeOnlyNoSlowUnwieldy(list) : list;
  }
  // Only the section-tabbed armoury tabs participate (the 'authority' tab renders its own content).
  const sectionTabbed = tab === 'general' || tab === 'mark' || tab === 'legion' || tab === 'archetypeArmory';
  const wpnCount = sectionTabbed ? activeTabSectionItems('weapons').length : 1;
  const eqpCount = sectionTabbed ? activeTabSectionItems('equipment').length : 1;
  const hideWeaponsTab = wpnCount === 0 && eqpCount > 0;
  const hideEquipmentTab = eqpCount === 0 && wpnCount > 0;

  // When opened via a category button, always show the equipment section filtered to that category.
  // For weapons-only units, always force the weapons section regardless of state.
  const effectiveSection: Section = filterCategory ? 'equipment'
    : isWeaponsOnly ? 'weapons'
    : isGearOnly ? 'equipment'
    : hideWeaponsTab ? 'equipment'
    : hideEquipmentTab ? 'weapons'
    : section;

  const equipItems = getItems('equipment');
  const { regular: regularEquip, veteran: veteranEquip, vehicle: vehicleEquip } = splitEquipment(equipItems);

  // Imperial Guard "Traitor Guard": "Models with access to the Armory can also access the Chaos
  // Space Marine Armory." A vehicle's access IS to vehicle equipment, so it must reach the CSM
  // vehicle upgrades — and it could not: the foreign armoury lives on its own tab, and the tab bar
  // is hidden in the vehicle panel (which opens with filterCategory="vehicle"). Reported on Discord
  // by Stu, 2026-08-16; not a recent regression. The foreign items are appended to the vehicle list
  // here rather than by opening the tab bar, because that panel is deliberately a single list.
  const foreignVehicleEquip: ArmoryItem[] = (foreignArmoryApplies && archetypeRuleForArmory?.armoryOnlyFaction && isVehicle
    ? ((archetypeArmoryData?.armory_general.equipment ?? []) as ArmoryItem[]).filter(a => a.category === 'vehicle')
    : []
  );
  // Same shape, same cause, different armoury: a vehicle carrying a Mark could never reach its
  // Mark's VEHICLE UPGRADES. The vehicle panel opens with filterCategory="vehicle" and hides the
  // tab bar, so the "mark" tab — where a Chaos Predator's Mirror plate and Warpflame gargoyles
  // live — had no way of being opened (GH#148). Appended to the single vehicle list for the same
  // reason the foreign items are.
  const markVehicleEquip: ArmoryItem[] = (isVehicle
    ? (isBlackCrusadeChampion
        ? CHAOS_MARKS_GOD.flatMap(m => (markArmories[m]?.equipment ?? []) as ArmoryItem[])
        : effectiveMark ? ((markArmories[effectiveMark]?.equipment ?? []) as ArmoryItem[]) : [])
      .filter(a => a.category === 'vehicle')
    : []
  );
  // Third armoury with the same fault: a vehicle's VEHICLE UPGRADES from the army's LEGACY armoury
  // (Black Templars' Blessed hull, Blood Angels' Overcharged engine, Dark Angels' Teleport homing
  // beacon, Death Watch's Auspex array, Space Wolves' Blizzard shield). They live on the "legion"
  // tab, the vehicle panel hides the tab bar, and nothing appended them (Discord, R'shar and
  // DemonGyro, 2026-12-05: "legacy armories aren't working for vehicles"). Same filters as the tab
  // itself, and a Mixed Warband lock still limits it to the chosen armoury.
  const legionVehicleSource = new Map<string, string>();
  const legionVehicleEquip: ArmoryItem[] = (isVehicle && filterCategory === 'vehicle')
    ? Object.entries(activeData.armory_legions)
        .filter(([k]) => (mixedWarbandActive && unitLegacyLock) ? k === unitLegacyLock : activeLegionKeys.includes(k))
        .flatMap(([k, leg]) => filterArmoryList(((leg.equipment ?? []) as ArmoryItem[]).filter(a => a.category === 'vehicle').filter(allowedByLegacy))
          .map(a => { if (!legionVehicleSource.has(a.name)) legionVehicleSource.set(a.name, k); return a; }))
    : [];
  const foreignVehicleNames = new Set(foreignVehicleEquip.map(a => a.name));
  const foreignSourceLabel = `${isTrueAllyUnit ? alliedArchetype : archetype} — ${archetypeArmoryData?.faction ?? ''} Armoury`;
  const vehicleEquipMarked = markVehicleEquip.length
    ? [...vehicleEquip, ...markVehicleEquip.filter(a => !vehicleEquip.some(v => v.name === a.name))]
    : vehicleEquip;
  const vehicleEquipBase = legionVehicleEquip.length
    ? [...vehicleEquipMarked, ...legionVehicleEquip.filter(a => !vehicleEquipMarked.some(v => v.name === a.name))]
    : vehicleEquipMarked;
  const vehicleEquipAll = foreignVehicleEquip.length
    ? [...vehicleEquipBase, ...foreignVehicleEquip.filter(a => !vehicleEquipBase.some(v => v.name === a.name))]
    : vehicleEquipBase;

  const countsCtx = {
    countOf: (selId: string) => {
      const sel = currentArmory.find(a => a.id === selId);
      return sel ? currentArmory.filter(a => a.itemName === sel.itemName && a.section === sel.section).length : 0;
    },
    capOf: (arm: ArmoryItem, selId: string) => {
      const sel = currentArmory.find(a => a.id === selId);
      return sel ? copyCap(arm, sel.section as Section) : 1;
    },
    reasonOf: (arm: ArmoryItem) => (isAddBlocked(arm, 'weapons') ? blockReason(arm, 'weapons') : null),
    targetsTakenOf: (armName: string) => currentArmory.filter(a => a.itemName === armName && a.targetWeapon).map(a => a.targetWeapon as string),
  };

  // "You carry": every bought item once, with its copies, its price and a way to take it off, at the top of the
  // modal, so removing something never means finding it again in a long table.
  const carried: { key: string; name: string; ids: string[]; pts: number }[] = [];
  for (const a of currentArmory) {
    const key = `${a.section}::${a.itemName}`;
    let g = carried.find(c => c.key === key);
    if (!g) { g = { key, name: a.itemName, ids: [], pts: 0 }; carried.push(g); }
    g.ids.push(a.id);
    g.pts += liveArmoryPoints(a, army.find(e => e.id === item.id) ?? item, unit, pointLimit);
  }
  const carriedTotal = carried.reduce((n, c) => n + c.pts, 0);

  return (
    <ArmoryCountsContext.Provider value={countsCtx}>
    <div
      className="fixed inset-0 bg-black/80 flex items-start justify-center z-50 p-6 overflow-y-auto"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-zinc-900 border-2 border-amber-800 w-full max-w-2xl flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex justify-between items-center px-4 py-3 bg-zinc-800 border-b border-amber-800">
          <h3 className="text-amber-400 uppercase tracking-widest text-sm">
            {filterCategory === 'veteran'
              ? `${usesReputations(data.faction) ? t('reputationsLabel') : t('veteranAbilities')} — ${nm(unit.name)}`
              : filterCategory === 'vehicle'
                ? `${t('armoryTitleVehicle')} — ${nm(unit.name)}`
                : `${t('armourySuffix')} — ${nm(unit.name)}`
            }
          </h3>
          <button onClick={onClose} className="text-zinc-400 hover:text-white text-xl">✕</button>
        </div>

        {carried.length > 0 && (
          <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-700 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-widest text-amber-600 mr-1">{t('armCarryTitle')}</span>
            {carried.map(c => (
              <span key={c.key} className="inline-flex items-center gap-1 border border-zinc-600 bg-zinc-800 pl-2 text-[11px] text-zinc-200">
                {nm(stripMarkGlyph(c.name))}{c.ids.length > 1 ? ` ×${c.ids.length}` : ''}
                <span className="text-amber-500">{c.pts >= 0 ? '+' : ''}{c.pts}</span>
                <button type="button" onClick={() => removeItem(c.ids[c.ids.length - 1])} title={t('armRemoveOne')} aria-label={t('armRemoveOne')}
                  className="w-5 h-5 text-zinc-400 hover:bg-red-900/60 hover:text-red-200">✕</button>
              </span>
            ))}
            <span className="ml-auto flex items-center gap-2">
              {armoryVetMax !== null && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${veteranSlotsFull ? 'bg-red-900/40 border-red-700 text-red-400' : 'bg-amber-900/30 border-amber-700 text-amber-400'}`}>
                  {usesReputations(data.faction) ? t('reputationsLabel') : t('veteranAbilities')} {veteranItemsUsed}/{armoryVetMax}
                </span>
              )}
              <span className="text-[11px] font-bold text-amber-400">{carriedTotal >= 0 ? '+' : ''}{carriedTotal} pts</span>
              <button type="button" onClick={() => carried.forEach(c => c.ids.forEach(removeItem))}
                className="text-[10px] px-2 py-0.5 border uppercase tracking-wide bg-red-900/40 border-red-800 text-red-300 hover:bg-red-800/60">{t('armClearAll')}</button>
            </span>
          </div>
        )}

        {/* Armory tabs — hidden when opened via a category button (veteran/vehicle) */}
        {!filterCategory && <div className="flex border-b border-zinc-700">
          {/* General tab — always shown. For a same-army supplement injection (Legion → Horus
              Heresy, Taghmata → Legio Titanicus, Daemonkin, ...) or a directly-added Horus Heresy/
              Legio Titanicus Allied Detachment, "General" IS that supplement's own small armory
              (armoryDataFor swaps activeData to it), so it must say so — a Legion Breacher/Tactical
              Squad's own Armory showed a plain "GENERAL" tab with Horus Heresy items silently
              inside it and no tab anywhere saying "Horus Heresy", while a native CSM unit gets an
              explicit separate "Horus Heresy Legiones Astartes Armoury" tab for the exact same
              content — the inconsistency read as "the Horus Heresy armory doesn't show up"
              (Discord, Rigzar). A genuine full-codex Allied Detachment (Chaos Daemons, Inquisition,
              ...) keeps the plain "General" label — that unit's own codex identity is already clear
              from the rest of the UI. The host's OWN General armory (Chaos Space Marines' etc.) is
              a separate "hostGeneral" tab below, not merged into this one — see inheritsHostArmory. */}
          {(['general'] as ArmoryTab[]).map(tabKey => (
            <button
              key={tabKey}
              onClick={() => setTab(tabKey)}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === tabKey
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {isAllied && (!isTrueAllyUnit || inheritsHostArmory) ? `${activeData.faction} ${t('armourySuffix')}` : t('generalLabel')}
            </button>
          ))}
          {/* Host General tab — Horus Heresy/Legio Titanicus units only. The host codex's own basic
              Armory (Chaos Space Marines', Space Marines', Adeptus Mechanicus'), kept as its own
              tab instead of merged into the supplement's General tab above (see armorySource.ts's
              withParentArmory doc comment for the 2026-08-26 history). */}
          {inheritsHostArmory && (
            <button
              onClick={() => setTab('hostGeneral')}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === 'hostGeneral'
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {t('generalLabel')}
            </button>
          )}
          {/* Mark tab — shown when unit has a mark WITH data in armory_marks, OR when it's the BC champion */}
          {(isBlackCrusadeChampion || (hasMark && effectiveMark && markArmories[effectiveMark])) && (
            <button
              onClick={() => setTab('mark')}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === 'mark'
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {isBlackCrusadeChampion ? t('allMarksLabel') : `${effectiveMark} ${t('armourySuffix')}`}
            </button>
          )}
          {/* Legion/Clan tab — only shown when a legacy that grants armory access is active */}
          {hasLegionData && hasLegion && (
            <button
              onClick={() => setTab('legion')}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === 'legion'
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {activeLegionKeys.join(' / ')} {t('armourySuffix')}
            </button>
          )}
          {/* Authority of the Inquisition tab — Inquisition only */}
          {hasAuthorityTab && (
            <button
              onClick={() => setTab('authority')}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === 'authority'
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {t(isXenarite ? 'xenariteTabLabel' : 'authorityTabLabel')}
            </button>
          )}
          {/* Archetype-granted cross-faction armory — e.g. IG Traitor Guard → Chaos Space Marines.
              The archetype that governs THIS unit: the primary's for the army's own units, the ally's own for a true allied
              detachment. A supplement unit (Horus Heresy, Daemonkin...) rides on the primary and gets no tab of its own. */}
          {foreignArmoryApplies && itemRule?.armoryOnlyFaction && (
            <button
              onClick={() => setTab('archetypeArmory')}
              className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                ${tab === 'archetypeArmory'
                  ? 'border-amber-600 text-amber-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {archetypeArmoryData?.faction ?? '…'} {t('armourySuffix')}
            </button>
          )}
        </div>}

        {/* Terminator / Cataphractii armour restriction */}
        {termRestricted && (
          <div className="px-4 py-1.5 bg-amber-900/30 border-b border-amber-800 text-[10px] text-amber-400">
            {t('termArmourNotice')}
          </div>
        )}

        {/* Section tabs — hidden when opened via a specific category button */}
        {!filterCategory && (
          <div className="flex gap-1 p-2 bg-zinc-800 border-b border-zinc-700">
            {(['weapons','equipment'] as Section[]).filter(s => !(s === 'equipment' && isWeaponsOnly) && !(s === 'weapons' && isGearOnly) && !(s === 'weapons' && hideWeaponsTab) && !(s === 'equipment' && hideEquipmentTab)).map(s => (
              <button
                key={s}
                onClick={() => setSection(s)}
                className={`px-3 py-1 text-[11px] uppercase border transition-colors
                  ${effectiveSection === s
                    ? 'bg-amber-800 border-amber-600 text-white'
                    : 'bg-zinc-900 border-zinc-600 text-zinc-400 hover:text-amber-400'
                  }`}
              >
                {s === 'weapons' ? t('weaponsLabel') : t('equipment')}
              </button>
            ))}
          </div>
        )}

        {/* Items */}
        <div className="overflow-y-auto flex-1 p-3 space-y-1">
          {tab === 'mark' && isBlackCrusadeChampion ? (
            /* BC champion — show all 4 mark armories */
            <div className="space-y-2">
              <div className="px-2 py-1.5 bg-amber-900/20 border border-amber-800 text-[10px] text-amber-400 uppercase tracking-wide">
                {ascendedDaemonPrince ? t('ascendedAllMarksBanner') : t('bcChampionBanner')}
              </div>
              {CHAOS_MARKS_GOD.map(markName => {
                const markArm = markArmories[markName];
                if (!markArm) return null;
                const markItems = filterByUnitType(filterGlyphArmourCompat(filterGravisCompat(filterTermCompat(markArm[effectiveSection] as ArmoryItem[]))));
                const markEq = effectiveSection === 'equipment' ? splitEquipment(markItems) : null;
                return (
                  <div key={markName}>
                    <div className="text-[11px] text-amber-700 uppercase tracking-widest mb-1 mt-2">{markName} {t('armourySuffix')}</div>
                    {markEq ? (
                      <EquipmentGroups
                        regular={markEq.regular} veteran={markEq.veteran} vehicle={markEq.vehicle}
                        isChar={isChar} isVehicle={isVehicle} isMonster={unit.is_monster}
                        unitSize={item.size} unitWounds={woundCount}
                        profileAbilityNames={profileAbilityNames}
                        armoryVetMax={armoryVetMax} veteranItemsUsed={veteranItemsUsed} veteranSlotsFull={veteranSlotsFull}
                        filterCategory={filterCategory}
                        vetHeading={usesReputations(data.faction) ? t('reputationsLabel') : undefined}
                        lastAdded={lastAdded}
                        takenEnhancements={takenEnhancementsFor} isUniqueSelected={arm => isAddBlocked(arm, 'equipment')} reasonFor={arm => blockReason(arm, 'equipment')}
                        getSelId={name => getSelId(name, 'equipment')}
                        onRemove={removeItem}
                        onAdd={arm => {
                          if (isAddBlocked(arm, 'equipment')) return;
                          const tw = requiresWeaponTarget(arm.desc) ? (eqTargetWeapon[arm.name] || undefined) : undefined;
                          const cp = (arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || isEnumerableWeaponChoice(arm.desc)) ? (eqExarchPower[arm.name] || undefined) : undefined;
                          add(arm, `${markName} Armoury`, effectiveSection, tw, cp);
                        }}
                        availableWeapons={availableWeapons}
                        meleeWeapons={meleeWeapons}
                        notMasterCraftable={notMasterCraftable}
                        eqTargetWeapon={eqTargetWeapon}
                        onSetEqTargetWeapon={(n, w) => setEqTargetWeapon(prev => ({ ...prev, [n]: w }))}
                        eqExarchPower={eqExarchPower}
                        onSetEqExarchPower={(n, p) => setEqExarchPower(prev => ({ ...prev, [n]: p }))}
                      />
                    ) : markItems.length === 0 ? (
                      <div className="text-zinc-500 italic text-sm text-center py-2">{t('noItemsInSection')}</div>
                    ) : effectiveSection === 'weapons' ? (
                      <ArmoryWeaponTable
                        items={markItems} justAddedName={lastAdded ?? undefined}
                        isBlocked={arm => isAddBlocked(arm, effectiveSection)}
                        getPts={getItemPts}
                        getSelId={name => getSelId(name, effectiveSection)}
                        getCount={name => getSelCount(name, effectiveSection)}
                        onRemove={removeItem}
                        onAdd={arm => add(arm, `${markName} Armoury`, effectiveSection)}
                      />
                    ) : markItems.map((arm, i) => (
                          <ArmoryItemRow
                            key={i} arm={arm} isChar={isChar}
                            justAdded={lastAdded === arm.name}
                            disabled={isAddBlocked(arm, effectiveSection)}
                            reason={isAddBlocked(arm, effectiveSection) ? blockReason(arm, effectiveSection) : null}
                            selectedArmoryId={getSelId(arm.name, effectiveSection)}
                            ptsOverride={getItemPts(arm)}
                            onRemove={removeItem}
                            onAdd={() => !isAddBlocked(arm, effectiveSection) && add(arm, `${markName} Armoury`, effectiveSection)}
                          />
                        ))}
                  </div>
                );
              })}
            </div>
          ) : tab === 'legion' ? (
            activeLegionKeys.length === 0 ? (
              <div className="text-zinc-500 italic text-sm text-center py-8">
                {t('noActiveLegacy')}
              </div>
            ) : mixedWarbandActive && !unitLegacyLock ? (
              /* Mixed Warband: unit hasn't chosen a legacy armory yet */
              <div className="space-y-3 py-4 px-2">
                <div className="px-2 py-2 bg-amber-900/20 border border-amber-800 text-[11px] text-amber-400 space-y-1">
                  <div className="font-semibold uppercase tracking-wide">{t('mixedWarbandTitle')}</div>
                  <div className="text-zinc-400">{t('mixedWarbandBodyPart1')} <em>{t('mixedWarbandBodyEm')}</em> {t('mixedWarbandBodyPart2')}</div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {activeLegionKeys.map(lk => (
                    <button
                      key={lk}
                      onClick={() => setLegacyArmoryLock(item.id, lk)}
                      className="flex-1 px-4 py-3 bg-zinc-800 border border-zinc-600 text-zinc-200 hover:border-amber-600 hover:text-amber-300 uppercase tracking-wide text-[11px] transition-colors"
                    >
                      {lk}
                    </button>
                  ))}
                </div>
              </div>
            ) : Object.entries(activeData.armory_legions)
              .filter(([legName]) => {
                // If Mixed Warband is active and a lock is set, only show the locked armory
                if (mixedWarbandActive && unitLegacyLock) return legName === unitLegacyLock;
                return activeLegionKeys.includes(legName);
              })
              .map(([legName, leg]) => {
                const legItems = filterByUnitType(filterGlyphArmourCompat(filterGravisCompat(filterTermCompat(leg[effectiveSection] as ArmoryItem[]))));
                const legEq = effectiveSection === 'equipment' ? splitEquipment(legItems) : null;
                return (
                  <div key={legName}>
                    <div className="flex items-center justify-between mb-1 mt-2">
                      <div className="text-[11px] text-amber-700 uppercase tracking-widest">{legName}</div>
                      {mixedWarbandActive && unitLegacyLock && (
                        <button
                          onClick={() => setLegacyArmoryLock(item.id, null)}
                          className="text-[10px] text-red-400 hover:text-red-300 border border-red-800 px-1.5 py-0.5 uppercase tracking-wide transition-colors"
                          title={t('changeArmoryTooltip')}
                        >
                          {t('changeArmoryButton')}
                        </button>
                      )}
                    </div>
                    {legEq ? (
                      <EquipmentGroups
                        regular={legEq.regular} veteran={legEq.veteran} vehicle={legEq.vehicle}
                        isChar={isChar} isVehicle={isVehicle} isMonster={unit.is_monster}
                        unitSize={item.size} unitWounds={woundCount}
                        profileAbilityNames={profileAbilityNames}
                        armoryVetMax={armoryVetMax} veteranItemsUsed={veteranItemsUsed} veteranSlotsFull={veteranSlotsFull}
                        filterCategory={filterCategory}
                        vetHeading={usesReputations(data.faction) ? t('reputationsLabel') : undefined}
                        lastAdded={lastAdded}
                        markless={legMarkless(legName)}
                        takenEnhancements={takenEnhancementsFor} isUniqueSelected={arm => isAddBlocked(arm, 'equipment')} reasonFor={arm => blockReason(arm, 'equipment')}
                        getSelId={name => getSelId(name, 'equipment')}
                        onRemove={removeItem}
                        onAdd={arm => {
                          if (isAddBlocked(arm, 'equipment')) return;
                          const tw = requiresWeaponTarget(arm.desc) ? (eqTargetWeapon[arm.name] || undefined) : undefined;
                          // Heavenfall blade (Dark Angels legion armoury) is an enumerable-choice
                          // item like Relic of the Chapter, just living in a legion-specific file
                          // instead of general.json — needs the same chosenPower plumbing.
                          const cp = (arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || isEnumerableWeaponChoice(arm.desc)) ? (eqExarchPower[arm.name] || undefined) : undefined;
                          add(arm, legName, effectiveSection, tw, cp);
                        }}
                        availableWeapons={availableWeapons}
                        meleeWeapons={meleeWeapons}
                        notMasterCraftable={notMasterCraftable}
                        eqTargetWeapon={eqTargetWeapon}
                        onSetEqTargetWeapon={(n, w) => setEqTargetWeapon(prev => ({ ...prev, [n]: w }))}
                        eqExarchPower={eqExarchPower}
                        onSetEqExarchPower={(n, p) => setEqExarchPower(prev => ({ ...prev, [n]: p }))}
                        reaverLord={reaverLordCtx}
                      />
                    ) : legItems.length === 0 ? (
                      <div className="text-zinc-500 italic text-sm text-center py-4">{t('noItemsInSection')}</div>
                    ) : effectiveSection === 'weapons' ? (
                      <ArmoryWeaponTable
                        items={legItems} markless={legMarkless(legName)} justAddedName={lastAdded ?? undefined}
                        isBlocked={arm => isAddBlocked(arm, effectiveSection)}
                        getPts={getItemPts}
                        getSelId={name => getSelId(name, effectiveSection)}
                        getCount={name => getSelCount(name, effectiveSection)}
                        onRemove={removeItem}
                        onAdd={arm => add(arm, legName, effectiveSection)}
                      />
                    ) : legItems.map((arm, i) => (
                          <ArmoryItemRow
                            key={i} arm={arm} isChar={isChar} markless={legMarkless(legName)}
                            justAdded={lastAdded === arm.name}
                            disabled={isAddBlocked(arm, effectiveSection)}
                            reason={isAddBlocked(arm, effectiveSection) ? blockReason(arm, effectiveSection) : null}
                            selectedArmoryId={getSelId(arm.name, effectiveSection)}
                            ptsOverride={getItemPts(arm)}
                            onRemove={removeItem}
                            onAdd={() => !isAddBlocked(arm, effectiveSection) && add(arm, legName, effectiveSection)}
                          />
                        ))}
                  </div>
                );
              })
          ) : tab === 'authority' ? (
            <div className="space-y-2">
              <div className="px-2 py-1.5 bg-amber-900/20 border border-amber-800 text-[10px] text-amber-400">
                {t(isXenarite ? 'xenariteIntro' : 'authorityIntro')}
              </div>
              {authorityCapReached && (
                <div className="px-2 py-1.5 bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-400">
                  {t('authorityCapNotice')}
                </div>
              )}
              {!authorityFaction ? (
                <div className="flex flex-wrap gap-2 py-2">
                  {authorityFactions.map(f => (
                    <button
                      key={f.key}
                      onClick={() => setAuthorityFaction(f.key)}
                      className="px-3 py-2 bg-zinc-800 border border-zinc-600 text-zinc-200 hover:border-amber-600 hover:text-amber-300 text-[11px] uppercase tracking-wide transition-colors"
                    >
                      {nm(f.label)}
                    </button>
                  ))}
                </div>
              ) : authorityLoading || !authorityCache[authorityFaction] ? (
                <div className="text-zinc-500 italic text-sm text-center py-8">
                  {t('loadingPrefix')} {nm(authorityFactions.find(f => f.key === authorityFaction)?.label ?? '')}…
                </div>
              ) : (() => {
                const fd = authorityCache[authorityFaction];
                const foreignWeapons = (fd.armory_general.weapons ?? []) as ArmoryItem[];
                const foreignEquipAll = ((fd.armory_general.equipment ?? []) as ArmoryItem[]).filter(a => !a.category);
                const foreignEq = splitEquipment(foreignEquipAll);
                // Same fix as the archetypeArmory tab just above: respect the WEAPONS/EQUIPMENT
                // sub-tab instead of always showing both, and route equipment through
                // EquipmentGroups so a named-choice item picked up via Authority of the
                // Inquisition also gets its picker (Crusade weapon, Paragon of war, etc).
                return (
                  <div className="space-y-3">
                    <button
                      onClick={() => setAuthorityFaction(null)}
                      className="text-[10px] text-amber-500 hover:text-amber-300 uppercase tracking-wide"
                    >
                      {t('chooseDifferentFaction')}
                    </button>
                    {effectiveSection === 'equipment' ? (
                      <EquipmentGroups
                        regular={foreignEq.regular} veteran={foreignEq.veteran} vehicle={foreignEq.vehicle}
                        isChar={isChar} isVehicle={isVehicle} isMonster={unit.is_monster}
                        unitSize={item.size} unitWounds={woundCount}
                        profileAbilityNames={profileAbilityNames}
                        armoryVetMax={armoryVetMax} veteranItemsUsed={veteranItemsUsed} veteranSlotsFull={veteranSlotsFull}
                        filterCategory={filterCategory}
                        vetHeading={usesReputations(data.faction) ? t('reputationsLabel') : undefined}
                        lastAdded={lastAdded}
                        markless
                        getPts={getItemPts}
                        takenEnhancements={takenEnhancementsFor} isUniqueSelected={() => authorityCapReached} reasonFor={() => t('armReasonAuthority')}
                        getSelId={name => getSelId(name, 'equipment')}
                        onRemove={removeItem}
                        onAdd={arm => {
                          if (authorityCapReached) return;
                          const tw = requiresWeaponTarget(arm.desc) ? (eqTargetWeapon[arm.name] || undefined) : undefined;
                          const cp = (arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || isEnumerableWeaponChoice(arm.desc)) ? (eqExarchPower[arm.name] || undefined) : undefined;
                          add(arm, AUTHORITY_SOURCE, 'equipment', tw, cp);
                        }}
                        availableWeapons={availableWeapons}
                        meleeWeapons={meleeWeapons}
                        notMasterCraftable={notMasterCraftable}
                        eqTargetWeapon={eqTargetWeapon}
                        onSetEqTargetWeapon={(n, w) => setEqTargetWeapon(prev => ({ ...prev, [n]: w }))}
                        eqExarchPower={eqExarchPower}
                        onSetEqExarchPower={(n, p) => setEqExarchPower(prev => ({ ...prev, [n]: p }))}
                      />
                    ) : foreignWeapons.length === 0 ? (
                      <div className="text-zinc-500 italic text-sm text-center py-2">{t('noItemsInSection')}</div>
                    ) : (
                      <ArmoryWeaponTable
                        items={foreignWeapons} justAddedName={lastAdded ?? undefined}
                        isBlocked={() => authorityCapReached}
                        reasonOverride={() => (authorityCapReached ? t('armReasonAuthority') : null)}
                        getPts={getItemPts}
                        getSelId={name => getSelId(name, 'weapons')}
                        getCount={name => getSelCount(name, 'weapons')}
                        onRemove={removeItem}
                        onAdd={arm => add(arm, AUTHORITY_SOURCE, 'weapons')}
                      />
                    )}
                  </div>
                );
              })()}
            </div>
          ) : tab === 'archetypeArmory' ? (
            <div className="space-y-3">
              <div className="px-2 py-1.5 bg-amber-900/20 border border-amber-800 text-[10px] text-amber-400">
                {t('archetypeArmoryIntroPart1')} {archetypeArmoryData?.faction ?? 'allied faction'} {t('armourySuffix')}.
              </div>
              {archetypeArmoryLoading || !archetypeArmoryData ? (
                <div className="text-zinc-500 italic text-sm text-center py-8">
                  {t('loadingPrefix')} {archetypeArmoryData?.faction ?? 'faction'} {t('armourySuffix')}…
                </div>
              ) : (() => {
                const foreignWeapons = (archetypeArmoryData.armory_general.weapons ?? []) as ArmoryItem[];
                const foreignEquipAll = ((archetypeArmoryData.armory_general.equipment ?? []) as ArmoryItem[]).filter(a => !a.category);
                const foreignEq = splitEquipment(foreignEquipAll);
                // Daemon-weapon ability pool from the FOREIGN armory. IG "Traitor Guard" / AdMech
                // "Dark Mechanicum" buy the CSM "Daemon weapon" gateway on THIS tab, so the picker
                // has to live here too — getDaemonWeaponPool() reads activeData, which is the
                // unit's own faction and carries no daemon_weapons at all. Same combined-pool rule
                // as the native CSM tab: general + the unit's active mark.
                // The GOD's daemon weapons are a separate grant and not every archetype has it.
                // Traitor Guard does ("Models with access to the Armory and a Mark of a God can
                // also access the god specific Armory"); Dark Mechanicum's entry grants the Chaos
                // Space Marine Armory and stops there, so it gets the general list only.
                const foreignDaemonPool = [
                  ...((archetypeArmoryData.armory_general.daemon_weapons ?? []) as ArmoryItem[]),
                  ...(itemRule?.grantsMarkArmory && effectiveMark && archetypeArmoryData.armory_marks?.[effectiveMark]
                    ? ((archetypeArmoryData.armory_marks[effectiveMark].daemon_weapons ?? []) as ArmoryItem[])
                    : []),
                ];
                const foreignSrcLabel = `${isTrueAllyUnit ? alliedArchetype : archetype} — ${archetypeArmoryData.faction} Armoury`;
                // Respect the WEAPONS/EQUIPMENT sub-tab like every other armoury source does —
                // this used to render both sections stacked regardless of which sub-tab was
                // active (Discord: "en la app se ven todos los items da igual cual [tab]").
                // Equipment routes through EquipmentGroups so named-choice items (e.g. "Crusade
                // weapon") get their enhancement picker here too — previously only the native
                // General/Mark/Legion tabs did, so a HH unit reached via the Legion archetype
                // (i.e. through THIS tab) could never actually pick Crusade weapon's bonus.
                if (effectiveSection === 'equipment') {
                  return (
                    <EquipmentGroups
                      regular={foreignEq.regular} veteran={foreignEq.veteran} vehicle={foreignEq.vehicle}
                      isChar={isChar} isVehicle={isVehicle} isMonster={unit.is_monster}
                      unitSize={item.size} unitWounds={woundCount}
                      profileAbilityNames={profileAbilityNames}
                      armoryVetMax={armoryVetMax} veteranItemsUsed={veteranItemsUsed} veteranSlotsFull={veteranSlotsFull}
                      filterCategory={filterCategory}
                      lastAdded={lastAdded}
                      markless
                      getPts={getItemPts}
                      takenEnhancements={takenEnhancementsFor} isUniqueSelected={arm => isAddBlocked(arm, 'equipment')} reasonFor={arm => blockReason(arm, 'equipment')}
                      getSelId={name => getSelId(name, 'equipment')}
                      onRemove={removeItem}
                      onAdd={arm => {
                        if (isAddBlocked(arm, 'equipment')) return;
                        const tw = requiresWeaponTarget(arm.desc) ? (eqTargetWeapon[arm.name] || undefined) : undefined;
                        const cp = (arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || isEnumerableWeaponChoice(arm.desc)) ? (eqExarchPower[arm.name] || undefined) : undefined;
                        add(arm, foreignSrcLabel, 'equipment', tw, cp);
                      }}
                      availableWeapons={availableWeapons}
                      meleeWeapons={meleeWeapons}
                        notMasterCraftable={notMasterCraftable}
                      eqTargetWeapon={eqTargetWeapon}
                      onSetEqTargetWeapon={(n, w) => setEqTargetWeapon(prev => ({ ...prev, [n]: w }))}
                      eqExarchPower={eqExarchPower}
                      onSetEqExarchPower={(n, p) => setEqExarchPower(prev => ({ ...prev, [n]: p }))}
                      // "Daemon weapon" and "Greater Daemon weapon" are EQUIPMENT rows in the
                      // codex, so the picker that chooses the abilities they unlock belongs here.
                      // Without this prop the item could be bought on this tab and nothing ever
                      // asked which ability it granted — reported for Traitor Guard and Dark
                      // Mechanicum, which reach the CSM Armory only through this tab.
                      daemonWeapon={{
                        pool: foreignDaemonPool,
                        selections: daemonWeaponSelections,
                        dwTargetWeapon,
                        onSetTargetWeapon: (n, w) => setDwTargetWeapon(prev => ({ ...prev, [n]: w })),
                        isTakenElsewhere: arm => uniqueArmyBlocked(arm, 'daemon_weapons'),
                        onAdd: (arm, tw) => add(arm, foreignSrcLabel, 'daemon_weapons', tw),
                        onRemove: removeItem,
                      }}
                    />
                  );
                }
                return foreignWeapons.length === 0
                  ? <div className="text-zinc-500 italic text-sm text-center py-2">{t('noItemsInSection')}</div>
                  : (
                    <ArmoryWeaponTable
                      items={foreignWeapons} justAddedName={lastAdded ?? undefined}
                      isBlocked={() => false}
                      getPts={getItemPts}
                      getSelId={name => getSelId(name, 'weapons')}
                        getCount={name => getSelCount(name, 'weapons')}
                      onRemove={removeItem}
                      onAdd={arm => add(arm, foreignSrcLabel, 'weapons')}
                    />
                  );
              })()}
            </div>
          ) : effectiveSection === 'equipment' ? (
            <EquipmentGroups
              regular={regularEquip} veteran={veteranEquip} vehicle={vehicleEquipAll}
              isChar={isChar} isVehicle={isVehicle} isMonster={unit.is_monster}
              unitSize={item.size} unitWounds={woundCount}
              profileAbilityNames={profileAbilityNames}
              armoryVetMax={armoryVetMax} veteranItemsUsed={veteranItemsUsed} veteranSlotsFull={veteranSlotsFull}
              filterCategory={filterCategory}
              lastAdded={lastAdded}
              markless={isMarklessFaction}
              getPts={getItemPts}
              takenEnhancements={takenEnhancementsFor} isUniqueSelected={arm => isAddBlocked(arm, 'equipment')} reasonFor={arm => blockReason(arm, 'equipment')}
              getSelId={name => getSelId(name, 'equipment')}
              onRemove={removeItem}
              onAdd={arm => {
                if (isAddBlocked(arm, 'equipment')) return;
                const tw = requiresWeaponTarget(arm.desc) ? (eqTargetWeapon[arm.name] || undefined) : undefined;
                const cp = (arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || isEnumerableWeaponChoice(arm.desc)) ? (eqExarchPower[arm.name] || undefined) : undefined;
                // A CSM vehicle upgrade reached through Traitor Guard is credited to that armoury,
                // not to the unit's own "General" — the source is what the roster shows and what
                // the legacy-armoury lock reads.
                const src = foreignVehicleNames.has(arm.name) ? foreignSourceLabel
                  : (filterCategory === 'vehicle' && legionVehicleSource.has(arm.name) && !markVehicleEquip.some(m => m.name === arm.name) && !vehicleEquip.some(v => v.name === arm.name)) ? legionVehicleSource.get(arm.name)!
                  : tab === 'mark' ? `${effectiveMark} Armoury` : 'General';
                add(arm, src, effectiveSection, tw, cp);
              }}
              availableWeapons={availableWeapons}
              meleeWeapons={meleeWeapons}
                        notMasterCraftable={notMasterCraftable}
              eqTargetWeapon={eqTargetWeapon}
              onSetEqTargetWeapon={(name, w) => setEqTargetWeapon(prev => ({ ...prev, [name]: w }))}
              eqExarchPower={eqExarchPower}
              onSetEqExarchPower={(name, p) => setEqExarchPower(prev => ({ ...prev, [name]: p }))}
              daemonWeapon={{
                pool: getDaemonWeaponPool(),
                selections: daemonWeaponSelections,
                dwTargetWeapon,
                onSetTargetWeapon: (n, w) => setDwTargetWeapon(prev => ({ ...prev, [n]: w })),
                isTakenElsewhere: arm => uniqueArmyBlocked(arm, 'daemon_weapons'),
                onAdd: (arm, tw) => add(arm, tab === 'mark' ? `${effectiveMark} Armoury` : 'General', 'daemon_weapons', tw),
                onRemove: removeItem,
              }}
            />
          ) : (
            (() => {
              const items = getItems(effectiveSection);
              if (items.length === 0) return <div className="text-zinc-500 italic text-sm text-center py-8">{t('noItemsInSection')}</div>;
              const armSource = tab === 'mark' ? `${effectiveMark} Armoury` : 'General';
              return effectiveSection === 'weapons' ? (
                <ArmoryWeaponTable
                  items={items} markless={isMarklessFaction}
                  justAddedName={lastAdded ?? undefined}
                  isBlocked={arm => isAddBlocked(arm, effectiveSection)}
                  getPts={getItemPts}
                  getSelId={name => getSelId(name, effectiveSection)}
                        getCount={name => getSelCount(name, effectiveSection)}
                  onRemove={removeItem}
                  onAdd={arm => add(arm, armSource, effectiveSection)}
                />
              ) : items.map((arm, i) => (
                  <ArmoryItemRow
                    key={i} arm={arm} isChar={isChar} markless={isMarklessFaction}
                    justAdded={lastAdded === arm.name}
                    disabled={isAddBlocked(arm, effectiveSection)}
                            reason={isAddBlocked(arm, effectiveSection) ? blockReason(arm, effectiveSection) : null}
                    selectedArmoryId={getSelId(arm.name, effectiveSection)}
                    ptsOverride={getItemPts(arm)}
                    onRemove={removeItem}
                    onAdd={() => !isAddBlocked(arm, effectiveSection) && add(arm, armSource, effectiveSection)}
                  />
                ));
            })()
          )}
        </div>

        <div className="px-4 py-3 border-t border-zinc-700 flex justify-end bg-zinc-800">
          <button onClick={onClose} className="px-4 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-200 text-sm hover:bg-zinc-600 uppercase tracking-wide">
            {t('close')}
          </button>
        </div>
      </div>
    </div>
    </ArmoryCountsContext.Provider>
  );
}

// ── Equipment groups renderer ────────────────────────────────────────────────

interface EquipGroupsProps {
  regular: ArmoryItem[];
  veteran: ArmoryItem[];
  vehicle: ArmoryItem[];
  isChar: boolean;
  isVehicle: boolean;
  isMonster: boolean;
  unitSize: number;
  unitWounds: number;
  profileAbilityNames: Set<string>;
  armoryVetMax: number | null;
  veteranItemsUsed: number;
  veteranSlotsFull: boolean;
  filterCategory?: 'veteran' | 'vehicle';
  /** Heading of the veteran group when the faction names it differently (Knight Households: Reputations). */
  vetHeading?: string;
  lastAdded: string | null;
  /** When true, the items come from a mark-less armory (the Horus Heresy supplement): a
   * trailing ᵀ means Terminator-compat (term_compat), NOT Mark of Tzeentch, so no mark gating
   * or mark badge must be derived from the item name. See ki-hh-tcollision-01. */
  markless?: boolean;
  /** Computes the correct price for this unit type (handles CD Greater Daemon vs regular). */
  getPts?: (arm: ArmoryItem) => number | null;
  isUniqueSelected?: (arm: ArmoryItem) => boolean;
  /** Why `isUniqueSelected` is true for an item, in words. */
  reasonFor?: (arm: ArmoryItem) => string | null;
  /** Enhancements of this relic already spoken for anywhere in the army ("Every enhancement is
   *  unique per army") -- the picker disables those. */
  takenEnhancements?: (arm: ArmoryItem) => string[];
  getSelId?: (name: string) => string | undefined;
  onRemove?: (id: string) => void;
  onAdd: (arm: ArmoryItem) => void;
  /** Weapons available on this unit — used for the weapon-target picker */
  availableWeapons?: string[];
  /** The melee ones among `availableWeapons`, so a "melee weapon" item is only offered those. */
  meleeWeapons?: string[];
  notMasterCraftable?: string[];
  /** Current weapon target selections for equipment that requires a target */
  eqTargetWeapon?: Record<string, string>;
  onSetEqTargetWeapon?: (itemName: string, weaponName: string) => void;
  /** Eldar "Paragon of war" — chosen Exarch Power, keyed by item name */
  eqExarchPower?: Record<string, string>;
  onSetEqExarchPower?: (itemName: string, powerName: string) => void;
  /** Inline "Daemon weapon"/"Greater Daemon weapon" ability picker — only passed by the one
   *  EquipmentGroups call site whose armory source can actually contain those gateway items
   *  (CSM's General/Mark tab); the row-name check below is a no-op everywhere else. */
  daemonWeapon?: {
    pool: ArmoryItem[];
    selections: { id: string; itemName: string; targetWeapon?: string }[];
    dwTargetWeapon: Record<string, string>;
    onSetTargetWeapon: (itemName: string, weaponName: string) => void;
    isTakenElsewhere: (arm: ArmoryItem) => boolean;
    onAdd: (arm: ArmoryItem, targetWeapon?: string) => void;
    onRemove: (id: string) => void;
  };
  /** Inline cross-armoury picker for the Red Corsairs "Reaver Lord" — see ReaverLordPicker. */
  reaverLord?: {
    pools: Record<string, ArmoryItem[]>;
    chosen: { id: string; itemName: string; source: string; points: number } | null;
    onChoose: (arm: ArmoryItem, source: string) => void;
    onClear: (id: string) => void;
    isTakenElsewhere: (arm: ArmoryItem) => boolean;
  };
}

function EquipmentGroups({
  regular, veteran, vehicle,
  isChar, isVehicle, isMonster,
  unitSize, unitWounds,
  profileAbilityNames,
  armoryVetMax, veteranItemsUsed, veteranSlotsFull,
  filterCategory,
  vetHeading,
  lastAdded,
  markless = false,
  getPts,
  isUniqueSelected,
  reasonFor,
  takenEnhancements,
  getSelId, onRemove,
  onAdd,
  daemonWeapon,
  reaverLord,
  availableWeapons = [],
  meleeWeapons = [],
  notMasterCraftable = [],
  eqTargetWeapon = {},
  onSetEqTargetWeapon,
  eqExarchPower = {},
  onSetEqExarchPower,
}: EquipGroupsProps) {
  const t = useT();
  const countsCtx = useContext(ArmoryCountsContext);
  // Build a per-model/per-wound price label for veteran abilities
  function vetPriceLabel(arm: ArmoryItem): string {
    if (arm.flat_price) return `+${parsePrice(arm.p_unit) ?? 0} pts`;
    if (isVehicle || isMonster) {
      const vp = parsePrice(arm.p_veh);
      if (vp == null) return '—';
      const total = vp * unitWounds * unitSize;
      return `+${total} pts (${vp}${t('perWoundSuffix')})`;
    }
    if (isChar) {
      const cp = parsePrice(arm.p_char) ?? parsePrice(arm.p_unit);
      return cp != null ? `+${cp * unitWounds * unitSize} pts (${cp}${t('perWoundSuffix')})` : '—';
    }
    const up = parsePrice(arm.p_unit);
    return up != null ? `+${up * unitWounds * unitSize} pts (${up}${t('perWoundSuffix')})` : '—';
  }

  function vehPriceLabel(arm: ArmoryItem): string {
    const p = parsePrice(arm.p_unit);
    return p != null ? `+${p * (isVehicle ? 1 : unitSize)} pts` : '—';
  }
  // Regular equipment only in full armory; veteran/vehicle only via their dedicated buttons
  const showRegular = !filterCategory && regular.length > 0;
  const showVeteran = filterCategory === 'veteran' && veteran.length > 0;
  const showVehicle = filterCategory === 'vehicle' && vehicle.length > 0 && isVehicle;

  const hasAnything = showRegular || showVeteran || showVehicle;
  // Vehicle-category items (camo net, bulldozer blade, etc.) never show in this general list —
  // some factions (Imperial Guard) have NO uncategorized equipment at all, so this view would
  // otherwise be a dead end ("No items in this section") for a vehicle that actually has plenty
  // of wargear available behind the dedicated "Vehicle equipment" button.
  const pointToVehicleButton = !filterCategory && isVehicle && vehicle.length > 0;
  if (!hasAnything) {
    return (
      <div className="text-zinc-500 italic text-sm text-center py-8 space-y-2">
        <div>{t('noItemsInSection')}</div>
        {pointToVehicleButton && (
          <div className="text-blue-300 text-[11px] not-italic">
            {t('vehicleWargearHintA')}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {pointToVehicleButton && (
        <div className="px-2 py-1.5 bg-blue-900/20 border border-blue-800 text-[10px] text-blue-300">
          {t('vehicleWargearHintB')}
        </div>
      )}
      {/* Regular equipment — hidden when opened via category button */}
      {showRegular && (
        <div className="space-y-1">
          {regular.map((arm, i) => {
            const uniqueSel = isUniqueSelected ? isUniqueSelected(arm) : false;
            const needsTarget = requiresWeaponTarget(arm.desc) && availableWeapons.length > 0;
            const chosenTarget = eqTargetWeapon[arm.name] ?? '';
            // ~18 relics ("gains one of the following: +6" Range / +1 Strength / -1 AP / +1 AT")
            // need a second picker alongside the weapon-target one — reuses the SAME named-choice
            // mechanism already built for Crusade weapon/Paragon of war (a fixed pool, read from
            // the item's own desc text via parseEnumerableWeaponChoices instead of a hardcoded
            // list, since not every item offers all 4 — Heavenfall blade excludes Range).
            const enumOptions = isEnumerableWeaponChoice(arm.desc) ? parseEnumerableWeaponChoices(arm.desc ?? null) : [];
            // Orders of the Hekatonystika (Horus Heresy): the item's own text lists six NAMED orders and says "only one": the same picker, with the names read from the text.
            const namedChoices = (enumOptions.length === 0 && arm.name !== 'Crusade weapon' && arm.name !== 'Paragon of war') ? parseNamedChoices(arm.desc) : [];
            const needsPower = arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || enumOptions.length > 0 || namedChoices.length > 0;
            const chosenPower = eqExarchPower[arm.name] ?? '';
            // "Must be purchased for each weapon separately": the picker stays open after the first purchase so the
            // next weapon can be chosen, and a weapon that already has it cannot be picked again.
            const perWeapon = isPerWeaponPurchase(arm.desc);
            const takenTargets = perWeapon ? (countsCtx?.targetsTakenOf(arm.name) ?? []) : [];
            // Eldar 1.13: "Paragon of war ... must chose two Exarch powers". The two names travel together in `chosenPower` ("A + B").
            const isParagon = arm.name === 'Paragon of war';
            const powersChosen = chosenPower.split(' + ').filter(Boolean);
            const canAdd = !uniqueSel && (!needsTarget || (chosenTarget !== '' && !takenTargets.includes(chosenTarget))) && (!needsPower || chosenPower !== '') && (!isParagon || powersChosen.length === 2);
            return (
              <div key={i}>
                <ArmoryItemRow
                  arm={arm} isChar={isChar} markless={markless}
                  justAdded={lastAdded === arm.name}
                  disabled={!canAdd}
                  reason={uniqueSel ? (reasonFor?.(arm) ?? null)
                    : (needsTarget && chosenTarget === '') ? t('armReasonPickWeapon')
                    : (needsPower && (chosenPower === '' || (isParagon && powersChosen.length < 2))) ? t('armReasonPickEnh') : null}
                  selectedArmoryId={getSelId ? getSelId(arm.name) : undefined}
                  ptsOverride={getPts ? getPts(arm) : undefined}
                  onRemove={onRemove}
                  onAdd={() => canAdd && onAdd(arm)}
                />
                {/* Weapon target picker — shown when item needs to target a specific weapon */}
                {needsTarget && !uniqueSel && (!getSelId?.(arm.name) || allowsMultipleCopies(arm.desc) || perWeapon) && (
                  <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('applyToLabel')}</span>
                    <select
                      value={chosenTarget}
                      onChange={e => onSetEqTargetWeapon?.(arm.name, e.target.value)}
                      className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                    >
                      <option value="">{t('selectWeaponOption')}</option>
                      {targetsFor(arm, availableWeapons, meleeWeapons, notMasterCraftable).map(wn => (
                        <option key={wn} value={wn} disabled={takenTargets.includes(wn)}>{wn}{takenTargets.includes(wn) ? ' — ' + t('takenLabel') : ''}</option>
                      ))}
                    </select>
                  </div>
                )}
                {/* Named-choice picker — Eldar's "Paragon of war" (Exarch Power), Horus Heresy's
                    "Crusade weapon" (one of 5 named enhancements), or one of the ~18 relics whose
                    own text enumerates 3-4 Range/Strength/AP/AT options. Same mechanism, pool
                    read from the right source per item. */}
                {/* GH#136: this used to hide the moment the item was bought, so a relic whose own
                    text says "Can be taken multiple times" could not be given a SECOND, different
                    enhancement -- "+ Add another" reused the pending choice and duplicated it.
                    Stays open for those, and the options already spoken for are disabled. */}
                {needsPower && !uniqueSel && (!getSelId?.(arm.name) || allowsMultipleCopies(arm.desc)) && (
                  <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">
                      {arm.name === 'Paragon of war' ? t('exarchPowerLabel') : t('enhancementLabel')}
                    </span>
                    <select
                      value={isParagon ? (powersChosen[0] ?? '') : chosenPower}
                      onChange={e => onSetEqExarchPower?.(arm.name, isParagon ? [e.target.value, powersChosen[1]].filter(Boolean).join(' + ') : e.target.value)}
                      className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                    >
                      <option value="">{arm.name === 'Paragon of war' ? t('selectPowerOption') : t('selectEnhancementOption')}</option>
                      {(arm.name === 'Paragon of war' ? ELDAR_EXARCH_POWERS
                        : arm.name === 'Crusade weapon' ? CRUSADE_WEAPON_ENHANCEMENTS
                        : namedChoices.length > 0 ? namedChoices
                        : enumOptions).map(pn => {
                        const taken = (takenEnhancements?.(arm) ?? []).includes(pn) || (isParagon && pn === powersChosen[1]);
                        return <option key={pn} value={pn} disabled={taken}>{pn}{taken ? ' — ' + t('takenLabel') : ''}</option>;
                      })}
                    </select>
                    {isParagon && (
                      <select
                        value={powersChosen[1] ?? ''}
                        onChange={e => onSetEqExarchPower?.(arm.name, [powersChosen[0], e.target.value].filter(Boolean).join(' + '))}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectPowerOption')}</option>
                        {ELDAR_EXARCH_POWERS.map(pn => <option key={pn} value={pn} disabled={pn === powersChosen[0]}>{pn}{pn === powersChosen[0] ? ' — ' + t('takenLabel') : ''}</option>)}
                      </select>
                    )}
                  </div>
                )}
                {/* Daemon weapon ability picker — shown inline right under whichever gateway
                    item ("Daemon weapon" / "Greater Daemon weapon") this unit has bought, so
                    picking the abilities doesn't require hunting down a separate tab. */}
                {daemonWeapon && (arm.name === 'Daemon weapon' || arm.name === 'Greater Daemon weapon') && getSelId?.(arm.name) && (
                  <DaemonWeaponPicker
                    pool={daemonWeapon.pool}
                    cap={arm.name === 'Greater Daemon weapon' ? 2 : 1}
                    selections={daemonWeapon.selections}
                    lastAdded={lastAdded}
                    availableWeapons={availableWeapons}
                    dwTargetWeapon={daemonWeapon.dwTargetWeapon}
                    onSetTargetWeapon={daemonWeapon.onSetTargetWeapon}
                    isTakenElsewhere={daemonWeapon.isTakenElsewhere}
                    onAdd={daemonWeapon.onAdd}
                    onRemove={daemonWeapon.onRemove}
                  />
                )}
                {/* Reaver Lord — the cross-armoury pick, inline under the item once it is bought. */}
                {reaverLord && BORROW_GATEWAYS.includes(arm.name) && getSelId?.(arm.name) && (
                  <ReaverLordPicker
                    gateway={arm.name}
                    pools={reaverLord.pools}
                    chosen={reaverLord.chosen}
                    onChoose={reaverLord.onChoose}
                    onClear={reaverLord.onClear}
                    isTakenElsewhere={reaverLord.isTakenElsewhere}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Veteran abilities */}
      {showVeteran && (
        <div>
          {!filterCategory && (
            <div className="flex items-center gap-2 mb-1 border-t border-zinc-700 pt-2">
              <span className="text-[10px] text-amber-600 uppercase tracking-widest">{vetHeading ?? t('veteranAbilities')}</span>
              {armoryVetMax !== null && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                  veteranSlotsFull
                    ? 'bg-red-900/40 border-red-700 text-red-400'
                    : 'bg-amber-900/30 border-amber-700 text-amber-400'
                }`}>
                  {veteranItemsUsed}/{armoryVetMax}
                </span>
              )}
            </div>
          )}
          {filterCategory === 'veteran' && armoryVetMax !== null && (
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="text-[10px] text-zinc-400 uppercase tracking-widest">{t('slotsUsedLabel')}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                veteranSlotsFull
                  ? 'bg-red-900/40 border-red-700 text-red-400'
                  : 'bg-amber-900/30 border-amber-700 text-amber-400'
              }`}>
                {veteranItemsUsed}/{armoryVetMax}
              </span>
            </div>
          )}
          <div className="space-y-1">
            {veteran.map((arm, i) => {
              const inProfile = profileAbilityNames.has(arm.name.toLowerCase());
              const isSelected = !!(getSelId ? getSelId(arm.name) : undefined);
              return (
                <ArmoryItemRow
                  key={i} arm={arm} isChar={isChar} markless={markless}
                  disabled={(armoryVetMax !== null && (veteranSlotsFull || isSelected) && !inProfile) || inProfile}
                  reason={armoryVetMax !== null && veteranSlotsFull && !isSelected && !inProfile ? t('armReasonVet') : null}
                  justAdded={lastAdded === arm.name}
                  priceLabel={vetPriceLabel(arm)}
                  inProfile={inProfile}
                  selectedArmoryId={getSelId ? getSelId(arm.name) : undefined}
                  onRemove={onRemove}
                  onAdd={() => !inProfile && !isSelected && onAdd(arm)}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Vehicle upgrades */}
      {showVehicle && (
        <div>
          {!filterCategory && (
            <div className="text-[10px] text-amber-600 uppercase tracking-widest mb-1 border-t border-zinc-700 pt-2">
              {t('armoryTitleVehicle')}
            </div>
          )}
          <div className="space-y-1">
            {vehicle.map((arm, i) => {
              // Vehicle-category items are almost all flat "click to buy" purchases, but IG's
              // "Regimental artefact" is the one exception in the whole game: it needs the SAME
              // weapon-target + enumerable-enhancement pickers as the "regular" equipment section
              // above (GH#109: buying it on a Leman Russ Tank Commander/Baneblade never asked
              // which weapon it applies to, so the bonus had nowhere to go — the flat button here
              // called onAdd() straight away, with no chance to populate eqTargetWeapon/
              // eqExarchPower first). Mirrors the regular section's needsTarget/enumOptions/
              // canAdd logic exactly rather than inventing a second version of it.
              const needsTarget = requiresWeaponTarget(arm.desc) && availableWeapons.length > 0;
              const chosenTarget = eqTargetWeapon[arm.name] ?? '';
              const enumOptions = isEnumerableWeaponChoice(arm.desc) ? parseEnumerableWeaponChoices(arm.desc) : [];
              const needsPower = enumOptions.length > 0;
              const chosenPower = eqExarchPower[arm.name] ?? '';
              const canAdd = (!needsTarget || chosenTarget !== '') && (!needsPower || chosenPower !== '');
              return (
                <div key={i}>
                  <ArmoryItemRow arm={arm} isChar={isChar} markless={markless} justAdded={lastAdded === arm.name} disabled={!canAdd} reason={(needsTarget && chosenTarget === '') ? t('armReasonPickWeapon') : (needsPower && chosenPower === '') ? t('armReasonPickEnh') : null} priceLabel={vehPriceLabel(arm)} selectedArmoryId={getSelId ? getSelId(arm.name) : undefined} onRemove={onRemove} onAdd={() => canAdd && onAdd(arm)} />
                  {needsTarget && !(getSelId?.(arm.name)) && (
                    <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                      <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('applyToLabel')}</span>
                      <select
                        value={chosenTarget}
                        onChange={e => onSetEqTargetWeapon?.(arm.name, e.target.value)}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectWeaponOption')}</option>
                        {targetsFor(arm, availableWeapons, meleeWeapons, notMasterCraftable).map(wn => (
                          <option key={wn} value={wn}>{wn}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {needsPower && !(getSelId?.(arm.name)) && (
                    <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                      <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('enhancementLabel')}</span>
                      <select
                        value={chosenPower}
                        onChange={e => onSetEqExarchPower?.(arm.name, e.target.value)}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectEnhancementOption')}</option>
                        {enumOptions.map(pn => (
                          <option key={pn} value={pn}>{pn}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Daemon weapon ability picker ────────────────────────────────────────────

/**
 * Red Corsairs "Reaver Lord" — Chaos Space Marines 1.03, verbatim:
 *   "Select a single item from any Space Marine or Chaos Space Marine Armory for the stated cost.
 *    Requirements like 'Only for psykers' must be met. Unique."
 *
 * Shown once the Reaver Lord itself has been bought. What it fetches is added as an ORDINARY
 * selection carrying the borrowed item's own price and section, tagged with `borrowedVia` — so
 * pricing, resolution and the item's own rules text all flow through the machinery that already
 * exists, and dropping the Reaver Lord takes the borrowed item with it (see the store's
 * removeArmoryItem).
 *
 * "For the stated cost" means the item's CHARACTER price: the Reaver Lord is character-only
 * (p_unit is "-" on the sheet), so anything it fetches is being taken by a character model.
 */
function ReaverLordPicker({
  gateway, pools, chosen, onChoose, onClear, isTakenElsewhere,
}: {
  /** Which item opened the picker: 'Reaver Lord' or 'I.O.U' — each has its own sheet wording. */
  gateway: string;
  /** Armoury label → its items, already filtered to what a character may take. */
  pools: Record<string, ArmoryItem[]>;
  chosen: { id: string; itemName: string; source: string; points: number } | null;
  onChoose: (arm: ArmoryItem, source: string) => void;
  onClear: (id: string) => void;
  isTakenElsewhere: (arm: ArmoryItem) => boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState<string>('');
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();

  if (chosen) {
    return (
      <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-amber-600 uppercase tracking-widest">{t(gateway === 'I.O.U' ? 'iouChosenLabel' : 'reaverLordChosenLabel')}</div>
            <div className="text-sm text-zinc-200 truncate">{nm(chosen.itemName)}</div>
            <div className="text-[10px] text-zinc-500">{chosen.source}</div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="font-bold text-sm text-amber-500 whitespace-nowrap">+{chosen.points} pts</span>
            <button
              onClick={() => onClear(chosen.id)}
              className="text-[11px] px-2 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
            >
              {t('removeUnit')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const labels = Object.keys(pools);
  return (
    <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700 space-y-1.5">
      <div className="text-[10px] text-amber-600 uppercase tracking-widest">{t(gateway === 'I.O.U' ? 'iouPickLabel' : 'reaverLordPickLabel')}</div>
      <input
        value={filter}
        onChange={e => setFilter(e.target.value)}
        placeholder={t('reaverLordSearch')}
        className="w-full bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-amber-600"
      />
      <div className="max-h-64 overflow-y-auto space-y-1">
        {labels.map(label => {
          const items = pools[label].filter(a => !q || a.name.toLowerCase().includes(q)
            || (a.desc ?? '').toLowerCase().includes(q));
          if (items.length === 0) return null;
          const isOpen = q !== '' || open === label;
          return (
            <div key={label} className="border border-zinc-700/70">
              <button
                onClick={() => setOpen(o => (o === label ? '' : label))}
                className="w-full flex justify-between items-center px-2 py-1 bg-zinc-900/70 hover:bg-zinc-800"
              >
                <span className="text-[11px] text-zinc-300">{label}</span>
                <span className="text-[10px] text-zinc-500">{items.length} {isOpen ? '▲' : '▼'}</span>
              </button>
              {isOpen && (
                <div className="p-1 space-y-0.5">
                  {items.map((arm, i) => {
                    const taken = isTakenElsewhere(arm);
                    const pts = parsePrice(arm.p_char) ?? parsePrice(arm.p_unit);
                    return (
                      <button
                        key={i}
                        disabled={taken || pts == null}
                        onClick={() => onChoose(arm, label)}
                        className={`w-full text-left px-2 py-1 border text-[11px] flex justify-between gap-2 ${
                          taken || pts == null
                            ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                            : 'border-zinc-700 text-zinc-300 hover:border-amber-700 hover:text-amber-300'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{nm(arm.name)}</span>
                          {arm.desc && <span className="block text-[10px] text-zinc-500 truncate">{localiseAbility(arm.desc)}</span>}
                        </span>
                        <span className="shrink-0 font-bold">
                          {taken ? t('takenByAnotherUnit') : pts == null ? '—' : `+${pts}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The weapons a weapon-target item may be pointed at: "One melee weapon..." only the melee ones, "One ranged weapon..." only the others. */
function targetsFor(arm: ArmoryItem, all0: string[], melee: string[], notMasterCraftable: string[] = []): string[] {
  // "Can not be applied to named weapons: ..." (the Crusade weapon of the Horus Heresy books): those weapons are not offered.
  const blocked = namedWeaponsBlockedBy(arm.desc);
  // An item that hands out "Master-crafted" is never offered a grenade or an Ammo(x) weapon (Core Rules, Master-crafted).
  if (/master-crafted/i.test(arm.desc ?? '')) for (const n of notMasterCraftable) blocked.add(weaponBaseName(n).toLowerCase());
  const all = blocked.size ? all0.filter(w => !blocked.has(weaponBaseName(w).toLowerCase())) : all0;
  const kind = weaponTargetKind(arm.desc);
  if (kind === 'all') return all;
  const m = new Set(melee);
  return all.filter(w => (kind === 'melee') === m.has(w));
}

function DaemonWeaponPicker({
  pool, cap, selections, lastAdded, availableWeapons,
  dwTargetWeapon, onSetTargetWeapon, isTakenElsewhere, onAdd, onRemove,
}: {
  pool: ArmoryItem[];
  cap: number;
  selections: { id: string; itemName: string; targetWeapon?: string }[];
  lastAdded: string | null;
  availableWeapons: string[];
  dwTargetWeapon: Record<string, string>;
  onSetTargetWeapon: (itemName: string, weaponName: string) => void;
  isTakenElsewhere: (arm: ArmoryItem) => boolean;
  onAdd: (arm: ArmoryItem, targetWeapon?: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useT();
  const capReached = selections.length >= cap;
  return (
    <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700 space-y-1">
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-amber-600 uppercase tracking-widest">{t('daemonWeaponAbilitiesLabel')}</span>
        <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
          capReached ? 'bg-amber-900/30 border-amber-700 text-amber-400' : 'bg-zinc-800 border-zinc-600 text-zinc-400'
        }`}>
          {selections.length}/{cap}
        </span>
      </div>
      {pool.length === 0 ? (
        <div className="text-zinc-500 italic text-[11px] py-1">{t('noDaemonWeaponTraits')}</div>
      ) : pool.map((arm, i) => {
        const sel = selections.find(s => s.itemName === arm.name);
        const takenElsewhere = isTakenElsewhere(arm);
        const unique = isUniqueItem(arm.desc);
        const needsWeapon = isWeaponTrait(arm.desc);
        const chosenWeapon = dwTargetWeapon[arm.name] ?? '';
        const canAdd = !sel && !takenElsewhere && !capReached && (!needsWeapon || chosenWeapon !== '');
        return (
          <div key={i} className={`border text-left ${takenElsewhere ? 'bg-zinc-800/40 border-zinc-700 opacity-50' : 'bg-zinc-900 border-zinc-700'}`}>
            <div className="flex justify-between items-start px-2 py-1.5 gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className={`text-[12px] font-medium ${lastAdded === arm.name ? 'text-green-400' : 'text-zinc-200'}`}>{nm(arm.name)}</span>
                  {lastAdded === arm.name && <span className="text-green-500 text-[10px] font-bold">{t('addedBadge')}</span>}
                  {unique && <span className="text-[9px] bg-amber-900/60 text-amber-300 border border-amber-700 px-1 py-0.5 uppercase tracking-wide">{t('uniqueBadge')}</span>}
                  {sel && <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase">{t('selectedBadge')}</span>}
                  {takenElsewhere && !sel && <span className="text-[9px] bg-red-900/50 text-red-400 border border-red-800 px-1 py-0.5 uppercase">{t('takenByAnotherUnit')}</span>}
                </div>
                {arm.desc && <div className="text-[10px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {arm.p_char != null && (
                  <span className="text-amber-500 font-bold text-[11px] whitespace-nowrap">{arm.p_char >= 0 ? '+' : ''}{arm.p_char} pts</span>
                )}
                {sel ? (
                  <button
                    onClick={() => onRemove(sel.id)}
                    className="text-[10px] px-1.5 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
                  >
                    {t('removeUnit')}
                  </button>
                ) : !takenElsewhere && (
                  <button
                    onClick={() => onAdd(arm, needsWeapon ? (chosenWeapon || undefined) : undefined)}
                    disabled={!canAdd}
                    className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                      canAdd
                        ? 'bg-amber-900/60 border-amber-700 text-amber-300 hover:bg-amber-800'
                        : 'bg-zinc-700 border-zinc-600 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    {needsWeapon && !chosenWeapon ? t('pickWeaponButton') : capReached ? t('capReachedButton') : t('addButton')}
                  </button>
                )}
              </div>
            </div>
            {needsWeapon && !sel && !takenElsewhere && !capReached && (
              <div className="px-2 pb-1.5 flex items-center gap-2">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wide">{t('applyToLabel')}</span>
                <select
                  value={chosenWeapon}
                  onChange={e => onSetTargetWeapon(arm.name, e.target.value)}
                  className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                >
                  <option value="">{t('selectWeaponOption')}</option>
                  {availableWeapons.map(wn => (
                    <option key={wn} value={wn}>{wn}</option>
                  ))}
                </select>
              </div>
            )}
            {sel?.targetWeapon && (
              <div className="px-2 pb-1.5 text-[10px] text-zinc-500 italic">{t('appliedToPrefix')} {sel.targetWeapon}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Item rows ────────────────────────────────────────────────────────────────

/** [-] n/cap [+]: the one control for an item that may be held more than once. */
/**
 * An Armory description with the rules named in it explained on hover. A name followed by "(see Warp Spiders)" shows the text that unit's own
 * datasheet gives that ability, read from every codex in the list (the primary army, an allied detachment and any supplement).
 */
function ArmoryDesc({ text }: { text: string }) {
  const data = useArmyStore(s => s.data);
  const allied = useArmyStore(s => s.alliedData);
  const supplements = useArmyStore(s => s.supplementData);
  const see = useMemo(() => ({
    units: {
      ...(allied?.units ?? {}),
      ...Object.assign({}, ...Object.values(supplements ?? {}).map(d => d?.units ?? {})),
      ...(data?.units ?? {}),
    },
    drones: [...(data?.drones ?? []), ...(allied?.drones ?? [])],
    disciplines: { ...(allied?.disciplines ?? {}), ...(data?.disciplines ?? {}) },
  }), [data, allied, supplements]);
  return <RuleText text={text} see={see} />;
}

function CopyStepper({ count, cap, canAdd, onAdd, onRemove, addLabel, removeLabel }: {
  count: number; cap: number; canAdd: boolean; onAdd: () => void; onRemove: () => void; addLabel: string; removeLabel: string;
}) {
  return (
    <div className="inline-flex items-center border border-zinc-600 bg-zinc-900 shrink-0">
      <button type="button" onClick={e => { e.stopPropagation(); onRemove(); }} title={removeLabel} aria-label={removeLabel}
        className="w-6 h-6 text-sm leading-none text-zinc-300 hover:bg-red-900/60 hover:text-red-200">−</button>
      <span className="min-w-[2.6rem] text-center text-[11px] font-mono text-amber-300 select-none">{count}/{Number.isFinite(cap) ? cap : '∞'}</span>
      <button type="button" onClick={e => { e.stopPropagation(); if (canAdd) onAdd(); }} disabled={!canAdd} title={addLabel} aria-label={addLabel}
        className="w-6 h-6 text-sm leading-none text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-30 disabled:cursor-not-allowed">+</button>
    </div>
  );
}

function ArmoryItemRow({
  arm, isChar, disabled = false, justAdded = false, priceLabel, inProfile = false, onAdd,
  selectedArmoryId, onRemove,
  ptsOverride, markless = false, reason,
}: {
  arm: ArmoryItem;
  isChar: boolean;
  disabled?: boolean;
  justAdded?: boolean;
  priceLabel?: string;
  inProfile?: boolean;
  onAdd: () => void;
  selectedArmoryId?: string;
  onRemove?: (id: string) => void;
  /** Override the price display. null = show "—" (cannot be purchased). undefined = use existing isChar logic. */
  ptsOverride?: number | null;
  /** True for Horus Heresy supplement items: a trailing ᵀ is Terminator-compat, not Mark of Tzeentch. */
  markless?: boolean;
  /** Why the row is greyed out, in words. */
  reason?: string | null;
}) {
  const t = useT();
  const counts = useContext(ArmoryCountsContext);
  const copyCount = selectedArmoryId && counts ? counts.countOf(selectedArmoryId) : 1;
  const copyCapacity = selectedArmoryId && counts ? counts.capOf(arm, selectedArmoryId) : 1;
  const requiredMark = markless ? null : itemRequiredMark(arm.name);
  const displayName = markless ? arm.name : stripMarkGlyph(arm.name);
  const markBadgeClass = requiredMark ? (MARK_BADGE[requiredMark] ?? 'bg-zinc-800 text-zinc-300 border-zinc-600') : '';

  const charPrice = parsePrice(arm.p_char);
  const unitPrice = parsePrice(arm.p_unit);
  // Use ptsOverride when explicitly provided (including null); fall back to isChar logic
  const pts = ptsOverride !== undefined ? ptsOverride : (isChar ? (charPrice ?? unitPrice) : unitPrice);
  // A "Special" cost is a price the PLAYER computes (from the weapon it enhances, or from the
  // item a Red Corsairs Reaver Lord picks), not an absent one. Treating it as absent greyed the
  // row out and made a legal purchase impossible, which is why it is excluded from the block
  // below rather than just relabelled.
  const costIsSpecial = isWeaponCostSpecial(arm.desc);
  const priceIsNull = pts === null && !costIsSpecial;
  // "Special" cost items (cost = the enhanced weapon) carry 0 in the total but must not read as
  // "+0 pts" / free — the price is deliberately player-computed from the weapon, per the desc.
  const displayPrice = isWeaponCostSpecial(arm.desc)
    ? 'Special'
    : (priceLabel ?? (priceIsNull ? '—' : (pts != null ? `${pts >= 0 ? '+' : ''}${pts} pts` : '—')));

  if (selectedArmoryId && onRemove) {
    return (
      <div className="w-full flex items-start px-3 py-2 border text-left gap-2 bg-zinc-800/50 border-zinc-600">
        <div
          onClick={() => onRemove(selectedArmoryId)}
          title={t('removeUnit')}
          className="w-4 h-4 mt-0.5 border flex items-center justify-center shrink-0 cursor-pointer bg-amber-700 border-amber-600"
        >
          <span className="text-[8px] text-white leading-none">✓</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-sm font-medium text-zinc-400">{nm(displayName)}</span>
            <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase">{t('selectedBadge')}</span>
            {requiredMark && (
              <span className={`text-[9px] border px-1 py-0.5 uppercase tracking-wide ${markBadgeClass}`}>{requiredMark}</span>
            )}
            {isItemGravisCompat(arm) && (
              <span className="text-[9px] bg-blue-800 text-white px-1 py-0.5 uppercase">{t('gravisBadge')}</span>
            )}
            {isItemTermCompat(arm) && (
              <span className="text-[9px] bg-amber-800 text-white px-1 py-0.5 uppercase">{t('termBadge')}</span>
            )}
          </div>
          {arm.desc && <div className="text-[11px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
          <ArmoryWeaponStats arm={arm} />
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="font-bold text-sm whitespace-nowrap text-zinc-500">{displayPrice}</span>
          {copyCapacity > 1 ? (
            <CopyStepper count={copyCount} cap={copyCapacity} canAdd={!disabled} onAdd={onAdd}
              onRemove={() => onRemove(selectedArmoryId)} addLabel={t('addAnotherButton')} removeLabel={t('armRemoveOne')} />
          ) : (
            <button
              onClick={() => onRemove(selectedArmoryId)}
              className="text-[11px] px-2 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
            >
              {t('removeUnit')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={onAdd}
      disabled={disabled || priceIsNull}
      className={`w-full flex items-start px-3 py-2 border text-left gap-2 transition-all duration-200
        ${inProfile
          ? 'bg-zinc-800/50 border-zinc-700 opacity-50 cursor-not-allowed'
          : (disabled || priceIsNull)
            ? 'bg-zinc-800 border-zinc-700 opacity-40 cursor-not-allowed'
            : justAdded
              ? 'bg-green-900/30 border-green-600'
              : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700'
        }`}
    >
      <div
        aria-hidden="true"
        className={`w-4 h-4 mt-0.5 border flex items-center justify-center shrink-0
          ${(disabled || priceIsNull || inProfile) ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-900 border-zinc-600'}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 flex-wrap">
          <span className={`text-sm font-medium transition-colors ${justAdded ? 'text-green-400' : 'text-zinc-200'}`}>
            {nm(displayName)}
          </span>
          {justAdded && <span className="text-green-500 text-xs font-bold">{t('addedBadge')}</span>}
          {inProfile && <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase tracking-wide">{t('inProfileBadge')}</span>}
          {requiredMark && (
            <span className={`text-[9px] border px-1 py-0.5 uppercase tracking-wide ${markBadgeClass}`}>{requiredMark}</span>
          )}
          {arm.gravis_compat && (
            <span className="text-[9px] bg-blue-800 text-white px-1 py-0.5 uppercase">{t('gravisBadge')}</span>
          )}
          {arm.term_compat && (
            <span className="text-[9px] bg-amber-800 text-white px-1 py-0.5 uppercase">{t('termBadge')}</span>
          )}
        </div>
        {arm.desc && <div className="text-[11px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
        {(reason ?? (priceIsNull ? t('armReasonNoPrice') : null)) && (disabled || priceIsNull) && !inProfile && (
          <div className="text-[11px] text-amber-500 mt-0.5">⛔ {reason ?? t('armReasonNoPrice')}</div>
        )}
        <ArmoryWeaponStats arm={arm} />
      </div>
      <span className={`font-bold text-sm whitespace-nowrap shrink-0 ${justAdded ? 'text-green-400' : inProfile ? 'text-zinc-500' : priceIsNull ? 'text-zinc-500' : 'text-amber-500'}`}>
        {inProfile ? t('freeSlotLabel') : displayPrice}
      </span>
    </button>
  );
}

function ArmoryWeaponStats({ arm }: { arm: ArmoryItem }) {
  const t = useT();
  if (arm.profiles && arm.profiles.length > 0) {
    return (
      <div className="mt-0.5 space-y-0.5">
        {arm.profiles.map((p, i) => (
          <div key={i} className="text-[10px] text-zinc-600">
            <span className="text-zinc-500 italic">{p.name}:</span>{' '}
            {p.range} · <WeaponTypeTip type={p.type} /> · S{p.s} AP{p.ap} D{p.d}
            {p.abilities && p.abilities !== '-' && <span> · {rl(p.abilities)}</span>}
          </div>
        ))}
      </div>
    );
  }
  if (arm.range) {
    return (
      <div className="text-[10px] text-zinc-600 mt-0.5">
        {arm.range} · <WeaponTypeTip type={arm.type ?? ""} /> · S{arm.s} AP{arm.ap} D{arm.d}
        {arm.abilities && arm.abilities !== '-' && <span> · {rl(arm.abilities)}</span>}
      </div>
    );
  }
  if (arm.abilities) {
    return <div className="text-[10px] text-zinc-600 italic mt-0.5">{rl(arm.abilities)}</div>;
  }
  return <div className="text-[10px] text-zinc-600 italic mt-0.5">{t('seeFactionRulesProfile')}</div>;
}

/**
 * Checkbox-table view of the Armory's Weapons tab, requested on Discord (Unwise): "sometimes I
 * already know what gear I want and I find the checkbox menu very intuitive and fast." Same
 * column layout as the datasheet's own weapon-swap tables (UnitCard.tsx) — WEAPON/RANGE/TYPE/S/
 * AP/D/ABILITIES/PTS — just fed from ArmoryItem[] instead of a Choice[], since both shapes already
 * carry the same stat fields. Equipment stays on the card view: most equipment items have no
 * range/S/AP/D to put in these columns.
 *
 * Ownership is binary (checked/unchecked), same simplification the swap tables themselves use —
 * a multi-model unit that can buy several copies of one weapon still uses the card view's own
 * "Add another" button for the second-and-later copies; this table only toggles the first.
 *
 * Multi-profile items (`arm.profiles`, e.g. a combi-weapon's separate fire modes) show their
 * FIRST profile's stats in the row — full per-profile sub-rows belong to a future pass if this
 * shape turns out to be common in practice; today's items are effectively all single-profile.
 */
function ArmoryWeaponTable({
  items, isBlocked, reasonOverride, getPts, getSelId, getCount, onAdd, onRemove, justAddedName, markless = false,
}: {
  items: ArmoryItem[];
  isBlocked: (arm: ArmoryItem) => boolean;
  /** Why a blocked row is blocked, when that is not the unit's own armoury rules (the Inquisition authority cap). */
  reasonOverride?: (arm: ArmoryItem) => string | null;
  getPts: (arm: ArmoryItem) => number | null;
  getSelId: (name: string) => string | undefined;
  /** How many copies are owned — see getSelCount. A weapon may be bought once per model. */
  getCount: (name: string) => number;
  onAdd: (arm: ArmoryItem) => void;
  onRemove: (id: string) => void;
  justAddedName?: string;
  markless?: boolean;
}) {
  const t = useT();
  const counts = useContext(ArmoryCountsContext);
  // Click a header to sort (click again to reverse); a third click restores the sheet order.
  const [sort, setSort] = useState<{ key: 'name' | 'range' | 'type' | 'pts'; dir: 1 | -1 } | null>(null);
  const toggleSort = (key: 'name' | 'range' | 'type' | 'pts') =>
    setSort(cur => !cur || cur.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null);
  const rangeNum = (a: ArmoryItem) => { const pr = a.profiles && a.profiles.length > 0 ? a.profiles[0] : a; const m = String(pr.range ?? '').match(/\d+/); return m ? Number(m[0]) : 0; };
  const sorted = useMemo(() => {
    if (!sort) return items;
    const keyOf = (a: ArmoryItem): string | number => {
      const pr = a.profiles && a.profiles.length > 0 ? a.profiles[0] : a;
      if (sort.key === 'name') return stripMarkGlyph(a.name).toLowerCase();
      if (sort.key === 'range') return rangeNum(a);
      if (sort.key === 'type') return String(pr.type ?? '').toLowerCase();
      return getPts(a) ?? Number.MAX_SAFE_INTEGER;
    };
    return [...items].sort((x, y) => { const a = keyOf(x), b = keyOf(y); return (a < b ? -1 : a > b ? 1 : 0) * sort.dir; });
  }, [items, sort, getPts]);
  const arrow = (key: string) => sort?.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '';
  const sortable = 'cursor-pointer select-none hover:text-zinc-200';
  return (
    <div className="overflow-x-auto bg-zinc-900 border border-zinc-600">
      {/* NOT table-fixed — same reasoning as the datasheet's own weapon-swap table: forcing the
          declared percentages in this narrow panel piles the headers on top of each other. */}
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-zinc-600">
            <th className="py-1.5 pl-2 w-[7%]" />
            <th className={`text-left text-zinc-400 font-semibold py-1.5 pr-2 text-[10px] uppercase tracking-wide w-[22%] ${sortable}`} onClick={() => toggleSort('name')}>{t('weapon')}{arrow('name')}</th>
            <th className={`text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[9%] ${sortable}`} onClick={() => toggleSort('range')}>{t('rangeFullLabel')}{arrow('range')}</th>
            <th className={`text-left text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[12%] ${sortable}`} onClick={() => toggleSort('type')}>{t('typeFullLabel')}{arrow('type')}</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">S</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">AP</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">D</th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 text-[10px] uppercase tracking-wide">{t('abilities')}</th>
            <th className={`text-right text-zinc-500 font-normal py-1.5 px-2 text-[10px] uppercase w-[8%] ${sortable}`} onClick={() => toggleSort('pts')}>{t('ptsHeader')}{arrow('pts')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((arm, i) => {
            const selId = getSelId(arm.name);
            const owned = !!selId;
            const count = getCount(arm.name);
            const blocked = isBlocked(arm);
            const pts = getPts(arm);
            const costIsSpecial = isWeaponCostSpecial(arm.desc);
            const priceIsNull = pts === null && !costIsSpecial;
            const disabled = !owned && (blocked || priceIsNull);
            const ptsLabel = costIsSpecial ? t('armSpecial') : (pts != null ? `${pts >= 0 ? '+' : ''}${pts}` : '—');
            const displayName = markless ? arm.name : stripMarkGlyph(arm.name);
            const profile = arm.profiles && arm.profiles.length > 0 ? arm.profiles[0] : arm;
            return (
              <tr
                key={i}
                title={localiseAbility(arm.desc ?? "")}
                className={`border-b border-zinc-700/40 last:border-b-0 ${disabled ? 'opacity-60' : ''} ${justAddedName === arm.name ? 'bg-green-900/20' : ''}`}
              >
                {/* A COUNTER, not a checkbox. Clicking the box buys another copy and shows how
                    many are owned; the "−" beside it gives one back. The old control toggled, so
                    the click meant to buy a second Big choppa returned the first (GH#170/#171). */}
                <td className="py-1.5 pl-2">
                  {owned && counts && counts.capOf(arm, selId!) > 1 ? (
                    <CopyStepper count={count} cap={counts.capOf(arm, selId!)} canAdd={!blocked}
                      onAdd={() => onAdd(arm)} onRemove={() => onRemove(selId!)}
                      addLabel={t('addAnotherButton')} removeLabel={t('armRemoveOne')} />
                  ) : (
                    <div
                      // One copy at most: the click buys it, and gives it back once it is held.
                      onClick={() => { if (owned && blocked) onRemove(selId!); else if (!disabled) onAdd(arm); }}
                      title={owned ? t('armRemoveOne') : undefined}
                      className={`w-4 h-4 border flex items-center justify-center transition-colors
                        ${owned ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600 hover:border-zinc-400'}
                        ${disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : 'cursor-pointer'}`}
                    >
                      {owned && <span className="text-[8px] text-white leading-none">✓</span>}
                    </div>
                  )}
                </td>
                <td className="py-1.5 pr-2 font-medium text-zinc-100">
                  {nm(displayName)}
                  {disabled && !owned && (reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)) && (
                    <div className="text-[10px] font-normal text-amber-500">⛔ {reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)}</div>
                  )}
                  {disabled && !owned && priceIsNull && !(reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)) && (
                    <div className="text-[10px] font-normal text-amber-500">⛔ {t('armReasonNoPrice')}</div>
                  )}
                </td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.range ?? '-'}</td>
                <td className="py-1.5 px-1 text-zinc-300">{rl(profile.type ?? '-')}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.s ?? '-'}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.ap ?? '-'}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.d ?? '-'}</td>
                <td className="py-1.5 pl-2 text-zinc-400">{profile.abilities && profile.abilities !== '-' ? <AbilityTokens text={profile.abilities} /> : '—'}</td>
                <td className="py-1.5 px-2 text-right text-amber-600 whitespace-nowrap">{ptsLabel}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
