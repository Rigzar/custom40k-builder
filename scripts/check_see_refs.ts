/**
 * "The model gains the \"Shunting\" ability (see Warp Spiders)": what the place it points to writes shows on hover (Celestine and TeCrisis, Discord
 * 2026-11-19/20). A reference resolves to a unit's ability or, failing that, its weapon ("Warp jaws" on Screamers); to the drone datasheets
 * ("Drone protocols" on Tau Drones); or to a power of a discipline ("Doombolt (see Tzeentch psychic discipline)", unquoted).
 * Also the inch mark: a quote right after a digit (+6" Movement) is NOT the start of a quoted name; before this it paired with the next quote and
 * shifted every name after it, so "Shunting" was never recognised.
 *   npx tsx scripts/check_see_refs.ts
 */
import * as ReactNS from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as any).React = ReactNS;
import { FACTION_LOADERS } from '../src/data/loaders';
import { seeTargetAfter, seeText } from '../src/data/seeRefs';
import { RuleText, ruleTextSegments } from '../src/components/AbilityTokens';
type Any = any;

/** "(see X)" sentences whose target cannot be resolved today, and why: the sheets' own naming, for the authors. */
const UNRESOLVED: Record<string, string> = {
  'space_marines/Space Marine bike/Devastating Charge': 'the sentence says "(see Outrider Squads)", the datasheet is "Outrider Bikes" and its ability is "Devastating assault"',
};
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const sourcesOf = (d: Any) => ({ units: d.units, drones: d.drones, disciplines: d.disciplines });

(async () => {
  const bad: string[] = [];
  const ok = (c: boolean, m: string) => { if (!c) bad.push(m); };
  let resolved = 0, refs = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    const see = sourcesOf(d);
    const arms = [d.armory_general, ...Object.values(d.armory_marks ?? {}), ...Object.values(d.armory_legions ?? {})];
    for (const a of arms as Any[]) for (const sec of ['weapons', 'equipment', 'daemon_weapons']) for (const it of (a?.[sec] ?? [])) {
      const desc = String(it.desc ?? '');
      const segs = ruleTextSegments(desc, see);
      // every "(see X)" in the description is either a tip that carries the target's text, or a known exception
      for (const m of desc.matchAll(/\((?:see|See) ([^)]+)\)/g)) {
        refs++;
        const before = desc.slice(0, m.index);
        // the name the reference belongs to: the last quoted name, or an unquoted capitalised power before "discipline)"
        const quoted = [...before.matchAll(/(?<![0-9])["“]([^"”\n]{2,40})["”]/g)].pop()?.[1];
        const unquoted = /discipline$/i.test(m[1].trim()) ? /([A-Z][A-Za-z'’]+(?: [A-Z][A-Za-z'’]+){0,2}) $/.exec(before)?.[1] : undefined;
        const name = (unquoted ?? quoted)?.trim();
        if (!name) { bad.push(`${fk}/${it.name}: could not find the name before "(see ${m[1]})"`); continue; }
        const key = `${fk}/${it.name}/${name}`;
        const text = seeText(see, seeTargetAfter(desc.slice((m.index ?? 0) - 40 < 0 ? 0 : (m.index ?? 0) - 40)) ?? m[1].trim(), name) ?? seeText(see, m[1].trim(), name);
        if (text) {
          resolved++;
          const tip = segs.find(x => x.tip && x.tip.name === `${name} (${m[1].trim()})`)?.tip;
          ok(!!tip && tip.description === text, `${key}: the tip does not carry the text of ${m[1]}`);
          // the text drawn is the text written
          const html = decode(renderToStaticMarkup(createElement(RuleText, { text: desc, see })));
          ok(html.replace(/<[^>]+>/g, '') === desc, `${key}: the rendered text changed`);
        } else if (!UNRESOLVED[key]) bad.push(`${key}: "(see ${m[1]})" resolves to nothing and is not a known exception`);
      }
    }
  }
  ok(resolved >= 8, `only ${resolved} see-references resolve (expected 8), the check did not look at the data it should`);

  // the three kinds, by name
  const get = (d: Any, n: string) => [d.armory_general, ...Object.values(d.armory_marks ?? {}), ...Object.values(d.armory_legions ?? {})].flatMap((a: Any) => [...(a?.weapons ?? []), ...(a?.equipment ?? [])]).find((x: Any) => x.name === n);
  const tipOf = (d: Any, item: string, tipName: string) => ruleTextSegments(get(d, item).desc, sourcesOf(d)).find(x => x.tip?.name === tipName)?.tip;
  const eld: Any = await (FACTION_LOADERS as Any).eldar();
  const shunting = tipOf(eld, 'Warp jump generator', 'Shunting (Warp Spiders)');
  ok(!!shunting && /^The unit rolls and moves an additional 1D6/.test(shunting.description), 'Warp jump generator: "Shunting" shows the Warp Spiders datasheet text');
  ok(!!ruleTextSegments(get(eld, 'Warp jump generator').desc, sourcesOf(eld)).find(x => x.tip?.label.includes('Jump pack')), 'Warp jump generator: "Jump pack" still gets its glossary tip');
  const cd: Any = await (FACTION_LOADERS as Any).chaos_daemons();
  const jaws = tipOf(cd, 'Screamer of Tzeentch', 'Warp jaws (Screamers)');
  ok(!!jaws && /Melee/.test(jaws.description) && /AP -4/.test(jaws.description), `Screamer of Tzeentch: "Warp jaws" shows the weapon profile (got ${jaws?.description})`);
  const tau: Any = await (FACTION_LOADERS as Any).tau_empire();
  const proto = tipOf(tau, 'Drone controllerᴵ', 'Drone protocols (Tau Drones)');
  ok(!!proto && /^Drones are ignored when determining/.test(proto.description), 'Drone controller: "Drone protocols" shows the drone datasheet text');
  const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
  const doom = tipOf(csm, 'Blasted standard', 'Doombolt (Tzeentch psychic discipline)');
  ok(!!doom && /cast/.test(doom.description), `Blasted standard: the unquoted "Doombolt" shows the power (got ${doom?.description})`);
  // the unquoted rule must not turn ordinary capitalised words into tips
  ok(ruleTextSegments('The Sage Deflagrate(6+) applies.', sourcesOf(csm)).filter(x => x.tip).length === 1, 'a plain sentence got extra tips');

  console.log(`${refs} see-references, ${resolved} resolved, ${Object.keys(UNRESOLVED).length} known exception`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  a name followed by "(see ...)" shows what that unit, drone sheet or discipline writes, and an inch mark no longer shifts the quotes');
})();
