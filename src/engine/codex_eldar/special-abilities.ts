/**
 * codex_eldar/special-abilities — category 4 of 5 (Special ability).
 *
 * Migrated from `rules-model/eldar.md` §4-§5 (grounded in the `.ods` canon).
 *
 * Anti-duplication: the 6 archetypes / 5 legacies / 15 traits stay canonical in `archetypes.json`
 * (cross-check 6/5/15 exact); the Craftworld/Ynnari armories live under `armory/`; the Eldar
 * psychic discipline + Revenant are NOT in production yet (`ki-eldar-psychic-unwired-01`). This
 * file documents the army-rule MECHANICS + customisation structure.
 */

export interface EldarSpecialAbilityEntry {
  name: string;
  category: 'army-rule' | 'cast-system' | 'archetype' | 'legacy' | 'trait' | 'gap-note';
  text: string;
}

// Source: rules-model/eldar.md §4 (army rules) + §5 (archetypes/legacies/traits).
export const ELDAR_SPECIAL_ABILITIES: EldarSpecialAbilityEntry[] = [
  // --- §4 army rules ---
  {
    name: 'Battle Focus (signature army rule)',
    category: 'army-rule',
    text: 'Verbatim (Index): "\'Assault\', \'Grenade\' and \'Pistol\' weapons ignore the to-hit ' +
      'penalty for \'Advance\' and \'Charge\' orders. \'Heavy\' weapons can be used without penalty ' +
      'with \'Move & Shoot\' and at -1 with \'Advance\'/\'Charge\'. All psychic powers are treated ' +
      'as \'Basic\'." The defining Eldar mobility + psychic rule.',
  },
  {
    name: 'Shuriken',
    category: 'army-rule',
    text: 'Verbatim (Index): "To wound rolls of 5+ gain additional -2 AP." The signature Eldar ' +
      'weapon rule (the Hail of Doom trait grants Shuriken a further -1 AP).',
  },
  {
    name: 'Visitors of the Black Library (Harlequin access)',
    category: 'army-rule',
    text: 'Verbatim (Index): "Access to Harlequin units. Harlequins cannot be the mandatory HQ ' +
      'selection." Native-ally grant (identical to Dark Eldar\'s).',
  },
  {
    name: 'Webway strike',
    category: 'army-rule',
    text: 'Verbatim (Index, 1.16): "For each started 1000 points of game size, one unit (and any attached character) may gain the ' +
      '"Infiltrator" ability for +1 point per Wound." (Dark Eldar\'s Webway raid / Custodes Lightning strike still say infantry only.)',
  },

  // --- §4 cast-system ---
  {
    name: 'Psykers + Eldar psychic discipline',
    category: 'cast-system',
    text: 'Eldar has 6 `is_psyker` units (Farseer/Spiritseer/Wraithseer/Warlocks/Yncarne/+1) and a ' +
      'large faction discipline (`.ods` "Eldar psychic discipline", 64 rows) + the Ynnari "Revenant" ' +
      'discipline (via the Ynnari archetype). ⚠ NOT in production — see gap-note below.',
  },

  // --- §5 Archetypes (6) ---
  {
    name: 'Archetypes (6 total)',
    category: 'archetype',
    text: 'Budget 0-1 Archetype. Aspect Focus (<Aspect> units→Troops; non-<Aspect> Troops→Elite) + ' +
      'Wraithhost (Wraithblades/Wraithguard→Troops; non-<Wraith> Troops→Elite) gate on the "Aspect"/' +
      '"Wraith" `keywords[]` (v0.60, ki-eldar-aspect-wraith-keyword-01 fixed). Exemplars of the Shrines (Exarchs ' +
      'gain two powers, no longer unique). LIIVI (access a single Vindicare assassin; one HQ must ' +
      'be a Farseer — cross-ref the universal Assassins system). Windhost (Windriders→Troops; ' +
      '<12"M units must start embarked). Ynnari → cross-faction (Battle Brothers for Dark Eldar; ' +
      'access Ynnari Armory + Revenant discipline; "no Legacy"). Canonical in `archetypes.json`.',
  },

  // --- §5 Legacies (5) — each = one Craftworld ---
  {
    name: 'Legacies (5 total — each = one Craftworld)',
    category: 'legacy',
    text: 'Fieldcraft→Alaitoc / Foresight of the Damned→Ulthwé / Stoic Endurance→Iyanden / ' +
      'Swordwind→Biel-Tan / Wild Host→Saim-Hann. Each grants that Craftworld\'s Armory (under ' +
      '`armory/legion_craftworld.json`).',
  },

  // --- §5 Traits (15) ---
  {
    name: 'Traits (15 total — army-wide, 3-column pricing)',
    category: 'trait',
    text: 'Budget 0-2 Traits. 3-column NORMAL/CHARACTER/MC&V pricing (`*` = per Wound/Hull): Black ' +
      'Guardians / Children of Khaine / Children of Morai-Heg / Children of Prophecy (psyker ' +
      're-roll) / Children of the Open Skies / Combined War Host (→"2nd Legacy") / Elite Citizenry / ' +
      'Expert Crafters / Grim / Hail of Doom (boosts Shuriken) / Masterful Shots / Masters of ' +
      'Concealment / Mobile Fighters / Savage Blades / Students of Vaul. Canonical in `archetypes.json`.',
  },

  // --- §6 gap notes ---
  {
    name: 'Eldar psychic discipline + Revenant — RESOLVED, kept as a record',
    category: 'gap-note',
    text: 'STALE AS OF 2026-09-20 and corrected rather than deleted. It used to say the ' +
      'Eldar psychic discipline and the Ynnari Revenant were not wired. They are: ' +
      '`data/parsed/eldar/psychic/disciplines.json` carries four disciplines and 21 powers ' +
      '(Battle 6, Fate 6, Revenant 6, Wraith 3), and the per-unit restrictions baked into ' +
      'each discipline KEY are enforced in PsychicModal — Warlocks see only Battle, the ' +
      'Farseer only Fate, the Wraithseer only Wraith. Revenant came in with the Ynnari ' +
      'archetype fix. Left here because a note that once described a real gap is worth ' +
      'keeping as the record of when it closed (ki-eldar-psychic-unwired-01).',
  },
];
