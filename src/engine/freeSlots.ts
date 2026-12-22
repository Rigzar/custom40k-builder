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
import { textLimitsOf, textDriven, anchorCount, pointsCap } from './textLimits';
import { getAssassinAccessAlignment } from './keywords';
import { ASSASSIN_NAMES, cdHeraldRule, countInfantrySelections } from './slotUsage';

type Rule = ReturnType<typeof getArchetypeRule>;

/**
 * CD-only: compute HQ and FA slots freed by the three special rules.
 *   Entourage  — per-god: each Greater Daemon frees the number of Heralds of the same god that the sheet's Entourage line names (one, or up to two).
 *   Herald     — remaining heralds pair up, every 2 sharing 1 HQ slot (save = floor(n/2)).
 *   Bound Beast— each HQ unit with Mark of Khorne frees 1 Slaughterbrute from the FA slot count.
 *
 * Subtract .hq / .fa from getSlotUsage() before comparing to limits.
 * .notes can be surfaced as 'ok' validation messages.
 */
export function computeCdFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
): { hq: number; fa: number; notes: string[] } {
  if (data.faction !== 'Chaos Daemons') return { hq: 0, fa: 0, notes: [] };

  const greaterDaemonsByGod: Record<string, number> = {};
  const heraldsByGod: Record<string, number> = {};
  const perGreaterByGod: Record<string, number> = {};
  const pairableByGod: Record<string, number> = {};
  let khorneHqCount = 0;
  let slaughterbruteCount = 0;

  for (const item of army) {
    if (item.factionSource) continue;
    const u = resolveUnit(item, data);
    if (!u) continue;
    const abilities = u.abilities ?? [];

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
    // Khorne HQ count — for Bound Beast
    const effSlot = applyVariantSlotOverride(item, u, getEffectiveSlotFor(item, rule), rule);
    if (effSlot === 'HQ') {
      const mark = u.locked_mark ?? item.mark;
      if (mark === 'Khorne') khorneHqCount++;
    }
    // Bound Beast bearers (Slaughterbrutes)
    if (abilities.some(a => /\bbound beast\b/i.test(a))) slaughterbruteCount++;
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

  // ── Bound Beast: each Khorne HQ frees 1 Slaughterbrute from the FA slot ────────
  const faFree = Math.min(slaughterbruteCount, khorneHqCount);
  if (faFree > 0) {
    notes.push(`Bound Beast: ${faFree} Slaughterbrute(s) occupy no Fast Attack slot.`);
  }

  return { hq: entourageFree + heraldSaving, fa: faFree, notes };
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
 * Eldar Warlocks: "For every 500 points of game size, a single Warlock may be included in
 * the army that does not take up an Elite slot." (Warlocks.ods) — a composition rule, not a
 * wargear purchase: the option itself costs 0 (see warlocks.ts's inline_pts), and how many
 * Warlock entries can claim the exemption is capped by the army's configured game size
 * (`state.pointLimit`), not by anything purchasable. Mirrors computeAssassinFreeSlots' pattern
 * (collapse N flagged entries → a slot credit), but the credit is additionally capped at
 * floor(pointLimit / 500) rather than unconditional.
 */
export function computeEldarWarlockFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  pointLimit: number,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Eldar') return { elites: 0, notes: [] };
  let flagged = 0;
  for (const item of army) {
    const u = resolveUnit(item, data);
    if (!u || u.name !== 'Warlocks') continue;
    const gi = u.option_groups.findIndex(g => /does not take up an Elite slot/i.test(g.header));
    if (gi < 0) continue;
    if (item.optionQty?.[gi]?.['__inline']) flagged++;
  }
  if (flagged === 0) return { elites: 0, notes: [] };
  if (!pointLimit) return { elites: flagged, notes: [] };
  const cap = Math.floor(pointLimit / 500);
  const credited = Math.min(flagged, cap);
  const notes = [`Warlocks: ${credited} of ${flagged} "no Elite slot" pick${flagged === 1 ? '' : 's'} credited (1 per 500pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (flagged > cap) {
    notes.push(`Warlocks: ${flagged - cap} extra "no Elite slot" pick${flagged - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Adeptus Sororitas Geminae Superia: "For every Living Saint, the army may include one Geminae
 * Superia unit that does not take up an HQ slot." (Geminae Superia.ods OPTIONS line) — a ratio
 * against a DIFFERENT named unit's count, not the purchasing unit's own model count (so `per_n`
 * doesn't fit) and not unconditional (so the `advisor` flag doesn't fit either). Mirrors
 * computeAssassinFreeSlots/computeEldarWarlockFreeSlots' "collapse N flagged entries → a slot
 * credit" shape, capped by how many Living Saints are actually in the army.
 */
export function computeGeminaeSuperiaFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Adeptus Sororitas') return { hq: 0, notes: [] };
  const geminaeCount = army.filter(i => i.unitName === 'Geminae Superia').length;
  const livingSaintCount = army.filter(i => i.unitName === 'Living Saint').length;
  if (geminaeCount === 0 || livingSaintCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(geminaeCount, livingSaintCount);
  const notes = [`Geminae Superia: ${credited} of ${geminaeCount} unit${geminaeCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Living Saint, have ${livingSaintCount}).`];
  if (geminaeCount > livingSaintCount) {
    notes.push(`Geminae Superia: ${geminaeCount - livingSaintCount} extra unit${geminaeCount - livingSaintCount === 1 ? '' : 's'} exceed the Living Saint ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * Adeptus Sororitas Crusaders: "Concession: One unit of Crusaders can be selected for each
 * Preacher that does not occupy an Elite slot." (Crusaders.ods ability text — not even an
 * inert placeholder option_group, just descriptive ability text with zero enforcement
 * anywhere). Same ratio-against-a-sibling-unit shape as computeGeminaeSuperiaFreeSlots, found
 * during that same audit pass.
 */
export function computeCrusadersFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Adeptus Sororitas') return { elites: 0, notes: [] };
  const crusadersCount = army.filter(i => i.unitName === 'Crusaders').length;
  // The sheet now reads "for each Missionary or Preacher that does not occupy an Elite slot" (Sororitas 1.2). A Missionary is an HQ, so it
  // always qualifies: a list with a Missionary and no Preacher still paid an Elite slot for its Crusaders (GH#255).
  const preacherCount = army.filter(i => i.unitName === 'Preacher' || i.unitName === 'Missionary').length;
  if (crusadersCount === 0 || preacherCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(crusadersCount, preacherCount);
  const notes = [`Crusaders: ${credited} of ${crusadersCount} unit${crusadersCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Missionary or Preacher, have ${preacherCount}).`];
  if (crusadersCount > preacherCount) {
    notes.push(`Crusaders: ${crusadersCount - preacherCount} extra unit${crusadersCount - preacherCount === 1 ? '' : 's'} exceed the Missionary / Preacher ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Leagues of Votann Einhyr Champion: "For every unit of Einhyr Hearthguard taken in an Elite
 * slot, a single Einhyr Champion may be included that does not take up an Elite slot." Same
 * ratio-against-a-sibling-unit shape as Crusaders/Preacher.
 */
export function computeEinhyrChampionFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Leagues of Votann') return { elites: 0, notes: [] };
  const championCount = army.filter(i => i.unitName === 'Einhyr Champion').length;
  const hearthguardCount = army.filter(i => i.unitName === 'Einhyr Hearthguard').length;
  if (championCount === 0 || hearthguardCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(championCount, hearthguardCount);
  const notes = [`Einhyr Champion: ${credited} of ${championCount} unit${championCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Einhyr Hearthguard, have ${hearthguardCount}).`];
  if (championCount > hearthguardCount) {
    notes.push(`Einhyr Champion: ${championCount - hearthguardCount} extra unit${championCount - hearthguardCount === 1 ? '' : 's'} exceed the Einhyr Hearthguard ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Tyranids Tyrant Guard Brood (Tyranids 1.02.ods, "Tyrant Guard Brood" sheet, verbatim): "For
 * every Hive Tyrant, Neurotyrant or Swarmlord selection, the army may include one Tyrant Guard
 * Brood that does not take up an HQ slot." Same shape as the Elite exemptions, HQ instead of
 * Elites (Tyrant Guard Brood's own printed slot is HQ).
 *
 * The Neurotyrant was missing from the anchor list, so a Guard bought alongside one took a normal
 * HQ slot (GitHub #79).
 *
 * The sheet's own wording is permissive ("the army MAY include one... that does not take up an
 * HQ slot"), not mandatory — a player can decline the freebie on a specific Guard and let it
 * occupy a normal HQ slot instead (Discord: wanted exactly one Guard to count as their HQ pick,
 * but it kept getting auto-exempted with no way to turn that off). `declineFreeSlot` opts a unit
 * OUT of the exemption pool entirely, so it's never eligible to be one of the `credited` units.
 */
export const TYRANT_GUARD_ANCHORS = ['Hive Tyrant', 'Neurotyrant', 'Swarmlord'];
export function computeTyrantGuardFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Tyranids') return { hq: 0, notes: [] };
  const eligible = army.filter(i => i.unitName === 'Tyrant Guard Brood' && !i.declineFreeSlot);
  const guardCount = eligible.length;
  const anchorCount = army.filter(i => TYRANT_GUARD_ANCHORS.includes(i.unitName)).length;
  if (guardCount === 0 || anchorCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(guardCount, anchorCount);
  const notes = [`Tyrant Guard Brood: ${credited} of ${guardCount} unit${guardCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Hive Tyrant/Neurotyrant/Swarmlord, have ${anchorCount}).`];
  if (guardCount > anchorCount) {
    notes.push(`Tyrant Guard Brood: ${guardCount - anchorCount} extra unit${guardCount - anchorCount === 1 ? '' : 's'} exceed the Hive Tyrant/Neurotyrant/Swarmlord ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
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
 * Necrons 1.12: the Catacomb Command Barge is listed under HQ and "Can not be selected without having an Overlord in the army. Does not use up
 * an HQ slot." One Barge per Lord in the army is exempted from the HQ slot (the Overlord is a Lord that starts the game inside it).
 */
export function computeCatacombBargeFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { hq: 0, notes: [] };
  const barges = army.filter(i => i.unitName === 'Catacomb Command Barge' && !i.factionSource).length;
  const lords = army.filter(i => i.unitName === 'Lord' && !i.factionSource).length;
  if (barges === 0) return { hq: 0, notes: [] };
  const credited = Math.min(barges, lords);
  const notes = [`Catacomb Command Barge: ${credited} of ${barges} exempted from the HQ slot (needs an Overlord, one per Lord; have ${lords}).`];
  if (barges > lords) notes.push(`Catacomb Command Barge: ${barges - lords} without a Lord to carry still occupy${barges - lords === 1 ? 's' : ''} a normal HQ slot.`);
  return { hq: credited, notes };
}

/**
 * Orks 1.9: the Big Mek Dakkarig is listed under HQ and "Can not be selected without having a Big Mek in the army. Does not use up an HQ slot."
 * Same shape as the Catacomb Command Barge: one Dakkarig per Big Mek is exempted (the Big Mek starts the battle inside it).
 */
export function computeBigMekDakkarigFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Orks') return { hq: 0, notes: [] };
  const dakkarigs = army.filter(i => i.unitName === 'Big Mek Dakkarig' && !i.factionSource).length;
  const meks = army.filter(i => i.unitName === 'Big Mek' && !i.factionSource).length;
  if (dakkarigs === 0) return { hq: 0, notes: [] };
  const credited = Math.min(dakkarigs, meks);
  const notes = [`Big Mek Dakkarig: ${credited} of ${dakkarigs} exempted from the HQ slot (needs a Big Mek, one per Big Mek; have ${meks}).`];
  if (dakkarigs > meks) notes.push(`Big Mek Dakkarig: ${dakkarigs - meks} without a Big Mek to carry still occupy${dakkarigs - meks === 1 ? 's' : ''} a normal HQ slot.`);
  return { hq: credited, notes };
}

/**
 * Necrons Plasmacyte (Necrons 1.1.ods, "Plasmacyte" sheet, verbatim): "For each started 500
 * points game size, one Plasmacyte may be taken without using up an Elite slot."
 *
 * "For each STARTED 500 points" rounds UP, and this used ceil's opposite for two months: at 2750
 * pts a started sixth block gives 6, not the 5 floor produced. It is deliberately NOT the same
 * arithmetic as computeGscEliteFreeSlots, whose sheets all say "For every 500 points of game
 * size" — that one floors. The two wordings sit one sheet apart in different codices and mean
 * different things; check which one a sheet uses before copying either.
 */
export function computeNecronPlasmacyteFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  pointLimit: number,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { elites: 0, notes: [] };
  const count = army.filter(i => i.unitName === 'Plasmacyte').length;
  if (count === 0) return { elites: 0, notes: [] };
  if (!pointLimit) return { elites: count, notes: [] };
  const cap = Math.ceil(pointLimit / 500);
  const credited = Math.min(count, cap);
  const notes = [`Plasmacyte: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the Elite slot (1 per started 500pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (count > cap) {
    notes.push(`Plasmacyte: ${count - cap} extra unit${count - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Chaos Space Marines Slaughterbound, Possessed Lord: "For every \"Eightbound\" unit, you may select one
 * Slaughterbound without using up an Elite slot." (GH#272: both took an Elite slot.) One free Elite per Eightbound
 * unit, up to the number of Slaughterbound taken.
 */
export function computePossessedLordFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Chaos Space Marines') return { elites: 0, notes: [] };
  let bearers = 0, eightbound = 0;
  for (const item of army) {
    if (item.factionSource) continue;
    if (item.unitName === 'Eightbound') eightbound++;
    else if (item.unitName === 'Slaughterbound') bearers++;
  }
  const free = Math.min(bearers, eightbound);
  return free ? { elites: free, notes: [`Possessed Lord: ${free} Slaughterbound occupy no Elite slot (1 per Eightbound unit).`] } : { elites: 0, notes: [] };
}

/**
 * Necrons Hexmark Destroyer: "Royal Assassin — For each Lord or Skorpekh Lord, a Hexmark
 * Destroyer can be chosen that does not occupy an Elite slot." Ratio-against-sibling pattern,
 * same as the Kroot Shaper (now read from the sheet by textLimits.ts). Source: Hexmark Destroyer ability text (datasheet).
 */
export function computeHexmarkDestroyerFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { elites: 0, notes: [] };
  const hexmarkCount = army.filter(i => i.unitName === 'Hexmark Destroyer' && !i.factionSource).length;
  if (hexmarkCount === 0) return { elites: 0, notes: [] };
  const anchorCount = army.filter(i => (i.unitName === 'Lord' || i.unitName === 'Skorpekh Lord') && !i.factionSource).length;
  if (anchorCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(hexmarkCount, anchorCount);
  const notes = [`Royal Assassin: ${credited} of ${hexmarkCount} Hexmark Destroyer${hexmarkCount === 1 ? '' : 's'} exempted from Elite slot (1 per Lord/Skorpekh Lord, have ${anchorCount}).`];
  if (hexmarkCount > anchorCount) {
    notes.push(`Royal Assassin: ${hexmarkCount - anchorCount} extra Hexmark Destroyer${hexmarkCount - anchorCount === 1 ? '' : 's'} exceed the ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Necrons Royal Court: Crypteks, Royal Wardens, and Lords can be taken without using an HQ slot
 * when an Overlord (= a Lord that took the Overlord upgrade, option_groups[0] __inline) or a
 * Lord is present.
 *   • Overlord present → up to 4 Crypteks free + up to 4 Royal Wardens free + up to 4 extra Lords free
 *   • Lord present (no Overlord) → up to 2 Crypteks free + up to 2 Royal Wardens free
 * Source: ability text on Cryptek, Royal Warden, and Lord datasheets.
 */
export function computeRoyalCourtFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { hq: 0, notes: [] };
  const hasAnyLord = army.some(i => i.unitName === 'Lord' && !i.factionSource);
  if (!hasAnyLord) return { hq: 0, notes: [] };
  // Overlord = a Lord that activated its Overlord upgrade (option_groups[0], __inline)
  const hasOverlord = army.some(i => i.unitName === 'Lord' && !i.factionSource && !!i.optionQty?.[0]?.['__inline']);
  const label = hasOverlord ? 'Overlord' : 'Lord';
  const cap = hasOverlord ? 4 : 2;
  const notes: string[] = [];
  let hq = 0;

  const cryptekCount = army.filter(i => i.unitName === 'Cryptek' && !i.factionSource).length;
  if (cryptekCount > 0) {
    const free = Math.min(cryptekCount, cap);
    hq += free;
    notes.push(`Royal Court (${label}): ${free} of ${cryptekCount} Cryptek${cryptekCount === 1 ? '' : 's'} exempted from HQ slot (max ${cap}).`);
    if (cryptekCount > cap) notes.push(`Royal Court: ${cryptekCount - cap} extra Cryptek${cryptekCount - cap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
  }

  const wardenCount = army.filter(i => i.unitName === 'Royal Warden' && !i.factionSource).length;
  if (wardenCount > 0) {
    const free = Math.min(wardenCount, cap);
    hq += free;
    notes.push(`Royal Court (${label}): ${free} of ${wardenCount} Royal Warden${wardenCount === 1 ? '' : 's'} exempted from HQ slot (max ${cap}).`);
    if (wardenCount > cap) notes.push(`Royal Court: ${wardenCount - cap} extra Royal Warden${wardenCount - cap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
  }

  // Lords: if Overlord present, up to 4 other Lords (non-Overlord) are free
  if (hasOverlord) {
    const extraLords = army.filter(i => i.unitName === 'Lord' && !i.factionSource && !i.optionQty?.[0]?.['__inline']).length;
    if (extraLords > 0) {
      const lordCap = 4;
      const free = Math.min(extraLords, lordCap);
      hq += free;
      notes.push(`Royal Court (Overlord): ${free} of ${extraLords} extra Lord${extraLords === 1 ? '' : 's'} exempted from HQ slot (max ${lordCap}).`);
      if (extraLords > lordCap) notes.push(`Royal Court: ${extraLords - lordCap} extra Lord${extraLords - lordCap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
    }
  }

  return { hq, notes };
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
 * Imperial Navy (Imperial Navy 1.1): Voidmaster - "For each Rogue Trader in the army, one Voidmaster
 * may be selected that does not occupy an HQ slot." Same ratio-against-a-sibling shape as the Einhyr
 * Champion. (The Explorator left the codex in 1.1.)
 */
export function computeNavyFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; elites: number; notes: string[] } {
  if (data.faction !== 'Imperial Navy') return { hq: 0, elites: 0, notes: [] };
  const traders = army.filter(i => i.unitName === 'Rogue Trader').length;
  const notes: string[] = [];
  const credit = (unit: string, slot: string) => {
    const count = army.filter(i => i.unitName === unit).length;
    const credited = Math.min(count, traders);
    if (count > 0) notes.push(`${unit}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the ${slot} slot (1 per Rogue Trader, have ${traders}).`);
    return credited;
  };
  return { hq: credit('Voidmaster', 'HQ'), elites: 0, notes };
}

/**
 * Genestealer Cults RINGLEADER (Magus, Primus, Acolyte Iconward): "You may select up to two units with this ability for a single HQ
 * slot. Each unit may only be taken once." Two different Ringleader units share one HQ slot, so each pair hands one slot back.
 * (GitHub #261: a Magus and a Primus counted as two HQ slots.)
 */
export function computeRingleaderFreeSlots(army: RosterEntry[], data: FactionData): { hq: number; notes: string[] } {
  if (data.faction !== 'Genestealer Cults') return { hq: 0, notes: [] };
  const names = new Set<string>();
  for (const item of army) {
    if (item.factionSource) continue;
    const u = resolveUnit(item, data);
    if (u && (u.abilities ?? []).some(a => /^Ringleader:/i.test(String(a).trim()))) names.add(u.name);
  }
  const pairs = Math.floor(names.size / 2);
  return pairs ? { hq: pairs, notes: [`Ringleader: ${[...names].join(', ')} — ${pairs} pair${pairs === 1 ? '' : 's'} share one HQ slot.`] } : { hq: 0, notes: [] };
}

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
  for (const item of army) {
    if (item.factionSource || seen.has(item.unitName)) continue;
    const u = resolveUnit(item, data);
    if (!u || !textDriven(data.faction, u.name, 'free')) continue;
    seen.add(item.unitName);
    const lim = textLimitsOf(u).find(l => l.kind === 'free');
    if (!lim || lim.kind !== 'free') continue;
    const have = army.filter(e => !e.factionSource && e.unitName === item.unitName).length;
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
    const anchors = anchorCount(lim.anchor, army, e => getEffectiveSlotFor(e, rule) === 'HQ');
    const credited = Math.min(have, anchors);
    const label = 'units' in lim.anchor ? lim.anchor.units.join('/') : 'HQ selection';
    const ratio = 'units' in lim.anchor ? `1 per ${label}, have ${anchors}` : `1 per ${label}`;
    if (credited > 0) {
      out[lim.slot] += credited;
      out.notes.push(`${u.name}: ${credited} of ${have} unit${have === 1 ? '' : 's'} exempted from the ${SLOT_NAME[lim.slot]} slot (${ratio}).`);
    }
    // A unit-anchored exemption with no anchor in the army stays silent, as the old per-unit functions did.
    if (have > credited && (credited > 0 || !('units' in lim.anchor))) out.notes.push(`${u.name}: ${have - credited} extra unit${have - credited === 1 ? '' : 's'} exceed the ${'units' in lim.anchor ? label : 'HQ-selection'} ratio and still occupy a normal ${SLOT_NAME[lim.slot]} slot.`);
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
  const cd              = alliedScope ? { hq: 0, fa: 0, notes: [] as string[] } : computeCdFreeSlots(army, data, rule);
  const assassin        = computeAssassinFreeSlots(army, data);
  const warlock         = computeEldarWarlockFreeSlots(army, data, pts);
  const geminaeSuperia  = computeGeminaeSuperiaFreeSlots(army, data);
  const archetypeHq     = computeArchetypeHqFreeSlots(army, rule, pts);
  const crusaders       = computeCrusadersFreeSlots(army, data);
  const einhyrChampion  = computeEinhyrChampionFreeSlots(army, data);
  const tyrantGuard     = computeTyrantGuardFreeSlots(army, data);
  const commissar       = computeCommissarFreeSlots(army, data, state);
  const plasmacyte      = computeNecronPlasmacyteFreeSlots(army, data, pts);
  const possessedLord   = computePossessedLordFreeSlots(army, data);
  const hexmark         = computeHexmarkDestroyerFreeSlots(army, data);
  const royalCourt      = computeRoyalCourtFreeSlots(army, data);
  const hqShared        = computeArchetypeHqSharedSlots(army, rule);
  const navy            = computeNavyFreeSlots(army, data);
  const retinue         = alliedScope ? { hq: 0, notes: [] as string[] } : computeRetinueFreeSlots(army, data);
  const ringleader      = computeRingleaderFreeSlots(army, data);
  const barge           = computeCatacombBargeFreeSlots(army, data);
  const dakkarig        = computeBigMekDakkarigFreeSlots(army, data);
  const textFree        = computeTextDrivenFreeSlots(army, data, rule, pts);

  return {
    hq: textFree.hq + cd.hq + geminaeSuperia.hq + archetypeHq.hq + tyrantGuard.hq + royalCourt.hq + hqShared.hq + navy.hq + retinue.hq + ringleader.hq + barge.hq + dakkarig.hq,
    elites: textFree.elites + assassin.elites + warlock.elites + crusaders.elites
      + einhyrChampion.elites + commissar.elites
      + plasmacyte.elites + hexmark.elites + navy.elites + possessedLord.elites,
    fa: textFree.fa + cd.fa,
    hs: textFree.hs,
    troops: 0,
    notes: [
      ...cd.notes, ...assassin.notes, ...warlock.notes, ...geminaeSuperia.notes,
      ...archetypeHq.notes, ...crusaders.notes,
      ...einhyrChampion.notes, ...tyrantGuard.notes, ...commissar.notes,
      ...plasmacyte.notes, ...possessedLord.notes, ...hexmark.notes,
      ...royalCourt.notes, ...hqShared.notes, ...navy.notes, ...retinue.notes, ...ringleader.notes, ...barge.notes, ...dakkarig.notes,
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