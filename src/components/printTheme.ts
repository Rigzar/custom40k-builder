/**
 * Colours, fonts, symbols and text helpers of the printed sheets.
 * Split out of PrintView.tsx without changing a line of logic.
 */
import type { RosterEntry } from '../types/army';
import type { Unit, Weapon, ArmoryItem, FactionData } from '../types/data';
import { getActiveVariant, getPromotedModel } from '../engine/points';
import { getArmySymbolUrl } from '../utils/getArmySymbolUrl';
import { nm } from '../utils/localName';
import type { ChaosMark } from '../types/keywords';


/**
 * A printed weapon row. `isProfileHeader` marks the name-only line that introduces a multi-profile
 * weapon ("Plasma pistol", then "— Standard" / "— Overcharged" beneath it). It carries no stats by
 * design, which is exactly what `WeaponRow`'s empty-row guard used to throw away — so the weapon
 * printed as two anonymous modes with its name nowhere on the card (GitHub #77).
 */
export type PrintWeapon = Weapon & { isProfileHeader?: boolean };

// ── Faction symbol map (CSS-only design — no background images) ───────────────
const FACTION_SYMBOL: Record<string, string> = {
  'Chaos Space Marines':        '/faction-symbols/chaos-space-marines.svg',
  'Chaos Daemons':              '/faction-symbols/chaos-daemons.svg',
  'Space Marines':              '/faction-symbols/space-marines.svg',
  'Imperial Guard':             '/faction-symbols/imperial-guard.svg',
  'Grey Knights':               '/faction-symbols/grey-knights.svg',
  'Inquisition':                '/faction-symbols/inquisition.svg',
  'Imperial Navy':              '/faction-symbols/imperial-navy.svg',
  'Assassins':                  '/faction-symbols/assassins.svg',
  'Horus Heresy Legiones Astartes': '/faction-symbols/horus-heresy.svg',
  'Horus Heresy Forces of the Machine God': '/faction-symbols/horus-heresy.svg',
  'Adeptus Mechanicus':         '/faction-symbols/adeptus-mechanicus.svg',
  'Adeptus Custodes':           '/faction-symbols/adeptus-custodes.svg',
  'Adeptus Sororitas':          '/faction-symbols/adeptus-sororitas.svg',
  'Dark Eldar':                 '/faction-symbols/dark-eldar.svg',
  'Eldar':                      '/faction-symbols/eldar.svg',
  'Harlequins':                 '/faction-symbols/harlequins.svg',
  'Tau Empire':                 '/faction-symbols/tau-empire.svg',
  'Necrons':                    '/faction-symbols/necrons.svg',
  'Orks':                       '/faction-symbols/orks.svg',
  'Tyranids':                   '/faction-symbols/tyranids.svg',
  'Genestealer Cults':          '/faction-symbols/genestealer-cults.svg',
  'Leagues of Votann':          '/faction-symbols/leagues-of-votann.svg',
  'Escalation':                 '/faction-symbols/escalation.svg',
  'Knight Households':          '/faction-symbols/knight-households.svg',
  'Horus Heresy: Legiones Astartes':'/faction-symbols/horus-heresy.svg',
};

export function getCardSymbol(faction: string, archetype: string | null, legacy: string | null, legacy2: string | null): string {
  return getArmySymbolUrl(faction, archetype, legacy, legacy2) ?? FACTION_SYMBOL[faction] ?? '';
}

const MARK_COLOR: Record<string, string> = {
  Khorne: '#883531', Nurgle: '#5c672b', Slaanesh: '#634c74',
  Tzeentch: '#015d68', Undivided: '#3a3a3a',
};
const DEFAULT_COLOR = '#4a3a10';

// Per-faction accent color for print cards, so each faction's printed sheet reads as its
// own "seal" instead of every non-CSM/CD army sharing the same flat DEFAULT_COLOR brown.
// CSM/CD keep their Mark-based color (more granular than faction-level); these are only the
// fallback for Undivided CSM/CD and the base color for every other faction.
const FACTION_COLOR: Record<string, string> = {
  'Chaos Space Marines':        '#6b1f1f',
  'Chaos Daemons':              '#5c3a73',
  'Space Marines':               '#1f4a73',
  'Imperial Guard':              '#4a5c2e',
  'Grey Knights':                '#5c6b73',
  'Inquisition':                 '#5c1f1f',
  'Imperial Navy':               '#1f3a5c',
  'Assassins':                   '#2e2e33',
  'Horus Heresy Legiones Astartes':  '#73631f',
  'Horus Heresy Forces of the Machine God':  '#73631f',
  'Adeptus Mechanicus':          '#73431f',
  'Adeptus Custodes':            '#a8821f',
  'Adeptus Sororitas':           '#731f2e',
  'Dark Eldar':                  '#3a1f5c',
  'Eldar':                       '#1f5c73',
  'Harlequins':                  '#73215c',
  'Tau Empire':                  '#1f7373',
  'Necrons':                     '#2e5c2e',
  'Orks':                        '#3e5c1f',
  'Tyranids':                    '#4a1f4a',
  'Genestealer Cults':           '#5c2e3a',
  'Leagues of Votann':           '#8a5a1f',
  'Escalation':                  '#4a4a4a',
};
export function getThemeColor(faction: string, mark: ChaosMark | null): string {
  if (mark) return MARK_COLOR[mark] ?? DEFAULT_COLOR;
  return FACTION_COLOR[faction] ?? DEFAULT_COLOR;
}

export const MARK_ICON: Record<string, string> = {
  Khorne:   '/mark-icons/khorne.svg',
  Nurgle:   '/mark-icons/nurgle.svg',
  Slaanesh: '/mark-icons/slaanesh.svg',
  Tzeentch: '/mark-icons/tzeentch.svg',
};

export const STAT_KEYS_INF = ['M','WS','BS','S','T','W','I','A','LD','SV'] as const;
// Vehicle armour lives under FRONT/SIDE/REAR in the data — the display used FR/SI/RE keys, so the
// lookup `stats['FR']` always missed and vehicle armour printed blank. Use the real keys and shorten
// only the visible label.
export const STAT_KEYS_VEH = ['M','BS','S','FRONT','SIDE','REAR','I','A','HP'] as const;
export const STAT_LABEL: Record<string, string> = { FRONT: 'FR', SIDE: 'SI', REAR: 'RE' };

// The Mark stat table moved to lib/markMods.ts — one copy of the codex's own wording.

const WEAPON_KEYWORDS_8TH = [
  'rapid fire', 'snap fire', 'entropic strike', 'instant death', 'soul blaze',
  'gets hot!', 'armourbane', 'fleshbane', 'ordnance', 'template', 'grenade',
  'barrage', 'salvo', 'assault', 'poisoned', 'concussive', 'haywire',
  'pinning', 'rending', 'scatter', 'corrosive', 'sniper', 'sunder',
  'heavy', 'blast', 'lance', 'melta', 'flame', 'shred', 'blind', 'pistol',
];
const RULE_WORD = new RegExp(`\\b(${WEAPON_KEYWORDS_8TH.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
/** The text cut at the rule names a printed card sets in bold. Pieces of text, never HTML: a shared list is written by somebody else. */
export function ruleParts(text: string): { text: string; rule: boolean }[] {
  return text.split(RULE_WORD).map((part, i) => ({ text: part, rule: i % 2 === 1 })).filter(p => p.text);
}

export const NON_RULE_TOKENS = new Set([
  'overcharged', 'standard', 'super-charged', 'supercharged',
]);

/**
 * `hostData`: a Horus Heresy/Legio Titanicus item's Armoury also includes the host codex's own
 * General armory (Chaos Space Marines'/Space Marines'/Adeptus Mechanicus') — ArmoryModal shows it
 * as its own separate "GENERAL" tab rather than merging it into the supplement's data (see
 * armorySource.ts's withParentArmory doc comment, 2026-08-26), so an item bought from that tab is
 * not in `data` at all when `data` is the supplement/ally's own FactionData. Callers pass the
 * primary FactionData here as a fallback whenever `data` might be a supplement/ally's own.
 */
export function findArmoryItem(
  data: FactionData, name: string, hostData?: FactionData, forVehicle?: boolean,
): ArmoryItem | undefined {
  const sources = [
    data.armory_general,
    ...Object.values(data.armory_marks ?? {}),
    ...Object.values(data.armory_legions ?? {}),
    // The foreign armory an archetype grants (Traitor Guard -> the Chaos Space Marines Armory and its Mark armories) and the
    // ones an army may borrow from: searched last, like the resolver does, so a same-named item in the army's own codex wins.
    ...(data.archetype_armory ? [data.archetype_armory.general, ...Object.values(data.archetype_armory.marks ?? {})] : []),
    ...Object.values(data.borrowable_armories ?? {}),
  ].filter((a): a is NonNullable<typeof a> => !!a);
  for (const arm of sources)
    for (const sec of ['weapons', 'equipment', 'daemon_weapons'] as const) {
      // Same name twice in one section is always a creature/vehicle pair (18 in the game, two
      // with different rules — Eldar "Spirit stones", Imperial Guard "Vox"), so hand the buyer
      // the one written for it rather than whichever comes first.
      const matches = ((arm[sec] as ArmoryItem[] | undefined) ?? []).filter(a => a.name === name);
      if (!matches.length) continue;
      if (matches.length === 1 || forVehicle === undefined) return matches[0];
      return matches.find(a => (a.category === 'vehicle') === forVehicle) ?? matches[0];
    }
  return hostData && hostData !== data ? findArmoryItem(hostData, name, undefined, forVehicle) : undefined;
}

// ── Design tokens (pure CSS — no external images) ─────────────────────────────
export const HDR_BG    = '#0f0e0d';   // card header background
export const PARCHMENT = '#f7f3ec';   // body warm-white
export const PARCH_ALT = '#ece7db';   // alternating weapon rows
export const CONDUIT   = "'ConduitITCStd', 'Arial Narrow', Arial, sans-serif";

// ── Model count helper ────────────────────────────────────────────────────────
// A promotion (variant_models, e.g. Palatine → Canoness, or Lootas → up to 3 Spannas) can consume
// the WHOLE unit (single-model Characters) or only SOME of it (a squad where a handful of models
// are promoted, the rest staying base) — computed the exact same way resolver.ts's own
// `modelsToShow`/`modelCounts` does (via the same `getActiveVariant`/`getPromotedModel` helpers),
// so this compact line never claims more models were promoted than actually were.
export function buildModelCountLabel(item: RosterEntry, u: Unit): string {
  const models = u.models.filter(m => m.max > 0);
  const active = getActiveVariant(item, u);
  if (active) {
    const promoted = getPromotedModel(u, active);
    const rawCount = item.modelSizes?.[promoted.name] ?? item.size;
    const baseCount = Math.max(rawCount, promoted.min) - active.count;
    const parts: string[] = [];
    if (baseCount > 0) parts.push(`${baseCount} × ${nm(promoted.name)}`);
    parts.push(`${active.count} × ${nm(active.variant.name)}`);
    for (const m of models) {
      if (m === promoted || m.min === 0) continue;
      parts.push(`${m.min} × ${nm(m.name)}`);
    }
    return parts.join(' + ');
  }
  if (models.length === 0) return '';
  if (models.length === 1) return `${item.size} × ${nm(models[0].name)}`;
  const fixed = models.slice(1);
  const fixedCount = fixed.reduce((s, m) => s + m.min, 0);
  const mainCount = item.size - fixedCount;
  const parts: string[] = [];
  if (mainCount > 0) parts.push(`${mainCount} × ${nm(models[0].name)}`);
  for (const m of fixed) {
    if (m.min > 0) parts.push(`${m.min} × ${nm(m.name)}`);
  }
  return parts.join(' + ');
}
