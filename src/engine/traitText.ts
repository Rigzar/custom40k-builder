import type { FactionData, Unit } from '../types/data';
import type { TraitEffect } from './traitEffects';
import { readTraitRestriction } from './traitScope';

/**
 * What an army Trait does, read from its own text. The Horus Heresy books are drafts that change every week and share Trait NAMES with other codices
 * (Bolter Drill, Siege Experts, Horrors of the Night) with other rules, so nothing about them is kept by name: the sentence on the sheet is the rule.
 *
 * A Trait is a list of LINES, each with its own reach: "The unit gains the "Frenzy(1")" ability. Only for creature models and Walkers." gives a tank
 * nothing, "Vehicles repair ..." gives a squad nothing. A line that is a plain grant ("The unit gains the "Vanguard" ability", "... "Sunder(1)" for all
 * ranged attacks") is applied; any other line is a rule for the table and is carried as text by the units it reaches. A unit no line reaches neither
 * has the Trait nor pays for it.
 */
type Reach = (unit: Unit) => boolean;
export interface TraitLine {
  /** The sentences of the line, as printed. */
  text: string;
  reaches: Reach;
  /** What it grants outright; empty for a rule of the table, which is shown as text. */
  effects: TraitEffect[];
  /** Written for one datasheet ("Legion Tactical Squads gain ..."): it replaces the same ability from a line for everyone. */
  oneUnit: boolean;
  /** About the army and not its units ("This army has access to ... this Legion's armory"): nothing to show on a unit. */
  army: boolean;
  /** Nobody taught this module who the sentence speaks to (the check lists it). */
  unread?: boolean;
}

/** The books whose Traits are read from the text. */
export const readsTraitText = (faction: string | null | undefined): boolean => !!faction?.startsWith('Horus Heresy:');

const types = (u: Unit) => (u.unit_type ?? '').toLowerCase().split(',').map(t => t.trim());
const hasAbility = (u: Unit, name: string) => (u.abilities ?? []).some(a => a.split(':')[0].split(',').some(x => x.trim().toLowerCase().startsWith(name.toLowerCase())));
const hasKeyword = (u: Unit, k: string) => (u.keywords ?? []).some(x => x.toLowerCase() === k.toLowerCase());
const singular = (s: string) => s.toLowerCase().replace(/s\b/g, '');
const everyone: Reach = () => true;

/** A squad with a leader: one model printed as such ("Sergeant 1-1") beside the others. */
export const hasSquadLeader = (u: Unit): boolean => u.models.length > 1 && u.models.some(m => m.min === 1 && m.max === 1);

/** Who a sentence speaks to, from its first words. `others`: the unit types the same Trait gives another line to ("Infantry units ..., while Jump Pack Infantry ..."). */
function subjectOf(sentence: string, others: string[]): { reaches: Reach; oneUnit?: boolean; army?: boolean } | null {
  const s = sentence.replace(/^Additionally, /, '');
  if (/^(?:This army|Select one)\b/.test(s)) return { reaches: everyone, army: /^Select one\b/.test(s) || /\bhas access to\b/.test(s) };
  if (/^(?:The unit|This unit|Units in this army|When(?:ever)? (?:the|a) unit|When determining|If (?:the|this) unit|At the (?:beginning|end) of|All (?:melee|ranged) attacks of the unit|All models in|For each 1|Models with|\()/.test(s)) return { reaches: everyone };
  if (/^vehicles\b/i.test(s)) return { reaches: u => u.is_vehicle };
  if (/^Each creature unit\b/.test(s)) return { reaches: u => !u.is_vehicle };
  if (/^Every character model, squad leader and a Monstrous Creature\b/.test(s)) return { reaches: u => !u.is_vehicle && (u.is_character || u.is_monster || hasSquadLeader(u)) };
  const infantry = s.match(/^(Up to \w+ )?Infantry units(?: which do not have the "([^"]+)" ability)?( \(not characters\))?/);
  if (infantry) return { reaches: u => types(u).some(t => t.endsWith('infantry') && !others.includes(t)) && !(infantry[2] && hasAbility(u, infantry[2])) && !(infantry[3] && u.is_character) };
  const keyword = s.match(/^(?:All )?(?:friendly )?<([^>]+)> units\b/i);
  if (keyword) return { reaches: u => hasKeyword(u, keyword[1]) };
  const rule = s.match(/^Units with the "([^"]+)" special rule\b/);
  if (rule) return { reaches: u => hasKeyword(u, rule[1]) || hasAbility(u, rule[1]) };
  const listed = typesListed(s);
  if (listed.length) return { reaches: u => types(u).some(t => listed.includes(t)) };
  const sheet = s.match(/^(?:Friendly )?([A-Z][\w' -]+?)(?: units)? gain\b/);
  if (sheet) return { reaches: u => singular(u.name) === singular(sheet[1]), oneUnit: true };
  return null;
}

/** "Jump Pack Infantry, Bike, Jet Bike and Walker units gain ...": the unit types a sentence lists. */
function typesListed(sentence: string): string[] {
  const list = sentence.match(/^((?:Jump Pack Infantry|Monstrous Infantry|Jet Bike|Bike|Walker|Flyer)(?:(?:, | and )(?:Jump Pack Infantry|Monstrous Infantry|Jet Bike|Bike|Walker|Flyer))*) units\b/)?.[1];
  return list ? list.toLowerCase().split(/, | and /) : [];
}

/** `"Warded" and "Blind Rage"`, `Outflank and Vanguard`, `"Haste(2")"`: the ability names of a grant, or null when something else is in there. */
function abilityNames(list: string): string[] | null {
  const names = list.trim().split(/ and (?=["A-Z])|, (?=["A-Z])/).map(n => n.trim().replace(/^"(.*)"$/, '$1'));
  return names.every(n => /^[A-Z][\w' +-]*(?:\([^()]*\))?$/.test(n)) ? names : null;
}

const WEAPONS: Record<string, 'bolt' | 'melee' | 'ranged'> = { bolt: 'bolt', melee: 'melee', ranged: 'ranged' };

/** The effects of a sentence that is nothing but a grant, or null for a rule of the table. */
function grantOf(sentence: string): TraitEffect[] | null {
  // Who has it is `subjectOf`'s business: "Infantry units which do not have the "Unyielding" ability gain ..." grants what comes after "gain".
  const s = sentence.replace(/\.$/, '').replace(/ \(See [^)]*\)$/i, '').replace(/ which do not have the "[^"]+" ability(?= gain)/, '');
  const all = s.match(/^All (melee|ranged) attacks of the unit gain (?:the )?(.+?)(?: ability)?$/) ?? s.match(/^(?:All friendly )?<[^>]+> units'? (melee|ranged) weapons gain (?:the )?(.+?)(?: ability)?$/);
  if (all) return abilityNames(all[2])?.map(name => ({ type: 'weapon_ability', name, weapon_type: WEAPONS[all[1]], applies_to: 'all' })) ?? null;
  const having = s.match(/^The unit's (melee and ranged|melee|ranged) weapons with ([A-Za-z-]+)\(X\) gains? ([A-Z][\w-]*\([^)]*\)) if it does not already have ([A-Za-z-]+)\(X\)$/);
  if (having) return [{ type: 'weapon_ability', name: having[3], weapon_type: WEAPONS[having[1]], if_ability: having[2], unless_ability: having[4], applies_to: 'all' }];
  const stat = s.match(/^The unit gains \+(\d) (Leadership|Strength|Toughness|Initiative|Attacks?|Wounds?)$/);
  if (stat) return [{ type: 'stat_mod', stat: { L: 'LD', S: 'S', T: 'T', I: 'I', A: 'A', W: 'W' }[stat[2][0]]!, delta: Number(stat[1]), applies_to: 'all' }];
  const grant = s.match(/^.+? (?:gains?|have) (?:the )?(.+?)(?: (?:abilit(?:y|ies)|(?:special )?rules?))?(?: (?:with|for)(?: all)? (bolt|melee|ranged) (?:weapons|attacks))?$/i);
  const names = grant && abilityNames(grant[1]);
  if (!names) return null;
  const weapon = grant[2] && WEAPONS[grant[2].toLowerCase()];
  return names.map(name => weapon ? { type: 'weapon_ability', name, weapon_type: weapon, applies_to: 'all' } : { type: 'unit_ability', name, applies_to: 'all' });
}

const READ = new Map<string, TraitLine[]>();

/** The lines of a Trait. `name` is only used to drop the label some texts repeat ("Cut Them Down: The unit gains ..."). */
export function traitLines(name: string, desc: string): TraitLine[] {
  const key = `${name}\n${desc}`;
  const known = READ.get(key);
  if (known) return known;
  const parts = desc.replace(/^[A-Z]\w+ only\.\s*/, '').split('\n')
    .flatMap(l => l.replace(/\.\s+(?=Additionally, vehicles\b)/gi, '.\n').split(/\n|, while (?=[A-Z])/))
    .map(l => l.trim().replace(/^[A-Z][A-Za-z' ]+: (?=The |Each )/, '')).filter(Boolean);
  const others = parts.flatMap(typesListed);
  const lines: TraitLine[] = [];
  for (const part of parts) {
    const sentences = part.replace(/\.\s+(?=[A-Z(])/g, '.\n').split(/\n|; /).map(s => s.trim()).filter(Boolean);
    const only = sentences.map(s => s.match(/^Only for (.+?)\.?$/)?.[1]).find(Boolean);
    const tests = only ? readTraitRestriction(only) : null;
    const limited = (reach: Reach): Reach => only && tests ? u => tests.some(t => t(u)) && reach(u) : reach;
    let last: ReturnType<typeof subjectOf> = null;
    let rule: TraitLine | null = null;   // the sentences of one rule of the table stay together
    for (const s of sentences) {
      if (/^Only for /.test(s)) continue;
      const psyker = /^Every character model, squad leader and a Monstrous Creature becomes a psyker\b/.test(s), already = /^If the model is already a psyker\b/.test(s);
      const subject = subjectOf(s, others) ?? last;
      const effects: TraitEffect[] = psyker ? [{ type: 'psyker', applies_to: 'all' }] : /^Each creature unit may select one Veteran ability, or gain an additional one\b/.test(s) ? [{ type: 'veteran_ability', applies_to: 'all' }] : grantOf(s) ?? [];
      const base = limited(subject?.reaches ?? everyone);
      const reaches: Reach = psyker ? u => base(u) && !u.is_psyker : already ? u => base(u) && u.is_psyker : base;
      last = subject;
      const line: TraitLine = { text: s, reaches, effects, oneUnit: !!subject?.oneUnit, army: !!subject?.army, ...(subject ? {} : { unread: true }) };
      if (!effects.length && rule && !already && !line.army && !rule.army) { rule.text += ` ${s}`; if (line.unread) rule.unread = true; continue; }
      lines.push(line);
      rule = effects.length ? null : line;
    }
    if (only && !tests) lines.push({ text: `Only for ${only}`, reaches: () => false, effects: [], oneUnit: false, army: true, unread: true });
  }
  READ.set(key, lines);
  return lines;
}

/** Does any line of the Trait reach the unit? */
export function traitTextReaches(name: string, desc: string, unit: Unit): boolean {
  return traitLines(name, desc).some(l => l.reaches(unit));
}

/** "Select one Legion keyword (See index)": the army picks a Legion for the Trait. */
export const traitPicksLegion = (desc: string | null | undefined): boolean => /\bSelect one Legion keyword\b/i.test(desc ?? '');

/** "... access to wargear and weapons from this Legion's armory": the Trait opens the Armory of the Legion picked for it. */
export const traitOpensLegionArmory = (desc: string | null | undefined): boolean => traitPicksLegion(desc) && /from this Legion's armory/i.test(desc ?? '');

/** "Up to six Infantry units (not characters) gain ...": a Trait only the units that take it pay for, and how many may. */
export function traitTakenByUpTo(desc: string | null | undefined): number | null {
  const n = desc?.match(/^Up to (\w+) .*?\bunits\b/)?.[1];
  return n ? { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }[n.toLowerCase()] ?? (Number(n) || null) : null;
}

/** What the Trait gives this unit. `choice` is the Legion picked for a Trait that asks for one; `codex` finds the text of an ability another datasheet prints. */
export function traitTextEffects(name: string, desc: string, unit: Unit, choice?: string, codex?: Pick<FactionData, 'units'>): TraitEffect[] {
  const lines = traitLines(name, desc).filter(l => !l.army && l.reaches(unit));
  const own = new Set(lines.filter(l => l.oneUnit).flatMap(l => l.effects.map(baseName)));
  const out: TraitEffect[] = [], texts: string[] = [];
  for (const l of lines) {
    if (!l.effects.length) { texts.push(choice ? l.text.replace(/\bunits with that Legion keyword\b/, `<${choice}> units`) : l.text); continue; }
    for (const e of l.effects) {
      if (!l.oneUnit && own.has(baseName(e))) continue;
      if (e.type === 'psyker' || e.type === 'veteran_ability') texts.push(l.text);
      out.push(e.type === 'unit_ability' ? { ...e, desc: printedElsewhere(e.name, unit, codex) } : e);
    }
  }
  if (texts.length) out.push({ type: 'unit_ability', name, desc: texts.join(' '), applies_to: 'all' });
  return out;
}

const baseName = (e: TraitEffect) => 'name' in e ? e.name.replace(/\(.*$/, '').toLowerCase() : e.type;

/** The text of an ability that has one on another datasheet of the book ("Heart of the Legion (See Legion Tactical Squad)"); undefined for a Core Rules ability. */
function printedElsewhere(name: string, unit: Unit, codex: Pick<FactionData, 'units'> | undefined): string | undefined {
  for (const u of Object.values(codex?.units ?? {})) {
    if (u === unit) continue;
    const line = (u.abilities ?? []).find(a => a.startsWith(`${name}:`));
    if (line) return line.slice(name.length + 1).trim();
  }
  return undefined;
}
