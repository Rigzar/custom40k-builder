/**
 * A ward save a model only has IF it bought the item must not be granted to every model.
 *
 * Datasheets print their optional wargear's rule text in the same `abilities` block as their innate
 * rules, prefixed with the item's name:
 *
 *    "Exo-armor: The model gains a 5+ ward save."          <- innate, every model has it
 *    "Weavefield crest: The model gains a 4+ ward save."   <- only if you PAY for that crest
 *
 * `parseInvSaveFromAbilities` reads the whole block and takes the best value, so the second line
 * handed every Einhyr Hearthguard a 4+ ward for free. The Abilities SECTION already hid the unbought
 * line (`selectedAbilities`); only the ward derivation read the raw list, in all three views.
 *
 * The tell is mechanical and needs no judgement: the text before the colon is ALSO the name of one
 * of that unit's own option-group choices, which is exactly what "you may buy this" looks like in
 * our data. This walks every datasheet for that shape and then asserts BOTH directions through
 * `ownWardAbilities` + `wardSave` — the real path all three views now take — because a filter that
 * also swallowed the bought item would pass a one-sided check.
 *
 *   npx tsx scripts/check_conditional_ward_abilities.ts
 */
type Any = any;

const FACTIONS = [
  'chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus',
  'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire',
  'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins',
  'leagues_of_votann', 'tyranids',
];

const bare = (s: string) => String(s).toLowerCase().replace(/[ᴹᵀᴱʸᴵ*]+/g, '').trim();
const WARD = /(\d)\+\s+(?:ward|invulnerab(?:le|ility))\s+save/i;

async function main() {
  const { wardSave, ownWardAbilities } = await import('../src/lib/wardSave');
  const fails: string[] = [];
  let units = 0, cases = 0;

  for (const faction of FACTIONS) {
    let mod: Any;
    try { mod = await import(`../data/parsed/${faction}/units/index`); } catch { continue; }
    for (const unit of Object.values<Any>(mod.units)) {
      units++;
      for (const [gi, g] of (unit.option_groups ?? []).entries()) {
        for (const [ci, c] of (g.choices ?? []).entries()) {
          const line = (unit.abilities ?? []).find((ab: string) => {
            const colon = ab.indexOf(':');
            return colon > 0 && bare(ab.slice(0, colon)) === bare(c.name) && WARD.test(ab);
          });
          if (!line) continue;

          // Raw text, both ways round: what the ward would be with and without that one line.
          const withLine = wardSave({ abilities: unit.abilities });
          const withoutLine = wardSave({ abilities: (unit.abilities ?? []).filter((x: string) => x !== line) });
          if (withLine === withoutLine) continue;   // same value innately; nothing to get wrong
          cases++;

          const unbought = wardSave({ abilities: ownWardAbilities(unit, { optionQty: {} }) });
          const bought = wardSave({ abilities: ownWardAbilities(unit, { optionQty: { [gi]: { [ci]: 1 } } }) });
          const where = `${faction} / ${unit.name} / ${c.name}`;
          if (unbought !== withoutLine) fails.push(`${where}: unbought shows ${unbought ?? 'none'}+, should be ${withoutLine ?? 'none'}+`);
          if (bought !== withLine) fails.push(`${where}: bought shows ${bought ?? 'none'}+, should be ${withLine ?? 'none'}+`);
        }
      }
    }
  }

  console.log(`${units} datasheets checked · ${cases} purchasable ward save(s) found`);
  if (cases === 0) {
    console.error('FAIL: found no cases at all — the detector is broken, not the data.');
    process.exit(1);
  }
  for (const f of fails) console.log(`  ${f}`);
  if (fails.length) {
    console.error(`\nFAIL: ${fails.length} wrong ward save(s).`);
    process.exit(1);
  }
  console.log('OK — each one is withheld until bought, and granted once it is.');
}
main();
