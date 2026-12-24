/**
 * Compare a faction's canonical .ods against the production data, unit by unit, on the facts the
 * spreadsheet is authoritative for: model rows (name / min / max / stats / points), weapon
 * profiles, the `equipped_with` sentence, and option-group choice names and prices.
 *
 * Semantics stay production's — this tool only reports, it never writes. Read every line it
 * prints and decide each one; a "difference" here is sometimes production being deliberately
 * richer than the sheet (see CLAUDE.md: the sheet wins on facts, production wins on semantics).
 *
 *   node scripts/ods_audit.cjs "Codex/Adeptus Mechanicus ENG.ods" adeptus_mechanicus
 *   node scripts/ods_audit.cjs "<ods>" <faction_dir> "Skitarii Rangers"     # one unit
 *
 * Known spreadsheet artefact: a "No." cell of 4-19 can arrive from LibreOffice as the date
 * 2019-04-XX. The parser undoes that (DD = min, MM = max) — do not "fix" it in the sheet.
 */
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const [odsPath, factionDir, onlyUnit] = process.argv.slice(2);
if (!odsPath || !factionDir) {
  console.error('usage: node scripts/ods_audit.cjs <ods> <faction dir under data/parsed> [unit]');
  process.exit(1);
}

// ── read the sheet ────────────────────────────────────────────────────────────
const wb = XLSX.readFile(odsPath);
// `raw: false` matters: a "No." cell of 3-9 or 4-19 is stored as a DATE, and the raw value is a
// serial number (45725.041…) that carries no hint of the range the author typed. The formatted
// text is what the spreadsheet shows and what parseCount can undo.
const sheetRows = (name) =>
  XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, blankrows: false, defval: '', raw: false })
    .map(r => r.map(c => String(c).trim()));

const STAT_INF = ['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'LD', 'SV'];
const STAT_VEH = ['M', 'WS', 'BS', 'S', 'FRONT', 'SIDE', 'REAR', 'I', 'A', 'HP'];

/** "4-19" → {min:4,max:19}; "1" → {1,1}; "*" → null; a date-mangled cell → undo it. */
function parseCount(raw) {
  const s = raw.trim();
  if (!s || s === '*') return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { min: +iso[3], max: +iso[2] };          // DD = min, MM = max
  const range = s.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) return { min: +range[1], max: +range[2] };
  const one = s.match(/^(\d+)$/);
  return one ? { min: +one[1], max: +one[1] } : null;
}

function parseUnitSheet(name) {
  const rows = sheetRows(name);
  const out = { name: rows[0]?.[0] || name, models: [], weapons: [], equipped: [], options: [], abilities: [], unitType: '' };
  let hdr = null, section = '';
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const c0 = r[0], joined = r.join(',').replace(/,+$/, '');
    if (!joined.trim()) continue;

    if (c0 === 'No.') { hdr = r.includes('FRONT') ? STAT_VEH : STAT_INF; section = 'models'; continue; }
    if (/^WEAPON$/i.test(c0)) { section = 'weapons'; continue; }
    if (/^(OPTIONS|OPTIONEN)$/i.test(c0)) { section = 'options'; continue; }
    if (/^ABILITIES$/i.test(c0)) { section = 'abilities'; continue; }
    if (/^UNIT TYPE$/i.test(c0)) { section = 'unittype'; continue; }

    if (section === 'models') {
      const cnt = parseCount(c0);
      if (r[1] && (cnt || c0 === '*')) {
        const stats = {};
        hdr.forEach((k, n) => { stats[k] = r[2 + n] ?? ''; });
        out.models.push({ name: r[1], min: cnt?.min ?? null, max: cnt?.max ?? null, points: Number(r[2 + hdr.length]) || null, stats, promotion: c0 === '*' });
        continue;
      }
      // Loose on purpose: besides "Every model is equipped with", datasheets add per-model
      // clauses ("The Gore Hound is ADDITIONALLY equipped with: Burning roar.") and singular
      // forms ("Each Tech-thrall is equipped with"). Matching only the common phrasing made the
      // tool report a difference where production was in fact right.
      if (/equipped with/i.test(joined)) { out.equipped.push(r.find(x => /equipped with/i.test(x)) || joined); continue; }
    }
    if (section === 'weapons') {
      if (/^\*/.test(c0)) continue;                                    // "* Choose one of the following"
      if (!c0 || c0 === '-') continue;
      const prof = c0.match(/^-\s*(.+)$/);
      const nm = prof ? `${(out.weapons[out.weapons.length - 1]?.base) || '?'} - ${prof[1]}` : c0.replace(/\*+$/, '').trim();
      const w = { name: nm, base: prof ? out.weapons[out.weapons.length - 1]?.base : c0.replace(/\*+$/, '').trim(),
                  range: r[1] ?? '', type: r[2] ?? '', s: r[3] ?? '', ap: r[4] ?? '', d: r[5] ?? '', abilities: r[6] ?? '' };
      if (!prof && !w.range && !w.type) { w.isHeader = true; }          // multi-profile name row
      out.weapons.push(w);
      continue;
    }
    if (section === 'options') { out.options.push(r); continue; }
    if (section === 'abilities') { out.abilities.push(joined); continue; }
    if (section === 'unittype') { out.unitType = joined; continue; }
  }
  return out;
}

// ── read production ───────────────────────────────────────────────────────────
const udir = path.join('data/parsed', factionDir, 'units');
/**
 * Production units, loaded through the faction's own `units/index.ts` with tsx — NOT by slicing
 * the object literal out of each file, which is what this tool used to do. Several datasheets
 * reference a TypeScript constant instead of a plain literal (every Tau unit with drones shares
 * TAU_DRONE_CHOICES), so JSON.parse threw on them, the file was skipped, and the tool reported the
 * unit as missing from production. That blind spot hid 20 units across five factions — including
 * every Tau Battlesuit — from every audit run until 2026-08-13.
 */
const prod = new Map();
{
  const idx = path.resolve(udir, 'index.ts').replace(/\\/g, '/');
  const snippet = `import('file:///${idx}').then(m => console.log(JSON.stringify(m.units)))`;
  const tmp = path.join('.codex-live', '_load_units_' + process.pid + '.mjs');
  fs.mkdirSync('.codex-live', { recursive: true });
  fs.writeFileSync(tmp, snippet);
  const out = execSync(`npx tsx "${tmp}"`, { encoding: 'utf8', maxBuffer: 64e6 });
  fs.unlinkSync(tmp);
  const units = JSON.parse(out.slice(out.indexOf('{')));
  for (const [name, unit] of Object.entries(units)) prod.set(name, { file: idx, unit });
}

// ── compare ───────────────────────────────────────────────────────────────────
const SKIP_SHEETS = /^(Index|Army Customisation|Armory|Doctrina|Canticles|Psychic|Warlord|Relic)/i;
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/[’‘`´]/g, "'").trim();
const eq = (a, b) => norm(a).toLowerCase() === norm(b).toLowerCase();

let issues = 0;
/** Profile-suffix wording only. Real, but never a finding — counted, not mixed in. */
const naming = [];

for (const sheet of wb.SheetNames) {
  if (SKIP_SHEETS.test(sheet)) continue;
  const s = parseUnitSheet(sheet);
  if (!s.models.length) continue;
  if (onlyUnit && s.name !== onlyUnit && sheet !== onlyUnit) continue;

  const hit = prod.get(s.name) || prod.get(sheet) ||
              [...prod.values()].find(p => eq(p.unit.name, s.name) || eq(p.unit.name, sheet));
  if (!hit) { console.log(`\n▲ ${sheet} — NOT IN PRODUCTION`); issues++; continue; }
  const u = hit.unit;
/**
 * The "+N points" a datasheet's OPTIONS charges to upgrade one model to `name`, or null.
 * Matches the upgrade sentence, not a weapon-swap choice line.
 */
function promotionSurcharge(optionRows, name) {
  const want = String(name).toLowerCase();
  for (const r of optionRows ?? []) {
    const line = r.join(' ').toLowerCase();
    if (!line.includes(want)) continue;
    if (!/upgrad|promot/.test(line)) continue;
    const m = line.match(/\+\s*(\d+)\s*point/);
    if (m) return +m[1];
  }
  return null;
}

  const head = [];
  const log = (m) => head.push(m);

  // models
  const pm = [...(u.models ?? []), ...(u.variant_models ?? [])];
  for (const m of s.models) {
    const p = pm.find(x => eq(x.name, m.name));
    if (!p) { log(`model "${m.name}" missing from production`); continue; }
    // A promotion row usually restates the BASE cost; the real surcharge is in OPTIONS
    // ("One model may be upgraded to a Neurothrope for +25 points"), and points.ts bills the
    // promoted model at its FULL cost. Taking the row at face value once shipped a free
    // Neurothrope (GH#122), so the row is only trusted when no surcharge is stated.
    if (m.promotion) {
      const surcharge = promotionSurcharge(s.options, m.name);
      // the base row a promotion restates is the non-promotion row right above it (Bike Squad lists an Attack Bike first, whose 137 is NOT the Sergeant's base)
      const above = s.models.slice(0, s.models.indexOf(m)).reverse().find(x => !x.promotion);
      const base = (above ?? s.models.find(x => !x.promotion))?.points ?? null;
      const expected = surcharge !== null && base !== null ? base + surcharge : m.points;
      if (expected !== null && p.points !== expected) {
        log(`${m.name} points ${p.points} → ods ${expected}`
          + (surcharge !== null ? ` (base ${base} + OPTIONS +${surcharge})` : ''));
      }
      if (surcharge !== null && base !== null && m.points !== null && m.points !== base + surcharge) {
        log(`QUESTION ${m.name}: the row says ${m.points} but base ${base} + the stated +${surcharge} is ${base + surcharge} — the sheet contradicts itself`);
      }
    } else if (m.points !== null && p.points !== m.points) {
      log(`${m.name} points ${p.points} → ods ${m.points}`);
    }
    if (m.min !== null && p.min !== m.min) log(`${m.name} min ${p.min} → ods ${m.min}`);
    if (m.max !== null && p.max !== m.max) log(`${m.name} max ${p.max} → ods ${m.max}`);
    for (const k of Object.keys(m.stats)) {
      if (!m.stats[k]) continue;
      if (!eq(p.stats?.[k], m.stats[k])) log(`${m.name} ${k} "${p.stats?.[k]}" → ods "${m.stats[k]}"`);
    }
  }
  for (const p of pm) if (!s.models.some(m => eq(m.name, p.name))) log(`model "${p.name}" not in the ods`);

  // equipped_with
  const odsEq = norm(s.equipped.join(' '));
  if (odsEq && !eq(odsEq, u.equipped_with)) log(`equipped_with\n      ods : ${odsEq}\n      prod: ${norm(u.equipped_with)}`);

  // weapons.
  // Production names a multi-profile weapon "Typhoon missile launcher (Frag)" where the sheet
  // writes "- Frag missile", and that convention is load-bearing (the resolver keys off it). The
  // difference is real but it is not a FINDING, and 250 lines of it buried an actual missing unit
  // on the first full Space Marines run — so profile-suffix-only mismatches go in their own bucket,
  // counted at the end rather than mixed in.
  const profKey = (n) => norm(n).toLowerCase()
    .replace(/\s*[-(]\s*/, '|').replace(/\)\s*$/, '')
    .replace(/\bmissile\b|\bmissiles\b/g, '').replace(/\s+/g, ' ').trim();
  for (const w of s.weapons) {
    if (w.isHeader) continue;
    let p = (u.weapons ?? []).find(x => eq(x.name, w.name));
    if (!p) {
      const alt = (u.weapons ?? []).find(x => profKey(x.name) === profKey(w.name));
      if (alt) { naming.push(`weapon "${alt.name}" is "${w.name}" in the ods`); p = alt; }
    }
    if (!p) { log(`weapon "${w.name}" missing from production`); continue; }
    for (const k of ['range', 'type', 's', 'ap', 'd', 'abilities']) {
      const a = w[k], b = p[k];
      if (!a) continue;
      if (k === 'abilities' && (a === '-' || !a) && (b === '-' || !b)) continue;
      // a missing comma between two abilities ("Limit(4) Sunder(1)") is read right by the app (normaliseAbilityList), so it is no difference
      const comma = v => k === 'abilities' ? v.replace(/\)\s+(?=[A-Z][A-Za-z -]*\()/g, '), ') : v;
      if (!eq(comma(a), comma(b))) log(`weapon ${w.name} ${k} "${b}" → ods "${a}"`);
    }
  }
  const odsW = new Set(s.weapons.filter(w => !w.isHeader).map(w => norm(w.name).toLowerCase()));
  const odsProf = new Set(s.weapons.filter(w => !w.isHeader).map(w => profKey(w.name)));
  for (const p of (u.weapons ?? [])) {
    if (odsW.has(norm(p.name).toLowerCase()) || odsProf.has(profKey(p.name))) continue;
    log(`weapon "${p.name}" not in the ods`);
  }

  // option choices + prices
  const odsChoices = new Map();
  for (const r of s.options) {
    const c0 = (r[0] ?? '').trim();
    const m = c0.match(/^-\s*(.+)$/);
    // "- May be equipped with:" / "- Has access to ... Armory." typed with a dash is a heading or a statement, not something to buy
    if (!m || /:$/.test(m[1].trim()) || /^has access to\b/i.test(m[1])) continue;
    const pts = (r.slice(1).find(x => /points?/i.test(x)) ?? '').match(/([+-]?\d+)/);
    odsChoices.set(norm(m[1]).toLowerCase(), pts ? +pts[1] : null);
  }
  const prodChoices = new Map();
  for (const g of (u.option_groups ?? [])) for (const c of (g.choices ?? [])) prodChoices.set(norm(c.name).toLowerCase(), c.points ?? null);
  for (const [nm, pts] of odsChoices) {
    if (!prodChoices.has(nm)) { log(`option choice "${nm}" missing from production`); continue; }
    const pp = prodChoices.get(nm);
    if (pts !== null && pp !== pts) log(`option "${nm}" points ${pp} → ods ${pts}`);
  }
  for (const [nm] of prodChoices) if (!odsChoices.has(nm)) log(`option choice "${nm}" not in the ods`);

  // abilities — text only, reported last because production legitimately rewords some
  for (const a of s.abilities) {
    if (!a || a === '-') continue;
    if (!(u.abilities ?? []).some(x => eq(x, a))) log(`ability not matched: ${a.slice(0, 110)}`);
  }
  for (const a of (u.abilities ?? [])) {
    if (!s.abilities.some(x => eq(x, a))) log(`ability in production only: ${a.slice(0, 110)}`);
  }

  if (head.length) {
    console.log(`\n▲ ${s.name}`);
    for (const h of head) { console.log('    ' + h); issues++; }
  }
}
if (naming.length) {
  console.log(`\n${naming.length} weapon name(s) differ only in how the profile suffix is written ` +
    `— production keeps its own convention on purpose, the resolver keys off it. Pass --naming to list them.`);
  if (process.argv.includes('--naming')) naming.forEach(n => console.log('    ' + n));
}
console.log(`\n${issues} difference(s). Nothing was written.`);
