/**
 * Option-group wording vs the constraint the group carries (DemonGyro's option-wording test bench, Discord 2026-11-24).
 * The header is the sheet's own sentence; the constraint is what the engine enforces. They must say the same thing:
 *   "For each/every N models, one X may ..."      -> per_n (N, count)         (variantPromotionCap and the counted tick-box scale with the squad)
 *   "All X may swap / The entire squad may replace" -> every                  (each model may swap), or `one` ONLY for "all REMAINING models"
 *                                                       (allRemaining.ts expands that single tick-box to every remaining model)
 *   "Up to N ..." / "(max N)"                       -> fixed_max N
 * Found with it: Space Marines Infiltrator Squad (Helix Adept "for each 5 models" was `one`: one at 10 models instead of two) and
 * Sisters Novitiate ("All Sister Novitiate may swap their Autoguns" was `one`: one model swapped, not all).
 *   npx tsx scripts/check_option_wording.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
type Any = any;

/** Known and OPEN: the sheet's sentence and the stored group disagree and the decision is not ours. Each needs the author. */
const OPEN: Record<string, string> = {
  'chaos_space_marines/Accursed Cultists#1': 'Per 5 Accursed Cultist models you may set up 1 Torment: the Torment is a model row 1-3 on the sheet, the ratio is enforced nowhere',
  'horus_heresy_loyal/Crimson Paladins Squad#0': 'HH alpha (hidden): "for each 5 models" stored as one',
  'horus_heresy_loyal/Seeker Squad#2': 'HH alpha (hidden): Helix Adept sentence copied from the Infiltrator Squad into a Seeker Squad',
  'horus_heresy_traitor/Seeker Squad#2': 'HH alpha (hidden): Helix Adept sentence copied from the Infiltrator Squad into a Seeker Squad',
};

const W: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = '(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : W[s.toLowerCase()]);

(async () => {
  const bad: string[] = [];
  let ratio = 0, allSwap = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const [un, u] of Object.entries<Any>(d.units ?? {})) {
      (u.option_groups ?? []).forEach((g: Any, gi: number) => {
        const key = `${fk}/${un}#${gi}`;
        const h = String(g.header ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
        const c = g.constraint ?? {};
        if (OPEN[key]) return;
        // 1. a ratio sentence is a per_n constraint
        const m = h.match(new RegExp(`^(?:for (?:every|each)|per) ${NUM} (?:other )?[a-z' -]*?models?(?: in the unit)?,? (?:up to )?${NUM}\\b`));
        if (m && !/\bmay form\b/.test(h)) {
          ratio++;
          const per = n(m[1]), cnt = n(m[2]);
          if (c.type !== 'per_n' || c.per_n !== per || (c.count_per_n ?? 1) !== cnt) bad.push(`${key}: "${g.header}" is stored ${JSON.stringify(c)}, expected per_n ${per} x${cnt}`);
        }
        // 2. "All X may swap" is every, or one for "all remaining"
        if (/^(?:all|the (?:whole|entire) (?:unit|squad))\b/.test(h) && /\b(?:swap|replace)\b/.test(h) && (g.replaces?.length ?? 0) > 0 && g.choices?.length && !/mark of chaos/.test(h)) {
          allSwap++;
          const remaining = /\bremaining\b/.test(h);
          if (!(c.type === 'every' || (remaining && c.type === 'one'))) bad.push(`${key}: "${g.header}" is stored ${JSON.stringify(c)}, expected every`);
        }
      });
    }
  }
  console.log(`${ratio} ratio headers and ${allSwap} "all may swap" headers checked, ${Object.keys(OPEN).length} known open`);
  if (ratio < 10 || allSwap < 25) bad.push(`too few headers found (${ratio}/${allSwap}): the check did not look at the data it should`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  every ratio and every "all may swap" sentence matches its constraint');
})();
