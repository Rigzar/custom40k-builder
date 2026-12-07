import type { FactionResolverFn } from '../resolver';
import { applyVehicleWeaponOverrides, applyEquippedWithOverride } from './archetypes/weapon-overrides';
import { effectiveArchetypeFor } from '../points';
import { championHasArmoryAccess } from '../../data/armoryAccess';

const SACRED_NUMBERS: Record<string, number> = {
  Khorne: 8, Nurgle: 7, Slaanesh: 6, Tzeentch: 9,
};

function applyArchetypeWeaponDisplay(weapons: import('../../types/data').Weapon[], unit: import('../../types/data').Unit, archetype: string) {
  let ws = unit.is_vehicle ? applyVehicleWeaponOverrides(weapons, archetype) : weapons;
  if (archetype === 'Plaguehost') {
    ws = ws.map(w =>
      w.name === 'Frag grenade'
        ? { ...w, name: 'Blight grenades', abilities: w.abilities && w.abilities !== '-' ? `${w.abilities}, Poison(4+)` : 'Poison(4+)' }
        : w
    );
  }
  return ws;
}

export const csmResolve: FactionResolverFn = (base, item, unit, state, data) => {
  // An Allied Detachment whose own faction is CSM uses ITS OWN archetype, not the primary army's
  // — same scope rule as resolveBase's effectiveMark/effectiveSlot.
  const effectiveArchetype = effectiveArchetypeFor(item, state);
  const equippedWith = unit.is_vehicle
    ? applyEquippedWithOverride(base.equippedWith, effectiveArchetype)
    : base.equippedWith;

  // Archetype renames (Plaguehost's "Combi-flamer" → "Combi-plague belcher", etc.) must NOT be
  // baked into `weapons` here — computeWeaponsToShow gates optional weapons by matching choice
  // names from unit.option_groups against the ORIGINAL weapon names; renaming first breaks that
  // match (the weapon becomes permanently hidden, or permanently shown if it was the default).
  // Instead, stash the rename as a post-gating transform (see ResolvedProfile.weaponDisplayOverride).
  const weapons = base.weapons;
  const weaponDisplayOverride = (ws: import('../../types/data').Weapon[]) => applyArchetypeWeaponDisplay(ws, unit, effectiveArchetype);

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
    const icon = (data.armory_general?.equipment ?? []).find(e => e.name === 'Personal icon');
    if (icon?.desc) injectedAbilities.push('Personal icon (Favored): ' + icon.desc);
  }

  // ── Mark ability injections for non-locked, player-selected marks ────────────
  // statModMark is set only for user-selected marks (locked-mark units already have
  // stats baked into their profile). We inject visible reminders of what each mark does.
  if (base.statModMark && !base.blackCrusadeChampion) {
    const isChar = unit.is_character;
    const isMon  = unit.is_monster;
    const isVeh  = unit.is_vehicle;

    if (base.statModMark === 'Khorne') {
      if (isVeh)              injectedAbilities.push('Mark of Khorne: Tank Shock causes double hits');
      else if (isChar || isMon) injectedAbilities.push('Mark of Khorne: +1 Attack, +1 Strength');
      else                    injectedAbilities.push('Mark of Khorne: +1 Attack');

    } else if (base.statModMark === 'Nurgle') {
      if (isVeh)              injectedAbilities.push('Mark of Nurgle: Roll 2D6 during each Reinforce phase; 7+ removes Crew Shaken / Engine Damage / Weapon Damage or restores 1 HP');
      else if (isChar || isMon) injectedAbilities.push('Mark of Nurgle: +1 Toughness, +1 Wound');
      else                    injectedAbilities.push('Mark of Nurgle: +1 Toughness');

    } else if (base.statModMark === 'Slaanesh') {
      if (isVeh)              injectedAbilities.push('Mark of Slaanesh: Enemy units within 18″ suffer −1 Leadership (−2 within 9″)');
      else if (isChar || isMon) injectedAbilities.push('Mark of Slaanesh: +1 Initiative, +2″ Movement');
      else                    injectedAbilities.push('Mark of Slaanesh: +1 Initiative');

    } else if (base.statModMark === 'Tzeentch') {
      if (!unit.abilities.some(a => a.toLowerCase().includes('warded'))) {
        // Warded is the base benefit; vehicles and char/monsters get additional bonuses
        if (isVeh) {
          injectedAbilities.push('Mark of Tzeentch: Warded · Gains a Warpflamer (9″ Assault4 S4 AP−1)');
        } else if (((isChar && base.effectiveSlot === 'HQ') || isMon) && unit.is_psyker) {
          injectedAbilities.push('Mark of Tzeentch: Warded · +1 psychic power & deny per turn');
        } else if ((isChar && base.effectiveSlot === 'HQ') || isMon) {
          injectedAbilities.push('Mark of Tzeentch: Warded · Becomes a psyker (1 power from any discipline)');
        } else {
          injectedAbilities.push('Warded');
        }
      }
    }
  }

  // ── Black Crusade champion: inject all four god mark bonuses simultaneously ──
  // Note: we do NOT fall through to the block above — BC champion gets its own
  // combined display regardless of which mark (if any) the unit itself has.
  if (base.blackCrusadeChampion) {
    const isChar = unit.is_character;
    const isVeh  = unit.is_vehicle;

    injectedAbilities.push(
      isVeh ? 'Mark of Khorne: Tank Shock causes double hits'
      : isChar ? 'Mark of Khorne: +1 Strength'
      : 'Mark of Khorne: +1 Attack',
    );
    injectedAbilities.push(
      isVeh ? 'Mark of Nurgle: Recover damage during Reinforce (2D6, 7+)'
      : isChar ? 'Mark of Nurgle: +1 Wound'
      : 'Mark of Nurgle: +1 Toughness',
    );
    injectedAbilities.push(
      isVeh ? 'Mark of Slaanesh: Enemy units within 18″ suffer -1 Leadership (-2 within 9″)'
      : isChar ? 'Mark of Slaanesh: +2″ Movement'
      : 'Mark of Slaanesh: +1 Initiative',
    );
    if (isVeh) {
      injectedAbilities.push('Mark of Tzeentch: Warded · Gains a Warpflamer (9″ Assault4 S4 AP−1)');
    } else {
      injectedAbilities.push(
        isChar && unit.is_psyker
          ? 'Mark of Tzeentch: Warded · +1 psychic power per turn'
          : isChar
            ? 'Mark of Tzeentch: Warded · Psyker(1)'
            : 'Mark of Tzeentch: Warded',
      );
    }
  }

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
      injectedAbilities.push('Zombie lord (attached): +1 Strength');
    }
  }

  return { ...base, equippedWith, weapons, weaponDisplayOverride, isFavored, injectedAbilities, traitStatMods };
};
