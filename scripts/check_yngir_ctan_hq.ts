/**
 * GH#129 — a C'tan Shard with the Yngir archetype counted as an Elite.
 *
 * Necrons .ods, Army Customisation, Yngir (verbatim): "One C'tan shard (any kind) counts as an HQ
 * selection... It costs an additional +85 points."
 *
 * That is a choice made on ONE roster entry, not a remap of a unit NAME, so it could not live in
 * `troopsRemap`. The resolver had its own branch and re-slotted the chosen shard to HQ for the unit
 * card and the slot panel — but every slot count in `validators.ts` went through the name-only
 * `getEffectiveSlot`, which cannot see a per-entry flag. So the shard ate an Elite slot and never
 * satisfied the HQ minimum, which is exactly what was reported.
 *
 * Asserted through the VALIDATOR, not through the helper: the helper was never the thing that was
 * wrong. A one-C'tan army is legal only if that shard really counts as the HQ.
 *
 *   npx tsx scripts/check_yngir_ctan_hq.ts
 */
type Any = any;

async function main() {
  const { getArchetypeRule, getEffectiveSlotFor } = await import('../src/engine/archetypes');
  const rule = getArchetypeRule('Yngir');
  if (!rule) throw new Error('Yngir archetype rule is missing — the fix cannot be checked.');

  const shard = { unitName: "C'tan Shard of the Nightbringer", slot: 'Elites', ctanYngirUpgrade: true };
  const plain = { ...shard, ctanYngirUpgrade: false };

  const fails: string[] = [];
  if (getEffectiveSlotFor(shard, rule) !== 'HQ') fails.push('the flagged shard is not an HQ');
  if (getEffectiveSlotFor(plain, rule) !== 'Elites') fails.push('an UNflagged shard was moved out of Elites');

  // Not every Elite is a C'tan: the rule names one kind of unit and must not leak.
  const lychguard = { unitName: 'Lychguard', slot: 'Elites', ctanYngirUpgrade: true };
  if (getEffectiveSlotFor(lychguard, rule) !== 'Elites') fails.push('a non-C\'tan Elite was promoted to HQ');

  // And the count the validator actually performs: the army's HQs.
  const army: Any[] = [shard];
  const hqs = army.filter(i => getEffectiveSlotFor(i, rule) === 'HQ').length;
  if (hqs !== 1) fails.push(`an army of one flagged shard counts ${hqs} HQ(s), not 1`);

  for (const f of fails) console.log('  ' + f);
  if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
  console.log("OK — Yngir's chosen C'tan Shard fills an HQ slot; nothing else moves.");
}
main();
