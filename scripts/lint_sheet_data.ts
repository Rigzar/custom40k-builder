/**
 * Sheet data lint: finds, in the loaded unit data of every faction, the slips that keep turning into bug reports.
 * It reads the same data the app reads (after the loader's normalisers), so what it lists is what the app will mis-handle.
 * It never edits anything; the output is the list to hand to the sheet authors. It exits 0 unless --check finds a new slip.
 *
 *   npx tsx scripts/lint_sheet_data.ts                 every faction
 *   npx tsx scripts/lint_sheet_data.ts orks necrons    only those factions
 *   npx tsx scripts/lint_sheet_data.ts --json          machine readable
 *   npx tsx scripts/lint_sheet_data.ts --check         compare with scripts/lint.baseline.json, exit 1 on a NEW finding (CI, as a warning)
 *   npx tsx scripts/lint_sheet_data.ts --write-baseline  accept today's findings as the baseline
 *
 * Checks (each line names the faction, the unit and the exact text):
 *   spacing    a weapon, model or choice name with a leading, trailing or doubled space
 *   subject    an "equipped with" line whose subject names no model of the unit ("Every Servitor" on Servo-Automata)
 *   replaces   a "replaces" / "removes_weapons" entry that names no weapon of the unit
 *   grants     an option effect that grants a weapon the faction's armory does not have
 *   text-limit an option line with nothing to pick that reads like a limit the app does not enforce
 *   squadron   an option group on a unit of 2+ single vehicles / walkers whose wording limits the WHOLE unit ("Must pick two weapons", "May be equipped with one
 *              big gun") with no "every" / "each" / "per": the app then gives the picks to the squadron, not to each model (GH#345: a Dreadnought
 *              squad of 2 could arm only one). Each model reads "Every model must pick two weapons", which the app already scales per model
 *   drift      the same weapon (name, range, type, S, AP, D) with DIFFERENT abilities on two units of one faction (Lascannon AT(2) here, AT(3) there;
 *              Armorbane(+2) here, Armorbane(2) there). Not always a slip, so it is worded as a question to the author
 *   shape      a model without stats, a choice without a number of points, a weapon without a type
 */
import fs from 'node:fs';
import path from 'node:path';
import { FACTION_LOADERS, weaponReferenceCorrections, abilityListCorrections } from '../src/data/loaders';
import { textLimitsOf } from '../src/engine/textLimits';
import { weaponBaseName, weaponKey } from '../src/utils/weaponName';
type Any = any;

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const check = args.includes('--check');
const writeBase = args.includes('--write-baseline');
const only = args.filter(a => !a.startsWith('--'));
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const loose = (s: string) => norm(s).replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const GENERIC_SUBJECT = /^(other\b.*|(model|unit|squad|member|character|vehicle|walker|crew|team|battery|section|brood|monster|creature)s?)$/i;

type Finding = { faction: string; unit: string; kind: string; text: string };
const findings: Finding[] = [];
const add = (faction: string, unit: string, kind: string, text: string) => findings.push({ faction, unit, kind, text });

const LIMIT_LIKE = /\b(only one|only \d+|may only (?:be )?(?:take|select|include)|per army|for (?:each|every) (?:hq|elite|troop|infantry|\w+ selection)|one per|no more than|not occupy)/i;

(async () => {
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    if (only.length && !only.includes(fk)) continue;
    let d: Any;
    try { d = await load(); } catch (e) { add(fk, '(faction)', 'load', String(e)); continue; }
    // the loader already points these at the weapon row, so the app works; they are listed so the author can keep one spelling
    for (const r of weaponReferenceCorrections(d)) add(fk, r.unit, 'spelling', `an option says "${r.written}" and the weapon row says "${r.weaponRow.trim()}"`);
    for (const r of abilityListCorrections(d)) add(fk, r.where, 'ability-list', `the sheet writes "${r.written}", read as "${r.read}"`);
    const armoryWeapons = new Set<string>((d.armory_general?.weapons ?? []).map((w: Any) => w.name));
    // the same weapon profile on several units, to compare their abilities once the faction is read (the `drift` check)
    const profiles = new Map<string, Map<string, string[]>>();
    for (const [uname, u] of Object.entries<Any>(d.units ?? {})) {
      const weapons: string[] = (u.weapons ?? []).map((w: Any) => w.name);
      const models: string[] = [...(u.models ?? []), ...(u.variant_models ?? [])].map((m: Any) => m.name);
      const wset = new Set(weapons);
      // a replaced weapon may name the base of a multi-profile weapon ("Bolt rifle" for "Bolt rifle - Bolt ammo") or one of its spellings
      const known = (n: string) => wset.has(n) || weapons.some(w => weaponBaseName(w) === weaponBaseName(n) || weaponKey(w) === weaponKey(n) || loose(w) === loose(n) || loose(weaponBaseName(w)) === loose(n));

      // spacing
      for (const [what, names] of [['weapon', weapons], ['model', models]] as const)
        for (const n of names) if (n !== n.trim() || /\s{2,}/.test(n)) add(fk, uname, 'spacing', `${what} "${n}" has a stray space`);
      for (const g of u.option_groups ?? []) for (const c of g.choices ?? []) {
        if (c.name !== c.name.trim() || /\s{2,}/.test(c.name)) add(fk, uname, 'spacing', `choice "${c.name}" has a stray space`);
        if (typeof c.points !== 'number' || Number.isNaN(c.points)) add(fk, uname, 'shape', `choice "${c.name}" has no number of points`);
      }

      // subject of "equipped with"
      const eq: string = typeof u.equipped_with === 'string' ? u.equipped_with : '';
      for (const sentence of eq.split(/(?<=[.])\s+/)) {
        const m = sentence.match(/^(?:Every|Each|All|The|A|An|One)\s+(.+?)\s+(?:is|are)\s+(?:a single (?:model|character|vehicle)\s+and\s+)?(?:additionally\s+)?equipped with\b/i);
        if (!m) continue;
        const subject = m[1].replace(/\s+\(.*\)$/, '').trim();
        if (GENERIC_SUBJECT.test(subject)) continue;
        const ok = models.some(mn => loose(mn) === loose(subject) || loose(mn).includes(loose(subject)) || loose(subject).includes(loose(mn)) || norm(u.name ?? uname) === norm(subject) || loose(u.name ?? uname).includes(loose(subject)));
        if (!ok) add(fk, uname, 'subject', `"${sentence.slice(0, 90)}" names no model of the unit (models: ${models.join(', ') || 'none'})`);
      }

      // replaces / removes_weapons / grants
      for (const [gi, g] of (u.option_groups ?? []).entries()) {
        for (const r of g.replaces ?? []) if (!known(r)) add(fk, uname, 'replaces', `group ${gi} replaces "${r}", which is not a weapon of the unit`);
        for (const c of g.choices ?? []) {
          for (const r of c.effect?.removes_weapons ?? []) if (!known(r)) add(fk, uname, 'replaces', `choice "${c.name}" removes "${r}", which is not a weapon of the unit`);
          for (const gw of c.effect?.grants_weapons ?? []) if (!wset.has(gw) && !armoryWeapons.has(gw) && armoryWeapons.size) add(fk, uname, 'grants', `choice "${c.name}" grants "${gw}", found neither on the unit nor in the armory`);
        }
        // a limit sentence the app does not read
        if ((g.choices ?? []).length === 0 && typeof g.header === 'string' && LIMIT_LIKE.test(g.header)) {
          const read = textLimitsOf(u).length > 0 || g.is_unique_per_army || g.constraint;
          if (!read) add(fk, uname, 'text-limit', `"${g.header.slice(0, 110)}" is shown as text only`);
        }
      }

      // an option group written for the unit as a whole on a unit that can be several single-model vehicles or walkers
      {
        const maxModels = (u.models ?? []).reduce((n: number, m: Any) => n + (m.max ?? 1), 0);
        const singles = /is a single model/i.test(JSON.stringify(u.equipped_with ?? '')) || /\bsquadron\b/i.test(JSON.stringify(u.abilities ?? [])) || u.is_vehicle === true;
        if (maxModels > 1 && singles) {
          (u.option_groups ?? []).forEach((g: Any, gi: number) => {
            const header = String(g.header ?? '');
            if (!(g.choices ?? []).length || /mark of chaos|veteran|armou?ry|psyker/i.test(header)) return;
            const scaled = g.constraint?.type === 'every' || g.constraint?.type === 'per_n' || /\b(every|each|per|all)\b/i.test(header);
            if (!scaled) add(fk, uname, 'squadron', `group ${gi} "${header.slice(0, 90)}" (${g.constraint?.type}${g.constraint?.max != null ? ' ' + g.constraint.max : ''}) limits the whole unit of up to ${maxModels} models`);
          });
        }
      }

      for (const w of u.weapons ?? []) {
        if (!w.name || / - /.test(w.name) || /\*$/.test(w.name)) continue;      // a multi-profile heading or one of its modes
        const key = [String(w.name).trim().toLowerCase(), w.range, w.type, w.s ?? w.S, w.ap ?? w.AP, w.d ?? w.D].join('|');
        // compared with the capitals and the order of the list ignored ("Anti-Air" and "Anti-air" are the same ability); shown as written
        const written = ([] as string[]).concat(w.abilities ?? []).join(', ').trim() || '-';
        const ab = written === '-' ? '-' : written.split(',').map(x => x.trim().toLowerCase()).filter(Boolean).sort().join(', ') + '\u0000' + written;
        if (!profiles.has(key)) profiles.set(key, new Map());
        const byAb = profiles.get(key)!; const k2 = ab.split('\u0000')[0]; const prev = [...byAb.keys()].find(k => k.split('\u0000')[0] === k2);
        const slot = prev ?? ab; if (!byAb.has(slot)) byAb.set(slot, []); byAb.get(slot)!.push(uname);
      }

      // shape
      for (const m of u.models ?? []) if (!m.stats && !m.name) add(fk, uname, 'shape', 'a model has neither name nor stats');
      for (const w of u.weapons ?? []) if (!w.type) add(fk, uname, 'shape', `weapon "${w.name}" has no type`);
    }
    for (const [key, byAb] of profiles) {
      if (byAb.size < 2) continue;
      const [name, ...rest] = key.split('|');
      const parts = [...byAb.entries()].sort((a, b) => b[1].length - a[1].length);
      const shown = (k: string) => k.split('\u0000')[1] ?? k;
      for (const [ab, us] of parts.slice(1)) for (const un of us) add(fk, un, 'drift', `"${name}" (${rest.join(' ')}) has [${shown(ab)}] here, [${shown(parts[0][0])}] on ${parts[0][1].slice(0, 2).join(', ')}${parts[0][1].length > 2 ? ' and more' : ''}`);
    }
  }

  const keyOf = (f: Finding) => `${f.faction} | ${f.unit} | ${f.kind} | ${f.text}`;
  const BASE = path.join(process.cwd(), 'scripts', 'lint.baseline.json');
  if (writeBase) { fs.writeFileSync(BASE, JSON.stringify(findings.map(keyOf).sort(), null, 1) + '\n'); console.log('baseline written:', findings.length, 'findings'); return; }
  if (check) {
    const known = new Set<string>(fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : []);
    const fresh = findings.filter(f => !known.has(keyOf(f)));
    const gone = [...known].filter(k => !findings.some(f => keyOf(f) === k));
    console.log(`sheet lint: ${findings.length} finding(s), ${fresh.length} new, ${gone.length} fixed since the baseline`);
    for (const f of fresh) console.log(`NEW ${keyOf(f)}`);
    for (const k of gone) console.log(`FIXED ${k}`);
    if (fresh.length) process.exit(1);
    return;
  }
  if (asJson) { console.log(JSON.stringify(findings, null, 1)); return; }
  const kinds = [...new Set(findings.map(f => f.kind))];
  console.log(`Sheet data lint: ${findings.length} finding(s)`);
  for (const k of kinds) console.log(`  ${k.padEnd(11)} ${findings.filter(f => f.kind === k).length}`);
  for (const k of kinds) {
    console.log(`\n== ${k}`);
    let last = '';
    for (const f of findings.filter(x => x.kind === k)) {
      const head = `${f.faction} / ${f.unit}`;
      if (head !== last) { console.log(head); last = head; }
      console.log(`   ${f.text}`);
    }
  }
})();
