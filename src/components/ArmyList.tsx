import { isAlliedEntry } from '../types/army';
import { useState } from 'react';
import { useArmyStore } from '../store/army';
import { UnitCard } from './UnitCard';
import { ErrorBoundary } from './ErrorBoundary';
import { SLOT_ORDER } from '../engine/engagements';
import { getArchetypeRule, getEffectiveSlotFor } from '../engine/archetypes';
import { applyVariantSlotOverride } from '../engine/slotOverrides';
import { applyPlatoonSlotOverride } from '../engine/codex_imperial_guard/platoon';
import { resolveUnit, computeUnitPoints, factionForEntry } from '../engine/points';
import { SLOT_ICONS } from '../assets/slotIcons';
import { useT, type TranslationKey } from '../i18n';
import { removedUnitNote } from '../engine/unitRenames';
import type { RosterEntry } from '../types/army';
import { nm } from '../utils/localName';

const SLOT_LABEL_KEY: Record<string, TranslationKey> = {
  'HQ': 'hq', 'Troops': 'troops', 'Elites': 'elites', 'Fast Attack': 'fastAttack',
  'Heavy Support': 'heavySupport', 'Dedicated Transport': 'transport',
  'Fortifications': 'fortifications', 'Flyers': 'flyers', 'Lords of War': 'lordsOfWar',
};

// Gold-tinted slot icons. The filter moved to `.symbol-tint-gold` (index.css) so light mode can
// use a dark gold instead of the bright one that disappears on white.
const SLOT_ICON_STYLE: React.CSSProperties = { opacity: 0.65 };
const SLOT_ICON_CLASS = 'symbol-tint-gold';

/**
 * A roster entry whose datasheet the codex no longer has.
 *
 * UnitCard bails out with `return null` when the unit does not resolve, so before this existed the
 * entry was simply INVISIBLE while still counting against its slot and contributing 0 points —
 * a slot header reading "1 unit · 0 pts" with nothing under it. Show it, say why, and give the one
 * action that helps. See engine/unitRenames.ts for the renames that are mapped forward instead.
 */
function MissingUnitCard({ item, faction }: { item: RosterEntry; faction: string }) {
  const t = useT();
  const removeUnit = useArmyStore(s => s.removeUnit);
  const note = removedUnitNote(faction, item.unitName);
  return (
    <div className="mb-2 border border-red-900/60 bg-red-950/20">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-red-900/40">
        <span className="text-red-500 text-[13px] leading-none" aria-hidden="true">⚠</span>
        <span className="font-cinzel text-[12px] uppercase tracking-wider text-zinc-200 flex-1">{nm(item.unitName)}</span>
        <span className="font-cinzel text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-red-800/70 text-red-400 shrink-0">
          {t('unitNotInCodexTitle')}
        </span>
      </div>
      <div className="px-3 py-2 space-y-2">
        <p className="text-[11px] text-zinc-400 leading-relaxed">{note ?? t('unitNotInCodexBody')}</p>
        <button
          onClick={() => removeUnit(item.id)}
          className="text-[11px] px-2 py-1 bg-zinc-900 border border-zinc-600 text-red-400 hover:bg-zinc-800 uppercase tracking-wide"
        >
          {t('removeFromList')}
        </button>
      </div>
    </div>
  );
}

/**
 * `scope` splits the roster view in two — "primary" (the main faction's own army, plus any
 * archetype/legacy-injected intrinsic ally, e.g. CSM's auto-unlocked Chaos Daemons, which shares
 * the primary's own AOP/Customisation) vs "allied" (the player-picked Allied Detachment, which
 * has its own AOP and its own Archetype/Legacy/Traits — Core Rules: "Allied units are treated as
 * separate armies on the battlefield"). Each scope uses its OWN archetype rule for slot-remapping
 * and points, so e.g. a unit promoted to Troops by the ally's own archetype is grouped correctly
 * here too, not by the primary's archetype.
 */
export function ArmyList({ scope = 'primary' }: { scope?: 'primary' | 'allied' }) {
  const t = useT();
  const { army, data, archetype, alliedFaction, alliedArchetype, pointLimit, legacy, legacy2, alliedLegacy, swapUnits, removeUnit } = useArmyStore();
  // Declared BEFORE the early return below: a hook under a `return null` is what took the whole
  // app down on 2026-09-21 (React #310). `npm run lint` catches it; so does putting it here.
  const [collapseSignal, setCollapseSignal] = useState(0);
  const [collapseAll, setCollapseAll] = useState(false);
  if (!data) return null;

  const scopedArmy = scope === 'allied'
    ? army.filter(item => !!alliedFaction && isAlliedEntry(item, alliedFaction))
    : army.filter(item => !alliedFaction || !isAlliedEntry(item, alliedFaction));
  const effectiveArchetype = scope === 'allied' ? (alliedArchetype ?? '') : archetype;

  if (scopedArmy.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center select-none">
        <div className="text-[42px] mb-4 opacity-20">⚔</div>
        <div className="font-cinzel text-[11px] uppercase tracking-widest text-zinc-600">{t('noUnitsDeployed')}</div>
        <div className="text-zinc-700 text-[11px] mt-1.5">{t('addUnitsFromCatalogue')}</div>
      </div>
    );
  }

  const rule = getArchetypeRule(effectiveArchetype, scope === 'allied' ? alliedLegacy : legacy, scope === 'allied' ? useArmyStore.getState().alliedLegacy2 : legacy2, scope === 'allied' ? undefined : useArmyStore.getState().legacy3);

  return (
    <div>
      {/* COLLAPSE / EXPAND ALL. Requested by Dominic on Discord, 2026-09-22: "I would love for a
          function to collapse / open all sheets there. When I'm doing the army myself as well as
          when viewing another person's list." The Battle View has had one; the builder, where you
          spend the time, did not. A COUNTER rather than a boolean, so pressing the same button
          twice works and a card the player has since toggled by hand still follows the next press
          — each card watches the counter and sets itself to `collapseAll`, then goes back to
          answering only to its own header. */}
      <div className="flex justify-end mb-2">
        <button
          type="button"
          onClick={() => { setCollapseAll(v => !v); setCollapseSignal(n => n + 1); }}
          className="text-[10px] uppercase tracking-widest text-zinc-500 hover:text-amber-500 border border-zinc-800 hover:border-amber-900 px-2 py-1 transition-colors"
        >
          {collapseAll ? t('playExpandAll') : t('playCollapseAll')}
        </button>
      </div>
      {SLOT_ORDER.map(slot => {
        const slotUnits = scopedArmy.filter(item => {
          const u = resolveUnit(item, data);
          const baseSlot = applyVariantSlotOverride(item, u, getEffectiveSlotFor(item, rule), rule);
          return applyPlatoonSlotOverride(item, scopedArmy, baseSlot) === slot;
        });
        if (slotUnits.length === 0) return null;

        const slotPts = slotUnits.reduce((s, item) => {
          const u = resolveUnit(item, data);
          return s + (u ? computeUnitPoints(item, u, effectiveArchetype, factionForEntry(item, data), pointLimit, scope === 'allied' ? (alliedLegacy ?? '') : legacy) : 0);
        }, 0);

        return (
          <div key={slot} className="mb-6">
            <div className="flex items-center gap-2 mb-2 pb-1.5 border-b border-amber-900/40">
              {SLOT_ICONS[slot] && (
                <img src={SLOT_ICONS[slot]} alt="" className={`w-4 h-4 shrink-0 ${SLOT_ICON_CLASS}`} style={SLOT_ICON_STYLE} />
              )}
              <span className="font-cinzel text-amber-600/90 uppercase tracking-widest text-[11px] flex-1">
                {t(SLOT_LABEL_KEY[slot] ?? 'hq')}
              </span>
              <span className="text-zinc-500 text-[11px] tabular-nums">
                {slotUnits.length} {slotUnits.length === 1 ? t('prUnitWord') : t('prUnitsWord')} · {slotPts} pts
              </span>
            </div>
            {slotUnits.map((item, idx) => (
              <div key={item.id} className="flex items-stretch gap-1">
                {slotUnits.length > 1 && (
                  <div className="flex flex-col justify-center gap-1 shrink-0">
                    <button type="button" disabled={idx === 0} onClick={() => swapUnits(item.id, slotUnits[idx - 1].id)}
                      title={t('moveUnitUp')} aria-label={t('moveUnitUp')}
                      className="w-5 h-6 text-[10px] leading-none border border-zinc-800 text-zinc-500 hover:text-amber-500 hover:border-amber-900 disabled:opacity-20 disabled:pointer-events-none">▲</button>
                    <button type="button" disabled={idx === slotUnits.length - 1} onClick={() => swapUnits(item.id, slotUnits[idx + 1].id)}
                      title={t('moveUnitDown')} aria-label={t('moveUnitDown')}
                      className="w-5 h-6 text-[10px] leading-none border border-zinc-800 text-zinc-500 hover:text-amber-500 hover:border-amber-900 disabled:opacity-20 disabled:pointer-events-none">▼</button>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  {resolveUnit(item, data)
                    ? <ErrorBoundary variant="inline" label={item.unitName} resetKey={item} onRemove={() => removeUnit(item.id)}>
                        <UnitCard item={item} collapseSignal={collapseSignal} collapseAll={collapseAll} />
                      </ErrorBoundary>
                    : <MissingUnitCard item={item} faction={data.faction} />}
                </div>
              </div>))}
          </div>
        );
      })}
    </div>
  );
}
