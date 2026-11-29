/**
 * "The model gains the \"Shunting\" ability (see Warp Spiders)": an Armory sentence that names a rule and points to the place that writes it. What is
 * written there shows on hover instead of sending the reader to another page (Celestine and TeCrisis, Discord 2026-11-19/20). Pure functions, shared by
 * the builder (RuleText) and the wiki (ruleTextHtml, copied by wiki/scripts/vendor.mjs), so both read it the same way. A reference resolves to:
 *   - a unit's ABILITY ("Shunting: The unit rolls ..." on Warp Spiders), or, when the unit has no such ability, its WEAPON ("Warp jaws" on Screamers);
 *   - "Tau Drones": the ability written on the drone datasheets ("Drone protocols");
 *   - "<god> psychic discipline": a power of that discipline (Doombolt, unquoted in the sentence).
 */

type UnitLike = { abilities?: string[]; weapons?: Array<{ name: string; range?: string; type?: string; s?: string; ap?: string; d?: string; abilities?: string }> };
type PowerLike = { name: string; type?: string; range?: string; cast_value?: string; effect?: string };

export type SeeSources = {
  units?: Record<string, UnitLike>;
  drones?: Array<{ abilities?: string[] }>;
  disciplines?: Record<string, PowerLike[]>;
};

/** The place named by a "(see X)" that follows a name within a few words, or null. `rest` is the text AFTER the name. */
export function seeTargetAfter(rest: string): string | null {
  const m = /^[^"“”\n]{0,40}?\((?:see|See) ([^)]+)\)/.exec(rest);
  return m ? m[1].trim() : null;
}

const norm = (s: string) => s.toLowerCase().replace(/[’`']/g, '').replace(/\s+/g, ' ').trim().replace(/s$/, '');

function abilityLine(lines: string[] | undefined, abilityName: string): string | null {
  const ability = norm(abilityName);
  for (const line of lines ?? []) {
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    if (norm(line.slice(0, colon)) === ability) return line.slice(colon + 1).replace(/\s+/g, ' ').trim();
  }
  return null;
}

function findUnit(units: Record<string, UnitLike> | undefined, unitName: string): UnitLike | undefined {
  if (!units) return undefined;
  const want = norm(unitName);
  return Object.entries(units).find(([name]) => norm(name) === want)?.[1];
}

/** The text of the ability `abilityName` written on the datasheet of `unitName` ("Shunting: ..."), or null when there is no such unit or ability. */
export function unitAbilityText(units: Record<string, UnitLike> | undefined, unitName: string, abilityName: string): string | null {
  return abilityLine(findUnit(units, unitName)?.abilities, abilityName);
}

/** A weapon of the unit as a line: "Melee. S +1, AP -4, D 1. Shred". Null when the unit has no weapon of that name. */
export function unitWeaponText(units: Record<string, UnitLike> | undefined, unitName: string, weaponName: string): string | null {
  const w = findUnit(units, unitName)?.weapons?.find(x => norm(x.name.split(' - ')[0]) === norm(weaponName));
  if (!w) return null;
  const head = [w.type, w.range && w.range !== '-' ? w.range : null].filter(Boolean).join(', ');
  const stats = `S ${w.s ?? '-'}, AP ${w.ap ?? '-'}, D ${w.d ?? '-'}`;
  return [head, stats, w.abilities && w.abilities !== '-' ? w.abilities : null].filter(Boolean).join('. ');
}

/** A psychic power as a line: "Psychic power, cast 5+, range 24". Null when the discipline named by `target` has no such power. */
export function disciplinePowerText(disciplines: Record<string, PowerLike[]> | undefined, target: string, powerName: string): string | null {
  const god = /^(.+?)\s+(?:psychic\s+)?discipline$/i.exec(target.trim())?.[1];
  if (!god || !disciplines) return null;
  const key = Object.keys(disciplines).find(k => k.toLowerCase().includes(god.toLowerCase()));
  const p = key ? disciplines[key].find(x => norm(x.name) === norm(powerName)) : undefined;
  if (!p) return null;
  const head = [p.type, p.cast_value ? `cast ${p.cast_value}` : null, p.range ? `range ${p.range}` : null].filter(Boolean).join(', ');
  return [head, p.effect].filter(Boolean).join('. ');
}

/** What `name` means where the sentence says "(see target)", or null when the target does not write it. */
export function seeText(src: SeeSources | undefined, target: string, name: string): string | null {
  if (!src) return null;
  const fromUnit = unitAbilityText(src.units, target, name) ?? unitWeaponText(src.units, target, name);
  if (fromUnit) return fromUnit;
  if (/\bdrones?$/i.test(target.trim())) for (const d of src.drones ?? []) { const t = abilityLine(d.abilities, name); if (t) return t; }
  return disciplinePowerText(src.disciplines, target, name);
}
