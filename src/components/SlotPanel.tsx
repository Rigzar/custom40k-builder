import { Fragment, useState } from 'react';
import { detachmentUnits, type SlotEntry } from '../engine/catalogue';
import { stateFor } from '../engine/detachment';
import { isAlliedEntry } from '../types/army';
import { useArmyStore, type ArmyStore } from '../store/army';
import { SLOT_ORDER, ALLIED_AOP, engagementFor } from '../engine/engagements';
import { skirmishStartsWithBigWeapon } from '../engine/skirmishDamage';
import { SKIRMISH_ALLY_TROOPS, SKIRMISH_ALLY_EXTRA_SLOTS, SKIRMISH_ALLY_EXTRA_MAX, skirmishBarredAtStart, skirmishOverPointCap } from '../engine/skirmishRules';
import { alliedSlotFactor } from '../engine/navyRules';
import { retinueFactionKeys, retinueEligible, RETINUE_MAX_MODELS } from '../engine/legendaryRetinue';
import { bringers, bringerWithRoom, broughtEligibleNames } from '../engine/broughtUnits';
import { ironLordGuardKeys, ironLordGuardEligible } from '../engine/ironLordGuard';
import { getArchetypeRule, getEffectiveHqLimits, archetypeSlotBonus } from '../engine/archetypes';
import { computeFreeSlotAdjustments, computeAlliedFreeSlotAdjustments, freeSlotsFor, dedicatedTransportCap, getSlotUsage, getAopState } from '../engine/validators';
import type { FactionData, Unit } from '../types/data';
import { SLOT_ICONS } from '../assets/slotIcons';
import { useT, type TranslationKey } from '../i18n';
import { csmLegacySlotBonus } from '../engine/codex_csm/legacies';
import { nm } from '../utils/localName';
import { ANY_MARK, EMPTY_CATALOGUE_FILTER, catalogueFilterActive, collectFilterOptions, unitMatchesFilter, type CatalogueFilter, type CatalogueFilterOptions } from '../engine/catalogueFilter';

const SLOT_LABEL_KEY: Record<string, TranslationKey> = {
  'HQ': 'hq', 'Troops': 'troops', 'Elites': 'elites', 'Fast Attack': 'fastAttack',
  'Heavy Support': 'heavySupport', 'Dedicated Transport': 'transport',
  'Fortifications': 'fortifications', 'Flyers': 'flyers', 'Lords of War': 'lordsOfWar',
};

/** Where a catalogue entry's datasheet lives: the army's own units, or an injected / allied faction's slice. */
type UnitSource = { units: Record<string, Unit>; allied?: Record<string, { units: Record<string, Unit> } | undefined> };

/**
 * Narrows the per-slot unit lists to the catalogue filter, in place. Returns what the filter's dropdowns can offer (taken from the
 * units that are listed BEFORE the filter, so every choice returns something), how many units the filter left out and how many remain.
 */
function applyCatalogueFilter(bySlot: Record<string, SlotEntry[]>, src: UnitSource, f: CatalogueFilter): { options: CatalogueFilterOptions; hidden: number; shown: number } {
  const unitOf = (e: SlotEntry): Unit | undefined => e.factionSource ? src.allied?.[e.factionSource]?.units[e.name] : src.units[e.name];
  const all: Unit[] = [];
  for (const slot of SLOT_ORDER) for (const e of bySlot[slot] ?? []) { const u = unitOf(e); if (u) all.push(u); }
  const options = collectFilterOptions(all);
  let hidden = 0;
  if (catalogueFilterActive(f)) {
    for (const slot of SLOT_ORDER) {
      bySlot[slot] = (bySlot[slot] ?? []).filter(e => {
        const u = unitOf(e);
        if (!u || unitMatchesFilter(u, f)) return true;
        hidden++;
        return false;
      });
    }
  }
  return { options, hidden, shown: SLOT_ORDER.reduce((n, slot) => n + (bySlot[slot]?.length ?? 0), 0) };
}

/** Search box plus keyword / ability / weapon ability / Mark selectors above the Unit Catalogue (Unwise, Discord 2026-12-09). */
function CatalogueFilterBar({ filter, onChange, options, hidden, shown }: {
  filter: CatalogueFilter; onChange: (f: CatalogueFilter) => void; options: CatalogueFilterOptions; hidden: number; shown: number;
}) {
  const t = useT();
  const [more, setMore] = useState(false);
  const active = catalogueFilterActive(filter);
  const set = (patch: Partial<CatalogueFilter>) => onChange({ ...filter, ...patch });
  const showMore = more || !!(filter.keyword || filter.ability || filter.weaponAbility || filter.mark);
  const sel = 'w-full min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-1.5 py-1 focus:outline-none focus:border-amber-600';
  return (
    <div className="px-3 py-2 space-y-1.5 bg-zinc-900/40">
      <div className="flex items-center gap-1.5">
        <input
          value={filter.text}
          onChange={e => set({ text: e.target.value })}
          placeholder={t('catFilterSearch')}
          className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-200 text-[11px] px-2 py-1 focus:outline-none focus:border-amber-600"
        />
        <button
          onClick={() => setMore(m => !m)}
          title={t('catFilterMore')}
          className={`shrink-0 text-[10px] px-1.5 py-1 border ${showMore ? 'border-amber-700 text-amber-500' : 'border-zinc-700 text-zinc-500 hover:text-zinc-300'}`}
        >{showMore ? '▲' : '▼'}</button>
        {active && (
          <button
            onClick={() => onChange(EMPTY_CATALOGUE_FILTER)}
            title={t('catFilterClear')}
            className="shrink-0 text-[11px] px-1.5 py-1 text-red-500 hover:text-red-300"
          >✕</button>
        )}
      </div>
      {showMore && (
        <div className="grid grid-cols-2 gap-1.5">
          {options.keywords.length > 0 && (
            <select value={filter.keyword} onChange={e => set({ keyword: e.target.value })} className={sel}>
              <option value="">{t('catFilterKeyword')}</option>
              {options.keywords.map(k => <option key={k} value={k}>{k}</option>)}
            </select>
          )}
          {options.abilities.length > 0 && (
            <select value={filter.ability} onChange={e => set({ ability: e.target.value })} className={sel}>
              <option value="">{t('catFilterAbility')}</option>
              {options.abilities.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          {options.weaponAbilities.length > 0 && (
            <select value={filter.weaponAbility} onChange={e => set({ weaponAbility: e.target.value })} className={sel}>
              <option value="">{t('catFilterWeaponAbility')}</option>
              {options.weaponAbilities.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          {(options.anyMarkable || options.marks.length > 0) && (
            <select value={filter.mark} onChange={e => set({ mark: e.target.value })} className={sel}>
              <option value="">{t('catFilterMark')}</option>
              {options.anyMarkable && <option value={ANY_MARK}>{t('catFilterCanTakeMark')}</option>}
              {options.marks.map(m => <option key={m} value={m}>{t('catFilterMarkOf').replace('{m}', m)}</option>)}
            </select>
          )}
        </div>
      )}
      {active && (
        <div className="text-[10px] italic text-zinc-600">
          {shown === 0 ? t('catFilterNone') : hidden > 0 ? t('catFilterHidden').replace('{n}', String(hidden)) : ''}
        </div>
      )}
    </div>
  );
}

/**
 * Shared unit catalogue for BOTH the primary army and an Allied Detachment —
 * `scope="allied"` reads from `data.allied[alliedFactionKey]` instead of `data` directly, uses
 * the ally's OWN archetype (alliedArchetype) for slot remap/nested-ally injection, and the fixed
 * ALLIED_AOP instead of the engagement's AOP (Core Rules L1834: allies get their own catalogue
 * and AOP, sharing only the point limit). The ally's OWN `base_allied` grant and the Assassins
 * universal grant DO carry over (the ally is its own faction with its own always-on rules,
 * independent of which archetype it picked) — but the PRIMARY-only mechanics below (Chamber
 * Militant, legacy-granted factions, CD/Assassin free-slot adjustments, multi-AOP scaling) are
 * genuinely primary-army-only concepts and stay skipped for the allied-detachment scope.
 * WHICH units a detachment may choose is one answer for both: engine/catalogue.ts.
 */
export function SlotPanel({ scope = 'primary', alliedFactionKey }: { scope?: 'primary' | 'allied'; alliedFactionKey?: string }) {
  const store: ArmyStore = useArmyStore();
  const isAllied = scope === 'allied';
  const { army, engagement, addUnit, alliedFaction } = store;
  const [openState, setOpen] = useState<Record<string, boolean>>({});
  const [catFilter, setCatFilter] = useState<CatalogueFilter>(EMPTY_CATALOGUE_FILTER);
  const filterActive = catalogueFilterActive(catFilter);
  // While a filter is on, every slot that still has a matching unit shows open: the point of filtering is to see the matches.
  const open: Record<string, boolean> = filterActive ? Object.fromEntries(SLOT_ORDER.map(sl => [sl, true])) : openState;
  const t = useT();

  const data = isAllied ? store.data?.allied?.[alliedFactionKey!] : store.data;
  const archetype = (isAllied ? store.alliedArchetype : store.archetype) ?? '';

  if (!data) return null;
  // Battle Setup, Skirmish: leave out of the list the units that are barred before anything is bought (same check as the validator).
  const hideBarred = engagement === 'skirmish' && store.hideSkirmishInvalid;
  if (isAllied && !Object.keys(data.units).length) {
    return <div className="text-[11px] text-zinc-700 px-1 py-1.5 italic">{t('noUnitsAvailable')}</div>;
  }
  const eng = engagementFor(engagement, isAllied ? null : data.faction);
  // The detachment this panel is for, as a codex and its own choices (engine/detachment.ts).
  const asEntry = { factionSource: isAllied ? alliedFactionKey : undefined };
  const own = stateFor(asEntry, store, store.data!);
  const rule = getArchetypeRule(archetype);
  const effectiveSlotUnits = detachmentUnits(data as FactionData, own, rule, army.filter(e => isAlliedEntry(e, alliedFaction) === isAllied),
    isAllied ? { faction: store.data!.faction, archetype: store.archetype } : undefined);

  if (isAllied) {
    /*
     * The ALLIED counts go through getSlotUsage, the same function the validator uses, for the
     * same reason the primary branch already does: this branch used to filter the army by hand,
     * and a hand-rolled count drifts from the rules.
     *
     * It drifted here. The hand-rolled version knew nothing about the Imperial Guard platoon, so
     * every Infantry Squad and Conscript Infantry Platoon linked to a Platoon Command Squad ate a
     * Troops slot of its own instead of folding into the PCS's single one (GH#154). The engine had
     * always counted it correctly — only the panel the player reads was wrong, and it also drove
     * the Elites/FA/HS maxima, which scale with the Troop count.
     */
    // ...and the ally's own "does not occupy a slot" unit rules come off the count, as in the validator (Skirmish gets none).
    // `data` here is the ally's SLICE of data.allied (units and slots, no traits), which is not a FactionData: the engine resolves
    // every ally unit against what it is handed, and a unit with a veteran cap reads data.traits (Truesight, 2026-11-30: a Commissar in
    // an allied Traitor Guard detachment blanked the page). The ally's own full data is what the validator passes, so pass the same.
    let hiddenSkirmish = 0;
    if (hideBarred) {
      for (const slot of SLOT_ORDER) {
        effectiveSlotUnits[slot] = effectiveSlotUnits[slot].filter(e => {
          const d = e.factionSource ? data.allied?.[e.factionSource]?.units[e.name] : data.units[e.name];
          if (d && (skirmishBarredAtStart(d) || skirmishOverPointCap(slot, d.min_cost) || skirmishStartsWithBigWeapon(d, data as never))) { hiddenSkirmish++; return false; }
          return true;
        });
      }
    }
    const catalogueFilter = applyCatalogueFilter(effectiveSlotUnits, data as unknown as UnitSource, catFilter);
    const allyFree = computeAlliedFreeSlotAdjustments(army, (store.alliedData ?? data) as FactionData, alliedFactionKey, store);
    const usedAllied = (slot: string) =>
      Math.max(0, getSlotUsage(army, store.data!, slot, rule, alliedFactionKey ?? undefined, true, engagement, undefined, undefined, store) - freeSlotsFor(allyFree, slot));
    // Core Rules: each Troop beyond 1 grants +1 Elites/FA/HS slot — precompute troop count.
    const allyTroopCount = usedAllied('Troops');
    const allyExtrasUsed = ['Elites', 'Fast Attack', 'Heavy Support'].reduce((n, sl) => n + usedAllied(sl), 0);
    return (
      <div className="divide-y divide-zinc-800/50">
        <CatalogueFilterBar filter={catFilter} onChange={setCatFilter} options={catalogueFilter.options} hidden={catalogueFilter.hidden} shown={catalogueFilter.shown} />
        {SLOT_ORDER.map(slot => {
          const skirmishAlly = engagement === 'skirmish';
          // Imperial Navy, Warrant of Trade: the army doubles its available slots for allied detachments.
          const aFactor = alliedSlotFactor(store.data?.faction);
          const [min, max0] = skirmishAlly
            ? (slot === 'Troops' ? [SKIRMISH_ALLY_TROOPS, SKIRMISH_ALLY_TROOPS] as [number, number] : [0, SKIRMISH_ALLY_EXTRA_SLOTS.includes(slot) ? SKIRMISH_ALLY_EXTRA_MAX : 0] as [number, number])
            : slot === 'HQ'
            ? getEffectiveHqLimits(rule, ALLIED_AOP['HQ'] as [number, number])
            : ALLIED_AOP[slot];
          const max = max0 * aFactor;
          const units = effectiveSlotUnits[slot] ?? [];
          if (max === 0 && units.length === 0) return null;
          if (filterActive && units.length === 0) return null;

          const used = usedAllied(slot);
          // Core Rules L1831: Allied Detachment AOP is "0-ᵀ Transports" — always dynamic.
          // Elites/FA/HS scale with Troop count: max = allyTroopCount (1 Troop → 1 each, 2 Troops → 2 each).
          // Skirmish: one extra unit in total across Elites / Fast Attack / Heavy Support, so once one of them is taken the
          // other two show as full.
          const skirmishExtrasUsed = SKIRMISH_ALLY_EXTRA_SLOTS.reduce((n, sl) => n + usedAllied(sl), 0);
          const effectiveMax = skirmishAlly
            ? (SKIRMISH_ALLY_EXTRA_SLOTS.includes(slot) ? used + Math.max(0, SKIRMISH_ALLY_EXTRA_MAX * aFactor - skirmishExtrasUsed) : max)
            : slot === 'Dedicated Transport'
            ? dedicatedTransportCap(store, store.data as FactionData, getArchetypeRule(archetype), true)
            : (slot === 'Elites' || slot === 'Fast Attack' || slot === 'Heavy Support')
            // Rules author 2026-11-06: ONE shared allowance equal to the Troop count, at most 1 per role.
            ? Math.min(max, used + Math.max(0, allyTroopCount * aFactor - allyExtrasUsed))
            : max;
          const isFull = effectiveMax > 0 && used >= effectiveMax;
          const isUnder = min > 0 && used < min;
          const countColor = isFull ? 'text-red-400' : isUnder ? 'text-amber-400' : 'text-zinc-400';

          return (
            <div key={slot} className="border-b border-zinc-800/70 last:border-b-0">
              <button
                className="w-full flex items-center gap-2 px-3 py-2 hover:bg-zinc-800/50 transition-colors"
                onClick={() => setOpen(o => ({ ...o, [slot]: !o[slot] }))}
              >
                {SLOT_ICONS[slot] && (
                  <img src={SLOT_ICONS[slot]} alt="" className="w-4 h-4 shrink-0"
                    style={{ filter: 'var(--icon-tint)', opacity: 0.5 }} />
                )}
                <span className="font-cinzel text-[10px] uppercase tracking-widest text-emerald-500/80 flex-1 text-left">
                  {t(SLOT_LABEL_KEY[slot] ?? 'hq')}
                </span>
                <span className={`text-[11px] tabular-nums ${countColor}`}>
                  {used}<span className="text-zinc-600">/{effectiveMax > 0 ? effectiveMax : '—'}</span>
                </span>
                <span className="text-zinc-700 text-[10px] ml-1.5">{open[slot] ? '▲' : '▼'}</span>
              </button>

              {open[slot] && (
                <div className="border-t border-zinc-800/60">
                  {units.length === 0 ? (
                    <div className="text-[11px] text-zinc-700 px-4 py-1.5 italic">{t('noUnitsAvailable')}</div>
                  ) : (
                    units.map((entry: SlotEntry) => {
                      const isNested = !!entry.factionSource;
                      const originalSlot = isNested
                        ? data.allied?.[entry.factionSource!]?.units[entry.name]?.slot ?? slot
                        : data.units[entry.name]?.slot ?? slot;
                      return (
                        <button
                          key={`${entry.factionSource ?? 'base'}::${entry.name}`}
                          onClick={() => { addUnit(entry.name, originalSlot, alliedFactionKey, isNested ? entry.factionSource : undefined); }}
                          // A full slot only dims the row and turns the count red, like the primary army's: a unit that occupies no slot
                          // (Necron Royal Court, Hexmark) can only be added into a "full" slot, and the validator still flags a real overflow.
                          className={`w-full flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800/40 last:border-b-0 transition-colors text-left group ${
                            isFull ? 'opacity-60 hover:opacity-100 hover:bg-emerald-900/10' : 'hover:bg-emerald-900/10'
                          }`}
                        >
                          <span className="text-[11px] text-emerald-900 group-hover:text-emerald-500 transition-colors w-3 shrink-0 text-center">+</span>
                          <span className="text-zinc-300 group-hover:text-emerald-300 text-[12px] flex-1 transition-colors">{nm(entry.name)}</span>
                          <span className="text-zinc-500 group-hover:text-emerald-700/70 text-[11px] tabular-nums transition-colors">{entry.minCost ?? '?'} pts</span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
        {hiddenSkirmish > 0 && (
          <div className="px-3 py-1.5 text-[10px] italic text-zinc-600">{t('skirmishHiddenCount').replace('{n}', String(hiddenSkirmish))}</div>
        )}
      </div>
    );
  }

  const primaryData = data as FactionData;

  // Legendary Retinue (Imperial Navy / Inquisition HQ): up to 4 Infantry HQ models of other codices, one per
  // codex, none unique per army. They are listed under their own header in the HQ slot and added flagged, so
  // the validator can make them share one HQ slot (engine/legendaryRetinue.ts).
  {
    const retinueKeys = retinueFactionKeys(primaryData.faction, archetype);
    const members = army.filter(e => e.retinue);
    for (const key of retinueKeys) {
      const fd = primaryData.allied?.[key];
      if (!fd) continue;
      const sameAsAlly = key === alliedFaction;
      const factionTaken = members.some(e => e.factionSource === key);
      for (const name of fd.slot_to_units['HQ'] ?? []) {
        const u = fd.units[name];
        if (!u || !retinueEligible(u)) continue;
        const disabledReason = sameAsAlly ? t('retinueSameAsAlly') : factionTaken ? t('retinueFactionTaken') : members.length >= RETINUE_MAX_MODELS ? t('retinueFull') : undefined;
        effectiveSlotUnits['HQ'].push({ name, factionSource: key, injected: true, retinue: true, groupLabel: 'Legendary Retinue', minCost: u.min_cost, disabledReason });
      }
    }
  }

  // Units a unit of this army brings with it (`Unit.brings_units`, the Horus Heresy Overseer: 1-3 Imperial Guard Troops). They are listed
  // under the slot of the unit that brings them, greyed out until one with room is in the army, and added linked to it so they share its slot.
  {
    const seen = new Set<string>();
    for (const { entry: bringerEntry, rule } of bringers(army, primaryData.units)) {
      if (seen.has(bringerEntry.unitName)) continue;
      seen.add(bringerEntry.unitName);
      const fd = primaryData.allied?.[rule.faction];
      if (!fd) continue;
      const bringer = bringerWithRoom(army, primaryData.units, bringerEntry.unitName);
      const bringerName = bringerEntry.unitName;
      const disabledReason = bringer ? undefined : t('broughtFull');
      for (const name of broughtEligibleNames(fd, rule)) {
        const u = fd.units[name];
        if (!u) continue;
        const slotOfBringer = bringer?.slot ?? bringerEntry.slot;
        if (!slotOfBringer || !effectiveSlotUnits[slotOfBringer]) continue;
        effectiveSlotUnits[slotOfBringer].push({ name, factionSource: rule.faction, injected: true, broughtBy: bringer?.id, groupLabel: (rule.label ?? rule.faction) + ' (' + (bringer?.unitName ?? bringerName) + ')', minCost: u.min_cost, disabledReason });
      }
    }
  }

  // One shared computation with validators.ts, so the catalogue can never grey out a "+" for a
  // unit the validator would accept. The two used to keep separate hand-written lists and this
  // one had fallen three mechanics behind (Necron Royal Court, Cryptothralls, Hexmark Destroyer).
  const freeSlots = computeFreeSlotAdjustments(army, primaryData, rule, store);
  // AFTER freeSlots, because the multiplier has to subtract them: an exempt unit must not
  // conjure a second AOP (GH#133). Skirmish grants no exemptions at all, so none are passed.
  // The caps scale with the AOPs the list has EARNED (the whole first one filled), the same number the
  // validator uses, so a "+" is greyed out exactly when the validator would reject the unit.
  const aopMult = getAopState(army, primaryData, engagement, rule, alliedFaction ?? undefined,
    engagement === 'skirmish' ? undefined : freeSlots, store).unlocked;

  // Legacy of the Iron Lord (CSM 1.11): "a single vehicle Heavy Support choice from codex Imperial Guard per AOP".
  {
    const eng0 = engagementFor(engagement);
    const perAop = eng0.multiAop ? aopMult : 1;
    const taken = army.filter(e => e.ironLordGuard).length;
    for (const key of ironLordGuardKeys(primaryData.faction, store.legacy, store.legacy2)) {
      const fd = primaryData.allied?.[key];
      if (!fd) continue;
      const disabledReason = key === alliedFaction ? t('ironLordGuardSameAsAlly') : taken >= perAop ? t('ironLordGuardFull') : undefined;
      for (const name of fd.slot_to_units['Heavy Support'] ?? []) {
        const u = fd.units[name];
        if (!u || !ironLordGuardEligible(u)) continue;
        effectiveSlotUnits['Heavy Support'].push({ name, factionSource: key, injected: true, ironLordGuard: true, groupLabel: 'Imperial Guard (Legacy of the Iron Lord)', minCost: u.min_cost, disabledReason });
      }
    }
  }

  let hiddenSkirmish = 0;
  if (hideBarred) {
    for (const slot of SLOT_ORDER) {
      effectiveSlotUnits[slot] = effectiveSlotUnits[slot].filter(e => {
        const d = e.factionSource ? primaryData.allied?.[e.factionSource]?.units[e.name] : primaryData.units[e.name];
        if (d && (skirmishBarredAtStart(d) || skirmishOverPointCap(slot, d.min_cost) || skirmishStartsWithBigWeapon(d, primaryData as never))) { hiddenSkirmish++; return false; }
        return true;
      });
    }
  }

  const catalogueFilter = applyCatalogueFilter(effectiveSlotUnits, primaryData as unknown as UnitSource, catFilter);

  return (
    <div className="divide-y divide-zinc-800/50">
      <CatalogueFilterBar filter={catFilter} onChange={setCatFilter} options={catalogueFilter.options} hidden={catalogueFilter.hidden} shown={catalogueFilter.shown} />
      {SLOT_ORDER.map(slot => {
        const [engMin, engMax] = eng.aop[slot];
        const [min, rawMax] = slot === 'HQ'
          ? getEffectiveHqLimits(rule, eng.aop.HQ)
          : [engMin, engMax];
        // Scale by AOP multiplier (same logic as validators), except HQ with override.
        // Dedicated Transport's Pitched/Epic cap is dynamic ("1 per Infantry-type selection",
        // Custom40k Missions ᵟ footnote) — the flat eng.aop value is just a placeholder for that
        // case; Skirmish's flat "0-1" is the real, non-dynamic cap and stays untouched.
        const rawScaledMax = (slot === 'Dedicated Transport' && (engagement === 'pitched' || engagement === 'epic'))
          ? dedicatedTransportCap(store, primaryData, rule, false)
          : (slot === 'HQ' && rule?.hqOverride)
            ? rawMax
            : eng.multiAop ? rawMax * aopMult : rawMax;
        const capOv = rule?.slotCapOverride?.slot === slot ? rule.slotCapOverride.max : (rule?.slotCaps ?? []).find(c => c.slot === slot)?.max;
        const cappedMax = capOv != null ? Math.min(rawScaledMax, capOv) : rawScaledMax;
        // Legacy extras, per AOP (CSM Hydra: +1 Elite, Night Haunter: +1 Fast Attack).
        const max = cappedMax + csmLegacySlotBonus([own.legacy, own.legacy2], slot) * (eng.multiAop ? aopMult : 1) + archetypeSlotBonus(rule, slot);

        const units = effectiveSlotUnits[slot] ?? [];
        if (rule?.bannedSlots.includes(slot)) return null;
        if (rawMax === 0 && units.length === 0) return null;
        if (filterActive && units.length === 0) return null;
        // Lords of War (Escalation): only in Epic Battle, and only if the faction has any
        if (slot === 'Lords of War' && (engagement !== 'epic' || units.length === 0)) return null;
        const isLordsOfWar = slot === 'Lords of War';

        const slotAdj = engagement === 'skirmish' ? 0
          : slot === 'HQ' ? freeSlots.hq
          : slot === 'Fast Attack' ? freeSlots.fa
          : slot === 'Heavy Support' ? freeSlots.hs
          : slot === 'Elites' ? freeSlots.elites
          : slot === 'Troops' ? freeSlots.troops
          : 0;
        // Missions (Skirmish): the allies' selections are part of the army's regular AOP, so they are counted here.
        const used = Math.max(0, getSlotUsage(army, primaryData, slot, rule, alliedFaction ?? undefined, (engagement === 'skirmish' && alliedFaction) ? undefined : false, engagement, undefined, undefined, store) - slotAdj);
        const isFull = used >= max && max > 0;
        const isUnder = used < min;
        const countColor = isFull ? 'text-red-400' : isUnder ? 'text-amber-400' : 'text-zinc-400';

        return (
          <div key={slot} className="border-b border-zinc-800/70 last:border-b-0">
            <button
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-zinc-800/50 transition-colors"
              onClick={() => setOpen(o => ({ ...o, [slot]: !o[slot] }))}
            >
              {SLOT_ICONS[slot] && (
                <img src={SLOT_ICONS[slot]} alt="" className="w-4 h-4 shrink-0"
                  style={{ filter: 'var(--icon-tint)', opacity: 0.5 }} />
              )}
              <span className="font-cinzel text-[10px] uppercase tracking-widest text-amber-500/80 flex-1 text-left">
                {t(SLOT_LABEL_KEY[slot] ?? 'hq')}
              </span>
              <span className={`text-[11px] tabular-nums ${countColor}`}>
                {isLordsOfWar
                  ? <>{used} <span className="text-zinc-600 font-normal">≤33%</span></>
                  : <>{used}<span className="text-zinc-600">/{max}</span></>}
              </span>
              <span className="text-zinc-700 text-[10px] ml-1.5">{open[slot] ? '▲' : '▼'}</span>
            </button>

            {open[slot] && (
              <div className="border-t border-zinc-800/60">
                {units.length === 0 ? (
                  <div className="text-[11px] text-zinc-700 px-4 py-1.5 italic">{t('noUnitsAvailable')}</div>
                ) : (
                  units.map((entry: SlotEntry, idx: number) => {
                    const originalSlot = entry.factionSource
                      ? primaryData.allied?.[entry.factionSource]?.units[entry.name]?.slot ?? slot
                      : primaryData.units[entry.name]?.slot ?? slot;
                    const showGroupHeader = !!entry.groupLabel && entry.groupLabel !== units[idx - 1]?.groupLabel;
                    return (
                      <Fragment key={`${entry.factionSource ?? 'csm'}::${entry.name}`}>
                        {showGroupHeader && (
                          <div className="px-4 py-1 text-[10px] uppercase tracking-widest text-amber-800/70 bg-zinc-800/30 border-b border-zinc-800/60">
                            {entry.groupLabel}
                          </div>
                        )}
                        <button
                          onClick={() => { if (!entry.disabledReason) { addUnit(entry.name, originalSlot, entry.factionSource, undefined, entry.retinue, entry.ironLordGuard, true, entry.broughtBy); } }}
                          disabled={!!entry.disabledReason}
                          title={entry.disabledReason}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800/40 last:border-b-0 transition-colors text-left ${
                            entry.disabledReason ? 'opacity-40 cursor-not-allowed' : 'hover:bg-amber-900/10 group'
                          }`}
                        >
                          <span className="text-[11px] text-amber-900 group-hover:text-amber-500 transition-colors w-3 shrink-0 text-center">+</span>
                          <span className="text-zinc-300 group-hover:text-amber-300 text-[12px] flex-1 transition-colors">{nm(entry.name)}</span>
                          {entry.factionSource && !entry.injected && (
                            <span className="text-[10px] text-zinc-600">{t('alliedBadge')}</span>
                          )}
                          <span className="text-zinc-500 group-hover:text-amber-700/70 text-[11px] tabular-nums transition-colors">{entry.minCost ?? '?'} pts</span>
                        </button>
                      </Fragment>
                    );
                  })
                )}
              </div>
            )}
          </div>
        );
      })}
      {hiddenSkirmish > 0 && (
        <div className="px-3 py-1.5 text-[10px] italic text-zinc-600">{t('skirmishHiddenCount').replace('{n}', String(hiddenSkirmish))}</div>
      )}
    </div>
  );
}
