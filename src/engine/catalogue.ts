import type { ArmyState, RosterEntry } from '../types/army';
import type { FactionData, Unit } from '../types/data';
import { cleanArchetypeName, getEffectiveSlot, isUnitAllowed, type ArchetypeRule } from './archetypes';
import { SLOT_ORDER } from './engagements';
import { assassinAccessGroupLabel, chamberMilitantOrdo, getAssassinAccessAlignment, isArmyItemGateBlocked, openedOrdos } from './keywords';
import { ctanShardCapBlockReason, engagementGateBlockReason, pointCapBlockReason } from './freeSlots';
import { movementBlockReason } from './transportGate';
import { heresyAllows, heresyUnits, heresyView, isHeresyBook } from './codex_horus_heresy/legions';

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
 * The other codices a detachment takes units from, and what opens each: its archetype (`brought`), a Legacy, the codex or Chamber Militant
 * (`granted`), allies it always has (`always`), the Assassins' own grant (`side`) or an archetype that takes one Assassin (`single`).
 */
export function openedCodices(codex: FactionData, state: Pick<ArmyState, 'archetype' | 'legacy' | 'legacy2'>, rule: ArchetypeRule | null) {
  const brought = rule?.alliedFaction;
  const granted = [state.legacy, state.legacy2].map(name => codex.legacies?.find(l => l.name === name)?.grants_faction).find(k => !!k && k !== brought)
    ?? codex.intrinsic_allies?.find(k => k !== brought) ?? (chamberMilitantOrdo(codex.faction, state.archetype) ? 'inquisition' : undefined);
  return { brought, granted, always: codex.base_allied ?? [], side: getAssassinAccessAlignment(codex.faction), single: rule?.grantsAssassin };
}

/**
 * The units of another codex that nothing opens to this detachment any more: the archetype or the Legacy that brought them was changed and they
 * stayed on the list, legal to every other check. (A Legendary Retinue, the Iron Lord's guard and what another unit brings have checks of their own.)
 */
export function strandedUnits(codex: FactionData, state: ArmyState, rule: ArchetypeRule | null): RosterEntry[] {
  const { brought, granted, always, side, single } = openedCodices(codex, state, rule);
  const open = new Set([brought, granted, ...always, ...(side || single ? ['assassins'] : [])]);
  return state.army.filter(e => e.factionSource && !e.retinue && !e.ironLordGuard && !e.broughtBy && !open.has(e.factionSource));
}

/**
 * The units a detachment may choose, by slot: its codex, what its archetype, Legacy or codex brings from another one, and the Assassins. The main
 * army and the allied detachment both ask here (`state` is the detachment's own, see detachment.ts stateFor), so an archetype opens and closes the
 * same units in either. `host` is the main army an allied detachment stands with (the Horus Heresy books leave units out by it). What only the main army's plan has (Legendary Retinue, units brought by a unit, the Iron Lord's vehicle) is added by the panel.
 */
export function detachmentUnits(codex: FactionData, state: ArmyState, rule: ArchetypeRule | null, own: RosterEntry[], host?: { faction: string; archetype: string }): Record<string, SlotEntry[]> {
  const { archetype } = state;
  const out: Record<string, SlotEntry[]> = Object.fromEntries(SLOT_ORDER.map(s => [s, []]));
  const put = (name: string, printedSlot: string, u: Unit, extra: Partial<SlotEntry> = {}) =>
    out[getEffectiveSlot(name, printedSlot, rule)]?.push({ name, minCost: u.min_cost, ...extra });
  const each = (from: Pick<FactionData, 'slot_to_units' | 'units'> | undefined, take: (name: string, slot: string, u: Unit) => void) => {
    for (const [slot, names] of Object.entries(from?.slot_to_units ?? {})) for (const name of names) { const u = from!.units[name]; if (u) take(name, slot, u); }
  };

  // Item names across the whole roster (ArmoryItem.requires_army_item: an "Ordo Xenos" Inquisitor opens the gated units), plus the Ordos that
  // the Legacy or the "Chamber Militant" archetype opens by itself.
  const ordos = openedOrdos(state.army, codex.faction, state);

  // Horus Heresy: a unit of another Legion, or of the other Allegiance, than the detachment's is not offered.
  const heresyGate = (book: Pick<FactionData, 'units'> & Partial<Pick<FactionData, 'legacies' | 'faction'>> | undefined, slug: string | undefined, choices: Parameters<typeof heresyView>[1], by: { faction: string; archetype: string } | undefined) => {
    if (!isHeresyBook(book?.faction)) return () => true;
    const taken = heresyUnits(own.filter(e => (e.factionSource ?? '') === (slug ?? '')), e => book!.units[e.unitName], () => []);
    const heresyBook = { legacies: book!.legacies ?? [] };
    const view = heresyView(heresyBook, choices, taken, by?.faction, by?.archetype);
    return (u: Unit) => heresyAllows(u, heresyBook, view);
  };
  const mayServe = heresyGate(codex, undefined, state, host);

  each(codex, (name, slot, u) => {
    if (!isUnitAllowed(name, u, rule, slot) || isArmyItemGateBlocked(u, ordos) || !mayServe(u)) return;
    put(name, slot, u, { disabledReason: movementBlockReason(u, rule, codex) ?? ctanShardCapBlockReason(name, codex.faction, own)
      ?? pointCapBlockReason(u, state.pointLimit, own) ?? engagementGateBlockReason(u, state.engagement) ?? undefined });
  });

  // Brought by the archetype.
  const { brought, granted, always, side, single } = openedCodices(codex, state, rule);
  const mayBeBrought = heresyGate(brought ? codex.allied?.[brought] : undefined, brought ?? undefined, { ...state, archetype: '', legacy: '', legacy2: '', legacy3: '' }, { faction: codex.faction, archetype: archetype ?? '' });
  if (brought) each(codex.allied?.[brought], (name, slot, u) => {
    if (!mayBeBrought(u)) return;
    if (rule.alliedUnitsOnly?.length && !rule.alliedUnitsOnly.includes(name)) return;
    if (rule.alliedMarkFilter === 'forced' && (!u.locked_mark || u.locked_mark !== rule.forcedMark)) return;
    // Until an HQ carries a Mark the army's is the default 'Undivided', which would hide every Mark-locked Daemon (Daemonkin, GH#271). The validator demands one shared Mark.
    if (rule.alliedMarkFilter === 'hq_mark' && u.locked_mark && state.hqMark !== 'Undivided' && u.locked_mark !== state.hqMark) return;
    put(name, slot, u, { factionSource: brought, injected: true });
  });

  // Granted "as if they were part of the army": by a Legacy (Legacy of the Alien Hunters -> Inquisition), by the codex (Witch hunters) or by Chamber Militant.
  if (granted) each(codex.allied?.[granted], (name, slot, u) => put(name, slot, u, { factionSource: granted, injected: true }));

  // Always available, as allies.
  for (const key of always) {
    if (key !== brought && key !== granted) each(codex.allied?.[key], (name, slot, u) => put(name, slot, u, { factionSource: key }));
  }

  // The Assassins' own grant: "Cults Abominatioe" (any Chaos army) / "Execution Force" (any Imperial army). See getAssassinAccessAlignment.
  const temple = codex.allied?.['assassins'];
  if ((side || single) && temple) for (const name of side ? temple.slot_to_units['Elites'] ?? [] : [single!]) {
    const u = temple.units[name];
    if (u) put(name, 'Elites', u, { factionSource: 'assassins', injected: true, groupLabel: side ? assassinAccessGroupLabel(side) : cleanArchetypeName(archetype ?? '') });
  }
  return out;
}
