import { lookupRule, normaliseKey } from '../vendor/src/data/coreRules';
import { seeTargetAfter, unitAbilityText } from '../vendor/src/data/seeRefs';
export {
  RULES,
  normaliseKey,
  lookupRule,
  lookupRuleGeneric,
  parseAbility,
} from '../vendor/src/data/coreRules';
export type { RuleEntry, AbilityPart } from '../vendor/src/data/coreRules';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A rule's text as HTML in which every quoted Core Rules name ("Shunting", "Move through cover"...) is a link to its
 * glossary page that shows the rule on hover or keyboard focus (class `rule-tip`, styled in Layout.astro). A quote that is
 * not a glossary entry stays plain. Everything else is escaped, so the result is safe for set:html.
 */
export function ruleTextHtml(text: string, units?: Record<string, { abilities?: string[] }>): string {
  // A quote right after a digit is an inch mark (+6" Movement), not the start of a quoted name: it would pair with the next quote and shift every name after it.
  const parts = text.split(/((?<![0-9])["“][^"”\n]{2,40}["”])/);
  return parts.map((part, i) => {
    const m = part.match(/^["“]([^"”\n]{2,40})["”]$/);
    if (m && units) {
      // "gains the "Shunting" ability (see Warp Spiders)": the ability's text is on that unit's datasheet, shown on hover (src/data/seeRefs.ts).
      const see = seeTargetAfter(parts[i + 1] ?? '');
      const seen = see ? unitAbilityText(units, see, m[1].trim()) : null;
      if (see && seen) return `<span class="rule-tip" tabindex="0" data-tip="${esc(`${m[1].trim()} (${see}): ${seen}`)}">${esc(part)}</span>`;
    }
    const rule = m ? lookupRule(m[1].trim()) : null;
    if (!m || !rule) return esc(part);
    const { key } = normaliseKey(m[1].trim());
    return `<a class="rule-tip" href="/glossary/${encodeURIComponent(key)}" data-tip="${esc(`${rule.displayName}: ${rule.description}`)}">${esc(part)}</a>`;
  }).join('');
}
