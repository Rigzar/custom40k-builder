import type { ArmyState, RosterEntry } from '../types/army';
import type { FactionData, Unit } from '../types/data';
import { cleanArchetypeName, getEffectiveSlot, isUnitAllowed, unlockingLegacies, type ArchetypeRule } from './archetypes';
import { SLOT_ORDER } from './engagements';
import { assassinAccessGroupLabel, chamberMilitantOrdo, getAssassinAccessAlignment, inquisitionLegacyOrdoUnlocks, isArmyItemGateBlocked } from './keywords';
import { ctanShardCapBlockReason, engagementGateBlockReason, pointCapBlockReason } from './freeSlots';
import { movementBlockReason } from './transportGate';
import { archetypeOpensUnit, primarchOpened, unitRequiredArchetype, unitRequiredLegacy } from '../lib/legacyGatedChoices';

export interface SlotEntry {
  name: string;
  factionSource?: string;
  /** A Legendary Retinue model (Imperial Navy / Inquisition HQ): added flagged so the validator shares one HQ slot among them. */
  retinue?: boolean;
  /** The Imperial Guard vehicle Heavy Support choice of Legacy of the Iron Lord (CSM 1.11). */
  ironLordGuard?: boolean;
  /** Id of the unit that brings this one (engine/broughtUnits.ts). */
  broughtBy?: string;
  /** True for units of another codex that are OWN units of the detachment (an archetype's Daemons, a Legacy's Inquisition): they share its AOP and carry no "[Allied]" badge. */
  injected?: boolean;
  /** Sub-section header above this entry when it differs from the previous one's ("Execution Force" over the Assassins in Elites). */
  groupLabel?: string;
  minCost: number;
  /** Why this unit can never be added as things are: greyed out with this as its tooltip, so the player sees the reason (rules owner: "grey it out"). */
  disabledReason?: string;
}

/**
 * The units a detachment may choose, by slot: its codex, what its archetype, Legacy or codex brings from another one, and the Assassins. The main
 * army and the allied detachment both ask here (`state` is the detachment's own, see detachment.ts stateFor), so an archetype opens and closes the
 * same units in either. What only the main army's plan has (Legendary Retinue, units brought by a unit, the Iron Lord's vehicle) is added by the panel.
 */
export function detachmentUnits(codex: FactionData, state: ArmyState, rule: ArchetypeRule | null, own: RosterEntry[]): Record<string, SlotEntry[]> {
  const { archetype, legacy, legacy2, legacy3 } = state;
  const out: Record<string, SlotEntry[]> = Object.fromEntries(SLOT_ORDER.map(s => [s, []]));
  const put = (name: string, printedSlot: string, u: Unit, extra: Partial<SlotEntry> = {}) =>
    out[getEffectiveSlot(name, printedSlot, rule)]?.push({ name, minCost: u.min_cost, ...extra });
  const each = (from: Pick<FactionData, 'slot_to_units' | 'units'> | undefined, take: (name: string, slot: string, u: Unit) => void) => {
    for (const [slot, names] of Object.entries(from?.slot_to_units ?? {})) for (const name of names) { const u = from!.units[name]; if (u) take(name, slot, u); }
  };

  // Item names across the whole roster (ArmoryItem.requires_army_item: an "Ordo Xenos" Inquisitor opens the gated units), plus the Ordos that
  // the Legacy or the "Chamber Militant" archetype opens by itself.
  const militant = chamberMilitantOrdo(codex.faction, archetype);
  const ordos = [...state.army.flatMap(e => e.armory.map(a => a.itemName)), ...inquisitionLegacyOrdoUnlocks(legacy), ...inquisitionLegacyOrdoUnlocks(state.alliedLegacy),
    ...(militant ? inquisitionLegacyOrdoUnlocks(militant) : [])];

  each(codex, (name, slot, u) => {
    if (!isUnitAllowed(name, u, rule, slot) || isArmyItemGateBlocked(u, ordos)) return;
    const needLegacy = unitRequiredLegacy(u), needArchetype = unitRequiredArchetype(u);
    if (needLegacy && !unlockingLegacies(archetype, legacy, legacy2, legacy3).includes(needLegacy)) return;
    if (needArchetype && !archetypeOpensUnit(needArchetype, archetype, legacy, codex.archetypes)) return;
    if (u.requires_primarch_legacy && !primarchOpened(u.requires_primarch_legacy, archetype, legacy, codex.archetypes)) return;
    put(name, slot, u, { disabledReason: movementBlockReason(u, rule) ?? ctanShardCapBlockReason(name, codex.faction, own)
      ?? pointCapBlockReason(u, state.pointLimit, own) ?? engagementGateBlockReason(u, state.engagement) ?? undefined });
  });

  // Brought by the archetype.
  const brought = rule?.alliedFaction;
  if (brought) each(codex.allied?.[brought], (name, slot, u) => {
    if (rule.alliedUnitsOnly?.length && !rule.alliedUnitsOnly.includes(name)) return;
    if (rule.alliedMarkFilter === 'forced' && (!u.locked_mark || u.locked_mark !== rule.forcedMark)) return;
    // Until an HQ carries a Mark the army's is the default 'Undivided', which would hide every Mark-locked Daemon (Daemonkin, GH#271). The validator demands one shared Mark.
    if (rule.alliedMarkFilter === 'hq_mark' && u.locked_mark && state.hqMark !== 'Undivided' && u.locked_mark !== state.hqMark) return;
    put(name, slot, u, { factionSource: brought, injected: true });
  });

  // Granted "as if they were part of the army": by a Legacy (Legacy of the Alien Hunters -> Inquisition), by the codex (Witch hunters) or by Chamber Militant.
  const granted = [legacy, legacy2].map(name => codex.legacies?.find(l => l.name === name)?.grants_faction).find(k => !!k && k !== brought)
    ?? codex.intrinsic_allies?.find(k => k !== brought) ?? (militant ? 'inquisition' : undefined);
  if (granted) each(codex.allied?.[granted], (name, slot, u) => put(name, slot, u, { factionSource: granted, injected: true }));

  // Always available, as allies.
  for (const key of codex.base_allied ?? []) {
    if (key !== brought && key !== granted) each(codex.allied?.[key], (name, slot, u) => put(name, slot, u, { factionSource: key }));
  }

  // The Assassins' own grant: "Cults Abominatioe" (any Chaos army) / "Execution Force" (any Imperial army). See getAssassinAccessAlignment.
  const side = getAssassinAccessAlignment(codex.faction), temple = codex.allied?.['assassins'];
  const single = rule?.grantsAssassin;   // LIIVI: only that one
  if ((side || single) && temple) for (const name of side ? temple.slot_to_units['Elites'] ?? [] : [single!]) {
    const u = temple.units[name];
    if (u) put(name, 'Elites', u, { factionSource: 'assassins', injected: true, groupLabel: side ? assassinAccessGroupLabel(side) : cleanArchetypeName(archetype ?? '') });
  }
  return out;
}
