/**
 * Every Armory item whose text improves weapons by kind, family or name has to change a weapon (GH#351: Holy promethium was paid for and raised
 * the tank's Strength instead). The items are found by their wording, so a new or renamed one is checked without touching this file.
 *   npx tsx scripts/check_weapon_boost_text.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { readWeaponBoost } from '../src/engine/weaponBoostText';
import { applyWeaponBoosts } from '../src/engine/weaponBoosts';
import { EXARCH_POWER_EFFECTS } from '../src/engine/equipMods';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let bad = 0, items = 0;
const wrong = (t: string) => { bad++; console.log('  WRONG ' + t); };
/** "All arc weapons of the model ... gain", "This model's Shokk attack gun changes": a sentence about weapons with a number in it. */
const SAYS = /(?:^|[.!]\s+)(?:(?:all|every|each) (?:of )?)?(?:\w+ weapons? of (?:the|this) model|(?:the|this) [^.'’]{3,30}['’]s [^.]{3,40}?)[^.]{0,40}? (?:gains?|receives?|changes? its type)\b[^.]*(?:[+-]\d+ (?:Strength|AP|Damage)|AT\(|changes? its type|to ")/i;
/** Read by the player at the table, or pointed at a weapon in the Armory. */
const BY_HAND = /\bone weapon\b|\bone of the following\b|\bmay\b|\bagainst\b|\bwithin\b|\bunarmed\b|\bmelee attacks?\b/i;

(async () => {
  for (const f of Object.keys(FACTION_LOADERS)) {
    const d: Any = await (FACTION_LOADERS as Any)[f]();
    const weapons = (Object.values(d.units) as Any[]).flatMap(u => u.weapons);
    const shelf = [d.armory_general, ...Object.values(d.armory_legions ?? {})].flatMap((a: Any) => a?.equipment ?? []);
    for (const it of shelf) {
      const boost = readWeaponBoost(it.desc);
      if (!boost) { if (it.desc && !EXARCH_POWER_EFFECTS[it.name] && SAYS.test(it.desc) && !BY_HAND.test(it.desc)) wrong(`${f}: nothing reads "${it.name}": ${it.desc.slice(0, 140)}`); continue; }
      items++;
      const before = [{ label: null, count: 1, weapons }] as Any;
      if (JSON.stringify(applyWeaponBoosts([boost], before)) === JSON.stringify(before)) wrong(`${f}: "${it.name}" changes no weapon of its faction: ${it.desc.slice(0, 140)}`);
    }
  }

  const show = async (f: string, unit: string, itemName: string, weapon: string) => {
    const d: Any = await (FACTION_LOADERS as Any)[f](), u = d.units[unit];
    const [source] = [['general', d.armory_general], ...Object.entries(d.armory_legions ?? {})].find(([, a]: Any) => a?.equipment?.some((e: Any) => e.name === itemName)) as Any;
    const item: Any = { id: 'x', unitName: unit, slot: u.slot, size: 1, optionQty: {}, armory: [{ id: 'a', itemName, section: 'equipment', source, points: 0, quantity: 1 }], traits: [], powers: [], prayers: [], pacts: [] };
    const p: Any = resolveUnitProfile(item, u, { faction: f, army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null } as Any, d);
    const w = p.weaponGroups.flatMap((g: Any) => g.weapons).find((x: Any) => x.name === weapon);
    return { s: w?.s, ab: w?.abilities, own: p.equipMods?.statDeltas?.S ?? 0 };
  };
  const got = await show('adeptus_sororitas', 'Immolator', 'Holy promethium', 'Twin heavy flamer');
  if (got.s !== '6' || !/Suppression\(3\)/.test(got.ab) || got.own !== 0) wrong(`Immolator with Holy promethium: ${JSON.stringify(got)}, expected Strength 6, Suppression(3) and no bonus on the tank`);

  if (items < 10) wrong(`only ${items} items read, the check measures nothing`);
  console.log(bad ? `\n${bad} FAILURE(S)` : `OK  ${items} items improve the weapons their text names`);
  process.exit(bad ? 1 : 0);
})();
