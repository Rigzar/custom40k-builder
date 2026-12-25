/**
 * What an archetype says about the units of its own codex: which may be in, which HQ it needs, the Mark they carry. ONE check for the main army and
 * for an allied detachment with an archetype of its own. They were two hand-kept copies and drifted: the allied one also judged the units the
 * archetype ITSELF brings from a supplement, so an allied "Legion of the Damned" rejected every unit of the Legion of the Damned (GH#353).
 *
 * `units` are the entries of the archetype's own codex. What an archetype brings from another codex answers to its own rules, never to these lists.
 */
import type { ArmyState, RosterEntry } from '../../types/army';
import { isAlliedEntry } from '../../types/army';
import type { FactionData } from '../../types/data';
import type { ArchetypeRule } from '../archetypes/base';
import type { ValidationItem } from '../validators';
import type { t } from '../../i18n';
import { cleanArchetypeName, getEffectiveSlotFor } from '../archetypes';
import { resolveUnit } from '../points';
import { mobilityEmbarkBlockReason } from '../transportGate';

type Key = Parameters<typeof t>[1];
type Translate = (key: Key, vars?: Record<string, string | number>) => string;

/** The message for each finding, main army first and allied detachment second: same finding, the allied one says whose archetype it is. */
const TEXT = {
  notAllowed: ['valArchetypeUnitNotAllowed', 'valAllyArchetypeUnitNotAllowed'],
  notListed: ['valArchetypeNotInAllowedList', 'valAllyArchetypeNotInAllowedList'],
  slot: ['valArchetypeSlotNotAllowed', 'valAllyArchetypeSlotNotAllowed'],
  needsHq: ['valArchetypeRequiresHqUnit', 'valAllyArchetypeRequiresHqUnit'],
  hq: ['valArchetypeHqNotAllowed', 'valAllyArchetypeHqNotAllowed'],
  noVet: ['valArchetypeNoVetAbilities', 'valAllyArchetypeNoVetAbilities'],
  mark: ['valArchetypeForcedMarkConflict', 'valAllyArchetypeForcedMarkConflict'],
} as const satisfies Record<string, readonly [Key, Key]>;

/** The entries of the archetype's own codex: not the ones it brings from a supplement or another faction. */
export function ownCodexUnits(state: ArmyState, allied: boolean): RosterEntry[] {
  return state.army.filter(i => (allied ? isAlliedEntry(i, state.alliedFaction) && !i.nestedFaction : !i.factionSource));
}

export function validateArchetypeComposition(
  rule: ArchetypeRule, allied: boolean, state: ArmyState, data: FactionData, T: Translate, items: ValidationItem[],
): void {
  const units = ownCodexUnits(state, allied);
  const archetype = cleanArchetypeName((allied ? state.alliedArchetype : state.archetype) ?? '');
  const say = (key: keyof typeof TEXT, vars: Record<string, string | number>) =>
    items.push({ type: 'error', text: T(TEXT[key][allied ? 1 : 0], { archetype, ...vars }) });
  const isHq = (item: RosterEntry) => getEffectiveSlotFor(item, rule) === 'HQ';
  const named = (item: RosterEntry, name: string) => item.unitName.toLowerCase().includes(name.toLowerCase());

  for (const item of units) {
    const u = resolveUnit(item, data);
    if (rule.bannedUnits.includes(item.unitName) || rule.bannedKeywords?.some(k => (u?.keywords ?? []).includes(k))) say('notAllowed', { unit: item.unitName });
    // "No other Troop units may be selected" (Necrons Obeisance Phalanx). The catalogue leaves them out, but the archetype can be switched after the
    // army is built. Read off the PRINTED slot so a remap cannot hide it.
    if (rule.banOtherTroops && u?.slot === 'Troops' && !rule.troopsRemap.includes(item.unitName)) say('notAllowed', { unit: item.unitName });
  }

  // Only some units allowed (Krumpa Kompany, Tempestus Scions), or none at all of this codex (Legion of the Damned)
  if (rule.allowedUnitsOnly.length > 0 || rule.closedPrimaryRoster) {
    for (const item of units) if (rule.closedPrimaryRoster || !rule.allowedUnitsOnly.includes(item.unitName)) say('notListed', { unit: item.unitName });
  }

  // Slots left out (War Hawks: no Heavy Support)
  for (const item of units) if (rule.bannedSlots.includes(item.slot)) say('slot', { slot: item.slot, unit: item.unitName });

  // Horus Heresy Skyhunter Phalanx / Angel's Wrath: only units that fly or ride
  if (rule.onlyAntiGravVehicles || rule.everyUnitFliesOrEmbarks) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      const why = u ? mobilityEmbarkBlockReason(u, rule) : null;
      if (why) items.push({ type: 'error', text: `${item.unitName}: ${why}` });
    }
  }

  // An HQ it must have (The First Curse needs a Patriarch)
  if (rule.requiresHqUnit && !units.some(i => isHq(i) && named(i, rule.requiresHqUnit!))) say('needsHq', { hqUnit: rule.requiresHqUnit });

  // ... or an HQ with one upgrade, chosen on the datasheet (Cybernetica Cohort: a Datasmith) or bought in the Armory (Stealth Cadre: XV22 Stalker battlesuit)
  if (rule.requiresHqUpgrade) {
    const { unitNameContains, choiceName } = rule.requiresHqUpgrade;
    const has = units.some(item => {
      if (!isHq(item) || !named(item, unitNameContains)) return false;
      if (item.armory.some(a => a.itemName === choiceName)) return true;
      return !!resolveUnit(item, data)?.option_groups.some((g, gi) => g.choices.some((c, ci) => c.name === choiceName && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
    });
    if (!has) items.push({ type: 'error', text: allied
      ? T('valAllyNeedsHqUpgrade', { scope: archetype, unit: unitNameContains, option: choiceName })
      : T('valArchetypeRequiresHqUpgrade', { archetype, hqUnit: unitNameContains, upgrade: choiceName }) });
  }

  // Units without veteran abilities stay out (Legionnaire Warband), unless the archetype gives them to everyone
  if (rule.requireVetAbilities && !rule.grantVetAbilitiesToAll) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      if (u && !u.has_veteran_abilities) say('noVet', { unit: item.unitName });
    }
  }

  // One Mark for every unit
  if (rule.forcedMark) {
    for (const item of units) {
      const u = resolveUnit(item, data);
      if (!u) continue;
      const wrong = u.locked_mark ?? item.mark;
      if (wrong && wrong !== rule.forcedMark) say('mark', { unit: item.unitName, lockedMark: wrong, forcedMark: rule.forcedMark });
      else if (!wrong && u.option_groups.some(g => g.constraint?.type === 'mark')) {
        items.push({ type: 'warn', text: T('valMustSelectMark', { scope: archetype, unit: item.unitName, mark: rule.forcedMark }) });
      }
    }
  }

  // Only some HQs (Sorcerer Circle)
  if (rule.hqAllowed.length > 0) {
    for (const item of units) if (isHq(item) && !rule.hqAllowed.some(n => named(item, n))) say('hq', { unit: item.unitName, allowed: rule.hqAllowed.join(', ') });
  }
}
