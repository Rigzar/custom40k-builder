import { isAlliedEntry } from '../types/army';
import { useState, useRef, useLayoutEffect, Fragment } from 'react';
import { createPortal } from 'react-dom';
import type { ReactElement } from 'react';
import type { RosterEntry } from '../types/army';
import type { Unit, Weapon, ArmoryItem, FactionData } from '../types/data';
import { getActiveVariant, getPromotedModel } from '../engine/points';
import { useLanguage, t as tFn } from '../i18n';
import { usePaperSize, PaperSizeCss, PaperSizeToggle } from './PaperSize';
import { useArmyStore } from '../store/army';
import { resolveUnit } from '../engine/points';
import { getArchetypeRule } from '../engine/archetypes';
import { SLOT_ORDER, engagementFor } from '../engine/engagements';
import { countsTowardOwnSlot } from '../engine/codex_imperial_guard/platoon';
import { slotLabel } from '../utils/slotLabel';
import { unitTypeLabel } from '../utils/unitTypeLabel';
import { engName } from '../utils/engagementText';
import { unitPowerSummary, collectPowerBook, powerBookIsEmpty, armyHasGeneralDisciplines } from '../utils/powerBook';
import { applyDelta, applyEquipDeltas } from '../utils/statMods';
import { downloadTtsExport } from '../utils/ttsExport';
import { SLOT_ICONS } from '../assets/slotIcons';
import { lookupRuleGeneric, lookupWeaponType, localiseAbility } from '../data/coreRules';
import { FACTION_INDEX_RULES } from '../data/factionIndexRules';
import { experimentalRulesFor } from '../data/experimentalRules';
import { lookupUnitType } from '../data/unitTypeRules';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { IG_INFANTRY_ORDERS, IG_VEHICLE_ORDERS, IG_LEGACY_ORDERS, type OfficerOrderEntry } from '../engine/codex_imperial_guard/special-abilities';
import { isWeaponTrait, extractWeaponGains, isGrantWeapon } from '../engine/equipMods';
import { wardSave, ownWardAbilities, markWardedCount } from '../lib/wardSave';
import { capStat } from '../lib/statPipeline';
import { resolveUnitProfile, removedAbilityNames, dropRemovedAbilities } from '../engine/resolver';
import { selectedAbilities, equipTargetsModel } from '../lib/battleProfile';
import { markStatMods } from '../lib/markMods';
import { getArmySymbolUrl } from '../utils/getArmySymbolUrl';
import { weaponBaseName, weaponMode, isModeRow, traitsFor } from '../utils/weaponName';
import { paginate } from '../utils/printPagination';
import { nm, rl, eqText } from '../utils/localName';
import { hhDisciplineLabel } from '../utils/hhDisciplineLabel';
import type { ChaosMark } from '../types/keywords';


/**
 * A printed weapon row. `isProfileHeader` marks the name-only line that introduces a multi-profile
 * weapon ("Plasma pistol", then "— Standard" / "— Overcharged" beneath it). It carries no stats by
 * design, which is exactly what `WeaponRow`'s empty-row guard used to throw away — so the weapon
 * printed as two anonymous modes with its name nowhere on the card (GitHub #77).
 */
type PrintWeapon = Weapon & { isProfileHeader?: boolean };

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
  'Horus Heresy: Loyal Legions':  '/faction-symbols/horus-heresy.svg',
  'Horus Heresy: Traitor Legions': '/faction-symbols/horus-heresy.svg',
};

function getCardSymbol(faction: string, archetype: string | null, legacy: string | null, legacy2: string | null): string {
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
function getThemeColor(faction: string, mark: ChaosMark | null): string {
  if (mark) return MARK_COLOR[mark] ?? DEFAULT_COLOR;
  return FACTION_COLOR[faction] ?? DEFAULT_COLOR;
}

const MARK_ICON: Record<string, string> = {
  Khorne:   '/mark-icons/khorne.svg',
  Nurgle:   '/mark-icons/nurgle.svg',
  Slaanesh: '/mark-icons/slaanesh.svg',
  Tzeentch: '/mark-icons/tzeentch.svg',
};

const STAT_KEYS_INF = ['M','WS','BS','S','T','W','I','A','LD','SV'] as const;
// Vehicle armour lives under FRONT/SIDE/REAR in the data — the display used FR/SI/RE keys, so the
// lookup `stats['FR']` always missed and vehicle armour printed blank. Use the real keys and shorten
// only the visible label.
const STAT_KEYS_VEH = ['M','BS','S','FRONT','SIDE','REAR','I','A','HP'] as const;
const STAT_LABEL: Record<string, string> = { FRONT: 'FR', SIDE: 'SI', REAR: 'RE' };

// The Mark stat table moved to lib/markMods.ts — one copy of the codex's own wording.

const WEAPON_KEYWORDS_8TH = [
  'rapid fire', 'snap fire', 'entropic strike', 'instant death', 'soul blaze',
  'gets hot!', 'armourbane', 'fleshbane', 'ordnance', 'template', 'grenade',
  'barrage', 'salvo', 'assault', 'poisoned', 'concussive', 'haywire',
  'pinning', 'rending', 'scatter', 'corrosive', 'sniper', 'sunder',
  'heavy', 'blast', 'lance', 'melta', 'flame', 'shred', 'blind', 'pistol',
];
function highlightRules(text: string): string {
  if (!text || text === '-') return text;
  let out = text;
  for (const kw of WEAPON_KEYWORDS_8TH) {
    const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`\\b${esc}\\b`, 'gi'),
      `<b style="color:var(--ac);text-transform:uppercase">${kw.toUpperCase()}</b>`,
    );
  }
  return out;
}

const NON_RULE_TOKENS = new Set([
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
function findArmoryItem(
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
const HDR_BG    = '#0f0e0d';   // card header background
const PARCHMENT = '#f7f3ec';   // body warm-white
const PARCH_ALT = '#ece7db';   // alternating weapon rows
const CONDUIT   = "'ConduitITCStd', 'Arial Narrow', Arial, sans-serif";

// ── FancyBox — octagonal stat block ──────────────────────────────────────────
function FancyBox({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <div style={{
      background: color, padding: 2, flexShrink: 0,
      clipPath: 'polygon(13% 0%, 100% 0%, 100% 87%, 87% 100%, 0% 100%, 0% 13%)',
    }}>
      <div style={{
        minWidth: '1.72rem', minHeight: '1.72rem',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: PARCHMENT,
        clipPath: 'polygon(11% 0%, 100% 0%, 100% 89%, 89% 100%, 0% 100%, 0% 11%)',
        fontSize: '.92em', fontWeight: 900, color: '#1a0a0a',
        fontFamily: CONDUIT, padding: '1px 0',
      }}>
        {children}
      </div>
    </div>
  );
}

// ── FancyShield — ward save ──────────────────────────────────────────
function FancyShield({ value, color }: { value: number; color: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginLeft: 6 }}>
      <span style={{ fontSize: '.51em', fontWeight: 800, color: 'rgba(255,255,255,.65)', marginBottom: 2, letterSpacing: '.06em', fontFamily: CONDUIT }}>INV</span>
      <div style={{
        background: color, padding: 2.5,
        clipPath: 'polygon(0% 0%, 100% 0%, 100% 62%, 50% 100%, 0% 62%)',
      }}>
        <div style={{
          minWidth: '2.1rem', minHeight: '2.25rem',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: PARCHMENT,
          clipPath: 'polygon(0% 0%, 100% 0%, 100% 62%, 50% 100%, 0% 62%)',
          fontSize: '1.02em', fontWeight: 900, color, fontFamily: CONDUIT,
        }}>
          {value}+
        </div>
      </div>
    </div>
  );
}

// ── Stat row ──────────────────────────────────────────────────────────────────
function StatRow({ keys, stats, mods, showLabels, modelLabel, color }: {
  keys: readonly string[];
  stats: Record<string, string>;
  /** Every Mark bonus this model gets — a character or Monstrous Creature gets two. */
  mods: { stat: string; delta: number }[];
  showLabels: boolean;
  modelLabel?: string;
  color: string;
}) {
  return (
    // Wrapping rather than scrolling. `flex-wrap` costs nothing where the row fits — on paper and
    // on a desktop it never triggers — and on a phone it puts the trailing stats on a second line
    // instead of behind a drag gesture nobody knows is there.
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, flexWrap: 'wrap' }}>
      {modelLabel && (
        <div style={{
          display: 'flex', alignItems: 'center',
          // FIXED width, not a minimum. Each model row is its own flex row, so a label that grew
          // to fit its text pushed that row's stat boxes right and they no longer lined up with
          // the row above or with the M/WS/BS headers -- reported from a Tactical Squad whose
          // 'Veteran Tactical Sergeant' row sat visibly offset from its 'Tactical Marine' row,
          // making it hard to read which number belonged to which stat. 848 model names exist,
          // 227 of them longer than 16 characters and the longest 31, so the label has to WRAP
          // rather than stretch; `alignItems: flex-end` on the row keeps the boxes on one line.
          width: 78, minWidth: 78, maxWidth: 78, paddingRight: 6, marginRight: 2,
          borderRight: '1px solid rgba(255,255,255,.18)',
          fontSize: '.58em', fontWeight: 700, color: 'rgba(255,255,255,.72)',
          lineHeight: 1.2, overflowWrap: 'break-word',
        }}>
          {modelLabel}
        </div>
      )}
      {keys.map((k) => {
        const raw = stats[k] ?? '-';
        const here = mods.filter(m => m.stat === k);
        const boosted = here.length > 0;
        // Capped at the Core Rules maximum for the stat: a +1 Leadership trait on a model
        // already printed at Ld 10 used to show Ld 11.
        const display = boosted
          ? capStat(k, here.reduce((v, m) => applyDelta(v, m.delta), raw)) + '*'
          : raw;
        return (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            {showLabels && (
              <span style={{ fontSize: '.52em', fontWeight: 800, color: 'rgba(255,255,255,.65)', marginBottom: 2, letterSpacing: '.05em', fontFamily: CONDUIT }}>
                {STAT_LABEL[k] ?? k}
              </span>
            )}
            <FancyBox color={boosted ? '#b44444' : color}>
              <span style={{ color: boosted ? '#6b1010' : '#1a0a0a' }}>{display}</span>
            </FancyBox>
          </div>
        );
      })}
    </div>
  );
}

// ── Weapon section header + rows ──────────────────────────────────────────────
function WeaponSection({ title, weapons, color, iconUrl }: {
  title: string; weapons: PrintWeapon[]; color: string; iconUrl: string;
}) {
  if (!weapons.length) return null;
  return (
    <>
      <tr>
        <td colSpan={5} style={{ padding: '4px 8px 2px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ display: 'inline-block', width: 7, height: 7, background: color, transform: 'rotate(45deg)', flexShrink: 0 }} />
            <img src={iconUrl} alt="" style={{ width: 10, height: 10, opacity: .6, verticalAlign: 'middle' }} />
            <span style={{ fontFamily: CONDUIT, fontSize: '.69em', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color }}>
              {title}
            </span>
          </span>
        </td>
      </tr>
      {weapons.map((w, i) => <WeaponRow key={i} weapon={w} shade={i % 2 === 1} color={color} />)}
    </>
  );
}

function WeaponRow({ weapon: w, shade, color }: { weapon: PrintWeapon; shade: boolean; color: string }) {
  const { language: lang } = useLanguage();
  // The name-only header of a multi-profile weapon has no stats on purpose — keep it, or the
  // weapon's own name never appears and the card shows two orphan "— Standard"/"— Overcharged"
  // lines (GitHub #77, Lieutenant with a Plasma pistol).
  if (!w.isProfileHeader && !w.range && !w.type && !w.s) return null;
  const typeTag = w.type && w.type !== '-'
    ? ` <span style="font-size:.7em;font-weight:700;color:${color};opacity:.75;text-transform:uppercase"> [${rl(w.type)}]</span>`
    : '';
  const hasAbilities = !!w.abilities && w.abilities !== '-';
  // Short keyword tags (Rending, Twin-linked...) read inline next to the name; longer merged
  // trait text (from option-group abilities) stays in its own row so it isn't cut off.
  const inlineAbilities = hasAbilities && w.abilities.length <= 45;
  const abilityTag = inlineAbilities
    ? ` <span style="font-size:.7em;font-weight:700;color:${color};opacity:.75;text-transform:uppercase"> [${rl(w.abilities)}]</span>`
    : '';
  const bg = shade ? PARCH_ALT : PARCHMENT;
  // A weapon bought from the Armory is tagged (the rules treat it apart from the datasheet's); a firing-mode row ("— Overcharged") is not,
  // its header line already carries the tag.
  const armoryTag = w.fromArmory && !w.name.startsWith('— ')
    ? ` <span style="font-size:.62em;font-weight:700;color:${color};border:1px solid ${color};opacity:.8;padding:0 3px;margin-left:3px;text-transform:uppercase;vertical-align:middle" title="${tFn(lang, 'armoryWeaponTip').replace(/"/g, '&quot;')}">${tFn(lang, 'armoryWeaponTag')}</span>`
    : '';
  return (
    <>
      <tr style={{ backgroundColor: bg }}>
        <td style={{ textAlign: 'left', padding: '2px 7px', fontSize: '.79em', color: '#111', borderLeft: `2px solid ${color}28` }}>
          <span dangerouslySetInnerHTML={{ __html: nm(w.name) + armoryTag + typeTag + abilityTag }} />
        </td>
        {[w.range ?? '-', w.s ?? '-', w.ap ?? '-', w.d ?? '-'].map((v, i) => (
          <td key={i} style={{ textAlign: 'center', padding: '2px 4px', fontSize: '.79em', color: '#444' }}>{v}</td>
        ))}
      </tr>
      {hasAbilities && !inlineAbilities && (
        <tr style={{ backgroundColor: bg }}>
          <td colSpan={5} style={{ padding: '0 7px 3px 22px', fontSize: '.71em', color: '#666', lineHeight: 1.4, fontStyle: 'italic' }}
            dangerouslySetInnerHTML={{ __html: highlightRules(w.abilities) }} />
        </tr>
      )}
    </>
  );
}

// ── Model count helper ────────────────────────────────────────────────────────
// A promotion (variant_models, e.g. Palatine → Canoness, or Lootas → up to 3 Spannas) can consume
// the WHOLE unit (single-model Characters) or only SOME of it (a squad where a handful of models
// are promoted, the rest staying base) — computed the exact same way resolver.ts's own
// `modelsToShow`/`modelCounts` does (via the same `getActiveVariant`/`getPromotedModel` helpers),
// so this compact line never claims more models were promoted than actually were.
function buildModelCountLabel(item: RosterEntry, u: Unit): string {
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

const pillBase: React.CSSProperties = {
  padding: '1px 8px', borderRadius: 2, fontSize: '.61em',
  fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
  display: 'inline-flex', alignItems: 'center', gap: 3, lineHeight: 1.7,
};

// ── Unit print card ───────────────────────────────────────────────────────────
function UnitPrintCard({ item, data, armoryData }: { item: RosterEntry; data: FactionData; armoryData?: FactionData }) {
  // Hooks must run before any early return (rules of hooks) — a unit that fails to resolve used
  // to `return null` BEFORE useLanguage(), so if resolution flipped across renders React threw
  // "rendered fewer hooks than expected" and the whole print view blanked out.
  const { language: lang } = useLanguage();
  const u = resolveUnit(item, data);
  if (!u) return null;

  const storeState = useArmyStore.getState();
  const { archetype, legacy, legacy2 } = storeState;
  const rp = resolveUnitProfile(item, u, storeState, data);
  // injectedAbilities / optionAbilities / effectivePsyker / psykerGroupIdx are no longer pulled
  // out here: selectedAbilities() reads them straight off `rp`.
  const { pts, variant, effectiveMark, statModMark, equipMods, traitEquipMods, weaponTraitMap,
          optionStatMods, optionStatSets, optionStatExact, attachedDrones, optionAbilities, traitAbilities, keywords } = rp;
  // This card used to read `equipMods.invulnSave` alone, so a ward save that came from the
  // DATASHEET printed nowhere at all -- 163 of 666 datasheets state one, every faction
  // affected. Same derivation as the unit card now.
  const effectiveInvSv = wardSave({
    abilities: ownWardAbilities(u, item), equipInvSave: equipMods.invulnSave, optionAbilities, traitAbilities,
    equipAbilities: equipMods.grantedAbilities,
    markWarded: markWardedCount(effectiveMark, rp.blackCrusadeChampion, u.abilities),
  });
  const color = getThemeColor(data.faction, effectiveMark);

  // Same rule as the unit card: an option that gives a vehicle a WS ("Reinforced forelimbs") adds the column.
  const statKeys: readonly string[] = u.is_vehicle
    ? (optionStatSets?.WS || rp.modelsToShow.some(m => m.stats?.WS && m.stats.WS !== '-') ? ['M','WS','BS','S','FRONT','SIDE','REAR','I','A','HP'] : STAT_KEYS_VEH)
    : STAT_KEYS_INF;
  // One list, not a choice between two: the codex says a character or Monstrous Creature gains
  // its bonus ADDITIONALLY, so both apply (GH#128).
  const markMods  = markStatMods(statModMark, u);
  const symbolUrl = getCardSymbol(data.faction, archetype, legacy, legacy2);
  const modelsToShow = rp.modelsToShow;
  // counts now come from rp.modelRowCounts

  const armEquip:  { name: string; desc: string }[] = [];

  function mergeTraits(w: Weapon, traitMap: Map<string, string[]> = weaponTraitMap): Weapon {
    const extra = traitsFor(traitMap, w.name);
    if (extra.length === 0) return w;
    const base = (w.abilities && w.abilities !== '-') ? w.abilities : '';
    return { ...w, abilities: [base, ...extra].filter(Boolean).join(', ') };
  }

  // Armory-granted weapons (sections 'weapons' / 'daemon_weapons' grant-weapon / 'equipment'
  // grant-weapon) are already folded into rp.weaponGroups by resolver.ts's pushGrantedWeapon —
  // do NOT re-derive them here too, that double-rendered every armory weapon on the datacard
  // (GH#19). Only non-weapon equipment/daemon-weapon-trait items need their own list here.
  const armData = armoryData ?? data;
  for (const sel of item.armory) {
    if (sel.section === 'equipment') {
      const arm = findArmoryItem(armData, sel.itemName, data, !!u.is_vehicle);
      if (!isGrantWeapon(arm?.desc)) armEquip.push({ name: sel.itemName, desc: arm?.desc ?? '' });
      continue;
    }
    if (sel.section === 'daemon_weapons') {
      const arm = findArmoryItem(armData, sel.itemName, data, !!u.is_vehicle);
      if (!isWeaponTrait(arm?.desc) && !isGrantWeapon(arm?.desc)) armEquip.push({ name: sel.itemName, desc: arm?.desc ?? '' });
      continue;
    }
    if (sel.section === 'weapons') continue;
    const arm = findArmoryItem(armData, sel.itemName, data, !!u.is_vehicle);
    if (arm && !arm.range && !(arm.profiles && arm.profiles.length > 0)) {
      armEquip.push({ name: sel.itemName, desc: arm.desc ?? '' });
    }
  }

  // Selected inline wargear options (no sub-choices, priced upgrades that aren't a model promotion)
  // — e.g. IG "One Guardsman may be equipped with a vox for +5 points". These weren't shown at all.
  u.option_groups.forEach((g, gi) => {
    if (g.choices.length > 0 || g.inline_pts == null || g.variant_link) return;
    if (!item.optionQty?.[gi]?.['__inline']) return;
    const m = g.header.match(/(?:equipped with|gains?|receives?|may take|carr(?:y|ies))\s*(?:a |an |one |: )?([a-z][a-z0-9'\-/ ]*?)(?:\s+for\b|\s*\(|[.,:]|$)/i);
    const name = m ? m[1].trim().replace(/\b\w/, c => c.toUpperCase()) : g.header.replace(/\s+for\b.*$/i, '').trim();
    if (name && !armEquip.some(e => e.name.toLowerCase() === name.toLowerCase())) {
      armEquip.push({ name: name + (Number(item.optionQty?.[gi]?.['__inline']) > 1 ? ` x${item.optionQty?.[gi]?.['__inline']}` : ''), desc: '' });
    }
  });

  const weaponGroupsPrint = rp.weaponGroups.map(g => {
    const tm     = g.traitMap ?? weaponTraitMap;
    const prefixFor = (w: Weapon) => {
      const c = g.countOverrides?.get(w.name) ?? g.count;
      return c != null ? `${c}x ` : '';
    };
    // A weapon with several firing modes is stored as one entry per mode. Print it the way the
    // codex does: the weapon named once (with its quantity), then its modes indented beneath —
    // never the full name and the quantity repeated on every mode.
    // The quantity belongs to the WEAPON, not to one of its firing modes, so the header row
    // takes it from whichever profile actually carries one instead of the first one blindly.
    const groupPrefix = (list: Weapon[], base: string) => {
      const owner = list.find(x => weaponBaseName(x.name) === base
        && g.countOverrides?.get(x.name) !== undefined);
      return prefixFor(owner ?? list.find(x => weaponBaseName(x.name) === base)!);
    };
    const withCounts = (list: Weapon[]) => list.flatMap((w, i) => {
      const base = weaponBaseName(w.name);
      if (!isModeRow(list, i)) return [{ ...mergeTraits(w, tm), name: prefixFor(w) + w.name }];
      const row = { ...mergeTraits(w, tm), name: `— ${weaponMode(w.name)}` };
      const prevSame = i > 0 && weaponBaseName(list[i - 1].name) === base;
      return prevSame
        ? [row]
        : [{ ...mergeTraits(w, tm), name: groupPrefix(list, base) + base, range: '', type: '', s: '', ap: '', d: '', abilities: '', isProfileHeader: true }, row];
    });
    const ranged = withCounts(g.weapons
      .filter(w => w.range && w.range !== 'Melee' && w.range !== '-' && w.range !== '' && (g.countOverrides?.get(w.name) ?? g.count) !== 0));
    const melee = withCounts(g.weapons
      .filter(w => (w.range === 'Melee' || w.type === 'Melee' || w.range === '-') && (g.countOverrides?.get(w.name) ?? g.count) !== 0));   // a '-' range with no Melee type (an explosion: Scarab explosion, Spore mine) still has to print, as the battle view does
    return { label: g.label, ranged, melee };
  }).concat(attachedDrones.map(({ drone, count }) => ({
    label: `${count}x ${nm(drone.name)}`,
    ranged: drone.weapons.filter(w => w.range && w.range !== 'Melee' && w.range !== '-' && w.range !== '').map(w => ({ ...w, name: `${count}x ${w.name}` })),
    melee: drone.weapons.filter(w => w.range === 'Melee' || w.type === 'Melee' || w.range === '-').map(w => ({ ...w, name: `${count}x ${w.name}` })),
  })));

  // Build filter sets for optional abilities
  // The 'only what you actually took' filter now lives in lib/battleProfile.ts, so the new
  // battle view and this printed card give the same answer by construction rather than by
  // two copies staying in step. Same logic, same order, moved verbatim.
  const abilitiesList = selectedAbilities(u, item, rp as any);
  const traitList  = item.traits.map(t => t.name);
  // Names only on the card; the full text of every power and prayer is in the book at the end of the list (utils/powerBook.ts).
  const psy = unitPowerSummary(item, data);
  const powerList  = [...psy.wholeDisciplines.map(d => `${nm(hhDisciplineLabel(d))} (${tFn(lang, 'bookAll')})`), ...psy.names.map(n => nm(n))];
  const prayerList = [...psy.prayers, ...psy.pacts];
  const hasAbilities = abilitiesList.length > 0 || traitList.length > 0 || powerList.length > 0 || prayerList.length > 0;

  let joinedName: string | null = null;
  if (item.joinedToUnit) {
    const target = storeState.army.find(e => e.id === item.joinedToUnit);
    if (target) joinedName = target.customName || target.unitName;
  }

  return (
    // `pv-card`: see index.css's @media print block -- WebKit ignores break-inside: avoid on a
    // plain block, so the print stylesheet re-boxes these as tables to keep them whole.
    <div className="pv-card" style={{
      marginBottom: 7, pageBreakInside: 'avoid', breakInside: 'avoid',
      border: `1px solid ${color}55`,
      boxShadow: `0 2px 8px rgba(0,0,0,.22), inset 0 0 0 1px ${color}18`,
      fontFamily: "'Trebuchet MS', sans-serif",
      ['--ac' as string]: color,
      overflow: 'hidden',
    }}>

      {/* ══ HEADER — dark, CSS-only ══ */}
      <div style={{
        position: 'relative', overflow: 'hidden',
        background: HDR_BG,
        borderTop: `3px solid ${color}`,
        minHeight: 60,
      }}>
        {/* Diagonal color wash */}
        <div style={{
          position: 'absolute', inset: 0,
          background: `linear-gradient(142deg, ${color}58 0%, ${color}26 40%, transparent 62%)`,
          pointerEvents: 'none',
        }} />
        {/* Subtle noise texture via radial gradients */}
        <div style={{
          position: 'absolute', inset: 0,
          background: `radial-gradient(ellipse at 10% 50%, ${color}22 0%, transparent 55%)`,
          pointerEvents: 'none',
        }} />
        {/* Faction / legion symbol — large watermark */}
        {symbolUrl && (
          <img src={symbolUrl} alt="" style={{
            position: 'absolute', right: -6, top: '50%', transform: 'translateY(-50%)',
            height: '112%', maxHeight: 74, opacity: .17,
            filter: 'invert(1) brightness(10)', pointerEvents: 'none',
          }} />
        )}

        <div style={{ position: 'relative', zIndex: 1, padding: '7px 104px 6px 14px', color: '#fff' }}>
          {/* Unit name + pts badge */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontFamily: CONDUIT, fontWeight: 800,
                fontSize: '1.5em', textTransform: 'uppercase',
                letterSpacing: '.04em', lineHeight: 1,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {item.customName || nm(u.name)}
              </div>
              {(item.customName || variant) && (
                <div style={{ fontSize: '.7em', color: `${color}cc`, fontWeight: 600, marginTop: 2, letterSpacing: '.02em' }}>
                  {item.customName ? nm(u.name) : ''}
                  {variant ? `  ›  ${nm(variant.name)}` : ''}
                </div>
              )}
            </div>
            {/* Points badge — clipped octagonal */}
            <div style={{
              background: color, flexShrink: 0,
              clipPath: 'polygon(10% 0%, 100% 0%, 100% 90%, 90% 100%, 0% 100%, 0% 10%)',
              padding: '4px 11px', textAlign: 'center', minWidth: 48,
            }}>
              <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '1.4em', lineHeight: 1, color: '#fff' }}>
                {pts}
              </div>
              <div style={{ fontFamily: CONDUIT, fontSize: '.54em', fontWeight: 700, letterSpacing: '.1em', color: 'rgba(255,255,255,.68)', textTransform: 'uppercase' }}>
                pts
              </div>
            </div>
          </div>

          {/* Pill row */}
          <div style={{ display: 'flex', gap: 4, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' }}>
            {SLOT_ICONS[rp.effectiveSlot] && (
              <img src={SLOT_ICONS[rp.effectiveSlot]} alt="" style={{ width: 11, height: 11, opacity: .62, filter: 'invert(1)', flexShrink: 0 }} />
            )}
            <span style={{ ...pillBase, background: `${color}bb`, border: `1px solid ${color}`, color: '#fff' }}>
              {slotLabel(lang, rp.effectiveSlot)}
            </span>
            {u.unit_type && (
              <span style={{ ...pillBase, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.17)', color: 'rgba(255,255,255,.88)' }}>
                {unitTypeLabel(lang, u.unit_type)}
              </span>
            )}
            {effectiveMark && (
              <span style={{ ...pillBase, background: 'rgba(0,0,0,.3)', border: `1px solid ${color}88`, color: '#fff' }}>
                {MARK_ICON[effectiveMark] && (
                  <img src={MARK_ICON[effectiveMark]} alt="" style={{ width: 10, height: 10, filter: 'invert(1)', opacity: .9 }} />
                )}
                {effectiveMark}
              </span>
            )}
            {rp.equippedWith && (
              <span style={{ ...pillBase, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.13)', color: 'rgba(255,255,255,.75)' }}>
                {eqText(rp.equippedWithNow ?? rp.equippedWith)}
              </span>
            )}
            {joinedName && (
              <span style={{ ...pillBase, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.13)', color: 'rgba(255,255,255,.75)' }}>
                ↳ {joinedName}
              </span>
            )}
          </div>

          {/* Composition */}
          <div style={{ color: 'rgba(255,255,255,.38)', fontSize: '.63em', marginTop: 3, letterSpacing: '.03em', fontStyle: 'italic' }}>
            {buildModelCountLabel(item, u)}
          </div>

          {/* Stat rows — the card itself is overflow:hidden (the header wash needs it), so on a
              narrow phone the last columns (SV, and the invuln shield) were simply clipped away
              with no way to reach them (Discord 2026-07-18, Firefox/Android). Scrolling the strip
              itself keeps the print layout identical while making them reachable on mobile. */}
          {/* The stats were being CLIPPED on a phone, not lost: this is a COLUMN flex container,
              so its rows are cross-axis items and were stretched to the card's width. The
              overflowX added in v1.55 therefore had nothing to scroll to — the trailing boxes
              simply fell outside. A Preacher showed 7 of its 10 stats and a two-model squad only 5,
              because the longer row labels pushed more of them out (Discord 2026-08-06).
              The rows now wrap instead. Scrolling would also have fixed the clipping, but a strip
              you have to drag on a phone is a poor answer; wrapping never triggers where the row
              fits, so print and desktop are untouched. */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3, marginTop: 5 }}>
            {modelsToShow.map((m, mi) => {
              const modStats = applyEquipDeltas(equipTargetsModel(u, m, variant) ? applyEquipDeltas(m.stats as Record<string, string>, equipMods, u.is_vehicle) : { ...(m.stats as Record<string, string>) }, traitEquipMods, u.is_vehicle);
              for (const sm of optionStatMods) {
                if (modStats[sm.stat] !== undefined) modStats[sm.stat] = applyDelta(modStats[sm.stat], sm.delta);
              }
              // Absolute values an option sets ("Reinforced forelimbs: the model gains WS 3+"),
              // which no delta can express on a profile that prints "-" (GH#151).
              for (const [k, v] of Object.entries(optionStatSets ?? {})) {
                if (modStats[k] === undefined || !v) continue;
                const cur = String(modStats[k]).match(/^(\d+)\+/)?.[1];
                const set = v.match(/^(\d+)\+/)?.[1];
                if (!cur || modStats[k] === '-' || (set && parseInt(set, 10) < parseInt(cur, 10))) modStats[k] = v;
              }
              for (const [k, v] of Object.entries(optionStatExact ?? {})) if (modStats[k] !== undefined && v) modStats[k] = v;
              return (
                <div key={mi} style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  {/* A Favored unit's squad leader gains +1 Attack; the print listed the Mark on every row and never this (GH#309). */}
                  <StatRow keys={statKeys} stats={modStats} mods={rp.isFavored && mi === rp.squadLeaderIdx ? [...markMods, { stat: 'A', delta: 1 }] : markMods} showLabels={mi === 0}
                    modelLabel={`${rp.modelRowCounts[mi]}× ${nm(m.name)}`}
                    color={color} />
                  {mi === 0 && effectiveInvSv !== null && (
                    <FancyShield value={effectiveInvSv} color={color} />
                  )}
                </div>
              );
            })}
            {/* A model the sheet lists at 0 (a Blue Horror's Brimstone Horror): reference only. */}
            {(rp.referenceModels ?? []).map(m => (
              <div key={'ref-' + m.name} style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', opacity: 0.6 }}>
                <StatRow keys={statKeys} stats={m.stats as Record<string, string>} mods={[]} showLabels={false}
                  modelLabel={`${nm(m.name)} (${tFn(lang, 'referenceModelTag')})`} color={color} />
              </div>
            ))}
            {attachedDrones.map(({ drone, count }) => (
              <StatRow key={drone.name} keys={STAT_KEYS_INF} stats={drone.stats as Record<string, string>} mods={[]}
                showLabels={false} modelLabel={`${count}× ${nm(drone.name)}`} color={color} />
            ))}
          </div>
        </div>
      </div>

      {/* ══ BODY ══ */}
      <div style={{ display: 'flex', alignItems: 'stretch', background: PARCHMENT }}>

        {/* Weapons column */}
        <div style={{
          flex: hasAbilities ? '1.42' : '1',
          display: 'flex', flexDirection: 'column',
          borderRight: hasAbilities ? `2px solid ${color}44` : 'none',
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: `${color}0e`, borderBottom: `1px solid ${color}44` }}>
                {[tFn(lang,'weapon'), tFn(lang,'range'), 'S', 'AP', 'D'].map((h, i) => (
                  <th key={h} style={{
                    textAlign: i === 0 ? 'left' : 'center',
                    padding: '3px 6px', fontSize: '.65em', fontWeight: 800,
                    color, letterSpacing: '.08em', textTransform: 'uppercase',
                    fontFamily: CONDUIT,
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weaponGroupsPrint.map((g, gi) => (
                <Fragment key={gi}>
                  {g.label && weaponGroupsPrint.length > 1 && (
                    <tr>
                      <td colSpan={5} style={{
                        fontFamily: CONDUIT, fontWeight: 800, fontSize: '.65em',
                        textTransform: 'uppercase', letterSpacing: '.07em',
                        color, padding: '3px 8px 1px',
                        background: `${color}18`,
                      }}>
                        {g.label}
                      </td>
                    </tr>
                  )}
                  <WeaponSection
                    title={tFn(lang, 'ranged')}
                    weapons={g.ranged}
                    color={color} iconUrl="/weapon-type-icons/assault.svg"
                  />
                  <WeaponSection
                    title={tFn(lang, 'melee')}
                    weapons={g.melee}
                    color={color} iconUrl="/weapon-type-icons/melee.svg"
                  />
                </Fragment>
              ))}
            </tbody>
          </table>

          {armEquip.length > 0 && (
            <div style={{ padding: '5px 8px', borderTop: `1px solid ${color}33` }}>
              <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.63em', textTransform: 'uppercase', color, letterSpacing: '.09em', marginBottom: 3 }}>
                {tFn(lang, 'equipment')}
              </div>
              {/* Names only — descriptions live in the Special Rules section at the end of the sheet. */}
              {armEquip.map((eq, i) => (
                <div key={i} style={{ fontSize: '.76em', lineHeight: 1.35, marginBottom: 1, color: '#222', fontWeight: 700 }}>
                  {nm(eq.name)}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Abilities column */}
        {hasAbilities && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#fff' }}>
            <div style={{
              background: `${color}0e`, borderBottom: `1px solid ${color}33`,
              padding: '3px 8px',
              fontFamily: CONDUIT, fontWeight: 800, fontSize: '.65em',
              textTransform: 'uppercase', letterSpacing: '.1em', color,
            }}>
              {tFn(lang, 'abilities')}
            </div>
            <div style={{ flex: 1, padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {/* Names only — the full rule text is collected once in the Special Rules section
                  at the end of the sheet, so it isn't repeated (and clipped) on every card. */}
              {abilitiesList.map((ab, i) => {
                const locAb = localiseAbility(ab);
                const ci = locAb.indexOf(':');
                const name = nm(ci > 0 && ci < 52 ? locAb.slice(0, ci) : locAb);
                return (
                  <div key={i} style={{
                    fontSize: '.75em', lineHeight: 1.35, color: '#222', fontWeight: 700,
                    paddingLeft: 7, borderLeft: `3px solid ${color}`,
                  }}>
                    {name}
                  </div>
                );
              })}

              {traitList.length > 0 && (
                <div style={{ borderTop: `1px solid ${color}28`, paddingTop: 4, marginTop: 2 }}>
                  <div style={{ fontFamily: CONDUIT, fontSize: '.6em', fontWeight: 800, textTransform: 'uppercase', color, letterSpacing: '.08em', marginBottom: 3 }}>
                    {tFn(lang, 'veteranAbilities')}
                  </div>
                  {traitList.map((t, i) => (
                    <div key={i} style={{ fontSize: '.75em', fontWeight: 600, color: '#333', paddingLeft: 7, borderLeft: `3px solid ${color}55` }}>{nm(t)}</div>
                  ))}
                </div>
              )}

              {(powerList.length > 0 || prayerList.length > 0) && (
                <div style={{ borderTop: `1px solid ${color}28`, paddingTop: 4, marginTop: 2 }}>
                  <div style={{ fontFamily: CONDUIT, fontSize: '.6em', fontWeight: 800, textTransform: 'uppercase', color, letterSpacing: '.08em', marginBottom: 3 }}>
                    {powerList.length > 0 ? tFn(lang, 'prPsychicPowers') : tFn(lang, 'prPrayers')}
                  </div>
                  {/* v1.70 put the full entry here because a bare name is useless at the table. It now lives ONCE in the
                      book at the end of the list (a Paladin Squad that knows forty-three powers no longer prints forty-three
                      paragraphs, and a power two Librarians share is not printed twice); the card keeps the names. */}
                  <div style={{ fontSize: '.75em', color: '#333', paddingLeft: 7, borderLeft: `3px solid ${color}55`, lineHeight: 1.35 }}>
                    {[...powerList, ...prayerList].join(' · ')}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ══ KEYWORDS STRIP ══ */}
      {keywords.length > 0 && (
        <div style={{
          padding: '4px 12px',
          background: color, color: '#fff',
          fontFamily: CONDUIT, fontWeight: 700, fontSize: '.68em',
          letterSpacing: '.06em', textTransform: 'uppercase',
          display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0 2px',
        }}>
          <span style={{ opacity: .55, marginRight: 6, fontSize: '.85em', flexShrink: 0 }}>◆</span>
          {keywords.join(' · ')}
        </div>
      )}
    </div>
  );
}

// ── Simple unit card — plain stacked tables (BattleScribe-style "clean" layout) ───────────────
const simpleTh: React.CSSProperties = {
  textAlign: 'center', padding: '2px 6px', fontSize: '.7em', fontWeight: 700,
  border: '1px solid #999', background: '#e8e8e8',
};
const simpleTd: React.CSSProperties = {
  textAlign: 'center', padding: '2px 6px', fontSize: '.78em', border: '1px solid #ccc',
};
const simpleSectionLabel: React.CSSProperties = {
  textAlign: 'left', padding: '2px 6px', fontSize: '.7em', fontWeight: 700,
  border: '1px solid #999', background: '#e8e8e8',
};

function SimpleUnitCard({ item, data, armoryData }: { item: RosterEntry; data: FactionData; armoryData?: FactionData }) {
  const { language: lang } = useLanguage();
  const u = resolveUnit(item, data);
  if (!u) return null;

  // Armory equipment and priced tick-box wargear, by name — the same list the full card prints
  // under "Equipment". The simple card showed none of it, so an HQ's relics and gear vanished
  // from it (reported on Discord: "it does not show armoury equipment on HQ's").
  const armData = armoryData ?? data;
  const equipmentNames: string[] = [];
  for (const sel of item.armory) {
    if (sel.section === 'weapons') continue;
    const arm = findArmoryItem(armData, sel.itemName, data, !!u.is_vehicle);
    if (sel.section === 'equipment') { if (isGrantWeapon(arm?.desc)) continue; }
    else if (sel.section === 'daemon_weapons') { if (isWeaponTrait(arm?.desc) || isGrantWeapon(arm?.desc)) continue; }
    else if (!(arm && !arm.range && !(arm.profiles && arm.profiles.length > 0))) continue;
    if (!equipmentNames.includes(sel.itemName)) equipmentNames.push(sel.itemName);
  }
  u.option_groups.forEach((g, gi) => {
    if (g.choices.length > 0 || g.inline_pts == null || g.variant_link) return;
    if (!item.optionQty?.[gi]?.['__inline']) return;
    const m = g.header.match(/(?:equipped with|gains?|receives?|may take|carr(?:y|ies))\s*(?:a |an |one |: )?([a-z][a-z0-9'\-/ ]*?)(?:\s+for\b|\s*\(|[.,:]|$)/i);
    const name = m ? m[1].trim().replace(/\b\w/, c => c.toUpperCase()) : g.header.replace(/\s+for\b.*$/i, '').trim();
    if (name && !equipmentNames.some(e => e.toLowerCase() === name.toLowerCase())) equipmentNames.push(name + (Number(item.optionQty?.[gi]?.['__inline']) > 1 ? ` x${item.optionQty?.[gi]?.['__inline']}` : ''));
  });

  const storeState = useArmyStore.getState();
  const rp = resolveUnitProfile(item, u, storeState, data);
  const { pts, variant, weaponTraitMap, injectedAbilities, hiddenUpgradeAbilityLabels, hiddenUpgradeAbilityLines, optionAbilities, equipMods, traitEquipMods,
          effectivePsyker, psykerGroupIdx, attachedDrones, keywords } = rp;
  const modelsToShow = rp.modelsToShow;
  // Same rule as the unit card: a vehicle that has a printed WS (Greater Blight Drone, Soul Grinder) shows the column.
  const statKeys = u.is_vehicle
    ? (modelsToShow.some(m => m.stats?.WS && m.stats.WS !== '-') ? ['M','WS','BS','S','FRONT','SIDE','REAR','I','A','HP'] : STAT_KEYS_VEH)
    : STAT_KEYS_INF;
  // Armory-bought weapons are already folded into rp.weaponGroups by resolver.ts's
  // pushGrantedWeapon — do not re-derive them here too (GH#19 duplicate-weapons bug).
  function mergeTraits(w: Weapon, traitMap: Map<string, string[]> = weaponTraitMap): Weapon {
    const extra = traitsFor(traitMap, w.name);
    if (extra.length === 0) return w;
    const base = (w.abilities && w.abilities !== '-') ? w.abilities : '';
    return { ...w, abilities: [base, ...extra].filter(Boolean).join(', ') };
  }
  const weaponGroupsPrint = rp.weaponGroups.map(g => {
    const tm     = g.traitMap ?? weaponTraitMap;
    // This list is flat, so it loses which model carries what: a Lieutenant's Power sword read as
    // part of everyone's kit (GitHub #207). With more than one row group, each line names its group.
    const tag = rp.weaponGroups.length > 1 && g.label ? ` (${nm(g.label)})` : '';
    const prefixFor = (w: Weapon) => {
      const c = g.countOverrides?.get(w.name) ?? g.count;
      return c != null ? `${c}x ` : '';
    };
    // A weapon with several firing modes is stored as one entry per mode. Print it the way the
    // codex does: the weapon named once (with its quantity), then its modes indented beneath —
    // never the full name and the quantity repeated on every mode.
    // The quantity belongs to the WEAPON, not to one of its firing modes, so the header row
    // takes it from whichever profile actually carries one instead of the first one blindly.
    const groupPrefix = (list: Weapon[], base: string) => {
      const owner = list.find(x => weaponBaseName(x.name) === base
        && g.countOverrides?.get(x.name) !== undefined);
      return prefixFor(owner ?? list.find(x => weaponBaseName(x.name) === base)!);
    };
    const withCounts = (list: Weapon[]) => list.flatMap((w, i) => {
      const base = weaponBaseName(w.name);
      if (!isModeRow(list, i)) return [{ ...mergeTraits(w, tm), name: prefixFor(w) + w.name + tag }];
      const row = { ...mergeTraits(w, tm), name: `— ${weaponMode(w.name)}` };
      const prevSame = i > 0 && weaponBaseName(list[i - 1].name) === base;
      return prevSame
        ? [row]
        : [{ ...mergeTraits(w, tm), name: groupPrefix(list, base) + base + tag, range: '', type: '', s: '', ap: '', d: '', abilities: '', isProfileHeader: true }, row];
    });
    const ranged = withCounts(g.weapons
      .filter(w => w.range && w.range !== 'Melee' && w.range !== '-' && w.range !== '' && (g.countOverrides?.get(w.name) ?? g.count) !== 0));
    const melee = withCounts(g.weapons
      .filter(w => (w.range === 'Melee' || w.type === 'Melee' || w.range === '-') && (g.countOverrides?.get(w.name) ?? g.count) !== 0));   // a '-' range with no Melee type (an explosion: Scarab explosion, Spore mine) still has to print, as the battle view does
    return { ranged, melee };
  });
  const ranged = weaponGroupsPrint.flatMap(g => g.ranged).concat(
    attachedDrones.flatMap(({ drone, count }) => drone.weapons
      .filter(w => w.range && w.range !== 'Melee' && w.range !== '-' && w.range !== '')
      .map(w => ({ ...w, name: `${count}x ${w.name}` })))
  );
  const melee  = weaponGroupsPrint.flatMap(g => g.melee).concat(
    attachedDrones.flatMap(({ drone, count }) => drone.weapons
      .filter(w => w.range === 'Melee' || w.type === 'Melee' || w.range === '-')
      .map(w => ({ ...w, name: `${count}x ${w.name}` })))
  );

  const _shownWeaponBaseNames = new Set(rp.weaponsToShow.map((w: Weapon) => w.name.split(' - ')[0]));
  const _unselectedOptionalWeapons = new Set<string>();
  const _allChoiceAbilityTexts = new Set<string>();
  for (const g of u.option_groups) {
    for (const c of g.choices) {
      const parts = c.name.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean);
      for (const part of (parts.length > 1 ? parts : [c.name])) {
        if (u.weapons.some((w: Weapon) => w.name.split(' - ')[0] === part) && !_shownWeaponBaseNames.has(part)) {
          _unselectedOptionalWeapons.add(part.toLowerCase());
        }
      }
      for (const ab of (c.abilities ?? [])) _allChoiceAbilityTexts.add(ab.toLowerCase());
    }
  }
  const _selectedChoiceAbilityTexts = new Set((injectedAbilities as string[]).map((a: string) => a.toLowerCase()));
  const _hasPsykerOption = psykerGroupIdx >= 0 && !effectivePsyker;

  const abilitiesList = [
    ...(u.abilities as string[]).map((ab: string) => dropRemovedAbilities(ab, removedAbilityNames(u, item))).filter((ab: string) => {
      if (ab === '') return false;
      if (/^\d+$/.test(ab.trim())) return false;
      const ci = ab.indexOf(':');
      const label = ci > 0 ? ab.substring(0, ci).trim().toLowerCase() : ab.trim().toLowerCase();
      if (_unselectedOptionalWeapons.has(label)) return false;
      // An upgrade's own rules text, printed under the upgrade's name, when that upgrade has not
      // been bought — the battle-ready sheet showed Tomb Blades' armour upgrade unbought (GH#149).
      if (hiddenUpgradeAbilityLabels.some((h: string) => h.toLowerCase() === label)) return false;
      if (hiddenUpgradeAbilityLines.includes(ab)) return false;
      if (_allChoiceAbilityTexts.has(ab.toLowerCase()) && !_selectedChoiceAbilityTexts.has(ab.toLowerCase())) return false;
      if (_hasPsykerOption && label === 'psyker') return false;
      return true;
    }),
    ...injectedAbilities.filter(ab => !u.abilities.some((a: string) => a.toLowerCase().includes(ab.toLowerCase()))),
    ...equipMods.grantedAbilities.filter(ab => !u.abilities.some((a: string) => (a.includes(':') ? a.split(':')[0] : a).trim().toLowerCase() === ab.toLowerCase())),
    ...optionAbilities.filter(ab => !u.abilities.some((a: string) => a.toLowerCase().includes(ab.toLowerCase()))),
  ].filter((() => {
    const seen = new Set<string>();
    return (ab: string) => {
      const ci = ab.indexOf(':');
      const key = (ci > 0 ? ab.slice(0, ci) : ab).trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    };
  })());
  const ruleNames = abilitiesList.map(rawAb => { const ab = localiseAbility(rawAb); const ci = ab.indexOf(':'); return nm(ci > 0 && ci < 52 ? ab.slice(0, ci) : ab); });

  return (
    <div className="pv-card" style={{ marginBottom: 14, pageBreakInside: 'avoid', breakInside: 'avoid', fontFamily: "'Trebuchet MS', sans-serif", color: '#111' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '2px solid #111', paddingBottom: 2, marginBottom: 4 }}>
        <span style={{ fontWeight: 800, fontSize: '1em' }}>
          {item.customName || nm(u.name)}{variant ? ` › ${nm(variant.name)}` : ''}
        </span>
        <span style={{ fontWeight: 700, fontSize: '.85em' }}>{pts} pts</span>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 4 }}>
        <thead>
          <tr><th colSpan={statKeys.length + 1} style={simpleSectionLabel}>{tFn(lang, 'prUnit')}</th></tr>
          <tr>
            <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'modelHeader')}</th>
            {statKeys.map(k => <th key={k} style={simpleTh}>{STAT_LABEL[k] ?? k}</th>)}
          </tr>
        </thead>
        <tbody>
          {modelsToShow.map((m, mi) => {
            const modStats = applyEquipDeltas(equipTargetsModel(u, m, variant) ? applyEquipDeltas(m.stats as Record<string, string>, equipMods, u.is_vehicle) : { ...(m.stats as Record<string, string>) }, traitEquipMods, u.is_vehicle);
            // The full card applies what the OPTIONS change on the profile (Hardened Carapace +1 to the save, "Reinforced forelimbs: WS 3+", Grot Mega armor);
            // the Simple view printed the unit's own stats without them (Discord, Dave, 2026-11-13).
            for (const sm of rp.optionStatMods) {
              if (modStats[sm.stat] !== undefined) modStats[sm.stat] = applyDelta(modStats[sm.stat], sm.delta);
            }
            for (const [k, v] of Object.entries(rp.optionStatSets ?? {})) {
              if (modStats[k] === undefined || !v) continue;
              const cur = String(modStats[k]).match(/^(\d+)\+/)?.[1];
              const set = v.match(/^(\d+)\+/)?.[1];
              if (!cur || modStats[k] === '-' || (set && parseInt(set, 10) < parseInt(cur, 10))) modStats[k] = v;
            }
            for (const [k, v] of Object.entries(rp.optionStatExact ?? {})) if (modStats[k] !== undefined && v) modStats[k] = v;
            return (
              <tr key={mi}>
                <td style={{ ...simpleTd, textAlign: 'left' }}>
                  {`${rp.modelRowCounts[mi]}× ${nm(m.name)}`}
                </td>
                {statKeys.map(k => <td key={k} style={simpleTd}>{modStats[k] ?? '-'}</td>)}
              </tr>
            );
          })}
          {(rp.referenceModels ?? []).map(m => (
            <tr key={'ref-' + m.name} style={{ opacity: 0.6 }}>
              <td style={{ ...simpleTd, textAlign: 'left' }}>{nm(m.name)} ({tFn(lang, 'referenceModelTag')})</td>
              {statKeys.map(k => <td key={k} style={simpleTd}>{(m.stats as Record<string, string>)[k] ?? '-'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Attached Tau Drones get their own stat table — their stat-line (M/WS/BS/S/T/W/I/A/LD/SV)
          doesn't share a column layout with a vehicle-shaped carrier's own (e.g. Tidewall
          Droneport's M/BS/S/FRONT/SIDE/REAR/I/A/HP), so it can't reuse the "Unit" table above. */}
      {attachedDrones.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 4 }}>
          <thead>
            <tr><th colSpan={STAT_KEYS_INF.length + 1} style={simpleSectionLabel}>{tFn(lang, 'prDrones')}</th></tr>
            <tr>
              <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'modelHeader')}</th>
              {STAT_KEYS_INF.map(k => <th key={k} style={simpleTh}>{k}</th>)}
            </tr>
          </thead>
          <tbody>
            {attachedDrones.map(({ drone, count }) => (
              <tr key={drone.name}>
                <td style={{ ...simpleTd, textAlign: 'left' }}>{count}× {nm(drone.name)}</td>
                {STAT_KEYS_INF.map(k => <td key={k} style={simpleTd}>{(drone.stats as Record<string, string>)[k] ?? '-'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {abilitiesList.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 4 }}>
          <thead><tr><th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'abilities')}</th><th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'prDescription')}</th></tr></thead>
          <tbody>
            {abilitiesList.map((rawAb, i) => {
              const ab = localiseAbility(rawAb);
              const ci = ab.indexOf(':');
              const split = ci > 0 && ci < 52;
              return (
                <tr key={i}>
                  <td style={{ ...simpleTd, textAlign: 'left', fontWeight: 700 }}>{nm(split ? ab.slice(0, ci) : ab)}</td>
                  <td style={{ ...simpleTd, textAlign: 'left' }}>{split ? ab.slice(ci + 1).trim() : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {ranged.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 4 }}>
          <thead><tr>
            <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'rangedWeaponsHeader')}</th>
            <th style={simpleTh}>{tFn(lang, 'range')}</th><th style={simpleTh}>{tFn(lang, 'weaponTypeCol')}</th><th style={simpleTh}>S</th><th style={simpleTh}>AP</th><th style={simpleTh}>D</th>
            <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'keywords')}</th>
          </tr></thead>
          <tbody>
            {ranged.map((w, i) => (
              <tr key={i}>
                <td style={{ ...simpleTd, textAlign: 'left' }}>{nm(w.name)}</td>
                <td style={simpleTd}>{w.range}</td><td style={simpleTd}>{w.type && w.type !== '-' ? rl(w.type) : ''}</td><td style={simpleTd}>{w.s}</td><td style={simpleTd}>{w.ap}</td><td style={simpleTd}>{w.d}</td>
                <td style={{ ...simpleTd, textAlign: 'left' }}>{w.abilities && w.abilities !== '-' ? rl(w.abilities) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {melee.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 4 }}>
          <thead><tr>
            <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'meleeWeaponsHeader')}</th>
            <th style={simpleTh}>{tFn(lang, 'range')}</th><th style={simpleTh}>S</th><th style={simpleTh}>AP</th><th style={simpleTh}>D</th>
            <th style={{ ...simpleTh, textAlign: 'left' }}>{tFn(lang, 'keywords')}</th>
          </tr></thead>
          <tbody>
            {melee.map((w, i) => (
              <tr key={i}>
                <td style={{ ...simpleTd, textAlign: 'left' }}>{nm(w.name)}</td>
                <td style={simpleTd}>{w.range}</td><td style={simpleTd}>{w.s}</td><td style={simpleTd}>{w.ap}</td><td style={simpleTd}>{w.d}</td>
                <td style={{ ...simpleTd, textAlign: 'left' }}>{w.abilities && w.abilities !== '-' ? rl(w.abilities) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {equipmentNames.length > 0 && (
        <div style={{ fontSize: '.74em', marginBottom: 3 }}>
          <span style={{ fontWeight: 700 }}>{tFn(lang, 'equipment')}: </span>{equipmentNames.join(', ')}
        </div>
      )}
      {ruleNames.length > 0 && (
        <div style={{ fontSize: '.74em', marginBottom: 3 }}>
          <span style={{ fontWeight: 700 }}>{tFn(lang, 'prRules')}: </span>{ruleNames.join(', ')}
        </div>
      )}
      {keywords.length > 0 && (
        <div style={{ fontSize: '.74em', color: '#444' }}>
          <span style={{ fontWeight: 700 }}>{tFn(lang, 'prCategories')}: </span>{keywords.join(', ')}
        </div>
      )}
    </div>
  );
}

// ── Radar / spider chart ──────────────────────────────────────────────────────
function RadarChart({ labels, values, color, title, size = 190, subLabels }: {
  labels: string[]; values: number[]; color: string; title: string; size?: number; subLabels?: string[];
}) {
  const { language: lang } = useLanguage();
  const n   = labels.length;
  const cx  = size / 2;
  const cy  = size / 2;
  const rData  = size * 0.36;
  const rLabel = size * 0.48;
  const angle  = (i: number) => (Math.PI * 2 * i / n) - Math.PI / 2;
  const pt     = (i: number, frac: number) => [
    cx + frac * rData * Math.cos(angle(i)),
    cy + frac * rData * Math.sin(angle(i)),
  ] as [number, number];

  const fracs   = values.map(v => Math.min(Math.max(v, 0) / 10, 1));
  const dataPts = fracs.map((f, i) => pt(i, f));
  const poly    = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  const gridPath = (level: number) =>
    Array.from({ length: n }, (_, i) => pt(i, level))
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ') + 'Z';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.72em', textTransform: 'uppercase', letterSpacing: '.08em', color: '#555' }}>
        {title}
      </div>
      {subLabels && (
        <div style={{ fontSize: '.58em', color: '#999', fontStyle: 'italic' }}>
          {tFn(lang, 'prRadarCaption')}
        </div>
      )}
      <svg width={size} height={size} style={{ overflow: 'visible' }}>
        {[0.25, 0.5, 0.75, 1.0].map(lv => (
          <path key={lv} d={gridPath(lv)} fill="none"
            stroke={lv === 1 ? '#c8c0b4' : '#e0dbd0'}
            strokeWidth={lv === 1 ? 1.2 : 0.6} />
        ))}
        {Array.from({ length: n }, (_, i) => {
          const [x, y] = pt(i, 1);
          return <line key={i} x1={cx.toFixed(1)} y1={cy.toFixed(1)} x2={x.toFixed(1)} y2={y.toFixed(1)} stroke="#d8d0c8" strokeWidth={0.6} />;
        })}
        <polygon points={poly} fill={`${color}2a`} stroke={color} strokeWidth={2} strokeLinejoin="round" />
        {dataPts.map(([x, y], i) => (
          <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3} fill={color} />
        ))}
        {labels.map((label, i) => {
          const a  = angle(i);
          const lx = cx + rLabel * Math.cos(a);
          const ly = cy + rLabel * Math.sin(a);
          return (
            <g key={i}>
              <text x={lx.toFixed(1)} y={(ly - (subLabels ? 5 : 0)).toFixed(1)}
                textAnchor="middle" dominantBaseline="middle"
                fontSize="8.5" fontWeight="700" fontFamily="'Trebuchet MS', sans-serif" fill="#555">
                {label}
              </text>
              {subLabels && (
                <text x={lx.toFixed(1)} y={(ly + 7).toFixed(1)}
                  textAnchor="middle" dominantBaseline="middle"
                  fontSize="7" fontWeight="400" fontFamily="'Trebuchet MS', sans-serif" fill="#999">
                  {subLabels[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ── Stat helpers ──────────────────────────────────────────────────────────────
const parseMove    = (s: string) => { const m = (s ?? '').match(/(\d+)/); return m ? parseInt(m[1]) : 6; };
const parseNum     = (s: string) => { const m = (s ?? '').match(/(\d+)/); return m ? parseInt(m[1]) : 0; };
const parseSaveInv = (s: string) => { const m = (s ?? '').match(/(\d+)\+/); return m ? 7 - parseInt(m[1]) : 2; };

function unitStatValues(u: Unit): number[] {
  const st = u.models[0]?.stats ?? {};
  const move    = parseMove(st.M  ?? '6"');
  const attacks = parseNum(st.A   ?? '1');
  const tough   = u.is_vehicle
    ? Math.round((parseNum(st.FRONT ?? '10') + parseNum(st.SIDE ?? '10') + parseNum(st.REAR ?? '10')) / 3)
    : parseNum(st.T ?? '4');
  const wounds  = u.is_vehicle ? parseNum(st.HP ?? '3') * 2 : parseNum(st.W ?? '1');
  const save    = u.is_vehicle ? Math.min(parseSaveInv(st.FRONT ?? '3+'), 5) : parseSaveInv(st.SV ?? '4+');
  const shoot   = parseSaveInv(st.BS ?? '4+');
  return [move, attacks, tough, wounds, save, shoot];
}

const POWER_MAX = [14, 6, 10, 16, 5, 5];

// ── Equipment mod parsing ─────────────────────────────────────────────────────

// ── Summary page ──────────────────────────────────────────────────────────────
const COMP_SLOTS  = ['HQ', 'Troops', 'Elites', 'Fast Attack', 'Heavy Support', 'Transport', 'Flyers', 'Lords of War'] as const;
const COMP_LABELS = ['HQ', 'Troops', 'Elites', 'Fast Atk', 'Heavy', 'Transport', 'Flyers', 'LoW'];

function SummaryPage({ army, data, color, factionName, symbolUrl, slotMap }: {
  army: RosterEntry[]; data: FactionData; color: string; factionName: string; symbolUrl: string;
  slotMap: Map<string, string>;
}) {
  const { language: lang } = useLanguage();
  const storeState = useArmyStore.getState();
  const units = army.flatMap(item => {
    const u = resolveUnit(item, data);
    if (!u) return [];
    const pts = resolveUnitProfile(item, u, storeState, data).pts;
    const wPerModel = u.is_vehicle
      ? parseInt(u.models[0]?.stats.HP ?? '1')
      : parseInt(u.models[0]?.stats.W  ?? '1');
    const totalW = item.size * (isNaN(wPerModel) ? 1 : wPerModel);
    const slot = slotMap.get(item.id) ?? item.slot;
    return [{ item, u, pts, totalW, slot }];
  });

  const slotIdx  = (slot: string) => { const i = SLOT_ORDER.indexOf(slot as typeof SLOT_ORDER[number]); return i === -1 ? 99 : i; };
  const sortedBySlot = [...units].sort((a, b) => slotIdx(a.slot) - slotIdx(b.slot));
  const grandPts = units.reduce((s, x) => s + x.pts, 0);
  const grandW   = units.reduce((s, x) => s + x.totalW, 0);

  const compCountsForRadar = COMP_SLOTS.map(slot => {
    const effectiveSlot = slot === 'Transport' ? 'Dedicated Transport' : slot;
    return units.filter(x => x.slot === effectiveSlot && countsTowardOwnSlot(x.item, army)).length;
  });
  // Dedicated Transport has no fixed cap: the AOP is "0-ᵀ" = one transport per Infantry-type
  // selection. So the Transport axis max is the number of Infantry units in the army, not a flat 3
  // (which made a Mechanised army read "5/3").
  const infantryCount = army.filter(item => {
    const u = resolveUnit(item, data);
    return !!u && !u.is_vehicle && (u.unit_type ?? '').toLowerCase().includes('infantry');
  }).length;
  // The cap is the engagement's own AOP row, not a table of flat numbers: those were the Pitched
  // values for every battle size, so Skirmish read "2/6" Troops and Epic never showed its extra
  // detachments. A platoon member folded into its Command Squad's slot is not counted (it was,
  // which printed "7/6" for a legal six-selection list).
  const engagement = engagementFor(storeState.engagement, data.faction);
  const compMax = COMP_SLOTS.map(slot => {
    if (slot === 'Transport') return Math.max(infantryCount, 1);
    const cap = engagement.aop[(slot === 'Fast Attack' ? 'Fast Attack' : slot) as keyof typeof engagement.aop]?.[1] ?? 0;
    return Math.max(cap, 1);
  });
  const compValues = compCountsForRadar.map((count, i) => Math.min((count / compMax[i]) * 10, 10));
  const compSubLabels = compCountsForRadar.map((count, i) => `${count}/${compMax[i]}`);

  const statSums = [0, 0, 0, 0, 0, 0];
  let statCount  = 0;
  for (const { u } of units) {
    const vals = unitStatValues(u);
    vals.forEach((v, i) => { statSums[i] += v; });
    statCount++;
  }
  const powerValues = statCount === 0
    ? [0, 0, 0, 0, 0, 0]
    : statSums.map((s, i) => Math.min((s / statCount / POWER_MAX[i]) * 10, 10));
  const powerAvgs = statCount === 0 ? [0, 0, 0, 0, 0, 0] : statSums.map(s => s / statCount);
  const powerSubLabels = [
    `${powerAvgs[0].toFixed(1)}"`,
    powerAvgs[1].toFixed(1),
    powerAvgs[2].toFixed(1),
    powerAvgs[3].toFixed(1),
    `${(7 - powerAvgs[4]).toFixed(1)}+`,
    `${(7 - powerAvgs[5]).toFixed(1)}+`,
  ];

  return (
    <div style={{
      marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid',
      border: `1px solid ${color}55`,
      boxShadow: `0 2px 8px rgba(0,0,0,.18)`,
      overflow: 'hidden',
      ['--ac' as string]: color,
    }}>
      {/* Header */}
      <div style={{
        background: HDR_BG, color: '#fff',
        position: 'relative', overflow: 'hidden',
        padding: '8px 16px', display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', borderTop: `3px solid ${color}`,
      }}>
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${color}50 0%, transparent 55%)`, pointerEvents: 'none' }} />
        {symbolUrl && (
          <img src={symbolUrl} alt="" style={{
            position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
            height: '140%', opacity: .12, filter: 'invert(1) brightness(10)', pointerEvents: 'none',
          }} />
        )}
        <span style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '1.05em', textTransform: 'uppercase', letterSpacing: '.06em', position: 'relative', zIndex: 1 }}>
          {nm(factionName)} — {tFn(lang, 'prArmyOverview')}
        </span>
        <span style={{ fontSize: '.85em', opacity: .8, position: 'relative', zIndex: 1, fontFamily: CONDUIT, fontWeight: 700, letterSpacing: '.04em' }}>
          {grandPts} pts · {units.length} {tFn(lang, 'prUnitsWord')}
        </span>
      </div>

      <div style={{ display: 'flex', background: PARCHMENT }}>
        {/* Unit list */}
        <div style={{ flex: 1.4, borderRight: `2px solid ${color}33` }}>
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 2.6rem 3.2rem 3.2rem',
            background: `${color}0e`, fontFamily: CONDUIT, fontWeight: 800, fontSize: '.65em',
            padding: '3px 10px', color, letterSpacing: '.07em', textTransform: 'uppercase',
            borderBottom: `1px solid ${color}33`,
          }}>
            <span>{tFn(lang, 'prUnit')}</span>
            <span style={{ textAlign: 'right' }}>W</span>
            <span style={{ textAlign: 'right' }}>{tFn(lang, 'prPtsPerWound')}</span>
            <span style={{ textAlign: 'right' }}>{tFn(lang, 'ptsHeader')}</span>
          </div>

          {sortedBySlot.map((x, i) => (
            <div key={x.item.id} style={{
              display: 'grid', gridTemplateColumns: '1fr 2.6rem 3.2rem 3.2rem',
              padding: '2px 10px', fontSize: '.79em',
              background: i % 2 === 1 ? `${color}08` : '#fff',
              borderBottom: `1px dotted ${color}22`, color: '#111',
            }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontFamily: CONDUIT, fontSize: '.68em', color, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', width: '4.4em', flexShrink: 0 }}>
                  {slotLabel(lang, x.slot)}
                </span>
                {x.item.customName || nm(x.u.name)}
              </span>
              <span style={{ textAlign: 'right', color: '#666' }}>{x.totalW}</span>
              <span style={{ textAlign: 'right', color: '#666' }}>{x.totalW > 0 ? (x.pts / x.totalW).toFixed(1) : '—'}</span>
              <span style={{ textAlign: 'right', fontWeight: 700 }}>{x.pts}</span>
            </div>
          ))}

          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 2.6rem 3.2rem 3.2rem',
            padding: '3px 10px', fontSize: '.79em',
            background: color, color: '#fff', fontWeight: 800, fontFamily: CONDUIT,
            letterSpacing: '.04em', textTransform: 'uppercase',
          }}>
            <span>{tFn(lang, 'prTotal')}</span>
            <span style={{ textAlign: 'right' }}>{grandW}</span>
            <span style={{ textAlign: 'right' }}>{grandW > 0 ? (grandPts / grandW).toFixed(1) : '—'}</span>
            <span style={{ textAlign: 'right' }}>{grandPts}</span>
          </div>
        </div>

        {/* Radar charts */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-evenly', padding: '8px 4px', borderRight: `2px solid ${color}33`, background: '#fff' }}>
          <RadarChart title={tFn(lang, 'prUnitComposition')} labels={COMP_SLOTS.map(sl => slotLabel(lang, sl))} values={compValues} subLabels={compSubLabels} color={color} size={185} />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-evenly', padding: '8px 4px', background: '#fff' }}>
          <RadarChart title={tFn(lang, 'prArmyPower')} labels={[tFn(lang, 'prAxisMove'), tFn(lang, 'prAxisAttacks'), tFn(lang, 'prAxisTough'), tFn(lang, 'prAxisWounds'), tFn(lang, 'prAxisSave'), tFn(lang, 'prAxisShoot')]} values={powerValues} subLabels={powerSubLabels} color={color} size={185} />
        </div>
      </div>
    </div>
  );
}

// ── Cover / muster sheet (pure CSS — no background image) ────────────────────
function CoverPage({ army, color, factionName, armyName, engagement, archetype, legacy, legacy2, traits, totalPts, pointLimit, symbolUrl, slotMap }: {
  army: RosterEntry[]; color: string; factionName: string;
  armyName: string; engagement: string; archetype: string | null;
  legacy: string | null; legacy2: string | null; traits: string[]; totalPts: number; pointLimit: number;
  symbolUrl: string; slotMap: Map<string, string>;
}) {
  const { language: lang } = useLanguage();
  const compCounts = COMP_SLOTS.map(slot => {
    const eff = slot === 'Transport' ? 'Dedicated Transport' : slot;
    return army.filter(i => (slotMap.get(i.id) ?? i.slot) === eff && countsTowardOwnSlot(i, army)).length;
  });
  const configRows: [string, string][] = [
    [tFn(lang, 'engagement'), engName((k) => tFn(lang, k), engagement)],
    [tFn(lang, 'points'), `${totalPts} / ${pointLimit}`],
    ...(archetype ? [[tFn(lang, 'archetype'), nm(archetype)] as [string, string]] : []),
    ...(legacy ? [[tFn(lang, 'legacy'), nm(legacy) + (legacy2 ? ` / ${nm(legacy2)}` : '')] as [string, string]] : []),
    ...(traits.length > 0 ? [[tFn(lang, 'prTraits'), traits.map(nm).join(', ')] as [string, string]] : []),
  ];
  const fillIn = [tFn(lang, 'prPlayer'), tFn(lang, 'prWarlord')];

  return (
    <div style={{
      marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid', pageBreakAfter: 'always',
      border: `1px solid ${color}55`,
      boxShadow: `0 4px 16px rgba(0,0,0,.25)`,
      overflow: 'hidden',
      ['--ac' as string]: color,
    }}>

      {/* ══ HERO HEADER — CSS-only, no image ══ */}
      <div style={{
        position: 'relative', overflow: 'hidden',
        background: HDR_BG,
        borderTop: `5px solid ${color}`,
        minHeight: 170,
      }}>
        {/* Bold diagonal color gradient */}
        <div style={{
          position: 'absolute', inset: 0,
          background: `linear-gradient(130deg, ${color}72 0%, ${color}30 42%, transparent 68%)`,
          pointerEvents: 'none',
        }} />
        {/* Secondary atmosphere glow */}
        <div style={{
          position: 'absolute', inset: 0,
          background: `radial-gradient(ellipse at 12% 60%, ${color}30 0%, transparent 60%)`,
          pointerEvents: 'none',
        }} />
        {/* Subtle horizontal scanline accent */}
        <div style={{
          position: 'absolute', left: 0, right: 0, bottom: '30%', height: 1,
          background: `linear-gradient(90deg, ${color}55, ${color}22, transparent)`,
          pointerEvents: 'none',
        }} />
        {/* Large faction symbol — right side */}
        {symbolUrl && (
          <img src={symbolUrl} alt="" style={{
            position: 'absolute', right: '5%', top: '50%', transform: 'translateY(-50%)',
            height: '82%', maxHeight: 140, opacity: .22,
            filter: 'invert(1) brightness(10)', pointerEvents: 'none',
          }} />
        )}
        <div style={{ position: 'relative', zIndex: 1, padding: '26px 190px 22px 26px' }}>
          <div style={{ fontFamily: CONDUIT, color: `${color}cc`, fontSize: '.74em', textTransform: 'uppercase', letterSpacing: '.24em', fontWeight: 800 }}>
            {nm(factionName)}
          </div>
          <div style={{ fontFamily: CONDUIT, color: '#fff', fontSize: '2.7em', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.02em', lineHeight: 1.01, marginTop: 7 }}>
            {armyName || tFn(lang, 'prArmyRoster')}
          </div>
          {/* Colored accent bar under name */}
          <div style={{ width: 80, height: 3, background: color, marginTop: 10, marginBottom: 8, opacity: .85 }} />
          <div style={{ fontFamily: CONDUIT, color: 'rgba(255,255,255,.68)', fontSize: '.96em', fontWeight: 700, letterSpacing: '.05em' }}>
            {totalPts} / {pointLimit} pts  ·  {army.length} {tFn(lang, 'prUnitsWord')}
          </div>
        </div>
      </div>

      {/* ══ CONTENT ROW ══ */}
      <div style={{ display: 'flex', alignItems: 'stretch', background: PARCHMENT }}>

        {/* Config column */}
        <div style={{ flex: 1.2, borderRight: `2px solid ${color}33`, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.7em', textTransform: 'uppercase', letterSpacing: '.12em', color, marginBottom: 2 }}>
            {tFn(lang, 'prConfiguration')}
          </div>
          {configRows.map(([label, value]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: `1px dotted ${color}44`, paddingBottom: 4 }}>
              <span style={{ fontWeight: 700, fontSize: '.7em', textTransform: 'uppercase', color: '#777', letterSpacing: '.05em' }}>{label}</span>
              <span style={{ fontWeight: 700, fontSize: '.84em', color: '#111' }}>{value}</span>
            </div>
          ))}
          <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.7em', textTransform: 'uppercase', letterSpacing: '.12em', color, marginTop: 4, marginBottom: 2 }}>
            {tFn(lang, 'prMatchInfo')}
          </div>
          {fillIn.map(label => (
            <div key={label} style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: '.7em', textTransform: 'uppercase', color: '#777', letterSpacing: '.05em', whiteSpace: 'nowrap' }}>{label}:</span>
              <span style={{ flex: 1, borderBottom: `1px solid ${color}55`, height: '1.1em' }} />
            </div>
          ))}
        </div>

        {/* Force composition column */}
        <div style={{ flex: 1, padding: '14px 18px', background: '#fff' }}>
          <div style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.7em', textTransform: 'uppercase', letterSpacing: '.12em', color, marginBottom: 8 }}>
            {tFn(lang, 'prForceComposition')}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', rowGap: 5, columnGap: 10 }}>
            {COMP_LABELS.map((label, i) => compCounts[i] > 0 ? (
              <Fragment key={label}>
                <span style={{ fontSize: '.8em', color: '#333', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {SLOT_ICONS[COMP_SLOTS[i] === 'Transport' ? 'Dedicated Transport' : COMP_SLOTS[i]] && (
                    <img
                      src={SLOT_ICONS[COMP_SLOTS[i] === 'Transport' ? 'Dedicated Transport' : COMP_SLOTS[i]]}
                      alt="" style={{ width: 12, height: 12, opacity: .5 }}
                    />
                  )}
                  {slotLabel(lang, COMP_SLOTS[i])}
                </span>
                <span style={{ fontFamily: CONDUIT, fontSize: '.82em', fontWeight: 800, color, textAlign: 'right' }}>{compCounts[i]}</span>
              </Fragment>
            ) : null)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Slot divider ──────────────────────────────────────────────────────────────
function SlotDivider({ slot, color }: { slot: string; color: string }) {
  const { language: lang } = useLanguage();
  const iconSrc = SLOT_ICONS[slot];
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', margin: '10px 0 6px', breakInside: 'avoid', breakAfter: 'avoid', pageBreakAfter: 'avoid' }}>
      {/* Left bookmark */}
      <div style={{ width: 5, background: color, borderRadius: '3px 0 0 3px', flexShrink: 0 }} />
      {/* Label chip */}
      <div style={{
        background: `${color}1a`, padding: '3px 14px 3px 11px',
        display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0,
      }}>
        {iconSrc && (
          <img src={iconSrc} alt="" style={{ width: 14, height: 14, opacity: .72 }} />
        )}
        <span style={{
          fontFamily: CONDUIT, fontWeight: 800, fontSize: '.9em',
          textTransform: 'uppercase', letterSpacing: '.15em', color,
        }}>
          {slotLabel(lang, slot)}
        </span>
      </div>
      {/* Fading line */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', paddingLeft: 0 }}>
        <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${color}55, transparent)` }} />
      </div>
    </div>
  );
}

// ── Detachment header (separates the Allied Detachment from the primary army) ──
function DetachmentHeader({ label, color }: { label: string; color: string }) {
  return (
    <div style={{
      margin: '30px 0 6px', breakInside: 'avoid', pageBreakInside: 'avoid',
      background: HDR_BG, color: '#fff', borderTop: `3px solid ${color}`,
      padding: '8px 16px', position: 'relative', overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${color}55 0%, transparent 55%)`, pointerEvents: 'none' }} />
      <span style={{
        position: 'relative', zIndex: 1, fontFamily: CONDUIT, fontWeight: 800,
        textTransform: 'uppercase', letterSpacing: '.14em', fontSize: '.95em',
      }}>{label}</span>
    </div>
  );
}

// ── Compact list view ─────────────────────────────────────────────────────────
function CompactList({ army, data, color }: { army: RosterEntry[]; data: FactionData; color: string }) {
  const { language: lang } = useLanguage();
  const storeState = useArmyStore.getState();
  const slotIdx = (slot: string) => { const i = SLOT_ORDER.indexOf(slot as typeof SLOT_ORDER[number]); return i === -1 ? 99 : i; };
  // Effective slot (archetype troopsRemap — e.g. Windhost → Windriders as Troops), matching the builder.
  const effOf = (item: RosterEntry): string => {
    const u = resolveUnit(item, data);
    return u ? resolveUnitProfile(item, u, storeState, data).effectiveSlot : item.slot;
  };
  const sorted  = [...army].sort((a, b) => slotIdx(effOf(a)) - slotIdx(effOf(b)));
  let grand   = 0;
  let lastSlot = '';
  const rows: ReactElement[] = [];

  for (const item of sorted) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const eff = effOf(item);
    const rpRow = resolveUnitProfile(item, u, storeState, data);
    const pts = rpRow.pts;
    grand += pts;
    const wargear = [
      ...item.armory.map(a => a.itemName),
      ...item.traits.map(tr => tr.name),
      ...item.powers.filter(p => p.powerName !== '__discipline__').map(p => p.powerName),
      ...item.prayers,
    ];
    if (eff !== lastSlot) {
      lastSlot = eff;
      rows.push(
        <div key={`s-${eff}`} style={{
          background: color, color: '#fff',
          fontFamily: CONDUIT, fontWeight: 800, fontSize: '.7em',
          textTransform: 'uppercase', letterSpacing: '.08em',
          padding: '3px 10px', marginTop: rows.length ? 4 : 0,
        }}>
          {eff}
        </div>
      );
    }
    rows.push(
      <div key={item.id} style={{
        display: 'flex', justifyContent: 'space-between', gap: 10,
        padding: '4px 10px', borderBottom: `1px dotted ${color}33`,
        breakInside: 'avoid',
      }}>
        <div style={{ flex: 1 }}>
          <span style={{ fontWeight: 700, fontSize: '.85em', color: '#111' }}>
            {item.customName || nm(u.name)}{rpRow.variant ? ` › ${nm(rpRow.variant.name)}` : ''}
          </span>
          <span style={{ fontSize: '.74em', color: '#888', marginLeft: 6 }}>{buildModelCountLabel(item, u)}</span>
          {wargear.length > 0 && (
            <div style={{ fontSize: '.72em', color: '#666', lineHeight: 1.4, marginTop: 1 }}>{wargear.join(', ')}</div>
          )}
        </div>
        <span style={{ fontFamily: CONDUIT, fontWeight: 800, fontSize: '.88em', color, whiteSpace: 'nowrap' }}>{pts}</span>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 20, border: `1px solid ${color}55`, overflow: 'hidden', background: '#fff', ['--ac' as string]: color }}>
      {rows}
      <div style={{
        display: 'flex', justifyContent: 'space-between', padding: '5px 10px',
        background: color, color: '#fff',
        fontFamily: CONDUIT, fontWeight: 800, fontSize: '.88em',
        textTransform: 'uppercase', letterSpacing: '.06em',
      }}>
        <span>{tFn(lang, 'prTotal')}</span><span>{grand} pts</span>
      </div>
    </div>
  );
}

// ── Print View root ───────────────────────────────────────────────────────────
export function PrintView({ onClose }: { onClose: () => void }) {
  const { data, army, archetype, legacy, legacy2, pointLimit, engagement, hqMark, armyName,
          alliedFaction, alliedData, supplementData, traitPool, experimental } = useArmyStore();
  const { language: rootLang } = useLanguage();
  const [mode, setMode] = useState<'cards' | 'simple' | 'list'>('cards');
  const [paperSize, setPaperSize] = usePaperSize();
  // These two live ABOVE the early return on purpose. They used to sit ~140 lines further down,
  // below `if (!data) return null` -- the same shape that white-screened the whole app from
  // AlliedDetachmentPanel on 2026-09-21. Hooks must run in the same order on every render, so a
  // component that returns before reaching one calls a different number of them the moment the
  // condition flips. Latent here (the print view only opens once data is loaded) and fixed
  // anyway, because latent is a bug waiting for a new caller.
  const printableRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (data && printableRef.current) paginate(printableRef.current, paperSize);
  });
  if (!data) return null;

  // The FULL FactionData (WITH armory) an item's armory items should be looked up in. `data.allied`
  // only carries stripped unit data, so allied/supplement items need the real allied/supplement
  // FactionData or their descriptions never print.
  const armoryDataFor = (factionSource?: string): FactionData => {
    if (!factionSource) return data;
    if (factionSource === alliedFaction && alliedData) return alliedData;
    return supplementData[factionSource] ?? data;
  };
  // True allied-detachment unit (not an integrated supplement like Assassins/Horus Heresy) — these
  // print in their own "Allied Detachment" section.
  const isAlliedDetachmentItem = (i: RosterEntry) =>
    !!(alliedFaction && isAlliedEntry(i, alliedFaction));
  const alliedFactionName = alliedData?.faction ?? alliedFaction ?? 'Allied Detachment';

  const rule         = getArchetypeRule(archetype);
  const forcedMark   = rule?.forcedMark ? rule.forcedMark as ChaosMark : null;
  const dominantMark = forcedMark ?? (hqMark !== 'Undivided' ? hqMark : null);
  const primaryColor = getThemeColor(data.faction, dominantMark);
  const symbolUrl    = getCardSymbol(data.faction, archetype, legacy, legacy2);

  const storeState = useArmyStore.getState();
  const totalPts = army.reduce((s, item) => {
    const u = resolveUnit(item, data);
    return s + (u ? resolveUnitProfile(item, u, storeState, data).pts : 0);
  }, 0);

  // Effective slot per item (archetype troopsRemap/demote — e.g. Windhost makes Windriders Troops).
  // The builder categorises units by resolveUnitProfile's effectiveSlot; the printout must match it
  // or a remapped unit still prints under its base slot (Windriders → Fast Attack) and the
  // composition counts disagree with the builder. Reported for Windhost/Windriders.
  const slotMap = new Map<string, string>();
  for (const item of army) {
    const u = resolveUnit(item, data);
    slotMap.set(item.id, u ? resolveUnitProfile(item, u, storeState, data).effectiveSlot : item.slot);
  }
  const slotOf = (i: RosterEntry) => slotMap.get(i.id) ?? i.slot;

  const allSpecialRules = new Map<string, string | null>();
  const addRule = (name: string, desc: string | null) => {
    if (!allSpecialRules.has(name)) allSpecialRules.set(name, desc);
  };

  const parseGeneric = (raw: string) => {
    const trimmed  = localiseAbility(raw).trim();
    const colonIdx = trimmed.indexOf(': ');
    if (colonIdx > 0 && colonIdx < 70 && trimmed.length - colonIdx > 10) {
      addRule(nm(trimmed.slice(0, colonIdx).trim()), trimmed.slice(colonIdx + 2).trim());
      return;
    }
    for (const token of trimmed.split(',')) {
      const t = token.trim();
      if (!t) continue;
      if (NON_RULE_TOKENS.has(t.toLowerCase())) continue;
      const found = lookupRuleGeneric(t);
      if (found) addRule(nm(found.displayName), found.description);
      else addRule(nm(t), null);
    }
  };

  for (const item of army) {
    const u = resolveUnit(item, data);
    if (!u) continue;

    for (const ab of u.abilities) {
      if (/^\d+$/.test(ab.trim())) continue;
      parseGeneric(ab);
    }
    // The unit type's own rules ("Monstrous Infantry: cannot be joined by a Character, +2 on Armor penetration in melee..."), the reminder the card shows on hover.
    for (const part of String(u.unit_type ?? '').split(',')) {
      const ut = lookupUnitType(part);
      if (ut) addRule(nm(ut.name), ut.description);
    }

    const optWpnNames = new Set<string>();
    for (const g of u.option_groups)
      for (const c of g.choices)
        if (u.weapons.some(w => w.name === c.name)) optWpnNames.add(c.name);
    const selWpnNames = new Set<string>();
    for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
      const g = u.option_groups[Number(gi)];
      if (!g) continue;
      for (const [ci, qty] of Object.entries(ch)) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (choice && optWpnNames.has(choice.name)) selWpnNames.add(choice.name);
      }
    }
    const rpForRules = resolveUnitProfile(item, u, storeState, data);
    // Abilities shown by NAME on the cards (marks, Deep strike, psyker, granted/option abilities)
    // get their full text collected here so the end-of-sheet Special Rules section explains them.
    for (const ab of rpForRules.injectedAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    for (const ab of rpForRules.optionAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    for (const ab of rpForRules.equipMods.grantedAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    // Abilities a TRAIT hands out (Dark Eldar Torturous Efficiency: Rending(5+) on every weapon; Necron Awakened by Murder: Frenzy) are on the
    // cards but were never collected, so the Special Rules section did not explain them (Discord, 2026-10-24).
    for (const ta of rpForRules.traitAbilities ?? []) parseGeneric(ta.desc ? `${ta.name}: ${ta.desc}` : ta.name);
    for (const ta of rpForRules.traitWeaponAbilities ?? []) parseGeneric(ta.name);
    for (const m of [rpForRules.weaponTraitMap, rpForRules.championWeaponTraitMap])
      for (const list of (m ? [...m.values()] : [])) for (const ab of list) parseGeneric(ab);
    // Veteran abilities / traits are printed on the card by NAME; their rule text belongs in the
    // Special Rules section too (Discord: "descriptions of Veteran abilities do not show in Print").
    const traitSource = armoryDataFor(item.factionSource);
    for (const tr of item.traits) {
      const def = traitSource.traits.find(d => d.name === tr.name) ?? data.traits.find(d => d.name === tr.name);
      if (def?.desc) addRule(tr.name, def.desc);
    }
    const shownWeapons = rpForRules.weapons
      .filter(w => !optWpnNames.has(w.name) || selWpnNames.has(w.name));
    for (const w of shownWeapons) {
      if (w.abilities && w.abilities !== '-') parseGeneric(w.abilities);
      if (w.type) {
        const wt = lookupWeaponType(w.type);
        if (wt) addRule(nm(wt.displayName), wt.description);
      }
    }

    for (const sel of item.armory) {
      const arm = findArmoryItem(armoryDataFor(item.factionSource), sel.itemName, data);
      if (!arm) continue;
      if (sel.section === 'daemon_weapons') {
        if (isWeaponTrait(arm.desc)) {
          for (const gain of extractWeaponGains(arm.desc)) parseGeneric(gain);
        } else {
          if (arm.desc) addRule(sel.itemName, arm.desc);
        }
        continue;
      }
      if (sel.section === 'equipment') {
        if (arm.desc) addRule(sel.itemName, arm.desc);
        continue;
      }
      if (arm.profiles && arm.profiles.length > 0) {
        for (const p of arm.profiles) {
          if (p.abilities && p.abilities !== '-') parseGeneric(p.abilities);
        }
      } else if (arm.range) {
        if (arm.abilities && arm.abilities !== '-') parseGeneric(arm.abilities);
      } else {
        if (arm.desc) addRule(sel.itemName, arm.desc);
      }
    }
  }

  // Render into a portal at <body> (outside #root) so printing can simply hide #root and leave only
  // this sheet. Printing the overlay in-place made a position:fixed ancestor repeat on every page
  // (the "same page over and over" bug) and left blank pages from the app shell behind it.
  // overflow-x-hidden on #pv-root: the toolbar below used to be a single non-wrapping row, so on a
  // phone it made this overlay wider than the viewport. The printable area is fluid and stayed at
  // viewport width, which is why the card looked "cut off on the right" with the SV/invuln columns
  // unreachable (Discord 2026-07-18, Firefox/Android) — scrolling right only revealed empty
  // background. The toolbar now wraps, and this guards against any future wide child.
  // A rule that GRANTS other rules from a list ("Power Through Pain: ... Aegis(4+), Berserk(5+), Furious Charge, +1 Initiative ...") lists them without saying what
  // they do; the printout now carries the ones that are rules of the book too (Discord, Ed, 2026-11-13: "it would be really good if they populated as well").
  for (const [ruleName, ruleDesc] of [...allSpecialRules.entries()]) {
    if (!ruleDesc || !/^power through pain$/i.test(ruleName)) continue;
    for (const piece of ruleDesc.replace(/^[^:(]*[:(]/, '').split(/[,;]/)) {
      const token = piece.replace(/\)?\.?$/, '').replace(/\band\b/i, '').trim();
      if (!token || /^[+-]/.test(token)) continue;
      const found = lookupRuleGeneric(token);
      if (found && !allSpecialRules.has(nm(found.displayName))) allSpecialRules.set(nm(found.displayName), found.description);
    }
  }

  // Explicit pagination. Every card already carries `break-inside: avoid`, which Blink honours
  // and WebKit ignores, so iPhone printouts split a datasheet down the middle (Discord report,
  // and still broken after a `display: table` workaround). Rather than send another hint the
  // engine may drop, measure the blocks and write a real `page-break-after` where a page fills
  // up -- a CSS2 property every engine has honoured for decades, and one this file already uses
  // for the cover page. Re-runs whenever the content or the paper size changes.
  return createPortal((
    <div id="pv-root" className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden" style={{ background: '#18171a' }}>
      {/* Toolbar — wraps on narrow screens so it can never force horizontal overflow */}
      <div className="print:hidden sticky top-0 z-10 bg-zinc-900 border-b border-zinc-700 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span className="text-amber-400 font-bold text-xs sm:text-sm uppercase tracking-widest">{nm(data.faction)}</span>
          <span className="text-zinc-400 text-xs sm:text-sm whitespace-nowrap">{totalPts} / {pointLimit} pts</span>
          {archetype && <span className="text-zinc-500 text-xs hidden sm:inline">{archetype}</span>}
          {legacy && <span className="text-zinc-500 text-xs hidden sm:inline">{legacy}{legacy2 ? ` · ${legacy2}` : ''}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 ml-auto min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-1 sm:mr-1">
            {(['cards', 'simple', 'list'] as const).map(m => (
              <button key={m} onClick={() => setMode(m)}
                className={`px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs uppercase tracking-wide border transition-colors ${mode === m ? 'bg-amber-800 border-amber-600 text-white' : 'bg-zinc-700 border-zinc-600 text-zinc-300 hover:bg-zinc-600'}`}>
                {m === 'cards' ? tFn(rootLang, 'prModeCards') : m === 'simple' ? tFn(rootLang, 'prModeSimple') : tFn(rootLang, 'prModeList')}
              </button>
            ))}
          </div>
          <PaperSizeToggle size={paperSize} onChange={setPaperSize} />
          {/* Tabletop Simulator: downloads the army fully RESOLVED (final stats, weapons, rules)
              so the TTS mod stays a dumb renderer and never needs a copy of the codex. */}
          <button onClick={() => downloadTtsExport(storeState, data)}
            title={tFn(rootLang, 'ttsButtonTitle')}
            className="px-3 sm:px-4 py-1.5 bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-zinc-200 text-xs sm:text-sm uppercase tracking-wide transition-colors">
            TTS
          </button>
          <button onClick={() => window.print()}
            className="px-3 sm:px-4 py-1.5 bg-amber-800 hover:bg-amber-700 border border-amber-600 text-white text-xs sm:text-sm uppercase tracking-wide transition-colors">
            {tFn(rootLang, 'print')}
          </button>
          <button onClick={onClose}
            className="px-3 sm:px-4 py-1.5 bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-zinc-200 text-xs sm:text-sm uppercase tracking-wide transition-colors">
            {tFn(rootLang, 'back')}
          </button>
        </div>
      </div>

      <PaperSizeCss size={paperSize} />

      {/* Printable area */}
      <div id="pv-printable" ref={printableRef} className="max-w-3xl mx-auto px-4 py-6"
        style={{ background: '#fff', minHeight: '100vh' }}>

        {army.length > 0 && (
          <CoverPage army={army} color={primaryColor} factionName={data.faction}
            armyName={armyName} engagement={engagement} archetype={archetype}
            legacy={legacy} legacy2={legacy2} traits={traitPool} totalPts={totalPts} pointLimit={pointLimit}
            symbolUrl={symbolUrl} slotMap={slotMap} />
        )}

        {army.length > 0 && (
          <SummaryPage army={army} data={data} color={primaryColor} factionName={data.faction} symbolUrl={symbolUrl} slotMap={slotMap} />
        )}

        {mode === 'list' && army.length > 0 && (
          <CompactList army={army} data={data} color={primaryColor} />
        )}

        {(mode === 'cards' || mode === 'simple') && (() => {
          const bySlot = (a: RosterEntry, b: RosterEntry) => {
            const ai = SLOT_ORDER.indexOf(slotOf(a) as typeof SLOT_ORDER[number]);
            const bi = SLOT_ORDER.indexOf(slotOf(b) as typeof SLOT_ORDER[number]);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
          };
          // Split into the primary army and a separate Allied Detachment section.
          const primaryUnits = army.filter(i => !isAlliedDetachmentItem(i));
          const alliedUnits  = army.filter(isAlliedDetachmentItem);
          const renderGroup = (units: RosterEntry[]) => {
            let lastSlot = '';
            return [...units].sort(bySlot).map(item => {
              const eff = slotOf(item);
              const showDivider = eff !== lastSlot;
              lastSlot = eff;
              return (
                <Fragment key={item.id}>
                  {showDivider && <SlotDivider slot={eff} color={primaryColor} />}
                  {mode === 'cards'
                    ? <UnitPrintCard item={item} data={data} armoryData={armoryDataFor(item.factionSource)} />
                    : <SimpleUnitCard item={item} data={data} armoryData={armoryDataFor(item.factionSource)} />}
                </Fragment>
              );
            });
          };
          return (
            <>
              {renderGroup(primaryUnits)}
              {alliedUnits.length > 0 && (
                <>
                  <DetachmentHeader label={`Allied Detachment — ${alliedFactionName}`} color={primaryColor} />
                  {renderGroup(alliedUnits)}
                </>
              )}
            </>
          );
        })()}

        {/* Archetype rules block. Used to always render (as "Army Configuration") whenever
            engagement/archetype/legacy/traits existed — which is nearly always — repeating
            Engagement/Archetype/Legacy/Traits/Points verbatim from the Cover Page's own
            `configRows` a few pages earlier. Player-survey feedback (screenshot): "redundant and
            can lead to a wasted page" — a small block landing at the bottom of a mostly-full page
            gets pushed whole to a fresh page (pageBreakInside: avoid can't split it), leaving most
            of that page blank. The one thing here that ISN'T shown anywhere else is `rule.notes`
            (archetype-specific play notes) — kept, but the block now only exists when there's
            actually a note to show, instead of unconditionally repeating the cover page. */}
        {rule?.notes && rule.notes.length > 0 && (
          <div style={{
            marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid',
            border: `1px solid ${primaryColor}55`, overflow: 'hidden',
            ['--ac' as string]: primaryColor,
          }}>
            <div style={{
              background: HDR_BG, color: '#fff',
              padding: '6px 14px', borderTop: `3px solid ${primaryColor}`,
              fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
              letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
            }}>
              <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${primaryColor}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
              <span style={{ position: 'relative', zIndex: 1 }}>{tFn(rootLang, 'prArchetypeRules')}</span>
            </div>
            <div style={{ padding: '8px 14px', background: PARCHMENT }}>
              {rule.notes.map((note, ni) => (
                <div key={ni} style={{ fontSize: '.82em', color: '#111', lineHeight: 1.45, marginBottom: 3 }}>{note}</div>
              ))}
            </div>
          </div>
        )}

        {/* Imperial Guard's own "Officer Orders" mechanic — the player-survey request this was
            actually about ("having a cheat sheet for all the imperial guard officer orders you
            have access to"). This is a DIFFERENT thing from the Command Phase Orders card below:
            those are the universal order-TOKENS every faction assigns (Advance/Charge/etc); IG's
            Officers additionally issue named ORDERS from this list (Rigzar: "el se refiere a la
            habilidad de IG de ordenes, ellos tienen una" — correcting an initial build of only
            the universal card). Verbatim from the canonical .ods's own "Orders" sheet
            (`node scripts/_tmp_ods_dump.cjs "Codex/Imperial Guard 1.04.ods" "Orders"`), structured
            in `codex_imperial_guard/special-abilities.ts`. The 9 Infantry + 3 Vehicle orders are
            always available to any IG army; only 1 of the 6 Legacy Orders is ever actually
            unlocked (whichever Legacy the army took), so — same lesson as the Cryptek fix earlier
            this session — only THAT one is shown, not all 6. */}
        {data.faction === 'Imperial Guard' && (() => {
          const activeLegacyOrders = IG_LEGACY_ORDERS.filter(o => o.legacyGrant === legacy || o.legacyGrant === legacy2);
          return (
            <div style={{
              marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid',
              border: `1px solid ${primaryColor}55`, overflow: 'hidden',
              ['--ac' as string]: primaryColor,
            }}>
              <div style={{
                background: HDR_BG, color: '#fff',
                padding: '6px 14px', borderTop: `3px solid ${primaryColor}`,
                fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
                letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
              }}>
                <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${primaryColor}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
                <span style={{ position: 'relative', zIndex: 1 }}>{tFn(rootLang, 'prOfficerOrders')}</span>
              </div>
              <div style={{
                padding: '6px 14px', background: PARCHMENT,
                columnCount: 2, columnGap: 20,
              }}>
                {([
                  [tFn(rootLang, 'prOrdersInfantry'), IG_INFANTRY_ORDERS],
                  [tFn(rootLang, 'prOrdersVehicles'), IG_VEHICLE_ORDERS],
                  [tFn(rootLang, 'prOrdersLegacy'), activeLegacyOrders],
                ] as [string, OfficerOrderEntry[]][]).filter(([, list]) => list.length > 0).flatMap(([label, list]) => [
                  // The sheet files the orders under "Infantry (Creatures)" and "Vehicles"; the printout ran
                  // them together, so a reader could not tell which orders a vehicle may be given
                  // (Dominic: "some orders are creature / vehicle only").
                  <div key={'hdr-' + label} style={{
                    breakInside: 'avoid', breakAfter: 'avoid', fontFamily: CONDUIT, fontWeight: 800,
                    textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.72em',
                    color: primaryColor, borderBottom: `1px solid ${primaryColor}66`, margin: '4px 0 6px',
                  }}>{label}</div>,
                  ...list.map((o: OfficerOrderEntry) => (
                  <div key={o.name} style={{
                    breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.3,
                    color: '#222', marginBottom: 7,
                    paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55`,
                  }}>
                    <div style={{ fontWeight: 700 }}>
                      {nm(o.name)}
                      {o.legacyGrant && <span style={{ fontWeight: 400, color: '#777' }}> ({o.legacyGrant})</span>}
                    </div>
                    <div style={{ color: '#777', fontStyle: 'italic', marginBottom: 1 }}>{o.when}</div>
                    <div style={{ color: '#555' }}>{o.effect}</div>
                  </div>
                  )),
                ])}
              </div>
            </div>
          );
        })()}

        {/* Note: the universal Command Phase Orders (Advance/Charge/etc) deliberately do NOT get
            their own section here — Rigzar: "las command phase orders solo deben aparecer en la
            cheat sheet" (only in the Field Manual's combined Quick Rules document, not repeated
            per-army in this export). Imperial Guard's own named Officer Orders above are
            army-specific (gated by faction + Legacy) and stay here; the universal token system is
            Core Rules reference material that belongs in the standalone Field Manual instead. */}

        {/* The army-wide rules of the codex (its Index "Special rules": Tyranids' Shadow in the Warp, Orks' Waaagh!...). They are not on any unit card, so a printed list never showed them. */}
        {(FACTION_INDEX_RULES[data.faction] ?? []).length > 0 && (
          <div style={{
            marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid',
            border: `1px solid ${primaryColor}55`, overflow: 'hidden',
            ['--ac' as string]: primaryColor,
          }}>
            <div style={{
              background: HDR_BG, color: '#fff',
              padding: '6px 14px', borderTop: `3px solid ${primaryColor}`,
              fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
              letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
            }}>
              <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${primaryColor}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
              <span style={{ position: 'relative', zIndex: 1 }}>{tFn(rootLang, 'prArmyRules')}</span>
            </div>
            <div style={{ padding: '6px 14px', background: PARCHMENT, columnCount: 2, columnGap: 20 }}>
              {(FACTION_INDEX_RULES[data.faction] ?? []).map(r => (
                <div key={r.name} style={{ breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.3, color: '#222', marginBottom: 7, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                  <div style={{ fontWeight: 700 }}>{nm(r.name)}</div>
                  <div style={{ color: '#555' }}>{localiseAbility(r.text)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* The codex's experimental rules, only for an army labelled Experimental (the player's preference was on). They are optional and still being playtested. */}
        {experimental && experimentalRulesFor(data.faction).length > 0 && (
          <div style={{ marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid', border: '1px dashed #a21caf', overflow: 'hidden' }}>
            <div style={{ background: '#701a75', color: '#fff', padding: '6px 14px', fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.85em' }}>
              {tFn(rootLang, 'experimentalRulesHeading')}
            </div>
            <div style={{ padding: '6px 14px', background: PARCHMENT }}>
              {experimentalRulesFor(data.faction).map(r => (
                <div key={r.name} style={{ fontSize: '.77em', lineHeight: 1.3, color: '#222', marginBottom: 7 }}>
                  <div style={{ fontWeight: 700 }}>{nm(r.name)}</div>
                  <div style={{ color: '#555' }}>{localiseAbility(r.text)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* The General psychic disciplines: hard to find in the builder, and a printed list had no trace of them (Discord, Dave, 2026-11-13). Shown whenever the army has a psyker. */}
        {armyHasGeneralDisciplines(army, data) && (
          <div style={{
            marginBottom: 20, border: `1px solid ${primaryColor}55`, overflow: 'hidden',
            ['--ac' as string]: primaryColor,
          }}>
            <div style={{
              background: HDR_BG, color: '#fff',
              padding: '6px 14px', borderTop: `3px solid ${primaryColor}`,
              fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
              letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
            }}>
              <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${primaryColor}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
              <span style={{ position: 'relative', zIndex: 1 }}>{tFn(rootLang, 'prGeneralPsychic')}</span>
            </div>
            <div style={{ padding: '6px 14px', background: PARCHMENT, columnCount: 2, columnGap: 20 }}>
              {Object.entries(GENERAL_DISCIPLINES).flatMap(([disc, powers]) => [
                <div key={'gd-' + disc} style={{
                  breakInside: 'avoid', breakAfter: 'avoid', fontFamily: CONDUIT, fontWeight: 800,
                  textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.72em',
                  color: primaryColor, borderBottom: `1px solid ${primaryColor}66`, margin: '4px 0 6px',
                }}>{nm(disc)}</div>,
                ...powers.map(pw => (
                  <div key={disc + pw.name} style={{ breakInside: 'avoid', fontSize: '.74em', lineHeight: 1.3, color: '#222', marginBottom: 6, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                    <div style={{ fontWeight: 700 }}>{nm(pw.name)} <span style={{ fontWeight: 400, color: '#777' }}>({[pw.type, pw.range, pw.cast_value ? 'C' + pw.cast_value : '', pw.complexity].filter(Boolean).join(', ')})</span></div>
                    <div style={{ color: '#555' }}>{pw.effect}</div>
                  </div>
                )),
              ])}
            </div>
          </div>
        )}

        {/* Special rules reference */}
        {allSpecialRules.size > 0 && (
          <div style={{
            marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid',
            border: `1px solid ${primaryColor}55`, overflow: 'hidden',
            ['--ac' as string]: primaryColor,
          }}>
            <div style={{
              background: HDR_BG, color: '#fff',
              padding: '6px 14px', borderTop: `3px solid ${primaryColor}`,
              fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
              letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
            }}>
              <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${primaryColor}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
              <span style={{ position: 'relative', zIndex: 1 }}>{tFn(rootLang, 'specialRules')}</span>
            </div>
            <div style={{
              padding: '6px 14px', background: PARCHMENT,
              // Multi-column (not grid): items flow and pack to their own height, so a short rule
              // next to a tall one isn't stretched to match row height (which left big uneven gaps).
              columnCount: 2, columnGap: 20,
            }}>
              {[...allSpecialRules.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([name, desc]) => (
                  <div key={name} style={{
                    breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.28,
                    color: '#222', marginBottom: 5,
                    paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55`,
                  }}>
                    {desc
                      ? <><span style={{ fontWeight: 700 }}>{name}:</span>{' '}<span style={{ color: '#555', whiteSpace: 'pre-line' }}>{desc}</span></>
                      : <span style={{ fontWeight: 700 }}>{name}</span>
                    }
                  </div>
                ))
              }
            </div>
          </div>
        )}

        {/* Psychic powers, prayers and pacts: the full text, once each */}
        {(() => {
          const book = collectPowerBook(army, data);
          if (powerBookIsEmpty(book)) return null;
          const Block = ({ title, entries }: { title: string; entries: Array<{ name: string; meta: string; effect: string }> }) => (
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontFamily: CONDUIT, fontSize: '.7em', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: primaryColor, borderBottom: `1px solid ${primaryColor}55`, marginBottom: 3 }}>{title}</div>
              <div style={{ columnCount: 2, columnGap: 20 }}>
                {entries.map(e => (
                  <div key={e.name} style={{ breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.28, color: '#222', marginBottom: 5, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                    <span style={{ fontWeight: 700 }}>{nm(e.name)}</span>
                    {e.meta && <span style={{ color: '#777' }}> · {e.meta}</span>}
                    {e.effect && <div style={{ color: '#555', whiteSpace: 'pre-line' }}>{localiseAbility(e.effect)}</div>}
                  </div>
                ))}
              </div>
            </div>
          );
          return (
            <div style={{ marginBottom: 20, border: `1px solid ${primaryColor}55`, overflow: 'hidden', ['--ac' as string]: primaryColor }}>
              <div style={{ background: HDR_BG, color: '#fff', padding: '6px 14px', borderTop: `3px solid ${primaryColor}`, fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.85em' }}>
                {[book.powers.length ? tFn(rootLang, 'prPsychicPowers') : '', book.prayers.length ? tFn(rootLang, 'prPrayers') : '', book.pacts.length ? tFn(rootLang, 'infernalPactsLabel') : ''].filter(Boolean).join(' · ')}
              </div>
              <div style={{ padding: '6px 14px', background: PARCHMENT }}>
                {book.powers.map(g => <Block key={g.discipline} title={nm(hhDisciplineLabel(g.discipline))} entries={g.entries} />)}
                {book.prayers.length > 0 && <Block title={tFn(rootLang, 'prPrayers')} entries={book.prayers} />}
                {book.pacts.length > 0 && <Block title={tFn(rootLang, 'infernalPactsLabel')} entries={book.pacts} />}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  ), document.body);
}
