/**
 * A unit the codex moved to another slot is moved in saved lists too.
 *
 * Tyranids 1.09 moved the Trygon from Fast Attack to Heavy Support. Slot counts read the slot stored
 * on each roster entry, so a list saved before kept the Trygon in Fast Attack while the catalogue
 * offered it under Heavy Support. Asserted through the same function the store runs on load.
 *
 * And the two places that name a unit's slot agree: the datasheet's own `slot` and the faction's `slot_to_units` list (units/index.ts), which
 * is what the catalogue offers. The Catacomb Command Barge was moved in one and not in the other and was sold as a transport for a month.
 *
 *   npx tsx scripts/check_unit_slot_moves.ts
 */
import { applyUnitRenames } from '../src/engine/unitRenames';
import { FACTION_LOADERS } from '../src/data/loaders';

const fails: string[] = [];
const e = (unitName: string, slot: string) => ({ id: unitName + slot, unitName, slot });

const saved = [e('Trygon', 'Fast Attack'), e('Gargoyle Brood', 'Fast Attack'), e('Hive Tyrant', 'HQ')];
const out = applyUnitRenames('Tyranids', saved);
if (out[0].slot !== 'Heavy Support') fails.push(`the saved Trygon is in ${out[0].slot}, want Heavy Support`);
if (out[1].slot !== 'Fast Attack') fails.push('another Fast Attack unit was moved');
if (out[2].slot !== 'HQ') fails.push('an HQ was moved');

const already = [e('Trygon', 'Heavy Support')];
if (applyUnitRenames('Tyranids', already) !== already) fails.push('a list already correct was rebuilt (the store would see a change)');

const promoted = [e('Trygon', 'HQ')];
if (applyUnitRenames('Tyranids', promoted)[0].slot !== 'HQ') fails.push('a Trygon the archetype put in HQ was moved');

const other = [e('Trygon', 'Fast Attack')];
if (applyUnitRenames('Space Marines', other)[0].slot !== 'Fast Attack') fails.push('another faction\'s unit named Trygon was moved');

if (applyUnitRenames('Necrons', [e('Catacomb Command Barge', 'Dedicated Transport')])[0].slot !== 'HQ') fails.push('a saved Catacomb Command Barge stayed a transport');

(async () => {
  let units = 0;
  for (const [faction, load] of Object.entries(FACTION_LOADERS as Record<string, () => Promise<any>>)) {
    let d: any; try { d = await load(); } catch { continue; }
    const at: Record<string, string[]> = {};
    for (const [slot, names] of Object.entries<string[]>(d.slot_to_units ?? {})) for (const n of names) (at[n] ??= []).push(slot);
    for (const [n, u] of Object.entries<any>(d.units)) { units++; if (at[n]?.length !== 1 || at[n][0] !== u.slot) fails.push(`${faction} / ${n}: the slot list says ${at[n]?.join(' + ') ?? 'nothing'}, the datasheet says ${u.slot}`); }
    for (const n of Object.keys(at)) if (!d.units[n]) fails.push(`${faction} / ${n}: in the slot list, no such unit`);
  }
  for (const f of fails) console.log('  ' + f);
  if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
  console.log(`OK — a unit the codex moved is moved in saved lists, and only that unit; ${units} units sit in the slot their datasheet names.`);
  process.exit(0);
})();
