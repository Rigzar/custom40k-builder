/**
 * What an Armory item gives the ONE weapon the player points it at, read from the item's own sentence. It replaced a table of item names whose
 * effects were retyped by hand: an item missing from the table (the Orks' Ammo grot) was paid for and did nothing.
 *   'One melee weapon of the model gains +1 Strength and Decimate.'         numbers and abilities, in quotes or bare
 *   'A ranged weapon of the model increases its number of shots by 2.'
 *   'The model gains Deadly(5+) on one of its weapons. If the weapon already has the rule, increase Deadly(x+) by 1.'
 *   'The model can reroll one hit roll with this weapon per round. Must be purchased separately for each weapon.'   = Master-crafted
 * The relics that offer a list ("gains one of the following") are the player's own pick and are read by parseEnumerableWeaponChoices.
 */
import { isPerWeaponPurchase, type ChosenWeaponEffect } from './equipMods';
import { abilitiesGranted } from './weaponBoostText';

const GAINS = /\b(?:(?:one|an?) (?:["“]?(?:melee|ranged|bolt|pistol)["”]? )?(?:type )?weapon(?: of the (?:model|vehicle))?|the weapon)\s+(?:gains?|gets|receives?|(?=increases? its|reduces its))\s*([^.]*)|\bthe model gains ([^.]*?) on one of its weapons/i;

export function readChosenWeaponEffect(text: string | null | undefined): ChosenWeaponEffect | null {
  const desc = text ?? '';
  if (/gains one of the following/i.test(desc)) return null;
  if (isPerWeaponPurchase(desc) && /re-?rolls? one (?:to )?hit roll/i.test(desc)) return { abilities: ['Master-crafted'] };
  // "One bolt weapon of the model ignores cover" (Blessed ammunition): the sheet gives it no ability name, so the weapon's row says it in the sheet's words.
  if (/\bweapon(?: of the model)? ignores cover\b/i.test(desc)) return { abilities: ['Ignores cover'] };
  const m = GAINS.exec(desc);
  const clause = m?.[1] ?? m?.[2];
  if (!clause) return null;
  const num = (...res: RegExp[]) => { for (const re of res) { const x = re.exec(clause); if (x) return parseInt(x[1], 10); } return undefined; };
  const effect: ChosenWeaponEffect = {
    sDelta: num(/([+-]\d+) Strength/i, /increases? its Strength by (\d+)/i),
    apDelta: num(/([+-]\d+) AP\b/i, /([+-]\d+) bonus to its AP\b/i),
    dDelta: num(/([+-]\d+) Damage/i),
    rangeDelta: num(/([+-]\d+)" range/i),
    shotsDelta: num(/number of shots by (\d+)/i, /\+(\d+) shots? per activation/i),
    slowDelta: num(/reduces its ["“]?Slow\(x\)["”]? value by (\d+)/i),
    extraAttackStack: num(/cumulative Extra Attack\((\d+)\)/i),
    deadlyStack: /already has the rule, increase Deadly/i.test(desc) || undefined,
  };
  const abilities = (effect.slowDelta ? [] : abilitiesGranted(clause)).filter(a => !(effect.deadlyStack && /^Deadly\(/i.test(a)) && !(effect.extraAttackStack && /^Extra Attack\(/i.test(a)));
  if (abilities.length) effect.abilities = abilities;
  return Object.values(effect).some(v => v !== undefined) ? effect : null;
}
