import { isAlliedEntry } from '../types/army';
import { nm } from '../utils/localName';
import { useState } from 'react';
import { useT } from '../i18n';
import { localiseAbility } from '../data/coreRules';
import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';
import { useArmyStore } from '../store/army';
import { isPsykerOnlyTrait, traitExcludesUnit } from '../engine/traitEffects';
import { wardSaveIn } from '../engine/equipMods';

interface Props {
  item: RosterEntry;
  unit: Unit;
  markUsesSlot?: boolean;
  onClose: () => void;
}

/**
 * Conflict-resolution modal: shown only when the army has more unit traits than
 * this unit's effective veteran-ability slots can hold. The player chooses which
 * subset of the army's unit traits to assign to this unit.
 */
export function TraitsModal({ item, unit, markUsesSlot = false, onClose }: Props) {
  const tr = useT();
  const { data: primaryData, alliedData, alliedFaction, traitPool: primaryTraitPool, alliedTraitPool, setUnitTraitChoice } = useArmyStore();
  // An allied unit picks from its OWN detachment's trait pool and trait definitions (Core Rules:
  // allies use their own Army Customisation), never the primary army's.
  const isAllied = !!item.factionSource && isAlliedEntry(item, alliedFaction);
  const data = isAllied ? alliedData : primaryData;
  const traitPool = isAllied ? (alliedTraitPool ?? []) : primaryTraitPool;

  // Above the `!data` guard on purpose: React matches state to the ORDER hooks are called
  // in, so a render that returns early must not skip one.
  const [selected, setSelected] = useState<string[]>(
    item.traits.map(t => t.name),
  );

  if (!data) return null;

  const maxTraits = Math.max(0, (unit.veteran_max ?? 2) - (markUsesSlot ? 1 : 0));

  // Only show unit traits (those with per-unit costs)
  const unitTraitDefs = data.traits.filter(t => {
    if (!traitPool.includes(t.name)) return false;
    // "Only for Psykers" — hide for non-psyker units. Asked for again on Eldar's "Children of
    // Prophecy"; this used to name that one trait, so Space Marines' "Knowledge is Power" (same
    // wording, same `applies_to: 'psyker'`) stayed selectable and chargeable on units that can
    // never manifest a power. Driven by the effect registry now, so a future psyker-only trait is
    // gated the day it is wired.
    if (isPsykerOnlyTrait(t.name) && !unit.is_psyker) return false;
    if (traitExcludesUnit(t.name, unit)) return false;
    // Iron Within, Iron Without (CSM): "Only for creature models that do not already have an
    // ward save" — hide for creature units whose datasheet already grants one
    if (t.name === 'Iron Within, Iron Without' && !unit.is_vehicle) {
      const hasInvSave = (unit.abilities ?? []).some(a => wardSaveIn(a) !== null);
      if (hasInvSave) return false;
    }
    // `pts_monster` must be in this list: every faction .ods prices the third column as
    // "MONSTROUS CREATURES & VEHICLES" (verified across all 12 codices that have the table), and
    // production stores that shared column in pts_monster with pts_veh usually null. Omitting it
    // hid every trait priced ONLY in that column — e.g. Votann's "HUNTR's Mark" and "Master
    // Salvagers" ( - | - | 5 ) never appeared in the picker at all.
    return [t.pts_unit, t.pts_char, t.pts_monster, t.pts_veh].some(
      v => v && v !== '-' && v.toLowerCase() !== 'special',
    );
  });


  function toggle(name: string) {
    setSelected(prev => {
      if (prev.includes(name)) return prev.filter(n => n !== name);
      if (prev.length >= maxTraits) return prev;
      return [...prev, name];
    });
  }

  function save() {
    setUnitTraitChoice(item.id, selected);
    onClose();
  }

  const atMax = selected.length >= maxTraits;

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-start justify-center z-50 p-6 overflow-y-auto"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-zinc-900 border-2 border-amber-800 w-full max-w-xl flex flex-col max-h-[80vh]">
        <div className="flex justify-between items-center px-4 py-3 bg-zinc-800 border-b border-amber-800">
          <h3 className="text-amber-400 uppercase tracking-widest text-sm">
            Traits — {nm(unit.name)} ({selected.length}/{maxTraits})
          </h3>
          <button onClick={onClose} className="text-zinc-400 hover:text-white text-xl">✕</button>
        </div>

        <div className="px-4 py-2 bg-zinc-800/50 border-b border-zinc-700 text-[11px] text-zinc-400">
          This unit can only take <span className="text-amber-400">{maxTraits}</span> of the{' '}
          {unitTraitDefs.length} army traits. Choose which to apply.
          {markUsesSlot && (
            <span className="text-zinc-500 ml-1">(1 slot = Mark)</span>
          )}
        </div>

        <div className="overflow-y-auto flex-1 p-3 space-y-1">
          {unitTraitDefs.map(t => {
            const isSelected = selected.includes(t.name);
            // Must mirror the pricing in store/army.ts: a vehicle falls back to the shared
            // "MONSTROUS CREATURES & VEHICLES" column when pts_veh is absent. Without the
            // fallback the picker greyed out traits the engine would happily have charged for,
            // so no vehicle in 8 factions could take any Army Trait.
            const raw = unit.is_vehicle ? (t.pts_veh ?? t.pts_monster)
              : unit.is_character ? t.pts_char
              : unit.is_monster ? t.pts_monster
              : t.pts_unit;
            const applicable = raw && raw !== '-' && raw.toLowerCase() !== 'special';
            return (
              <button
                key={t.name}
                onClick={() => applicable && toggle(t.name)}
                disabled={!isSelected && (atMax || !applicable)}
                className={`w-full flex justify-between items-start px-3 py-2 border text-left gap-2 transition-colors
                  ${isSelected
                    ? 'bg-amber-900/30 border-amber-700 text-amber-300'
                    : !applicable
                      ? 'bg-zinc-800 border-zinc-700 opacity-30 cursor-not-allowed'
                      : atMax
                        ? 'bg-zinc-800 border-zinc-700 opacity-40 cursor-not-allowed'
                        : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700 text-zinc-200'
                  }`}
              >
                <div>
                  <div className="text-sm font-medium">{nm(t.name)}</div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">{localiseAbility(t.desc)}</div>
                  {!applicable && (
                    <div className="text-[10px] text-zinc-600 mt-0.5 italic">{tr('traitNotApplicable')}</div>
                  )}
                </div>
                {applicable && (
                  <span className="text-amber-500 font-bold text-sm whitespace-nowrap">+{raw} pts</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="px-4 py-3 border-t border-zinc-700 flex justify-between bg-zinc-800">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-200 text-sm hover:bg-zinc-600 uppercase tracking-wide"
          >
            {tr('cancel')}
          </button>
          <button
            onClick={save}
            className="px-4 py-1.5 bg-amber-800 border border-amber-600 text-white text-sm hover:bg-amber-700 uppercase tracking-wide"
          >
            {tr('applyBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
