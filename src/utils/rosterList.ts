/** How the player's own saved armies are shown: filtered, sorted and put in their folders. */
import { factionLabel } from './factionLabel';

export type RosterSort = 'newest' | 'name' | 'points' | 'faction';
export const ROSTER_SORTS: RosterSort[] = ['newest', 'name', 'points', 'faction'];

export interface ListedRoster { name: string; updated_at: string; total_pts?: number | null; faction_label?: string | null; folder?: string | null }
export interface RosterFilter { text: string; faction: string; sort: RosterSort }
/** `folder` null = the lists that are in none. */
export interface RosterGroup<T> { folder: string | null; rosters: T[] }

/** Through factionLabel(): old rows hold the loader key, and both must be one choice of the filter. */
export const rosterFaction = (r: ListedRoster): string => factionLabel(r.faction_label);

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
const newest = (a: ListedRoster, b: ListedRoster) => Date.parse(b.updated_at) - Date.parse(a.updated_at);
const ORDER: Record<RosterSort, (a: ListedRoster, b: ListedRoster) => number> = {
  newest,
  name: (a, b) => byName(a.name, b.name),
  points: (a, b) => (b.total_pts ?? 0) - (a.total_pts ?? 0),
  faction: (a, b) => byName(rosterFaction(a), rosterFaction(b)),
};

export const rosterFactions = (rosters: ListedRoster[]): string[] => [...new Set(rosters.map(rosterFaction).filter(Boolean))].sort(byName);
export const rosterFolders = (rosters: ListedRoster[]): string[] => [...new Set(rosters.map(r => r.folder).filter((f): f is string => !!f))].sort(byName);

/** The folders by name, then the lists in none. A folder the filter leaves empty is not shown. */
export function groupRosters<T extends ListedRoster>(rosters: T[], { text, faction, sort }: RosterFilter): RosterGroup<T>[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rosters
    .filter(r => (!faction || rosterFaction(r) === faction)
      && words.every(w => `${r.name} ${rosterFaction(r)} ${r.folder ?? ''}`.toLowerCase().includes(w)))
    .sort((a, b) => ORDER[sort](a, b) || newest(a, b));
  return [...rosterFolders(shown), null].map(folder => ({ folder, rosters: shown.filter(r => (r.folder || null) === folder) })).filter(g => g.rosters.length);
}

const VIEW_KEY = 'custom40k-my-armies';
/** What this browser remembers of the list: the order and the folders left closed. */
export interface RosterView { sort: RosterSort; closed: string[] }
export function loadRosterView(): RosterView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}');
    return { sort: ROSTER_SORTS.includes(v.sort) ? v.sort : 'newest', closed: Array.isArray(v.closed) ? v.closed.map(String) : [] };
  } catch { return { sort: 'newest', closed: [] }; }
}
export function saveRosterView(view: RosterView): void {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* storage full or refused: only this visit remembers it */ }
}
