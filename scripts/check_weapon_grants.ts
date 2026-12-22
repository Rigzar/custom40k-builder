/**
 * Catch armory items that NAME a weapon but never hand it over.
 *
 * The engine spots a weapon grant two ways: a structured `effect.grants_weapons`, or a text parser
 * (`isGrantWeapon` / `extractGrantedWeaponName`) that matches a handful of sentence shapes and
 * requires the weapon name to end in gun/cannon/missile/weapon. Both are easy to fall outside of:
 *
 *   "The model gains +6" Movement, +1 Toughness, +1 Wound, a twin shuriken catapult and the
 *    ability "Jet bike"."            <- compound sentence, parser blind          (GH#119)
 *   "Increase the Ld of the model by 1. Additionally, it gains the "Cleansing flame" weapon."
 *                                    <- "it gains", not "the model gains"
 *   "The model gains a Twin heavy stubber."  <- "stubber" is not a known suffix
 *
 * Every one of those silently gave the player nothing. This checks the other way round: take the
 * real weapon NAMES the faction knows and look for them inside item descriptions, which does not
 * care how the sentence is phrased.
 *
 *   npx jiti scripts/check_weapon_grants.ts
 *
 * Output is a REVIEW LIST, not a verdict -- a description can legitimately mention a weapon without
 * granting it ("the Immolator's Twin heavy flamer gains +1 Strength"). Read each hit. Exits 0
 * always; it is a lead generator, unlike check_faction_shapes.ts which asserts.
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { isGrantWeapon, extractGrantedWeaponName } from '../src/engine/equipMods';

(async () => {
  let flagged = 0;
  for (const key of Object.keys(FACTION_LOADERS)) {
    const data: Record<string, never> = await FACTION_LOADERS[key]() as never;

    const names = new Set<string>();
    const addArm = (a: Record<string, never> | undefined) =>
      ((a?.weapons as unknown as { name: string }[]) ?? []).forEach(w => w.name && names.add(w.name));
    addArm(data.armory_general);
    Object.values(data.armory_marks ?? {}).forEach(a => addArm(a as never));
    Object.values(data.armory_legions ?? {}).forEach(a => addArm(a as never));
    for (const u of Object.values<Record<string, never>>(data.units ?? {}))
      for (const w of ((u.weapons as unknown as { name: string }[]) ?? [])) if (w.name) names.add(w.name);

    // Short names match too much prose; 6+ characters keeps the noise down without losing real ones.
    const bases = new Map<string, string>();
    for (const n of names) {
      const b = n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (b.length >= 6) bases.set(b.toLowerCase(), b);
    }
    const armoryWeapons = new Set(
      ((data.armory_general?.weapons as unknown as { name: string }[]) ?? []).map(w => w.name.toLowerCase()));

    const items: [string, Record<string, never>][] = [];
    const addItems = (src: Record<string, never> | undefined, label: string) => {
      for (const sec of ['weapons', 'equipment', 'daemon_weapons'])
        for (const it of ((src?.[sec] as unknown as Record<string, never>[]) ?? [])) items.push([`${label}.${sec}`, it]);
    };
    addItems(data.armory_general, 'general');
    Object.entries(data.armory_marks ?? {}).forEach(([k, v]) => addItems(v as never, `marks.${k}`));
    Object.entries(data.armory_legions ?? {}).forEach(([k, v]) => addItems(v as never, `legions.${k}`));

    for (const [where, it] of items) {
      const desc = (it.desc as unknown as string) ?? '';
      if (!desc) continue;
      const granted = (it.effect as unknown as { grants_weapons?: string[] })?.grants_weapons ?? [];
      if (granted.length) {
        // Wired up -- but the resolver only resolves these against armory_general.weapons, so a
        // name that is not in that list grants nothing at all.
        for (const g of granted)
          if (!armoryWeapons.has(g.toLowerCase())) {
            console.log(`  ${key} | ${where} | "${it.name}" grants "${g}" — NOT in armory_general.weapons, so nothing is handed over`);
            flagged++;
          }
        continue;
      }
      // The text parser claiming a grant is NOT enough: it also has to extract a name that the
      // resolver can actually find, and the resolver only looks in armory_general.weapons. The Tau
      // XV81 Crisis battlesuit is why this check exists — "The model gains a Smart missile system"
      // parsed fine and yielded "Smart missile", a weapon that is in no armoury, so the item handed
      // over nothing while looking wired up to every check we had.
      const parsed = isGrantWeapon(desc) ? extractGrantedWeaponName(desc) : null;
      if (parsed) {
        if (armoryWeapons.has(parsed.toLowerCase())) continue;
        console.log(`  ${key} | ${where} | "${it.name}" parses as granting "${parsed}" — NOT in armory_general.weapons, so nothing is handed over\n      ${desc.replace(/\s+/g, ' ').slice(0, 140)}`);
        flagged++;
        continue;
      }
      if (!/\bgains?\b|\breceives?\b/i.test(desc)) continue;
      const lower = desc.toLowerCase();
      for (const [lb, canon] of bases) {
        if (canon.toLowerCase() === ((it.name as unknown as string) ?? '').toLowerCase()) continue;
        if (!lower.includes(lb)) continue;
        console.log(`  ${key} | ${where} | "${it.name}" names "${canon}" but grants nothing\n      ${desc.replace(/\s+/g, ' ').slice(0, 140)}`);
        flagged++;
        break;
      }
    }
  }
  console.log(flagged ? `\n${flagged} item(s) to review.` : '\nOK — no armory item names a weapon it fails to grant.');
})();
