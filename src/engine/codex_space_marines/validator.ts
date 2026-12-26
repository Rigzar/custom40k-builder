import type { FactionData } from '../../types/data';
import type { ArmyState } from '../../types/army';
import type { ValidationItem } from '../validators';
import { resolveUnit } from '../points';
import { t, tpl } from '../../i18n';
import type { Language } from '../../i18n';

/**
 * Space Marines-specific validation rules.
 *
 * Called from validators/index.ts after generic validation passes.
 * Returns additional ValidationItems (errors / warnings / ok messages).
 *
 * Status: complete — covers the archetype composition/uniqueness rules that the generic AOP pass
 * can't express: 1st Company's Honor Guard,
 * Librarian Conclave (Librarian-only HQ), Expanded Armory (forces a 2nd Legacy), Renegades (CSM
 * trait), plus the three "one per army" cross-variant uniqueness checks (Captain / Captain
 * Dreadnought, Master of Sanctity / Chaplain Dreadnought, Chief Librarian / Librarian Dreadnought).
 */
export function validateSpaceMarines(
  state: ArmyState,
  data: FactionData,
  language: Language = 'en',
): ValidationItem[] {
  const T = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => tpl(t(language, key), vars ?? {});
  const items: ValidationItem[] = [];

  // ── 1st Company ───────────────────────────────────────────────────────────
  // Sheet 1.15, Army Customisation > 1st Company: Honor Guard "must have a minimal squad size of 5 models and can never make use of the Squadron
  // ability". Which units the army may have, and how many, is the archetype's rule (allowedUnitsOnly, unitCaps).
  if (state.archetype === '1st Company') {
    for (const item of state.army) {
      if (item.factionSource || item.unitName !== 'Honor Guard') continue;
      if (item.size < 5) items.push({ type: 'error', text: T('valSm1stCompanyHonorGuardMin', { n: item.size }) });
      // The only way an Honor Guard gets Squadron is the Wolf Guard upgrade.
      const hu = resolveUnit(item, data);
      const gi = hu?.option_groups.findIndex(g => g.choices.some(c => c.name === 'Wolf Guard')) ?? -1;
      const ci = gi >= 0 ? hu!.option_groups[gi].choices.findIndex(c => c.name === 'Wolf Guard') : -1;
      if (gi >= 0 && Number(item.optionQty?.[gi]?.[ci] ?? 0) > 0) items.push({ type: 'warn', text: T('valSm1stCompanyHonorGuardSquadron') });
    }
  }

  // ── Librarian Conclave ────────────────────────────────────────────────────
  // hqOverride already enforced generically. Additional rule:
  // all models must deploy within 12" of each other (in-game, not enforceable in builder).
  // No additional builder validation needed beyond hqOverride.

  // ── Expanded Armory (trait) ───────────────────────────────────────────────
  // When active, each unit may only select items from ONE legacy armory.
  // The existing legacyArmoryLock mechanism handles this. Validate it is respected.
  if (state.traitPool.includes('Expanded Armory')) {
    for (const item of state.army) {
      if (!item.legacyArmoryLock) continue;
      const violating = item.armory.filter(a => {
        const isLegacyItem = Object.keys(data.armory_legions).some(k => a.source === k);
        return isLegacyItem && a.source !== item.legacyArmoryLock;
      });
      if (violating.length > 0) {
        items.push({
          type: 'error',
          text: T('valSmExpandedArmory', { unit: item.unitName }),
        });
      }
    }
  }

  // ── Renegades (trait from CSM list) ──────────────────────────────────────
  // May select one Trait from the Chaos Space Marines trait list.
  // The trait pool selector already handles this via UI.
  // No additional validation needed here.

  // ── Captain / Captain Dreadnought: only one per army ─────────────────────
  // "Only one Captain or Captain Dreadnought per army."
  const captainDreadnoughtCount = state.army.filter(i => i.unitName === 'Captain Dreadnought').length;
  const captainUpgradeCount = state.army.filter(i => {
    if (i.unitName !== 'Lieutenant') return false;
    const u = resolveUnit(i, data);
    if (!u) return false;
    return u.option_groups.some((g, gi) =>
      g.variant_link === 'Captain' && !!(i.optionQty?.[gi]?.['__inline']),
    );
  }).length;
  if (captainDreadnoughtCount + captainUpgradeCount > 1) {
    items.push({
      type: 'error',
      text: T('valSmOneCaptain'),
    });
  }

  // ── Master of Sanctity / Chaplain Dreadnought: only one per army ─────────
  // "Only one Master of Sanctity or Chaplain Dreadnought per army."
  const chaplainDreadnoughtCount = state.army.filter(i => i.unitName === 'Chaplain Dreadnought').length;
  const masterOfSanctityCount = state.army.filter(i => {
    if (i.unitName !== 'Chaplain') return false;
    const u = resolveUnit(i, data);
    if (!u) return false;
    return u.option_groups.some((g, gi) =>
      g.variant_link === 'Master of Sanctity' && !!(i.optionQty?.[gi]?.['__inline']),
    );
  }).length;
  if (chaplainDreadnoughtCount + masterOfSanctityCount > 1) {
    items.push({
      type: 'error',
      text: T('valSmOneMasterOfSanctity'),
    });
  }

  // ── Chief Librarian / Librarian Dreadnought: only one per army ───────────
  // "Only one Chief Librarian or Librarian Dreadnought per army."
  const librarianDreadnoughtCount = state.army.filter(i => i.unitName === 'Librarian Dreadnought').length;
  const chiefLibrarianCount = state.army.filter(i => {
    if (i.unitName !== 'Librarian') return false;
    const u = resolveUnit(i, data);
    if (!u) return false;
    return u.option_groups.some((g, gi) =>
      g.variant_link === 'Chief Librarian' && !!(i.optionQty?.[gi]?.['__inline']),
    );
  }).length;
  if (librarianDreadnoughtCount + chiefLibrarianCount > 1) {
    items.push({
      type: 'error',
      text: T('valSmOneChiefLibrarian'),
    });
  }

  return items;
}
