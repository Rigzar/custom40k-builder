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
import { readModelRatio } from '../src/data/modelRatios';
type Any = any;

/** Known and OPEN: the sheet's sentence and the stored group disagree and the decision is not ours. Each needs the author. */
const OPEN: Record<string, string> = {
};

/** `one` is right on a squadron when the sentence itself counts: "May swap ONE Reaper chain-cleaver", "May swap THE OTHER". */
const EXPLICIT_ONE: Record<string, string> = {
  'knight_households/Armiger#0': 'the sentence says one Reaper chain-cleaver',
  'knight_households/Armiger#1': 'the sentence says the other Reaper chain-cleaver',
};

const W: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = '(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : W[s.toLowerCase()]);

(async () => {
  const bad: string[] = [];
  let ratio = 0, allSwap = 0, mustPick = 0, squad = 0, perArmy = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const [un, u] of Object.entries<Any>(d.units ?? {})) {
      (u.option_groups ?? []).forEach((g: Any, gi: number) => {
        const key = `${fk}/${un}#${gi}`;
        const h = String(g.header ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
        const c = g.constraint ?? {};
        if (OPEN[key]) return;
        // "Per 5 Accursed Cultist models you may set up 1 Torment" caps a MODEL ROW (src/data/modelRatios.ts, scripts/check_model_ratios.ts), not an option pick.
        if (readModelRatio(g.header ?? '')) return;
        // 1. a ratio sentence is a per_n constraint
        const m = h.match(new RegExp(`^(?:for (?:every|each)|per) ${NUM} (?:other )?[a-z' -]*?models?(?: in the unit)?,? (?:up to )?${NUM}\\b`));
        if (m && !/\bmay form\b/.test(h)) {
          ratio++;
          const per = n(m[1]), cnt = n(m[2]);
          if (c.type !== 'per_n' || c.per_n !== per || (c.count_per_n ?? 1) !== cnt) bad.push(`${key}: "${g.header}" is stored ${JSON.stringify(c)}, expected per_n ${per} x${cnt}`);
        }
        // 1b. "Must pick one weapon from this list" on a unit of several models (a squadron, "Every model is equipped with ...") is bought
        //     by each model: `every`, as on the Field Ordnance Battery (a Heavy Ordnance Carriage of two could arm only one carriage).
        if (/^must pick (?:one|a) weapon from this list/.test(h) && g.choices?.length) {
          const models = (u.models ?? []).reduce((s: number, m: Any) => s + (m.max > 0 ? m.max : 0), 0);
          if (models >= 2) { mustPick++; if (c.type !== 'every') bad.push(`${key}: "${g.header}" on a unit of up to ${models} models is stored ${JSON.stringify(c)}, expected every`); }
        }
        // 1c. A squadron of one model type (1-2 Onagers, "Every model is equipped with ...") whose sheet says "May swap the X" / "Can replace the X" /
        //     "May take a secondary weapon": each vehicle may, so the player picks how many (Rigzar, 2026-11-29: "it is a selector with a quantity").
        //     The Hellhounds, Griffon, Hydra and Manticore were already `every`; the Onager, Archaeopter, Looted Valkyrie and Destroyer were `one`.
        if (/^(?:may|can) (?:swap|replace|exchange|be equipped|take|have)\b/.test(h) && g.choices?.length && c.type === 'one' && !g.per_model && !g.applies_to_model && !g.variant_link) {
          const fielded = (u.models ?? []).filter((x: Any) => x.max > 0);
          const total = fielded.reduce((s: number, x: Any) => s + x.max, 0);
          if (fielded.length === 1 && total >= 2) { squad++; if (!EXPLICIT_ONE[key]) bad.push(`${key}: "${g.header}" on a squadron of up to ${total} is stored one, expected every (each vehicle may)`); }
        }
        // 1d. "One X per army can be upgraded to a Y" is a unique upgrade (the validator caps it at one per army); T'au Commander -> Shas'o was `one`.
        if (/^one [a-z' -]+ per army (?:can|may) be upgraded to\b/.test(h) && !g.choices?.length) {
          perArmy++;
          if (c.type !== 'unique_upgrade' || !g.is_unique_per_army) bad.push(`${key}: "${g.header}" is stored ${JSON.stringify(c)} with is_unique_per_army ${g.is_unique_per_army}, expected unique_upgrade`);
        }
        // 1e. "Every model must pick two weapons" (Deff Dreads) is two PER MODEL and mandatory: per_n 1 x2, required. It was a fixed maximum of two for the whole unit.
        {
          const mp = /^every model must pick (two|three|four|[2-9]) weapons?/.exec(h);   // "one weapon" is `every` already (Killa Kans)
          if (mp) {
            const cnt = n(mp[1]);
            if (c.type !== 'per_n' || c.per_n !== 1 || c.count_per_n !== cnt || !c.required) bad.push(`${key}: "${g.header}" is stored ${JSON.stringify(c)}, expected per_n 1 x${cnt}, required`);
          }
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
  // 3. The Horus Heresy books are GENERATED from the sheets (scratch_cx/hh_codex/build_units.cjs, enforceWording), so what the generator
  //    promises is checked here: a list under "Every/All/Any/Each X may" is `every`, "Every model may gain ... for +P" is `every`, and
  //    "up to N X for +P points each" is a counted tick-box. Qualified ("Any model WITH ...") and two-price headers are left alone.
  let hh = 0;
  for (const fk of ['horus_heresy_loyal', 'horus_heresy_traitor']) {
    const d: Any = await (FACTION_LOADERS as Any)[fk]();
    for (const [un, u] of Object.entries<Any>(d.units ?? {})) {
      (u.option_groups ?? []).forEach((g: Any, gi: number) => {
        const h = String(g.header ?? '').replace(/^Only (?:with|for) [^,]+,\s*/i, '').toLowerCase();
        const c = g.constraint ?? {}; const key = `${fk}/${un}#${gi}`;
        const whole = /^(?:every|all|any|each)\b/.test(h) && !/^any model (?:with|that|which|equipped)\b/.test(h);
        const prices = (h.match(/for \+?-?\d+\s*points?/g) || []).length;
        if (whole && g.choices?.length) { hh++; if (c.type === 'one') bad.push(`${key}: "${g.header}" lists choices for every model but is stored one`); }
        else if (whole && !g.choices?.length && g.inline_pts != null && !g.per_model && prices <= 1 && !/\bper army\b/.test(h)) { hh++; if (c.type === 'one') bad.push(`${key}: "${g.header}" is bought by every model but is stored one (charged once)`); }
        const up = h.match(/\bup to (\w+)\b/);
        if (!g.choices?.length && g.inline_pts != null && /points? each\b/.test(h) && up && n(up[1]) > 1) { hh++; if (c.type !== 'per_n' || g.per_model) bad.push(`${key}: "${g.header}" should be a counted tick-box (per_n 1 x${n(up[1])}) without per_model`); }
      });
    }
  }
  console.log(`${ratio} ratio headers, ${allSwap} "all may swap" headers, ${mustPick} multi-model "must pick" headers, ${squad} squadron groups still stored as one (all explicit), ${perArmy} per-army upgrades and ${hh} Horus Heresy generator headers checked, ${Object.keys(OPEN).length} known open`);
  if (ratio < 10 || allSwap < 25) bad.push(`too few headers found (${ratio}/${allSwap}): the check did not look at the data it should`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  every ratio and every "all may swap" sentence matches its constraint');
})();
