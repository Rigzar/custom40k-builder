/**
 * Icons and colours of the unit card.
 * Split out of UnitCard.tsx without changing a line of logic.
 */
import type { ChaosMark } from '../types/keywords';


// NOTE: marks shown per unit come from the unit's mark option_group choices[], not this array.
// This array is kept only for the Black Crusade champion display which needs all 4 god marks.

export const MARK_ICON: Record<ChaosMark, string> = {
  Khorne:    '/mark-icons/khorne.svg',
  Nurgle:    '/mark-icons/nurgle.svg',
  Slaanesh:  '/mark-icons/slaanesh.svg',
  Tzeentch:  '/mark-icons/tzeentch.svg',
  Undivided: '/mark-icons/undivided.svg',
};
export const MARK_STYLE: Record<ChaosMark, { idle: string; active: string; filter: string }> = {
  Khorne:    { idle: 'border-red-900    text-red-400/70',    active: 'border-red-600    bg-red-900/50    text-red-300',    filter: 'brightness(0) invert(1) sepia(1) saturate(8) hue-rotate(300deg)' },
  Nurgle:    { idle: 'border-green-900  text-green-400/70',  active: 'border-green-700  bg-green-900/50  text-green-300',  filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(80deg)' },
  Slaanesh:  { idle: 'border-purple-900 text-purple-400/70', active: 'border-purple-700 bg-purple-900/50 text-purple-300', filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(220deg)' },
  Tzeentch:  { idle: 'border-blue-900   text-blue-400/70',   active: 'border-blue-700   bg-blue-900/50   text-blue-300',   filter: 'brightness(0) invert(1) sepia(1) saturate(4) hue-rotate(180deg)' },
  Undivided: { idle: 'border-zinc-700   text-zinc-400/70',   active: 'border-amber-700  bg-amber-900/30  text-amber-300',  filter: 'brightness(0) invert(1) sepia(1) saturate(2) hue-rotate(-15deg)' },
};

export const STAT_ICONS: Partial<Record<string, string>> = {
  M:    '/stat-icons/move.svg',
  WS:   '/stat-icons/weapon-skill.svg',
  BS:   '/stat-icons/ballistic-skill.svg',
  S:    '/stat-icons/strength.svg',
  STR:  '/stat-icons/strength.svg',
  T:    '/stat-icons/toughness.svg',
  W:    '/stat-icons/wounds.svg',
  HP:   '/stat-icons/wounds.svg',
  A:    '/stat-icons/attacks.svg',
  LD:   '/stat-icons/leadership.svg',
  SV:   '/stat-icons/save.svg',
  I:    '/stat-icons/initiative.svg',
  AP:   '/stat-icons/armour-penetration.svg',
  D:    '/stat-icons/damage.svg',
  Range: '/stat-icons/range.svg',
};

export const WEAPON_TYPE_ICONS: Partial<Record<string, string>> = {
  'Rapid Fire': '/weapon-type-icons/rapid-fire.svg',
  Assault:      '/weapon-type-icons/assault.svg',
  Heavy:        '/weapon-type-icons/heavy.svg',
  Pistol:       '/weapon-type-icons/pistol.svg',
  Grenade:      '/weapon-type-icons/grenade.svg',
  Melee:        '/weapon-type-icons/melee.svg',
};

// Theme-resolved (see --icon-tint in index.css). These two cover ~30 icons between them:
// the stat header, the model rows and every weapon-table column.
export const STAT_ICON_FILTER = 'var(--icon-tint-gold)';
export const TYPE_ICON_FILTER  = 'var(--icon-tint)';

// The Mark stat table moved to lib/markMods.ts, so the unit card, the printed card and the
// battle view all read one copy of the codex's own wording (GH#128).

// applyDelta moved to lib/statPipeline.ts as applyStatDelta, so the unit card and the battle
// view round and floor stats the same way.
export const STAT_KEYS_INF = ['M','WS','BS','S','T','W','I','A','LD','SV'] as const;
export const STAT_KEYS_VEH = ['M','BS','S','FRONT','SIDE','REAR','I','A','HP'] as const;
