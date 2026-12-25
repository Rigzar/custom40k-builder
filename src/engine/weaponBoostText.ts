/**
 * Items that improve weapons, read from their own text. ONE reader in place of three lists of item names, each with its effect retyped by
 * hand: an item missing from the lists was paid for and did nothing (GH#351: "The Immolator's Twin heavy flamer gains +1 Strength and
 * "Suppression(3)"" raised the TANK's Strength instead; Overloaded systems and Extra-Kustom Weapon did nothing at all), and a renamed or
 * reworded item fell out of its list in silence.
 *
 * Read here, when the sentence is always true and names no choice for the player:
 *   "All ranged weapons of the model gain +1 Strength. Only works on weapons with Strength 4 or below."   every ranged weapon
 *   "All arc weapons of the model and its attached unit gain an additional AT(1)."                        a family
 *   "The Immolator's Twin heavy flamer gains ...", "All of this model's Squig Launchas receive ..."      one weapon by name
 * Not read here: the Eldar Exarch Powers, which belong to one model of the squad (EXARCH_POWER_EFFECTS); "One weapon of the model ..." (the player points at it) and "All melee weapons gain the "X" ability" with no number in it,
 * which parseWeaponAbilityGrant already covers.
 */
export interface WeaponBoost {
  target: { kind: 'ranged' | 'melee' } | { family: string } | { weapon: string };
  s: number; ap: number; d: number; at: number;
  abilities: string[];
  /** "changes its type to "Assault 2"". */
  type?: string;
  /** "Only works on weapons with Strength 4 or below." */
  maxS?: number;
}

const SUBJECT = /^\s*(?:(?:all|every|each) (?:of )?)?(.+?)\s+(gains?|receives?|changes? its type)\b(.*)$/i;
const OF_MODEL = '\\s+weapons?\\s+of\\s+(?:the|this)\\s+model(?:\\s+and\\s+its\\s+attached\\s+unit)?$';
/** A bonus that depends on the target, the moment or a pick is a rule to read, not a change to the printed profile. */
const DEPENDS = /\b(?:against|within|if|when|while|until|during|once|one of the following|may|can)\b/i;

export function readWeaponBoost(text: string | null | undefined): WeaponBoost | null {
  const desc = text ?? '';
  for (const sentence of desc.split(/(?<=[.!])\s+|\n/)) {
    const m = SUBJECT.exec(sentence.replace(/[.\s]+$/, ''));
    if (!m || DEPENDS.test(sentence)) continue;
    const target = targetOf(m[1], sentence);
    if (!target) continue;
    const rest = m[2] + m[3];
    const num = (re: RegExp) => parseInt(re.exec(rest)?.[1] ?? '0', 10);
    const boost: WeaponBoost = {
      target,
      s: num(/([+-]\d+) Strength/i), ap: num(/([+-]\d+) AP\b/i), d: num(/([+-]\d+) Damage/i),
      at: num(/additional AT\((\d+)\)/i),
      abilities: /changes? its type/i.test(m[2]) ? [] : [...rest.matchAll(/["“]([^"”]+)["”]/g)].map(x => x[1].trim()),
      type: /changes? its type to ["“]([^"”]+)["”]/i.exec(rest)?.[1],
    };
    const cap = /weapons with Strength (\d+) or (?:below|less|lower)/i.exec(desc);
    if (cap) boost.maxS = parseInt(cap[1], 10);
    const numbers = boost.s || boost.ap || boost.d || boost.at || boost.type;
    if (numbers || ('weapon' in target && boost.abilities.length)) return boost;
  }
  return null;
}

function targetOf(subject: string, sentence: string): WeaponBoost['target'] | null {
  const all = new RegExp(`^(\\w+)${OF_MODEL}`, 'i').exec(subject);
  if (all && /^\s*(?:all|every|each)\b/i.test(sentence)) {
    const word = all[1].toLowerCase();
    return word === 'ranged' || word === 'melee' ? { kind: word } : { family: word };
  }
  const owned = /^(?:the|this) [^']+?['’]s (.+?)(?: weapon)?$/i.exec(subject);
  return owned && !/\bweapons?\b|\bunit\b|\battacks?$/i.test(owned[1]) ? { weapon: owned[1] } : null;
}
