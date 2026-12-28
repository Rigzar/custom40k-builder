/**
 * Which slot an archetype moves a unit to is what its sheet says, no more and no less: "Allarus Custodians and Aquilon Custodians can be taken as
 * Troops", "Custodian Guard and Sisters of Silence become Elite choices", "All other Troops become Elite choices". Both ways, for every archetype of
 * every codex: a unit the sentence names is in that slot, and a unit in another slot than its datasheet's is named by a sentence. Until 2026-12-26
 * Tharanatoi and Einhyr Guard also moved the Troops their sheet does not name (Sagittarum Custodians, Ironkin Steeljacks) to Elites.
 */
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
(globalThis as any).localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
type Any = any;
const flat = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/\b(\w{4,}?)s\b/g, '$1').replace(/\b(?:unit|squad|brood|platoon|selection)\b/g, ' ').replace(/[^a-z0-9<> ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** The sheet's own name for a unit, when it is not the name of its tab. */
const ALIAS: Record<string, string> = { 'jetbike custodians': 'Vertus Praetors', nobs: 'Nobz', outriders: 'Outrider Bikes' };
/** Left as they are, each for a reason. */
const ACCEPTED: Record<string, string> = { 'eldar / Aspect Focus / Crimson Hunter': 'a Flyer with the <Aspect> keyword: asked to the author whether it is meant to be a Troops choice' };
let bad = 0, sentences = 0, moves = 0;
const fail = (m: string) => { bad++; console.log('FAIL ' + m); };
(async () => {
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { getArchetypeRule, getEffectiveSlot } = await import('../src/engine/archetypes');
  for (const f of Object.keys(FACTION_LOADERS)) {
    if (/^(?:horus_heresy|legio_titanicus)/.test(f)) continue;
    const d: Any = await (FACTION_LOADERS as Any)[f]();
    const units = Object.values(d.units) as Any[];
    for (const a of d.archetypes ?? []) {
      if (/ draft$/.test(a.name)) continue;
      const rule = getArchetypeRule(a.name);
      const says: Array<{ line: string; text: string; to: string }> = [];
      for (const line of String(a.desc ?? '').split('\n')) {
        const m = /^-?\s*(.*?)\s+(?:(?:can|may) be taken as (Troops)|becomes?(?: an?)? (Elite|Troop)s? [Cc]hoices?)\b/i.exec(line);
        if (m) { says.push({ line, text: m[1].replace(/\b(?:Jetbike Custodians|Nobs|Outriders)\b/g, x => ALIAS[x.toLowerCase()]), to: m[2] || /^troop/i.test(m[3]) ? 'Troops' : 'Elites' }); sentences++; }
      }
      const named = (u: Any, s: { text: string }): boolean => {
        const except = /^With the exception of ([^,]+),\s*(.*)$/i.exec(s.text), text = ` ${flat(except ? except[2] : s.text)} `;
        if (except && flat(except[1]) === flat(u.name)) return false;
        if (/\bother troop\b/.test(text)) return u.slot === 'Troops' && !says.some(x => x !== s && x.to === 'Troops' && named(u, x));
        const non = /non[ -]<([^>]+)>/i.exec(s.text); if (non) return u.slot === 'Troops' && !(u.keywords ?? []).some((k: string) => flat(k) === flat(non[1]));
        const kw = /<([^>]+)>/.exec(s.text); if (kw) return (u.keywords ?? []).some((k: string) => flat(k) === flat(kw[1]));
        return text.includes(` ${flat(u.name)} `);
      };
      for (const u of units) {
        const slot = getEffectiveSlot(u.name, u.slot, rule), mine = says.filter(s => named(u, s));
        if (slot !== u.slot) moves++;
        if (ACCEPTED[`${f} / ${a.name} / ${u.name}`]) continue;
        for (const s of mine) if (slot !== s.to) fail(`${f} / ${a.name}: ${u.name} is in ${slot}, and the sheet says "${s.line.trim()}"`);
        if (slot !== u.slot && /^(Troops|Elites)$/.test(slot) && !mine.length) fail(`${f} / ${a.name}: ${u.name} moves from ${u.slot} to ${slot} and no sentence names it`);
      }
      for (const s of says) if (!units.some(u => named(u, s))) fail(`${f} / ${a.name}: no unit is read in "${s.line.trim()}"`);
    }
  }
  if (sentences < 45) fail(`only ${sentences} sentences were read`);
  console.log(bad ? `FAIL ${bad}` : `all pass: ${sentences} sentences, ${moves} units moved`);
  process.exit(bad ? 1 : 0);
})();
