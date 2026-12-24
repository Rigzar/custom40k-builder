/**
 * Split out of validateArmy() in validators.ts without changing a line of logic: this section only reads the locals it is handed in `ctx`
 * and pushes its findings into `ctx.items`.
 */
import type { Engagement } from '../engagements';
import type { ValidationItem } from '../validators';
import { isAlliedEntry } from '../../types/army';
import type { FactionData } from '../../types/data';
import type { ArmyState } from '../../types/army';
import { computeUnitPoints, resolveUnit, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor, groupConstraint, swarmControllersBonus, factionForEntry } from '../points';
import { t } from '../../i18n';
import { getArchetypeRule, getEffectiveSlotFor, cleanArchetypeName } from '../archetypes';
import { findArmoryItem, resolveUnitProfile } from '../resolver';
import { enforcerWeaponBonus, enforcerCount, supportSystemCap, supportSystemsOwned } from '../../lib/supportSystems';
import { wardSaveIn } from '../equipMods';
import { parseEquipMods, isUniqueItem, weaponCopiesPerModel } from '../equipMods';
import { skirmishBigWeapons } from '../skirmishDamage';
import { skirmishPrintedStats } from '../skirmishRules';

export interface ValidateAlliedArchetypeRulesCtx {
  state: ArmyState;
  items: ValidationItem[];
  T: (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => string;
  data: FactionData;
  eng: Engagement;
}

export function validateAlliedArchetypeRules(ctx: ValidateAlliedArchetypeRulesCtx): void {
  const { state, items, T, data, eng } = ctx;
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
        if (allyRule.bannedUnits.includes(item.unitName)
          || allyRule.bannedKeywords?.some(k => (resolveUnit(item, data)?.keywords ?? []).includes(k))) {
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
          items.push({ type: 'error', text: T('valAllyNeedsHqUpgrade', { scope: allyLabel, unit: unitNameContains, option: choiceName }) });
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
            text: T('valMustSelectMark', { scope: allyLabel, unit: item.unitName, mark: allyRule.forcedMark }),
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
}
