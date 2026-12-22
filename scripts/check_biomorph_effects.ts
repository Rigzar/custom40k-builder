/**
 * Every Tyranid Biomorph you can pay for must DO something.
 *
 * Biomorphs are the faction's whole upgrade system and they are wired per datasheet, so a choice
 * can silently be a bare `{name, points}` while the same biomorph on twenty other sheets carries a
 * full `effect`. Hive Crone was exactly that: Resonator, Synaptic Node, Regeneration and Hardened
 * Carapace all charged (13/15/25/28pts, matching Codex/Tyranids 1.06.ods) and none of them applied.
 *
 *   npx tsx scripts/check_biomorph_effects.ts
 */
async function main() {
  const { units } = await import('../data/parsed/tyranids/units/index');
  const bad: string[] = [];
  let checked = 0;
  for (const u of Object.values<any>(units)) {
    for (const g of u.option_groups ?? []) {
      if (!/Biomorph/i.test(String(g.header ?? ''))) continue;
      for (const c of g.choices ?? []) {
        checked++;
        if (!c.effect) bad.push(`${u.name} :: ${c.name} (${c.points}pts) — no effect`);
      }
    }
  }
  console.log(`${checked} biomorph choices checked`);
  if (checked < 100) { console.error('FAIL: found almost none — the detector is broken, not the data.'); process.exit(1); }
  for (const b of bad) console.log('  ' + b);
  if (bad.length) { console.error(`\nFAIL: ${bad.length} biomorph(s) charge points and do nothing.`); process.exit(1); }
  console.log('OK — every purchasable biomorph applies an effect.');
}
main();
