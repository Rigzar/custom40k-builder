/**
 * What the Chaos Space Marine Legacies change in the engine: extra slot selections, relics only some units may carry, the lower prayers.
 * The text of each Legacy is the sheet's (archetypes.json); it is not repeated here.
 */

/**
 * Extra selections a Legacy adds to a slot, PER AOP (codex 1.11, Army Customisation): Hydra "one additional Elite selection per AOP",
 * Night Haunter "one additional Fast Attack selection per AOP". Read by the slot validator and the slot panel, which multiply it by the
 * number of AOPs in play. It raises the maximum only: it never raises what an AOP must hold before the next one opens.
 */
const CSM_LEGACY_SLOT_BONUS: Record<string, Record<string, number>> = {
  'Legacy of the Hydra': { 'Elites': 1 },
  'Legacy of the Night Haunter': { 'Fast Attack': 1 },
};

/** Slot extras a Legacy restricts to ONE datasheet (the rest of the slot keeps its normal cap). */
export const LEGACY_SLOT_BONUS_ONLY: Record<string, Record<string, string>> = {
};
export function legacySlotBonusOnly(legacies: (string | null | undefined)[], slot: string): string | null {
  for (const l of new Set(legacies)) { const u = l ? LEGACY_SLOT_BONUS_ONLY[l]?.[slot] : undefined; if (u) return u; }
  return null;
}
export function csmLegacySlotBonus(legacies: (string | null | undefined)[], slot: string): number {
  let n = 0;
  for (const l of new Set(legacies)) if (l) n += CSM_LEGACY_SLOT_BONUS[l]?.[slot] ?? 0;
  return n;
}

/**
 * Per-legacy item restrictions enforced by the validator.
 * Maps legacy armory key → array of { itemName, restriction }.
 * These come directly from the "Only for X" text in each armory's HTML source.
 */
export const CSM_LEGACY_ITEM_RESTRICTIONS: Record<string, { itemName: string; restriction: string; unitFilter: (unitName: string) => boolean }[]> = {

  // SOURCE: Word Bearers Armory.html — Cursed Crozius: "Only for Dark Apostles"
  'Word Bearers': [
    { itemName: 'Cursed Crozius', restriction: 'Only for Dark Apostles', unitFilter: (n) => n === 'Dark Apostle' },
  ],

  // SOURCE: Iron Warriors Armory.html — Axe + Nest: "Only for Warpsmiths"
  'Iron Warriors': [
    { itemName: 'Axe of the Forgemaster', restriction: 'Only for Warpsmiths', unitFilter: (n) => n === 'Warpsmith' },
    { itemName: 'Nest of Mechaserpents',  restriction: 'Only for Warpsmiths', unitFilter: (n) => n === 'Warpsmith' },
  ],

  // SOURCE: Black Legion Armory.html — Heavy bolter: "Only for models with the Mark of Khorne"
  // NOTE: this is a mark-based restriction, not a unit-name restriction.
  // Validated against the unit's mark in the validator.
  'Black Legion': [
    { itemName: 'Heavy bolter', restriction: 'Only for models with the Mark of Khorne', unitFilter: () => false /* mark-based, handled separately */ },
  ],

};

/**
 * The five "Lower prayers" (Chaos Space Marines codex, September 2026).
 *
 * The codex used to print one undivided list of ten "Prayers to the Dark Gods" and left it vague
 * who could take what — the author's changelog calls it "Corrected prayer selection where it was
 * ambigious". It now splits them into EXALTED PRAYERS and LOWER PRAYERS, and each caster is scoped
 * to one: a Dark Apostle (and a vehicle with the Fell-blessed machine) knows the Exalted, a Cult
 * Demagogue the Lower. The ten prayers themselves did not change, so prayers.json is untouched and
 * this set is all that is needed to tell the two halves apart. PsychicModal reads the caster's own
 * ability text for which side it is on.
 */
export const CSM_LOWER_PRAYERS: ReadonlySet<string> = new Set([
  'Heretical Visions',
  'Will of the Chaos Gods',
  'Warp Barrier',
  'Forsaken Resurrection',
  'Benediction of Darkness',
]);
