/**
 * The printed pages around the unit cards: cover, summary, dividers and the compact list.
 * Split out of PrintView.tsx without changing a line of logic.
 */
import { Fragment } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import type { RosterEntry } from '../types/army';
import type { Unit, FactionData } from '../types/data';
import { useLanguage, t as tFn } from '../i18n';
import { useArmyStore } from '../store/army';
import { resolveUnit } from '../engine/points';
import { SLOT_ORDER, engagementFor } from '../engine/engagements';
import { countsTowardOwnSlot } from '../engine/codex_imperial_guard/platoon';
import { slotLabel } from '../utils/slotLabel';
import { engName } from '../utils/engagementText';
import { SLOT_ICONS } from '../assets/slotIcons';
import { resolveUnitProfile } from '../engine/resolver';
import { nm } from '../utils/localName';
import { HDR_BG, PARCHMENT, CONDUIT, buildModelCountLabel } from './printTheme';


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

export function SummaryPage({ army, data, color, factionName, symbolUrl, slotMap }: {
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
export function CoverPage({ army, color, factionName, armyName, engagement, archetype, legacy, legacy2, traits, totalPts, pointLimit, symbolUrl, slotMap, ally }: {
  army: RosterEntry[]; color: string; factionName: string;
  armyName: string; engagement: string; archetype: string | null;
  legacy: string | null; legacy2: string | null; traits: string[]; totalPts: number; pointLimit: number;
  symbolUrl: string; slotMap: Map<string, string>;
  /** The allied detachment's own Army Customisation. */
  ally?: { faction: string; archetype: string; legacy: string; legacy2: string; traits: string[] };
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
    ...(ally ? [[tFn(lang, 'alliedDetachmentPanelTitle'), [ally.faction, ally.archetype, ally.legacy, ally.legacy2, ...ally.traits].filter(Boolean).map(nm).join(', ')] as [string, string]] : []),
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
export function SlotDivider({ slot, color }: { slot: string; color: string }) {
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

// ── A box of rules with its title: archetype notes, orders, army rules, special rules ──
export function RulesBox({ title, color, body, splits, children }: { title: string; color: string; body: CSSProperties; /** May run over to the next page. */ splits?: boolean; children: ReactNode }) {
  return (
    <div style={{
      marginBottom: 20, ...(splits ? {} : { pageBreakInside: 'avoid', breakInside: 'avoid' }),
      border: `1px solid ${color}55`, overflow: 'hidden',
      ['--ac' as string]: color,
    }}>
      <div style={{
        background: HDR_BG, color: '#fff',
        padding: '6px 14px', borderTop: `3px solid ${color}`,
        fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase',
        letterSpacing: '.08em', fontSize: '.85em', position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${color}44 0%, transparent 55%)`, pointerEvents: 'none' }} />
        <span style={{ position: 'relative', zIndex: 1 }}>{title}</span>
      </div>
      <div style={body}>{children}</div>
    </div>
  );
}

// ── Detachment header (separates the Allied Detachment from the primary army) ──
export function DetachmentHeader({ label, color }: { label: string; color: string }) {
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
export function CompactList({ army, data, color }: { army: RosterEntry[]; data: FactionData; color: string }) {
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
