import { isAlliedEntry } from '../types/army';
import type { StatMod } from '../lib/statPipeline';
import type { RosterEntry, ArmyState } from '../types/army';
import { effectiveKeywords, entryHasKeyword, isSmLegionSupplementEntry } from './keywords';
import type { Unit, Model, Weapon, FactionData, OptionEffect } from '../types/data';
import { parseEquipMods, isWeaponTrait, extractWeaponGains, isGrantWeapon, extractGrantedWeaponName, weaponCopiesPerModel, isEnumerableWeaponChoice, parseEnhancementDelta, CRUSADE_WEAPON_EFFECTS, EXARCH_POWER_EFFECTS, parseOptionText } from './equipMods';
import type { ChosenWeaponEffect, EquipMods } from './equipMods';
import { computeUnitPoints, getActiveVariant, getPromotedModel, effectiveArchetypeFor, effectiveLegacyFor, factionForEntry, forcedAbilityOf, unitLegaciesOf, vetPoolIsDoctrina } from './points';
import { withOpenOptions } from './optionGate';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade } from './deploymentUpgrades';
import { broughtFrom, codexFor, datasheetCodex, stateFor } from './detachment';
import { getArchetypeRule, getEffectiveSlot, promotionFragment, type ArchetypeRule } from './archetypes';
import { conferredKeywords } from './codex_horus_heresy/legions';
import { applyPlatoonSlotOverride } from './codex_imperial_guard/platoon';
import { variantIsHq, hasAllMarksVariant } from './slotOverrides';
import { weaponBaseName } from '../utils/weaponName';
import { getTraitEffects, type TraitEffect } from './traitEffects';
import { attachedDrones } from './attachedDrones';
import { effectiveSubfactions, traitRequiredSubfaction } from './codex_dark_eldar/subfaction';
import { getCombatDrug } from './codex_dark_eldar/combatDrugs';
import { freeVeteranCap, veteranAbilityItems, veteranAbilityName } from './freeVeterans';
import { csmResolve } from './codex_csm/resolver';
import { cdResolve } from './codex_chaos_daemons/resolver';
import { smResolve } from './codex_space_marines/resolver';
import { admechResolve } from './codex_adeptus_mechanicus/resolver';
import { hiddenUpgradeLines } from '../lib/upgradeGroups';
import { equipTargetsModel } from '../lib/battleProfile';
import { givesTheUnit, kitsOf } from './armoryCopies';
import { expandWholeUnitChoices } from './swapPool';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import type { ChaosMark } from '../types/keywords';
import type { WeaponGroup, ResolvedProfile } from './resolvedProfile';
import { armorySources, findArmoryItem, getBuiltInChampion, computeWeaponsToShow, namedOwnText } from './loadout';
import { computeWeaponGroups } from './weaponGroups';
import { shareOutWeapons } from './weaponShares';
import { carriersOf } from '../lib/weaponRows';
import { readChosenWeaponEffect } from './chosenWeaponText';
import { readAllWeaponsAbility, readWeaponBoost } from './weaponBoostText';
import { indexGrants } from './indexEffects';
import { alliedKeepsIndexRule, alliedTroopsKeepSecured } from './alliedSecured';
import { MARK_VEHICLE_WEAPON, markAbilityLine } from '../lib/markMods';
import { CHAOS_MARKS_GOD } from '../types/keywords';
import { boughtWeaponBoosts, isNamedChoiceActive, allWeaponsWargearGrants, parseWeaponAbilityGrant, parseOptionLineGrants, PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS, getActiveExarchPowers } from './weaponBoosts';
export type { WeaponGroup, ResolvedProfile } from './resolvedProfile';
export { findArmoryItem, isOptionAvailable, splitLoadoutClause, resolveClauseItems, loadoutClause, armoryWeaponTargets, computeWeaponsToShow } from './loadout';
export { removedAbilityNames, dropRemovedAbilities, computeWeaponGroups } from './weaponGroups';
export { addStrength, parseWeaponAbilityGrant } from './weaponBoosts';


/** What the Traits of the army give this unit: which detachment, which sub-faction and which units they reach is settled here, once. */
function traitEffectsOn(item: RosterEntry, unit: Unit, state: ArmyState, data: FactionData, keywords: string[], rule: ArchetypeRule | null): Array<{ trait: string; effect: TraitEffect }> {
  if (!item.traits.length) return [];
  // CSM Traits only apply to models with the "Chaos Space Marine" keyword (not World Eaters, Death Guard, Thousand Sons, Emperor's Children); a unit
  // brought from a supplement counts once it has the keyword, and a Legiones Astartes unit of a Space Marines army always does.
  const brought = broughtFrom(item, state.alliedFaction);
  const hasCSMKeyword = entryHasKeyword(unit, item, 'Chaos Space Marine', rule);
  const apply = data.faction === 'Chaos Space Marines' ? hasCSMKeyword
    : (!brought && item.unitName in data.units) || hasCSMKeyword || isSmLegionSupplementEntry(data.faction, { factionSource: brought });
  if (!apply) return [];
  // Dark Eldar traits are sub-faction-gated: a ᴷ/ᶜᵒ/ᶜᵘ trait only applies to a unit whose effective sub-faction (its keyword, or the player's pick for
  // shared multi-keyword units) matches. Other codices' trait names carry no marker.
  const sub = data.faction === 'Dark Eldar' ? effectiveSubfactions(keywords, item.subfaction) : null;
  return item.traits.flatMap(t => {
    const req = sub && traitRequiredSubfaction(t.name);
    if (req && !sub.includes(req)) return [];
    return getTraitEffects(t.name, unit, state.traitSubChoices?.[t.name], data).map(effect => ({ trait: t.name, effect }));
  });
}

// ── Generic base resolver ─────────────────────────────────────────────────────

function resolveBase(item: RosterEntry, unit: Unit, state: ArmyState, data: FactionData): ResolvedProfile {
  // Allied Detachment units use the allied faction's OWN Army Customisation (Core Rules: "Allies
  // may select their own Army Customisation options"), not the primary faction's archetype.
  const effectiveArchetype = effectiveArchetypeFor(item, state);
  const rule = getArchetypeRule(effectiveArchetype);
  // A unit brought from another book keeps out of this one's Legions: the Legacies of its host are not Legacies of its book.
  const brought = broughtFrom(item, state.alliedFaction);
  const keywords = effectiveKeywords(unit, item, rule, !brought ? conferredKeywords(data, unit, effectiveLegacyFor(item, state), state) : []);

  // Points & slot
  const pts = computeUnitPoints(item, unit, effectiveArchetype, factionForEntry(item, data), state.pointLimit, effectiveLegacyFor(item, state));
  const printedSlot = getEffectiveSlot(item.unitName, item.slot, rule);
  const effectiveSlot = variantIsHq(item, unit, printedSlot) ? 'HQ' : 
    applyPlatoonSlotOverride(item, state.army, printedSlot);

  // Variant model
  const activeVariant = getActiveVariant(item, unit);
  const variant = activeVariant?.variant ?? null;
  const variantActive = !!activeVariant;

  // Mark resolution
  const allMarks = hasAllMarksVariant(item, unit);
  const effectiveMark = (unit.locked_mark ?? (rule?.forcedMark as ChaosMark | null) ?? (allMarks ? null : item.mark)) as ChaosMark | null;
  const markIsForced = !unit.locked_mark && !!rule?.forcedMark;
  const markIsLocked = !!unit.locked_mark;
  const statModMark = unit.locked_mark
    ? null
    : ((allMarks ? null : item.mark) ?? (markIsForced ? ((rule!.forcedMark as ChaosMark) ?? null) : null)) as ChaosMark | null;
  const hasMarkGroup = unit.option_groups.some(g => g.constraint.type === 'mark') || !!rule?.grantsMarkPurchase;
  // The four god marks count as a veteran ability. Mark of Chaos Undivided does NOT (rule omits the clause).
  // Locked-mark units (e.g. Plague Marines) use veteran_max:1 in their data instead.
  const markUsesVetSlot = hasMarkGroup && !unit.locked_mark && !!effectiveMark && effectiveMark !== 'Undivided' && !vetPoolIsDoctrina(unit);
  const traitEffects = traitEffectsOn(item, unit, state, data, keywords, rule);
  // AdMech "Veteran Maniple": "Any unit with the option to purchase a Doctrina Imperitive may
  // purchase a second one" — only for units with an explicit veteran_max (the Doctrina-eligible
  // roster), not units defaulting to the generic fallback of 2.
  const traitVetMaxBonus = unit.veteran_max != null
    ? state.traitPool.reduce((s, n) => s + ((data.traits ?? []).find(t => t.name === n)?.veteran_max_bonus ?? 0), 0)
    : 0;
  // "Each creature unit may select one Veteran ability, or gain an additional one if it already has access to them" (Horus Heresy, Alpha Legion).
  const extraVet = traitEffects.filter(x => x.effect.type === 'veteran_ability').length;
  const ownVetAbilities = unit.has_veteran_abilities
    || !!rule?.grantVetAbilitiesToAll
    || !!(rule?.grantVetAbilities?.includes(item.unitName));
  const vetMax = Math.max(0, (ownVetAbilities || !extraVet ? unit.veteran_max ?? 2 : 0) + extraVet - (markUsesVetSlot ? 1 : 0) + traitVetMaxBonus);
  const effectiveHasVetAbilities = ownVetAbilities || extraVet > 0;

  // Models to display — variant replaces the model group it's promoted from (derived from
  // the option group's own wording, since that group isn't always last in unit.models —
  // e.g. Traitor Guard's Traitor Sergeant promotes a Guardsman, but Ogryn is listed last).
  // Optional secondary models (e.g. Chaos Ogryn, min:0) only join the displayed Profile
  // once at least one has actually been bought via the squad-size controls.
  const visibleModels = unit.models.filter(m => {
    if (m.max === 0) return false;
    if (m.min > 0) return true;
    return (item.modelSizes?.[m.name] ?? m.min) > 0;
  });
  // When a promotion is active and the base model still has other members left (squad size
  // > 1), split its row into "Nx <base model>" + the promoted variant as its own row, instead
  // of replacing the whole row 1-for-1 — e.g. 10 Traitor Guardsmen → 9x Guardsman + 1x Sergeant.
  let modelsToShow: Model[];
  let modelCounts: (number | null)[];
  if (activeVariant) {
    const promoted = getPromotedModel(unit, activeVariant);
    const idx = visibleModels.indexOf(promoted);
    const rawCount = item.modelSizes?.[promoted.name] ?? item.size;
    // Minus however many were promoted, not always one: the Ork Burna Boyz and Lootas may upgrade
    // up to three models, and the base row kept reading "x4" while the points (correctly) charged
    // for two or three Spannas.
    const baseCount = Math.max(rawCount, promoted.min) - activeVariant.count;
    if (idx >= 0 && baseCount > 0) {
      modelsToShow = [
        ...visibleModels.slice(0, idx),
        promoted,
        activeVariant.variant,
        ...visibleModels.slice(idx + 1),
      ];
      modelCounts = modelsToShow.map(m => m === promoted ? baseCount : null);
    } else if (idx >= 0) {
      modelsToShow = visibleModels.map((m, i) => i === idx ? activeVariant!.variant : m);
      modelCounts = modelsToShow.map(() => null);
    } else {
      modelsToShow = [...visibleModels.slice(0, -1), activeVariant.variant];
      modelCounts = modelsToShow.map(() => null);
    }
  } else {
    modelsToShow = visibleModels;
    modelCounts = visibleModels.map(() => null);
  }
  const squadLeaderIdx = modelsToShow.length <= 1 ? 0 : (() => {
    // The leader is ONE model: the promoted champion row (min 0, max 1), else the last lone model. Taking the first optional
    // row (min 0) alone picked a Jakhals' DISHONORED (0-4 models) over the Pack Leader, so the Favored +1 Attack landed on
    // them as soon as any were added.
    const promoted = modelsToShow.findIndex(m => m.min === 0 && m.max === 1);
    if (promoted >= 0) return promoted;
    for (let i = modelsToShow.length - 1; i >= 0; i--) if (modelsToShow[i].min === 1 && modelsToShow[i].max === 1) return i;
    const idx = modelsToShow.findIndex(m => m.min === 0);
    return idx >= 0 ? idx : modelsToShow.length - 1;
  })();

  // Psyker flags
  const psykerInlineIdx = unit.option_groups.findIndex(
    g => /psyker/i.test(g.header) && g.inline_pts != null,
  );
  const psykerChoiceIdx = unit.option_groups.findIndex(g => g.choices.some(c => c.effect?.makes_psyker));
  const psykerGroupIdx = psykerInlineIdx >= 0 ? psykerInlineIdx : psykerChoiceIdx;
  const choiceMakesPsyker = psykerChoiceIdx >= 0 && unit.option_groups[psykerChoiceIdx].choices.some((c, ci) =>
    !!c.effect?.makes_psyker && Number(item.optionQty?.[psykerChoiceIdx]?.[ci] ?? 0) > 0);
  // An Armory item can do it too: the Knight Households Reputation "Wyrd" ("The model becomes a psyker").
  const armoryMakesPsyker = item.armory.some(sel => !!findArmoryItem(data, sel, !!unit.is_vehicle)?.effect?.makes_psyker);
  const isOptionalPsyker = !unit.is_psyker && (choiceMakesPsyker || armoryMakesPsyker || (psykerInlineIdx >= 0 &&
    (item.optionQty?.[psykerInlineIdx]?.['__inline'] ?? 0) > 0));
  // Core Rules "Mark of Tzeentch": "Character models AND Monstrous Creatures become a Psyker
  // knowing 1 power from any discipline" — the monster half was missing.
  // A Black Crusade champion has the Mark of every god ("Designate as Black Crusade Champion"), Tzeentch included (Birdy, Discord 2026-11-19).
  // `statModMark` is null for a unit whose mark the datasheet FIXES (the Mutalith Vortex Beast, locked Tzeentch: its stats already carry the mark), but the
  // mark's rule still applies to it: the effective mark counts (GH#323, Sophtym).
  // CSM 1.13 / Chaos Daemons 1.4: "A character model FROM THE HQ SLOT or a Monstrous Creature becomes a psyker": a character in another slot does not.
  const isTzeentchPsyker = ((unit.is_character && effectiveSlot === 'HQ') || unit.is_monster) && !unit.is_psyker && (statModMark === 'Tzeentch' || effectiveMark === 'Tzeentch' || allMarks || !!item.blackCrusadeHQ);
  // A Trait can do it too (Horus Heresy, Thousand Sons Legion: "Every character model, squad leader and a Monstrous Creature becomes a psyker").
  const traitPsyker = traitEffects.find(x => x.effect.type === 'psyker');
  const effectivePsyker = unit.is_psyker || isTzeentchPsyker || isOptionalPsyker || !!traitPsyker;
  // What it knows when its datasheet does not say: the powers window reads the number of powers from this sentence.
  const madePsykerLine = unit.is_psyker || isOptionalPsyker ? undefined
    : traitPsyker || isTzeentchPsyker ? 'Psyker: The model knows 1 power from any discipline.' : undefined;

  // Weapons & loadout (unmodified — faction resolvers apply overrides)
  const equippedWith = unit.equipped_with ?? '';
  const weapons: Weapon[] = [...unit.weapons];

  // Weapon-targeting daemon weapon traits. A trait bought with a Character-only price
  // (p_char, no p_unit) on a squad with a built-in Champion/Sergeant or a promoted
  // variant (e.g. Traitor Sergeant) only modifies THAT model's personal copy of the named
  // weapon, not every copy the squad carries — those go to championWeaponTraitMap instead,
  // applied later to just that model's own weapon group.
  const builtInChampionForTraits = getBuiltInChampion(unit);
  /*
   * A ONE-MODEL unit has nobody to scope against, so its variant is not a "character-scoped
   * buyer" — it is the whole unit.
   *
   * The variant clause was written for a promoted model INSIDE a squad (a Traitor Sergeant). But
   * a Necron Overlord is a VARIANT of the Necron Lord and a single model, so a Character-priced
   * item routed its grant to championWeaponTraitMap, which is only ever applied to a separate
   * model group — and a single-model unit has none. Stormshroud charged 10 points and never put
   * Soul burn(5+) on the Overlord's Hyperphase glaive (GH#161). 39 single-model units across most
   * factions were affected, all of them characters; the 81 multi-model ones are untouched.
   *
   * Counted over every model row, not models[0]: some squads list the champion first.
   */
  const totalModels = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 1), 0);
  const hasCharacterScopedBuyer = (!!builtInChampionForTraits && unit.models[0].max > 1)
    || (!!activeVariant && totalModels > 1);
  // When ONLY the champion has Armory access (champion_has_armory, no unit-wide has_armory_access),
  // the buyer of any weapon-ability item is that champion — so a "…of the model gain X" item scopes
  // to the champion even if it also carries a p_unit price (e.g. Nurgle "Plague ammunition", both
  // p_unit and p_char set: without this it wrongly gave Poison(3+) to every Cultist's ranged weapon
  // instead of just the Aspiring Cultist Champion's — GH#73).
  const championOnlyArmory = !!championHasArmoryAccess(unit) && !unitHasArmoryAccess(unit);
  const weaponTraitMap = new Map<string, string[]>();
  const championWeaponTraitMap = new Map<string, string[]>();
  const championBoostSelIds: string[] = [];
  const chosenWeaponEffects = new Map<string, ChosenWeaponEffect>();
  for (const sel of item.armory) {
    if (!sel.targetWeapon || (sel.section !== 'equipment' && sel.section !== 'daemon_weapons')) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    if (isCharacterScoped && hasCharacterScopedBuyer) championBoostSelIds.push(sel.id);
    const effect = readChosenWeaponEffect(armItem.desc);
    if (effect) chosenWeaponEffects.set(sel.id, effect);
  }
  for (const sel of item.armory) {
    if (sel.section !== 'daemon_weapons' || !sel.targetWeapon) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc || !isWeaponTrait(armItem.desc)) continue;
    const gains = extractWeaponGains(armItem.desc);
    if (gains.length === 0) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    target.set(sel.targetWeapon, [...(target.get(sel.targetWeapon) ?? []), ...gains]);
  }

  // NOTE: global trait weapon abilities are injected into weaponTraitMap after traitWeaponAbilities
  // is populated below (see "Inject global trait weapon abilities" comment).

  // Trait effects — resolved BEFORE the weapon-grant loop and equipMods below, because a trait
  // can hand the unit an Armory item (IG "Heavy Infantry" → Krak grenades + Plate armor) that
  // has to flow through those same two paths to actually reach the profile.
  const traitStatMods: StatMod[] = [];
  // An archetype can change stats army-wide too (Ratling Company). Same list as the traits,
  // so the card, the print view and the TTS export all honour it with no second code path.
  for (const sm of rule?.statMods ?? []) {
    if (sm.creatureOnly && unit.is_vehicle) continue;
    if (sm.vehicleOnly && !unit.is_vehicle) continue;
    if (sm.characterOnly && !unit.is_character) continue;
    if (sm.characterOrMonsterOnly && !unit.is_character && !unit.is_monster) continue;
    traitStatMods.push({ stat: sm.stat, delta: sm.delta });
  }
  // "All Character and Champion models gain +1 Wound, +1 Leadership and one of the following ... Non-character non-champion creature models have -1 Leadership." (Blackshields)
  if (rule?.leaderBonus && !unit.is_vehicle) {
    const { leader, rest, pick } = rule.leaderBonus, picked = pick.find(p => p.name === item.leaderPick);
    for (const m of picked ? [...leader, picked] : leader) traitStatMods.push({ stat: m.stat, delta: m.delta, rows: 'leaders' });
    for (const m of rest) traitStatMods.push({ stat: m.stat, delta: m.delta, rows: 'others' });
  }
  const traitAbilities: Array<{ traitName: string; name: string; desc?: string }> = [];
  const traitWeaponAbilities: Array<{ traitName: string; name: string; weapon_type?: string; if_ability?: string; unless_ability?: string; weapon_name?: RegExp; not_type?: string }> = [];
  let traitRangeDelta = 0;
  const traitRangeByName: Array<{ name: RegExp; delta: number }> = [];
  const traitGrantedItems: string[] = [];
  for (const { trait, effect: e } of traitEffects) {
    if (e.type === 'stat_mod')      traitStatMods.push({ stat: e.stat, delta: e.delta });
    else if (e.type === 'inv_save') traitAbilities.push({ traitName: trait, name: `${e.value}+ Ward Save` });
    else if (e.type === 'unit_ability')   traitAbilities.push({ traitName: trait, name: e.name, desc: e.desc });
    else if (e.type === 'weapon_ability') traitWeaponAbilities.push({ traitName: trait, name: e.name, weapon_type: e.weapon_type, if_ability: e.if_ability, unless_ability: e.unless_ability, weapon_name: e.weapon_name, not_type: e.not_type });
    else if (e.type === 'weapon_range') traitRangeDelta += e.delta;
    else if (e.type === 'weapon_range_by_name') traitRangeByName.push(...e.weapons);
    else if (e.type === 'grant_armory_item') traitGrantedItems.push(e.item);
  }

  // Items that GRANT a new weapon to the model — daemon weapons, vehicle upgrades, and plain
  // weapons bought from the Armory's "weapons" section (e.g. Boltgun on a Traitor Sergeant).
  // Patterns: "The model gains the 'X' weapon" (Kai), "The model gains a X" (Hunter-killer
  // missile), or a direct "weapons" section purchase (the item itself IS the weapon).
  const armoryGrantedWeapons: string[] = [];
  const pushGrantedWeapon = (granted: import('../types/data').ArmoryItem) => {
    // A weapon the datasheet ALREADY lists (e.g. Plague Marines' "Plasma gun", also sold in the
    // Nurgle armoury for the Champion) must not be pushed a second time: the duplicate row would
    // render twice — once with the datasheet's wording, once with the armoury's — and, being
    // flagged as armoury-granted, would also drag the squad's own copy out of the squad's weapon
    // group into the Champion's. Record the name so the Champion still keeps it, but reuse the
    // datasheet row. Checked per profile, since a multi-profile weapon lives in `weapons` as
    // "<name> - <profile>" rows and never under its bare name.
    const record = (name: string) => {
      armoryGrantedWeapons.push(name);
      return weapons.some(w => w.name === name);
    };
    if (granted.profiles && granted.profiles.length > 0) {
      for (const p of granted.profiles) {
        const name = `${granted.name} - ${p.name}`;
        if (record(name)) continue;
        weapons.push({
          name,
          range: p.range ?? '',
          type: p.type ?? '',
          s: p.s ?? '',
          ap: p.ap ?? '',
          d: p.d ?? '',
          abilities: p.abilities ?? '-',
        });
      }
    } else {
      if (record(granted.name)) return;
      weapons.push({
        name: granted.name,
        range: granted.range ?? '',
        type: granted.type ?? '',
        s: granted.s ?? '',
        ap: granted.ap ?? '',
        d: granted.d ?? '',
        abilities: granted.abilities ?? '-',
      });
    }
  };
  for (const sel of item.armory) {
    if (sel.section === 'weapons') {
      const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
      if (armItem) pushGrantedWeapon(armItem);
      continue;
    }
    if (sel.section !== 'daemon_weapons' && sel.section !== 'equipment') continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    // Find the weapon profile in armory_general.weapons — plus the archetype-granted foreign
    // armory, whose grant-items name weapons that only exist over there (CSM "Kai" → Kai gun).
    const weaponPool = [
      ...(data.armory_general.weapons as import('../types/data').ArmoryItem[]),
      ...((data.archetype_armory?.general.weapons ?? []) as import('../types/data').ArmoryItem[]),
      ...Object.values(data.allied ?? {}).flatMap(a => (a.archetype_armory?.general.weapons ?? []) as import('../types/data').ArmoryItem[]),
    ];
    // Match apostrophe-insensitively: the source spreadsheets mix the typographic apostrophe (’)
    // in weapon NAMES with the plain one (') in the prose that grants them, so an exact compare
    // silently dropped grants like Votann's "Ancestor’s judgement warhead".
    const sameName = (a: string, b: string) =>
      a.toLowerCase().replace(/[’‘`´]/g, "'") === b.toLowerCase().replace(/[’‘`´]/g, "'");
    // "The model gains a Storm bolter." / "...a Heavy stubber." name a weapon that ends in neither missile, weapon, gun
    // nor cannon, so isGrantWeapon never recognised the sentence and the vehicle upgrade was paid for and gave nothing
    // (Imperial Guard Storm bolter and Heavy stubber, Salamander report 2026-10-20). A sentence that is just
    // "The model gains <X>." where X is the name of a weapon in the Armory is a grant as well.
    const gainsName = /^The model gains an? (.+?)\.?$/i.exec(armItem.desc.trim())?.[1];
    const grantedName = isGrantWeapon(armItem.desc)
      ? extractGrantedWeaponName(armItem.desc)
      : (gainsName && weaponPool.some(w => sameName(w.name, gainsName)) ? gainsName : null);
    if (!grantedName) continue;
    const granted = weaponPool.find(w => sameName(w.name, grantedName));
    if (granted) pushGrantedWeapon(granted);
  }

  // Armory items handed over by an army Trait (IG "Heavy Infantry" → Krak grenades + Plate
  // armor). Weapons join the profile; equipment is collected here and fed to parseEquipMods
  // below alongside the bought items, so its desc text ("4+ armor save") moves the stat.
  const traitGrantedEquip: EquipInput[] = [];
  for (const itemName of traitGrantedItems) {
    const lc = itemName.toLowerCase();
    const asWeapon = (data.armory_general.weapons as import('../types/data').ArmoryItem[])
      .find(w => w.name.toLowerCase() === lc);
    if (asWeapon) {
      // An Armory entry's "Only for Bikes" in its abilities column is the purchase restriction
      // (already enforced by `requires_keywords` when BOUGHT). A Trait that hands the item over
      // bypasses that gate, so the note would just be wrong on the unit (GH#343: IG Heavy
      // Infantry's Krak grenades read "Only for Bikes").
      const ab = (asWeapon.abilities ?? '').trim();
      pushGrantedWeapon(/^only for\b/i.test(ab) ? { ...asWeapon, abilities: '-' } : asWeapon);
      continue;
    }
    const asEquip = (data.armory_general.equipment as import('../types/data').ArmoryItem[])
      .find(e => e.name.toLowerCase() === lc);
    if (asEquip) traitGrantedEquip.push({ name: asEquip.name, desc: asEquip.desc ?? '', armourKeyword: asEquip.armourKeyword });
  }

  // Equipment a model carries as part of its DEFAULT loadout, named in `equipped_with` rather
  // than bought. The datasheets say "Every model is equipped with: Bionics; Galvanic rifle." and
  // expect the reader to look Bionics up in the Armory; until now the engine only resolved
  // WEAPONS out of that sentence, so a Sororitas Crusader's Storm shield, a Space Marine Assault
  // Squad's Jump pack and every AdMech unit's Bionics were printed in the loadout line and then
  // granted nothing at all. Feeding them through the same parseEquipMods path as bought items
  // means the rule text shows up AND its stat/ward effect actually applies.
  //
  // Three deliberate exclusions, each measured across all 19 factions before being written:
  //   - items with an `armourKeyword` — armour is already modelled via the unit's own keyword,
  //     and re-applying it here would double-count the profile bonuses baked into the statline
  //     (Gravis armor on the Aggressor/Inceptor/Eradicator/Heavy Intercessor squads);
  //   - names that are also a weapon on this datasheet — several armouries list a weapon in the
  //     equipment section too, and the profile row already covers it (IG Heavy stubber on five
  //     vehicles, Dark Eldar Bladevanes, Tyranid Acid Maw, the Judicar's Relic blade);
  //   - one- and two-character names, because "-" is a real entry in some equipment tables and
  //     `equipped_with: "... is equipped with: -."` would match it.
  // Anything whose effect the datasheet ALREADY spells out in its abilities is deduped inside
  // parseEquipMods against `baseAbilities`, so this cannot print a rule twice.
  const defaultEquip: EquipInput[] = [];
  {
    const ew = unit.equipped_with ?? '';
    const datasheetWeapons = new Set(unit.weapons.map(w => w.name.split(' - ')[0].toLowerCase()));
    const seen = new Set<string>();
    const pools = [
      data.armory_general,
      ...Object.values(data.armory_marks),
      ...Object.values(data.armory_legions),
      ...(data.archetype_armory ? [data.archetype_armory.general, ...Object.values(data.archetype_armory.marks)] : []),
      ...Object.values(data.allied ?? {}).map(a => a.armory_general).filter((x): x is NonNullable<typeof x> => !!x),
    ];
    for (const pool of pools) {
      for (const e of (pool.equipment ?? []) as import('../types/data').ArmoryItem[]) {
        if (!e.desc || e.name.length < 3 || e.armourKeyword) continue;
        const lc = e.name.toLowerCase();
        if (seen.has(lc) || datasheetWeapons.has(lc)) continue;
        // Delimited match: the loadout is a "; "/", "-separated list, so require the name to sit
        // on its own rather than inside a longer one ("Bionics" must not fire on "Enhanced Bionics").
        const esc = e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp(`(?:^|[:;,]\\s*|\\s)${esc}\\s*(?:[;,.]|$)`, 'i').test(ew)) continue;
        seen.add(lc);
        defaultEquip.push({ name: e.name, desc: e.desc });
      }
    }
  }

  // Equipment mods
  // `traitGrantedEquip` (IG "Heavy Infantry" → Plate armor) is parsed SEPARATELY from purchased
  // Armory items into `traitEquipMods` below — a Trait's own text grants to the WHOLE unit, not
  // just the Champion/promoted-variant row that a real per-model Armory purchase is scoped to
  // (see equipModsScopedToChampion in UnitCard.tsx). Mixing them into one EquipMods object meant
  // Heavy Infantry's save bonus only ever showed up on the unit's Sergeant row, same as if the
  // Sergeant alone had bought Plate armor (ki-ig-heavy-infantry-trait-champion-only-01).
  const equipMods: EquipMods = boughtMods(item.armory, unit, data);
  const traitEquipMods: EquipMods = parseEquipMods(traitGrantedEquip, unit.armourKeyword, unit.abilities);
  if (traitEquipMods.invulnSave !== null && (equipMods.invulnSave === null || traitEquipMods.invulnSave < equipMods.invulnSave)) {
    equipMods.invulnSave = traitEquipMods.invulnSave;
  }
  equipMods.grantedAbilities.push(...traitEquipMods.grantedAbilities);
  let issuedWard = traitEquipMods.invulnSave;

  // Default gear is parsed SEPARATELY and contributes only its rule text and its ward save.
  // A datasheet's printed statline is authored with the default loadout already on the model —
  // a Space Marine Assault Squad prints 12" precisely BECAUSE every model carries a Jump pack —
  // so applying the item's "+6\" movement" on top would move them to 18". Ward saves are the
  // exception worth carrying: they appear in no stat column, which is why an Adeptus Mechanicus
  // unit's Bionics has to come from here now that the sheet no longer prints it as an ability.
  if (defaultEquip.length > 0) {
    const dm = parseEquipMods(defaultEquip, unit.armourKeyword, unit.abilities);
    if (dm.invulnSave !== null && (equipMods.invulnSave === null || dm.invulnSave < equipMods.invulnSave)) {
      equipMods.invulnSave = dm.invulnSave;
    }
    if (dm.invulnSave !== null && (issuedWard === null || dm.invulnSave < issuedWard)) issuedWard = dm.invulnSave;
    equipMods.grantedAbilities.push(...dm.grantedAbilities);
  }

  // Eldar Exarch Powers — see EXARCH_POWER_EFFECTS (equipMods.ts) for the canonical effect of
  // each, sourced directly from the Eldar .ods's own "EXARCH POWERS" armoury section
  // (ki-eldar-exarch-powers-no-effects-defined-01: these had no defined effect anywhere in the
  // engine before, for ANY purchase path). See getActiveExarchPowers() for why two purchase paths
  // both feed this one list.
  // Allies, Limitation: "Units that are taken in an allied detachment can never make use of the
  // 'Objective secured!' rule." Computed HERE rather than at its other use below, because the
  // ability reaches a unit by three different routes and the automatic one is only the first:
  // the Troops conferral further down, the Eldar Exarch power "Stand firm", and any armoury item
  // whose text quotes the ability (the Grey Knights Mandulian Reliquary), which the generic
  // quoted-ability parser in equipMods picks up. Only the first was gated, so an allied Exarch or
  // Grey Knights character could still buy it. Gated on factionSource matching the ACTIVE allied
  // faction, not on factionSource alone: injected-supplement units (Assassins, Horus Heresy) carry
  // their own factionSource without being an allied detachment in the rules sense.
  const isAlliedDetachmentUnit = !!(state.alliedFaction && isAlliedEntry(item, state.alliedFaction));
  const losesSecured = isAlliedDetachmentUnit && !(effectiveSlot === 'Troops' && alliedTroopsKeepSecured(state));
  const activeExarchPowers = getActiveExarchPowers(unit, item);
  const exarchAlone = !!activeVariant && totalModels > 1;
  // Ability-text grants (unitAbility, and allWeapons' named ability/Deadly-stacking) are handled
  // here via weaponTraitMap/grantedAbilities; the numeric rangeDelta half is applied separately in
  // computeWeaponGroups via applyExarchAllWeaponsRangeBoost, same split as every other
  // chosen-weapon effect in this file.
  for (const powerName of activeExarchPowers) {
    const ep = EXARCH_POWER_EFFECTS[powerName];
    if (!ep) continue;
    if (ep.unitAbility) equipMods.grantedAbilities.push(ep.unitAbility);
    if (ep.ownText) equipMods.grantedAbilities.push(namedOwnText(data, powerName));
    // "Melee attacks OF THE MODEL gain Piercing(5+)": the Exarch's own weapons. In a squad the weapon rows are shared by every model, so
    // writing the grant on them made all the squad's weapons look upgraded (TeCrisis, Discord). Until the Exarch has a row of his own it is
    // shown as what it is, an ability of the Exarch.
    if (exarchAlone && ep.allWeapons && powerName !== "Reaper's reach") {   // Reaper's reach says "of the model AND ITS ATTACHED UNIT": the whole squad
      equipMods.grantedAbilities.push(namedOwnText(data, powerName));
      continue;
    }
    if (ep.allWeapons?.ability || ep.allWeapons?.deadlyStack || ep.allWeapons?.atDelta) {
      for (const weapon of weapons) {
        const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
        const applies = ep.allWeapons.type === 'all' || (ep.allWeapons.type === 'melee' && isMelee) || (ep.allWeapons.type === 'ranged' && !isMelee);
        if (!applies) continue;
        const grants: string[] = [];
        if (ep.allWeapons.ability) grants.push(ep.allWeapons.ability);
        if (ep.allWeapons.deadlyStack) {
          const currentDeadly = weapon.abilities?.match(/Deadly\((\d+)\+\)/i)?.[1];
          grants.push(`Deadly(${currentDeadly ? parseInt(currentDeadly, 10) - 1 : 5}+)`);
        }
        if (ep.allWeapons.atDelta) {
          const currentAt = weapon.abilities?.match(/AT\((\d+)\)/i)?.[1];
          grants.push(`AT(${(currentAt ? parseInt(currentAt, 10) : 0) + ep.allWeapons.atDelta})`);
        }
        if (grants.length) weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), ...grants]);
      }
    }
  }

  // Inject global trait weapon abilities into weaponTraitMap so the WeaponTable shows them
  // directly on each weapon row (e.g. Siege Experts → Sunder(1) on every ranged weapon).
  // A function so it can run again for the weapons an Armory item's `effect.grants_weapons` adds further down (the Space Marine
  // bike's Twin bolt rifle missed Bolter Drill's Deflagrate(5+), Unwise 2026-11-16).
  const traitAbilitiesDoneFor = new Set<string>();
  const injectTraitWeaponAbilities = (list: Weapon[]) => {
  if (traitWeaponAbilities.length > 0) {
    // `weapons`, not `unit.weapons`: a trait that grants an ability to ALL ranged attacks grants it
    // to the ones bought from the Armory too. Iterating the datasheet list left an armoury weapon
    // as the only row on the card without it — AdMech's Djinn Eyes ("This unit gains the
    // 'Sunder(1)' ability for all ranged attacks") added nothing to a bought weapon (GH#137).
    for (const weapon of list) {
      if (traitAbilitiesDoneFor.has(weapon.name)) continue;
      traitAbilitiesDoneFor.add(weapon.name);
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      for (const wa of traitWeaponAbilities) {
        const applies =
          !wa.weapon_type ||
          (wa.weapon_type === 'melee'   &&  isMelee) ||
          (wa.weapon_type === 'ranged'  && !isMelee) ||
          (wa.weapon_type === 'bolt'    && /bolt/i.test(weapon.name));
        const names = (ability: string) => new RegExp(`\\b${ability.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(weapon.abilities ?? '');
        const hasRequired = (!wa.if_ability || names(wa.if_ability)) && !(wa.unless_ability && names(wa.unless_ability));
        const namedOne = (!wa.weapon_name || wa.weapon_name.test(weapon.name)) && !(wa.not_type && new RegExp(`^${wa.not_type}\\b`, 'i').test(weapon.type ?? ''));
        // Core Rules: Deflagrate(x+) and Precision(x+) do not work with Blast(x) weapons.
        const works = !(/^(deflagrate|precision)\b/i.test(wa.name) && /\bblast\(/i.test(weapon.abilities ?? ''));
        if (applies && hasRequired && namedOne && works) {
          weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), wa.name]);
        }
      }
    }
  }
  };
  injectTraitWeaponAbilities(weapons);

  // Equipment items that grant weapon abilities globally: "All ranged/melee/all weapons gain 'X'."
  // Detected via desc text — same injection mechanism as trait weapon abilities above.
  // This covers: Plague ammunition (Poison), Seeking rounds (Anti-Air), Soul Burn swords, etc.
  // Pattern: All (ranged|melee|bolt)? weapons ... gain ['"]ABILITY['"]
  for (const sel of item.armory) {
    if (sel.section !== 'equipment') continue;
    // Tyranid Infrasonic Roar ("All ranged weapons in the unit gain the 'Suppression(2)'
    // ability ... Advanced Bioforms gain 'Suppression(3)'.") also matches the pattern below —
    // its greedy `.*` walks past the FIRST quoted name to the sentence's last one, so it always
    // grabbed "Suppression(3)" here regardless of the buyer's own bioform tier, stacking a second,
    // sometimes-wrong copy of the ability on top of the correct one PER_UNIT_OPTION_ALL_WEAPONS_
    // ABILITY_GRANTS above already adds tier-aware (Discord: a Hive Guard Brood's Shock cannon
    // read "Suppression(3), Suppression(3)"). Anything already in that hand-fed table is its
    // authority, not this generic fallback's.
    if (sel.itemName in PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    const grant = readAllWeaponsAbility(armItem.desc);
    if (!grant) continue;
    const { which: rawType, ability } = grant;
    const wtype = rawType === 'ranged' ? 'ranged'
      : rawType === 'melee' ? 'melee'
      : rawType === 'bolt' ? 'bolt'
      : undefined; // 'all' or unspecified → applies to all weapons
    // A Character-only-priced item (p_char, no p_unit) on a squad with a Champion/promoted
    // Sergeant only affects THAT model's own weapons, not the whole squad's — same scoping
    // as the targeted daemon-weapon traits above.
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      const applies =
        !wtype ||
        (wtype === 'melee'  &&  isMelee) ||
        (wtype === 'ranged' && !isMelee) ||
        (wtype === 'bolt'   && /bolt/i.test(weapon.name + ' ' + (weapon.type ?? '')));
      if (applies) {
        target.set(weapon.name, [...(target.get(weapon.name) ?? []), ability]);
      }
    }
  }

  // Armory equipment items whose effect applies to a SINGLE weapon the player chose in the
  // Armory's own "Apply to" picker (Obsidian blade, Master-crafted weapon, Relic blade,
  // Foe-smiter, ...) — Discord (Rigzar): bought Obsidian blade, targeted a weapon, paid the
  // points — Deadly(5+) never showed up anywhere. CAUSE: `sel.targetWeapon` was stored by the
  // UI but never read by anything outside the daemon_weapons section below — every one of these
  // ~35 items across every faction was silently a no-op past the points charge. Numeric stat
  // deltas (dDelta/sDelta/apDelta) are applied separately in computeWeaponGroups via
  // applyChosenWeaponStatBoosts; this loop only handles the ability-text half.
  // A function so it runs again for the weapons an Armory item adds further down: Master-crafted on the Space Marine bike's
  // Twin bolt rifle found no row and did nothing (Unwise 2026-11-16). `done` keeps a row from getting the same grant twice.
  const chosenGrantDone = new Set<string>();
  const applyChosenWeaponGrants = () => {
  for (const sel of item.armory) {
    if (sel.section !== 'equipment' || !sel.targetWeapon) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    const fixed = chosenWeaponEffects.get(sel.id);
    const abilities: string[] = fixed?.abilities ? [...fixed.abilities] : [];
    const targetW = weapons.find(w => w.name === sel.targetWeapon);
    if (!fixed && sel.itemName === 'Crusade weapon' && sel.chosenPower) {
      // 5 mutually-exclusive named enhancements, each self-contained in the item's own desc —
      // see CRUSADE_WEAPON_EFFECTS for why Paragon of war's Exarch Powers are NOT handled the
      // same way (their effects are defined per-Aspect-unit elsewhere and were never researched
      // here — a separate, bigger gap). Solarite's Strength SET (x2→x3) isn't an ability string —
      // it's applied directly to the weapon's own `s` field in computeWeaponGroups instead, via
      // applyChosenWeaponStatBoosts.
      const cw = CRUSADE_WEAPON_EFFECTS[sel.chosenPower];
      if (cw?.abilities) abilities.push(...cw.abilities);
    } else if (!fixed && isEnumerableWeaponChoice(armItem.desc) && sel.chosenPower) {
      // ~18 relic items ("gains one of the following: +6\" Range / +1 Strength / -1 AP / +1 AT")
      // — the enhancement the player chose at purchase time (see the "Apply to"-style picker in
      // ArmoryModal.tsx, reusing the same named-choice mechanism Crusade weapon/Paragon of war
      // already had). Range/Strength/AP deltas are numeric weapon-row edits, applied separately
      // in computeWeaponGroups via applyChosenWeaponStatBoosts; AT lives inside the abilities
      // text ("AT(2)") so it's handled here, incrementing whatever value is already there —
      // like Deadly, "+1 AT" means a step up from the current value, not a flat AT(1) floor.
      const { atDelta } = parseEnhancementDelta(sel.chosenPower);
      if (atDelta) {
        const currentAt = targetW?.abilities?.match(/AT\((\d+)\)/i)?.[1];
        abilities.push(`AT(${(currentAt ? parseInt(currentAt, 10) : 0) + atDelta})`);
      }
    }
    if (fixed?.deadlyStack) {
      // SOURCE: "If the weapon already has the rule, increase Deadly(x+) by 1." — a step-up from
      // whatever the weapon already has, not "grant 5+ and keep the better of the two".
      const currentDeadly = targetW?.abilities?.match(/Deadly\((\d+)\+\)/i)?.[1];
      abilities.push(`Deadly(${currentDeadly ? parseInt(currentDeadly, 10) - 1 : 5}+)`);
    }
    if (fixed?.extraAttackStack) {
      // Cumulative (Hungering blade): Extra Attack(n) + x. mergeWeaponAbilities keeps the HIGHER value of two, which turned 3 + 4 into 4.
      const currentEa = targetW?.abilities?.match(/Extra Attack\((\d+)\)/i)?.[1];
      abilities.push(`Extra Attack(${(currentEa ? parseInt(currentEa, 10) : 0) + fixed.extraAttackStack})`);
    }
    if (abilities.length === 0) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    // Same reasoning as the numeric boosts below: register the granted ability against every
    // profile of the targeted weapon, so "+1 AT" on a two-mode gun is not silently limited to
    // whichever mode the player happened to pick in the dropdown.
    const targetBase = weaponBaseName(sel.targetWeapon);
    const profiles = weapons.filter(w => weaponBaseName(w.name) === targetBase).map(w => w.name);
    for (const name of profiles.length ? profiles : [sel.targetWeapon]) {
      const key = `${sel.id}|${name}`;
      if (chosenGrantDone.has(key)) continue;
      chosenGrantDone.add(key);
      target.set(name, [...(target.get(name) ?? []), ...abilities]);
    }
  }
  };
  applyChosenWeaponGrants();

  // Named per-unit choices the generic "All weapons gain X" loop above can't see, worded "the
  // unit gains 'X' for all ranged/melee weapons/attacks" — Tyranid Biomorphs (Discord: "infrasonic
  // roar should add suppression to all weapons" — the ability text was already stored and paid
  // for, but nothing ever added "Suppression" to the actual weapon rows, same gap class as
  // GH#92/Psy-ammunition) and Ork "Zzapkrumpaz" (a Kustom Job: "This unit's melee weapons gain
  // 'Deadly(6+)'", found via an armory-wide modifier audit, same shape, opposite scope). Detected
  // via isNamedChoiceActive, which checks both `item.armory` and `unit.option_groups` — Biomorphs
  // moved from the latter to the former in ki-tyranid-biomorph-shared-armory-01.
  for (const [choiceName, grant] of Object.entries(PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS)) {
    if (!isNamedChoiceActive(unit, item, choiceName)) continue;
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      if ((grant.scope === 'ranged') === isMelee) continue;
      if (grant.excludeWeapons?.includes(weapon.name)) continue;
      const granted = grant.basicBioform && (keywords ?? []).includes('basic bioform')
        ? grant.basicBioform
        : grant.ability;
      weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), granted]);
    }
  }

  // Wargear worded "All weapons of the unit gain <Ability>" (Pan spectral scanner, Faolchu). Same
  // gap class as Infrasonic Roar above: the text was stored and paid for and no weapon row ever
  // showed it. "All weapons" is literal here, melee included - Sunder cuts the cover bonus to the
  // armour save, which a melee attack against a unit in cover runs into just the same.
  for (const ability of allWeaponsWargearGrants(unit, item)) {
    for (const weapon of weapons) {
      weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), ability]);
    }
  }

  const blackCrusadeChampion = !!(item.blackCrusadeHQ);

  // Collect abilities from selected choices that have their own abilities array
  const choiceAbilities: string[] = [];
  // CORE RULES 1.264, Unit Types -> Jump Pack Infantry: "Gains the 'Deep Strike' special
  // rule." The only unit type in the Core Book that grants a named rule, and nothing applied
  // it -- 37 of the game's 43 Jump Pack Infantry datasheets do not state Deep Strike because
  // the TYPE is meant to give it (confirmed in the sheets: Tau Crisis Battlesuits and Vespid
  // Stingwings both list the type and no such ability). The type is spelled several ways
  // across the codices -- "Jump pack", "Jump Pack Infantry", "Jump pack, Monstrous
  // infantry" -- so it is matched loosely, and the 6 datasheets that DO state it are skipped
  // so nobody sees it twice.
  if (/jump\s*pack/i.test(String(unit.unit_type ?? ''))
      && !(unit.abilities ?? []).some(a => /deep strike/i.test(String(a)))) {
    choiceAbilities.push('Deep Strike');
  }
  // Option effects (ki-parser-02): stat/type/ability changes from selected wargear options.
  const optionStatMods: Array<{ stat: string; delta: number }> = [];
  const optionStatSets: Record<string, string> = {};
  const optionStatExact: Record<string, string> = {};
  const optionAddedUnitTypes: string[] = [];
  let optionSetUnitType: string | null = null;
  const optionAbilities: string[] = [];
  // Yngir's C'tan Shard (Necrons 1.5): HQ slot via effectiveSlot above, +30 points in points.ts, the +6" power range in
  // PsychicModal.tsx's bumpRange, five upgrades instead of three via the group's promoted_constraint. "Knows Time's Arrow" needs no
  // wiring: it is in the shared C'tan powers list.
  // De-dup helpers: an effect only grants what the model doesn't already have (a type/ability
  // already in its base profile is not re-added). Normalize so "Deepstrike" matches "Deep strike".
  // Ability lines that only apply once an upgrade is BOUGHT — matched by NAME against this
  // datasheet's own option choices, so nothing outside that shape is touched. "&" is normalised
  // because the sheets mix "Shadowloom & shieldvanes" (choice) with "Shadowloom and shieldvanes"
  // (ability label) on the same page.
  const _choiceNorm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const _allChoiceNorm = new Set<string>();
  const _selChoiceNorm = new Set<string>();
  for (const [gi, g] of unit.option_groups.entries()) {
    const ch: Record<string, number> = (item.optionQty?.[gi] ?? {}) as Record<string, number>;
    (g.choices ?? []).forEach((c, ci) => {
      // A bundle choice ("Navis heavy shotgun & Boarding shield") also stands for each thing it names,
      // so the ability line of the bundled item (Boarding shield: ...) is hidden until the bundle is bought.
      const names = [c.name, ...c.name.split(/\s+&\s+/)];
      const bought = Number(ch[String(ci)] ?? 0) > 0;
      for (const n of names) { _allChoiceNorm.add(_choiceNorm(n)); if (bought) _selChoiceNorm.add(_choiceNorm(n)); }
    });
  }
  const hiddenUpgradeAbilityLabels = (unit.abilities ?? [])
    .filter(a => a.includes(':'))
    .map(a => a.split(':')[0].trim())
    // A specialisation prints its own name on a LINE OF ITS OWN above the rule it grants, so the
    // label spans two lines ("Technoarchaeologist" then "Seekers of Divine Arcana"); either line
    // may be the choice's name.
    // The label is kept WHOLE ("Datasmith\nCybertheurgy"), because that is what UnitCard and PrintView compare an ability line against; only the
    // test looks at its lines one by one. Keeping just the first line left every two-line specialisation (Magos / Tech-Priest: Datasmith,
    // Manipulus, Myrmidax...) visible on the card whichever one was bought (Discord, DemonGyro).
    .filter(h => {
      const names = /\r?\n/.test(h) ? [h, ...h.split(/\r?\n/).map(l => l.trim()).filter(Boolean)] : [h];
      const known = names.filter(n => _allChoiceNorm.has(_choiceNorm(n)));
      return known.length > 0 && !known.some(n => _selChoiceNorm.has(_choiceNorm(n)));
    });

  // "Can swap its Galatus shield and Galatus warblade": once the swap is bought, the shield's own ability line goes too (Dave, 2026-12-02).
  // Single-model units only: in a squad some models may keep the item.
  if ((unit.models ?? []).reduce((n, m) => n + (m.max ?? 0), 0) === 1) {
    for (const [gi, g] of unit.option_groups.entries()) {
      const sel = item.optionQty?.[gi];
      if (!sel || !Object.entries(sel).some(([ci, q]) => ci !== '__inline' && !!q)) continue;
      const gone = new Set(_headerSwapped(g.header));
      // "Scatter shield and Suncannon" swaps the Scatter shield FOR itself plus a gun: what the chosen option still names stays.
      g.choices.forEach((c, ci) => { if (sel[String(ci)]) for (const part of c.name.split(/\s+&\s+|\s+and\s+/i)) gone.delete(_eqNorm(part)); });
      if (gone.size === 0) continue;
      for (const a of unit.abilities ?? []) {
        const c = a.indexOf(':'); if (c <= 0) continue;
        const label = a.slice(0, c).trim();
        if (gone.has(_eqNorm(label)) && !hiddenUpgradeAbilityLabels.includes(label)) hiddenUpgradeAbilityLabels.push(label);
      }
    }
  }

  const _norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const _baseTypeNorm = _norm(unit.unit_type);
  const _baseAbilNorm = (unit.abilities ?? []).flatMap(a => a.split(/[,;]/)).map(p => _norm(p.split(':')[0]));
  const applyEffect = (eff: OptionEffect | undefined, copies = 1) => {
    if (!eff) return;
    for (const sm of eff.stat_mod ?? []) optionStatMods.push({ stat: sm.stat, delta: sm.delta * copies });
    for (const ss of eff.stat_set ?? []) optionStatSets[ss.stat] = ss.value;
    for (const se of eff.stat_exact ?? []) optionStatExact[se.stat] = se.value;
    for (const t of eff.adds_unit_types ?? [])
      if (!optionAddedUnitTypes.includes(t) && !_baseTypeNorm.includes(_norm(t))) optionAddedUnitTypes.push(t);
    if (eff.set_unit_type) optionSetUnitType = eff.set_unit_type;
    for (const ab of eff.grants_abilities ?? [])
      if (!optionAbilities.includes(ab) && !_baseAbilNorm.includes(_norm(ab))) optionAbilities.push(ab);
  };
  // A choice's own effect.grants_weapons (e.g. Tyranid Biomorphs "Implant Attack"/"Symbiote
  // Rippers", which grant a weapon out of the faction's general Armory rather than a stat/
  // ability) — applyEffect() above only forwards stat_mod/adds_unit_types/set_unit_type/
  // grants_abilities, the same way the item.armory loop below needs its own separate
  // grants_weapons pass alongside applyEffect(ai.effect).
  const grantChoiceWeapons = (eff: OptionEffect | undefined) => {
    for (const grantedName of eff?.grants_weapons ?? []) {
      // `?? []` on the ARRAY, not just on `armory_general`: the type says `Armory` but the value
      // reaches here through a loader cast, so a faction whose armoury came back a different
      // shape crashes the whole unit card on `.find` rather than quietly granting nothing. That is
      // GH#113's exact failure and it cost 18 factions a full-page crash — see
      // `scripts/check_faction_shapes.ts`.
      const granted = ((data.armory_general?.weapons ?? []) as import('../types/data').ArmoryItem[])
        .find(w => w.name.toLowerCase() === grantedName.toLowerCase());
      if (granted) pushGrantedWeapon(granted);
    }
  };
  /** The datasheet's own line for a named upgrade ("Carapace Armor: This model has a 4+ save."). */
  const lineOf = (name: string) => (unit.abilities ?? []).find(a => { const c = a.indexOf(':'); return c > 0 && _choiceNorm(a.slice(0, c).split(/\r?\n/)[0]) === _choiceNorm(name); });
  /** Apply what an upgrade's line says it does to the profile. */
  const applyOptionLine = (line: string, declared: Set<string>, declaresSv: boolean) => {
    const parsed = parseOptionText(line.slice(line.indexOf(':') + 1), declared);
    for (const [stat, delta] of Object.entries(parsed.statDeltas)) optionStatMods.push({ stat, delta });
    if (parsed.armorSave !== null && !declaresSv) {
      const cur = optionStatSets.SV?.match(/^(\d)\+/)?.[1];
      if (!cur || parsed.armorSave < parseInt(cur, 10)) optionStatSets.SV = parsed.armorSave + '+';
    }
    if (unit.is_vehicle) for (const [side, value] of Object.entries(parsed.armourValues)) optionStatSets[side] = value;
  };
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    // A tick-box of a single vehicle that names its upgrade in the sentence ("May be equipped with 'Eavy plates for +16 points.").
    if (ch['__inline'] && !g.effect && unit.is_vehicle) {
      const line = (unit.abilities ?? []).find(a => { const c = a.indexOf(':'); return c > 3 && _choiceNorm(g.header).includes(_choiceNorm(a.slice(0, c))); });
      if (line) applyOptionLine(line, new Set(), false);
    }
    const hasAnySelection = Object.entries(ch).some(([ci, qty]) => (ci === '__inline' || !!qty) && !!qty);
    // Group-level effect applies whenever the group has a selection (covers inline toggles).
    // per_copy: a tick-box bought several times (Knight "up to two Construct Shields") adds its stat change once per copy a model carries.
    const copiesPerModel = g.effect?.per_copy ? Math.max(1, Math.round(Number(ch['__inline'] ?? 0) / Math.max(1, item.size || 1))) : 1;
    if (hasAnySelection) { applyEffect(g.effect, copiesPerModel); grantChoiceWeapons(g.effect); }
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choice = g.choices[parseInt(ci)];
      if (choice?.abilities?.length) {
        for (const ab of choice.abilities) {
          if (!choiceAbilities.includes(ab)) choiceAbilities.push(ab);
        }
      }
      applyEffect(choice?.effect);
      grantChoiceWeapons(choice?.effect);
      // A bundle that names a piece of EQUIPMENT ("Sentinel blade & Storm shield", "Thunder hammer & Storm shield") whose rule the datasheet
      // never writes: the blade shows as a weapon, the shield showed nowhere (Dave, 2026-12-02: Custodian Guard). Show the Armory's own line for it.
      if (choice && /&/.test(choice.name)) {
        const wn = new Set(unit.weapons.map(w => _choiceNorm(w.name.split(' - ')[0])));
        const abN = new Set((unit.abilities ?? []).map(a => _choiceNorm(a.split(':')[0].split(/\r?\n/)[0])));
        for (const part of choice.name.split(/\s+&\s+/)) {
          const k = _choiceNorm(part);
          if (!k || wn.has(k) || abN.has(k)) continue;
          const eq = (data.armory_general?.equipment ?? []).find(e => _choiceNorm(e.name) === k && e.desc);
          const line = eq ? `${eq.name}: ${eq.desc}` : '';
          if (line && !choiceAbilities.includes(line)) choiceAbilities.push(line);
        }
      }
      // An upgrade of the WHOLE squad that names an Armory item the datasheet does not print ("Eavy armor" of the Cybork Slashas): the Armory's
      // own line is its rule. One model's item (an icon, a data-tether) is his, and is not written on the squad's row.
      if (choice && !choice.effect && /\b(?:entire|whole|all models)\b/i.test(g.header) && !lineOf(choice.name)) {
        const eq = (data.armory_general?.equipment ?? []).find(e => _choiceNorm(e.name) === _choiceNorm(choice.name) && e.desc);
        if (eq?.desc && !readWeaponBoost(eq.desc)) applyOptionLine(`${eq.name}: ${eq.desc}`, new Set(), false);
      }
      // The datasheet states the upgrade's stat / save change only as text ("Grasping Pseudopods: The model gains +2 Attacks."): paid for, never shown
      // (found by buying every option and reading the profile). Read it like an Armory item's text, minus the stats the option declares itself.
      if (choice) {
        const declared = new Set((choice.effect?.stat_mod ?? []).map(sm => String(sm.stat).toUpperCase()));
        const declaresSv = (choice.effect?.stat_set ?? []).some(ss => ss.stat === 'SV') || (choice.effect?.stat_exact ?? []).some(se => se.stat === 'SV');
        for (const nm of [choice.name, ...choice.name.split(/\s+&\s+/)]) {
          const line = lineOf(nm);
          if (!line) continue;
          applyOptionLine(line, declared, declaresSv);
          break;
        }
      }
    }
  }
  // Armory-item effects: a bought item may confer a UNIT-TYPE change ("Chaos Space Marine bike" →
  // "Bike"; "Daemonic stature" → "Monstrous Infantry"). Stats and quoted abilities for these items
  // still come from equipMods; this only adds the type, de-duplicated against what the model has.
  for (const sel of item.armory) {
    const ai = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (ai?.effect) applyEffect(ai.effect);
    for (const grantedName of ai?.effect?.grants_weapons ?? []) {
      // The weapon is looked up in the armoury the ITEM comes from first (a Mark armoury sells its own "Coruscating beam"
      // for Lord of the Silver Tower), then in the general one, then anywhere else.
      const pools = armorySources(data);
      const own = ai ? pools.find(p => ((p[sel.section as keyof typeof p] ?? []) as import('../types/data').ArmoryItem[]).includes(ai)) : undefined;
      const find = (p?: (typeof pools)[number]) => ((p?.weapons ?? []) as import('../types/data').ArmoryItem[]).find(w => w.name.toLowerCase() === grantedName.toLowerCase());
      const granted = find(own) ?? find(data.armory_general) ?? pools.map(find).find(Boolean);
      if (granted) pushGrantedWeapon(granted);
      // Not sold as a weapon anywhere, but the unit's own datasheet carries the row (the Death Guard's Death Cloud): buying the item switches that row on.
      else if (weapons.some(w => w.name.toLowerCase() === grantedName.toLowerCase())) armoryGrantedWeapons.push(weapons.find(w => w.name.toLowerCase() === grantedName.toLowerCase())!.name);
    }
  }
  // Marks the unit was GIVEN (a fixed one is already in its datasheet). A Black Crusade champion has the four gods' (Birdy, Discord 2026-11-19).
  const givenMarks = item.blackCrusadeHQ ? CHAOS_MARKS_GOD : statModMark ? [statModMark] : [];
  for (const m of givenMarks) {
    const line = markAbilityLine(m, unit, { hq: effectiveSlot === 'HQ', psyker: !!unit.is_psyker || isOptionalPsyker || !!traitPsyker });
    if (line) choiceAbilities.push(line);
  }
  if (unit.is_vehicle && MARK_VEHICLE_WEAPON && givenMarks.some(m => m === 'Tzeentch') && !weapons.some(w => w.name === MARK_VEHICLE_WEAPON.name)) weapons.push({ ...MARK_VEHICLE_WEAPON });
  injectTraitWeaponAbilities(weapons);   // the weapons added just above (and by option choices) get the army traits too
  applyChosenWeaponGrants();   // and an "Apply to" item aimed at one of them (Master-crafted on the bike's Twin bolt rifle)

  /*
   * Upgrades that grant a weapon ability to every melee or ranged weapon, READ FROM THE CODEX TEXT
   * the option already carries: "The unit gains the \"Poison(4+)\" ability for all melee attacks."
   *
   * This used to need a hand-written entry per upgrade in
   * PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS, which had grown to two. Everything else — 56
   * grants across several codices, 40 of them Tyranid Toxin Sacs — stored the sentence, charged
   * the points, showed the text, and never put the ability on a single weapon row. Reported by a
   * player who had noticed Poison(4+) missing "for a really long time".
   *
   * parseWeaponAbilityGrant insists the subject is the unit or model itself: "The TARGET gains
   * the \"Deflagrate(5+)\" ability for all melee AND ranged weapons" is a psychic power buffing
   * somebody else, and applying it to the caster's own weapons would be a new bug wearing the
   * fix's clothes.
   */
  /*
   * ...and the same sentence's other half: "its Bio-electric pulse weapon gains the \"Assault 12\"
   * type." The Trygon Prime upgrade charged 15 points and did nothing at all — no Fearless, no
   * Synapse, and a Bio-electric pulse still firing Assault 6 — because the whole effect was one
   * line of prose sitting in the datasheet's always-on ability list, where it also showed on
   * Trygons that had not bought it. The sheet prints it under an "Upgrades:" heading.
   *
   * Read from the text rather than registered in a table, so the next one works on its own.
   */
  for (const text of optionAbilities) {
    const t = text.match(
      /\bits ([A-Za-z][\w'\- ]+?) weapon gains the ["“]([^"”]+)["”] type/i);
    if (!t) continue;
    const at = weapons.findIndex(w => w.name.toLowerCase() === t[1].trim().toLowerCase());
    // REPLACED, never mutated: `weapons` is [...unit.weapons], a copy of the array whose weapon
    // objects are still the faction data's own. Editing one in place would give the Bio-electric
    // pulse Assault 12 for every Trygon in the app, including the ones that never bought the
    // upgrade, and it would outlive the roster entry that did.
    if (at >= 0) weapons[at] = { ...weapons[at], type: t[2] };
  }

  // Same grant, now off an ARMORY item's own `desc` — a purchased item never reaches
  // optionAbilities (that array is option_groups-only) and equipMods.grantedAbilities has already
  // been reduced to the bare quoted name by this point ("Poison(4+)", not the sentence around it),
  // which parseWeaponAbilityGrant can't match — it needs "for all melee/ranged attacks" to know
  // the scope. Re-resolving each selection's full desc is the only way to see that sentence intact.
  // Skipping this would silently regress every Armory-bought "gains X for all melee/ranged
  // attacks" item back to text-only, the same bug this function exists to fix for options — the
  // Tyranid Biomorphs moved to a shared Armory list are exactly this shape now (Toxin Sacs'
  // Poison(4+) reaches a weapon row only because this loop runs too).
  const armoryGrantTexts = item.armory
    .map(sel => findArmoryItem(data, sel, !!unit.is_vehicle)?.desc)
    .filter((d): d is string => !!d);
  // The same sentence when the datasheet keeps it only in its ABILITIES list under the option's own name and the option carries no effect:
  // Chosen "Accursed Weaponry: The model gains the \"Deflagrate(5+)\" ability for all melee attacks" (GitHub #286). Found for 16 options.
  const optionLineGrants: Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> = [];
  for (const line of unit.abilities ?? []) {
    const m = String(line).match(/^([^:]{2,60}):\s*(.+)$/s);
    if (!m || !isNamedChoiceActive(unit, item, m[1].trim())) continue;
    if (m[1].trim() in PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS) continue;   // that table is the authority for these (Flensing Scarabs, Infrasonic Roar, Zzapkrumpaz)
    // an option whose own effect already carries a readable grant is handled through optionAbilities above
    const ownChoice = unit.option_groups.flatMap(g => g.choices ?? []).find(c => c.name === m[1].trim());
    if ((ownChoice?.effect?.grants_abilities ?? []).some(t => !!parseWeaponAbilityGrant(t))) continue;
    optionLineGrants.push(...parseOptionLineGrants(m[2]));
  }
  const grantSources: Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> = [
    ...[...optionAbilities, ...armoryGrantTexts].map(t => parseWeaponAbilityGrant(t)).filter((g): g is NonNullable<typeof g> => !!g),
    ...optionLineGrants,
  ];
  for (const grant of grantSources) {
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      const applies = grant.scope === 'all'
        || grant.scope === 'both'
        || (grant.scope === 'melee' && isMelee)
        || (grant.scope === 'ranged' && !isMelee);
      if (applies && !(weaponTraitMap.get(weapon.name) ?? []).includes(grant.ability))
        weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), grant.ability]);
    }
  }

  // Dark Eldar Combat Drugs (army rule, free): a unit-wide stat bump (Adrenalight/Grave lotus/
  // Painbringer) or a rules ability (Hypex/Serpentin/Splintermind). Selected via the per-unit
  // picker; capped by base 1 + one per Stimulant supply, enforced in the UI.
  if (item.combatDrugs?.length) {
    for (const dn of item.combatDrugs) {
      const drug = getCombatDrug(dn);
      if (!drug) continue;
      for (const sm of drug.statMods) optionStatMods.push(sm);
      if (drug.ability) optionAbilities.push(`${drug.name} (Combat drug): ${drug.desc}`);
    }
  }

  // Free Veteran abilities the character assigns to himself ("Battle Tactics", "Veterans of the Long War", "Combat tactics"):
  // granted like a bought Veteran ability, so the card, the print and the battle view list them with their rule text.
  const freeVetCap = freeVeteranCap(unit.abilities, variantActive ? variant?.name : null);
  if (freeVetCap > 0 && item.freeVeterans?.length) {
    const vets = veteranAbilityItems(data.armory_general);
    for (const vn of item.freeVeterans.slice(0, freeVetCap)) {
      const vi = vets.find(v => v.name === vn);
      if (!vi) continue;
      const ab = veteranAbilityName(vi);
      if (!equipMods.grantedAbilities.some(g => g.toLowerCase() === ab.toLowerCase())) equipMods.grantedAbilities.push(ab);
    }
  }

  // The absolute half of the same rule: whatever route granted it -- an Exarch power, an armoury
  // item's quoted ability, a trait -- an allied-detachment unit does not keep "Objective secured!".
  if (losesSecured) {
    equipMods.grantedAbilities = equipMods.grantedAbilities.filter(a => !/objective secured/i.test(a));
  }

  // Tyranid Acid Blood: "The model gains 'Retribution(1)'. Advanced Bioforms gain 'Retribution(3)'
  // instead." — one or the other, never both, depending on the BUYING unit's own bioform tier.
  // The generic quoted-name scraper in equipMods.ts has no notion of "instead" and adds both
  // names it finds quoted (Discord: a Hormagaunt Brood — Basic Bioform — showed Retribution(1)
  // AND Retribution(3) after buying it). Same shape as Infrasonic Roar's tiered Suppression
  // above, just a general ability rather than a weapon-scoped one.
  if (isNamedChoiceActive(unit, item, 'Acid Blood')) {
    const wrong = (keywords ?? []).includes('advanced bioform') ? 'Retribution(1)' : 'Retribution(3)';
    equipMods.grantedAbilities = equipMods.grantedAbilities.filter(a => a !== wrong);
  }

  // Core Rules "Objective secured!" (L1320-1322, "Automatic Rule"): automatically conferred
  // to every Troop selection; units gain/lose it if their battlefield role switches via
  // Archetypes — `effectiveSlot` already reflects archetype slot-shifts (getEffectiveSlot),
  // so checking it here covers that clause for free. Allied-detachment units NEVER get it
  // (Allies section, L1833) — gated on factionSource matching the active allied faction
  // (NOT on factionSource alone: injected-supplement units like Assassins/HH carry their own
  // factionSource without being an "allied detachment" in the rules sense).
  /**
   * "If one model of the unit is equipped with this weapon, all models of the unit gain X."
   * A single model's wargear granting a UNIT-WIDE ability -- Grey Knights 1.01.ods, Index row 10:
   * "Nemesis warding stave: If one model of the unit is equipped with this weapon, all models of
   * the unit gain 'Parry'." Twelve Grey Knights datasheets may buy the stave (+9 to +11 points)
   * and it granted nothing at all; found by auditing which documented faction rules the engine
   * never looks at, the same way the Eldar Webway strike was found.
   *
   * Triggered by the loadout line naming it OR by a chosen option, which is exactly what
   * "equipped with" means -- printing the weapon's PROFILE on the datasheet is not being equipped
   * with it, and that distinction is what `audit_phantom_near_miss` exists to police.
   */
  const WEAPON_GRANTS_UNIT_ABILITY: Record<string, { weapon: string; grants: string }[]> = {
    'Grey Knights': [{ weapon: 'Nemesis warding stave', grants: 'Parry' }],
  };
  for (const g of WEAPON_GRANTS_UNIT_ABILITY[data.faction] ?? []) {
    const issued = (unit.equipped_with ?? '').toLowerCase().includes(g.weapon.toLowerCase());
    const chosen = Object.entries(item.optionQty ?? {}).some(([gi, ch]) =>
      Object.entries(ch as Record<string, number>).some(([ci, qty]) =>
        !!qty && ci !== '__inline' &&
        unit.option_groups?.[Number(gi)]?.choices?.[Number(ci)]?.name?.toLowerCase().includes(g.weapon.toLowerCase())));
    if (issued || chosen) optionAbilities.push(`${g.grants} (${g.weapon})`);
  }

  const ruleNotes: string[] = [];
  if (effectiveSlot === 'Troops' && !losesSecured) {
    ruleNotes.push('Objective secured!');
  }
  // What the army-wide rules named on the datasheet always give (Shield Host, Steady Advance), read from the Index tab's own sentence.
  const fromIndex = indexGrants(unit.abilities);
  for (const g of fromIndex.byRule) for (const a of g.abilities) {
    const secured = /objective secured/i.test(a);
    if (secured && losesSecured && !alliedKeepsIndexRule(state, g.rule)) continue;
    const label = secured ? 'Objective secured!' : a;
    if (!ruleNotes.includes(label) && !(unit.abilities ?? []).some(x => x.toLowerCase().includes(label.toLowerCase()))) ruleNotes.push(label);
  }
  for (const a of fromIndex.weaponAbilities) for (const w of weapons) weaponTraitMap.set(w.name, [...(weaponTraitMap.get(w.name) ?? []), a]);
  // Archetype-forced mandatory ability (Brood Brothers' Ambush, Gue'vesa's Supporting Fire) —
  // no opt-out, so it's always shown, never a toggle. `rule` is already scoped to THIS item's own
  // detachment (effectiveArchetypeFor above), so an Allied Detachment whose OWN archetype forces
  // an ability shows it too — the old `!item.factionSource` gate wrongly suppressed it for allies
  // (and was redundant for supplement units, whose scoped rule is undefined anyway).
  const forced = forcedAbilityOf(rule, unit, factionForEntry(item, data));
  if (forced) ruleNotes.push(forced.name);
  // Archetype-granted "Command squad" (e.g. Sorcerer Circle → Chaos Sorcerers, Librarian
  // Conclave → Librarians): surface the granted ability on the profile so the player can SEE it —
  // the join mechanics read the same grant (UnitCard dropdown + validator). Scoped via `rule`.
  if (rule?.grantsCommandSquad?.includes(item.unitName)) {
    ruleNotes.push('Command squad');
  }
  // An integrated supplement unit of the right type takes the ability the MAIN army's archetype grants it (draft Legiones Astartes in Space Marines).
  if (brought && !item.ownArmy) {
    const g = rule?.grantsAbilityToSupplement;
    if (g && rule?.alliedFaction === brought && new RegExp('\\b' + g.unitType + '\\b', 'i').test(unit.unit_type ?? '') && !ruleNotes.includes(g.ability)) ruleNotes.push(g.ability);
  }
  // Abilities the archetype gives (Swarming Masses -> Combat squads, 1st Company -> Objective secured!). A unit that prints the ability does not get it twice.
  const printed = new Set((unit.abilities ?? []).flatMap(a => a.includes(':') ? [] : a.split(',')).map(a => a.trim().toLowerCase()));
  for (const g of rule?.grants ?? []) {
    const limited = g.units || g.keyword;
    if (limited && !g.units?.includes(item.unitName) && !(g.keyword && entryHasKeyword(unit, item, g.keyword, rule))) continue;
    if (g.slot && effectiveSlot !== g.slot) continue;
    for (const a of g.abilities) {
      if (losesSecured && /objective secured/i.test(a)) continue;   // the Allies rule, see above
      if (!ruleNotes.includes(a) && !printed.has(a.toLowerCase())) ruleNotes.push(a);
    }
  }
  // The promoted model improves an ability value (Megafauna: Regeneration(1) -> Regeneration(2)).
  if (item.archetypeHqUpgrade && rule?.hqPromotion?.grantsAbilities
    && promotionFragment(rule.hqPromotion, item.unitName)) {
    for (const a of rule.hqPromotion.grantsAbilities) if (!ruleNotes.includes(a)) ruleNotes.push(a);
  }
  const abilityUp = item.archetypeHqUpgrade ? rule?.hqPromotion?.abilityUpgrade : undefined;
  if (abilityUp) {
    const up = (t: string) => t.split(abilityUp.from).join(abilityUp.to);
    equipMods.grantedAbilities = equipMods.grantedAbilities.map(up);
    for (let i = 0; i < optionAbilities.length; i++) optionAbilities[i] = up(optionAbilities[i]);
  }

  // The faction's deployment rule, bought on this entry: the unit is set up with Infiltrators
  // (Webway strike / Webway raid) or Deep Strike (Lightning strike / Tellyporta). Shown as a rule
  // note so it reaches the unit card, the printed datacard and the battle view like any other, and
  // named so the card says WHICH rule paid for it. Eligibility is re-checked here rather than
  // trusted from the stored flag: a saved list whose unit later stops qualifying (or whose faction
  // rule changes) must stop showing it, and points.ts applies the same test before charging.
  const deployUp = item.deploymentUpgrade ? getDeploymentUpgrade(data.faction) : null;
  if (deployUp && unitMayTakeDeploymentUpgrade(unit, deployUp)) {
    ruleNotes.push(`${deployUp.ability} (${deployUp.name})`);
  }


  return {
    pts, effectiveSlot,
    effectiveMark, markIsForced, markIsLocked, statModMark, markUsesVetSlot, vetMax,
    variant, variantActive, modelsToShow, modelCounts, modelRowCounts: [], squadLeaderIdx,
    referenceModels: unit.models.filter(m => m.max === 0),
    isTzeentchPsyker, isOptionalPsyker, psykerGroupIdx, effectivePsyker, madePsykerLine,
    isFavored: false,
    effectiveHasVetAbilities,
    equippedWith, equippedWithNow: equippedWithAfterSwaps(unit, item), weapons, weaponsToShow: weapons, weaponGroups: [], attachedDrones: [], armoryGrantedWeapons, weaponTraitMap, championWeaponTraitMap, championBoostSelIds, chosenWeaponEffects,
    injectedAbilities: choiceAbilities,
    hiddenUpgradeAbilityLabels,
    hiddenUpgradeAbilityLines: hiddenUpgradeLines(unit, item),
    injectedRuleNotes: ruleNotes,
    equipMods,
    traitEquipMods, issuedWard, kits: [], sharedMods: equipMods, sharedItems: [],
    traitStatMods, traitAbilities, traitWeaponAbilities,
    blackCrusadeChampion,
    optionStatMods, optionStatSets, optionStatExact, optionAddedUnitTypes, optionSetUnitType, optionAbilities,
    weaponBoosts: boughtWeaponBoosts(unit, item, data),
    traitRangeDelta,
    traitRangeByName,
    keywords,
  };
}

// ── Faction resolver registry ─────────────────────────────────────────────────

export type FactionResolverFn = (
  base: ResolvedProfile,
  item: RosterEntry,
  unit: Unit,
  state: ArmyState,
  data: FactionData,
) => ResolvedProfile;

const FACTION_RESOLVERS: Partial<Record<string, FactionResolverFn>> = {
  'Chaos Space Marines': csmResolve,
  'Chaos Daemons':       cdResolve,
  'Space Marines':       smResolve,
  'Adeptus Mechanicus':  admechResolve,
};

// Maps a roster entry's `factionSource` slug (e.g. "chaos_daemons") to the display name used
// as a FACTION_RESOLVERS key — an allied/cross-faction unit (Plaguebearers brought into a CSM
// army, say) must resolve through ITS OWN faction's resolver (cdResolve), not the host army's
// (csmResolve), or its faction-specific mechanics (CD's Favored size/leader check vs CSM's
// armory-access check) evaluate against the wrong rule entirely.
const FACTION_SLUG_TO_NAME: Record<string, string> = {
  chaos_space_marines: 'Chaos Space Marines',
  chaos_daemons: 'Chaos Daemons',
  space_marines: 'Space Marines',
  adeptus_mechanicus: 'Adeptus Mechanicus',
};

// ── Public API ────────────────────────────────────────────────────────────────

const _eqNorm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim().replace(/s$/, '');
/** "Galatus warblade - Melee" -> base "galatus warblade"; "2 Infernus incinerators" -> count 2, base "infernus incinerator". */
function _eqParse(entry: string): { count: number; base: string } {
  const m = entry.trim().match(/^(\d+)\s*x?\s+(.*)$/i);
  return { count: m ? parseInt(m[1], 10) : 1, base: _eqNorm((m ? m[2] : entry).split(' - ')[0]) };
}
/** The things an option group's header says it swaps out: "Can swap its Galatus shield and Galatus warblade" -> [galatus shield, galatus warblade]. */
function _headerSwapped(header: string): string[] {
  const m = header.match(/\b(?:swap|replace)\s+(?:(?:its|their|his|her|the|each|every|one|a|an)\s+)*(.+)$/i);
  if (!m) return [];
  return m[1].split(/\s*(?:,|\band\b|\bor\b)\s*/i).map(p => _eqNorm(p.replace(/\s+(?:for|with)\b.*$/i, ''))).filter(Boolean);
}
/**
 * The "equipped with" line of a SINGLE-model unit after its swaps (Dave, 2026-12-02: a Contemptor upgraded with an Achillus dreadspear still
 * printed "equipped with the Galatus shield"). Several-model units keep the datasheet line: who swapped what is not one sentence there.
 */
function equippedWithAfterSwaps(unit: Unit, item: RosterEntry): string | undefined {
  const total = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 0), 0);
  if (total !== 1 || !unit.equipped_with) return undefined;
  const m = unit.equipped_with.match(/^(.*?equipped with:\s*)(.*?)\.?$/i);
  if (!m) return undefined;
  let list = m[2].split(/;\s*/).map(x => x.trim()).filter(Boolean);
  let changed = false;
  unit.option_groups.forEach((g, gi) => {
    const sel = item.optionQty?.[gi]; if (!sel) return;
    const swapped = new Set<string>([...(g.replaces ?? []).map(r => _eqParse(r).base), ..._headerSwapped(g.header)]);
    g.choices.forEach((c, ci) => {
      const q = Number(sel[String(ci)] ?? 0); if (!q || swapped.size === 0) return;
      const next: string[] = [];
      const left = new Map<string, number>([...swapped].map(n => [n, q] as [string, number]));
      for (const e of list) {
        const p = _eqParse(e);
        const rem = left.get(p.base) ?? 0;
        if (rem <= 0) { next.push(e); continue; }
        const take = Math.min(p.count, rem); left.set(p.base, rem - take); changed = true;
        if (p.count - take > 0) next.push(p.count - take === 1 ? e.replace(/^\d+\s*x?\s+/i, '').replace(/s$/i, '') : e.replace(/^\d+/, String(p.count - take)));
      }
      for (const part of c.name.split(/\s+&\s+/)) next.push(q > 1 && !/^\d/.test(part.trim()) ? q + ' ' + part.trim() : part.trim());
      list = next; changed = true;
    });
  });
  return changed ? m[1] + list.join('; ') + '.' : undefined;
}

export function resolveUnitProfile(
  item: RosterEntry,
  unit: Unit,
  state: ArmyState,
  data: FactionData,
): ResolvedProfile {
  const whole = resolveEquipment(item, unit, state, data), { profile } = whole;
  const groups = computeWeaponGroups(unit, whole.item, profile);
  // Mark what came from the Armory (and is not already a datasheet weapon of the unit) on the rows the views draw.
  const datasheetNames = new Set(unit.weapons.map(w => w.name));
  const boughtNames = new Set(profile.armoryGrantedWeapons.filter(n => !datasheetNames.has(n)));
  if (boughtNames.size) {
    for (const g of groups) g.weapons = g.weapons.map(w => boughtNames.has(w.name) ? { ...w, fromArmory: true } : w);
  }
  profile.weaponGroups = groups;
  fillMissingWeaponCounts(unit, whole.item, groups);
  applyGueVesaSwaps(whole.item, profile);
  profile.weaponGroups = shareOutWeapons(unit, whole, whole.data, profile.weaponGroups, armory => resolveEquipment({ ...item, armory }, unit, state, data));
  applyFuriosoAttacks(unit, whole.item, profile);
  profile.attachedDrones = attachedDrones(unit, whole.item, datasheetCodex(whole.item, state.alliedFaction, whole.data));
  return profile;
}

/** Everything the unit has, up to its weapon tables. */
function resolveEquipment(item: RosterEntry, unit: Unit, state: ArmyState, data: FactionData): { item: RosterEntry; data: FactionData; profile: ResolvedProfile } {
  // From here on `state` and `data` are the unit's OWN detachment: an allied unit sees its codex, archetype, Legacies and Traits in the places
  // where a unit of the main army sees the main army's. Nothing below has to ask which detachment it is in to read them.
  const codex = codexFor(item, state.alliedFaction, data);
  state = stateFor(item, state, data);
  data = codex;
  item = withOpenOptions(item, unit, { archetype: state.archetype, legacies: unitLegaciesOf(item, state), traitPool: state.traitPool ?? [], unit: unit.name });
  item = expandWholeUnitChoices(item, unit);   // "All (remaining) models may ..." counts the models it covers
  const base = resolveBase(item, unit, state, data);
  // A second-level nested ally (factionSource = the Allied Detachment's own faction, nestedFaction
  // = a faction IT intrinsically grants, e.g. CSM Plaguehost → Chaos Daemons Plaguebearers) must
  // resolve through the NESTED faction's resolver, not factionSource's — the unit's actual rules
  // (CD's Favored size/leader check, say) live there, mirroring resolveUnit's own lookup order
  // (points.ts:25-26 checks nestedFaction before factionSource).
  const sourceSlug = broughtFrom(item, state.alliedFaction);
  const resolverFaction = sourceSlug ? (FACTION_SLUG_TO_NAME[sourceSlug] ?? state.faction) : state.faction;
  const factionFn = FACTION_RESOLVERS[resolverFaction];
  const profile = factionFn ? factionFn(base, item, unit, state, data) : base;
  // Faction resolvers may rewrite `weapons`; derive the display list from the final set.
  const armoryOnly = new Set<string>();
  for (const src of armorySources(data)) for (const sec of [src.equipment, src.weapons, src.daemon_weapons].filter(Boolean) as any[][]) for (const it of sec) for (const gw of it.effect?.grants_weapons ?? []) armoryOnly.add(gw);
  profile.weaponsToShow = computeWeaponsToShow(profile.weapons, unit, item, profile.armoryGrantedWeapons, armoryOnly);
  // A selected choice that REPLACES a weapon (C'tan Spear / Scythe replace the Fists) removes that row.
  const removedByChoice = new Set<string>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      for (const n of g.choices[parseInt(ci)]?.effect?.removes_weapons ?? []) removedByChoice.add(n.toLowerCase());
    }
  }
  if (removedByChoice.size) profile.weaponsToShow = profile.weaponsToShow.filter(w => !removedByChoice.has(w.name.toLowerCase()));
  profile.modelRowCounts = computeModelRowCounts(unit, item, profile);
  shareOutPurchases(unit, item, data, profile);
  return { item, data, profile };
}

type EquipInput = Parameters<typeof parseEquipMods>[0][number];

/** What these Armory purchases change in a model's profile. */
function boughtMods(armory: RosterEntry['armory'], unit: Unit, data: FactionData): EquipMods {
  const inputs = armory.flatMap((a): EquipInput[] => {
    const found = findArmoryItem(data, a, !!unit.is_vehicle);
    // an item that improves or grants a WEAPON changes the weapon rows, not the statline
    const counts = a.section === 'daemon_weapons' ? !isWeaponTrait(found?.desc) && !isGrantWeapon(found?.desc) : a.section === 'equipment' && !isGrantWeapon(found?.desc);
    return counts ? [{ name: a.itemName, desc: found?.desc ?? '', armourKeyword: found?.armourKeyword, typeEffect: found?.effect }] : [];
  });
  return parseEquipMods(inputs, unit.armourKeyword, unit.abilities);
}

/**
 * Each purchase to the models that carry it (`kits`), and what the unit's text gives to the models that buy nothing (`sharedMods`). `equipMods` holds
 * everything bought plus what other rules added to it on the way here; a kit is that sum without the purchases its models do not have.
 */
function shareOutPurchases(unit: Unit, item: RosterEntry, data: FactionData, profile: ResolvedProfile): void {
  const everything = boughtMods(item.armory, unit, data), sum = profile.equipMods;
  const without = (own: EquipMods): EquipMods => {
    const statDeltas = { ...own.statDeltas };
    for (const [k, v] of Object.entries(sum.statDeltas)) {
      const added = (v ?? 0) - (everything.statDeltas[k] ?? 0);
      if (added) statDeltas[k] = (own.statDeltas[k] ?? 0) + added;
    }
    const lost = everything.grantedAbilities.filter(x => !own.grantedAbilities.includes(x));
    const grantedAbilities = sum.grantedAbilities.filter(x => { const at = lost.indexOf(x); if (at >= 0) lost.splice(at, 1); return at < 0; });
    const wards = [own.invulnSave, profile.issuedWard].filter((w): w is number => w !== null);
    return { ...own, statDeltas, grantedAbilities, invulnSave: wards.length ? Math.min(...wards) : null };
  };
  const buyers = profile.modelsToShow.reduce((n, m, i) => n + (equipTargetsModel(unit, m, profile.variant) ? profile.modelRowCounts[i] ?? 1 : 0), 0);
  const kits = kitsOf(item, unit, data, Math.max(1, buyers)).map(k => ({ ...k, equipMods: without(boughtMods(k.items, unit, data)) }));
  profile.kits = kits.length > 1 ? kits : [{ ...kits[0], equipMods: sum }];
  profile.sharedItems = item.armory.filter(a => givesTheUnit(findArmoryItem(data, a, !!unit.is_vehicle)?.desc));
  profile.sharedMods = without(boughtMods(profile.sharedItems, unit, data));
}

/**
 * "Furioso: If the model is equipped with two melee weapons, it gains +2 attacks." (Helbrute, Blood Slaughterer, Decimator.) The
 * ability was only text, so the statline never moved (Sophtym, GH#317). Counted from the weapons the unit actually carries: a
 * squad whose models average two melee weapons or more gets it; the statline is one row, so a mixed squad is judged on average.
 */
function applyFuriosoAttacks(unit: Unit, item: RosterEntry, profile: ResolvedProfile): void {
  const m = (unit.abilities ?? []).map(a => /^furioso:.*?(?:equipped with|has) two melee weapons.*?\+(\d+) attacks?/i.exec(a)).find(Boolean);
  if (!m) return;
  const models = Math.max(1, item.size ?? 1);
  let melee = 0;
  for (const g of profile.weaponGroups) {
    for (const w of g.weapons) {
      if (!/^melee/i.test(w.type ?? '')) continue;
      melee += carriersOf(g, w) ?? models;
    }
  }
  if (melee < models * 2) return;
  const delta = parseInt(m[1], 10);
  const stronger = (m: EquipMods): EquipMods => ({ ...m, statDeltas: { ...m.statDeltas, A: (m.statDeltas.A ?? 0) + delta } });
  profile.equipMods = stronger(profile.equipMods);
  profile.kits = profile.kits.map(k => ({ ...k, equipMods: stronger(k.equipMods) }));
  profile.sharedMods = stronger(profile.sharedMods);
}

/**
 * How many of each shown model the squad holds. Rigzar, 2026-10-10: "10 Space Marines + 1 Sergeant" showed
 * only the total, a lone Overlord showed no count at all, and 3 Spannas read just "Spanna". Every row
 * now carries its number, even when it is 1.
 */
function computeModelRowCounts(unit: Unit, item: RosterEntry, profile: ResolvedProfile): number[] {
  const rows = profile.modelsToShow;
  const sized = unit.models.filter(x => x.max !== 0);
  const active = profile.variantActive ? getActiveVariant(item, unit) : null;
  // A row that is neither split off, promoted nor written into modelSizes: fixed models keep their size,
  // the squad's own row takes whatever the fixed ones leave of the squad total.
  const fixedTotal = rows.reduce((sum, m, i) => {
    const isVar = !!active && m === profile.variant;
    return sum + (!isVar && profile.modelCounts[i] == null && item.modelSizes?.[m.name] == null && m.min === m.max && m.min > 0 ? m.min : 0);
  }, 0);
  let mainUsed = false;
  return rows.map((m, i) => {
    const split = profile.modelCounts[i];
    if (split != null) return split;
    if (active && m === profile.variant) return active.count;
    const own = item.modelSizes?.[m.name];
    if (own != null) return own;
    if (sized.length === 1) return Math.max(item.size, m.min, 1);
    if (m.min === m.max) return Math.max(m.min, 1);
    if (!mainUsed) { mainUsed = true; return Math.max(item.size - fixedTotal, m.min, 1); }
    return Math.max(m.min, 1);
  });
}

/**
 * A weapon row never reads uncounted: when the group has no "Nx" of its own (a lone Overlord, a Rhino, a
 * squad with one loadout clause) the number is the models carrying it times the copies each one starts with.
 */
/**
 * Gue'vesa (Imperial Guard archetype): "creature units equipped with a Lasgun may exchange it for +3 points for a Pulse rifle" (+2 for a Hot-shot lasgun). The
 * purchase was priced but never reached a weapon table: the stat line of the Pulse rifle was missing in the builder and the print view (TeCrisis 2026-11-05).
 */
const PULSE_RIFLE = { name: 'Pulse rifle', range: '30"', type: 'Rapid Fire 1', s: '5', ap: '-1', d: '1', abilities: '-' };
function applyGueVesaSwaps(item: RosterEntry, profile: ResolvedProfile): void {
  for (const [swaps, from] of [[item.gueVesaLasgunSwaps ?? 0, 'Lasgun'], [item.gueVesaHotshotSwaps ?? 0, 'Hot-shot lasgun']] as const) {
    let left = Math.min(swaps, item.size ?? swaps);
    for (const g of profile.weaponGroups) {
      if (left <= 0) break;
      const w = g.weapons.find(x => weaponBaseName(x.name) === from); if (!w) continue;
      const have = g.countOverrides?.get(w.name) ?? g.count ?? item.size ?? 1; const take = Math.min(left, have); if (take <= 0) continue;
      if (!g.countOverrides) g.countOverrides = new Map();
      g.countOverrides.set(w.name, have - take);
      if (have - take === 0) g.weapons = g.weapons.filter(x => x !== w);
      if (!g.weapons.some(x => x.name === 'Pulse rifle')) g.weapons = [...g.weapons, { ...PULSE_RIFLE } as Weapon];
      g.countOverrides.set('Pulse rifle', (g.countOverrides.get('Pulse rifle') ?? 0) + take);
      if (!profile.weaponsToShow.some(x => x.name === 'Pulse rifle')) profile.weaponsToShow = [...profile.weaponsToShow, { ...PULSE_RIFLE } as Weapon];
      left -= take;
    }
  }
}

function fillMissingWeaponCounts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): void {
  for (const g of groups) {
    const models = g.count ?? Math.max(1, item.size ?? 1);
    if (g.count == null) g.count = models;
    for (const w of g.weapons) {
      if (g.countOverrides?.has(w.name)) continue;
      const copies = g.count === models && unit.equipped_with
        ? weaponCopiesPerModel(unit.equipped_with, w.name.split(' - ')[0]) : 1;
      if (copies > 1) {
        if (!g.countOverrides) g.countOverrides = new Map();
        g.countOverrides.set(w.name, models * copies);
      }
    }
  }
}
