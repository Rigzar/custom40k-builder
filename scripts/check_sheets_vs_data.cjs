/**
 * Every public faction sheet against the data the app ships: units (scripts/ods_audit.cjs), Armory items, prices and gates
 * (scripts/armory_audit.cjs), Armory wording and weapon profiles, Army Customisation texts and trait costs, psychic powers.
 *
 * Differences that were read and accepted (a list the app expands, a typo of the sheet, a line the sheet phrases twice) are kept in
 * scripts/baselines/sheet_differences.txt. A difference that is NOT there fails: either the data is missing something or the sheet changed.
 * That is how the Dreadnought's Dreadfire flamer stayed out of the app for a week: the audit printed it among 700 known lines.
 *
 *   node scripts/check_sheets_vs_data.cjs            Codex/ copies (about 20 s)
 *   node scripts/check_sheets_vs_data.cjs --live     the copies fetch_codex.cjs just downloaded to .codex-live/
 *   node scripts/check_sheets_vs_data.cjs --update   accept today's differences (read the diff of the baseline first)
 * Needs the sheets, which are not in the repository, so CI skips it.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const X = require('xlsx');
const root = path.join(__dirname, '..');
process.chdir(root);
const live = process.argv.includes('--live'), update = process.argv.includes('--update');
const BASE = 'scripts/baselines/sheet_differences.txt';
const NOT_PUBLIC = new Set(['psychic', 'legio_titanicus', 'legion_of_the_damned', 'horus_heresy', 'escalation', 'tyranids_test']);
const table = fs.readFileSync('scripts/fetch_codex.cjs', 'utf8');
const sheets = [...table.matchAll(/^\s*([a-z_]+):\s*\['[A-Za-z0-9_-]+',\s*'([^']+)'/gm)].filter(m => !NOT_PUBLIC.has(m[1])).map(m => [m[1], live ? `.codex-live/${m[1]}.ods` : `Codex/${m[2]}`]);
const found = new Set();
const squash = s => String(s).replace(/\s+/g, ' ').trim();
const add = (...parts) => found.add(parts.map(squash).join(' > '));

// Quotes, case and punctuation are not rules. ("a 5+ ward save" for the sheet's Ward(5+) used to pass here as another spelling: it was yesterday's sheet.)
const norm = s => String(s ?? '').normalize('NFKD').replace(/[^\x20-\x7e\n]/g, ' ').toLowerCase().replace(/[^a-z0-9()+*]+/g, ' ').trim();
const nm = s => String(s ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\s*[*]+$/, '').trim().toLowerCase();
const TABLES = norm(fs.readFileSync('src/data/factionIndexRules.ts', 'utf8').split('ARCHETYPE_TABLES:').pop().replace(/\\["n]/g, ' '));
const rows = (wb, n) => X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', blankrows: false, raw: false }).map(r => r.map(c => String(c).trim()));
const readDir = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))) : [];
function collect(list, test) { const out = {}; const walk = o => { if (Array.isArray(o)) return o.forEach(walk); if (o && typeof o === 'object') { if (typeof o.name === 'string' && test(o)) (out[nm(o.name)] ??= []).push(o); Object.values(o).forEach(walk); } }; walk(list); return out; }

// The small mark after an item's name decides who may buy it (Tau ᴵ, Orks ᴹ, Votann ᴱ, Dark Eldar ᴷ ᶜᵒ ᶜᵘ). nm() drops it, so it is compared here:
// the Multi-Spectrum Sensor was closed to infantry for three months because its ᴵ was missing. ᵀ and ᴳ are fields in the data, and the
// Chaos Daemons' god marks are their own files, so those are not read from the name.
const mark = s => (String(s ?? '').match(/[\u1D2C-\u1D6A\u02B0-\u02FF\u2C7D]/g) ?? []).filter(c => c !== 'ᵀ' && c !== 'ᴳ').join('');
function marks(fac, wb) {
  if (fac === 'chaos_daemons') return;
  const items = collect(readDir(`data/parsed/${fac}/armory`), () => true);
  for (const t of wb.SheetNames.filter(s => /armou?ry/i.test(s))) for (const r of rows(wb, t)) {
    const m = mark(r[0]);
    if (!m || r[0].length > 70) continue;
    const hits = items[nm(r[0])];
    if (hits && !hits.some(h => mark(h.name) === m)) add(fac, t, r[0], 'mark missing in the data', m);
  }
}

function texts(fac, file) {
  const wb = X.readFile(file);
  marks(fac, wb);
  // Armory wording
  const items = collect(readDir(`data/parsed/${fac}/armory`), o => typeof o.desc === 'string' && o.desc);
  for (const t of wb.SheetNames.filter(s => /armou?ry/i.test(s))) {
    let on = false;
    for (const r of rows(wb, t)) {
      if (/^(EQUIPMENT|WEAPON|VEHICLE UPGRADES|DAEMON WEAPONS|VETERAN)/i.test(r[0])) { on = /^(EQUIPMENT|VETERAN|VEHICLE)/i.test(r[0]); continue; }
      if (!on || !r[0] || (r[1] ?? '').length < 15 || r[0].startsWith('-')) continue;
      const hits = items[nm(r[0])];
      if (hits && !hits.some(h => norm(h.desc) === norm(r[1]))) add(fac, t, r[0], 'text differs', r[1]);
    }
  }
  profiles(fac, wb);
  // Army Customisation
  const cust = wb.SheetNames.find(n => /army customi/i.test(n)), af = `data/parsed/${fac}/archetypes.json`;
  if (cust && fs.existsSync(af)) {
    const p = JSON.parse(fs.readFileSync(af, 'utf8'));
    const seen = {}; let sec = '';
    for (const r of rows(wb, cust)) {
      const h = /^(ARCHETYPES|LEGACIES|TRAITS)/i.exec(r[0]);
      if (h) { sec = h[1].toLowerCase(); seen[sec] ??= new Set(); continue; }
      if (!sec || !r[1] || r[0] === '-' || /^normal$/i.test(r[0])) continue;
      seen[sec].add(nm(r[0]));
      const x = (p[sec] ?? []).find(y => nm(y.name) === nm(r[0]));
      if (!x) { add(fac, sec, r[0], 'not in the app'); continue; }
      if (norm(x.desc) !== norm(r[1])) add(fac, sec, r[0], 'text differs', r[1]);
      if (sec === 'traits') {
        const c = v => { const s = String(v ?? '').replace(/\s|\+/g, ''); return s === '' ? '-' : s; };
        const want = r.slice(2, 5).filter(v => v !== '').map(c), third = c(x.pts_monster) === '-' ? c(x.pts_veh) : c(x.pts_monster);
        const have = [c(x.pts_unit), c(x.pts_char), third].slice(0, want.length);
        if (want.join('|') !== have.join('|')) add(fac, 'traits', r[0], `cost ${want.join(' / ')} in the sheet, ${have.join(' / ')} in the app`);
      }
    }
    for (const s of Object.keys(seen)) for (const y of p[s] ?? []) if (!seen[s].has(nm(y.name))) add(fac, s, y.name, 'not in the sheet');
  }
  // Psychic powers: blocks of Name: / Range: / ... in any tab
  const powers = collect(readDir(`data/parsed/${fac}/psychic`), o => o.effect !== undefined);
  if (Object.keys(powers).length) for (const t of wb.SheetNames) {
    const R = rows(wb, t);
    R.forEach((r, i) => r.forEach((cell, k) => {
      if (cell !== 'Name:' || !r[k + 1]) return;
      const o = {};
      for (let q = i + 1; q < i + 9 && R[q] && R[q][k] !== 'Name:'; q++) if (/:$/.test(R[q][k] ?? '')) o[R[q][k].slice(0, -1).toLowerCase().replace(' ', '_')] = R[q][k + 1];
      if (!o.effect) return;
      const hits = powers[nm(r[k + 1])];
      // The tables an archetype plays with (Daemonkin) are generated from the sheet into factionIndexRules.ts: name and effect must be there.
      if (!hits && [r[k + 1], o.effect].every(x => TABLES.includes(norm(x)))) return;
      if (!hits) { add(fac, t, r[k + 1], 'power not in the app'); return; }
      const p = hits.find(h => norm(h.effect) === norm(o.effect)) ?? hits[0];
      for (const f of ['type', 'range', 'target', 'cast_value', 'effect', 'duration', 'complexity']) if (o[f] !== undefined && p[f] !== undefined && norm(o[f]) !== norm(p[f])) add(fac, t, r[k + 1], `${f} differs`, o[f]);
    }));
  }
}
/**
 * The weapon PROFILES of the armouries. The audit read their names and prices only, so a Hand flamer kept four shots at Strength 4 for months after
 * the sheets had made it "Pistol 2", S3 (2026-12-26).
 */
const cellOf = s => { const v = String(s ?? '').toLowerCase().replace(/[\s"″”']/g, '').replace('pistole', 'pistol').replace('granate', 'grenade'); return v === '' || v === 'none' ? '-' : v; };
const tokens = s => String(s ?? '').split(/[,.](?![^(]*\))/).map(x => x.toLowerCase().replace(/\s+/g, '').replace('ammunition(', 'ammo(').replace(/^overheat$/, 'overheating')).filter(x => x && x !== '-').sort().join();
const plainName = s => nm(String(s ?? '').replace(/[‘’]/g, "'")).replace(/\s+/g, ' ');
function profiles(fac, wb) {
  const have = {};
  for (const list of Object.values(collect(readDir(`data/parsed/${fac}/armory`), o => o.type !== undefined || Array.isArray(o.profiles)))) for (const w of list) {
    (have[plainName(w.name)] ??= []).push(...(w.profiles?.length ? w.profiles : [w]));
  }
  for (const t of wb.SheetNames.filter(s => /armou?ry/i.test(s))) {
    let on = false, base = '';
    for (const r of rows(wb, t)) {
      if (r.includes('RANGE') && r.some(c => /^POINTS/.test(c))) { on = true; continue; }
      if (/^(EQUIPMENT|VETERAN|VEHICLE|DAEMON WEAPONS|KUSTOM|UNIT TYPE)/.test(r[0])) on = false;
      if (!on || !r[0]) continue;
      if (!r[0].startsWith('- ')) base = r[0];
      const want = r.slice(1, 7);
      if (!want[1] || want.every(c => cellOf(c) === '-')) continue;
      const mine = have[plainName(base)] ?? have[plainName(`${base} ${r[0]}`)] ?? [];
      // What the sheet prints once as "Ammo" and what a profile adds ("Only for units without the Flyer type.") are read elsewhere: every token of the sheet must be there.
      const same = p => ['range', 'type', 's', 'ap', 'd'].every((k, i) => cellOf(p[k]) === cellOf(want[i])) && tokens(want[5]).split(',').every(x => !x || tokens(p.abilities).split(',').includes(x));
      if (!mine.some(same)) add(fac, t, r[0].startsWith('- ') ? `${base} ${r[0]}` : r[0], mine.length ? 'weapon profile differs' : 'weapon profile not in the app', want.join(' | '));
    }
  }
}
/**
 * Restriction sentences of a datasheet ("Can not be selected without having an Overlord in the army.", "Only one ... unit per army.") that the
 * app's unit does not carry. ods_audit compares options that have something to pick, so a line with nothing to pick could be dropped by the
 * import and nobody saw it: three free slots lived in the code for months while the sheets printed them all along (2026-12-24).
 */
const RESTRICTION = /\bslots?\b|per army|can ?not be (?:selected|taken)|can only be (?:selected|taken)|without having|for (?:each|every) .*(?:may|can) be/i;
const letters = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
function ruleLines(fac, file) {
  const units = {};
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.json')) { const j = JSON.parse(fs.readFileSync(p, 'utf8')); if (j.name) units[letters(j.name)] = letters(JSON.stringify(j).replace(/\\[nr"]/g, ' ')); } } };
  if (!fs.existsSync(`data/parsed/${fac}/units`)) return;
  walk(`data/parsed/${fac}/units`);
  const wb = X.readFile(file);
  for (const t of wb.SheetNames) {
    const have = units[letters(t)];
    if (!have) continue;
    for (const r of rows(wb, t)) for (const cell of r) {
      if (!RESTRICTION.test(cell)) continue;
      for (const part of cell.replace(/^\W+/, '').split(/(?<=\.)\s+/)) if (part.length > 12 && !have.includes(letters(part))) add(fac, t, 'rule line not in the app', part);
    }
  }
}
const run = args => new Promise(res => { const p = spawn('node', args); let o = ''; p.stdout.on('data', d => (o += d)); p.stderr.on('data', d => (o += d)); p.on('close', code => res({ code, o })); });

(async () => {
  const missing = sheets.filter(([, f]) => !fs.existsSync(f));
  if (missing.length) { console.log('sheets not here:', missing.map(m => m[1]).join(', ')); process.exit(1); }
  for (const [fac, f] of sheets) { texts(fac, f); ruleLines(fac, f); }
  const queue = [...sheets]; const jobs = Math.max(1, Number(process.env.GUARD_JOBS || 4));
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let s; (s = queue.shift());) {
      const { code, o } = await run(['scripts/ods_audit.cjs', s[1], s[0]]);
      if (code !== 0 || !/difference\(s\)\. Nothing was written/.test(o)) { add(s[0], 'AUDIT FAILED', o.slice(-200)); continue; }
      let unit = '';
      for (const l of o.split(/\r?\n/)) { const u = /^▲ (.+)/.exec(l); if (u) unit = u[1]; else if (/^ {4}\S/.test(l) && unit) add(s[0], unit, l); }
    }
  }));
  if (!live) for (const l of (await run(['scripts/armory_audit.cjs'])).o.split(/\r?\n/)) if (/^ {2}\S/.test(l)) add('armory', l);

  const now = [...found].sort();
  if (update) { fs.writeFileSync(BASE + '.tmp', now.join('\n') + '\n'); fs.renameSync(BASE + '.tmp', BASE); console.log('accepted', now.length, 'differences'); return; }
  const old = new Set(fs.readFileSync(BASE, 'utf8').split(/\r?\n/).filter(Boolean));
  const fresh = now.filter(l => !old.has(l)), gone = [...old].filter(l => !found.has(l));
  fresh.forEach(l => console.log('NEW ', l.slice(0, 400)));
  if (gone.length) console.log(`${gone.length} accepted difference(s) no longer there (run --update): ${gone.slice(0, 5).join(' | ').slice(0, 300)}`);
  console.log(fresh.length ? `FAIL ${fresh.length} new difference(s) between the sheets and the data` : `all pass: ${now.length} known differences, nothing new`);
  process.exit(fresh.length ? 1 : 0);
})();
