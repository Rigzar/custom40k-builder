import { engName, engNotes } from '../utils/engagementText';
import { nm } from '../utils/localName';
import { useState } from 'react';
import { localiseAbility } from '../data/coreRules';
import { useArmyStore } from '../store/army';
import { ENGAGEMENTS, maxArmyTraits } from '../engine/engagements';
import { forcedTraits } from '../engine/forcedTraits';
import { getArchetypeRule, getEffectiveSlotFor, cleanArchetypeName } from '../engine/archetypes';
import { archetypeRequiredLegacy, secondTraitGate } from '../lib/legacyGatedChoices';
import { hhMarkFor, HH_LEGION_CHOICE_KEY } from '../engine/codex_horus_heresy/archetypes';
import { allowEngagementChange, commitPointsLimit } from '../utils/engagementGuard';
import { archetypeAllowedInSkirmish, legacyAllowedInSkirmish } from '../engine/skirmishRules';
import { useT } from '../i18n';
import { FACTION_NAMES } from '../utils/factionLabel';
import { TraitPickerModal, traitCostParts } from './TraitPickerModal';
import { traitSubOptions } from '../engine/traitEffects';
import { armyHasExperimentalRules } from '../data/experimentalRules';

import type { EngagementType } from '../types/army';
import { CHAOS_MARKS_GOD, MARK_GLYPHS, type ChaosMark } from '../types/keywords';

// The tint lives in `.symbol-tint` (index.css) so it can follow the theme; white art on a white
// page is invisible. Only the weight stays here.
const PHASE_ICON_STYLE: React.CSSProperties = { opacity: 0.75 };
const PHASE_ICON_CLASS = 'symbol-tint';

function SectionHeader({ icon, label, accent = 'amber' }: { icon: string; label: string; accent?: 'amber' | 'emerald' }) {
  return (
    <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-zinc-800 bg-zinc-900">
      <img src={icon} alt="" style={PHASE_ICON_STYLE} className={`w-5 h-5 shrink-0 ${PHASE_ICON_CLASS}`} />
      <span className={`font-cinzel text-[11px] uppercase tracking-widest ${accent === 'emerald' ? 'text-emerald-400' : 'text-amber-400'}`}>{label}</span>
    </div>
  );
}

/**
 * Shared Army Customisation form (Battle Setup + Archetype/Legacy + Traits) for BOTH the
 * primary army and an Allied Detachment — `scope="allied"` hides the Battle Setup section
 * (engagement/points are shared with the primary army, not picked per-detachment) and reads/
 * writes the alliedArchetype/alliedLegacy/alliedTraitPool store fields instead, so the two
 * customisation flows can never drift out of sync with each other again.
 */
export function ArmyConfig({ scope = 'primary', alliedFactionLabel, showBattleSetup = true, onlyBattleSetup = false, canSeeAlpha = false }: { scope?: 'primary' | 'allied'; alliedFactionLabel?: string; showBattleSetup?: boolean; onlyBattleSetup?: boolean; canSeeAlpha?: boolean }) {
  const store = useArmyStore();
  const isAllied = scope === 'allied';
  const primaryKey = Object.entries(FACTION_NAMES).find(([, v]) => v === store.data?.faction)?.[0];   // for archetypes limited to an allied detachment of one faction
  const accent: 'amber' | 'emerald' = isAllied ? 'emerald' : 'amber';
  const [openTraitSlot, setOpenTraitSlot] = useState<number | null>(null);

  const data = isAllied ? store.alliedData : store.data;
  const army = store.army;
  const { engagement, setEngagement, setPointLimit, pointLimit, setHqMark } = store;
  const [pointDraft, setPointDraft] = useState<string | null>(null);   // typing stays free text; the size is committed on blur / Enter
  const archetype = (isAllied ? store.alliedArchetype : store.archetype) ?? '';
  const legacy = (isAllied ? store.alliedLegacy : store.legacy) ?? '';
  const legacy2 = isAllied ? '' : store.legacy2;
  const traitPool = (isAllied ? store.alliedTraitPool : store.traitPool) ?? [];
  const setArchetype = isAllied ? store.setAlliedArchetype : store.setArchetype;
  const setLegacy = isAllied ? store.setAlliedLegacy : store.setLegacy;
  const setLegacy2 = store.setLegacy2;
  const legacy3 = isAllied ? '' : (store.legacy3 ?? '');
  const setLegacy3 = store.setLegacy3;
  const setTraitPool = isAllied ? store.setAlliedTraitPool : store.setTraitPool;

  const t = useT();

  if (onlyBattleSetup) {
    return (
      <div className="space-y-4">
        <div className="border border-zinc-800 bg-zinc-900/50">
          <SectionHeader icon="/phase-icons/rally.svg" label={t('battleSetup')} />
          <div className="p-4 space-y-4">
            <div>
              <div className="text-[10px] text-zinc-400 uppercase tracking-widest mb-2">{t('battleType')}</div>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(ENGAGEMENTS) as EngagementType[]).map(e => (
                  <button
                    key={e}
                    onClick={() => { if (allowEngagementChange(e, t('skirmishDropsArchetypeConfirm'))) setEngagement(e); }}
                    className={`py-2.5 font-cinzel text-[10px] uppercase tracking-wide border transition-colors
                      ${engagement === e
                        ? 'bg-amber-900/50 border-amber-600 text-amber-300'
                        : 'bg-zinc-800/60 border-zinc-700 text-zinc-400 hover:text-amber-400 hover:border-zinc-600'
                      }`}
                  >
                    {engName(t, e)}
                  </button>
                ))}
              </div>
              {ENGAGEMENTS[engagement].notes && (
                <div className="mt-2 text-[10px] text-zinc-500 border-l-2 border-amber-900/50 pl-2 leading-relaxed">
                  {engNotes(t, engagement, ENGAGEMENTS[engagement].notes)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[10px] text-zinc-400 uppercase tracking-widest">{t('pointsLimit')}</span>
              <input
                type="number"
                value={pointDraft ?? pointLimit}
                onChange={e => setPointDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                onBlur={e => { const raw = e.target.value.trim(); commitPointsLimit(raw === '' ? pointLimit : Number(raw), engagement, t('skirmishDropsArchetypeConfirm'), setEngagement, setPointLimit); setPointDraft(null); }}
                min={ENGAGEMENTS.skirmish.min}
                step={50}
                className="w-28 bg-zinc-950 border border-zinc-700 text-amber-300 px-3 py-1.5 text-sm
                  focus:outline-none focus:border-amber-600 text-center tabular-nums"
              />
              <span className="text-[10px] text-zinc-600">pts</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;
  if (isAllied && !data.archetypes.length && !data.legacies.length && !data.traits.length) {
    return (
      <div className="text-[11px] text-zinc-500 italic border border-zinc-800 px-3 py-2 bg-zinc-950/50">
        {alliedFactionLabel ?? 'This faction'} {t('noCustomisationOptions')}
      </div>
    );
  }

  const rule = getArchetypeRule(archetype);
  const hasFullEngine = true;
  const engKeys = Object.keys(ENGAGEMENTS) as EngagementType[];

  const noLegacy = rule?.noLegacy ?? false;
  const noTraits = rule?.noTraits ?? false;
  const hasSecondLegacyTrait = !isAllied && (!!rule?.twoLegacies || traitPool.some(n => data.traits.find(t => t.name === n)?.enables_second_legacy));

  // A trait BORROWED from another codex (Renegades -> Chaos Space Marines) occupies one of the
  // army's normal slots, and only `foreignTraitMax` of them may be borrowed: "Renegades may
  // replace one of their traits with a CSM one, still having up to 2 in total" (the author,
  // 2026-09-19). Enforced by hiding the borrowed list from the OTHER slots once one is taken,
  // rather than by letting it be picked and then complaining.
  const foreignTraitMax = getArchetypeRule(archetype)?.foreignTraitMax ?? 0;
  const foreignTraitsTaken = traitPool.filter(n => data.traits.find(t => t.name === n)?.foreign_faction).length;
  const campaignTraitBonus = isAllied ? 0 : (store.campaignTraitBonus ?? 0);
  // The picker must offer exactly the slots the store will keep and the validator will accept --
  // otherwise Skirmish (capped at 1 Trait) would show two dropdowns and silently discard the
  // second pick. maxArmyTraits is the one place that number is decided.
  const traitSlotCount = maxArmyTraits(
    engagement,
    data.legacies.find(l => l.name === legacy)?.trait_slot_bonus ?? 0,
    rule?.archetypeTraitBonus ?? 0,
    campaignTraitBonus,
    data.faction,
  );
  // "The army can only take a second trait if the first one is A or B" (the HH Legion archetypes): one slot that offers only those two; the rest open once one is taken.
  const traitGate = secondTraitGate(data.archetypes.find(x => x.name === archetype));
  const visibleTraitSlots = traitGate && !(traitPool[0] && traitGate.includes(traitPool[0])) ? Math.min(1, traitSlotCount) : traitSlotCount;
  // A Legacy that names its Traits (The Holy Trinity): all of them are shown, whatever the slot count, and none can be picked by hand.
  // Skirmish does not offer a Legacy it bars; one already on the list stays visible, with the error from the army check
  const offeredLegacies = data.legacies.filter(l => engagement !== 'skirmish' || l.name === legacy || l.name === legacy2 || l.name === legacy3 || legacyAllowedInSkirmish(data, l.name));
  const namedTraits = forcedTraits(legacy);
  const traitSlots = Array.from({ length: namedTraits ? namedTraits.length : visibleTraitSlots }, (_, i) => i);

  const ARCHETYPE_MARK: Record<string, ChaosMark> = {...MARK_GLYPHS, 'ᵀ': 'Tzeentch'}
  function getArchetypeMark(name: string): string | null {
    return ARCHETYPE_MARK[name.slice(-1)] ?? null;
  }

  // An archetype that names its Legacy ("Can only be selected with the Legacy of X") sets it and locks the choice: the Legacy is only free again when the
  // archetype is changed to one that does not (Rigzar 2026-11-01).
  const lockedLegacy = (() => { const need = archetypeRequiredLegacy(data.archetypes.find(x => x.name === archetype), data.faction); return need && data.legacies.some(l => l.name === need) ? need : null; })();

  function handleSetArchetype(a: string) {
    // A Legion archetype says "Can only be selected with the Legacy of X": picking it sets that Legacy (when it exists in this book),
    // so the player does not have to know the order (Rigzar 2026-11-01).
    const need = archetypeRequiredLegacy(data.archetypes.find(x => x.name === a), data.faction);
    if (need && need !== legacy && data.legacies.some(l => l.name === need)) setLegacy(need);
    setArchetype(a);
    if (!isAllied) {
      const r = getArchetypeRule(a);
      if (r?.forcedMark) setHqMark(r.forcedMark as ChaosMark);
    }
  }

  const selectClass = `w-full bg-zinc-950 border border-zinc-700 text-zinc-100 px-3 py-2
    text-sm focus:outline-none ${isAllied ? 'focus:border-emerald-600' : 'focus:border-amber-600'} transition-colors hover:border-zinc-600`;
  const accentText = isAllied ? 'text-emerald-600' : 'text-amber-700';
  const accentBorder = isAllied ? 'border-emerald-800' : 'border-amber-800';

  return (
    <div className="space-y-4">

      {/* The army was labelled Experimental because the player's preference is on (App.tsx): this box turns it off for this army alone. */}
      {!isAllied && store.experimental && armyHasExperimentalRules(store.faction, store.alliedFaction) && (
        <label className="flex items-start gap-2 cursor-pointer border border-amber-700 bg-zinc-900/60 px-3 py-2">
          <input type="checkbox" checked={!!store.experimental} onChange={e => store.setExperimental(e.target.checked)}
                 className="mt-0.5 accent-amber-600" />
          <span className="text-[11px] text-amber-400 leading-snug">{t('experimentalArmyToggle')}</span>
        </label>
      )}

      {/* ── BATTLE SETUP (primary only — the ally shares engagement/points) ── */}
      {!isAllied && showBattleSetup && (
      <div className="border border-zinc-800 bg-zinc-900/50">
        <SectionHeader icon="/phase-icons/rally.svg" label={t('battleSetup')} />
        <div className="p-4 space-y-4">

          {/* Engagement type */}
          <div>
            <div className="text-[10px] text-zinc-400 uppercase tracking-widest mb-2">{t('battleType')}</div>
            <div className="grid grid-cols-3 gap-2">
              {engKeys.map(e => (
                <button
                  key={e}
                  onClick={() => { if (allowEngagementChange(e, t('skirmishDropsArchetypeConfirm'))) setEngagement(e); }}
                  className={`py-2.5 font-cinzel text-[10px] uppercase tracking-wide border transition-colors
                    ${engagement === e
                      ? 'bg-amber-900/50 border-amber-600 text-amber-300'
                      : 'bg-zinc-800/60 border-zinc-700 text-zinc-400 hover:text-amber-400 hover:border-zinc-600'
                    }`}
                >
                  {engName(t, e)}
                </button>
              ))}
            </div>
            {ENGAGEMENTS[engagement].notes && (
              <div className="mt-2 text-[10px] text-zinc-500 border-l-2 border-amber-900/50 pl-2 leading-relaxed">
                {engNotes(t, engagement, ENGAGEMENTS[engagement].notes)}
              </div>
            )}
          </div>

          {/* Point limit */}
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest">{t('pointsLimit')}</span>
            <input
              type="number"
              value={pointDraft ?? pointLimit}
              onChange={e => setPointDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              onBlur={e => { const raw = e.target.value.trim(); commitPointsLimit(raw === '' ? pointLimit : Number(raw), engagement, t('skirmishDropsArchetypeConfirm'), setEngagement, setPointLimit); setPointDraft(null); }}
              min={ENGAGEMENTS.skirmish.min}
              step={50}
              className="w-28 bg-zinc-950 border border-zinc-700 text-amber-300 px-3 py-1.5 text-sm
                focus:outline-none focus:border-amber-600 text-center tabular-nums"
            />
            <span className="text-[10px] text-zinc-600">pts</span>
          </div>
        </div>
      </div>
      )}

      {/* ── ARMY DOCTRINE + TRAITS ─────────────────────────────────────── */}
      {!hasFullEngine ? (
        <div className="border border-zinc-800 bg-zinc-900/50">
          <SectionHeader icon="/phase-icons/command.svg" label={t('armyDoctrine')} />
          <div className="p-4">
            <div className="text-[11px] text-zinc-500 border-l-4 border-amber-900/50 pl-3 space-y-1">
              <div className="text-amber-700 font-semibold uppercase tracking-wide text-[10px]">{t('engineSoonTitle')}</div>
              <div>{t('engineSoonBody')}</div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Archetype + Legacy */}
          {(data.archetypes.length > 0 || data.legacies.length > 0) && (
            <div className="border border-zinc-800 bg-zinc-900/50">
              <SectionHeader icon="/phase-icons/command.svg" label={t('armyDoctrine')} accent={accent} />
              <div className="p-4 space-y-4">

                {/* Archetype */}
                {data.archetypes.length > 0 && (
                  <div>
                    <div className="text-[10px] text-zinc-400 uppercase tracking-widest mb-1.5">{t('archetype')}</div>
                    <select
                      value={archetype}
                      onChange={e => handleSetArchetype(e.target.value)}
                      className={selectClass}
                    >
                      <option value="">{t('noArchetype')}</option>
                      {data.archetypes
                        .filter(a => engagement !== 'skirmish' || archetypeAllowedInSkirmish(data, a.name))
                        .filter(a => !a.alpha || canSeeAlpha || a.name === archetype)   // draft archetypes: admins and Servitors only
                        .filter(a => { const only = getArchetypeRule(a.name)?.alliedOnlyTo; return !only || (isAllied && primaryKey === only) || a.name === archetype; })
                        .map(a => {
                          // Listed by its name, as the sheet writes it; a Legion archetype sets its Legacy when picked (the text under the list says which).
                          return <option key={a.name} value={a.name} style={a.alpha ? { color: '#c084fc' } : undefined}>{nm(cleanArchetypeName(a.name))}</option>;
                        })}
                    </select>
                    {engagement === 'skirmish' && (
                      <div className="text-[10px] text-zinc-500 mt-1 pl-1">{t('skirmishArchetypesOnly')}</div>
                    )}
                    {archetype && (
                      <div className={`mt-2 border-l-2 ${data.archetypes.find(a => a.name === archetype)?.alpha ? 'border-purple-500' : accentBorder} pl-3 space-y-0.5`}>
                        <div className="text-[10px] text-zinc-400 leading-relaxed">
                          {localiseAbility(data.archetypes.find(a => a.name === archetype)?.desc ?? "")}
                        </div>
                        {getArchetypeMark(archetype) && (
                          <div className={`text-[10px] ${isAllied ? 'text-emerald-600/80' : 'text-amber-600/80'}`}>
                            {t('onlyForArmiesWithMarkOf')} {getArchetypeMark(archetype)}.
                          </div>
                        )}
                      </div>
                    )}
                    {rule && rule.notes.length > 0 && (
                      <ul className="mt-2 space-y-0.5">
                        {rule.notes.map((n, i) => (
                          <li key={i} className={`text-[10px] ${accentText}/80 pl-3 border-l ${isAllied ? 'border-emerald-900' : 'border-amber-900'}`}>
                            {n}
                          </li>
                        ))}
                        {/* Twelve archetype notes in the game promise "Objective secured!", and the
                            Core Rules' Allies section says an allied detachment can NEVER use it.
                            The engine already withholds the ability (resolver.ts gates all three
                            routes), so without this line the panel promised something the card
                            then did not show, with no explanation. Only rendered for the allied
                            detachment, and only when a note actually raises the subject. */}
                        {isAllied && rule.notes.some(n => /objective secured/i.test(n)) && (
                          <li className="text-[10px] text-amber-500/90 pl-3 border-l border-amber-700 italic">
                            {t('alliedNoObjectiveSecured')}
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                )}

                {/* Horus Heresy Legion of the army, for an army without a Legacy (Index: "An army detachment without a legacy may choose one of the following Legion keywords"). Admins and Servitors only. */}
                {!isAllied && canSeeAlpha && (data.faction.startsWith('Horus Heresy:') || data.archetypes.find(a => a.name === archetype)?.alpha) && (() => {
                  const src = data.faction.startsWith('Horus Heresy:') ? data : (store.supplementData?.[getArchetypeRule(archetype)?.alliedFaction ?? ''] ?? null);
                  const legions = Array.from(new Set((src?.legacies ?? []).map(l => l.armory_key).filter((k): k is string => !!k && k !== 'Blackshields')));
                  if (!legions.length) return null;
                  const chosen = store.traitSubChoices?.[HH_LEGION_CHOICE_KEY] ?? '';
                  return (
                    <div className="border-l-2 border-purple-500 pl-3">
                      <div className="text-[10px] text-purple-300 uppercase tracking-widest mb-1.5">Legion of the army (draft)</div>
                      <select value={chosen} onChange={e => store.setTraitSubChoice(HH_LEGION_CHOICE_KEY, e.target.value)} className={selectClass}>
                        <option value="">No Legion chosen</option>
                        {legions.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                      <div className="text-[10px] text-zinc-500 mt-1">Used when the army has no Legacy. Every unit of the codex must belong to this Legion or to none.</div>
                    </div>
                  );
                })()}

                {/* Legacy */}
                {data.legacies.length > 0 && (
                  noLegacy ? (
                    <div className="text-[10px] text-zinc-500 italic border border-zinc-800 px-3 py-2 bg-zinc-950/50">
                      {t('legaciesNotAvailableWithArchetype')} <span className={accentText}>{nm(cleanArchetypeName(archetype))}</span>.
                    </div>
                  ) : (
                    <div>
                      <div className="text-[10px] text-zinc-400 uppercase tracking-widest mb-1.5">{t('legacy')}</div>
                      <select
                        value={lockedLegacy ?? legacy}
                        onChange={e => setLegacy(e.target.value)}
                        disabled={!!lockedLegacy}
                        className={`${selectClass}${lockedLegacy ? ' opacity-60 cursor-not-allowed' : ''}`}
                      >
                        <option value="">{t('noLegacy')}</option>
                        {offeredLegacies.filter(l => !l.requires_archetype || l.requires_archetype === archetype).map(l => <option key={l.name} value={l.name}>{nm(l.name)}</option>)}
                      </select>
                      {data.legacies.length > 1 && (
                        <details className="mt-2 border border-zinc-800 bg-zinc-950/50">
                          <summary className="px-3 py-1.5 text-[10px] uppercase tracking-widest text-zinc-500 cursor-pointer select-none hover:text-zinc-300">{t('legacyBrowseAll')}</summary>
                          <div className="px-3 pb-2 space-y-2">
                            {offeredLegacies.filter(l => !l.requires_archetype || l.requires_archetype === archetype).map(l => (
                              <div key={l.name} className="text-[10px] leading-relaxed">
                                <div className={l.name === legacy ? 'text-amber-400 font-semibold' : 'text-zinc-300 font-semibold'}>{nm(l.name)}</div>
                                <div className="text-zinc-500 whitespace-pre-line">{localiseAbility(l.desc ?? '')}</div>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                      {legacy && (
                        <div className={`mt-2 text-[10px] text-zinc-400 border-l-2 ${accentBorder} pl-3 leading-relaxed`}>
                          {localiseAbility(data.legacies.find(l => l.name === legacy)?.desc ?? "")}
                          {hhMarkFor(legacy, data.faction)?.legionTerm.note && (
                            <div className="mt-1.5 text-zinc-300">{hhMarkFor(legacy, data.faction)!.legionTerm.note} Counts as a veteran ability.</div>
                          )}
                        </div>
                      )}

                      {/* 2nd Legacy (primary only — second-legion traits aren't modeled for allies) */}
                      {!isAllied && (hasSecondLegacyTrait ? (
                        <div className="mt-2">
                          <select
                            value={legacy2}
                            onChange={e => setLegacy2(e.target.value)}
                            className={selectClass}
                          >
                            <option value="">{t('secondLegacyNone')}</option>
                            {offeredLegacies.filter(l => l.name !== legacy && !l.requires_archetype && (!rule?.legacy2ArmoryOnly || (l as any).armory_key)).map(l => (
                              <option key={l.name} value={l.name}>{nm(l.name)}</option>
                            ))}
                          </select>
                          {legacy2 && (
                            <div className="mt-2 text-[10px] text-zinc-400 border-l-2 border-amber-800 pl-3 leading-relaxed">
                              {rule?.legacy2ArmoryOnly
                                ? <>Armory of the {(data.legacies.find(l => l.name === legacy2) as any)?.armory_key} Legion only: no special units, no mark, no discipline.</>
                                : localiseAbility(data.legacies.find(l => l.name === legacy2)?.desc ?? "")}
                              {!rule?.legacy2ArmoryOnly && hhMarkFor(legacy2, data.faction)?.legionTerm.note && (
                                <div className="mt-1.5 text-zinc-300">{hhMarkFor(legacy2, data.faction)!.legionTerm.note} Counts as a veteran ability.</div>
                              )}
                            </div>
                          )}
                          {/* Horus Heresy Shattered Legions: a third Legacy; every unit then picks which of the three Legions it belongs to */}
                          {rule?.threeLegacies && (
                            <div className="mt-2">
                              <select value={legacy3} onChange={e => setLegacy3(e.target.value)} className={selectClass}>
                                <option value="">{t('secondLegacyNone')}</option>
                                {offeredLegacies.filter(l => l.name !== legacy && l.name !== legacy2 && !l.requires_archetype).map(l => (
                                  <option key={l.name} value={l.name}>{nm(l.name)}</option>
                                ))}
                              </select>
                              {legacy3 && (
                                <div className="mt-2 text-[10px] text-zinc-400 border-l-2 border-amber-800 pl-3 leading-relaxed">
                                  {localiseAbility(data.legacies.find(l => l.name === legacy3)?.desc ?? "")}
                                  {hhMarkFor(legacy3, data.faction)?.legionTerm.note && (
                                    <div className="mt-1.5 text-zinc-300">{hhMarkFor(legacy3, data.faction)!.legionTerm.note} Counts as a veteran ability.</div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-2 text-[10px] text-zinc-600 italic border border-zinc-800 px-3 py-1.5 bg-zinc-950/50">
                          {t('secondLegacyUnlockedByTrait')}
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* Army Traits */}
          {data.traits.length > 0 && (
            <div className="border border-zinc-800 bg-zinc-900/50">
              <SectionHeader icon="/phase-icons/action.svg" label={t('armyTraits')} accent={accent} />
              <div className="p-4 space-y-3">
                {noTraits ? (
                  <div className="text-[10px] text-zinc-500 italic border border-zinc-800 px-3 py-2 bg-zinc-950/50">
                    {t('traitsNotAvailableWithArchetype')} <span className={accentText}>{cleanArchetypeName(archetype)}</span>.
                  </div>
                ) : (
                  <>
                    <div className="text-[10px] text-zinc-500 leading-relaxed">
                      {namedTraits ? t('traitsForcedByLegacy') : <>{t('chooseUpToTraitsPrefix')} {traitSlots.length}{t('chooseUpToTraitsSuffix')}</>}
                    </div>
                    {data.faction === 'Chaos Space Marines' && (
                      <div className="text-[10px] text-zinc-500 leading-relaxed border-l-2 border-zinc-700 pl-2">
                        {t('csmTraitsKeywordNote')}
                      </div>
                    )}

                    {/* CAMPAIGN ONLY. This stepper adds Trait slots a CAMPAIGN has awarded, and it
                        was showing on every army — so it read as a free "give myself another
                        Trait" button, and was used as one: it is the workaround Rigzar handed a
                        player whose Holy Trinity legacy would not grant its third slot (Discord,
                        2026-09-21). That legacy grants it properly now, and this belongs behind
                        the campaign it describes. A list that already carries a bonus keeps the
                        control, so a saved army can be corrected rather than stuck with a number
                        it cannot see. */}
                    {!isAllied && (store.campaignId != null || campaignTraitBonus > 0) && (
                      <div className="flex items-center gap-2 border border-zinc-800 bg-zinc-950/50 px-3 py-2">
                        <span className="text-[10px] text-zinc-500 flex-1">{t('campaignTraitBonusLabel')}</span>
                        <button type="button" disabled={campaignTraitBonus <= 0}
                          onClick={() => store.setCampaignTraitBonus(campaignTraitBonus - 1)}
                          className="w-6 h-6 flex items-center justify-center border border-zinc-700 text-zinc-400 hover:text-zinc-100 hover:border-zinc-500 disabled:opacity-30 disabled:hover:text-zinc-400">
                          −
                        </button>
                        <span className={`w-4 text-center text-sm ${campaignTraitBonus > 0 ? accentText : 'text-zinc-600'}`}>{campaignTraitBonus}</span>
                        <button type="button"
                          onClick={() => store.setCampaignTraitBonus(campaignTraitBonus + 1)}
                          className="w-6 h-6 flex items-center justify-center border border-zinc-700 text-zinc-400 hover:text-zinc-100 hover:border-zinc-500">
                          +
                        </button>
                      </div>
                    )}

                    {traitSlots.map(slot => {
                      if (namedTraits) return <div key={slot} className={`${selectClass} text-zinc-100`}>{namedTraits[slot]}</div>;
                      const currentName = traitPool[slot] ?? '';
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setOpenTraitSlot(slot)}
                          className={`${selectClass} text-left flex items-center justify-between gap-2 cursor-pointer`}
                        >
                          <span className={currentName ? 'text-zinc-100' : 'text-zinc-500'}>
                            {currentName || `${t('traitSlotPrefix')} ${slot + 1} ${t('traitSlotSuffix')}`}
                          </span>
                          <span className={`text-[10px] uppercase tracking-wide shrink-0 ${accentText}`}>
                            {t('browseTraitsButton')}
                          </span>
                        </button>
                      );
                    })}

                    {openTraitSlot !== null && (
                      <TraitPickerModal
                        traits={(() => {
                          const openTraits = data.traits.filter(t => (!t.requires_archetype || t.requires_archetype === archetype) && (!t.requires_legacy || t.requires_legacy === legacy || t.requires_legacy === legacy2) && !(traitGate && openTraitSlot === 0 && !traitGate.includes(t.name)));   // a trait the sheet writes "Blackshields only" is not offered to the other armies
                          const own = openTraits.filter(t => !t.foreign_faction);
                          if (!foreignTraitMax) return own;
                          // This slot may still offer the borrowed list while the army is under
                          // the cap, or when THIS slot is the one already holding a borrowed
                          // trait (so it can be swapped for another rather than only cleared).
                          const thisSlotIsForeign = !!data.traits.find(
                            t => t.name === traitPool[openTraitSlot] && t.foreign_faction);
                          return foreignTraitsTaken < foreignTraitMax || thisSlotIsForeign
                            ? openTraits : own;
                        })()}
                        excludedNames={traitSlots
                          .filter(s => s !== openTraitSlot)
                          .map(s => traitPool[s])
                          .filter((n): n is string => !!n)}
                        currentValue={traitPool[openTraitSlot] ?? ''}
                        slotLabel={`${t('traitSlotLabel')} ${openTraitSlot + 1}`}
                        accent={accent}
                        onPick={val => {
                          const slot = openTraitSlot;
                          const allSlots = Array.from({ length: traitSlotCount }, (_, i) => i);
                          let newPool = allSlots.map(s => (s === slot ? val : (traitPool[s] ?? ''))).filter(Boolean) as string[];
                          if (traitGate && slot === 0 && !val) newPool = [];   // no first Trait, no second
                          setTraitPool(newPool);
                        }}
                        onClose={() => setOpenTraitSlot(null)}
                      />
                    )}

                    {/* "Select one improvement" traits (Cursed Founding, Abhuman Auxiliaries, Signature Evolutionary Adaption):
                        the army picks ONE option and its effect is applied (Dominic 2026-11-15). */}
                    {traitPool.filter(n => traitSubOptions(n).length > 0).map(n => (
                      <div key={`sub-${n}`}>
                        <div className={`text-[10px] uppercase tracking-widest mb-1 ${accentText}`}>{nm(n)}: {t('traitImprovementLabel')}</div>
                        <select
                          value={store.traitSubChoices?.[n] ?? ''}
                          onChange={e => store.setTraitSubChoice(n, e.target.value)}
                          className={selectClass}
                        >
                          <option value="">{t('traitImprovementNone')}</option>
                          {traitSubOptions(n).map(o => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </div>
                    ))}

                    {/* Black Crusade champion (primary only — relies on the main army's HQ items) */}
                    {!isAllied && traitPool.includes('Black Crusade') && (
                      <div className="border border-zinc-700 bg-zinc-950/60 p-3">
                        <div className="text-[10px] text-amber-700 uppercase tracking-widest mb-2">
                          {t('blackCrusadeChampionRequired')}
                        </div>
                        {(() => {
                          const champion = army.find(item => {
                            if (item.factionSource) return false;
                            const effSlot = getEffectiveSlotFor(item, getArchetypeRule(archetype));
                            return effSlot === 'HQ' && item.blackCrusadeHQ;
                          });
                          if (champion) {
                            return (
                              <div>
                                <div className="text-[11px] text-emerald-400 mb-2">
                                  {t('championLabel')} <span className="font-semibold">{champion.unitName}</span>
                                </div>
                                <div className="flex gap-1 flex-wrap">
                                  {CHAOS_MARKS_GOD.map(god => (
                                    <span key={god} className="text-[10px] px-1.5 py-0.5 bg-amber-900/30 border border-amber-700/50 text-amber-300 uppercase tracking-wide">
                                      {god}
                                    </span>
                                  ))}
                                </div>
                                <div className="text-[10px] text-zinc-600 mt-1.5">
                                  {t('paysCombinedMarkCost')}
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div className="text-[10px] text-amber-600/80 leading-relaxed">
                              {t('noChampionPart1')}{' '}
                              <span className="text-amber-400">{t('blackCrusadeChampionToggle')}</span>{' '}
                              {t('noChampionPart2')}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Active trait descriptions */}
                    {traitPool.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {traitPool.map(name => {
                          const tr = data.traits.find(t => t.name === name);
                          if (!tr) return null;
                          const costParts = traitCostParts(tr, t);
                          return (
                            <div key={name} className="pl-3 border-l-2 border-amber-900 text-[10px]">
                              <span className="text-amber-400 font-semibold">{name}</span>
                              {costParts.length === 0 ? (
                                <span className="text-blue-400 ml-1.5">(army effect)</span>
                              ) : (
                                <span className="text-amber-600 ml-1.5">{costParts.join(' · ')}</span>
                              )}
                              <span className="text-zinc-500 ml-1.5">— {localiseAbility(tr.desc)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
