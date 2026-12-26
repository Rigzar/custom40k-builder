/**
 * A rule GIVEN BY NAME ("The model gains the "Shunt" ability") with what it does. The Core Rules explain most names; the others are printed on
 * one datasheet of the same codex ("Shunt: Once per game, ..."), and a bike, a relic or a Trait that hands the rule to another model showed the
 * bare name (GH#362: Sons of Mars and "Blessing of the Omnissiah"; ten items and Traits in five codexes).
 */
import type { FactionData } from '../types/data';
import { lookupRule } from '../data/coreRules';
import { grantedRuleNames } from './grantText';

const linesOf = new WeakMap<object, Map<string, string>>();

/** The codex's own lines "Name: text", by name. Every datasheet that prints a rule prints it with the same words (checked 2026-12-26). */
function codexLines(codex: Pick<FactionData, 'units'>): Map<string, string> {
  let lines = linesOf.get(codex);
  if (!lines) {
    linesOf.set(codex, lines = new Map());
    for (const u of Object.values(codex.units)) for (const a of u.abilities ?? []) {
      const name = /^([^:.]{3,60}):\s+\S/.exec(a)?.[1].trim().toLowerCase();
      if (name && !lines.has(name)) lines.set(name, a);
    }
  }
  return lines;
}

/** "Shunt" -> "Shunt: Once per game, ...". A name the rulebook explains, or that nobody explains, comes back as it is. */
export function withRuleText(codex: Pick<FactionData, 'units'>, name: string): string {
  return name.includes(':') || lookupRule(name) ? name : codexLines(codex).get(name.trim().toLowerCase()) ?? name;
}

/** The rules a Trait's sentence gives by name, as lines of the card: only the ones somebody explains. */
export function rulesGivenBy(codex: Pick<FactionData, 'units'>, text: string | undefined): { name: string; desc?: string }[] {
  return grantedRuleNames(text).flatMap(n => {
    const line = withRuleText(codex, n), at = line.indexOf(':');
    return at > 0 && line !== n ? [{ name: line.slice(0, at), desc: line.slice(at + 1).trim() }] : lookupRule(n) ? [{ name: n }] : [];
  });
}
