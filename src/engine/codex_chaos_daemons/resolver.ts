import type { FactionResolverFn } from '../resolver';
import { findArmoryItem } from '../resolver';
import { effectiveArchetypeFor, resolveUnit } from '../points';
import { hasAllMarksVariant } from '../slotOverrides';
import { codexFor, datasheetCodex } from '../detachment';
import { namedOwnText } from '../loadout';
import { markAbilityLine } from '../../lib/markMods';

export const SACRED_NUMBERS: Record<string, number> = {
  Khorne: 8, Nurgle: 7, Slaanesh: 6, Tzeentch: 9,
};

/** The units each archetype of the god reaches: "Your HQ models", "each model with the Mark of Khorne", "Psychic powers", "Your units". */
const ARCHETYPE_REACHES: Record<string, (u: { hq: boolean; mark: string | null | undefined; psyker: boolean }) => boolean> = {
  'Figureheads of The Dark Princeˢ': u => u.hq,
  'Goretideᴷ': u => u.mark === 'Khorne',
  'Host Duplicitousᵀ': u => u.psyker,
  'Popping Plagueᴺ': () => true,
};

export const cdResolve: FactionResolverFn = (base, item, unit, state, data) => {
  // ── Favored Units ────────────────────────────────────────────────────────────
  // A unit is Favored when its size is a multiple of the mark's sacred number AND
  // it has a "squad leader" model to receive the +1 Attack/personal icon (a second
  // model entry, e.g. Bloodreaper/Bloodhunter — see chaos_daemons.md §4e). Nurglings
  // is a single-model "Mindless"/"Swarm" entry with no such leader profile, so it
  // cannot be Favored — same pattern as CSM's Poxwalkers (codex_csm/resolver.ts).
  const isFavored =
    !!base.effectiveMark &&
    base.effectiveMark !== 'Undivided' &&
    SACRED_NUMBERS[base.effectiveMark] != null &&
    item.size > 0 &&
    item.size % SACRED_NUMBERS[base.effectiveMark] === 0 &&
    // Reference rows (max 0: Blue Horrors' Brimstone Horror) are not models you can field, so they are not a leader. Counting
    // them made all 9 Blue Horrors the "squad leader" and every one gained +1 Attack (GH#319).
    unit.models.filter(m => m.max > 0).length > 1;

  const injectedAbilities = [...base.injectedAbilities];
  const injectedRuleNotes = [...base.injectedRuleNotes];

  // Favored: auto-grant Personal Icon to squad leader
  if (isFavored) {
    injectedAbilities.push(namedOwnText(datasheetCodex(item, state.alliedFaction, data), 'Personal icon'));
  }

  // ── Ascended Daemon Prince ────────────────────────────────────────────────────
  // When the variant is active the DP moves from Heavy Support → HQ and gains
  // several rule changes (already reflected in the variant model's stats/abilities).
  let effectiveSlot = base.effectiveSlot;
  if (
    base.effectiveSlot === 'Heavy Support' &&
    base.variantActive &&
    base.variant?.name === 'Ascended Daemon Prince'
  ) {
    effectiveSlot = 'HQ';
  }

  // ── Ascended Daemon Prince: all Marks ─────────────────────────────────────────
  // Its profile already carries the Marks' stats, but the Mark of Tzeentch's own rules still apply:
  // "The model gains the Warded ability. A character model from the HQ slot or a Monstrous Creature becomes a psyker and
  // knows 1 power from any discipline. If the model is already a psyker, instead it can manifest and
  // deny an additional power per turn." (Reported 2026-10-08: it was psyker 1 or none, never 2.)
  if (hasAllMarksVariant(item, unit)) {
    const line = markAbilityLine('Tzeentch', unit, { hq: true, psyker: !!base.isOptionalPsyker });
    if (line) injectedAbilities.push(line);
  }

  // ── What its archetype does to this unit, in the sheet's own words ────────────
  const archetype = effectiveArchetypeFor(item, state);
  const reached = ARCHETYPE_REACHES[archetype]?.({ hq: effectiveSlot === 'HQ', mark: base.effectiveMark, psyker: base.effectivePsyker });
  const says = reached && codexFor(item, state.alliedFaction, data).archetypes.find(a => a.name === archetype)?.desc;
  if (says) injectedRuleNotes.push(`${archetype}: ${says.replace(/^\s*-\s*/, '')}`);

  // ── Locus auras (joined Herald → attached unit) ──────────────────────────────
  // Every god Herald's "Locus of X" ability (Bloodmaster/Poxbringer/Tranceweaver/Changecaster)
  // plus Sloppity Bilepiper's "Disease of Mirth" reads "The model AND ITS ATTACHED UNIT
  // gain/get/can ..." — verbatim datasheet text, but the engine only ever surfaced it on the
  // Herald's own card, never on the unit it joins. Mirrors the CSM "Zombie lord" fix
  // (codex_csm/resolver.ts) but generic: find whoever is joined to THIS entry and relay any of
  // its "attached unit" abilities here, verbatim (no rule-text synthesis — just relabelled).
  const joiner = state.army.find(e => e.joinedToUnit === item.id);
  const joinerUnit = joiner ? resolveUnit(joiner, data) : null;
  if (joinerUnit) {
    for (const a of joinerUnit.abilities ?? []) {
      if (/\battached unit\b/i.test(a)) {
        injectedAbilities.push(`(from attached ${joinerUnit.name}) ${a}`);
      }
    }
    // Same "attached unit" wording also appears on 4 General Armoury items (Cloud of flies,
    // Spiked Armor, Thrill Seeker, Unbound fury) — each priced for either a unit buying it for
    // itself (p_unit) or a Character buying it to buff whatever it joins (p_char). The joiner is
    // a Character by definition (only Characters can join), so any such item in their own
    // armory relays here the same way the datasheet Loci do above.
    // When the joiner is an allied unit (e.g. a CD Herald in a CSM+CD army), look up its armory
    // items in its own faction's data — `data` here is the PRIMARY faction's FactionData, so a
    // direct `findArmoryItem(data, sel)` would search the wrong armory and silently return undefined.
    const joinerArmoryData = joiner!.factionSource
      ? ((data.allied?.[joiner!.factionSource] ?? data) as typeof data)
      : data;
    for (const sel of joiner!.armory ?? []) {
      const armItem = findArmoryItem(joinerArmoryData, sel);
      if (armItem?.desc && /\battached unit\b/i.test(armItem.desc)) {
        injectedAbilities.push(`(from attached ${joinerUnit.name}) ${armItem.desc}`);
      }
    }
  }

  // ── Entourage / Herald / Bound Beast ─────────────────────────────────────────
  // Slot adjustments are handled in validators.ts (computeCdFreeSlots) and
  // SlotPanel.tsx — they affect the slot *count* seen by the engine, not the
  // unit's own profile, so no per-unit injection is needed here.

  return { ...base, effectiveSlot, isFavored, injectedAbilities, injectedRuleNotes };
};
