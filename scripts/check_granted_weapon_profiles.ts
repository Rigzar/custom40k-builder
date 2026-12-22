/**
 * An Armory item that says it grants a weapon must name a weapon that EXISTS.
 *
 * Two separate ways this fails, and the Custodes Halo of the Torchbearer had both at once:
 *   1. the profile is missing from our data (the author's sheet prices it "-", i.e. it can only
 *      arrive through the item, and a priceless row is easy to skip when parsing), and
 *   2. `isGrantWeapon` does not recognise the wording, so nothing even looks for it.
 *
 * On (2): the detector required an adjective between the quoted name and the word "weapon" and
 * required the sentence to start "The model". Three of the four items written this way have no
 * adjective — 'gains the "Magnificent Gleam" weapon' — and the Custodes one says "This model", so
 * they were silently not weapon grants at all. Both are relaxed now.
 *
 * This walks every armoury item in the game, asks the LIVE detector whether it grants a weapon, and
 * then requires the named profile to exist somewhere that item's faction can reach.
 *
 *   npx tsx scripts/check_granted_weapon_profiles.ts
 */
type Any = any;

const FACTIONS = [
  'chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus',
  'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire',
  'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins',
  'leagues_of_votann', 'tyranids',
];

const bare = (s: string) => String(s).toLowerCase().replace(/[ᴹᵀᴱʸᴵ*]+/g, '').trim();

async function main() {
  const { isGrantWeapon, extractGrantedWeaponName } = await import('../src/engine/equipMods');
  const { readdirSync, readFileSync, existsSync } = await import('fs');

  const fails: string[] = [];
  let grants = 0;

  for (const faction of FACTIONS) {
    const dir = `data/parsed/${faction}/armory`;
    if (!existsSync(dir)) continue;

    // Every weapon name this faction can reach: its armouries, plus every datasheet's own weapons
    // (an item may hand a model a weapon another datasheet already carries).
    const known = new Set<string>();
    const armouries: Array<[string, Any]> = [];
    for (const f of readdirSync(dir)) {
      try {
        const a = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8').replace(/^﻿/, ''));
        armouries.push([f, a]);
        for (const w of a.weapons ?? []) known.add(bare(w.name).split(' - ')[0]);
      } catch { /* a malformed armoury is another script's problem */ }
    }
    try {
      const mod: Any = await import(`../data/parsed/${faction}/units/index`);
      for (const u of Object.values<Any>(mod.units)) {
        for (const w of u.weapons ?? []) known.add(bare(w.name).split(' - ')[0]);
      }
    } catch { /* faction has no unit index */ }

    for (const [file, a] of armouries) {
      for (const sec of ['weapons', 'equipment', 'daemon_weapons']) {
        for (const it of a[sec] ?? []) {
          const desc = String(it.desc ?? '');
          if (!isGrantWeapon(desc)) continue;
          grants++;
          // `effect.grants_weapons` is the explicit wiring and OVERRIDES the text: where it exists,
          // the resolver grants exactly those names and never consults the extractor. Checking the
          // extractor's guess against it produced a false positive on Tau's XV81 Crisis battlesuit,
          // whose text says "a Smart missile system" while the extractor stops at "Smart missile".
          const declared = (it.effect?.grants_weapons ?? []).map((n: string) => bare(n).split(' - ')[0]);
          if (declared.length > 0) {
            for (const d of declared) {
              if (!known.has(d)) fails.push(`${faction}/${file} :: ${it.name} — declares "${d}", which no weapon profile in this faction defines`);
            }
            continue;
          }
          const name = extractGrantedWeaponName(desc);
          if (!name) { fails.push(`${faction}/${file} :: ${it.name} — reads as a weapon grant but no name could be read`); continue; }
          if (!known.has(bare(name))) {
            fails.push(`${faction}/${file} :: ${it.name} — grants "${name}", which no weapon profile in this faction defines`);
          }
        }
      }
    }
  }

  console.log(`${grants} armory item(s) grant a weapon`);
  if (grants < 3) { console.error('FAIL: found almost none — the detector is broken, not the data.'); process.exit(1); }
  for (const f of fails) console.log(`  ${f}`);
  if (fails.length) { console.error(`\nFAIL: ${fails.length} item(s) grant a weapon that does not exist.`); process.exit(1); }
  console.log('OK — every granted weapon has a profile.');
}
main();
