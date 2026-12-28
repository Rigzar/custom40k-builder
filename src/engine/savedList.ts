import type { ArmyState } from '../types/army';

/**
 * A SAVED LIST COMES FROM OUTSIDE: a file, a code, a shared link, somebody else's army. The app trusted its shape, so a list written by hand could
 * carry a sentence where a count goes (it was printed as it came, on the reader's screen) or replace the store's own functions. Everything that
 * enters goes through here: only the fields a list has, and every count a number. A normal list comes out as it went in.
 */
const TEXTS = ['armyName', 'faction', 'engagement', 'hqMark', 'alliedHqMark', 'archetype', 'legacy', 'legacy2', 'legacy3', 'campaignFaction',
  'alliedFaction', 'alliedArchetype', 'alliedLegacy', 'alliedLegacy2', 'alliedLegacy3'] as const satisfies readonly (keyof ArmyState)[];
const NUMBERS = ['pointLimit', 'campaignTraitBonus', 'campaignId'] as const satisfies readonly (keyof ArmyState)[];
const FLAGS = ['experimental', 'hideSkirmishInvalid'] as const;
const NAME_LISTS = ['traitPool', 'alliedTraitPool'] as const satisfies readonly (keyof ArmyState)[];
/** Every field of a list is named here: one added to ArmyState and forgotten would be lost each time a list is opened, so it does not compile. */
type Handled = (typeof TEXTS | typeof NUMBERS | typeof FLAGS | typeof NAME_LISTS)[number] | 'traitSubChoices' | 'army' | 'savedFormat' | 'host';
const _everyField: Exclude<keyof ArmyState, Handled> extends never ? true : never = true; void _everyField;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A count as the app writes them: a number, or the true/false old lists have. Text that is a number is read as one; anything else is no count. */
function count(v: unknown): number | boolean | null {
  if (typeof v === 'boolean') return v;
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function counts(v: unknown): Json {
  if (typeof v !== 'object' || v === null) return {};
  return Object.fromEntries(Object.entries(v).map(([k, n]) => [k, count(n)] as const).filter(([, n]) => n !== null));
}

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const rows = (v: unknown, named: string): Json[] => (Array.isArray(v) ? v.filter(isObject).filter(x => typeof x[named] === 'string') : []);
const priced = (row: Json): Json => ({ ...row, points: Number(count(row.points) ?? 0) });

function cleanEntry(e: Json): Json {
  const out: Json = { ...e, slot: typeof e.slot === 'string' ? e.slot : '' };
  for (const k of ['size', 'gueVesaLasgunSwaps', 'gueVesaHotshotSwaps']) if (e[k] !== undefined && e[k] !== null) out[k] = Number(count(e[k]) ?? (k === 'size' ? 1 : 0));
  if (e.modelSizes !== undefined && e.modelSizes !== null) out.modelSizes = counts(e.modelSizes);
  if (e.optionQty !== undefined) out.optionQty = Object.fromEntries(Object.entries(e.optionQty ?? {}).map(([g, q]) => [g, counts(q)]));
  if (e.armory !== undefined) out.armory = rows(e.armory, 'itemName').map(priced);
  if (e.traits !== undefined) out.traits = rows(e.traits, 'name').map(priced);
  if (isObject(e.optionTargetWeapon)) out.optionTargetWeapon = Object.fromEntries(Object.entries(e.optionTargetWeapon).filter(([, w]) => typeof w === 'string'));
  if (e.powers !== undefined) out.powers = rows(e.powers, 'powerName');
  for (const k of ['prayers', 'pacts', 'traitChoice', 'optInTraits', 'combatDrugs', 'freeVeterans']) if (e[k] !== undefined && e[k] !== null) out[k] = texts(e[k]);
  for (const k of ['customName', 'mark', 'subfaction', 'unitLegacy', 'leaderPick', 'legacyArmoryLock', 'joinedToUnit', 'platoonId', 'factionSource', 'nestedFaction']) {
    if (e[k] !== undefined && e[k] !== null && typeof e[k] !== 'string') delete out[k];
  }
  return out;
}

/** The fields of a list, and nothing else, out of whatever was opened. */
export function cleanSavedList(parsed: unknown): Json {
  if (!isObject(parsed)) return {};
  const out: Json = {};
  const take = (k: string, ok: (v: unknown) => boolean) => { const v = parsed[k]; if (v === null || (v !== undefined && ok(v))) out[k] = v; };
  for (const k of TEXTS) take(k, v => typeof v === 'string');
  if (!['skirmish', 'pitched', 'epic'].includes(out.engagement as string)) delete out.engagement;
  for (const k of NUMBERS) if (count(parsed[k]) !== null) out[k] = Number(count(parsed[k])); else if (parsed[k] === null) out[k] = null;
  for (const k of FLAGS) take(k, v => typeof v === 'boolean');
  for (const k of NAME_LISTS) if (Array.isArray(parsed[k])) out[k] = (parsed[k] as unknown[]).filter(x => x === null || typeof x === 'string');
  if (isObject(parsed.traitSubChoices)) out.traitSubChoices = Object.fromEntries(Object.entries(parsed.traitSubChoices).filter(([, c]) => typeof c === 'string'));
  if (Array.isArray(parsed.army)) out.army = parsed.army.filter(isObject).filter(e => typeof e.unitName === 'string').map(cleanEntry);
  return out;
}
