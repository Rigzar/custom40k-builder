/**
 * Armoury audit — the one part of the codex `ods_audit.cjs` has never looked at (it skips any sheet
 * whose name starts with "Armory").
 *
 * Reads every Armory sheet in Codex/ and compares its items, prices and gating against the
 * production JSON in data/parsed/<faction>/armory/*.json.
 *
 * Layout notes, learned by dumping the sheets rather than trusting the headers:
 *  - The points columns are NOT where the header row says. On Space Marines the header puts POINTS
 *    at column 9, while weapon rows carry it at 8/9, equipment rows at 13/14 and veteran abilities
 *    at 3/4. So prices are read as the LAST N non-empty cells of the row.
 *  - N comes from the section header: sections with one POINTS column (VEHICLE UPGRADES, DAEMON
 *    WEAPONS, KUSTOM JOBS…) have a single price, the rest have two.
 *  - Rows beginning "- " are profiles of the item above, never items of their own.
 *  - A price is a number or "-", and "-" means the item cannot be taken at that price class. Any
 *    row whose trailing cells are NOT prices is reported as UNPARSED rather than guessed at — a
 *    silently mis-read row is worse than a gap in the report.
 *
 * Writes nothing. Usage: node scripts/armory_audit.cjs [factionSubstring]
 */
const fs = require('fs');
const path = require('path');
const X = require('xlsx');

const only = process.argv[2]?.toLowerCase();

// Codex file -> production folder. Built from the folders that actually exist.
const FACTION_DIR = {
  'Adeptus Custodes': 'adeptus_custodes',
  'Adeptus Mechanicus': 'adeptus_mechanicus',
  'Adeptus Sororitas': 'adeptus_sororitas',
  'Assassins': 'assassins',
  'Chaos Daemons': 'chaos_daemons',
  'Chaos Space Marines': 'chaos_space_marines',
  'Dark Eldar': 'dark_eldar',
  'Eldar': 'eldar',
  'Genestealer Cults': 'genestealer_cults',
  'Grey Knights': 'grey_knights',
  'Harlequins': 'harlequins',
  'Horus Heresy Forces of the Machine God Supplement': 'horus_heresy_forces_of_the_machine_god',
  'Horus Heresy Legiones Astartes Supplement': 'horus_heresy_legiones_astartes',
  'Imperial Guard': 'imperial_guard',
  'Imperial Navy': 'imperial_navy',
  'Inquisition': 'inquisition',
  'Leagues of Votann': 'leagues_of_votann',
  'Legion of the Damned': 'legion_of_the_damned',
  'Necrons': 'necrons',
  'Orks': 'orks',
  'Space Marines': 'space_marines',
  'Tau Empire': 'tau_empire',
  'Tyranids': 'tyranids',
};

// Armory sheet name -> production file basename.
function prodFileFor(sheetName) {
  if (/^armory$/i.test(sheetName)) return 'general';
  const m = sheetName.replace(/\s*armou?ry\s*$/i, '').replace(/^armou?ry\s+of\s+/i, '');
  const slug = m.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return (/^armou?ry of /i.test(sheetName) ? 'mark_' : 'legion_') + slug;
}

// What a superscript MEANS depends on the faction — taken from each sheet's own legend line, not
// assumed. Chaos Daemons is the trap: there ᵀ is the Mark of Tzeentch, not Terminator armour.
// Only armour gates are compared here (production models them in `armour_compat`); Mark and
// sub-faction superscripts are a different mechanism and are listed as "not compared".
const ARMOUR_MARKS = {
  space_marines:      { 'ᴳ': 'Gravis', 'ᵀ': 'Terminator' },
  chaos_space_marines:{ 'ᵀ': 'Terminator' },
  grey_knights:       { 'ᵀ': 'Terminator' },
  inquisition:        { 'ᵀ': 'Terminator' },
  adeptus_custodes:   { 'ᵀ': 'Terminator' },
  leagues_of_votann:  { 'ᴱ': 'Exo-armor' },
  orks:               { 'ᴹ': 'Mega armor' },
};
// Orks and Votann deliberately DON'T use armour_compat: their gate (engine/keywords.ts
// GLYPH_ARMOUR_NAMES) keys off the glyph left in the item's own NAME, so that is where to look.
// Comparing armour_compat for them reported all 66 of their marked items as ungated when they are
// not — check the name instead.
const GLYPH_IN_NAME = { orks: 'ᴹ', leagues_of_votann: 'ᴱ' };
// Curly apostrophes: the sheets use U+2019, some production files a plain '. Fold both so
// "Curze's Orb" is not reported as simultaneously missing and extra.
// Strip EVERY superscript, not just the armour ones: the sheets also mark Chaos Marks (ᴷ ᴺ ˢ ᵀ),
// Dark Eldar sub-factions (ᴷ ᶜᵒ ᶜᵘ), Tau infantry (ᴵ) and Inquisition specialists (ˢ). Leaving them
// on the name means it matches nothing in production and the item is reported as missing.
const stripMarks = s => s.replace(/[ʰ-˿ᴬ-ᵪ⁰-₟]/g, '')
  .replace(/\s*\*\s*$/, '').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
// "Special" and "*" are the author's marker for a price that is derived rather than fixed (the
// Relic blade costs whatever the weapon it upgrades costs), so they ARE valid price cells.
// "See datasheet" is the Tyranid biomorph form of "Special": the real cost is printed on each
// datasheet's own option list, so the Armory sheet carries no number to compare against.
const isPrice = v => v === '-' || v === '' || v === '*' || /^(special|see datasheet)$/i.test(v) || /^\d+$/.test(v);
const priceVal = v => (v === '-' || v === '' ? null : (/^\d+$/.test(v) ? Number(v) : 'special'));

// The two-column Tyranid header ("Basic Bioform" / "Adv. Bioform") sits on its own row under the
// section title and carries no name, so it is a layout row, not an item.
const isColumnLabelRow = cells => cells[0] === '' && cells.some(v => /bioform/i.test(v));

// A "Special"/"*" price is the author's marker for a cost derived from something else (the Relic
// blade costs whatever weapon it upgrades); production stores null and the UI prints "Special".
// Treat the two as agreeing, or every such item is reported forever as a mismatch.
const samePrice = (prod, sheet) => sheet === 'special' ? (prod == null) : ((prod ?? null) === sheet);

const report = { unparsed: [], missing: [], extra: [], price: [], gating: [] };

for (const file of fs.readdirSync('Codex').filter(f => f.endsWith('.ods')).sort()) {
  const base = file.replace(/\.ods$/, '').replace(/\s+[\d.]+$/, '');   // the version is part of the filename and changes every release
  const dir = FACTION_DIR[base];
  if (!dir) continue;
  if (only && !dir.includes(only) && !base.toLowerCase().includes(only)) continue;

  let wb;
  try { wb = X.readFile(path.join('Codex', file)); } catch { continue; }

  for (const sheetName of wb.SheetNames.filter(s => /armou?ry/i.test(s))) {
    const sh = wb.Sheets[sheetName];
    const R = X.utils.decode_range(sh['!ref']);
    const get = (r, c) => { const q = sh[X.utils.encode_cell({ r, c })]; return q ? String(q.w ?? q.v).trim() : ''; };

    const items = [];            // { name, section, prices: [p0, p1], marks: [] }
    let section = null, arity = 2, sectionLabels = [];
    for (let r = R.s.r; r <= R.e.r; r++) {
      const cells = [];
      for (let c = R.s.c; c <= R.e.c; c++) cells.push(get(r, c));
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      if (!cells.length) continue;
      const first = cells[0];

      // Keep the column LABELS, not just how many there are: the second one is not always the
      // character price (see the comparison below).
      const labels = cells.filter(v => /^POINTS\b/i.test(v));
      if (labels.length > 0 && /^[A-Z][A-Z 	\/&-]+$/.test(first)) {
        section = first; arity = labels.length; sectionLabels = labels; continue;   // section header
      }
      if (/^ARMORY$/i.test(first) || !section) continue;                 // title / preamble
      if (first.startsWith('- ') || first.startsWith('*')) continue;     // sub-profile / footnote
      if (/^(Models|Unless|Any model|Point costs|•)/i.test(first)) continue;  // trailing rules lines
      if (first === '-' || first === '*') continue;                     // "no items here" placeholder
      if (isColumnLabelRow(cells)) continue;                            // Tyranid bioform column labels

      const tail = cells.slice(-arity);
      if (tail.length < arity || !tail.every(isPrice)) {
        report.unparsed.push(`${base} / ${sheetName} / ${section} :: "${first.slice(0, 60)}" → trailing ${JSON.stringify(tail)}`);
        continue;
      }
      const entry = {
        name: stripMarks(first),
        section,
        labels: sectionLabels,
        rawName: first,
        prices: tail.map(priceVal),
        marks: [...first].filter(ch => (ARMOUR_MARKS[dir] ?? {})[ch]).map(ch => ARMOUR_MARKS[dir][ch]),
      };
      // The same item can be listed twice: a Hunter-killer missile is "-/-" in the WEAPON section
      // (no model may buy one) and priced under VEHICLE UPGRADES. Production stores it once, so
      // compare against the occurrence that actually carries a price.
      const dup = items.findIndex(x => x.name.toLowerCase() === entry.name.toLowerCase());
      if (dup >= 0) {
        const had = items[dup].prices.some(v => v !== null);
        const has = entry.prices.some(v => v !== null);
        if (has && !had) items[dup] = entry;
        else if (has && had) items.push(entry);
        continue;
      }
      items.push(entry);
    }

    // ---- compare with production
    const pf = path.join('data/parsed', dir, 'armory', prodFileFor(sheetName) + '.json');
    if (!fs.existsSync(pf)) {
      report.missing.push(`${base} / ${sheetName}: no production file (${path.basename(pf)})`);
      continue;
    }
    const prod = JSON.parse(fs.readFileSync(pf, 'utf8').replace(/^﻿/, ''));
    const prodItems = new Map();
    // Index ALL entries per name, not just the first: an item that costs one price on a model and
    // another on a vehicle is stored TWICE in production, the second tagged category:'vehicle'
    // (Imperial Guard's Storm bolter is 8/11 on a model and 10 as a vehicle upgrade). Keeping only
    // the first made every such item look mispriced.
    const addAll = (obj, file) => {
      for (const key of Object.keys(obj)) {
        if (!Array.isArray(obj[key])) continue;
        for (const it of obj[key]) {
          const k = stripMarks(it.name).toLowerCase();
          if (!prodItems.has(k)) prodItems.set(k, []);
          prodItems.get(k).push({ ...it, _list: key, _file: file });
        }
      }
    };
    addAll(prod, path.basename(pf));
    // Chaos Daemons keeps ONE Armory sheet whose items carry a Mark superscript, and production
    // splits them across general + mark_khorne/nurgle/slaanesh/tzeentch. Look in the faction's
    // other armoury files too, or every marked item reads as missing.
    if (/^armory$/i.test(sheetName)) {
      const adir = path.join('data/parsed', dir, 'armory');
      for (const other of fs.readdirSync(adir)) {
        if (other === path.basename(pf)) continue;
        try { addAll(JSON.parse(fs.readFileSync(path.join(adir, other), 'utf8').replace(/^﻿/, '')), other); } catch { /* skip */ }
      }
    }

    const seen = new Set();
    for (const it of items) {
      // Pick the production entry matching this SECTION: the vehicle-upgrade section maps to the
      // category:'vehicle' copy, veteran abilities to category:'veteran', everything else to the
      // plain uncategorised one.
      const candidates = prodItems.get(it.name.toLowerCase()) ?? null;
      const wantCat = /VEHICLE/i.test(it.section) ? 'vehicle'
        : /VETERAN/i.test(it.section) ? 'veteran' : null;
      // …and to this section's KIND: a Tyranid biomorph exists both as a weapons row (no price)
      // and as the priced equipment row, so "prefer uncategorised" alone picked the wrong one.
      const wantList = /^WEAPON/i.test(it.section) ? 'weapons' : 'equipment';
      const p = candidates && (
        candidates.find(c => (c.category ?? null) === wantCat && c._list === wantList)
        ?? candidates.find(c => (c.category ?? null) === wantCat)
        ?? candidates.find(c => !c.category && c._list === wantList)
        ?? candidates.find(c => !c.category)
        ?? candidates[0]);
      if (!p) {
        // "Items with a cost of '-' can not be selected" (the rule at the top of every Armory
        // sheet). A row priced "-" in every column is on the sheet for reference only, so
        // production is right to leave it out — the Imperial Guard's Heavy flamer, for instance,
        // which no model may buy and which is priced under VEHICLE UPGRADES instead.
        if (it.prices.every(v => v === null)) continue;
        report.missing.push(`${base} / ${sheetName} / ${it.section} :: "${it.name}" not in production (sheet ${JSON.stringify(it.prices)})`);
        continue;
      }
      seen.add(it.name.toLowerCase());
      // Two-price sections map to p_unit / p_char; one-price sections to whichever production uses.
      if (it.prices.length === 2) {
        // The SECOND column is not always the character price. "POINTS MONSTROUS CREATUES &
        // VEHICLES" (veteran abilities, Doctrina Imperatives) is the vehicle price, which
        // production keeps in p_veh. Every other second column — CHARACTER, AUTARCH, LORD,
        // GREATER DEMON, HQ, CRYPTEK — is the character-class price in p_char.
        const field = /MONSTROUS|VEHICLE/i.test(it.labels[1] ?? '') ? 'p_veh' : 'p_char';
        if (!samePrice(p.p_unit, it.prices[0]) || !samePrice(p[field], it.prices[1])) {
          report.price.push(`${base} / ${sheetName} / ${it.section} :: "${it.name}" sheet ${JSON.stringify(it.prices)} vs prod [${p.p_unit},${p[field]}] (${field})`);
        }
      } else {
        const got = p.p_unit ?? p.p_char ?? p.points ?? null;
        if (!samePrice(got, it.prices[0])) {
          report.price.push(`${base} / ${sheetName} / ${it.section} :: "${it.name}" sheet [${it.prices[0]}] vs prod [${got}] (p_unit=${p.p_unit} p_char=${p.p_char})`);
        }
      }
      const nameGlyph = GLYPH_IN_NAME[dir];
      if (nameGlyph) {
        const onSheet = it.rawName.includes(nameGlyph);
        const inProd = p.name.includes(nameGlyph);
        if (onSheet !== inProd) {
          report.gating.push(`${base} / ${sheetName} :: "${it.name}" sheet glyph ${onSheet ? nameGlyph : '-'} vs production name ${inProd ? nameGlyph : '-'}`);
        }
        continue;
      }
      const want = it.marks.slice().sort().join(',');
      // Production carries the gate two ways: the older boolean `term_compat` and the newer
      // `armour_compat` keyword list. Custodes, Inquisition and CSM use the boolean, so reading
      // only the list reported them all as ungated.
      const haveList = (p.armour_compat ?? []).slice();
      if (p.term_compat === true && !haveList.includes('Terminator')) haveList.push('Terminator');
      const have = haveList.sort().join(',');
      if (want !== have) {
        // The ᵀ rule is printed under the WEAPON and EQUIPMENT sections only — never under
        // DAEMON WEAPONS, VETERAN ABILITIES or VEHICLE UPGRADES — so an unmarked item in those
        // sections is simply unrestricted, and flagging Terminator on it is correct.
        const ruleApplies = /^(WEAPON|EQUIPMENT)/i.test(it.section);
        report.gating.push(`${ruleApplies ? 'RULE APPLIES' : 'not restricted'} | ${base} / ${sheetName} / ${it.section} :: "${it.name}" sheet marks [${want || '-'}] vs prod armour_compat [${have || '-'}]`);
      }
    }
    for (const [k, list] of prodItems) {
      if (seen.has(k)) continue;
      const p = list[0];
      if (p._file !== path.basename(pf)) continue;      // belongs to a sub-armoury, audited there
      report.extra.push(`${base} / ${sheetName} :: production has "${p.name}" (${p._list}) — not on the sheet`);
    }
  }
}

const dump = (title, arr, limit = 1000) => {
  console.log(`\n===== ${title}: ${arr.length}`);
  arr.slice(0, limit).forEach(l => console.log('  ' + l));
  if (arr.length > limit) console.log(`  …+${arr.length - limit} more`);
};
dump('UNPARSED rows (extractor could not read a price — review by hand)', report.unparsed);
dump('MISSING from production', report.missing);
dump('EXTRA in production (not on the sheet)', report.extra);
dump('PRICE mismatches', report.price);
dump('GATING mismatches (superscript vs armour_compat)', report.gating);
