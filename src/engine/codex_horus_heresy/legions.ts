import type { ArmyState, RosterEntry } from '../../types/army';
import type { FactionData, Legacy, Unit } from '../../types/data';
import { getArchetypeRule } from '../archetypes';

/**
 * The two rules of the Horus Heresy Index that decide which units may stand together, LEGION and ALLEGIANCE. The catalogue (what is offered), the
 * army check (what is wrong) and the unit card (which keywords a unit has) all ask here, for the main army, for an allied detachment and for the
 * book taken as a supplement of Space Marines or Chaos Space Marines.
 *
 *   Legion      "Each legacy (except Legacy of the Sundered) confers a Legion Keyword. An army detachment without a legacy may choose one. A unit may
 *               not be chosen which already possesses a Legion keyword which does not match the rest of the army detachment."
 *   Allegiance  "<Traitor> and <Loyalist> keywords are mutually exclusive" · any such unit makes the army a Traitor / Loyalist army · with none it may be
 *               either · with the Chaos Space Marines codex no <Loyalist>, with the Space Marines codex no <Traitor>, with the Adeptus Mechanicus
 *               codex <Traitor> only under "Dark Mechanicum" and then no <Loyalist>.
 */
export type Allegiance = 'Traitor' | 'Loyalist';
export const ALLEGIANCES: Allegiance[] = ['Traitor', 'Loyalist'];

/** Where the army keeps the Legion and the Allegiance it picks: sub-choices of the army, so they travel with every save, export and cloud save. */
export const HH_LEGION_CHOICE_KEY = '__hh_legion__';
export const HH_ALLEGIANCE_CHOICE_KEY = '__hh_allegiance__';

type Book = Pick<FactionData, 'legacies'> | null | undefined;
type Choices = Pick<ArmyState, 'archetype' | 'legacy' | 'legacy2' | 'legacy3' | 'traitSubChoices'>;

export const isHeresyBook = (faction: string | null | undefined): boolean => !!faction?.startsWith('Horus Heresy:');

/** The name a Legion keyword and a Legacy's Legion share: lower case, no apostrophe, no trailing "Legion" ("<Night Lords Legion>" and "Night Lords", "Alpha Legion" and "Alpha"). */
export function hhLegionKey(name: string): string {
  return name.toLowerCase().replace(/[’']/g, '').replace(/\s+legion$/, '').trim();
}

/** The Legion a Legacy confers, as the keyword writes it ("Dark Angels Legion"); null for one that confers none (Legacy of the Sundered) or that opens no Armory. */
function legionOf(l: Legacy | undefined): string | null {
  if (!l?.armory_key || l.requires_archetype || !/ Legion\b[^.\n]* Army Trait/.test(l.desc ?? '')) return null;
  return / Legion$/.test(l.armory_key) ? l.armory_key : `${l.armory_key} Legion`;
}

/** Every Legion of a book: key -> keyword. Empty for a book without them (Mechanicum, every codex outside the Horus Heresy). */
export function legionsOfBook(book: Book): Map<string, string> {
  return new Map((book?.legacies ?? []).map(legionOf).filter((l): l is string => !!l).map(l => [hhLegionKey(l), l]));
}

/** The keyword the Legacy of that name confers in this book, or null. */
export function legionOfLegacy(book: Book, legacy: string | null | undefined): string | null {
  return legionOf(book?.legacies?.find(l => l.name === legacy));
}

/** The Legions a datasheet belongs to by its own keywords. */
export function legionsOfUnit(unit: Pick<Unit, 'keywords'> | null | undefined, book: Book): string[] {
  const all = legionsOfBook(book);
  return (unit?.keywords ?? []).map(k => all.get(hhLegionKey(k))).filter((k): k is string => !!k);
}

/** The Allegiance keyword a unit has: its own, or one an Armory item it bought hands it ("The model also gains the <Traitor> keyword"). */
export function allegiancesOfUnit(unit: Pick<Unit, 'keywords'> | null | undefined, itemTexts: Array<string | undefined> = []): Allegiance[] {
  return ALLEGIANCES.filter(a => (unit?.keywords ?? []).includes(a) || itemTexts.some(d => new RegExp(`gains? the <${a}> keyword`, 'i').test(d ?? '')));
}

/** "All models gain <Loyalist>." (the Mechanicum's Servants of the Emperor / of the Warmaster). */
export function allegianceOfLegacy(book: Book, legacy: string | null | undefined): Allegiance | null {
  return (book?.legacies?.find(l => l.name === legacy)?.desc?.match(/All models gain <(Traitor|Loyalist)>/)?.[1] as Allegiance | undefined) ?? null;
}

/** Does the Legacy say "The army must choose an Allegiance"? (The Legacy of the Sundered says "may".) */
export function legacyAsksAllegiance(book: Book, legacy: string | null | undefined): boolean {
  return /must choose an Allegiance/i.test(book?.legacies?.find(l => l.name === legacy)?.desc ?? '');
}

/** The Legacies a detachment's units belong to: one, or each of those a Shattered Legions army has. */
function legaciesOf(c: Choices): string[] {
  const rule = getArchetypeRule(c.archetype ?? '');
  return [c.legacy, rule?.twoLegacies ? c.legacy2 : '', rule?.threeLegacies ? c.legacy3 : ''].filter((l): l is string => !!l);
}

export interface HeresyView {
  /** The Legions a unit may belong to; null while nothing decides it (no Legacy, none picked and no unit of a Legion yet). */
  legions: string[] | null;
  /** What decided `legions`. */
  from: 'legacy' | 'choice' | 'units' | 'archetype' | null;
  /** The army's Allegiance by its Legacy, by its units or by the player's pick, in that order. */
  allegiance: Allegiance | null;
  /** The keyword the host codex does not let in. */
  banned: Allegiance | null;
}

/** Units of a Horus Heresy book with the texts of the Armory items they bought. */
export interface HeresyUnit { name: string; unit: Unit; itemTexts?: Array<string | undefined> }

/** The codex a Horus Heresy detachment or supplement stands with, and the Allegiance that codex refuses. */
export function bannedAllegiance(host: string | null | undefined, hostArchetype?: string | null): Allegiance | null {
  if (host === 'Adeptus Mechanicus') return hostArchetype === 'Dark Mechanicum' ? 'Loyalist' : 'Traitor';
  return host === 'Chaos Space Marines' ? 'Loyalist' : host === 'Space Marines' ? 'Traitor' : null;
}

/**
 * What a detachment (or supplement) of this book lets in. `c` is its own Army Customisation: for a supplement of Space Marines or Chaos Space Marines pass
 * no Legacy, their Legacies are not Legacies of this book although two share a name (Legacy of the Night Haunter, Legacy of the Hydra).
 */
export function heresyView(book: Book, c: Choices, units: HeresyUnit[], host?: string | null, hostArchetype?: string | null): HeresyView {
  const rule = getArchetypeRule(c.archetype ?? '');
  const all = legionsOfBook(book);
  const own = legaciesOf(c).map(l => legionOfLegacy(book, l)).filter((l): l is string => !!l);
  const picked = all.get(hhLegionKey(c.traitSubChoices?.[HH_LEGION_CHOICE_KEY] ?? ''));
  const present = units.map(u => legionsOfUnit(u.unit, book)).filter(ls => ls.length);
  const shared = present.reduce<string[] | null>((common, ls) => common ? common.filter(l => ls.includes(l)) : ls, null);
  const [legions, from]: [string[] | null, HeresyView['from']] = rule?.noLegionUnits ? [[], 'archetype']
    : own.length ? [own, 'legacy'] : picked ? [[picked], 'choice'] : shared?.length ? [shared, 'units'] : [null, null];
  const implied = legaciesOf(c).map(l => allegianceOfLegacy(book, l)).find(Boolean)
    ?? units.flatMap(u => allegiancesOfUnit(u.unit, u.itemTexts))[0];
  const chosen = c.traitSubChoices?.[HH_ALLEGIANCE_CHOICE_KEY] as Allegiance | undefined;
  return { legions, from, allegiance: implied ?? (ALLEGIANCES.includes(chosen!) ? chosen! : null), banned: bannedAllegiance(host, hostArchetype) };
}

/** May this datasheet be added to a detachment seen like that? */
export function heresyAllows(unit: Unit, book: Book, v: HeresyView): boolean {
  const legions = legionsOfUnit(unit, book), side = allegiancesOfUnit(unit);
  if (legions.length && v.legions && !legions.some(l => v.legions!.includes(l))) return false;
  if (v.banned && side.includes(v.banned)) return false;
  return !v.allegiance || side.every(a => a === v.allegiance);
}

/** What is wrong with the units a detachment has, one sentence each. (Draft book, shown to admins and Servitors only: English.) */
export function heresyProblems(book: Book, c: Choices, units: HeresyUnit[], host?: string | null, hostArchetype?: string | null): string[] {
  const out: string[] = [];
  const v = heresyView(book, c, units, host, hostArchetype);
  const angled = (ls: string[]) => ls.map(l => `<${l}>`).join(' / ');
  const withLegion = units.map(u => ({ ...u, legions: legionsOfUnit(u.unit, book) })).filter(u => u.legions.length);
  if (v.from === 'archetype') for (const u of withLegion) out.push(`${u.name} is a special unit of the ${angled(u.legions)}: ${c.archetype} have no access to the special units of any Legion.`);
  else if (v.from === 'legacy' || v.from === 'choice') {
    for (const u of withLegion) if (!u.legions.some(l => v.legions!.includes(l))) out.push(`${u.name} has the ${angled(u.legions)} keyword, which does not match the Legion of the army (${angled(v.legions!)}).`);
  } else if (withLegion.length > 1 && !v.legions) {
    out.push(`Units of different Legions in one army: ${withLegion.map(u => `${u.name} (${angled(u.legions)})`).join(', ')}. A unit may not be chosen whose Legion keyword does not match the rest of the army.`);
  }
  const of = (a: Allegiance) => units.filter(u => allegiancesOfUnit(u.unit, u.itemTexts).includes(a)).map(u => u.name);
  const traitor = of('Traitor'), loyal = of('Loyalist');
  if (traitor.length && loyal.length) out.push(`An army may contain units with <Traitor> or <Loyalist>, not both: ${traitor.join(', ')} (Traitor) and ${loyal.join(', ')} (Loyalist).`);
  if (v.banned) for (const name of v.banned === 'Traitor' ? traitor : loyal) out.push(`${name} has the <${v.banned}> keyword: with the ${host} codex only units without it may be taken.`);
  const chosen = c.traitSubChoices?.[HH_ALLEGIANCE_CHOICE_KEY];
  const all = legaciesOf(c).find(l => v.banned && allegianceOfLegacy(book, l) === v.banned);
  if (all) out.push(`${all} gives every model the <${v.banned}> keyword: with the ${host} codex only units without it may be taken.`);
  else if (v.banned && chosen === v.banned) out.push(`With the ${host} codex the army cannot be a ${v.banned} army.`);
  if (chosen && v.allegiance && v.allegiance !== chosen) out.push(`The army is chosen as a ${chosen} army, but ${(chosen === 'Traitor' ? loyal : traitor).join(', ') || c.legacy} make it a ${v.allegiance} army.`);
  if (!v.allegiance && legaciesOf(c).some(l => legacyAsksAllegiance(book, l))) out.push(`${legaciesOf(c).find(l => legacyAsksAllegiance(book, l))}: the army must choose an Allegiance, <Traitor> or <Loyalist>.`);
  return out;
}

/** The keywords a unit gains from its army: the Legion of its Legacy (or the one picked without a Legacy) and the Allegiance a Legacy gives to all models. */
export function conferredKeywords(book: Book, unit: Pick<Unit, 'keywords'>, unitLegacy: string, c: Choices): string[] {
  if (legionsOfUnit(unit, book).length === 0) {
    const picked = !unitLegacy ? legionsOfBook(book).get(hhLegionKey(c.traitSubChoices?.[HH_LEGION_CHOICE_KEY] ?? '')) : null;
    const legion = legionOfLegacy(book, unitLegacy) ?? picked;
    if (legion && !getArchetypeRule(c.archetype ?? '')?.noLegionUnits) return [legion, allegianceOfLegacy(book, unitLegacy)].filter((k): k is string => !!k);
  }
  return [allegianceOfLegacy(book, unitLegacy)].filter((k): k is Allegiance => !!k && !(unit.keywords ?? []).includes(k));
}

/** The roster entries of a detachment as this module reads them. */
export function heresyUnits(entries: RosterEntry[], unitOf: (e: RosterEntry) => Unit | undefined | null, textsOf: (e: RosterEntry) => Array<string | undefined>): HeresyUnit[] {
  return entries.map(e => ({ name: e.unitName, unit: unitOf(e)!, itemTexts: textsOf(e) })).filter(u => !!u.unit);
}
