import type { TranslationKey } from '../i18n';

/**
 * The faction catalogue — the list of playable factions, their category, their review status and
 * the codex document version each one was audited against.
 *
 * This used to live inside `LandingPage.tsx`, which meant the admin panel had to import a UI
 * component to read data. It is plain data used by three unrelated screens (the Faction step, the
 * admin availability/codex-version editors, and the public settings merge), so it lives here.
 */

export type FactionStatus = 'complete' | 'testing' | 'inreview' | 'unreviewed';

export interface FactionDef {
  key: string;
  name: string;
  available: boolean;
  status: FactionStatus;
  /** Codex document version (from the faction's canonical .ods title), shown on the button. */
  version?: string;
  /**
   * Alpha faction: invisible to everybody except admins and Servitors (alpha testers). Not greyed out, not listed, not
   * selectable by link or by a saved list: for anyone else it does not exist. See `visibleCategories` and `isAlphaFaction`.
   */
  alpha?: boolean;
}

export interface FactionCategory {
  name: string;
  icon: string;
  /** Category label colour on the DARK theme: a pale tint, made to sit on a near-black page. */
  pillFg: string;
  /**
   * The same label on the LIGHT theme. Not derivable from `pillFg` — those tints measure 2.0-2.8:1
   * on white, which is why the category headings washed out there. Same hue, enough depth to read.
   */
  pillFgLight: string;
  dividerColor: string;
  factions: FactionDef[];
}

export const STATUS_DOT: Record<FactionStatus, string> = {
  complete:   'bg-green-500',
  testing:    'bg-amber-400',
  inreview:   'bg-orange-500',
  unreviewed: 'bg-red-500',
};

export const STATUS_I18N_KEY: Record<FactionStatus, TranslationKey> = {
  complete:   'fullyReviewed',
  testing:    'needsTesting',
  inreview:   'inReview',
  unreviewed: 'notReviewed',
};

export const CATEGORIES: FactionCategory[] = [
  {
    name: 'Chaos',
    icon: '/category-icons/chaos.svg',
    pillFg: '#cc8888', pillFgLight: '#8a3236', dividerColor: '#3a1a1a',
    factions: [
      { key: 'chaos_space_marines', name: 'Chaos Space Marines', available: true, status: 'complete', version: '1.13' },
      { key: 'chaos_daemons',       name: 'Chaos Daemons',       available: true, status: 'complete', version: '1.4' },
    ],
  },
  {
    name: 'Imperium',
    icon: '/category-icons/imperium.svg',
    pillFg: '#c8b56a', pillFgLight: '#6b5a17', dividerColor: '#3a3520',
    factions: [
      { key: 'space_marines',      name: 'Space Marines',      available: true, status: 'complete', version: '1.22' },
      { key: 'imperial_guard',     name: 'Imperial Guard',     available: true, status: 'complete', version: '1.19' },
      { key: 'adeptus_mechanicus', name: 'Adeptus Mechanicus', available: true, status: 'complete', version: '1.8' },
      { key: 'adeptus_custodes',   name: 'Adeptus Custodes',   available: true, status: 'complete', version: '1.10' },
      { key: 'adeptus_sororitas',  name: 'Adeptus Sororitas',  available: true, status: 'complete', version: '1.5' },
      { key: 'grey_knights',       name: 'Grey Knights',       available: true, status: 'complete', version: '1.5' },
      { key: 'inquisition',        name: 'Inquisition',        available: true, status: 'complete', version: '1.6' },
      { key: 'imperial_navy',      name: 'Imperial Navy',      available: true, status: 'complete', version: '1.3' },
      { key: 'knight_households',  name: 'Knight Households',  available: true, status: 'unreviewed', version: '1.2' },
    ],
  },
  {
    name: 'Xenos',
    icon: '/category-icons/xenos.svg',
    pillFg: '#6ab88a', pillFgLight: '#1d6944', dividerColor: '#1a3a28',
    factions: [
      { key: 'tau_empire',        name: 'Tau Empire',        available: true, status: 'complete', version: '1.11' },
      { key: 'necrons',           name: 'Necrons',           available: true, status: 'complete', version: '1.20' },
      { key: 'orks',              name: 'Orks',              available: true, status: 'complete', version: '1.10' },
      { key: 'eldar',             name: 'Eldar',             available: true, status: 'complete', version: '1.17' },
      { key: 'dark_eldar',        name: 'Dark Eldar',        available: true, status: 'complete', version: '1.11' },
      { key: 'genestealer_cults', name: 'Genestealer Cults', available: true, status: 'complete', version: '1.8' },
      { key: 'harlequins',        name: 'Harlequins',        available: true, status: 'complete', version: '1.7' },
      { key: 'leagues_of_votann', name: 'Leagues of Votann', available: true, status: 'complete', version: '1.9' },
      { key: 'tyranids',          name: 'Tyranids',          available: true, status: 'complete', version: '1.15' },
    ],
  },
  {
    name: 'Horus Heresy',
    icon: '/category-icons/imperium.svg',
    pillFg: '#c8b56a', pillFgLight: '#6b5a17', dividerColor: '#3a3520',
    factions: [
      { key: 'horus_heresy_loyal',   name: 'Horus Heresy: Legiones Astartes', available: true, status: 'unreviewed', version: '2.0 draft', alpha: true },
      { key: 'horus_heresy_mechanicum', name: 'Horus Heresy: Mechanicum (draft)', available: true, status: 'unreviewed', version: 'draft', alpha: true },
    ],
  },
];

/** True for a faction that only admins and Servitors may see. */
export function isAlphaFaction(key: string | null | undefined): boolean {
  return !!key && CATEGORIES.some(c => c.factions.some(f => f.key === key && f.alpha));
}

/**
 * May THIS player be offered this faction? The one question every list that is not built from `visibleCategories` has to ask: the
 * allied detachment picker and the "any other army's Armory" pool each kept a list of their own and showed the draft books to everybody.
 */
export function canSeeFaction(key: string, canSeeAlpha: boolean): boolean {
  return canSeeAlpha || !isAlphaFaction(key);
}

/**
 * The catalogue as THIS player may see it: alpha factions are removed (and a category left with none disappears with them) unless
 * the player is an admin or a Servitor. Every screen that lists factions goes through this, never through CATEGORIES directly.
 */
export function visibleCategories(canSeeAlpha: boolean): FactionCategory[] {
  if (canSeeAlpha) return CATEGORIES;
  return CATEGORIES
    .map(c => ({ ...c, factions: c.factions.filter(f => !f.alpha) }))
    .filter(c => c.factions.length > 0);
}

/** Flat {key,name,defaultAvailable} list of every faction — used by the admin availability toggles. */
export const ALL_FACTIONS: { key: string; name: string; defaultAvailable: boolean }[] =
  CATEGORIES.flatMap(c => c.factions.map(f => ({ key: f.key, name: f.name, defaultAvailable: f.available })));

/**
 * The versions compiled into this build — what the admin editor starts from and what the app
 * falls back to when the DB has nothing to say. Keeping the code defaults means a wiped or
 * unreachable settings row can never blank the badges.
 */
export const DEFAULT_CODEX_VERSIONS: Record<string, { version: string; status: FactionStatus }> =
  Object.fromEntries(CATEGORIES.flatMap(c => c.factions.map(f =>
    [f.key, { version: f.version ?? '1.00', status: f.status }])));

/**
 * The codex version to show: the admin setting only when it is NEWER than the one compiled into this build. The settings row
 * was saved once (Space Marines 1.6, Orks 1.4...) and kept overriding every newer sheet the code moved to (Rigzar 2026-11-16:
 * "las versiones en la app no estan actualizadas"). A non-numeric value ("2.0 draft") is compared by its leading number.
 */
export function newerCodexVersion(compiled: string | undefined, saved: string | undefined): string | undefined {
  if (!saved) return compiled;
  if (!compiled) return saved;
  const parts = (v: string) => (v.match(/\d+(?:\.\d+)*/)?.[0] ?? '0').split('.').map(Number);
  const a = parts(saved), b = parts(compiled);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0 ? saved : compiled;
  }
  return compiled;
}

export function getFactionName(key: string): string {
  for (const cat of CATEGORIES) {
    const f = cat.factions.find(f => f.key === key);
    if (f) return f.name;
  }
  return key;
}
