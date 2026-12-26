/**
 * What the army-wide rules of an Index tab change on a unit's card, read from the sheet's own sentence instead of retyped per codex.
 *
 * A datasheet carries only the NAME of such a rule ("Shield Host, Ward(5+)"); what it does is printed once, on the Index tab
 * (src/data/factionIndexRules.ts). The Sisters' Shield of Faith was a hand-written "6+" here, and the Custodes' "ALL of the model's attacks gain
 * the "Precision(5+)" ability" and the Votann's "gains the "Move through cover" ability" were nowhere: a rule to read, never on the card.
 *
 * Only what is ALWAYS true is taken. "Deflect against all attacks that are more than 12" away" and "As long as a unit contains 20 or more
 * models" depend on the table, and stay the text the player opens.
 */
import { FACTION_INDEX_RULES } from '../data/factionIndexRules';

export interface IndexGrants {
  /** Abilities the unit has ("Move through cover", "Objective Secured!"). */
  abilities: string[];
  /** Abilities every weapon of the unit has ("Precision(5+)"). */
  weaponAbilities: string[];
  /** The Ward save the rule is ("The model receives Ward(6+)"). */
  ward: number | null;
}

const NAME = '["“]([^"”]+)["”]\\s+(?:special\\s+)?(?:ability|rule)';
/** After the grant the sentence may go on with something else the rule allows, never with a condition on the grant itself. */
const END = '(?=\\s*(?:[.]|$)|\\s+and\\s+(?:can|may)\\b)';
const ABILITY = new RegExp(`(?:^|\\band )(?:the (?:model|unit) )?(?:gains?|receives?) the ${NAME}${END}`, 'i');
const ON_WEAPONS = new RegExp(`^all of the (?:model|unit)['’]s attacks gain the ${NAME}${END}`, 'i');
const WARD = /^the (?:model|unit) (?:gains?|receives?) Ward\((\d)\+\)\s*(?:[.]|$)/i;
const CONDITION = /^(?:if|when|while|as long as|once|each time|for (?:each|every)|on a|after|during)\b/i;

export function readIndexRule(text: string): IndexGrants {
  const out: IndexGrants = { abilities: [], weaponAbilities: [], ward: null };
  // The Index writes its longer rules as a list: "- The model gains ... - The model can never ...".
  for (const part of text.split(/(?:^|\s)-\s+|\n+|\.\s+/)) {
    const s = part.replace(/^[\s-]+/, '').trim();
    if (!s || CONDITION.test(s)) continue;
    const ward = WARD.exec(s);
    if (ward) { out.ward = parseInt(ward[1], 10); continue; }
    const weapons = ON_WEAPONS.exec(s);
    if (weapons) { out.weaponAbilities.push(weapons[1]); continue; }
    const ability = ABILITY.exec(s);
    if (ability) out.abilities.push(ability[1]);
  }
  return out;
}

const key = (name: string) => name.replace(/\*+$/, '').trim().toLowerCase();

let byName: Map<string, IndexGrants> | null = null;
/**
 * Every Index rule that gives something always, by name. The same name says the same thing in the two codices that share one.
 * The Marks of Chaos are not here: they are chosen, and give a vehicle, a character and a squad different things (lib/markMods.ts).
 */
function grantsByName(): Map<string, IndexGrants> {
  if (!byName) {
    byName = new Map();
    for (const rule of Object.values(FACTION_INDEX_RULES).flat()) {
      if (/^Mark of\b/i.test(rule.name)) continue;
      const g = readIndexRule(rule.text);
      if (g.abilities.length || g.weaponAbilities.length || g.ward !== null) byName.set(key(rule.name), g);
    }
  }
  return byName;
}

/** The rule names in a datasheet's ability lines: "Acts of Faith, Shield of Faith" names two, "Transport: ..." is a rule of its own. */
export const namedRules = (abilities: string[] | null | undefined): string[] =>
  (abilities ?? []).flatMap(a => String(a).includes(':') ? [] : String(a).split(/[,;]/)).map(key).filter(Boolean);

/** What the Index rules named on this datasheet give the unit. */
export function indexGrants(abilities: string[] | null | undefined): IndexGrants & { byRule: Array<{ rule: string } & IndexGrants> } {
  const table = grantsByName();
  const byRule = [...new Set(namedRules(abilities))].flatMap(n => { const g = table.get(n); return g ? [{ rule: n, ...g }] : []; });
  const wards = byRule.flatMap(g => g.ward ?? []);
  return {
    byRule,
    abilities: byRule.flatMap(g => g.abilities), weaponAbilities: byRule.flatMap(g => g.weaponAbilities),
    ward: wards.length ? Math.min(...wards) : null,
  };
}

/**
 * How many the army gets at this game size, for a rule that counts by it: "3 Reanimation Points (RPoints) for every 500 points of game size", "For
 * every full 2500 points of game size, the army gains 3 teleportation tokens", "For each started 500 points of game size, one "Ambush marker"".
 * STARTED rounds up, every other wording rounds down. Null for a rule that does not count. A Trait of the army may add to it: "You may set up one
 * additional "Ambush Marker" in Skirmishes, two additional markers in Pitched Battles, and three additional markers in Epic Battles."
 */
export function armyResource(text: string, pointLimit: number, traits: readonly string[] = [], engagement = ''): number | null {
  const m = /\bfor (?:each|every) (started |full )?(\d+) points of game size/i.exec(text);
  if (!m || !pointLimit) return null;
  const steps = pointLimit / parseInt(m[2], 10), times = /started/i.test(m[1] ?? '') ? Math.ceil(steps) : Math.floor(steps);
  const each = /\breceives (\d+) /i.exec(text.slice(0, m.index)) ?? /^[^.]*?\bgains (\d+) /i.exec(text.slice(m.index + m[0].length));
  return times * (each ? parseInt(each[1], 10) : 1) + traits.reduce((n, desc) => n + moreOfIt(text, desc, engagement), 0);
}

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
/** What a Trait's text adds to a counted rule at this size of battle; 0 when it speaks of something else. */
function moreOfIt(ruleText: string, desc: string, engagement: string): number {
  const named = /\badditional "([^"]+)" in Skirmish/i.exec(desc)?.[1];
  if (!named || !ruleText.toLowerCase().includes(`"${named.toLowerCase()}"`)) return 0;
  const size = engagement === 'skirmish' ? 'Skirmish' : /^epic/.test(engagement) ? 'Epic' : 'Pitched';
  return NUMBERS.indexOf(new RegExp(`\\b(\\w+) additional [^,.]*? in ${size}`, 'i').exec(desc)?.[1].toLowerCase() ?? 'zero');
}
