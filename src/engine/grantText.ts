/**
 * Does the model have this ALL THE TIME? The one judge of a rule text that gives something ("gains Ward(4+)", 'gains the "Warded" ability',
 * "+1 Strength", "a 2+ armor save").
 *
 * The question used to be answered three times, with three lists of words: one for the stats, one for a ward save stated by its number, one
 * for the word "Warded". The third knew a single condition, so Emperor's Grace ("Select one unit during your Reinforcement phase ... The unit
 * gains the "Warded" ability until the end of the current battle round") gave the Palatine and the Canoness a better save for good (GH#361),
 * and the Ork force fields ("against ranged attacks") showed as a save against everything.
 */

/** Words that tie what a sentence gives to a moment, a condition or an opponent, wherever they stand in it. */
const CONDITION = /\b(?:until|when|whenever|while|during|once per|at the start|at the end|everytime|every time|each time|for the rest|if|as long as|may (?:choose|gain|activate)|can choose|against|in melee|within \d)\b/i;
/** Words that do so only when they come BEFORE the bonus: "gains the "Frenzy" ability and roll 2D6 (pick highest) for..." is a plain grant and one more rule. */
const CONDITION_BEFORE = /\b(?:instead|roll \d*d\d)\b/i;
/** The first thing a sentence gives: "+1 Strength", "+1" Movement", "a 4+ ward save", "Ward(4+)". */
const BONUS = /\+\d|\d\+\s+(?:armou?r|ward|invulnerab\w+)\s+sav(?:e|ing throw)|\bgains an? \d\+ save|\bWard\(\d\+\)/i;
/** A list is opened by a choice or a roll: "may choose an enhancement:", "Roll 1D3:", "select one of the following:". */
const PICKS = /\b(?:select|choose|chooses|pick|roll|one of the following)\b/i;
/** The next sentences are about the unit picked here, not about the model whose rule it is: "Select one unit ... The unit gains...". */
const PICKS_A_UNIT = /\b(?:select|choose|nominate|pick)s?\b[^.]*\b(?:units?|models?|vehicles?)\b/i;
const ABOUT_THE_PICK = /^\s*(?:the|that|those|these|this) (?:units?|models?|vehicles?|targets?)\b|^\s*(?:it|they)\b/i;
const LIST_ENTRY = /^\s*(?:\d+\s*[-–:).]|[-•–]\s)/;

/**
 * Words that say a bonus goes to OTHER units or to a WEAPON, not into the bearer's own stat block. "one weapon of the model gains" is for a
 * weapon (Artifact of Gork ... or Mork); "friendly <Canoptek> or <Necron> creature unit" is another unit (the Necron Atomic Energy
 * Manipulator gave its bearer the +1 S/T it gives away: Sophtym, Discord 2026-11-17); "+5 Strength for these attacks" (Siege Breaker,
 * GH#305) is a trade made attack by attack.
 */
export const AURA_PHRASES = /\+\d+ \w+ for (?:these|those) (?:melee |ranged )?attacks|attached unit|friendly unit|friendly [^.]{0,60}?\bunits?\b|roll 1d6 during each [a-z]+ phase\. if the result|friendly model|enemy unit|enemy model|the target|all models of|models in the target|models from an|(?:one|all) (?:melee |ranged )?weapons? of (?:the|this) model|\badvanced bioforms\b/i;

function isConditional(sentence: string): boolean {
  const s = sentence
    // "gains +1" Movement when equipped with a Jump pack" names the gear that has to be there; "while it is alive" is always, for the model itself.
    .replace(/\bwhen equipped with\b[^.]*/i, '').replace(/\bwhile (?:it|he|she|the model|this model) is alive\b/i, '')
    // "The model and all friendly units within 6" gain...": the distance is for the friends.
    .replace(/\b((?:the|this) model) and (?:all|any) friendly units?\b[^.]*?\bwithin \d+["″]/i, '$1');
  if (CONDITION.test(s)) return true;
  const c = s.search(CONDITION_BEFORE);
  if (c < 0) return false;
  const bonus = s.search(BONUS);
  return bonus < 0 || c < bonus;
}

/**
 * A second thing the same subject does, with its own condition: "gains "Anti-Grav" AND ALWAYS advances 6" when using an "Advance" order",
 * "gains +1 Leadership, BUT LOSES this bonus if it ever flees".
 */
const NEXT_PREDICATE = /,? (?:and|but) (?=(?:always|never|may|can|cannot|must|rolls?|counts?|loses?)\b)/i;

export interface GrantSentence { text: string; /** Always true: no condition, no moment, not one line of a choice. */ always: boolean }

/** One line, cut into sentences. A "!" inside a quoted name ("Objective secured!") does not end one, and an inches mark (6") does not open a quote. */
function sentencesOf(line: string): string[] {
  const masked = line.replace(/(\d)"/g, '$1″').replace(/["“][^"”]*["”]/g, q => q.replace(/[.!?]/g, '_'));
  return [...masked.matchAll(/[^.!?]+[.!?]*/g)].map(m => line.slice(m.index, m.index + m[0].length));
}

/** The sentences of a rule text, each with whether what it gives is always there. */
export function grantSentences(text: string | null | undefined): GrantSentence[] {
  // Some lines miss the period: "Necrodermis: The model gains Ward(4+) If it loses its last wound, it explodes...". A capital If / When starts a sentence.
  // The full stop written inside the quotes ("Massive(1)" and "Unyielding.") closes the sentence, not the name.
  const src = (text ?? '').replace(/\.(["”])/g, '$1.').replace(/\)\s+(?=(?:If|When|While|Once|Additionally)\b)/g, '). ');
  const out: GrantSentence[] = [];
  let listIsPicked = false;
  for (const line of src.split(/\r?\n/)) {
    const entry = LIST_ENTRY.test(line);
    if (!entry) listIsPicked = false;
    let aboutThePick = false;
    // "1. Archaeotech Weapons: ..." is one sentence with a number in front, not two.
    for (const s of sentencesOf(line.replace(/^(\s*\d+)\./, '$1)'))) {
      const conditional = isConditional(s);
      const hidden = (entry && listIsPicked) || (aboutThePick && ABOUT_THE_PICK.test(s));
      // A condition colours its own clause and the ones after it, not what was given before.
      const clauses = conditional ? s.split(NEXT_PREDICATE) : [s];
      const from = clauses.findIndex(isConditional);
      if (from > 0) out.push({ text: clauses.slice(0, from).join(' and '), always: !hidden });
      out.push({ text: from > 0 ? clauses.slice(from).join(' and ') : s, always: !conditional && !hidden });
      if (PICKS_A_UNIT.test(s)) aboutThePick = true;
      if (!entry && /:\s*$/.test(s)) listIsPicked = conditional || PICKS.test(s);
    }
  }
  return out;
}

/** The sentences of a text whose bonus is always true. */
export function permanentText(text: string | null | undefined): string {
  return grantSentences(text).filter(s => s.always).map(s => s.text).join(' ');
}

/** The bearer is named first, whoever else gets it too. */
const BEARER_TOO = /\b(?:(?:this|the) model|it) and (?:(?:its|an|any|the) (?:attached )?unit|(?:all|any) friendly units?)\b|\bfor itself and\b/i;

/**
 * The sentences of an item's text that are about the bearer himself: always true, and no aura on others. "The model and its attached unit
 * gain +1 Strength" counts (the model is the bearer, the unit gets it too: not modelled); "The attached unit gains..." and "friendly units
 * within 12" gain..." do not.
 */
export function bearerSentences(text: string | null | undefined): string[] {
  return grantSentences(text).filter(s => s.always && (BEARER_TOO.test(s.text) || !AURA_PHRASES.test(s.text))).map(s => s.text);
}
export const bearerText = (text: string | null | undefined): string => bearerSentences(text).join(' ');

const QUOTED = [/"([^"]+)"/g, /(?:^|[^A-Za-z0-9])'([^']+?)'(?![A-Za-z0-9])/g];
/**
 * The names a text puts in quotes, with where each one starts. An inches mark is a double quote too ("+6" movement and the "Jump pack"
 * rule"): a quote straight after a digit is a measurement. Single quotes are read apart, so an apostrophe (model's) never opens one, and
 * without a lookbehind, which kills the whole app on an older iPad.
 */
function quotedIn(text: string): { name: string; at: number; after: string }[] {
  const s = text.replace(/(\d)"/g, '$1″').replace(/[“”]/g, '"');
  return QUOTED.flatMap(re => [...s.matchAll(re)].map(m => {
    // "Shock Troops," with the comma inside: trailing punctuation is the sentence's. A closing bracket is part of the name (Massive(1)).
    const at = m.index + m[0].indexOf(m[1]);
    return { name: m[1].replace(/[,.;:]+$/, '').trim(), at, after: s.slice(m.index + m[0].length) };
  })).filter(q => q.name);
}
/** Every name a text puts in quotes, whether it gives it or only talks about it: the rules a reader may want explained. */
export const quotedNames = (text: string | null | undefined): string[] => quotedIn(text ?? '').map(q => q.name);

const GIVES = /\b(?:gains?|gets?|receives?|has|have)\b/gi;
/** Between the "gains" and the name the sentence has turned to something else: "...and ignores the first "Crew Shaken" vehicle damage". */
const TURNS = /\b(?:ignores?|immune|suffers?|affected|prevents?|loses?|removes?|uses?|using|against|like|as if|for (?:its|their))\b/i;
/** A name that is not a rule of the model: a "Stand & Shoot" order, a "Perils of the Warp" attack, a "Kai gun" weapon. */
const NOT_A_RULE = /^\s*(?:orders?|commands?|attacks?|keywords?|tokens?|results?|(?:\w+ )?weapons?)\b/i;

/**
 * The rules a text gives the bearer by name: 'The model gains the "Deep Strike" and "Unyielding" abilities.' Only what a sentence GIVES him,
 * all the time. Every other name in quotes used to be listed as an ability of the model too, 50 items in 15 factions: "Crew Shaken" (Machine
 * spirit), "Slay the Warlord" (I am Alpharius), "Synapse" (Resonator), "Slow" ("can't be used on a weapon with the "Slow" ability").
 */
export function grantedRuleNames(text: string | null | undefined): string[] {
  const out: string[] = [];
  for (const s of bearerSentences(text)) {
    const verbs = [...s.replace(/(\d)"/g, '$1″').matchAll(GIVES)];
    // "All melee weapons of the model gain ...", "A "Bolt" weapon of the model gains ...": the weapon rows show those.
    if (!verbs.length || /\b(?:weapons?|attacks)\b/i.test(s.slice(0, verbs[0].index))) continue;
    for (const q of quotedIn(s)) {
      const verb = verbs.filter(v => v.index < q.at).pop();
      if (!verb || TURNS.test(s.slice(verb.index, q.at)) || NOT_A_RULE.test(q.after)) continue;
      if (!out.includes(q.name)) out.push(q.name);
    }
  }
  return out;
}
