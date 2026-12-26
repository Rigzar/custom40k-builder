import { isAlliedEntry } from '../types/army';
import { nm } from '../utils/localName';
import { useState } from 'react';
import { tpl, useT } from '../i18n';
import { localiseAbility } from '../data/coreRules';
import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';
import { computeTraitSelections, freeTraitOf, useArmyStore } from '../store/army';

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
  const { data: primaryData, alliedData, alliedFaction, traitPool: primaryTraitPool, alliedTraitPool, legacy, alliedLegacy, setUnitTraitChoice } = useArmyStore();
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

  // The Traits this unit gets, at the price the army list charges for them: the same function that prices the unit answers here.
  const offered = computeTraitSelections(unit, item, traitPool, data.traits, data, freeTraitOf(isAllied ? alliedLegacy ?? '' : legacy, traitPool));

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
            {tr('armyTraits')}: {nm(unit.name)} ({selected.length}/{maxTraits})
          </h3>
          <button onClick={onClose} className="text-zinc-400 hover:text-white text-xl">✕</button>
        </div>

        <div className="px-4 py-2 bg-zinc-800/50 border-b border-zinc-700 text-[11px] text-zinc-400">
          {tpl(tr('traitsWindowIntro'), { max: maxTraits, n: offered.length })}
          {markUsesSlot && <span className="text-zinc-500 ml-1">{tr('traitsWindowMark')}</span>}
        </div>

        <div className="overflow-y-auto flex-1 p-3 space-y-1">
          {offered.map(t => {
            const isSelected = selected.includes(t.name);
            return (
              <button
                key={t.name}
                onClick={() => toggle(t.name)}
                disabled={!isSelected && atMax}
                className={`w-full flex justify-between items-start px-3 py-2 border text-left gap-2 transition-colors
                  ${isSelected
                    ? 'bg-amber-900/30 border-amber-700 text-amber-300'
                    : atMax
                      ? 'bg-zinc-800 border-zinc-700 opacity-40 cursor-not-allowed'
                      : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700 text-zinc-200'
                  }`}
              >
                <div>
                  <div className="text-sm font-medium">{nm(t.name)}</div>
                  <div className="text-[11px] text-zinc-500 mt-0.5 whitespace-pre-line">{localiseAbility(data.traits.find(d => d.name === t.name)?.desc ?? '')}</div>
                </div>
                <span className="text-amber-500 font-bold text-sm whitespace-nowrap">+{t.points}{t.perWound ? ' pts/W' : ' pts'}</span>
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
