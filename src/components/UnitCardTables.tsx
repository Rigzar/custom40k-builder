/**
 * The tables inside a unit card: model profile, weapons and the stats of an Armory weapon.
 * Split out of UnitCard.tsx without changing a line of logic.
 */
import { Fragment } from 'react';
import { mergeWeaponAbilities } from '../engine/abilityMerge';
import type { Weapon, ArmoryItem, Model } from '../types/data';
import { weaponBaseName, weaponMode, isModeRow } from '../utils/weaponName';
import { carriersOf, gainsOf, sameWeapon } from '../lib/weaponRows';
import { ArmoryWeaponTag } from './ArmoryWeaponTag';
import { useT } from '../i18n';
import { nm } from '../utils/localName';
import { AbilityTokens, WeaponTypeTip } from './AbilityTokens';
import { STAT_ICONS, WEAPON_TYPE_ICONS, STAT_ICON_FILTER, TYPE_ICON_FILTER } from './unitCardIcons';


export function EquippedWeaponStats({ armItem, extraTraits = [] }: { armItem: ArmoryItem; extraTraits?: string[] }) {
  const t = useT();
  const cls = 'text-[10px] text-zinc-500 mt-0.5 pl-1 border-l border-amber-900/40';
  function appendTraits(base: string | undefined): string {
    const b = (base && base !== '-') ? base : '';
    if (!extraTraits.length) return b;
    // Same merge as the weapon table: a weapon with Extra Attack(3) that gains Extra Attack(7) reads "Extra Attack(7) ◆", not both.
    const { merged, improved, added } = mergeWeaponAbilities(b, extraTraits);
    const marked = new Set([...improved, ...added].map(s => s.toLowerCase().trim()));
    return merged.split(', ').filter(a => a && a !== '-').map(a => marked.has(a.toLowerCase().trim()) ? `${a} ◆` : a).join(', ');
  }
  if (armItem.profiles && armItem.profiles.length > 0) {
    return (
      <div className={`${cls} space-y-0.5`}>
        {armItem.profiles.map((p, i) => (
          <div key={i}>
            <span className="text-zinc-600 italic">{nm(p.name)}:</span>{' '}
            {p.range} · {p.type} · S{p.s} AP{p.ap} D{p.d}
            {(p.abilities && p.abilities !== '-' || extraTraits.length > 0) && (
              <span className={extraTraits.length > 0 ? 'text-violet-400' : 'text-zinc-600'}> · {appendTraits(p.abilities)}</span>
            )}
          </div>
        ))}
      </div>
    );
  }
  if (armItem.range) {
    const merged = appendTraits(armItem.abilities);
    return (
      <div className={cls}>
        {armItem.range} · {armItem.type} · S{armItem.s} AP{armItem.ap} D{armItem.d}
        {merged && (
          <span className={extraTraits.length > 0 ? 'text-violet-400' : 'text-zinc-600'}> · {merged}</span>
        )}
      </div>
    );
  }
  if (armItem.abilities) {
    return <div className={`${cls} italic`}>{appendTraits(armItem.abilities)}</div>;
  }
  return <div className="text-[10px] text-zinc-600 mt-0.5 pl-1 italic">{t('seeFactionRulesPlain')}</div>;
}

/** Single-row stat table for a supplementary model (Chaos Ogryn, Traitor Sergeant, etc.) —
 * same columns as the main Profile table but without mark/trait/equip bonus annotations. */
export function ModelProfileRow({ m, statKeys, resolve }: { m: Model; statKeys: readonly string[]; resolve?: (raw: string, k: string) => { display: string; source: { mark: boolean; trait: boolean; equip: boolean; option: boolean } } }) {
  const t = useT();
  return (
    <div className="overflow-x-auto">
    <table className="w-full text-xs border-collapse">
      <thead>
        <tr className="bg-zinc-700/50 border-b border-zinc-600">
          <th className="text-left text-zinc-300 font-semibold py-2 px-2 text-[11px] uppercase tracking-wide">{t('modelHeader')}</th>
          {statKeys.map(k => {
            const icon = STAT_ICONS[k];
            return (
              <th key={k} className="font-bold text-center py-1.5 px-1 text-[10px] uppercase tracking-wide min-w-[2rem] text-amber-500">
                {icon ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <img src={icon} alt="" aria-hidden="true"
                      style={{ filter: STAT_ICON_FILTER, opacity: 0.85, width: 14, height: 14 }}
                    />
                    <span>{k}</span>
                  </div>
                ) : k}
              </th>
            );
          })}
          <th className="text-right text-zinc-500 font-normal py-2 pr-2 text-[10px] uppercase">{t('ptsHeader')}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-b border-zinc-700/40 text-zinc-100">
          <td className="font-semibold py-2 px-2 whitespace-nowrap text-xs">{nm(m.name)}</td>
          {statKeys.map(k => {
            const raw = (m.stats as Record<string, string>)[k] ?? '-';
            const r = resolve ? resolve(raw, k) : null;
            const src = r?.source;
            const boosted = !!src && (src.mark || src.trait || src.equip || src.option);
            const cls = !src ? 'text-zinc-100' : src.mark ? 'text-blue-400 font-bold' : src.trait ? 'text-emerald-400 font-bold' : src.equip ? 'text-violet-400 font-bold' : src.option ? 'text-cyan-400 font-bold' : 'text-zinc-100';
            const suffix = !src || !boosted ? '' : src.mark ? '*' : src.trait ? '†' : src.equip ? '◆' : '‡';
            return (
              <td key={k} className={`text-center py-2 px-2 font-mono text-xs ${cls}`}>
                {(r ? r.display : raw)}{suffix}
              </td>
            );
          })}
          <td className="text-right text-amber-700 py-2 pr-2 text-xs">{m.points}</td>
        </tr>
      </tbody>
    </table>
    </div>
  );
}

export function WeaponTable({ weapons, traitMap, count, countOverrides }: { weapons: Weapon[]; traitMap?: Map<string, string[]>; count?: number | null; countOverrides?: Map<string, number> }) {
  const t = useT();
  return (
    <div className="px-3 pb-2 overflow-x-auto">
      {/* NOT table-fixed — see the option table above for what happened when it was. The declared
          percentages are a hint under auto layout, and that is what keeps the headers legible when
          the card is narrow. The `break-words` on the text cells stays: it lets a long weapon name
          or ability list wrap, which is what stopped the table stretching in the first place, and
          it costs nothing where there is room. */}
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-zinc-600">
            <th className="text-left text-zinc-400 font-semibold py-1.5 pr-2 text-[10px] uppercase tracking-wide w-[32%]">{t('weapon')}</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[10%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['Range']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>{t('rangeFullLabel')}</span>
              </div>
            </th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[14%]">
              <div className="flex flex-col items-start gap-0.5">
                <img src="/weapon-type-icons/type.svg" alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>{t('typeFullLabel')}</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['S']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>S</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['AP']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>AP</span>
              </div>
            </th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">
              <div className="flex flex-col items-center gap-0.5">
                <img src={STAT_ICONS['D']} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.5, width: 12, height: 12 }} />
                <span>D</span>
              </div>
            </th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 text-[10px] uppercase tracking-wide">{t('abilities')}</th>
          </tr>
        </thead>
        <tbody>
          {weapons.map((w: Weapon, i: number) => {
            const rowCountRaw = carriersOf({ count: count ?? null, countOverrides }, w);
            if (rowCountRaw === 0) return null;
            // A weapon with several firing modes is stored as one entry per mode ("Knight melee
            // weapon - Strike"/"- Sweep", "Plasma cannon - Standard"/"- Overcharged"). Present it
            // the way the codex does — the weapon named once, with its modes listed beneath —
            // instead of repeating the full name and the quantity on every mode.
            // Shared with Print View and the resolver so the two views cannot disagree about
            // what counts as a firing mode -- they used to, for every "(Standard)"-style name.
            const base = weaponBaseName(w.name);
            const modeRow = isModeRow(weapons, i);
            const startsModeGroup = modeRow && !(i > 0 && sameWeapon(weapons[i - 1], w));
            const rowCount = modeRow ? null : rowCountRaw;
            const displayName = modeRow ? `— ${nm(weaponMode(w.name))}` : nm(w.name);
            const extraTraits = gainsOf(w, traitMap);
            const baseAbilities = (w.abilities && w.abilities !== '-') ? w.abilities : '';
            // Merge: keeps best value per ability type. Returns improved (replaced) + added (new).
            // Both get ◆ marker so the player knows the source.
            const { merged: allAbilities, improved, added } = mergeWeaponAbilities(baseAbilities, extraTraits);
            const hasTraitEffect = extraTraits.length > 0;
            const markedSet = new Set([...improved, ...added].map(s => s.toLowerCase().trim()));
            const displayAbilities = hasTraitEffect
              ? allAbilities
                  .split(', ')
                  .map(ab => markedSet.has(ab.toLowerCase().trim()) ? `${ab} ◆` : ab)
                  .join(', ') || '—'
              : allAbilities || '—';
            return (
              <Fragment key={i}>
              {startsModeGroup && (
                <tr className="border-b border-zinc-700/40">
                  <td className="pt-1.5 pr-2 font-medium text-zinc-100 break-words">
                    {rowCountRaw != null ? `${rowCountRaw}x ` : ''}{nm(base)}{w.fromArmory && <ArmoryWeaponTag />}
                  </td>
                  <td colSpan={6} />
                </tr>
              )}
              <tr className={`border-b border-zinc-700/40 ${i % 2 !== 0 ? 'bg-zinc-800/30' : ''}`}>
                <td className={`py-1.5 pr-2 font-medium break-words ${modeRow ? 'pl-3 text-zinc-400 text-[11px]' : 'text-zinc-100'}`}>{rowCount != null ? `${rowCount}x ` : ''}{displayName}{w.fromArmory && !modeRow && <ArmoryWeaponTag />}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-300">{w.range || '—'}</td>
                <td className="py-1.5 px-1 text-zinc-400 text-[11px] break-words">
                  {(() => {
                    const typeKey = Object.keys(WEAPON_TYPE_ICONS).find(k => w.type?.toLowerCase().startsWith(k.toLowerCase()));
                    const icon = typeKey ? WEAPON_TYPE_ICONS[typeKey] : undefined;
                    return (
                      <span className="flex items-center gap-1">
                        {icon && <img src={icon} alt="" aria-hidden="true" style={{ filter: TYPE_ICON_FILTER, opacity: 0.6, width: 13, height: 13, flexShrink: 0 }} />}
                        <span><WeaponTypeTip type={w.type} /></span>
                      </span>
                    );
                  })()}
                </td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.s}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.ap}</td>
                <td className="py-1.5 px-1 font-mono text-center text-zinc-200">{w.d}</td>
                <td className={`py-1.5 pl-2 text-[11px] break-words ${hasTraitEffect ? 'text-violet-300' : 'text-zinc-500'}`}>{displayAbilities === '—' ? '—' : <AbilityTokens text={displayAbilities} />}</td>
              </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
