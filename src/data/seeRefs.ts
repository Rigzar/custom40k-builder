/**
 * "The model gains the \"Shunting\" ability (see Warp Spiders)": an Armory sentence that names an ability and points to the unit whose datasheet writes it.
 * The text of that ability is on that datasheet ("Shunting: The unit rolls and moves an additional 1D6 ..."), so the name can show it on hover instead of
 * sending the reader to another page (Celestine and TeCrisis, Discord 2026-11-19/20). Pure functions, shared by the builder (RuleText) and the wiki
 * (ruleTextHtml, copied by wiki/scripts/vendor.mjs), so both read it the same way.
 */

type UnitAbilities = { abilities?: string[] };

/** The unit named by a "(see X)" that follows a quoted name within a few words, or null. `rest` is the text AFTER the closing quote. */
export function seeTargetAfter(rest: string): string | null {
  const m = /^[^"“”\n]{0,40}?\((?:see|See) ([^)]+)\)/.exec(rest);
  return m ? m[1].trim() : null;
}

const norm = (s: string) => s.toLowerCase().replace(/[’`']/g, '').replace(/\s+/g, ' ').trim().replace(/s$/, '');

/** The text of the ability `abilityName` written on the datasheet of `unitName` ("Shunting: ..."), or null when there is no such unit or ability. */
export function unitAbilityText(units: Record<string, UnitAbilities> | undefined, unitName: string, abilityName: string): string | null {
  if (!units) return null;
  const want = norm(unitName);
  const unit = Object.entries(units).find(([name]) => norm(name) === want)?.[1];
  if (!unit) return null;
  const ability = norm(abilityName);
  for (const line of unit.abilities ?? []) {
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    if (norm(line.slice(0, colon)) === ability) return line.slice(colon + 1).replace(/\s+/g, ' ').trim();
  }
  return null;
}
