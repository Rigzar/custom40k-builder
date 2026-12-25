import type { DroneType, FactionData, Unit } from '../types/data';
import type { RosterEntry } from '../types/army';

/** See ResolvedProfile.attachedDrones doc comment. */
export function attachedDrones(unit: Unit, item: RosterEntry, data: FactionData): Array<{ drone: DroneType; count: number }> {
  if (!data.drones || data.drones.length === 0) return [];
  const counts = new Map<string, number>();
  unit.option_groups.forEach((g, gi) => {
    g.choices.forEach((c, ci) => {
      const qty = item.optionQty?.[gi]?.[ci];
      if (!qty) return;
      if (!data.drones!.some(d => d.name === c.name)) return;
      counts.set(c.name, (counts.get(c.name) ?? 0) + qty);
    });
  });
  // Drones that come WITH the datasheet ("A Ghostkeel Shas'vre is equipped with: ...; 2 Stealth Drones") are not an option, so the loop above never saw them
  // (Discord, Dave, 2026-11-13: "Ghostkeels come with 2x stealth drones, which don't show"). Counted here from the loadout sentence.
  for (const d of data.drones!) {
    if (counts.has(d.name) || !unit.equipped_with) continue;
    const esc = d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = unit.equipped_with.match(new RegExp('(?:(\\d+)\\s+)?' + esc + 's?\\b', 'i'));
    if (m) counts.set(d.name, m[1] ? parseInt(m[1], 10) : 1);
  }
  if (counts.size === 0) return [];
  return [...counts.entries()]
    .map(([name, count]) => ({ drone: data.drones!.find(d => d.name === name)!, count }))
    .filter(e => e.count > 0);
}
