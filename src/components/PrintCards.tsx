/**
 * The printed card of one unit, in the full and the simple style.
 * Split out of PrintView.tsx without changing a line of logic.
 */
import { Fragment } from 'react';
import type { RosterEntry } from '../types/army';
import type { Weapon, FactionData } from '../types/data';
import { useLanguage, t as tFn } from '../i18n';
import { useArmyStore } from '../store/army';
import { resolveUnit } from '../engine/points';
import { slotLabel } from '../utils/slotLabel';
import { unitTypeLabel } from '../utils/unitTypeLabel';
import { unitPowerSummary } from '../utils/powerBook';
import { applyDelta, applyEquipDeltas } from '../utils/statMods';
import { SLOT_ICONS } from '../assets/slotIcons';
import { localiseAbility } from '../data/coreRules';
import { isWeaponTrait, isGrantWeapon } from '../engine/equipMods';
import { wardSave, ownWardAbilities, markWardedCount } from '../lib/wardSave';
import { capStat } from '../lib/statPipeline';
import { resolveUnitProfile, removedAbilityNames, dropRemovedAbilities } from '../engine/resolver';
import { selectedAbilities, equipTargetsModel } from '../lib/battleProfile';
import { markStatMods } from '../lib/markMods';
import { weaponBaseName, weaponMode, isModeRow, traitsFor } from '../utils/weaponName';
import { nm, rl, eqText } from '../utils/localName';
import { hhDisciplineLabel } from '../utils/hhDisciplineLabel';
import { getCardSymbol, getThemeColor, MARK_ICON, STAT_KEYS_INF, STAT_KEYS_VEH, STAT_LABEL, highlightRules, findArmoryItem, HDR_BG, PARCHMENT, PARCH_ALT, CONDUIT, buildModelCountLabel } from './printTheme';
import type { PrintWeapon } from './printTheme';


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

const pillBase: React.CSSProperties = {
  padding: '1px 8px', borderRadius: 2, fontSize: '.61em',
  fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
  display: 'inline-flex', alignItems: 'center', gap: 3, lineHeight: 1.7,
};

// ── Unit print card ───────────────────────────────────────────────────────────
export function UnitPrintCard({ item, data, armoryData }: { item: RosterEntry; data: FactionData; armoryData?: FactionData }) {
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
  const psy = unitPowerSummary(item, data, useArmyStore.getState().alliedFaction);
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

export function SimpleUnitCard({ item, data, armoryData }: { item: RosterEntry; data: FactionData; armoryData?: FactionData }) {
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
