/**
 * An Imperial Guard platoon works inside an ALLIED detachment, and does not reach across one.
 *
 * Reported by a player: "in CSM with allied Traitor Guard detachment the platoon command squad
 * restrictions/bonus force organisation slots don't seem to be implemented, I can't seem to add
 * squads to the platoon command."
 *
 * CANON, Imperial Guard codex, Platoon Command Squad, OPTIONS: "The following units can/must be
 * selected for each Platoon Command Squad. All selections including Platoon Command Squad occupy a
 * single Troops slot and count as Troops: 2-5 Infantry Squads, 0-1 Conscript Infantry Platoon, 0-2
 * Special Weapon Squads, 0-3 Heavy Weapon Teams." Nothing there is about being the primary army,
 * and the Core Rules give an allied detachment 1-2 Troops of its own — so folding a platoon into
 * one of them is exactly what the rule is for. Without it an allied Guard detachment can field two
 * Infantry Squads at most and can never form a legal platoon, whose minimum is a PCS plus two.
 *
 * Asserted through the real functions the card and the validator call, and in both directions: a
 * platoon must form inside a detachment, and must NOT reach across one.
 *
 *   npx tsx scripts/check_allied_platoon.ts
 */
import { listPlatoonAnchors, countsTowardOwnSlot, applyPlatoonSlotOverride } from '../src/engine/codex_imperial_guard/platoon';
type Any = any;

const pcs = (id: string, factionSource?: string): Any =>
  ({ id, unitName: 'Platoon Command Squad', size: 5, optionQty: {}, armory: [], traits: [], factionSource });
const squad = (id: string, platoonId?: string, factionSource?: string): Any =>
  ({ id, unitName: 'Infantry Squad', size: 10, optionQty: {}, armory: [], traits: [], platoonId, factionSource });

const fails: string[] = [];

// An allied Guard detachment inside a Chaos army: its own PCS must be offered to its own squads.
{
  const army: Any[] = [pcs('a1', 'imperial_guard'), squad('s1', undefined, 'imperial_guard')];
  const anchors = listPlatoonAnchors(army, 'imperial_guard');
  if (anchors.length !== 1) fails.push(`allied detachment: ${anchors.length} anchors offered, want 1`);

  const linked: Any[] = [pcs('a1', 'imperial_guard'), squad('s1', 'a1', 'imperial_guard')];
  if (countsTowardOwnSlot(linked[1], linked)) fails.push('allied squad linked to its PCS still costs its own Troops slot');
  if (applyPlatoonSlotOverride(linked[1], linked, 'Troops') !== 'Troops') fails.push('allied linked squad is not slotted as Troops');
}

// A primary Guard army: unchanged, and the reason the bug went unnoticed.
{
  const army: Any[] = [pcs('p1'), squad('s1')];
  if (listPlatoonAnchors(army, undefined).length !== 1) fails.push('primary army: its own PCS is no longer offered');
}

// Neither detachment may borrow the other's anchor.
{
  const mixed: Any[] = [pcs('p1'), pcs('a1', 'imperial_guard')];
  const forPrimary = listPlatoonAnchors(mixed, undefined).map(e => e.id);
  const forAllied = listPlatoonAnchors(mixed, 'imperial_guard').map(e => e.id);
  if (forPrimary.join() !== 'p1') fails.push(`primary was offered ${forPrimary.join() || 'nothing'}, want only p1`);
  if (forAllied.join() !== 'a1') fails.push(`allied was offered ${forAllied.join() || 'nothing'}, want only a1`);
}

// An unlinked squad, in either detachment, still costs its own slot.
{
  const army: Any[] = [pcs('a1', 'imperial_guard'), squad('s1', undefined, 'imperial_guard')];
  if (!countsTowardOwnSlot(army[1], army)) fails.push('an UNLINKED allied squad was folded into a platoon slot anyway');
}

for (const f of fails) console.log('  ' + f);
if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
console.log('OK — a platoon forms inside an allied detachment, stays inside it, and an unlinked squad still pays.');
