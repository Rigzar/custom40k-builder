import { codexFor, datasheetCodex, detachmentsOf, stateFor } from './detachment';
import { validatePlatoonRatios } from './validation/platoonRatios';
import { validateAlliedArchetypeRules } from './validation/alliedArchetypeRules';
import { validateArchetypeRules } from './validation/archetypeRules';
import { isAlliedEntry } from '../types/army';
import type { FactionData } from '../types/data';
import { slotLabel } from '../utils/slotLabel';
import { broughtProblems } from './broughtUnits';
import { jaName } from '../utils/localName';
import type { ArmorySelection, ArmyState, RosterEntry } from '../types/army';
import { computeUnitPoints, resolveUnit, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor, groupConstraint, factionForEntry, unitLegaciesOf } from './points';
import { t, tpl, type Language } from '../i18n';
import { engagementFor } from './engagements';
import { getArchetypeRule, getEffectiveSlotFor } from './archetypes';
import { applyVariantSlotOverride, hasSlotOptIn } from './slotOverrides';
import { removedUnitNote } from './unitRenames';
import { validateDetachmentRules } from './validation/detachmentRules';
import { strandedUnits } from './catalogue';
import { validateHeresyRules } from './validation/heresyRules';
import { validateSpaceMarines } from './codex_space_marines/validator';
import { validateDarkEldar } from './codex_dark_eldar/validator';
import { findArmoryItem, resolveUnitProfile } from './resolver';
import { boughtFamilies, modelsNeeded } from './itemFamilies';
import { isArmourMissing, wornArmour } from './armour';
import { takenFromSameList } from './optionCaps';
import { localiseAbility } from '../data/coreRules';
import { armoryBuyers, armyLimit, surplusCopies } from './armoryCopies';
import { allowedDisciplines } from './disciplineAccess';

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
  const rule = getArchetypeRule(state.archetype);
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
      const note = removedUnitNote(data.faction, i.unitName);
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
    // "May be upgraded to one of the following", kept as separate tick boxes: a list saved with two of them is over the limit.
    const bothBought = u.option_groups.filter((g, gi) => g.one_of && item.optionQty?.[gi]?.['__inline'] && takenFromSameList(u, item, gi));
    if (bothBought.length) {
      items.push({ type: 'error', text: T('valOnlyOneOfList', { unit: u.name, options: bothBought.map(g => localiseAbility(g.header)).join(' / ') }) });
    }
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

  // ── As many copies as models that carry them, and a Unique item once in the army ──
  const everywhere = new Map<string, { units: string[]; n: number; most: number; name: string }>();
  for (const item of state.army) {
    const u = item.armory?.length ? resolveUnit(item, data) : undefined;
    if (!u) continue;
    const codex = codexFor(item, state.alliedFaction, data), traits = stateFor(item, state, data).traitPool, unit = item.customName || item.unitName;
    const surplus = surplusCopies(item, u, codex, traits);
    for (const x of surplus) items.push({ type: 'error', text: T('valTooManyCopies', { unit, item: x.name, n: x.n, max: x.max }) });
    for (const sel of item.armory) {
      const arm = findArmoryItem(codex, sel, !!u.is_vehicle), most = arm ? armyLimit(arm, traits) : Infinity;
      if (!Number.isFinite(most) || surplus.some(x => x.ids.includes(sel.id))) continue;
      const key = `${sel.section}::${sel.itemName}`, seen = everywhere.get(key) ?? { units: [], n: 0, most, name: sel.itemName };
      everywhere.set(key, { ...seen, n: seen.n + 1, most: Math.max(seen.most, most), units: seen.units.includes(unit) ? seen.units : [...seen.units, unit] });
    }
  }
  for (const x of everywhere.values()) if (x.n > x.most) items.push({ type: 'error', text: T('valUniqueTwice', { item: x.name, n: x.n, max: x.most, units: x.units.join(', ') }) });

  // ── What excludes itself on one model ("Not combinable with other armors", "other plagues", "one crest per model"), and what asks for an armour ──
  for (const item of state.army) {
    const u = item.armory?.length ? resolveUnit(item, data) : undefined;
    if (!u) continue;
    const codex = codexFor(item, state.alliedFaction, data), unit = item.customName || item.unitName, find = (sel: ArmorySelection) => findArmoryItem(codex, sel, !!u.is_vehicle);
    for (const [family, arms] of boughtFamilies(item, find)) {
      if (modelsNeeded(arms) <= Math.max(1, armoryBuyers(u, item))) continue;
      const names = arms.map(a => a.name).join(', ');
      items.push({ type: 'error', text: family === 'armour' ? T('valOnlyOneArmour', { unit, armours: names }) : T('valOnlyOneFamily', { unit, family, items: names }) });
    }
    // "Gravis armor only": the armour may have been taken off after the item was bought.
    const worn = wornArmour(u, item, find);
    for (const name of new Set(item.armory.filter(sel => isArmourMissing(find(sel), worn)).map(sel => sel.itemName))) {
      const asked = item.armory.map(find).find(a => a?.name === name)?.requires_keywords ?? [];
      items.push({ type: 'error', text: T('valNeedsArmour', { unit, item: name, armour: asked.join(' / ') }) });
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
            text: T('valJoinOtherFaction', { unit: joiner.unitName, target: targetName }),
          });
        }
      }
    }
  }

  // ── validateArchetypeRules: see src/engine/validation/archetypeRules.ts ──
  const { freeSlots, aopState, aopMult } = validateArchetypeRules({ rule, items, T, state, data, isSupplItem, alliedData, eng, alliesShareAop, total });

  // ── The rules of one detachment, asked for the main army and for the allied one: see src/engine/validation/detachmentRules.ts ──
  for (const d of detachmentsOf(state, data, isIntegratedSuppl)) {
    const own: ValidationItem[] = [];
    for (const e of strandedUnits(d.codex, d.state, getArchetypeRule(d.state.archetype))) own.push({ type: 'error', text: T('valUnitNotOpened', { unit: e.unitName }) });
    validateDetachmentRules({ rule: getArchetypeRule(d.state.archetype), items: own, T, state: d.state, data: d.codex, isSupplItem: i => !d.ally && isSupplItem(i) });
    if (d.codex.faction === 'Space Marines') own.push(...validateSpaceMarines(d.state, d.codex, language));
    if (d.codex.faction === 'Dark Eldar') own.push(...validateDarkEldar(d.state, d.codex, language));
    items.push(...(d.ally ? own.map(i => ({ ...i, text: T('valOfTheAlly', { text: i.text }) })) : own));
  }

  validateHeresyRules(state, data, items);

  // ── validateAlliedArchetypeRules: see src/engine/validation/alliedArchetypeRules.ts ──
  validateAlliedArchetypeRules({ state, items, T, data, eng });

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

  // ── validatePlatoonRatios: see src/engine/validation/platoonRatios.ts ──
  validatePlatoonRatios({ state, items, T, rule, eng, data, alliesShareAop, freeSlots, isIntegratedSuppl, aopState, aopMult, language, alliedData });

  // ── F1: Psychic discipline-scope validation ───────────────────────────────
  // Guards against pasted/imported JSON with powers on non-psykers or from
  // disciplines the unit cannot access (scope mirrors PsychicModal filtering).
  for (const entry of state.army) {
    const reciter = entry.prayers?.length ? resolveUnit(entry, data) : undefined;
    if (reciter && !resolveUnitProfile(entry, reciter, state, data).effectivePriest) items.push({ type: 'error', text: T('valPrayersNotPriest', { unit: entry.unitName }) });
    if (!entry.powers.length) continue;
    // The unit's own detachment, and the disciplines of the codex its datasheet is from (a Changecaster's are Chaos Daemons'), as the psychic
    // picker reads them.
    const own = stateFor(entry, state, data), entryData = datasheetCodex(entry, state.alliedFaction, data);
    const u = resolveUnit(entry, data);
    if (!u) continue;

    // `u.is_psyker` is the raw datasheet flag — a unit can BECOME a psyker at roster time
    // (Mark of Tzeentch on a Character, or a paid "may be a psyker" option group), and the
    // profile resolver is the only place that knows. Checking the raw flag wrongly invalidated
    // every legal Tzeentch character carrying powers (Discord 2026-07-18).
    if (!resolveUnitProfile(entry, u, state, data).effectivePsyker) {
      items.push({ type: 'error', text: T('valPowersNotPsyker', { unit: entry.unitName }) });
      continue;
    }

    // 'General' (Smite) is an old pick that costs nothing and says nothing: kept, not reported.
    const allowedKeys = new Set(['General', ...allowedDisciplines(u, entry, entryData, { archetype: own.archetype, legacy: own.legacy, legacy2: own.legacy2, unitLegacies: unitLegaciesOf(entry, state) }).disciplines.map(([name]) => name)]);
    for (const pw of entry.powers) {
      if (!allowedKeys.has(pw.disciplineName)) {
        items.push({
          type: 'error',
          text: pw.powerName === '__discipline__'
            ? T('valDisciplineNotAvailable', { unit: entry.unitName, discipline: pw.disciplineName })
            : T('valPowerNotAvailable', { unit: entry.unitName, power: pw.powerName, discipline: pw.disciplineName }),
        });
      }
    }
  }

  if (items.length === 0) items.push({ type: 'ok', text: T('valArmyValid') });
  return items;
}

export { allowedMarksFor };
