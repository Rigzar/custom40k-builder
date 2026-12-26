import { CHANGELOG, versionLabel } from '../data/changelog';
import { isAlphaFaction, CATEGORIES } from '../data/factionCatalog';

/**
 * What a crash screen sends to the bug report endpoint (which opens a PUBLIC GitHub issue): the error, where it happened, the app version and
 * the open list, so the crash can be reproduced instead of guessed. Never the army's name, the player's account or a contact.
 *
 * A list from a draft book (admins and Servitors only) sends the error alone: those books are not named in public.
 */
export const ARMY_STORAGE_KEY = 'custom40k-army';
const MAX_LIST = 30_000;   // GitHub refuses a body over 65,536 characters

/** The open list exactly as the browser holds it (the store keeps it in sessionStorage), for the "keep a copy" button and the report. Null when there is none or it is unreadable. */
export function readStoredArmy(): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(ARMY_STORAGE_KEY);
    const state = raw ? JSON.parse(raw)?.state : null;
    return state && typeof state === 'object' ? state : null;
  } catch { return null; }
}

/** The fields importRoster reads, so the block in the issue can be pasted into Import. The army's name is left out. */
const LIST_FIELDS = ['faction', 'engagement', 'pointLimit', 'hqMark', 'archetype', 'legacy', 'legacy2', 'legacy3', 'traitPool', 'traitSubChoices',
  'campaignTraitBonus', 'army', 'alliedFaction', 'alliedArchetype', 'alliedLegacy', 'alliedLegacy2', 'alliedLegacy3', 'alliedTraitPool', 'alliedHqMark'];

/** A line of text that cannot close the code block it sits in or ping anybody. */
const plain = (s: string) => s.replace(/[`@]/g, '');
const block = (s: string) => '```\n' + plain(s) + '\n```';
const lines = (s: string | null | undefined, n: number) => (s ?? '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, n).join('\n');

/**
 * The store keeps the main faction by NAME and the others by key. A name that is not a published book counts as a draft: a draft's data file
 * may carry a different name from the catalogue's, and the mistake to avoid is naming it in public.
 */
const letters = (v: string) => v.toLowerCase().replace(/[^a-z]/g, '');
const PUBLISHED = new Set(CATEGORIES.flatMap(c => c.factions.filter(f => !f.alpha).flatMap(f => [letters(f.key), letters(f.name)])));

export function isDraftList(state: Record<string, unknown> | null): boolean {
  if (!state) return false;
  if (typeof state.faction === 'string' && state.faction && !PUBLISHED.has(letters(state.faction))) return true;
  const keys = [state.alliedFaction, ...((state.army as { factionSource?: string; nestedFaction?: string }[] | undefined) ?? []).flatMap(e => [e?.factionSource, e?.nestedFaction])];
  return keys.some(k => typeof k === 'string' && isAlphaFaction(k));
}

export interface CrashReport { what: string; expected: string; faction: string; crash: true }

export function buildCrashReport(error: Error, componentStack: string | null | undefined, label: string, state = readStoredArmy()): CrashReport {
  const draft = isDraftList(state);
  const list: Record<string, unknown> = {};
  if (state && !draft) for (const k of LIST_FIELDS) if (state[k] !== undefined && state[k] !== '' && state[k] !== null) list[k] = state[k];
  // A custom name typed on a unit is the player's own text, like the army's name.
  if (Array.isArray(list.army)) list.army = (list.army as Record<string, unknown>[]).map(e => { const { customName: _c, ...rest } = e ?? {}; return rest; });
  const json = Object.keys(list).length ? JSON.stringify(list) : '';
  const what = [
    `Crash in ${draft ? 'a view' : plain(label)}: ${plain(error.message).slice(0, 200)}`,
    '',
    `App version ${versionLabel(CHANGELOG[0]?.version)}`,
    '',
    block(lines(error.stack, 10) || String(error)),
    ...(componentStack ? ['', 'Component stack', block(lines(componentStack, 10))] : []),
    ...(json ? ['', json.length <= MAX_LIST ? 'List (paste it into Import)' : 'List (too long, units only)',
      block(json.length <= MAX_LIST ? json : (list.army as { unitName?: string }[]).map(e => e.unitName).join(', ').slice(0, MAX_LIST))] : []),
  ].join('\n');
  return { crash: true, what, expected: 'The view opens.', faction: !draft && typeof state?.faction === 'string' ? state.faction : '(not provided)' };
}

const sent = new Set<string>();
/** Sends it once: a second press for the same error in the same visit does not open another issue. */
export async function sendCrashReport(report: CrashReport): Promise<boolean> {
  const key = report.what.split('\n')[0];
  if (sent.has(key)) return true;
  try {
    const res = await fetch('/api/bug-report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report) });
    if (res.ok) sent.add(key);
    return res.ok;
  } catch { return false; }
}
