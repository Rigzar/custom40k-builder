/**
 * Hover tips in rule text (RuleText) and on a card's keyword line (KeywordTip), Discord 2026-11-19/20 (Celestine, TeCrisis).
 *   npx tsx scripts/check_rule_tips.ts
 *  - a tip never changes the text: every ability description renders to exactly its own characters;
 *  - the rules named in a sentence become tips (Ward(6+), Deep Strike, a quoted name) and ordinary words do not (Charge, Melee,
 *    Stealth Drone, Heavy);
 *  - a keyword with a rule shows it (Infantry, Psyker), one without stays plain.
 */
import * as ReactNS from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as any).React = ReactNS;
import { FACTION_LOADERS } from '../src/data/loaders';
import { RuleText, KeywordTip } from '../src/components/AbilityTokens';
type Any = any;

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const html = (text: string) => renderToStaticMarkup(createElement(RuleText, { text }));
const tips = (text: string) => [...html(text).matchAll(/cursor-help[^>]*>([^<]*)</g)].map(m => decode(m[1]));
const plain = (h: string) => decode(h.replace(/<[^>]+>/g, ''));

(async () => {
  const bad: string[] = [];
  const eq = (c: boolean, m: string) => { if (!c) bad.push(m); };

  // 1. the text survives, for every ability description in the game
  let n = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const u of Object.values<Any>(d.units ?? {})) {
      for (const ab of (u.abilities ?? []) as string[]) {
        const m = ab.match(/^[^:]{1,60}:\s*(.+)$/s); if (!m) continue;
        n++;
        const out = plain(html(m[1]));
        if (out !== m[1]) bad.push(`${fk}/${u.name}: text changed: "${m[1].slice(0, 60)}" -> "${out.slice(0, 60)}"`);
      }
    }
  }
  eq(n > 1000, `only ${n} ability descriptions found`);

  // 2. what becomes a tip and what does not
  eq(tips('The Repentia Superior has Ward(6+).').includes('Ward(6+)'), 'Ward(6+) is not a tip');
  eq(tips('While a Sage is alive, all weapons gain Deflagrate(6+).').includes('Deflagrate(6+)'), 'Deflagrate(6+) is not a tip');
  eq(tips('The Sage Deflagrate(6+) applies.').includes('Deflagrate(6+)') && plain(html('The Sage Deflagrate(6+) applies.')) === 'The Sage Deflagrate(6+) applies.', 'a leading capitalised word broke the tip or the text');
  eq(tips('It arrives via the rules for Deep Strike.').includes('Deep Strike'), 'Deep Strike is not a tip');
  eq(tips('The model gains "Deflect" and "Parry".').length === 2, 'quoted names are not both tips');
  for (const plainText of ['Passengers may perform a Charge command.', 'Melee attacks gain the ability.', 'Heavy weapons may fire.', 'Units that contain a Stealth Drone can\'t be targeted.', 'A friendly Daemon unit arrives.', 'Roll 1 on 2D6 (3 of them).'])
    eq(tips(plainText).length === 0, `an ordinary phrase became a tip: ${plainText} -> ${tips(plainText).join(', ')}`);

  // 3. keywords
  const kw = (k: string) => /cursor-help/.test(renderToStaticMarkup(createElement(KeywordTip, { keyword: k })));
  for (const k of ['infantry', 'vehicle', 'flyer', 'psyker', 'character model']) eq(kw(k), `keyword "${k}" has no tip`);
  for (const k of ['death guard', 'monster', 'terminator', 'priest', 'transport']) eq(!kw(k), `keyword "${k}" got a tip although the Core Rules define no such keyword`);

  console.log(`${n} ability descriptions rendered`);
  if (bad.length) { console.log(bad.slice(0, 20).join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  the text is never changed, rules are tips, ordinary words are not, keywords explain themselves');
})();
