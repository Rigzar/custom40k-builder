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
import { numberOf } from '../utils/numberWords';
import { splitSentences } from '../utils/sentences';

export interface WeaponBoost {
  target: { kind: 'ranged' | 'melee' | 'all' } | { family: string } | { weapon: string };
  s: number; ap: number; d: number; at: number;
  abilities: string[];
  /** "changes its type to "Assault 2"". */
  type?: string;
  /** "have four times the range" */
  rangeTimes?: number;
  /** "improve the AP of all your weapons by 1 to a maximum of -4": the best AP it may reach. */
  apBest?: number;
  /** "Only works on weapons with Strength 4 or below." */
  maxS?: number;
}

const SUBJECT = /^\s*(?:(?:all|every|each) (?:of )?)?(.+?)\s+(gains?|receives?|changes? its type)\b(.*)$/i;
const OF_MODEL = '\\s+weapons?\\s+of\\s+(?:the|this)\\s+model(?:\\s+and\\s+its\\s+attached\\s+unit)?$';
/** A bonus that depends on the target, the moment or a pick is a rule to read, not a change to the printed profile. */
const DEPENDS = /\b(?:against|within|if|when|while|until|during|once|one of the following|may|can)\b/i;

export function readWeaponBoost(text: string | null | undefined): WeaponBoost | null {
  const desc = text ?? '';
  const blank = { s: 0, ap: 0, d: 0, at: 0, abilities: [] };
  const times = /\ball (\w+?)s? of the model have (two|three|four) times the range/i.exec(desc);
  if (times) return { ...blank, target: { family: times[1] + 's?' }, rangeTimes: numberOf(times[2]) };
  const allAp = /\bimprove the AP of all your weapons by (\d+)(?: to a maximum of (-\d+))?/i.exec(desc);
  if (allAp) return { ...blank, target: { kind: 'all' }, ap: -parseInt(allAp[1], 10), apBest: allAp[2] ? parseInt(allAp[2], 10) : undefined };
  for (const sentence of splitSentences(desc)) {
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

const STAT_WORD = /^(?:Strength|Toughness|Wounds?|Initiative|Attacks?|Leadership|Movement|Damage|AP|AT|AV|WS|BS|Weapon Skill|Ballistic Skill|Ward|Armou?r)\b(?!\s*\()/i;
/**
 * The abilities a "gains ..." clause names, in quotes or bare: 'the "Shred" ability', "Precision(5+) and cumulative -2 AP", "+1 Strength and Decimate".
 * The sheets write both, and an ability without its quotes used to be missed.
 */
export function abilitiesGranted(clause: string): string[] {
  const quoted = [...clause.matchAll(/["“]([^"”]+)["”]/g)].map(m => m[1].replace(/[,.;:]+$/, '').trim());
  if (quoted.length) return quoted;
  return clause.replace(/[+-]\d+"?\s+[A-Za-z]+/g, '').split(/,|\band\b/)
    .map(x => x.trim().replace(/^(?:(?:an?|the|cumulative|additional|ability|instance of)\s+)+/i, '').replace(/\s+(?:abilit(?:y|ies)|trait|special rule|rule)$/i, '').trim())
    .filter(x => /^[A-Z][A-Za-z!&' -]*(?:\([^()]*\))?$/.test(x) && !STAT_WORD.test(x) && !/^Ward\(/i.test(x));
}

/**
 * "All melee attacks of the model gain Poison(2+)", 'All ranged weapons gain the "Anti-Air" ability', "All ranged attacks by this model and its
 * attached unit have the Seeking ability": the ability every such weapon of the bearer gets. Null when the text gives none.
 */
export function readAllWeaponsAbility(text: string | null | undefined): { which: string; ability: string } | null {
  const desc = text ?? '';
  const m = /\bAll\s+(ranged|melee|bolt|arc|rad|heavy)?\s*(weapons?|attacks?)\b.*\b(?:gains?|have)\b(.*)/i.exec(desc);
  if (!m) return null;
  const which = (m[1] ?? '').toLowerCase();
  const quoted = /["']([^"']+)["']/.exec(m[3]);
  if (quoted && /^weapon/i.test(m[2])) return { which, ability: quoted[1] };
  const sentence = splitSentences(desc).find(s => /\bAll\s/i.test(s)) ?? desc;
  if (DEPENDS.test(sentence)) return null;
  const bare = abilitiesGranted(m[3].split('.')[0]);
  return bare.length ? { which, ability: bare[0] } : null;
}

/**
 * "Ranged weapons of the model gain Sunder(1).", "Melee attacks of the model gain Piercing(5+).": the ability an Exarch power gives every such weapon
 * of its model; "a cumulative instance of Sunder(1)" is returned as `cumulative Sunder(1)` (see abilityMerge). Null when the sentence depends on
 * something ("against units in cover").
 */
export function readModelWeaponsAbility(text: string | null | undefined): { type: 'ranged' | 'melee'; ability: string } | null {
  const m = /^(?:All\s+)?(ranged|melee)\s+(?:weapons|attacks)\s+of\s+the\s+model\s+gain\s+([^.]+)\.?$/i.exec((text ?? '').trim());
  if (!m || DEPENDS.test(m[0])) return null;
  const given = abilitiesGranted(m[2]);
  return given.length === 1 ? { type: m[1].toLowerCase() as 'ranged' | 'melee', ability: /\bcumulative\b/i.test(m[2]) ? `cumulative ${given[0]}` : given[0] } : null;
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
