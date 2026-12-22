/**
 * An archetype that rewrites the Allied Matrix must rewrite it from EITHER side of the alliance.
 *
 * Reported by a player: a Chaos Space Marines army with an allied Traitor Guard detachment showed
 * Desperate Allies. The Imperial Guard codex, Army Customisation, Traitor Guard, first line:
 * "Traitor Guard are treated like \"Chaos Space Marines\" in the Ally matrix", and CSM↔CSM is G.
 *
 * TWO separate faults produced that. `getRelationship` only ever received the PRIMARY army's
 * archetype, so a rewrite that lives on the ALLY — which is where it lives in every case a player
 * hits — could not be seen at all. And of the eight archetypes in the game that rewrite the matrix,
 * only one (Votann Demiurg, from GH#83) was wired; the other seven carried the sentence as a `notes`
 * line and nothing else. Two of those notes were also simply wrong: Brood Brothers and Gue'vesa said
 * "Allies of Convenience" where reading the named faction's own row gives Battle Brothers.
 *
 * Every case below is checked in BOTH directions, because the report was about the direction nobody
 * had tested, and each is quoted from its own codex's Army Customisation tab.
 *
 *   npx tsx scripts/check_ally_matrix_overrides.ts
 */
import { getRelationship, allySide, type Relationship } from '../src/data/alliedMatrix';
import { getArchetypeRule } from '../src/engine/archetypes';

/** faction of the army taking the archetype, the archetype, the other faction, the expected level. */
const CASES: Array<[string, string, string, Relationship, string]> = [
  ['imperial_guard', 'Traitor Guard', 'chaos_space_marines', 'G',
   'IG: "Traitor Guard are treated like “Chaos Space Marines” in the Ally matrix." CSM↔CSM is G'],
  ['imperial_guard', 'Traitor Guard', 'chaos_daemons', 'G',
   'the same row also makes Chaos Daemons Battle Brothers, as CSM↔CD is G'],
  ['imperial_guard', 'Brood Brothers', 'genestealer_cults', 'G',
   'IG: "treated like “Genestealer Cults” in the Ally matrix." GSC↔GSC is G'],
  ['imperial_guard', "Gue'vesa", 'tau_empire', 'G',
   'IG: "treated like “Tau” in the Ally matrix." Tau↔Tau is G'],
  ['space_marines', 'Renegades', 'chaos_space_marines', 'G',
   'SM: "Renegades are treated like “Chaos Space Marines” in the Ally matrix."'],
  ['adeptus_mechanicus', 'Dark Mechanicum', 'chaos_space_marines', 'G',
   'AdMech (ruling 2026-10-24): "Dark Mechanicum are treated like “Chaos Space Marines” in the Ally matrix." CSM↔CSM is G'],
  ['adeptus_mechanicus', 'Dark Mechanicum', 'chaos_daemons', 'G',
   'the same row also makes Chaos Daemons Battle Brothers, as CSM↔CD is G'],
  ['eldar', 'Ynnari', 'dark_eldar', 'G',
   'Eldar: "Ynnari become “Battle Brothers” for Dark Eldar."'],
  ['dark_eldar', 'Ynnari', 'eldar', 'G',
   'Dark Eldar: "Ynnari become “Battle Brothers” for Eldar."'],
  ['leagues_of_votann', 'Demiurg', 'tau_empire', 'G',
   'Votann: "This army and the Tau consider each other Battle Brothers (Green allies)." (GH#83)'],
];

/** With no archetype the standing matrix must still show through — a rewrite that leaked would be
 *  worse than the bug it fixes. */
const UNCHANGED: Array<[string, string, Relationship]> = [
  ['imperial_guard', 'chaos_space_marines', 'R'],
  ['space_marines', 'chaos_space_marines', 'R'],
  ['adeptus_mechanicus', 'chaos_space_marines', 'R'],
  ['eldar', 'dark_eldar', 'Y'],
  ['leagues_of_votann', 'tau_empire', 'Y'],
  ['imperial_guard', 'genestealer_cults', 'R'],
];

const fails: string[] = [];

for (const [faction, archetype, other, want, why] of CASES) {
  const rule = getArchetypeRule(archetype);
  if (!rule) { fails.push(`${archetype}: no rule resolves for this name at all`); continue; }

  // The army holding the archetype is the PRIMARY, the other faction is its ally.
  const asPrimary = getRelationship(faction, other, allySide(rule), undefined);
  // And the reported case: the archetype is on the ALLIED detachment.
  const asAlly = getRelationship(other, faction, undefined, allySide(rule));

  if (asPrimary !== want) fails.push(`${archetype} as PRIMARY vs ${other}: got ${asPrimary}, want ${want}\n     ${why}`);
  if (asAlly !== want) fails.push(`${archetype} as ALLY of ${other}: got ${asAlly}, want ${want}\n     ${why}`);
}

for (const [a, b, want] of UNCHANGED) {
  const got = getRelationship(a, b);
  if (got !== want) fails.push(`no archetype, ${a} vs ${b}: got ${got}, want ${want} — a rewrite has leaked`);
}

for (const f of fails) console.log('  ' + f);
if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
console.log(`OK — ${CASES.length} matrix rewrites hold from both sides, and ${UNCHANGED.length} plain pairs are untouched.`);
