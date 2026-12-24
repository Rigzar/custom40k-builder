import type { FactionData, Unit } from '../types/data';
import { useArmyStore } from '../store/army';
import { resolveUnitProfile } from './resolver';

/**
 * Custom40k Missions (Skirmish), Stat & Equipment Caps: "No weapon may have or gain Damage 3 or better from equipment or abilities."
 * The author settled that the PRINTED datasheet counts (2026-09-19, "Yes, datasheet included"), so a weapon the unit carries from the
 * start with Damage 3+ takes the unit out, the same as a 2+ armour save does. The validator reads it off the resolved profile of the
 * roster entry (that covers every option and Armory item that was bought); the catalogue's "hide units not legal in Skirmish" switch reads
 * it here, off the unit as it starts: minimum models, nothing bought.
 *
 * A weapon with several range bands counts if ANY band has Damage 3+ (the Conversion beamer's long range is D3, TeCrisis, Discord 2026-12-15).
 */
export const SKIRMISH_MAX_WEAPON_DAMAGE = 2;

/** The weapon rows of a resolved profile with Damage above the Skirmish cap. Rows bought from the Armory are skipped: the validator names them by item. */
export function skirmishBigWeapons(rp: { weaponGroups?: { weapons: { name: string; d: string; fromArmory?: boolean }[] }[] }): { name: string; d: number }[] {
  const out: { name: string; d: number }[] = [];
  for (const g of rp.weaponGroups ?? []) for (const w of g.weapons) {
    if (w.fromArmory) continue;
    const d = parseInt(String(w.d), 10);
    if (Number.isFinite(d) && d > SKIRMISH_MAX_WEAPON_DAMAGE && !out.some(o => o.name === w.name)) out.push({ name: w.name, d });
  }
  return out;
}

const startCache = new WeakMap<Unit, boolean>();

/** True when the unit, as it starts, carries a weapon with Damage 3+. Cached per datasheet; a unit that cannot be resolved is read as fine. */
export function skirmishStartsWithBigWeapon(u: Unit, data: FactionData): boolean {
  const hit = startCache.get(u);
  if (hit !== undefined) return hit;
  let res: boolean;
  try {
    const size = (u.models ?? []).reduce((a, m) => a + (m.min ?? 0), 0) || 1;
    const rp = resolveUnitProfile(
      { id: 'skirmish-start', unitName: u.name, slot: u.slot, size, mark: null, traits: [], optionQty: {}, armory: [], powers: [], prayers: [], pacts: [], modelSizes: null } as never,
      u, { ...useArmyStore.getState(), data, traitPool: [] } as never, data);
    res = skirmishBigWeapons(rp as never).length > 0;
  } catch { res = false; }
  startCache.set(u, res);
  return res;
}
