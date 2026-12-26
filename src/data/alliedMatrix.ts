import { canSeeFaction } from './factionCatalog';
import { MATRIX, type Relationship } from './alliedMatrixTable';

export type { Relationship };

export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  G: 'Battle Brothers',
  Y: 'Allies of Convenience',
  R: 'Desperate Allies',
};

export const RELATIONSHIP_COLORS: Record<Relationship, string> = {
  G: 'text-green-400',
  Y: 'text-yellow-400',
  R: 'text-red-400',
};

export const RELATIONSHIP_DESCRIPTIONS: Record<Relationship, string> = {
  G: 'Treated as friendly — auras, psychic powers and transports work across both factions.',
  Y: 'Separate armies on the battlefield — auras and psychic powers only affect own faction. Transports carry own faction only.',
  R: 'Separate armies. Transports carry own faction only. Units within 12" of allies must pass LD-1 or lose their order for that turn.',
};

// Each app faction key → matrix code
const FACTION_TO_CODE: Record<string, string> = {
  adeptus_sororitas:   'AdS',
  space_marines:       'SM',
  grey_knights:        'GK',
  horus_heresy:        'SM',
  horus_heresy_loyal:  'SM',
  adeptus_custodes:    'AdC',
  adeptus_mechanicus:  'AdM',
  chaos_daemons:       'CD',
  chaos_space_marines: 'CSM',
  dark_eldar:          'DaE',
  imperial_guard:      'IG',
  imperial_navy:       'IN',
  // "Allegiance: Knight Households are treated like Imperial Guard in the ally matrix." (Index, Special rules)
  knight_households:   'IG',
  inquisition:         'Inq',
  assassins:           'Inq',
  leagues_of_votann:   'LoV',
  necrons:             'Nec',
  orks:                'Ork',
  genestealer_cults:   'GSC',
  tau_empire:          'Tau',
  tyranids:            'Tyr',
  eldar:               'Eld',
  harlequins:          'Eld',
};

/**
 * What an archetype does to this army's place in the matrix. Two shapes, because the codices use
 * two wordings:
 *
 *   `overrides`  "Dark Mechanicum become Allies of Convenience for Chaos Space Marines" — one cell.
 *   `matrixAs`   "Traitor Guard are treated like Chaos Space Marines in the Ally matrix" — the whole
 *                row AND column, so the army reads and is read as that faction.
 */
export interface AllySideRules {
  overrides?: Record<string, Relationship>;
  matrixAs?: string;
  /** "When taken as an allied detachment, this army is always treated as Allies of Convenience": whatever the matrix or the main army says. */
  asAlly?: Relationship;
}

const BETTER: Record<Relationship, number> = { G: 0, Y: 1, R: 2 };

/**
 * One side's rules, read off its archetype. A tiny helper because BOTH sides have to be passed
 * now and `rule?.a, rule?.b` at four call sites is how one of them ends up half-updated.
 */
export function allySide(
  rule?: { alliedRelationshipOverrides?: Record<string, Relationship>; alliedMatrixAs?: string; relationshipAsAlly?: Relationship } | null,
): AllySideRules | undefined {
  if (!rule) return undefined;
  return { overrides: rule.alliedRelationshipOverrides, matrixAs: rule.alliedMatrixAs, asAlly: rule.relationshipAsAlly };
}

/**
 * The relationship between two detachments, taking BOTH sides' archetypes into account.
 *
 * Both sides matter because the rewrite usually lives on the ALLY, not the host: a Chaos Space
 * Marines army with an allied Traitor Guard detachment is the case that was reported, and the
 * sentence that changes it is printed in the Imperial Guard codex, on the archetype the ALLY took.
 * Reading only the primary's archetype left that army on the plain IG row, i.e. Desperate Allies.
 *
 * When both sides name a level, the BETTER one wins. Every one of these sentences is a grant —
 * "become Battle Brothers", "become Allies of Convenience" — so the army that was given something
 * keeps it; nothing in the rules describes two grants cancelling out, and none of the eight
 * archetypes in the game conflict today.
 */
export function getRelationship(
  factionKeyA: string,
  factionKeyB: string,
  a?: AllySideRules,
  b?: AllySideRules,
): Relationship | null {
  if (b?.asAlly) return b.asAlly;   // `b` is the allied detachment
  const forced = [a?.overrides?.[factionKeyB], b?.overrides?.[factionKeyA]]
    .filter((r): r is Relationship => !!r)
    .sort((x, y) => BETTER[x] - BETTER[y])[0];
  if (forced) return forced;
  const codeA = FACTION_TO_CODE[a?.matrixAs ?? factionKeyA];
  const codeB = FACTION_TO_CODE[b?.matrixAs ?? factionKeyB];
  if (!codeA || !codeB) return null;
  return MATRIX[codeA]?.[codeB] ?? null;
}

/** Keys that have a matrix code but can never be picked as an allied detachment: they only exist inside a parent army. */
const NEVER_A_DETACHMENT = new Set<string>(['assassins']);

/** Returns all factions with their relationship to the given faction, sorted G → Y → R.
 *  Only THIS army's archetype is known here — the picker runs before an ally, let alone an allied
 *  archetype, has been chosen — so a rewrite that lives on the ally's side (Traitor Guard) cannot
 *  show up in the grouping. `getRelationship` sees both and has the final word once one is picked.
 *  `canSeeAlpha` is required on purpose: draft books are in the matrix (their relationship has to resolve) but only admins and
 *  Servitors may be offered them. */
export function getAlliableWith(
  factionKey: string,
  side: AllySideRules | undefined,
  canSeeAlpha: boolean,
): Array<{ key: string; relationship: Relationship }> {
  const overrides = side?.overrides;
  const codeA = FACTION_TO_CODE[side?.matrixAs ?? factionKey];
  if (!codeA) return [];
  const seen = new Set<string>();
  const result: Array<{ key: string; relationship: Relationship }> = [];
  for (const [key, code] of Object.entries(FACTION_TO_CODE)) {
    if (seen.has(key)) continue;
    // Assassins hold a code only so lookups for their units resolve; they are never a detachment of their own (Discord, DemonGyro).
    if (NEVER_A_DETACHMENT.has(key)) continue;
    if (!canSeeFaction(key, canSeeAlpha)) continue;
    seen.add(key);
    const rel = overrides?.[key] ?? MATRIX[codeA]?.[code];
    if (rel) result.push({ key, relationship: rel });
  }
  const order: Relationship[] = ['G', 'Y', 'R'];
  return result.sort((a, b) => order.indexOf(a.relationship) - order.indexOf(b.relationship));
}
