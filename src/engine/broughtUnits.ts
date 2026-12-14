/**
 * Units that bring units of ANOTHER codex with them (`Unit.brings_units`).
 *
 * First user: the Horus Heresy Overseer. Sheet text, verbatim:
 *   "The following units must be selected for each Overseer. All selections including the Overseer occupy a single
 *    Elites slot and count as Elites: 1-3 Troops units of the Imperial Guard."
 *
 * Same idea as the Legendary Retinue (legendaryRetinue.ts) and the Iron Lord Legacy (ironLordGuard.ts), but the rule lives on the
 * DATASHEET of the unit that brings them instead of in a table in its own file: which codex, which of its slots, how many per copy.
 *
 * Every brought unit is an ordinary roster entry of its own codex (`factionSource`, `ownArmy`), linked to the unit that brought it
 * through `broughtBy`. It prices, resolves and shops in its own armoury like any native ally and costs no slot of its own: it sits in
 * the slot of the unit that brought it, the way a Platoon Command Squad's members sit in the Platoon's single Troops slot.
 */
import type { RosterEntry } from '../types/army';
import type { BringsUnits, FactionData, Unit } from '../types/data';

/** The codex keys whose units some unit of this army brings with it ([] when none does). Loaded like any other extra faction. */
export function broughtFactionKeys(data: Pick<FactionData, 'units'> | null | undefined): string[] {
  const keys = new Set<string>();
  for (const u of Object.values(data?.units ?? {})) if (u.brings_units?.faction) keys.add(u.brings_units.faction);
  return [...keys];
}

/** The unit that brought `item`, while it is still in the army (a stale link is ignored, like a Platoon's). */
export function broughtAnchor(item: Pick<RosterEntry, 'broughtBy'>, army: RosterEntry[]): RosterEntry | undefined {
  return item.broughtBy ? army.find(e => e.id === item.broughtBy) : undefined;
}

export const isBrought = (item: Pick<RosterEntry, 'broughtBy'>, army: RosterEntry[]): boolean => !!broughtAnchor(item, army);

/** How many units this copy of the bringing unit has brought so far. */
export function broughtCount(army: RosterEntry[], anchorId: string): number {
  return army.filter(e => e.broughtBy === anchorId).length;
}

/** Roster entries of the MAIN army whose datasheet brings units, with the rule they carry. */
export function bringers(army: RosterEntry[], units: Record<string, Unit>): { entry: RosterEntry; rule: BringsUnits }[] {
  const out: { entry: RosterEntry; rule: BringsUnits }[] = [];
  for (const e of army) {
    if (e.factionSource && !e.ownArmy) continue;
    const rule = (e.factionSource ? undefined : units[e.unitName])?.brings_units;
    if (rule) out.push({ entry: e, rule });
  }
  return out;
}

/** The first copy of the bringing unit `bringerName` that can still take one more unit, or undefined when every copy is full / none exists. */
export function bringerWithRoom(army: RosterEntry[], units: Record<string, Unit>, bringerName: string): RosterEntry | undefined {
  return bringers(army, units).find(b => b.entry.unitName === bringerName && broughtCount(army, b.entry.id) < b.rule.max)?.entry;
}

/** The unit names of `fd` (the codex a unit brings units from) that this rule lets it bring, in the codex's own slot order. */
export function broughtEligibleNames(fd: Pick<FactionData, 'slot_to_units'>, rule: BringsUnits): string[] {
  const fromSlot = rule.from_slot ? (fd.slot_to_units[rule.from_slot] ?? []) : Object.values(fd.slot_to_units).flat();
  return rule.only ? fromSlot.filter(n => rule.only!.includes(n)) : fromSlot;
}

export interface BroughtProblem {
  kind: 'min' | 'max' | 'orphan';
  /** The bringing unit (`Overseer`), or for an orphan the brought unit itself. */
  unit: string;
  label: string;
  have: number;
  min: number;
  max: number;
}

/**
 * "must be selected for each X" - a minimum AND a maximum per copy - and a brought unit whose bringer is no longer in the army.
 * Counted per copy, so two Overseers need two to six units between them and each one is checked on its own.
 */
export function broughtProblems(army: RosterEntry[], units: Record<string, Unit>): BroughtProblem[] {
  const out: BroughtProblem[] = [];
  for (const { entry, rule } of bringers(army, units)) {
    const have = broughtCount(army, entry.id);
    const label = rule.label ?? rule.faction;
    if (have < rule.min) out.push({ kind: 'min', unit: entry.unitName, label, have, min: rule.min, max: rule.max });
    if (have > rule.max) out.push({ kind: 'max', unit: entry.unitName, label, have, min: rule.min, max: rule.max });
  }
  for (const e of army) {
    if (e.broughtBy && !broughtAnchor(e, army)) out.push({ kind: 'orphan', unit: e.unitName, label: e.unitName, have: 0, min: 0, max: 0 });
  }
  return out;
}
