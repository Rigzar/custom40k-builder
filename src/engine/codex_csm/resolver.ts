import type { FactionResolverFn } from '../resolver';
import { championHasArmoryAccess } from '../../data/armoryAccess';
import { datasheetCodex } from '../detachment';
import { namedOwnText } from '../loadout';

const SACRED_NUMBERS: Record<string, number> = {
  Khorne: 8, Nurgle: 7, Slaanesh: 6, Tzeentch: 9,
};

export const csmResolve: FactionResolverFn = (base, item, unit, state, data) => {
  // Favored Units grants its bonus to the unit's "squad leader" — a single model with
  // sole access to the armory. Units with neither armory nor champion armory access
  // (e.g. Poxwalkers) have no such model, so they cannot be Favored.
  // The squad leader is ONE model with sole access to the Armory (Index: "Squad leaders are single models within a unit that have
  // sole access to the armory"). Where the leader only gets that access from an upgrade (Aspiring Champion, Traitor Sergeant,
  // Mutant Boss: a `variant_models` row), the upgrade has to be taken; a unit whose every model has access (Chosen) has no single
  // leader. GH#309 (DemonGyro): 8 plain Chaos Space Marines were Favored with no Aspiring Champion.
  const hasArmoryLeader = unit.variant_models?.length ? base.variantActive : !!championHasArmoryAccess(unit);
  const isFavored =
    !!base.effectiveMark &&
    base.effectiveMark !== 'Undivided' &&
    SACRED_NUMBERS[base.effectiveMark] != null &&
    item.size > 0 &&
    item.size % SACRED_NUMBERS[base.effectiveMark] === 0 &&
    hasArmoryLeader;

  const injectedAbilities = [...base.injectedAbilities];
  // Favored Units: "Squad leaders receive +1 attack and a personal icon" (Chaos Space Marines sheet, Index). The +1 Attack is
  // applied on the leader's row; the icon was never shown for CSM, while Chaos Daemons already print it. Uses the Armory's own
  // "Personal icon" wording.
  if (isFavored) {
    injectedAbilities.push(namedOwnText(datasheetCodex(item, state.alliedFaction, data), 'Personal icon'));
  }

  // ── Mark ability injections for non-locked, player-selected marks ────────────
  // "Zombie lord" (Nurgle Armoury): "All Poxwalker models from an attached unit gain +1
  // Strength." — an aura granted by a JOINED character, not the bearer's own profile, so it
  // can't be found on `item`/`unit` alone; it requires looking at the army-wide roster for a
  // character whose `joinedToUnit` points at THIS entry. Mirrors how `traitStatMods` already
  // feeds the displayed stat-mod pipeline (see UnitCard.tsx), just sourced from a different unit.
  const traitStatMods = [...base.traitStatMods];
  if (unit.name === 'Poxwalkers') {
    const bearer = state.army.find(e => e.joinedToUnit === item.id && e.armory.some(a => a.itemName === 'Zombie lord'));
    if (bearer) {
      traitStatMods.push({ stat: 'S', delta: 1 });
      injectedAbilities.push(namedOwnText(data, 'Zombie lord'));
    }
  }

  return { ...base, isFavored, injectedAbilities, traitStatMods };
};
