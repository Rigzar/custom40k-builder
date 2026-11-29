/**
 * "The model gains the \"Shunting\" ability (see Warp Spiders)": the ability's text is on that datasheet and shows on hover (Celestine and TeCrisis,
 * Discord 2026-11-19/20). Also the inch mark: a quote right after a digit (+6" Movement) is NOT the start of a quoted name; before this it paired with
 * the next quote and shifted every name after it, so "Shunting" was never recognised.
 *   npx tsx scripts/check_see_refs.ts
 */
import * as ReactNS from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as any).React = ReactNS;
import { FACTION_LOADERS } from '../src/data/loaders';
import { seeTargetAfter, unitAbilityText } from '../src/data/seeRefs';
import { RuleText, ruleTextSegments } from '../src/components/AbilityTokens';
type Any = any;

/** "(see X)" sentences whose target cannot be resolved today, and why: the sheets' own naming, reported to the authors. */
const UNRESOLVED: Record<string, string> = {
  'chaos_daemons/Screamer of Tzeentch/Warp jaws': 'a weapon, not an ability, on the Screamers datasheet',
  'space_marines/Space Marine bike/Devastating Charge': 'the sentence says "Outrider Squads", the datasheet is "Outrider Bikes"',
  'tau_empire/Drone controllerᴵ/Drone protocols': 'there is no unit called "Tau Drones"',
};
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');

(async () => {
  const bad: string[] = [];
  const ok = (c: boolean, m: string) => { if (!c) bad.push(m); };
  let resolved = 0, refs = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    const arms = [d.armory_general, ...Object.values(d.armory_marks ?? {}), ...Object.values(d.armory_legions ?? {})];
    for (const a of arms as Any[]) for (const sec of ['weapons', 'equipment', 'daemon_weapons']) for (const it of (a?.[sec] ?? [])) {
      const desc = String(it.desc ?? '');
      const parts = desc.split(/((?<![0-9])["“][^"”\n]{2,40}["”])/);
      parts.forEach((p, i) => {
        const m = p.match(/^["“]([^"”\n]{2,40})["”]$/); if (!m) return;
        const see = seeTargetAfter(parts[i + 1] ?? ''); if (!see) return;
        refs++;
        const key = `${fk}/${it.name}/${m[1]}`;
        const text = unitAbilityText(d.units, see, m[1].trim());
        if (text) {
          resolved++;
          // and the pieces RuleText draws carry exactly that datasheet's text under the name
          const tip = ruleTextSegments(desc, d.units).find(x => x.tip && x.tip.name === `${m[1].trim()} (${see})`)?.tip;
          ok(!!tip && tip.description === text, `${key}: the tip does not carry the datasheet text of ${see}`);
        } else if (!UNRESOLVED[key]) bad.push(`${key}: "(see ${see})" resolves to nothing and is not a known exception`);
      });
    }
  }
  ok(resolved >= 5, `only ${resolved} see-references resolve (expected 5), the check did not look at the data it should`);

  // the inch mark: "+6\" Movement and the ability \"Jump pack\". Additionally, it gains the \"Shunting\" ability (see Warp Spiders)"
  const eld: Any = await (FACTION_LOADERS as Any).eldar();
  const wjg = eld.armory_general.equipment.find((x: Any) => x.name === 'Warp jump generator');
  const segs = ruleTextSegments(wjg.desc, eld.units);
  const shunting = segs.find(x => x.tip?.name === 'Shunting (Warp Spiders)')?.tip;
  ok(!!shunting && /^The unit rolls and moves an additional 1D6/.test(shunting.description), 'Warp jump generator: "Shunting" shows the Warp Spiders datasheet text');
  ok(segs.map(x => x.text).join('') === wjg.desc, 'Warp jump generator: the text is unchanged by the tips');
  ok(!!segs.find(x => x.tip?.label.includes('Jump pack')), 'Warp jump generator: "Jump pack" still gets its glossary tip');
  const html = decode(renderToStaticMarkup(createElement(RuleText, { text: wjg.desc, units: eld.units })));
  ok(html.replace(/<[^>]+>/g, '') === wjg.desc, `Warp jump generator: the rendered text changed: ${html.replace(/<[^>]+>/g, '')}`);
  // without the units map the same sentence still explains "Jump pack" from the glossary and does not break
  const noUnits = decode(renderToStaticMarkup(createElement(RuleText, { text: wjg.desc })));
  ok(noUnits.replace(/<[^>]+>/g, '') === wjg.desc, 'without units the text is unchanged');

  console.log(`${refs} see-references, ${resolved} resolved, ${Object.keys(UNRESOLVED).length} known exceptions`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  a name followed by "(see Unit)" shows that datasheet\'s own text, and an inch mark no longer shifts the quotes');
})();
