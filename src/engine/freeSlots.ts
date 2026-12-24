/**
 * Every rule that takes a unit out of a slot (Entourage, Servitors, Royal Court, ...) and the text-driven ones read from the datasheet.
 * Split out of validators.ts without changing a line of logic; validators.ts re-exports everything here, so every existing import keeps working.
 */
import { isAlliedEntry } from '../types/army';
import type { FactionData, Unit } from '../types/data';
import { computeRetinueFreeSlots } from './legendaryRetinue';
import type { ArmyState, RosterEntry } from '../types/army';
import { resolveUnit } from './points';
import { getArchetypeRule, getEffectiveSlotFor } from './archetypes';
import { applyVariantSlotOverride } from './slotOverrides';
import { textLimitsOf, textDriven, anchorCount, pointsCap, exactAnchor, entryNames } from './textLimits';
import { getAssassinAccessAlignment } from './keywords';
import { ASSASSIN_NAMES, cdHeraldRule, countInfantrySelections } from './slotUsage';

type Rule = ReturnType<typeof getArchetypeRule>;

/**
 * CD-only: compute the HQ slots freed by Entourage and Herald (Bound Beast is read from its own sentence, see textLimits.ts).
 *   Entourage  — per-god: each Greater Daemon frees the number of Heralds of the same god that the sheet's Entourage line names (one, or up to two).
 *   Herald     — remaining heralds pair up, every 2 sharing 1 HQ slot (save = floor(n/2)).
 *
 * Subtract .hq from getSlotUsage() before comparing to limits.
 * .notes can be surfaced as 'ok' validation messages.
 */
export function computeCdFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Chaos Daemons') return { hq: 0, notes: [] };

  const greaterDaemonsByGod: Record<string, number> = {};
  const heraldsByGod: Record<string, number> = {};
  const perGreaterByGod: Record<string, number> = {};
  const pairableByGod: Record<string, number> = {};

  for (const item of army) {
    if (item.factionSource) continue;
    const u = resolveUnit(item, data);
    if (!u) continue;
    // A Herald is NOT a Greater Daemon, however much its rules text talks about one. Entourage
    // reads "For each Greater Daemon of the same Chaos god...", so searching the ability text for
    // "greater daemon" matched every Herald and let each one count as a Greater Daemon of its own
    // god — which freed its own HQ slot, for any god, with no cap that could ever bite (GH#126).
    // `is_monster` is the same proxy ArmoryModal already uses for this exact reason; the Herald
    // test is kept alongside it so a future monstrous Herald could not slip back through.
    const heraldRule = cdHeraldRule(u);
    const isHerald = heraldRule.isHerald;
    // Greater Daemon: contributes Entourage quota for its god
    if (u.is_monster && !isHerald && u.locked_mark) {
      greaterDaemonsByGod[u.locked_mark] = (greaterDaemonsByGod[u.locked_mark] ?? 0) + 1;
    }
    // Herald: heralds that can be freed by Entourage or paired by Herald rule
    if (isHerald && u.locked_mark) {
      heraldsByGod[u.locked_mark] = (heraldsByGod[u.locked_mark] ?? 0) + 1;
      perGreaterByGod[u.locked_mark] = Math.max(perGreaterByGod[u.locked_mark] ?? 0, heraldRule.perGreater);
      if (heraldRule.pairs) pairableByGod[u.locked_mark] = (pairableByGod[u.locked_mark] ?? 0) + 1;
    }
  }

  const notes: string[] = [];

  // ── Entourage: per-god, each Greater Daemon frees up to 2 heralds of that god ───
  let entourageFree = 0;
  const remainingHeraldsByGod: Record<string, number> = { ...heraldsByGod };
  for (const [god, gdCount] of Object.entries(greaterDaemonsByGod)) {
    const heraldsOfGod = remainingHeraldsByGod[god] ?? 0;
    if (heraldsOfGod === 0) continue;
    const freed = Math.min(heraldsOfGod, gdCount * (perGreaterByGod[god] ?? 2));
    entourageFree += freed;
    remainingHeraldsByGod[god] = heraldsOfGod - freed;
    notes.push(`Entourage (${god}): ${freed} herald(s) occupy no HQ slot.`);
  }

  // ── Herald: remaining heralds pair up, every 2 sharing 1 HQ slot ─────────────
  // only the Heralds whose sheet still carries the pairing line ("Herald: Up to two units ... a single HQ choice") can pair up
  const totalRemaining = Object.entries(remainingHeraldsByGod).reduce((s, [god, n]) => s + Math.min(n, pairableByGod[god] ?? 0), 0);
  const heraldSaving = Math.floor(totalRemaining / 2);
  if (heraldSaving > 0) {
    notes.push(
      `Herald: ${totalRemaining} remaining herald(s) share ${Math.ceil(totalRemaining / 2)} HQ slot(s) (${heraldSaving} free).`,
    );
  }

  return { hq: entourageFree + heraldSaving, notes };
}


/**
 * The Assassins' OWN canonical "Special rules" (verbatim, data/source/Assassins ENG/
 * Index.html — see keywords.ts `getAssassinAccessAlignment` for full grounding/citation):
 *   "Cults Abominatioe: Any Chaos army may select either a single Assassin or one of each
 *    for a single Elite slot."
 *   "Execution Force: Any Imperial army may select either a single Assassin or one of each
 *    for a single Elite slot."
 * This is a UNIVERSAL grant — ANY Chaos or Imperial army (not just GK/Sororitas; that was
 * a narrower, separate "access to assassins" clause from Demon Hunters/Witch hunters). The
 * army fields EITHER exactly one Assassin (any one of the 4 types) OR one of each (all 4,
 * one copy each) — and whichever combination is taken occupies a SINGLE Elite slot, not N.
 * This collapses N picks → 1 slot (mirrors computeCdFreeSlots' pattern); the legality of
 * the *composition* itself (1 vs one-of-each, no other combo) is enforced by a dedicated
 * validator. Both gate on `getAssassinAccessAlignment` and count only `factionSource ===
 * 'assassins'` entries — the units are injected (own-army, no [Allied] badge) into Elites
 * for any qualifying faction via the generic `data.allied['assassins']` catalog (see
 * SlotPanel.tsx), NOT copied natively per-faction (avoids ~9-faction data duplication).
 */
export function computeAssassinFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (!getAssassinAccessAlignment(data.faction)) {
    return { elites: 0, notes: [] };
  }
  let total = 0;
  for (const item of army) {
    if (item.factionSource !== 'assassins') continue;
    if (ASSASSIN_NAMES.includes(item.unitName)) total++;
  }
  if (total === 0) return { elites: 0, notes: [] };
  // `elites: 0` — the exemption is applied to the Assassin ENTRIES themselves, in
  // `advisorExemptIds`. Returning a number here put it in a pool any Elite could draw on (GH#153).
  return {
    elites: 0,
    notes: [`"Cults Abominatioe"/"Execution Force": Assassin selection (${total} unit${total === 1 ? '' : 's'}) occupies a single Elite slot.`],
  };
}

/**
 * Imperial Guard Commissar: ability text/flag says `advisor: true` (copied from the per-HQ
 * "Advisor:" pattern), but its OWN datasheet ratio is "For each Infantry type unit selection,
 * one Commissar may be selected that does not occupy an Elite slot" — anchored to Infantry-type
 * SELECTIONS army-wide, not HQ count. `advisorExemptIds` hardcodes the HQ-count anchor, so it was
 * silently mis-crediting Commissar (e.g. exempting one with 1 HQ and 0 Infantry units, or
 * capping at HQ count regardless of how many Infantry selections are actually present). Fixed at
 * the data level (commissar.ts: `advisor: false`) and given its own correctly-anchored function,
 * reusing the same "strict Infantry selection" definition as the Dedicated Transport AOP cap.
 */
export function computeCommissarFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  state: ArmyState,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Imperial Guard') return { elites: 0, notes: [] };
  const commissarCount = army.filter(i => i.unitName === 'Commissar').length;
  if (commissarCount === 0) return { elites: 0, notes: [] };
  const infantryCount = countInfantrySelections(state, data, false);
  const credited = Math.min(commissarCount, infantryCount);
  const notes = [`Commissar: ${credited} of ${commissarCount} unit${commissarCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Infantry-type selection, have ${infantryCount}).`];
  if (commissarCount > infantryCount) {
    notes.push(`Commissar: ${commissarCount - infantryCount} extra unit${commissarCount - infantryCount === 1 ? '' : 's'} exceed the Infantry-selection ratio and still occupy a normal Elite slot.`);
  }
  // …AND IT CONTRIBUTES NOTHING TO THE POOL, because the exemption has already been applied.
  //
  // GH#159: "For each HQ and Commissar taken together, it causes a non-Character Infantry Elite
  // choice to not use up a slot. Commissars should not exempt other units from their Elite slot."
  // Exactly right, and the cause is that the Commissar was counted TWICE. It is flagged
  // `advisor: true`, so `advisorExemptIds` already drops the Commissar's own entry from the slot
  // COUNT by id — and this function then returned a number that `getSlotUsage`'s caller subtracts
  // from the total, which is a POOL and so lands on whatever Elite happens to be in the list.
  // Reproduced with 1 HQ, 2 Infantry Squads, 1 Commissar and 3 Ogryns: the Commissar's id was
  // exempt AND the pool freed one more slot, which an Ogryn took.
  //
  // The note stays, because it is the only place the player is told the ratio.
  //
  // ONE DIFFERENCE REMAINS, and it errs on the strict side rather than being left silent: the
  // codex anchors this to "each Infantry type unit selection" while `advisorExemptIds` caps every
  // advisor by HQ COUNT. An army with more Infantry selections than HQs — which is most Guard
  // armies — therefore gets fewer Commissar exemptions than the codex allows, never more. Fixing
  // the anchor means giving that function the army state it does not currently receive; logged
  // rather than bolted on, since erring strict cannot make an illegal list look legal.
  return { elites: 0, notes };
}

/**
 * Generic version of computeEldarWarlockFreeSlots' "1 free per 500pts of game size" shape, for
 * archetypes (not unit abilities) that grant it — e.g. Votann Hearthfyre Arsenal's
 * `pointsBasedHqFree`. Every copy of the named unit is eligible (no per-unit inline flag to
 * gate on, unlike Warlocks).
 */
export function computeArchetypeHqFreeSlots(
  army: RosterEntry[],
  rule: Rule,
  pointLimit: number,
): { hq: number; notes: string[] } {
  if (!rule?.pointsBasedHqFree) return { hq: 0, notes: [] };
  const { unitName, perPoints } = rule.pointsBasedHqFree;
  const count = army.filter(i => !i.factionSource && i.unitName === unitName).length;
  if (count === 0) return { hq: 0, notes: [] };
  if (!pointLimit) return { hq: count, notes: [] };
  const cap = Math.floor(pointLimit / perPoints);
  const credited = Math.min(count, cap);
  const notes = [`${unitName}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the HQ slot (1 per ${perPoints}pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (count > cap) {
    notes.push(`${unitName}: ${count - cap} extra unit${count - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * "Up to two Crypteks may be taken for every HQ slot" (Necrons 1.11, Canoptek Court). N copies of
 * the named unit share one HQ slot, so all but every Nth are exempt. The archetype's own note said
 * this from the start and nothing acted on it: a third Cryptek was rejected in a list the sheet
 * allows four of (GH#150).
 */
export function computeArchetypeHqSharedSlots(
  army: RosterEntry[],
  rule: Rule,
): { hq: number; notes: string[] } {
  if (!rule?.hqUnitsPerSlot) return { hq: 0, notes: [] };
  const { unitName, per } = rule.hqUnitsPerSlot;
  const count = army.filter(i => !i.factionSource && i.unitName === unitName).length;
  if (count === 0 || per < 2) return { hq: 0, notes: [] };
  const slotsUsed = Math.ceil(count / per);
  const free = count - slotsUsed;
  if (free <= 0) return { hq: 0, notes: [] };
  return { hq: free, notes: [`${unitName}: up to ${per} may be taken per HQ slot — ${count} of them occupy ${slotsUsed} slot${slotsUsed === 1 ? '' : 's'}.`] };
}

/** All 4 datasheets independently say "An army can contain only one C'tan Shard" (ods-verbatim,
 * Necrons "OPTIONS" row) — confirmed army-wide (not per-name) by Yngir's own wording "One C'tan
 * shard (any kind) counts as an HQ selection." Each datasheet's own option_group is a
 * non-functional placeholder (empty choices, no inline_pts) so this is enforced here instead. */
export const CTAN_SHARD_NAMES = [
  "C'tan Shard",
];

/** Returns a disabled-tooltip reason when adding `unitName` would put a 2nd C'tan Shard (any of
 * the 4 names) in the army, or null when the unit is selectable. Catalog/add-time check, mirrors
 * lowMoveEmbarkBlockReason's "grey it out, don't just note it" pattern. */
export function ctanShardCapBlockReason(unitName: string, faction: string, army: RosterEntry[]): string | null {
  if (faction !== 'Necrons' || !CTAN_SHARD_NAMES.includes(unitName)) return null;
  const existing = army.filter(e => CTAN_SHARD_NAMES.includes(e.unitName)).length;
  if (existing === 0) return null;
  return `An army can contain only one C'tan Shard (any kind) — this army already has one.`;
}

/** "One <unit> may be taken for each full N points of game size" (Index army rule, `Unit.max_per_points`). Grey-out reason for the
 * catalog, or null while the army is under the cap. */
export function pointCapBlockReason(unit: Unit, pointLimit: number, army: RosterEntry[]): string | null {
  if (!unit.max_per_points || !pointLimit) return null;
  const cap = Math.floor(pointLimit / unit.max_per_points);
  const have = army.filter(e => e.unitName === unit.name && !e.factionSource).length;
  return have >= cap ? `Only ${cap} ${unit.name} at ${pointLimit} points (one for each full ${unit.max_per_points}); this army already has ${have}.` : null;
}

/** Returns a disabled-tooltip reason for a unit gated to a specific engagement (e.g. CSM "War
 * Dog" — Escalation.ods's own "Elite" ability grants it an Elite-slot pick instead of the normal
 * Lords of War slot, but it's still an Escalation-supplement unit and must not be selectable
 * outside Epic Battle, the only engagement where Escalation content is active). Mirrors
 * lowMoveEmbarkBlockReason's "grey it out, don't just note it" pattern. */
export function engagementGateBlockReason(unit: Unit, engagement: string): string | null {
  const allowed = unit.requires_engagement;
  if (!allowed) return null;
  const list = Array.isArray(allowed) ? allowed : [allowed];
  if (list.includes(engagement as 'skirmish' | 'pitched' | 'epic')) return null;
  const label: Record<string, string> = { skirmish: 'Skirmish', pitched: 'Pitched Battle', epic: 'Epic Battle' };
  const names = list.map(e => label[e] ?? e).join(' or ');
  return `Only available in ${names} — not in ${label[engagement] ?? engagement}.`;
}

export interface FreeSlotAdjustments {
  hq: number;
  elites: number;
  fa: number;
  hs: number;
  troops: number;
  /** Per-mechanic explanations, in a stable order. Suppressed in Skirmish by the caller. */
  notes: string[];
}

/**
 * Every "this unit does not occupy a slot" mechanic in the game, summed per slot, in ONE place.
 *
 * This used to be two hand-maintained lists — one in `validateArmy`, one in `SlotPanel` — and they
 * drifted: the catalogue's copy was missing the Necron Royal Court, Cryptothralls and Hexmark
 * Destroyer, so it reported the HQ or Elites slot full and greyed out the "+" for units the
 * validator was perfectly happy to accept. Both callers use this now; adding a mechanic here
 * reaches the picker and the validator at once, and neither can fall behind the other again.
 *
 * NOTE: this deliberately does NOT apply the Skirmish rule. Missions (Skirmish, Unit
 * Restrictions) says "All units occupy an Army Organisation slot, even if their rules state
 * otherwise", so both callers zero the whole adjustment in Skirmish — see their `slotAdj`.
 */
/**
 * The "does not occupy an Elite slot" sentences read straight off the datasheet (see textLimits.ts), for the units that
 * had no function of their own. Imperial Guard Preacher: "For each HQ selection, one Preacher may be selected that does
 * not occupy an Elite slot." The credit is the smaller of the units taken and the selections that anchor them.
 */
export function computeTextDrivenFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  rule: ReturnType<typeof getArchetypeRule>,
  pointLimit = 0,
): { hq: number; elites: number; fa: number; hs: number; notes: string[] } {
  const out = { hq: 0, elites: 0, fa: 0, hs: 0, notes: [] as string[] };
  const seen = new Set<string>();
  const SLOT_NAME = { hq: 'HQ', elites: 'Elite', fa: 'Fast Attack', hs: 'Heavy Support' } as const;
  const isHq = (e: RosterEntry) => { const eu = resolveUnit(e, data), slot = getEffectiveSlotFor(e, rule); return (eu ? applyVariantSlotOverride(e, eu, slot, rule) : slot) === 'HQ'; };
  const names = (e: RosterEntry) => entryNames(e, resolveUnit(e, data));
  const shared = new Map<string, { per: number; slot: keyof typeof SLOT_NAME; units: Set<string> }>();
  for (const item of army) {
    if (item.factionSource || seen.has(item.unitName)) continue;
    const u = resolveUnit(item, data);
    if (!u) continue;
    for (const l of textLimitsOf(u)) {
      if (l.kind === 'share') {
        const s = shared.get(l.ability) ?? { per: l.per, slot: l.slot, units: new Set<string>() };
        shared.set(l.ability, { ...s, units: s.units.add(u.name) });
      } else if (l.kind === 'court') {
        seen.add(item.unitName);
        const present = l.steps.filter(s => army.some(e => !e.factionSource && names(e).includes(s.present)));
        if (!present.length) continue;
        const top = present.reduce((a, b) => (b.upTo > a.upTo ? b : a));
        // The unit that IS the Overlord is the one that opens the court: it keeps its own slot.
        const have = army.filter(e => !e.factionSource && e.unitName === item.unitName && !e.declineFreeSlot && !(top.present !== e.unitName && names(e).includes(top.present))).length;
        const got = Math.min(have, top.upTo);
        out[l.slot] += got;
        if (have) out.notes.push(`${u.name}: ${got} of ${have} exempted from the ${SLOT_NAME[l.slot]} slot (${top.present} present, up to ${top.upTo}).`);
        if (have > got) out.notes.push(`${u.name}: ${have - got} extra exceed the cap and still occupy a normal ${SLOT_NAME[l.slot]} slot.`);
      }
    }
    if (seen.has(item.unitName) || !textDriven(data.faction, u.name, 'free')) continue;
    seen.add(item.unitName);
    const lim = textLimitsOf(u).find(l => l.kind === 'free');
    if (!lim || lim.kind !== 'free') continue;
    // A unit the player declined the free slot for (Tyrant Guard Brood) still counts as a unit, but never as one of the exempt ones.
    const have = army.filter(e => !e.factionSource && e.unitName === item.unitName && !e.declineFreeSlot).length;
    if ('points' in lim.anchor) {
      // A cap by game size. No game size set: every copy is free, silently (as the old GSC function did).
      if (!pointLimit) { out[lim.slot] += have; continue; }
      const cap = pointsCap(lim.anchor, pointLimit);
      const got = Math.min(have, cap);
      out[lim.slot] += got;
      out.notes.push(`${u.name}: ${got} of ${have} unit${have === 1 ? '' : 's'} exempted from the ${SLOT_NAME[lim.slot]} slot (1 per ${lim.anchor.started ? 'started ' : ''}${lim.anchor.points}pts of game size, ${pointLimit}pts → max ${cap}).`);
      if (have > cap) out.notes.push(`${u.name}: ${have - cap} extra unit${have - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal ${SLOT_NAME[lim.slot]} slot.`);
      continue;
    }
    const anchors = anchorCount(lim.anchor, army, e => isHq(e), exactAnchor(data.faction, u.name), names, e => resolveUnit(e, data)?.locked_mark ?? e.mark);
    const credited = Math.min(have, anchors);
    const label = 'units' in lim.anchor ? lim.anchor.units.join('/') : lim.anchor.mark ? `HQ unit with a Mark of ${lim.anchor.mark}` : 'HQ selection';
    const ratio = 'units' in lim.anchor ? `1 per ${label}, have ${anchors}` : `1 per ${label}`;
    if (credited > 0) {
      out[lim.slot] += credited;
      out.notes.push(`${u.name}: ${credited} of ${have} unit${have === 1 ? '' : 's'} exempted from the ${SLOT_NAME[lim.slot]} slot (${ratio}).`);
    }
    // A unit-anchored exemption with no anchor in the army stays silent, as the old per-unit functions did.
    if (have > credited && (credited > 0 || !('units' in lim.anchor))) out.notes.push(`${u.name}: ${have - credited} extra unit${have - credited === 1 ? '' : 's'} exceed the ${'units' in lim.anchor || lim.anchor.mark ? label : 'HQ-selection'} ratio and still occupy a normal ${SLOT_NAME[lim.slot]} slot.`);
  }
  // Two different units with the ability share a slot, so each full group hands back all but one.
  for (const [ability, g] of shared) {
    const groups = Math.floor(g.units.size / g.per);
    if (!groups) continue;
    out[g.slot] += groups * (g.per - 1);
    out.notes.push(`${ability}: ${[...g.units].join(', ')} — ${g.per} of them share one ${SLOT_NAME[g.slot]} slot.`);
  }
  return out;
}

export function computeFreeSlotAdjustments(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
  state: ArmyState,
  /** true when `army` is ONE allied detachment's own units (see computeAlliedFreeSlotAdjustments) */
  alliedScope = false,
): FreeSlotAdjustments {
  const pts = state.pointLimit;
  // In an allied detachment the Daemons' Entourage / Herald are already counted by getSlotUsage (alliedCdFreeHeraldIds), by id,
  // and the Legendary Retinue is a primary-army mechanism: leaving it out stops it being subtracted twice.
  const cd              = alliedScope ? { hq: 0, notes: [] as string[] } : computeCdFreeSlots(army, data);
  const assassin        = computeAssassinFreeSlots(army, data);
  const archetypeHq     = computeArchetypeHqFreeSlots(army, rule, pts);
  const commissar       = computeCommissarFreeSlots(army, data, state);
  const hqShared        = computeArchetypeHqSharedSlots(army, rule);
  const retinue         = alliedScope ? { hq: 0, notes: [] as string[] } : computeRetinueFreeSlots(army, data);
  const textFree        = computeTextDrivenFreeSlots(army, data, rule, pts);

  return {
    hq: textFree.hq + cd.hq + archetypeHq.hq + hqShared.hq + retinue.hq,
    elites: textFree.elites + assassin.elites + commissar.elites,
    fa: textFree.fa,
    hs: textFree.hs,
    troops: 0,
    notes: [
      ...cd.notes, ...assassin.notes,
      ...archetypeHq.notes, ...commissar.notes,
      ...hqShared.notes, ...retinue.notes,
      ...textFree.notes,
    ],
  };
}

/**
 * The same unit-rule slot exemptions, for an ALLIED detachment (Discord, Sophtym: "detachments don't allow units to not take a slot. E.g. a
 * Necrons Hexmark Destroyer still uses an Elite slot when the detachment has a Lord").
 *
 * Core Rules: allies use their own AOP and nothing there switches a datasheet's own "does not occupy a slot" line off (a Codex rule beats the
 * Core Rules, FAQ 5); only Skirmish does, so it returns nothing there. The ally's units are computed ALONE (factionSource stripped, the ally's
 * data and archetype) so an allied Lord frees an allied Hexmark and never one of the primary army's.
 */
export function computeAlliedFreeSlotAdjustments(
  army: RosterEntry[],
  alliedData: FactionData | null | undefined,
  alliedFaction: string | null | undefined,
  state: ArmyState,
): FreeSlotAdjustments {
  const none: FreeSlotAdjustments = { hq: 0, elites: 0, fa: 0, hs: 0, troops: 0, notes: [] };
  if (!alliedData || !alliedFaction || state.engagement === 'skirmish') return none;
  const allyArmy = army.filter(i => isAlliedEntry(i, alliedFaction)).map(i => ({ ...i, factionSource: undefined }));
  if (allyArmy.length === 0) return none;
  const allyRule = getArchetypeRule(state.alliedArchetype ?? '', state.alliedLegacy);
  return computeFreeSlotAdjustments(allyArmy, alliedData, allyRule, { ...state, army: allyArmy }, true);
}

/** How many entries of `slot` the adjustments take out of the slot count. */
export function freeSlotsFor(adj: FreeSlotAdjustments, slot: string): number {
  return slot === 'HQ' ? adj.hq : slot === 'Elites' ? adj.elites : slot === 'Fast Attack' ? adj.fa
    : slot === 'Heavy Support' ? adj.hs : slot === 'Troops' ? adj.troops : 0;
}