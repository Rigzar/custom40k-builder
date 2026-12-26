/**
 * The rows and tables of the Armory window: item rows, the weapon table, the equipment list and the weapon pickers.
 * Split out of ArmoryModal.tsx without changing a line of logic.
 */
import { useState, createContext, useContext, useMemo } from 'react';
import { localiseAbility } from '../data/coreRules';
import type { ArmoryItem } from '../types/data';
import { useArmyStore } from '../store/army';
import { isWeaponTrait, isUniqueItem, isPerWeaponPurchase, requiresWeaponTarget, isEnumerableWeaponChoice, parseEnumerableWeaponChoices, parseNamedChoices, allowsMultipleCopies } from '../engine/equipMods';
import { itemRequiredMark, stripMarkGlyph, isItemTermCompat, isItemGravisCompat } from '../engine/keywords';
import { useT } from '../i18n';
import { nm, rl } from '../utils/localName';
import { AbilityTokens, WeaponTypeTip, RuleText } from './AbilityTokens';
import { ELDAR_EXARCH_POWERS, BORROW_GATEWAYS, MARK_BADGE } from './ArmoryModal';
import { CRUSADE_WEAPON_ENHANCEMENTS, parsePrice, isWeaponCostSpecial, targetsFor } from './armoryPrices';


/**
 * How many copies of an item the unit holds and how many it may hold, looked up by a selection id. Read by the
 * rows in the weapon table and in the card lists so both draw the same [-] n/cap [+] control: a squad where
 * every model has Armory access may buy one copy per model (GH#231: the Nobz player could not tell that a
 * ticked box could be clicked again).
 */
export const ArmoryCountsContext = createContext<{
  countOf: (selId: string) => number;
  capOf: (arm: ArmoryItem, selId: string) => number;
  /** How many more copies fit right now, and the purchase of all of them: what the first copy has, for every model. */
  roomFor: (arm: ArmoryItem, selId: string) => number;
  buyForAll: (arm: ArmoryItem, selId: string) => void;
  /** Why this item cannot be added to the weapon table right now, in words (null when it can). */
  reasonOf: (arm: ArmoryItem) => string | null;
  /** The weapons this item has already been bought for (a per-weapon purchase may not be repeated on the same gun). */
  targetsTakenOf: (armName: string) => string[];
} | null>(null);

// ── Equipment groups renderer ────────────────────────────────────────────────

interface EquipGroupsProps {
  regular: ArmoryItem[];
  veteran: ArmoryItem[];
  vehicle: ArmoryItem[];
  isChar: boolean;
  isVehicle: boolean;
  isMonster: boolean;
  unitSize: number;
  unitWounds: number;
  profileAbilityNames: Set<string>;
  armoryVetMax: number | null;
  veteranItemsUsed: number;
  veteranSlotsFull: boolean;
  filterCategory?: 'veteran' | 'vehicle';
  /** Heading of the veteran group when the faction names it differently (Knight Households: Reputations). */
  vetHeading?: string;
  lastAdded: string | null;
  /** When true, the items come from a mark-less armory (the Horus Heresy supplement): a
   * trailing ᵀ means Terminator-compat (term_compat), NOT Mark of Tzeentch, so no mark gating
   * or mark badge must be derived from the item name. See ki-hh-tcollision-01. */
  markless?: boolean;
  /** Computes the correct price for this unit type (handles CD Greater Daemon vs regular). */
  getPts?: (arm: ArmoryItem) => number | null;
  isUniqueSelected?: (arm: ArmoryItem) => boolean;
  /** Why `isUniqueSelected` is true for an item, in words. */
  reasonFor?: (arm: ArmoryItem) => string | null;
  /** Enhancements of this relic already spoken for anywhere in the army ("Every enhancement is
   *  unique per army") -- the picker disables those. */
  takenEnhancements?: (arm: ArmoryItem) => string[];
  getSelId?: (name: string) => string | undefined;
  onRemove?: (id: string) => void;
  onAdd: (arm: ArmoryItem) => void;
  /** Weapons available on this unit — used for the weapon-target picker */
  availableWeapons?: string[];
  /** The melee ones among `availableWeapons`, so a "melee weapon" item is only offered those. */
  meleeWeapons?: string[];
  notMasterCraftable?: string[];
  /** Current weapon target selections for equipment that requires a target */
  eqTargetWeapon?: Record<string, string>;
  onSetEqTargetWeapon?: (itemName: string, weaponName: string) => void;
  /** Eldar "Paragon of war" — chosen Exarch Power, keyed by item name */
  eqExarchPower?: Record<string, string>;
  onSetEqExarchPower?: (itemName: string, powerName: string) => void;
  /** Inline "Daemon weapon"/"Greater Daemon weapon" ability picker — only passed by the one
   *  EquipmentGroups call site whose armory source can actually contain those gateway items
   *  (CSM's General/Mark tab); the row-name check below is a no-op everywhere else. */
  daemonWeapon?: {
    pool: ArmoryItem[];
    /** How many abilities its copies of the item allow. */
    cap: number;
    selections: { id: string; itemName: string; targetWeapon?: string }[];
    dwTargetWeapon: Record<string, string>;
    onSetTargetWeapon: (itemName: string, weaponName: string) => void;
    isTakenElsewhere: (arm: ArmoryItem) => boolean;
    onAdd: (arm: ArmoryItem, targetWeapon?: string) => void;
    onRemove: (id: string) => void;
  };
  /** Inline cross-armoury picker for the Red Corsairs "Reaver Lord" — see ReaverLordPicker. */
  reaverLord?: {
    pools: Record<string, ArmoryItem[]>;
    chosen: { id: string; itemName: string; source: string; points: number } | null;
    onChoose: (arm: ArmoryItem, source: string) => void;
    onClear: (id: string) => void;
    isTakenElsewhere: (arm: ArmoryItem) => boolean;
  };
}

export function EquipmentGroups({
  regular, veteran, vehicle,
  isChar, isVehicle, isMonster,
  unitSize, unitWounds,
  profileAbilityNames,
  armoryVetMax, veteranItemsUsed, veteranSlotsFull,
  filterCategory,
  vetHeading,
  lastAdded,
  markless = false,
  getPts,
  isUniqueSelected,
  reasonFor,
  takenEnhancements,
  getSelId, onRemove,
  onAdd,
  daemonWeapon,
  reaverLord,
  availableWeapons = [],
  meleeWeapons = [],
  notMasterCraftable = [],
  eqTargetWeapon = {},
  onSetEqTargetWeapon,
  eqExarchPower = {},
  onSetEqExarchPower,
}: EquipGroupsProps) {
  const t = useT();
  const countsCtx = useContext(ArmoryCountsContext);
  // Build a per-model/per-wound price label for veteran abilities
  function vetPriceLabel(arm: ArmoryItem): string {
    if (arm.flat_price) return `+${parsePrice(arm.p_unit) ?? 0} pts`;
    if (isVehicle || isMonster) {
      const vp = parsePrice(arm.p_veh);
      if (vp == null) return '—';
      const total = vp * unitWounds * unitSize;
      return `+${total} pts (${vp}${t('perWoundSuffix')})`;
    }
    if (isChar) {
      const cp = parsePrice(arm.p_char) ?? parsePrice(arm.p_unit);
      return cp != null ? `+${cp * unitWounds * unitSize} pts (${cp}${t('perWoundSuffix')})` : '—';
    }
    const up = parsePrice(arm.p_unit);
    return up != null ? `+${up * unitWounds * unitSize} pts (${up}${t('perWoundSuffix')})` : '—';
  }

  function vehPriceLabel(arm: ArmoryItem): string {
    const p = parsePrice(arm.p_unit);
    return p != null ? `+${p * (isVehicle ? 1 : unitSize)} pts` : '—';
  }
  // Regular equipment only in full armory; veteran/vehicle only via their dedicated buttons
  const showRegular = !filterCategory && regular.length > 0;
  const showVeteran = filterCategory === 'veteran' && veteran.length > 0;
  const showVehicle = filterCategory === 'vehicle' && vehicle.length > 0 && isVehicle;

  const hasAnything = showRegular || showVeteran || showVehicle;
  // Vehicle-category items (camo net, bulldozer blade, etc.) never show in this general list —
  // some factions (Imperial Guard) have NO uncategorized equipment at all, so this view would
  // otherwise be a dead end ("No items in this section") for a vehicle that actually has plenty
  // of wargear available behind the dedicated "Vehicle equipment" button.
  const pointToVehicleButton = !filterCategory && isVehicle && vehicle.length > 0;
  if (!hasAnything) {
    return (
      <div className="text-zinc-500 italic text-sm text-center py-8 space-y-2">
        <div>{t('noItemsInSection')}</div>
        {pointToVehicleButton && (
          <div className="text-blue-300 text-[11px] not-italic">
            {t('vehicleWargearHintA')}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {pointToVehicleButton && (
        <div className="px-2 py-1.5 bg-blue-900/20 border border-blue-800 text-[10px] text-blue-300">
          {t('vehicleWargearHintB')}
        </div>
      )}
      {/* Regular equipment — hidden when opened via category button */}
      {showRegular && (
        <div className="space-y-1">
          {regular.map((arm, i) => {
            const uniqueSel = isUniqueSelected ? isUniqueSelected(arm) : false;
            const needsTarget = requiresWeaponTarget(arm.desc) && availableWeapons.length > 0;
            const chosenTarget = eqTargetWeapon[arm.name] ?? '';
            // ~18 relics ("gains one of the following: +6" Range / +1 Strength / -1 AP / +1 AT")
            // need a second picker alongside the weapon-target one — reuses the SAME named-choice
            // mechanism already built for Crusade weapon/Paragon of war (a fixed pool, read from
            // the item's own desc text via parseEnumerableWeaponChoices instead of a hardcoded
            // list, since not every item offers all 4 — Heavenfall blade excludes Range).
            const enumOptions = isEnumerableWeaponChoice(arm.desc) ? parseEnumerableWeaponChoices(arm.desc ?? null) : [];
            // Orders of the Hekatonystika (Horus Heresy): the item's own text lists six NAMED orders and says "only one": the same picker, with the names read from the text.
            const namedChoices = (enumOptions.length === 0 && arm.name !== 'Crusade weapon' && arm.name !== 'Paragon of war') ? parseNamedChoices(arm.desc) : [];
            const needsPower = arm.name === 'Paragon of war' || arm.name === 'Crusade weapon' || enumOptions.length > 0 || namedChoices.length > 0;
            const chosenPower = eqExarchPower[arm.name] ?? '';
            // "Must be purchased for each weapon separately": the picker stays open after the first purchase so the
            // next weapon can be chosen, and a weapon that already has it cannot be picked again.
            const perWeapon = isPerWeaponPurchase(arm.desc);
            const takenTargets = perWeapon ? (countsCtx?.targetsTakenOf(arm.name) ?? []) : [];
            // Eldar 1.13: "Paragon of war ... must chose two Exarch powers". The two names travel together in `chosenPower` ("A + B").
            const isParagon = arm.name === 'Paragon of war';
            const powersChosen = chosenPower.split(' + ').filter(Boolean);
            const canAdd = !uniqueSel && (!needsTarget || (chosenTarget !== '' && !takenTargets.includes(chosenTarget))) && (!needsPower || chosenPower !== '') && (!isParagon || powersChosen.length === 2);
            return (
              <div key={i}>
                <ArmoryItemRow
                  arm={arm} isChar={isChar} markless={markless}
                  justAdded={lastAdded === arm.name}
                  disabled={!canAdd}
                  reason={uniqueSel ? (reasonFor?.(arm) ?? null)
                    : (needsTarget && chosenTarget === '') ? t('armReasonPickWeapon')
                    : (needsPower && (chosenPower === '' || (isParagon && powersChosen.length < 2))) ? t('armReasonPickEnh') : null}
                  selectedArmoryId={getSelId ? getSelId(arm.name) : undefined}
                  ptsOverride={getPts ? getPts(arm) : undefined}
                  onRemove={onRemove}
                  onAdd={() => canAdd && onAdd(arm)}
                />
                {/* Weapon target picker — shown when item needs to target a specific weapon */}
                {needsTarget && !uniqueSel && (!getSelId?.(arm.name) || allowsMultipleCopies(arm.desc) || perWeapon) && (
                  <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('applyToLabel')}</span>
                    <select
                      value={chosenTarget}
                      onChange={e => onSetEqTargetWeapon?.(arm.name, e.target.value)}
                      className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                    >
                      <option value="">{t('selectWeaponOption')}</option>
                      {targetsFor(arm, availableWeapons, meleeWeapons, notMasterCraftable).map(wn => (
                        <option key={wn} value={wn} disabled={takenTargets.includes(wn)}>{wn}{takenTargets.includes(wn) ? ' — ' + t('takenLabel') : ''}</option>
                      ))}
                    </select>
                  </div>
                )}
                {/* Named-choice picker — Eldar's "Paragon of war" (Exarch Power), Horus Heresy's
                    "Crusade weapon" (one of 5 named enhancements), or one of the ~18 relics whose
                    own text enumerates 3-4 Range/Strength/AP/AT options. Same mechanism, pool
                    read from the right source per item. */}
                {/* GH#136: this used to hide the moment the item was bought, so a relic whose own
                    text says "Can be taken multiple times" could not be given a SECOND, different
                    enhancement -- "+ Add another" reused the pending choice and duplicated it.
                    Stays open for those, and the options already spoken for are disabled. */}
                {needsPower && !uniqueSel && (!getSelId?.(arm.name) || allowsMultipleCopies(arm.desc)) && (
                  <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">
                      {arm.name === 'Paragon of war' ? t('exarchPowerLabel') : t('enhancementLabel')}
                    </span>
                    <select
                      value={isParagon ? (powersChosen[0] ?? '') : chosenPower}
                      onChange={e => onSetEqExarchPower?.(arm.name, isParagon ? [e.target.value, powersChosen[1]].filter(Boolean).join(' + ') : e.target.value)}
                      className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                    >
                      <option value="">{arm.name === 'Paragon of war' ? t('selectPowerOption') : t('selectEnhancementOption')}</option>
                      {(arm.name === 'Paragon of war' ? ELDAR_EXARCH_POWERS
                        : arm.name === 'Crusade weapon' ? CRUSADE_WEAPON_ENHANCEMENTS
                        : namedChoices.length > 0 ? namedChoices
                        : enumOptions).map(pn => {
                        const taken = (takenEnhancements?.(arm) ?? []).includes(pn) || (isParagon && pn === powersChosen[1]);
                        return <option key={pn} value={pn} disabled={taken}>{pn}{taken ? ' — ' + t('takenLabel') : ''}</option>;
                      })}
                    </select>
                    {isParagon && (
                      <select
                        value={powersChosen[1] ?? ''}
                        onChange={e => onSetEqExarchPower?.(arm.name, [powersChosen[0], e.target.value].filter(Boolean).join(' + '))}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectPowerOption')}</option>
                        {ELDAR_EXARCH_POWERS.map(pn => <option key={pn} value={pn} disabled={pn === powersChosen[0]}>{pn}{pn === powersChosen[0] ? ' — ' + t('takenLabel') : ''}</option>)}
                      </select>
                    )}
                  </div>
                )}
                {/* Daemon weapon ability picker — shown inline right under whichever gateway
                    item ("Daemon weapon" / "Greater Daemon weapon") this unit has bought, so
                    picking the abilities doesn't require hunting down a separate tab. */}
                {daemonWeapon && (arm.name === 'Daemon weapon' || arm.name === 'Greater Daemon weapon') && getSelId?.(arm.name) && (
                  <DaemonWeaponPicker
                    pool={daemonWeapon.pool}
                    cap={daemonWeapon.cap}
                    selections={daemonWeapon.selections}
                    lastAdded={lastAdded}
                    availableWeapons={availableWeapons}
                    dwTargetWeapon={daemonWeapon.dwTargetWeapon}
                    onSetTargetWeapon={daemonWeapon.onSetTargetWeapon}
                    isTakenElsewhere={daemonWeapon.isTakenElsewhere}
                    onAdd={daemonWeapon.onAdd}
                    onRemove={daemonWeapon.onRemove}
                  />
                )}
                {/* Reaver Lord — the cross-armoury pick, inline under the item once it is bought. */}
                {reaverLord && BORROW_GATEWAYS.includes(arm.name) && getSelId?.(arm.name) && (
                  <ReaverLordPicker
                    gateway={arm.name}
                    pools={reaverLord.pools}
                    chosen={reaverLord.chosen}
                    onChoose={reaverLord.onChoose}
                    onClear={reaverLord.onClear}
                    isTakenElsewhere={reaverLord.isTakenElsewhere}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Veteran abilities */}
      {showVeteran && (
        <div>
          {!filterCategory && (
            <div className="flex items-center gap-2 mb-1 border-t border-zinc-700 pt-2">
              <span className="text-[10px] text-amber-600 uppercase tracking-widest">{vetHeading ?? t('veteranAbilities')}</span>
              {armoryVetMax !== null && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                  veteranSlotsFull
                    ? 'bg-red-900/40 border-red-700 text-red-400'
                    : 'bg-amber-900/30 border-amber-700 text-amber-400'
                }`}>
                  {veteranItemsUsed}/{armoryVetMax}
                </span>
              )}
            </div>
          )}
          {filterCategory === 'veteran' && armoryVetMax !== null && (
            <div className="flex items-center gap-2 mb-2 px-1">
              <span className="text-[10px] text-zinc-400 uppercase tracking-widest">{t('slotsUsedLabel')}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
                veteranSlotsFull
                  ? 'bg-red-900/40 border-red-700 text-red-400'
                  : 'bg-amber-900/30 border-amber-700 text-amber-400'
              }`}>
                {veteranItemsUsed}/{armoryVetMax}
              </span>
            </div>
          )}
          <div className="space-y-1">
            {veteran.map((arm, i) => {
              const inProfile = profileAbilityNames.has(arm.name.toLowerCase());
              const isSelected = !!(getSelId ? getSelId(arm.name) : undefined);
              return (
                <ArmoryItemRow
                  key={i} arm={arm} isChar={isChar} markless={markless}
                  disabled={(armoryVetMax !== null && (veteranSlotsFull || isSelected) && !inProfile) || inProfile}
                  reason={armoryVetMax !== null && veteranSlotsFull && !isSelected && !inProfile ? t('armReasonVet') : null}
                  justAdded={lastAdded === arm.name}
                  priceLabel={vetPriceLabel(arm)}
                  inProfile={inProfile}
                  selectedArmoryId={getSelId ? getSelId(arm.name) : undefined}
                  onRemove={onRemove}
                  onAdd={() => !inProfile && !isSelected && onAdd(arm)}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Vehicle upgrades */}
      {showVehicle && (
        <div>
          {!filterCategory && (
            <div className="text-[10px] text-amber-600 uppercase tracking-widest mb-1 border-t border-zinc-700 pt-2">
              {t('armoryTitleVehicle')}
            </div>
          )}
          <div className="space-y-1">
            {vehicle.map((arm, i) => {
              // Vehicle-category items are almost all flat "click to buy" purchases, but IG's
              // "Regimental artefact" is the one exception in the whole game: it needs the SAME
              // weapon-target + enumerable-enhancement pickers as the "regular" equipment section
              // above (GH#109: buying it on a Leman Russ Tank Commander/Baneblade never asked
              // which weapon it applies to, so the bonus had nowhere to go — the flat button here
              // called onAdd() straight away, with no chance to populate eqTargetWeapon/
              // eqExarchPower first). Mirrors the regular section's needsTarget/enumOptions/
              // canAdd logic exactly rather than inventing a second version of it.
              const needsTarget = requiresWeaponTarget(arm.desc) && availableWeapons.length > 0;
              const chosenTarget = eqTargetWeapon[arm.name] ?? '';
              const enumOptions = isEnumerableWeaponChoice(arm.desc) ? parseEnumerableWeaponChoices(arm.desc) : [];
              const needsPower = enumOptions.length > 0;
              const chosenPower = eqExarchPower[arm.name] ?? '';
              const canAdd = (!needsTarget || chosenTarget !== '') && (!needsPower || chosenPower !== '');
              return (
                <div key={i}>
                  <ArmoryItemRow arm={arm} isChar={isChar} markless={markless} justAdded={lastAdded === arm.name} disabled={!canAdd} reason={(needsTarget && chosenTarget === '') ? t('armReasonPickWeapon') : (needsPower && chosenPower === '') ? t('armReasonPickEnh') : null} priceLabel={vehPriceLabel(arm)} selectedArmoryId={getSelId ? getSelId(arm.name) : undefined} onRemove={onRemove} onAdd={() => canAdd && onAdd(arm)} />
                  {needsTarget && !(getSelId?.(arm.name)) && (
                    <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                      <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('applyToLabel')}</span>
                      <select
                        value={chosenTarget}
                        onChange={e => onSetEqTargetWeapon?.(arm.name, e.target.value)}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectWeaponOption')}</option>
                        {targetsFor(arm, availableWeapons, meleeWeapons, notMasterCraftable).map(wn => (
                          <option key={wn} value={wn}>{wn}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {needsPower && !(getSelId?.(arm.name)) && (
                    <div className="px-3 pb-2 flex items-center gap-2 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
                      <span className="text-[10px] text-zinc-400 uppercase tracking-wide shrink-0">{t('enhancementLabel')}</span>
                      <select
                        value={chosenPower}
                        onChange={e => onSetEqExarchPower?.(arm.name, e.target.value)}
                        className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                      >
                        <option value="">{t('selectEnhancementOption')}</option>
                        {enumOptions.map(pn => (
                          <option key={pn} value={pn}>{pn}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Daemon weapon ability picker ────────────────────────────────────────────

/**
 * Red Corsairs "Reaver Lord" — Chaos Space Marines 1.03, verbatim:
 *   "Select a single item from any Space Marine or Chaos Space Marine Armory for the stated cost.
 *    Requirements like 'Only for psykers' must be met. Unique."
 *
 * Shown once the Reaver Lord itself has been bought. What it fetches is added as an ORDINARY
 * selection carrying the borrowed item's own price and section, tagged with `borrowedVia` — so
 * pricing, resolution and the item's own rules text all flow through the machinery that already
 * exists, and dropping the Reaver Lord takes the borrowed item with it (see the store's
 * removeArmoryItem).
 *
 * "For the stated cost" means the item's CHARACTER price: the Reaver Lord is character-only
 * (p_unit is "-" on the sheet), so anything it fetches is being taken by a character model.
 */
function ReaverLordPicker({
  gateway, pools, chosen, onChoose, onClear, isTakenElsewhere,
}: {
  /** Which item opened the picker: 'Reaver Lord' or 'I.O.U' — each has its own sheet wording. */
  gateway: string;
  /** Armoury label → its items, already filtered to what a character may take. */
  pools: Record<string, ArmoryItem[]>;
  chosen: { id: string; itemName: string; source: string; points: number } | null;
  onChoose: (arm: ArmoryItem, source: string) => void;
  onClear: (id: string) => void;
  isTakenElsewhere: (arm: ArmoryItem) => boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState<string>('');
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();

  if (chosen) {
    return (
      <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-amber-600 uppercase tracking-widest">{t(gateway === 'I.O.U' ? 'iouChosenLabel' : 'reaverLordChosenLabel')}</div>
            <div className="text-sm text-zinc-200 truncate">{nm(chosen.itemName)}</div>
            <div className="text-[10px] text-zinc-500">{chosen.source}</div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className="font-bold text-sm text-amber-500 whitespace-nowrap">+{chosen.points} pts</span>
            <button
              onClick={() => onClear(chosen.id)}
              className="text-[11px] px-2 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
            >
              {t('removeUnit')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const labels = Object.keys(pools);
  return (
    <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700 space-y-1.5">
      <div className="text-[10px] text-amber-600 uppercase tracking-widest">{t(gateway === 'I.O.U' ? 'iouPickLabel' : 'reaverLordPickLabel')}</div>
      <input
        value={filter}
        onChange={e => setFilter(e.target.value)}
        placeholder={t('reaverLordSearch')}
        className="w-full bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-amber-600"
      />
      <div className="max-h-64 overflow-y-auto space-y-1">
        {labels.map(label => {
          const items = pools[label].filter(a => !q || a.name.toLowerCase().includes(q)
            || (a.desc ?? '').toLowerCase().includes(q));
          if (items.length === 0) return null;
          const isOpen = q !== '' || open === label;
          return (
            <div key={label} className="border border-zinc-700/70">
              <button
                onClick={() => setOpen(o => (o === label ? '' : label))}
                className="w-full flex justify-between items-center px-2 py-1 bg-zinc-900/70 hover:bg-zinc-800"
              >
                <span className="text-[11px] text-zinc-300">{label}</span>
                <span className="text-[10px] text-zinc-500">{items.length} {isOpen ? '▲' : '▼'}</span>
              </button>
              {isOpen && (
                <div className="p-1 space-y-0.5">
                  {items.map((arm, i) => {
                    const taken = isTakenElsewhere(arm);
                    const pts = parsePrice(arm.p_char) ?? parsePrice(arm.p_unit);
                    return (
                      <button
                        key={i}
                        disabled={taken || pts == null}
                        onClick={() => onChoose(arm, label)}
                        className={`w-full text-left px-2 py-1 border text-[11px] flex justify-between gap-2 ${
                          taken || pts == null
                            ? 'border-zinc-800 text-zinc-600 cursor-not-allowed'
                            : 'border-zinc-700 text-zinc-300 hover:border-amber-700 hover:text-amber-300'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{nm(arm.name)}</span>
                          {arm.desc && <span className="block text-[10px] text-zinc-500 truncate">{localiseAbility(arm.desc)}</span>}
                        </span>
                        <span className="shrink-0 font-bold">
                          {taken ? t('takenByAnotherUnit') : pts == null ? '—' : `+${pts}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DaemonWeaponPicker({
  pool, cap, selections, lastAdded, availableWeapons,
  dwTargetWeapon, onSetTargetWeapon, isTakenElsewhere, onAdd, onRemove,
}: {
  pool: ArmoryItem[];
  cap: number;
  selections: { id: string; itemName: string; targetWeapon?: string }[];
  lastAdded: string | null;
  availableWeapons: string[];
  dwTargetWeapon: Record<string, string>;
  onSetTargetWeapon: (itemName: string, weaponName: string) => void;
  isTakenElsewhere: (arm: ArmoryItem) => boolean;
  onAdd: (arm: ArmoryItem, targetWeapon?: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useT();
  const capReached = selections.length >= cap;
  return (
    <div className="px-3 pb-2 pt-1.5 bg-zinc-800/40 border-l border-r border-b border-zinc-700 space-y-1">
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-amber-600 uppercase tracking-widest">{t('daemonWeaponAbilitiesLabel')}</span>
        <span className={`text-[10px] font-bold px-1.5 py-0.5 border ${
          capReached ? 'bg-amber-900/30 border-amber-700 text-amber-400' : 'bg-zinc-800 border-zinc-600 text-zinc-400'
        }`}>
          {selections.length}/{cap}
        </span>
      </div>
      {pool.length === 0 ? (
        <div className="text-zinc-500 italic text-[11px] py-1">{t('noDaemonWeaponTraits')}</div>
      ) : pool.map((arm, i) => {
        const sel = selections.find(s => s.itemName === arm.name);
        const takenElsewhere = isTakenElsewhere(arm);
        const unique = isUniqueItem(arm);
        const needsWeapon = isWeaponTrait(arm.desc);
        const chosenWeapon = dwTargetWeapon[arm.name] ?? '';
        const canAdd = !sel && !takenElsewhere && !capReached && (!needsWeapon || chosenWeapon !== '');
        return (
          <div key={i} className={`border text-left ${takenElsewhere ? 'bg-zinc-800/40 border-zinc-700 opacity-50' : 'bg-zinc-900 border-zinc-700'}`}>
            <div className="flex justify-between items-start px-2 py-1.5 gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className={`text-[12px] font-medium ${lastAdded === arm.name ? 'text-green-400' : 'text-zinc-200'}`}>{nm(arm.name)}</span>
                  {lastAdded === arm.name && <span className="text-green-500 text-[10px] font-bold">{t('addedBadge')}</span>}
                  {unique && <span className="text-[9px] bg-amber-900/60 text-amber-300 border border-amber-700 px-1 py-0.5 uppercase tracking-wide">{t('uniqueBadge')}</span>}
                  {sel && <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase">{t('selectedBadge')}</span>}
                  {takenElsewhere && !sel && <span className="text-[9px] bg-red-900/50 text-red-400 border border-red-800 px-1 py-0.5 uppercase">{t('takenByAnotherUnit')}</span>}
                </div>
                {arm.desc && <div className="text-[10px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {arm.p_char != null && (
                  <span className="text-amber-500 font-bold text-[11px] whitespace-nowrap">{arm.p_char >= 0 ? '+' : ''}{arm.p_char} pts</span>
                )}
                {sel ? (
                  <button
                    onClick={() => onRemove(sel.id)}
                    className="text-[10px] px-1.5 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
                  >
                    {t('removeUnit')}
                  </button>
                ) : !takenElsewhere && (
                  <button
                    onClick={() => onAdd(arm, needsWeapon ? (chosenWeapon || undefined) : undefined)}
                    disabled={!canAdd}
                    className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                      canAdd
                        ? 'bg-amber-900/60 border-amber-700 text-amber-300 hover:bg-amber-800'
                        : 'bg-zinc-700 border-zinc-600 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    {needsWeapon && !chosenWeapon ? t('pickWeaponButton') : capReached ? t('capReachedButton') : t('addButton')}
                  </button>
                )}
              </div>
            </div>
            {needsWeapon && !sel && !takenElsewhere && !capReached && (
              <div className="px-2 pb-1.5 flex items-center gap-2">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wide">{t('applyToLabel')}</span>
                <select
                  value={chosenWeapon}
                  onChange={e => onSetTargetWeapon(arm.name, e.target.value)}
                  className="flex-1 bg-zinc-900 border border-zinc-600 text-zinc-200 text-[11px] px-2 py-0.5 focus:outline-none focus:border-amber-600"
                >
                  <option value="">{t('selectWeaponOption')}</option>
                  {availableWeapons.map(wn => (
                    <option key={wn} value={wn}>{wn}</option>
                  ))}
                </select>
              </div>
            )}
            {sel?.targetWeapon && (
              <div className="px-2 pb-1.5 text-[10px] text-zinc-500 italic">{t('appliedToPrefix')} {sel.targetWeapon}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Item rows ────────────────────────────────────────────────────────────────

/** [-] n/cap [+]: the one control for an item that may be held more than once. */
/**
 * An Armory description with the rules named in it explained on hover. A name followed by "(see Warp Spiders)" shows the text that unit's own
 * datasheet gives that ability, read from every codex in the list (the primary army, an allied detachment and any supplement).
 */
function ArmoryDesc({ text }: { text: string }) {
  const data = useArmyStore(s => s.data);
  const allied = useArmyStore(s => s.alliedData);
  const supplements = useArmyStore(s => s.supplementData);
  const see = useMemo(() => ({
    units: {
      ...(allied?.units ?? {}),
      ...Object.assign({}, ...Object.values(supplements ?? {}).map(d => d?.units ?? {})),
      ...(data?.units ?? {}),
    },
    drones: [...(data?.drones ?? []), ...(allied?.drones ?? [])],
    disciplines: { ...(allied?.disciplines ?? {}), ...(data?.disciplines ?? {}) },
  }), [data, allied, supplements]);
  return <RuleText text={text} see={see} />;
}

function CopyStepper({ arm, selId, count, cap, canAdd, onAdd, onRemove, addLabel, removeLabel }: {
  arm: ArmoryItem; selId: string;
  count: number; cap: number; canAdd: boolean; onAdd: () => void; onRemove: () => void; addLabel: string; removeLabel: string;
}) {
  const t = useT(), counts = useContext(ArmoryCountsContext);
  // Four Chosen with the same kit were four clicks per item, and one copy looked like enough for the squad.
  const room = canAdd && counts ? counts.roomFor(arm, selId) : 0;
  return (
    <div className="inline-flex items-center border border-zinc-600 bg-zinc-900 shrink-0">
      <button type="button" onClick={e => { e.stopPropagation(); onRemove(); }} title={removeLabel} aria-label={removeLabel}
        className="w-6 h-6 text-sm leading-none text-zinc-300 hover:bg-red-900/60 hover:text-red-200">−</button>
      <span className="min-w-[2.6rem] text-center text-[11px] font-mono text-amber-300 select-none">{count}/{Number.isFinite(cap) ? cap : '∞'}</span>
      <button type="button" onClick={e => { e.stopPropagation(); if (canAdd) onAdd(); }} disabled={!canAdd} title={addLabel} aria-label={addLabel}
        className="w-6 h-6 text-sm leading-none text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-30 disabled:cursor-not-allowed">+</button>
      {room > 1 && (
        <button type="button" onClick={e => { e.stopPropagation(); counts!.buyForAll(arm, selId); }} title={t('armForAllHint').replace('{n}', String(count + room))} aria-label={t('armForAllHint').replace('{n}', String(count + room))}
          className="h-6 px-1.5 text-[10px] uppercase leading-none border-l border-zinc-600 text-emerald-300 hover:bg-emerald-900/60">{t('armForAll')}</button>
      )}
    </div>
  );
}

export function ArmoryItemRow({
  arm, isChar, disabled = false, justAdded = false, priceLabel, inProfile = false, onAdd,
  selectedArmoryId, onRemove,
  ptsOverride, markless = false, reason,
}: {
  arm: ArmoryItem;
  isChar: boolean;
  disabled?: boolean;
  justAdded?: boolean;
  priceLabel?: string;
  inProfile?: boolean;
  onAdd: () => void;
  selectedArmoryId?: string;
  onRemove?: (id: string) => void;
  /** Override the price display. null = show "—" (cannot be purchased). undefined = use existing isChar logic. */
  ptsOverride?: number | null;
  /** True for Horus Heresy supplement items: a trailing ᵀ is Terminator-compat, not Mark of Tzeentch. */
  markless?: boolean;
  /** Why the row is greyed out, in words. */
  reason?: string | null;
}) {
  const t = useT();
  const counts = useContext(ArmoryCountsContext);
  const copyCount = selectedArmoryId && counts ? counts.countOf(selectedArmoryId) : 1;
  const copyCapacity = selectedArmoryId && counts ? counts.capOf(arm, selectedArmoryId) : 1;
  const requiredMark = markless ? null : itemRequiredMark(arm.name);
  const displayName = markless ? arm.name : stripMarkGlyph(arm.name);
  const markBadgeClass = requiredMark ? (MARK_BADGE[requiredMark] ?? 'bg-zinc-800 text-zinc-300 border-zinc-600') : '';

  const charPrice = parsePrice(arm.p_char);
  const unitPrice = parsePrice(arm.p_unit);
  // Use ptsOverride when explicitly provided (including null); fall back to isChar logic
  const pts = ptsOverride !== undefined ? ptsOverride : (isChar ? (charPrice ?? unitPrice) : unitPrice);
  // A "Special" cost is a price the PLAYER computes (from the weapon it enhances, or from the
  // item a Red Corsairs Reaver Lord picks), not an absent one. Treating it as absent greyed the
  // row out and made a legal purchase impossible, which is why it is excluded from the block
  // below rather than just relabelled.
  const costIsSpecial = isWeaponCostSpecial(arm.desc);
  const priceIsNull = pts === null && !costIsSpecial;
  // "Special" cost items (cost = the enhanced weapon) carry 0 in the total but must not read as
  // "+0 pts" / free — the price is deliberately player-computed from the weapon, per the desc.
  const displayPrice = isWeaponCostSpecial(arm.desc)
    ? 'Special'
    : (priceLabel ?? (priceIsNull ? '—' : (pts != null ? `${pts >= 0 ? '+' : ''}${pts} pts` : '—')));

  if (selectedArmoryId && onRemove) {
    return (
      <div className="w-full flex items-start px-3 py-2 border text-left gap-2 bg-zinc-800/50 border-zinc-600">
        <div
          onClick={() => onRemove(selectedArmoryId)}
          title={t('removeUnit')}
          className="w-4 h-4 mt-0.5 border flex items-center justify-center shrink-0 cursor-pointer bg-amber-700 border-amber-600"
        >
          <span className="text-[8px] text-white leading-none">✓</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-sm font-medium text-zinc-400">{nm(displayName)}</span>
            <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase">{t('selectedBadge')}</span>
            {requiredMark && (
              <span className={`text-[9px] border px-1 py-0.5 uppercase tracking-wide ${markBadgeClass}`}>{requiredMark}</span>
            )}
            {isItemGravisCompat(arm) && (
              <span className="text-[9px] bg-blue-800 text-white px-1 py-0.5 uppercase">{t('gravisBadge')}</span>
            )}
            {isItemTermCompat(arm) && (
              <span className="text-[9px] bg-amber-800 text-white px-1 py-0.5 uppercase">{t('termBadge')}</span>
            )}
          </div>
          {arm.desc && <div className="text-[11px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
          <ArmoryWeaponStats arm={arm} />
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="font-bold text-sm whitespace-nowrap text-zinc-500">{displayPrice}</span>
          {copyCapacity > 1 ? (
            <CopyStepper arm={arm} selId={selectedArmoryId} count={copyCount} cap={copyCapacity} canAdd={!disabled} onAdd={onAdd}
              onRemove={() => onRemove(selectedArmoryId)} addLabel={t('addAnotherButton')} removeLabel={t('armRemoveOne')} />
          ) : (
            <button
              onClick={() => onRemove(selectedArmoryId)}
              className="text-[11px] px-2 py-0.5 border uppercase tracking-wide bg-red-900/60 border-red-700 text-red-300 hover:bg-red-800"
            >
              {t('removeUnit')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={onAdd}
      disabled={disabled || priceIsNull}
      className={`w-full flex items-start px-3 py-2 border text-left gap-2 transition-all duration-200
        ${inProfile
          ? 'bg-zinc-800/50 border-zinc-700 opacity-50 cursor-not-allowed'
          : (disabled || priceIsNull)
            ? 'bg-zinc-800 border-zinc-700 opacity-40 cursor-not-allowed'
            : justAdded
              ? 'bg-green-900/30 border-green-600'
              : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700'
        }`}
    >
      <div
        aria-hidden="true"
        className={`w-4 h-4 mt-0.5 border flex items-center justify-center shrink-0
          ${(disabled || priceIsNull || inProfile) ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-900 border-zinc-600'}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 flex-wrap">
          <span className={`text-sm font-medium transition-colors ${justAdded ? 'text-green-400' : 'text-zinc-200'}`}>
            {nm(displayName)}
          </span>
          {justAdded && <span className="text-green-500 text-xs font-bold">{t('addedBadge')}</span>}
          {inProfile && <span className="text-[9px] bg-zinc-700 text-zinc-400 px-1 py-0.5 uppercase tracking-wide">{t('inProfileBadge')}</span>}
          {requiredMark && (
            <span className={`text-[9px] border px-1 py-0.5 uppercase tracking-wide ${markBadgeClass}`}>{requiredMark}</span>
          )}
          {arm.gravis_compat && (
            <span className="text-[9px] bg-blue-800 text-white px-1 py-0.5 uppercase">{t('gravisBadge')}</span>
          )}
          {arm.term_compat && (
            <span className="text-[9px] bg-amber-800 text-white px-1 py-0.5 uppercase">{t('termBadge')}</span>
          )}
        </div>
        {arm.desc && <div className="text-[11px] text-zinc-500 mt-0.5"><ArmoryDesc text={localiseAbility(arm.desc)} /></div>}
        {(reason ?? (priceIsNull ? t('armReasonNoPrice') : null)) && (disabled || priceIsNull) && !inProfile && (
          <div className="text-[11px] text-amber-500 mt-0.5">⛔ {reason ?? t('armReasonNoPrice')}</div>
        )}
        <ArmoryWeaponStats arm={arm} />
      </div>
      <span className={`font-bold text-sm whitespace-nowrap shrink-0 ${justAdded ? 'text-green-400' : inProfile ? 'text-zinc-500' : priceIsNull ? 'text-zinc-500' : 'text-amber-500'}`}>
        {inProfile ? t('freeSlotLabel') : displayPrice}
      </span>
    </button>
  );
}

function ArmoryWeaponStats({ arm }: { arm: ArmoryItem }) {
  const t = useT();
  if (arm.profiles && arm.profiles.length > 0) {
    return (
      <div className="mt-0.5 space-y-0.5">
        {arm.profiles.map((p, i) => (
          <div key={i} className="text-[10px] text-zinc-600">
            <span className="text-zinc-500 italic">{p.name}:</span>{' '}
            {p.range} · <WeaponTypeTip type={p.type} /> · S{p.s} AP{p.ap} D{p.d}
            {p.abilities && p.abilities !== '-' && <span> · {rl(p.abilities)}</span>}
          </div>
        ))}
      </div>
    );
  }
  if (arm.range) {
    return (
      <div className="text-[10px] text-zinc-600 mt-0.5">
        {arm.range} · <WeaponTypeTip type={arm.type ?? ""} /> · S{arm.s} AP{arm.ap} D{arm.d}
        {arm.abilities && arm.abilities !== '-' && <span> · {rl(arm.abilities)}</span>}
      </div>
    );
  }
  if (arm.abilities) {
    return <div className="text-[10px] text-zinc-600 italic mt-0.5">{rl(arm.abilities)}</div>;
  }
  return <div className="text-[10px] text-zinc-600 italic mt-0.5">{t('seeFactionRulesProfile')}</div>;
}

/**
 * Checkbox-table view of the Armory's Weapons tab, requested on Discord (Unwise): "sometimes I
 * already know what gear I want and I find the checkbox menu very intuitive and fast." Same
 * column layout as the datasheet's own weapon-swap tables (UnitCard.tsx) — WEAPON/RANGE/TYPE/S/
 * AP/D/ABILITIES/PTS — just fed from ArmoryItem[] instead of a Choice[], since both shapes already
 * carry the same stat fields. Equipment stays on the card view: most equipment items have no
 * range/S/AP/D to put in these columns.
 *
 * Ownership is binary (checked/unchecked), same simplification the swap tables themselves use —
 * a multi-model unit that can buy several copies of one weapon still uses the card view's own
 * "Add another" button for the second-and-later copies; this table only toggles the first.
 *
 * Multi-profile items (`arm.profiles`, e.g. a combi-weapon's separate fire modes) show their
 * FIRST profile's stats in the row — full per-profile sub-rows belong to a future pass if this
 * shape turns out to be common in practice; today's items are effectively all single-profile.
 */
export function ArmoryWeaponTable({
  items, isBlocked, reasonOverride, getPts, getSelId, getCount, onAdd, onRemove, justAddedName, markless = false,
}: {
  items: ArmoryItem[];
  isBlocked: (arm: ArmoryItem) => boolean;
  /** Why a blocked row is blocked, when that is not the unit's own armoury rules (the Inquisition authority cap). */
  reasonOverride?: (arm: ArmoryItem) => string | null;
  getPts: (arm: ArmoryItem) => number | null;
  getSelId: (name: string) => string | undefined;
  /** How many copies are owned — see getSelCount. A weapon may be bought once per model. */
  getCount: (name: string) => number;
  onAdd: (arm: ArmoryItem) => void;
  onRemove: (id: string) => void;
  justAddedName?: string;
  markless?: boolean;
}) {
  const t = useT();
  const counts = useContext(ArmoryCountsContext);
  // Click a header to sort (click again to reverse); a third click restores the sheet order.
  const [sort, setSort] = useState<{ key: 'name' | 'range' | 'type' | 'pts'; dir: 1 | -1 } | null>(null);
  const toggleSort = (key: 'name' | 'range' | 'type' | 'pts') =>
    setSort(cur => !cur || cur.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null);
  const rangeNum = (a: ArmoryItem) => { const pr = a.profiles && a.profiles.length > 0 ? a.profiles[0] : a; const m = String(pr.range ?? '').match(/\d+/); return m ? Number(m[0]) : 0; };
  const sorted = useMemo(() => {
    if (!sort) return items;
    const keyOf = (a: ArmoryItem): string | number => {
      const pr = a.profiles && a.profiles.length > 0 ? a.profiles[0] : a;
      if (sort.key === 'name') return stripMarkGlyph(a.name).toLowerCase();
      if (sort.key === 'range') return rangeNum(a);
      if (sort.key === 'type') return String(pr.type ?? '').toLowerCase();
      return getPts(a) ?? Number.MAX_SAFE_INTEGER;
    };
    return [...items].sort((x, y) => { const a = keyOf(x), b = keyOf(y); return (a < b ? -1 : a > b ? 1 : 0) * sort.dir; });
  }, [items, sort, getPts]);
  const arrow = (key: string) => sort?.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '';
  const sortable = 'cursor-pointer select-none hover:text-zinc-200';
  return (
    <div className="overflow-x-auto bg-zinc-900 border border-zinc-600">
      {/* NOT table-fixed — same reasoning as the datasheet's own weapon-swap table: forcing the
          declared percentages in this narrow panel piles the headers on top of each other. */}
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-zinc-600">
            <th className="py-1.5 pl-2 w-[7%]" />
            <th className={`text-left text-zinc-400 font-semibold py-1.5 pr-2 text-[10px] uppercase tracking-wide w-[22%] ${sortable}`} onClick={() => toggleSort('name')}>{t('weapon')}{arrow('name')}</th>
            <th className={`text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[9%] ${sortable}`} onClick={() => toggleSort('range')}>{t('rangeFullLabel')}{arrow('range')}</th>
            <th className={`text-left text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[12%] ${sortable}`} onClick={() => toggleSort('type')}>{t('typeFullLabel')}{arrow('type')}</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">S</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">AP</th>
            <th className="text-center text-zinc-400 font-semibold py-1.5 px-1 text-[10px] uppercase tracking-wide w-[6%]">D</th>
            <th className="text-left text-zinc-400 font-semibold py-1.5 pl-2 text-[10px] uppercase tracking-wide">{t('abilities')}</th>
            <th className={`text-right text-zinc-500 font-normal py-1.5 px-2 text-[10px] uppercase w-[8%] ${sortable}`} onClick={() => toggleSort('pts')}>{t('ptsHeader')}{arrow('pts')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((arm, i) => {
            const selId = getSelId(arm.name);
            const owned = !!selId;
            const count = getCount(arm.name);
            const blocked = isBlocked(arm);
            const pts = getPts(arm);
            const costIsSpecial = isWeaponCostSpecial(arm.desc);
            const priceIsNull = pts === null && !costIsSpecial;
            const disabled = !owned && (blocked || priceIsNull);
            const ptsLabel = costIsSpecial ? t('armSpecial') : (pts != null ? `${pts >= 0 ? '+' : ''}${pts}` : '—');
            const displayName = markless ? arm.name : stripMarkGlyph(arm.name);
            const profile = arm.profiles && arm.profiles.length > 0 ? arm.profiles[0] : arm;
            return (
              <tr
                key={i}
                title={localiseAbility(arm.desc ?? "")}
                className={`border-b border-zinc-700/40 last:border-b-0 ${disabled ? 'opacity-60' : ''} ${justAddedName === arm.name ? 'bg-green-900/20' : ''}`}
              >
                {/* A COUNTER, not a checkbox. Clicking the box buys another copy and shows how
                    many are owned; the "−" beside it gives one back. The old control toggled, so
                    the click meant to buy a second Big choppa returned the first (GH#170/#171). */}
                <td className="py-1.5 pl-2">
                  {owned && counts && counts.capOf(arm, selId!) > 1 ? (
                    <CopyStepper arm={arm} selId={selId!} count={count} cap={counts.capOf(arm, selId!)} canAdd={!blocked}
                      onAdd={() => onAdd(arm)} onRemove={() => onRemove(selId!)}
                      addLabel={t('addAnotherButton')} removeLabel={t('armRemoveOne')} />
                  ) : (
                    <div
                      // One copy at most: the click buys it, and gives it back once it is held.
                      onClick={() => { if (owned && blocked) onRemove(selId!); else if (!disabled) onAdd(arm); }}
                      title={owned ? t('armRemoveOne') : undefined}
                      className={`w-4 h-4 border flex items-center justify-center transition-colors
                        ${owned ? 'bg-amber-700 border-amber-600' : 'bg-zinc-900 border-zinc-600 hover:border-zinc-400'}
                        ${disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : 'cursor-pointer'}`}
                    >
                      {owned && <span className="text-[8px] text-white leading-none">✓</span>}
                    </div>
                  )}
                </td>
                <td className="py-1.5 pr-2 font-medium text-zinc-100">
                  {nm(displayName)}
                  {disabled && !owned && (reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)) && (
                    <div className="text-[10px] font-normal text-amber-500">⛔ {reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)}</div>
                  )}
                  {disabled && !owned && priceIsNull && !(reasonOverride ? reasonOverride(arm) : counts?.reasonOf(arm)) && (
                    <div className="text-[10px] font-normal text-amber-500">⛔ {t('armReasonNoPrice')}</div>
                  )}
                </td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.range ?? '-'}</td>
                <td className="py-1.5 px-1 text-zinc-300">{rl(profile.type ?? '-')}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.s ?? '-'}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.ap ?? '-'}</td>
                <td className="py-1.5 px-1 text-center text-zinc-300">{profile.d ?? '-'}</td>
                <td className="py-1.5 pl-2 text-zinc-400">{profile.abilities && profile.abilities !== '-' ? <AbilityTokens text={profile.abilities} /> : '—'}</td>
                <td className="py-1.5 px-2 text-right text-amber-600 whitespace-nowrap">{ptsLabel}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
