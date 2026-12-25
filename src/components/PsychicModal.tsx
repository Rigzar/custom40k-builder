import { isAlliedEntry } from '../types/army';
import { numberOf } from '../utils/numberWords';
import { datasheetCodex } from '../engine/detachment';
import { useState } from 'react';
import { nm } from '../utils/localName';
import { localiseAbility } from '../data/coreRules';
import type { RosterEntry } from '../types/army';
import type { Unit, Power } from '../types/data';
import { useArmyStore } from '../store/army';
import { knowsEveryPower } from '../engine/knownPowers';
import { hasAllMarksVariant } from '../engine/slotOverrides';
import { getArchetypeRule, unlockingLegacies } from '../engine/archetypes';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { SM_LEGACY_DISC_MAP, SM_CRUSADER_PRAYERS } from '../engine/codex_space_marines/legacies';
import { CSM_LOWER_PRAYERS } from '../engine/codex_csm/legacies';
import { getLegacyExtraPower } from '../engine/legacies';
import { powerMetaLine, complexityLabel, effectivePowerRange } from '../utils/psychicFormat';
import { useT } from '../i18n';
import { hhDisciplineLabel } from '../utils/hhDisciplineLabel';
import { effectiveKeywords } from '../engine/keywords';
import { CHAOS_MARKS_GOD_STUBS } from '../types/keywords';

interface Props { item: RosterEntry; unit: Unit; onClose: () => void; }

type ModalTab = 'powers' | 'prayers' | 'pacts';

function isMarkOnlyDisc(name: string): boolean {
  const lc = name.toLowerCase();
  return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && lc.includes('only'));
}

function isCultOnlyDisc(name: string): boolean {
  const lc = name.toLowerCase();
  return lc.includes('cult') && lc.includes('only');
}

function isLegacyDisc(name: string): boolean {
  return name.includes('(Legacy)');
}

export function PsychicModal({ item, unit, onClose }: Props) {
  const t = useT();
  const store = useArmyStore();
  const {
    data: primaryData, alliedData, archetype: primaryArchetype, legacy: primaryLegacy, legacy2: primaryLegacy2,
    addPower, removePower, addPrayer, removePrayer, addPact, removePact,
  } = store;
  // An Allied Detachment's psyker/priest/cultist sees ITS OWN faction's disciplines/prayers/
  // pacts and its OWN archetype/legacy — this used to always read the PRIMARY's, so e.g. an
  // Eldar Allied Detachment's psyker would be shown Chaos Space Marines' psychic disciplines.
  const isAllied = !!item.factionSource && isAlliedEntry(item, store.alliedFaction);
  // A unit an archetype brought in from another codex (Daemonkin's Chaos Daemons) reads THAT codex's disciplines, not the primary's: a Changecaster
  // in a CSM army was shown Chaos Space Marines' disciplines and none of the Daemon restrictions applied (GH#321, Sophtym).
  // The supplements that ride on their host's armoury (Horus Heresy) keep the host's data, as before.
  const injectedFrom = !isAllied && item.factionSource ? store.supplementData[item.factionSource] : undefined;
  const injectedData = injectedFrom && !injectedFrom.inherits_parent_armory ? injectedFrom : undefined;
  // ...and one the ALLY's archetype brings (an allied Plaguehost's Daemons) reads its own codex too.
  const alliedSheet = isAllied && primaryData ? datasheetCodex(item, store.alliedFaction, primaryData) : null;
  const data = isAllied ? (alliedSheet && !alliedSheet.inherits_parent_armory ? alliedSheet : alliedData) : (injectedData ?? primaryData);
  const archetype = isAllied ? (store.alliedArchetype ?? '') : primaryArchetype;
  const legacy = isAllied ? (store.alliedLegacy ?? '') : primaryLegacy;
  const legacy2 = isAllied ? (store.alliedLegacy2 ?? '') : primaryLegacy2;

  // Above the `!data` guard on purpose: React matches state to the ORDER hooks are called in,
  // so a render that returns early must not skip one. The default tab can only be worked out
  // further down, so the state holds null until the player picks a tab and the default fills in.
  const [pickedTab, setTab] = useState<ModalTab | null>(null);

  if (!data) return null;

  const rule = getArchetypeRule(archetype);
  const effectiveMark = unit.locked_mark ?? rule?.forcedMark ?? item.mark;
  const hasActiveLegacy = !!(legacy || legacy2);
  const keywords = effectiveKeywords(unit, item, rule);

  // Legacy power: the legacy grants all psykers one fixed always-known power, displayed the
  // same way as Smite ("Always known" badge). Grey Knights and Genestealer Cults both have it;
  // the GSC powers live in the codex's own discipline list, hence passing `data.disciplines`.
  const legacyPower = getLegacyExtraPower(data.faction, legacy ?? legacy2 ?? '', data.disciplines);

  // Smite is read from the data like every other power. It used to be a hardcoded string that
  // still described the OLD Smite ("1D3 Mortal Wounds") long after the Core Rules changed it,
  // which is what GH#121 reported — the one line in this modal that could drift, and did.
  const smite: Power | undefined = (GENERAL_DISCIPLINES['General'] ?? [])
    .find(p => p.name === 'Smite');

  const isSMFaction = data.faction === 'Space Marines';
  const hasCrusaderLegacy = legacy === 'Legacy of the Crusader' || legacy2 === 'Legacy of the Crusader';

  const filteredPrayers = (data.prayers ?? []).filter(p => {
    if (isSMFaction && SM_CRUSADER_PRAYERS.has(p.name)) return hasCrusaderLegacy;
    // Chaos Space Marines codex 2026-09 splits the ten prayers into Exalted and Lower and scopes
    // each caster to one of them. Read from the unit's OWN ability text rather than a unit-name
    // list, so a future datasheet that says the same sentence is covered without another edit.
    if (data.faction === 'Chaos Space Marines') {
      const said = (unit.abilities ?? []).join(' ');
      const lower = /Lower Prayers/i.test(said);
      const exalted = /Exalted Prayers/i.test(said);
      if (lower !== exalted) {
        return lower ? CSM_LOWER_PRAYERS.has(p.name) : !CSM_LOWER_PRAYERS.has(p.name);
      }
    }
    return true;
  });

  const hasPowers = unit.is_psyker;
  const hasPrayers = unit.is_priest && filteredPrayers.length > 0;
  const hasPacts = !!(unit.uses_pacts) && (data.pacts ?? []).length > 0;
  // SOURCE: Cult initiate armory item — "The model may exchange one psychic power it knows
  // with one from the list of 'Cult Powers'." pU:0 pC:0 (free). Grants cult power access
  // when purchased, even if the unit's datasheet doesn't have is_cult_initiate set.
  const hasCultInitiateItem = item.armory.some(a => a.itemName === 'Cult initiate');
  // GH#85. Two different things wear the same name and only one of them narrows what the model
  // may know. The Armory item is an EXCHANGE — "may exchange one psychic power it knows with one
  // from the list of Cult Powers" — so a Chaos Sorcerer that buys it keeps its own disciplines
  // and swaps a single power; treating it as a restriction locked the Sorcerer out of every
  // discipline it already had. Only the Dark Commune, which carries `is_cult_initiate` on its
  // DATASHEET, is a cult psyker that knows Cult Powers and nothing else.
  const cultPowersOnly = !!unit.is_cult_initiate;
  const canTakeCultPowers = cultPowersOnly || hasCultInitiateItem;

  const defaultTab: ModalTab = hasPowers ? 'powers' : hasPrayers ? 'prayers' : 'pacts';
  const tab: ModalTab = pickedTab ?? defaultTab;

  // ── Discipline filtering ──────────────────────────────────────────────────
  // Cult initiates (Dark Commune) see ONLY Cult Powers — no General, no other faction discs
  // All other psykers see General + faction discs EXCLUDING cult-only ones
  // "Counts as Chaos" archetypes (IG Traitor Guard, AdMech Dark Mechanicum): every unit may buy a
  // Mark of Chaos, and per the creator's ruling (2026-07-19) a unit that can take a Mark reaches
  // the Chaos disciplines and LOSES its own Imperium ones — so the granting faction's disciplines
  // REPLACE this faction's rather than adding to them. Allied units keep their own (they use their
  // own detachment's Army Customisation). An allied detachment that is ITSELF Traitor Guard gets the same grant, held on alliedData.
  const chaosGrant = data.archetype_armory?.grantsMarks ? data.archetype_armory : null;
  const ownDisciplines = chaosGrant ? chaosGrant.disciplines : (data.disciplines ?? {});

  const factionDiscs = Object.entries(ownDisciplines).filter(([name]) => {
    if (isCultOnlyDisc(name)) return canTakeCultPowers;  // Cult Powers need the item or the flag
    if (cultPowersOnly) return false;                    // datasheet cult psykers see ONLY those
    if (isMarkOnlyDisc(name)) {
      // An Ascended Daemon Prince has every Mark, so it reaches every god's discipline.
      if (hasAllMarksVariant(item, unit)) return true;
      if (!effectiveMark || effectiveMark === 'Undivided') return false;
      const lc = name.toLowerCase();
      return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && effectiveMark.toLowerCase() === m);
    }
    if (isLegacyDisc(name)) {
      if (isSMFaction) {
        const required = SM_LEGACY_DISC_MAP[name];
        if (!required) return hasActiveLegacy;
        return legacy === required || legacy2 === required;
      }
      return hasActiveLegacy;
    }
    // Horus Heresy: a discipline written "Name (Legion)" (Diabolism (Word Bearers), Stormcalling (White Scars)...) is opened by the Legacy of that
    // Legion, or by its archetype. The ones a datasheet names for itself (the Esoterist's, Lorgar's) are added below, whatever the Legacy.
    // the two alpha books are named "Horus Heresy: …"; the public supplements ("Horus Heresy Legiones Astartes", "…Forces of the Machine God") are not touched
    if (data.faction.startsWith('Horus Heresy:')) {
      const legion = /\(([^)]+)\)\s*$/.exec(name)?.[1];
      if (legion) {
        // "Bladesinging (Khenetai upgrade)": only a unit that bought that upgrade. "Numerology (Legion Tactical Squad)": only that datasheet.
        const upgrade = /^(.+) upgrade$/.exec(legion)?.[1];
        if (upgrade) {
          return unit.option_groups.some((g, gi) => g.choices.some((c, ci) => c.name === upgrade && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
        }
        if (legion === 'Anathemata') return true;                          // the Esoterist's own discipline is open to any psyker
        if (legion === unit.name) return archetype === 'Thousand Sons';    // Numerology: the Legion Tactical Squad leader of the Thousand Sons archetype
        const opened = unlockingLegacies(archetype, legacy, legacy2, isAllied ? '' : useArmyStore.getState().legacy3).map(l => { const x = (data.legacies ?? []).find(y => y.name === l) as any; return x?.legion || x?.armory_key; }).filter(Boolean);
        return opened.includes(legion) || archetype === legion;
      }
    }
    return true;
  });

  // The 'General' discipline holds only Smite, which every psyker knows already (the "Always known" box above). Listed as a choice it showed
  // an empty row that cost a player their one discipline pick for nothing (reported by Archon of the Obsidian Rose).
  const generalDiscs = cultPowersOnly ? [] : Object.entries(GENERAL_DISCIPLINES).filter(([, ps]) => ps.some(pw => pw.name !== 'Smite'));
  let allowedDiscs = [...generalDiscs, ...factionDiscs];

  // CD: per-unit discipline access derived from psyker ability text.
  // Each unit lists exactly which disciplines it knows — enforce that here.
  // "Interdimensional Knowledge" (Mark of Tzeentch armoury): "The model may pick 2 additional psychic powers from any general psychic discipline."
  // A Changecaster knows ONE discipline whole and has no general ones of its own, so the item has to open them (Discord, Sophtym).
  const hasInterdimensional = item.armory.some(a => a.itemName === 'Interdimensional Knowledge');
  // The general disciplines that are here ONLY because of that item: picked power by power, never "chosen" whole.
  const itemOnlyGeneral = new Set<string>();
  if (data.faction === 'Chaos Daemons' && hasPowers) {
    const psykerLine = (unit.abilities ?? []).find(a => /^psyker:/i.test(a)) ?? '';
    const lc = psykerLine.toLowerCase();
    // "chosen discipline" (Daemon Prince) = no restriction — can pick any
    if (!lc.includes('chosen discipline')) {
      const nativeGenerals = lc.includes('all general disciplines');
      const allowsGenerals = nativeGenerals || hasInterdimensional;
      if (!nativeGenerals && hasInterdimensional) for (const [d] of generalDiscs) itemOnlyGeneral.add(d);
      allowedDiscs = allowedDiscs.filter(([discName]) => {
        // Is it a general discipline?
        if (Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName)) return allowsGenerals;
        // Faction (god-specific) discipline — check unit ability mentions it
        const dn = discName.toLowerCase();
        if (dn.includes('change')) return lc.includes('discipline of change');
        if (dn.includes('decay'))  return lc.includes('discipline of decay');
        if (dn.includes('excess')) return lc.includes('discipline of excess');
        return true;
      });
    }
  }

  // Necrons: every is_psyker unit (C'tan Shards + named variants, Dynasty Phaeron, Tesseract
  // Vault) is explicitly "Powers of the C'tan: ... knows all the powers from the list of C'tan
  // powers" (ods-verbatim) — there is no generic-discipline-access wording for any of them, so
  // unlike every other faction they never see GENERAL_DISCIPLINES at all, only their own "Powers".
  if (data.faction === 'Necrons' && hasPowers) {
    allowedDiscs = allowedDiscs.filter(([discName]) => !Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName));
  }

  // Eldar: each faction discipline is tagged "(X only)" in its key — enforce unit-identity
  // restrictions so e.g. the Wraithseer only sees "Wraith (Wraithseer only)" and the Warlocks
  // only see "Battle (Warlocks only)". Units with no matching tag (Spiritseer, Yncarne without
  // Ynnari archetype) see only general disciplines, which is correct per the .ods.
  if (data.faction === 'Eldar' && hasPowers) {
    allowedDiscs = allowedDiscs.filter(([discName]) => {
      const lc = discName.toLowerCase();
      if (lc.includes('warlocks only')) return unit.name === 'Warlocks';
      if (lc.includes('farseers only')) return unit.name === 'Farseer';
      if (lc.includes('wraithseer only')) return unit.name === 'Wraithseer';
      if (lc.includes('ynnari only')) return archetype === 'Ynnari';
      return true;
    });
  }

  // ── Psyker mechanic from ability text ────────────────────────────────────────
  // SOURCE: core_rules_text.txt L1009-1012 — "If a psyker is limited in the number
  // of powers it knows, they must be selected when creating the army list."
  // The ability text on the datasheet defines:
  //   "all powers from a chosen discipline"  → mode:'all_from_one'  (pick 1 disc, get all 6)
  //   "one psychic power of a chosen discipline" → mode:'one_from_one' (pick 1 disc, pick 1)
  //   "N powers from chosen disciplines"     → mode:'n_from_any', limit N (pick N from any)
  //   "knows Smite" always means Smite is a fixed known power, not selected by the player.
  // Horus Heresy: the ability that makes the model a psyker is named after the option that does it ("Diabolist: The model is a Psyker: ...",
  // the Esoterist and Librarian Consuls, the Praetor's Burning Lore), so it is looked up by the option the player picked.
  const madePsykerBy = (() => {
    for (const [gi, g] of unit.option_groups.entries()) {
      const ci = g.choices.findIndex((c, k) => !!c.effect?.makes_psyker && Number(item.optionQty?.[gi]?.[k] ?? 0) > 0);
      if (ci >= 0) return g.choices[ci].name;
      if (/psyker/i.test(g.header) && g.inline_pts != null && Number(item.optionQty?.[gi]?.['__inline'] ?? 0) > 0) return g.header.split(':')[0];
    }
    return '';
  })();
  const psykerAbilityText = (unit.abilities ?? [])
    .find(a => /^(psyker|shaman):/i.test(a))?.toLowerCase()
    ?? (madePsykerBy ? (unit.abilities ?? []).find(a => a.toLowerCase().startsWith(madePsykerBy.toLowerCase() + ':'))?.toLowerCase() : undefined)
    ?? (unit.abilities ?? []).find(a => /^[^:]{2,40}:\s*the model is a psyker\b/i.test(a))?.toLowerCase()
    // Cult Arcana (Thousand Sons archetype): a unit made a Psyker by the archetype knows Smite and one power of the archetype's discipline
    ?? (rule?.unitsArePsykers && !unit.is_character && !unit.is_monster && !unit.is_vehicle && !/monstrous/i.test(unit.unit_type ?? '') ? `psyker: it can cast 1 power per battle round. it knows smite and one power from the ${rule.unitsArePsykers.discipline.toLowerCase()} discipline.` : undefined)
    ?? '';
  // "It knows Smite and all powers from the Esoterist discipline": that one discipline of the book is all it knows besides Smite.
  const namedDiscipline = psykerAbilityText.match(/(?:all )?powers? (?:from|of) the ([a-z' ]+?) discipline\b/)?.[1]?.trim() ?? '';
  if (namedDiscipline) { const only = Object.entries(ownDisciplines).filter(([n]) => n.toLowerCase().includes(namedDiscipline)); if (only.length) allowedDiscs = only; }

  type PsykerMode = 'all_from_one' | 'one_from_one' | 'n_from_any' | 'unlimited' | 'knows_all';
  function parsePsykerMode(): { mode: PsykerMode; limit: number; knowsSmite: boolean; oneDiscipline?: boolean } {
    const knowsSmite = psykerAbilityText.includes('smite');
    // "Knows Smite and all powers from the General psychic disciplines and ...": nothing to choose, the unit knows them all.
    if (knowsEveryPower(unit)) return { mode: 'knows_all', limit: 999, knowsSmite };
    if (namedDiscipline && Object.keys(data?.disciplines ?? {}).some(k => k.toLowerCase().includes(namedDiscipline))) return { mode: 'all_from_one', limit: 999, knowsSmite };
    // "all powers from a chosen discipline" (CSM/generic) OR "all powers from the discipline of X"
    // (CD god-specific) OR "all powers from the X discipline" (unit-specific, e.g. Wraithseer)
    if (psykerAbilityText.includes('all powers from a chosen discipline') ||
        psykerAbilityText.includes('all powers from the discipline') ||
        /all powers from the \w+ discipline/.test(psykerAbilityText))
      return { mode: 'all_from_one', limit: 999, knowsSmite };
    // "one power of a chosen discipline" (CSM/generic) OR "one power from the discipline of X" (CD)
    if (psykerAbilityText.match(/one (psychic )?power (of a chosen|from the) discipline/))
      return { mode: 'one_from_one', limit: 1, knowsSmite };
    // The same limits written the way the 1.x sheets write them: "one power from a chosen discipline" (Benefictus,
    // Neurothrope, Norn...), "one psychic power from a chosen psychic discipline" (Inquisitor, Psykers), "one psychic power
    // from the Malefic discipline" (Daemonhost) and "two powers from a chosen discipline" (Warlocks, Broodlord). None matched
    // above, so every one of those psykers fell through to 'unlimited' and could browse and pick any number of powers.
    // "...per Sanctioned Psyker model" scales with the unit and stays unlimited here.
    if (!/per [a-z ]*model/.test(psykerAbilityText)) {
      const w = psykerAbilityText.match(/(?:knows|has|^psyker:[^.]*\.\s*it)\s+(?:smite[^.]*?(?:and|as well as)\s+)?(one|two|three|four|five|six|\d+)\s+(?:psychic\s+)?powers?\s+(?:from|of)\s+(?:a|the)\b/);
      if (w) {
        const n = numberOf(w[1]) ?? 1;
        // "two powers from A chosen discipline" is one discipline (Homicidal Walrus on Discord, reading the Warlocks sheet).
        return n === 1 ? { mode: 'one_from_one', limit: 1, knowsSmite } : { mode: 'n_from_any', limit: n, knowsSmite, oneDiscipline: /from a chosen (psychic )?discipline/.test(psykerAbilityText) };
      }
    }
    const nMatch = psykerAbilityText.match(/(\d+)\s+powers?\s+from/);
    if (nMatch) return { mode: 'n_from_any', limit: parseInt(nMatch[1]), knowsSmite };
    return { mode: 'unlimited', limit: 999, knowsSmite };
  }
  const { mode: psykerMode, limit: powerLimit, knowsSmite, oneDiscipline } = parsePsykerMode();

  // Datasheet-embedded fixed power (e.g. Grey Knights Dreadnought/Land Raider/Razorback/Rhino/
  // Stormraven's "It knows Smite and Fortitude", Eldar Spiritseer's "It knows Smite and
  // Craftsong"): named directly in the psyker line, with its own Name/Range/Target/Cast value/
  // Effect/Duration/Complexity block printed on the SAME sheet — not a discipline pick. None of
  // the patterns above match this wording, so it used to fall through to 'unlimited' mode: the
  // named power was invisible (nothing in any discipline list is called "Fortitude") and the
  // model could instead freely browse every other discipline it had no business seeing.
  const fixedPowerNamed = !!unit.fixed_power && psykerAbilityText.includes(unit.fixed_power.name.toLowerCase());
  if (fixedPowerNamed) allowedDiscs = [];

  // "Psychic training" equipment: each copy adds +1 power slot.
  // SOURCE: "The model knows one additional psychic power from one of their chosen disciplines.
  //          Can be taken multiple times."
  const psychicTrainingCount = item.armory.filter(a => a.itemName === 'Psychic training').length;
  // "Baleful tome" (General armoury): "select a psychic power from the general psychic powers or
  // the Chaos psychic powers" — a separate once-per-game pick, same shape as Psychic training for
  // list-building purposes (the once-per-game/1D6-activation flavour is a procedural in-game rule,
  // not enforced here, matching how the rest of the engine treats procedural-only text).
  const balefulTomeCount = item.armory.filter(a => a.itemName === 'Baleful tome').length;
  // "Interdimensional Knowledge" (Chaos Daemons, Mark of Tzeentch armoury, 10 pts): "The model may
  // pick 2 ADDITIONAL psychic powers from any general psychic discipline." Two slots, not one --
  // it was counted as none at all, so the item was bought and changed nothing. Found by the
  // faction-rule coverage sweep, reading the Chaos Daemons "General disciplines via armory grants"
  // note. The "from any general discipline" half is not narrowed here for the same reason Baleful
  // tome's is not: the modal already offers the general disciplines to every psyker, so the extra
  // picks land in the right pool without a second mechanism.
  const interdimensionalCount = item.armory.filter(a => a.itemName === 'Interdimensional Knowledge').length;
  const bonusPowerSlots = psychicTrainingCount + balefulTomeCount + interdimensionalCount * 2;
  // A unit that picks ONE whole discipline (Changecaster) uses Interdimensional Knowledge's two slots on single powers of the general disciplines.
  // The same goes for Psychic training and Baleful tome on a psyker that knows ONE whole discipline (Chaos Sorcerer, Master of Sorcery):
  // their extra power is a single power of ANOTHER discipline, so with the main one chosen the other disciplines turn into power-by-power picks
  // (Sophtym, GH#320).
  const trainingExtras = psykerMode === 'all_from_one' ? psychicTrainingCount + balefulTomeCount : 0;
  // "Cult initiate" is an EXCHANGE of one power for one Cult Power: a psyker that knows a whole discipline (Chaos Sorcerer) takes that single
  // Cult Power on top of the discipline instead of having to give the discipline up (Sophtym, GH#314).
  const cultExchange = hasCultInitiateItem && !cultPowersOnly && psykerMode === 'all_from_one';
  const extraSlots = interdimensionalCount * 2 + trainingExtras + (cultExchange ? 1 : 0);
  const extraPool = (disc: string) => extraSlots > 0 && (itemOnlyGeneral.has(disc) || (cultExchange && isCultOnlyDisc(disc)) || (trainingExtras > 0 && !!chosenDisc && chosenDisc !== disc));
  // In this mode the only powers stored one by one ARE the extras (the chosen discipline is a marker).
  const extraPicked = item.powers.filter(p => p.powerName !== '__discipline__').length;
  // One discipline at a time. "from a chosen discipline" is ONE discipline (the sheet author and Dominic, Discord 2026-10-16), and
  // Psychic training adds picks under the same rule: "you have to learn a discipline completely first before dabbling into a
  // different one, so you can't just cherry pick from the whole list". So the picks fill the discipline they started, and only
  // once every power of it is known may a new discipline be opened. Baleful tome and Interdimensional Knowledge are worded
  // differently ("from the general / any general discipline") and keep their own free picks.
  const sameDiscRule = psykerMode !== 'unlimited' && psykerMode !== 'all_from_one' && psykerMode !== 'knows_all'
    && (!!oneDiscipline || psychicTrainingCount > 0) && balefulTomeCount === 0 && interdimensionalCount === 0;
  const knownInDisc = (disc: string) => item.powers.filter(p => p.powerName !== '__discipline__' && p.disciplineName === disc).length;
  const discSize = (disc: string) => ((allowedDiscs.find(([d]) => d === disc)?.[1] ?? []) as Power[]).filter(pw => !(knowsSmite && pw.name === 'Smite')).length;
  const startedDiscs = [...new Set(item.powers.filter(p => p.powerName !== '__discipline__').map(p => p.disciplineName))];
  const lockedDisc = sameDiscRule
    ? ([...startedDiscs].reverse().find(d => knownInDisc(d) < discSize(d)) ?? null)
    : null;
  const effectivePowerLimit = psykerMode === 'all_from_one'
    ? powerLimit  // all_from_one unlocks the whole discipline, training/tome add extra picks
    : powerLimit + bonusPowerSlots;

  // Chosen discipline: in 'all_from_one' mode, the player picks ONE discipline and
  // knows ALL its powers. We store the chosen discipline as the first power's disciplineName
  // with the special name '__discipline__' so it persists in the roster.
  // For other modes, any power can be freely added up to the limit.
  const chosenDisc = psykerMode === 'all_from_one'
    ? item.powers.find(p => p.powerName === '__discipline__')?.disciplineName ?? null
    : null;

  function isPowerSelected(disc: string, power: string) {
    if (psykerMode === 'all_from_one' && !extraPool(disc)) {
      // Powers are "known" implicitly when the discipline is chosen — not stored individually
      return chosenDisc === disc;
    }
    return item.powers.some(p => p.disciplineName === disc && p.powerName === power);
  }

  function chooseAllFromDisc(discName: string) {
    // Remove any existing discipline choice, then set the new one
    const existing = item.powers.find(p => p.powerName === '__discipline__');
    if (existing) removePower(item.id, existing.disciplineName, '__discipline__');
    if (chosenDisc !== discName) {
      // A power of this discipline taken as an extra is already included once the whole discipline is known.
      for (const p of item.powers) if (p.powerName !== '__discipline__' && p.disciplineName === discName) removePower(item.id, discName, p.powerName);
      addPower(item.id, discName, '__discipline__');
    }
  }

  function togglePower(disc: string, power: string) {
    if (psykerMode === 'knows_all') return;   // known, not chosen
    if (psykerMode === 'all_from_one') {
      if (extraPool(disc)) {
        if (isPowerSelected(disc, power)) removePower(item.id, disc, power);
        else if (extraPicked < extraSlots) addPower(item.id, disc, power);
        return;
      }
      chooseAllFromDisc(disc);
      return;
    }
    if (isPowerSelected(disc, power)) {
      removePower(item.id, disc, power);
    } else {
      // Enforce per-selection limit for 'one_from_one' and 'n_from_any'
      const selectedCount = item.powers.filter(p => p.powerName !== '__discipline__').length;
      if (psykerMode !== 'unlimited' && selectedCount >= effectivePowerLimit) return; // already at limit
      if (lockedDisc && lockedDisc !== disc) return; // all picks come from the one chosen discipline
      addPower(item.id, disc, power);
    }
  }

  function isPrayerSelected(prayerName: string) {
    return item.prayers.includes(prayerName);
  }
  function togglePrayer(prayerName: string) {
    if (isPrayerSelected(prayerName)) removePrayer(item.id, prayerName);
    else addPrayer(item.id, prayerName);
  }

  function isPactSelected(pactName: string) {
    return (item.pacts ?? []).includes(pactName);
  }
  function togglePact(pactName: string) {
    if (isPactSelected(pactName)) removePact(item.id, pactName);
    else addPact(item.id, pactName);
  }

  const tabCount = [hasPowers, hasPrayers, hasPacts].filter(Boolean).length;

  // Power count display (excluding the discipline marker)
  const selectedPowersCount = item.powers.filter(p => p.powerName !== '__discipline__').length;
  // Label for the powers button
  // Only a cult psyker's tab is titled "Cult Powers"; a Sorcerer that bought the item still has a
  // full psychic repertoire and one Cult Power inside it.
  const powersLabel = cultPowersOnly ? t('cultPowersLabel') : t('psychicPowersLabel');

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-start justify-center z-50 p-6 overflow-y-auto"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-zinc-900 border-2 border-amber-800 w-full max-w-2xl flex flex-col max-h-[85vh]">
        <div className="flex justify-between items-center px-4 py-3 bg-zinc-800 border-b border-amber-800">
          <h3 className="text-amber-400 uppercase tracking-widest text-sm">
            {hasPowers && hasPrayers ? `${powersLabel} ${t('andPrayersSuffix')}`
              : hasPowers && hasPacts ? `${powersLabel} ${t('andPactsSuffix')}`
              : hasPrayers && hasPacts ? t('prayersAndPactsLabel')
              : hasPrayers ? t('prayersLabel')
              : hasPacts ? t('infernalPactsLabel')
              : powersLabel} — {nm(unit.name)}
          </h3>
          <button onClick={onClose} className="text-zinc-400 hover:text-white text-xl">✕</button>
        </div>

        {/* Tab selector — shown when the unit has more than one type */}
        {tabCount > 1 && (
          <div className="flex border-b border-zinc-700">
            {hasPowers && (
              <button
                onClick={() => setTab('powers')}
                className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                  ${tab === 'powers' ? 'border-amber-600 text-amber-400' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
              >
                {powersLabel} {psykerMode === 'all_from_one'
                  ? `(${chosenDisc ? chosenDisc : t('noDisciplineChosenWord')})`
                  : `(${selectedPowersCount}${psykerMode !== 'unlimited' && psykerMode !== 'knows_all' ? '/' + effectivePowerLimit : ''})`}
              </button>
            )}
            {hasPrayers && (
              <button
                onClick={() => setTab('prayers')}
                className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                  ${tab === 'prayers' ? 'border-amber-600 text-amber-400' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
              >
                {t('prayersLabel')} ({item.prayers.length})
              </button>
            )}
            {hasPacts && (
              <button
                onClick={() => setTab('pacts')}
                className={`px-4 py-2 text-[11px] uppercase tracking-wide border-b-2 transition-colors
                  ${tab === 'pacts' ? 'border-amber-600 text-amber-400' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}
              >
                {t('infernalPactsLabel')} ({(item.pacts ?? []).length})
              </button>
            )}
          </div>
        )}

        <div className="overflow-y-auto flex-1 p-3 space-y-4">
          {/* ── Psychic / Cult Powers ── */}
          {tab === 'powers' && hasPowers && (
          <div className="space-y-4">

            {/* Smite — always known, fixed, not selectable (SOURCE: "It knows Smite") */}
            {knowsSmite && (
              <div className="px-3 py-2 bg-amber-900/20 border border-amber-800/60 rounded-sm">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] bg-amber-800 text-amber-200 px-1.5 py-px uppercase tracking-wide font-bold">{t('alwaysKnownBadge')}</span>
                  <span className="text-amber-300 font-semibold text-sm">{nm('Smite')}</span>
                </div>
                {smite && (
                  <div className="text-[10px] text-zinc-500 mt-0.5">
                    {t('castLabel')} {smite.cast_value} · {localiseAbility(smite.type)} · {complexityLabel(smite.complexity)} · {localiseAbility(smite.duration)} — {localiseAbility(smite.effect)}
                  </div>
                )}
              </div>
            )}

            {/* Datasheet-embedded fixed power (Fortitude, Craftsong, …) — always known, fixed,
                not selectable. Same display pattern as Smite. */}
            {fixedPowerNamed && unit.fixed_power && (
              <div className="px-3 py-2 bg-amber-900/20 border border-amber-800/60 rounded-sm">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] bg-amber-800 text-amber-200 px-1.5 py-px uppercase tracking-wide font-bold">{t('alwaysKnownBadge')}</span>
                  <span className="text-amber-300 font-semibold text-sm">{nm(unit.fixed_power.name)}</span>
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  {t('castLabel')} {unit.fixed_power.cast_value}
                  {unit.fixed_power.complexity ? ` · ${complexityLabel(unit.fixed_power.complexity)}` : ''}
                  {unit.fixed_power.range && unit.fixed_power.range !== '-' ? ` · ${unit.fixed_power.range}` : ''}
                  {unit.fixed_power.duration ? ` · ${unit.fixed_power.duration}` : ''}
                  {unit.fixed_power.effect ? ` — ${localiseAbility(unit.fixed_power.effect)}` : ''}
                </div>
              </div>
            )}

            {/* Legacy power — always known, granted by active legacy (GK only) */}
            {legacyPower && (
              <div className="px-3 py-2 bg-amber-900/20 border border-amber-800/60 rounded-sm">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] bg-amber-800 text-amber-200 px-1.5 py-px uppercase tracking-wide font-bold">{t('alwaysKnownBadge')}</span>
                  <span className="text-amber-300 font-semibold text-sm">{nm(legacyPower.name)}</span>
                  <span className="text-[9px] text-zinc-500 ml-auto">{t('legacyTag')}</span>
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  {t('castLabel')} {legacyPower.details.cast_value} · {localiseAbility(legacyPower.details.type)} · {complexityLabel(legacyPower.details.complexity)} · {localiseAbility(legacyPower.details.duration)} — {localiseAbility(legacyPower.details.effect)}
                </div>
              </div>
            )}

            {/* Mode indicator — explains the selection rule from the psyker ability */}
            {psykerMode === 'all_from_one' && (
              <div className="text-[11px] text-zinc-400 border-l-2 border-amber-800 pl-2 italic">
                {t('chooseWord')} <strong className="text-amber-400 not-italic">{t('oneDisciplineLabel')}</strong> {t('modeAllFromOneMid')} <strong className="text-amber-400 not-italic">{t('allItsPowersLabel')}</strong>.
                {chosenDisc
                  ? <span className="text-amber-300 not-italic ml-1">{t('selectedPrefix')} <strong>{chosenDisc}</strong></span>
                  : <span className="text-zinc-500 not-italic ml-1">{t('noneChosenYet')}</span>}
              </div>
            )}
            {psykerMode === 'all_from_one' && extraSlots > 0 && (itemOnlyGeneral.size > 0 || cultExchange || (trainingExtras > 0 && !!chosenDisc)) && (
              <div className="text-[11px] text-zinc-400 border-l-2 border-amber-800 pl-2 italic">
                +<strong className="text-amber-400 not-italic">{extraSlots} {t('powersWord')}</strong>
                <span className={`not-italic ml-1 ${extraPicked >= extraSlots ? 'text-amber-500' : 'text-zinc-500'}`}>({extraPicked}/{extraSlots} {t('selectedCountSuffix')})</span>
              </div>
            )}
            {psykerMode === 'knows_all' && (
              <div className="text-[11px] text-zinc-400 border-l-2 border-amber-800 pl-2 italic">
                {t('modeKnowsAll')} <span className="text-zinc-500 not-italic ml-1">({selectedPowersCount})</span>
              </div>
            )}
            {psykerMode === 'one_from_one' && (
              <div className="text-[11px] text-zinc-400 border-l-2 border-amber-800 pl-2 italic">
                {t('chooseWord')} <strong className="text-amber-400 not-italic">{t('onePowerLabel')}</strong> {t('fromWord')} <strong className="text-amber-400 not-italic">{t('oneDisciplineLabel')}</strong>.
                <span className="text-zinc-500 not-italic ml-1">({selectedPowersCount}/{powerLimit} {t('selectedCountSuffix')})</span>
              </div>
            )}
            {psykerMode === 'n_from_any' && (
              <div className="text-[11px] text-zinc-400 border-l-2 border-amber-800 pl-2 italic">
                {t('modeNFromAnyPart1')} <strong className="text-amber-400 not-italic">{powerLimit} {t('powersWord')}</strong> {t('modeNFromAnyPart2')}.
                <span className={`not-italic ml-1 ${selectedPowersCount >= effectivePowerLimit ? 'text-amber-500' : 'text-zinc-500'}`}>({selectedPowersCount}/{effectivePowerLimit} {t('selectedCountSuffix')})</span>
              </div>
            )}

            {/* General discipline — every psyker knows it, so it is listed like any other discipline with its power shown,
                but as known: no pick, no count against the powers the unit may choose. */}
            {knowsSmite && smite && (
              <details className="border border-amber-800/60 bg-zinc-900/20">
                <summary className="flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer select-none hover:bg-zinc-800/40">
                  <span className="text-[11px] uppercase tracking-widest text-amber-700">{nm('General')}</span>
                  <span className="shrink-0 text-[9px] bg-amber-800 text-amber-200 px-1.5 py-px uppercase tracking-wide font-bold">{t('alwaysKnownBadge')}</span>
                </summary>
                <div className="p-2 pt-0.5">
                  <div className="text-left px-3 py-2 border bg-amber-900/30 border-amber-700 text-amber-300">
                    <div className="text-sm font-medium">{nm(smite.name)}</div>
                    <div className="text-[10px] text-zinc-500 mt-0.5">
                      {[localiseAbility(smite.type), complexityLabel(smite.complexity), effectivePowerRange(keywords, smite.range), smite.cast_value ? `${t('castLabel')} ${smite.cast_value}` : null]
                        .filter(Boolean).join(' · ')}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-1 leading-relaxed">{localiseAbility(smite.effect)}</div>
                  </div>
                </div>
              </details>
            )}

            {/* Disciplines — collapsible accordion so a psyker with many disciplines (General +
                faction) isn't one long scroll. Each opens by default only if it holds a selection
                (or is the chosen discipline), or when it's the only one. Powers render in a
                2-column grid to roughly halve the height. */}
            {allowedDiscs.length === 0 ? (
              <div className="text-zinc-500 italic text-sm text-center py-8">
                {t('noDisciplinesAvailable')}
              </div>
            ) : (
              <div className="space-y-2">
              {allowedDiscs.map(([discName, powers]) => {
                const isChosen = psykerMode === 'all_from_one' && chosenDisc === discName;
                const isExtra = psykerMode === 'all_from_one' && extraPool(discName);
                const atLimit = isExtra
                  ? extraPicked >= extraSlots
                  : psykerMode !== 'unlimited' && psykerMode !== 'all_from_one' && psykerMode !== 'knows_all'
                    && (selectedPowersCount >= effectivePowerLimit || (!!lockedDisc && lockedDisc !== discName));
                const powersArr = (powers as Power[]).filter(p => !(knowsSmite && p.name === 'Smite') && !(/only for yngir/i.test(p.name) && archetype !== 'Yngir'));
                const selectedInDisc = psykerMode === 'all_from_one' && !isExtra
                  ? (isChosen ? powersArr.length : 0)
                  : powersArr.filter(p => isPowerSelected(discName, p.name)).length;
                const defaultOpen = allowedDiscs.length === 1 || selectedInDisc > 0 || isChosen;
                return (
                  <details key={discName} open={defaultOpen} className={`border bg-zinc-900/20 ${isChosen ? 'border-amber-700/70' : 'border-zinc-800'}`}>
                    {/* Discipline header — the whole row toggles open/close; in all_from_one mode the
                        "Choose" badge (which selects the whole discipline) is a separate control. */}
                    <summary className="flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer select-none hover:bg-zinc-800/40">
                      <span className={`text-[11px] uppercase tracking-widest ${isChosen ? 'text-amber-400' : 'text-amber-700'}`}>{nm(hhDisciplineLabel(discName))}</span>
                      {psykerMode === 'all_from_one' && !isExtra ? (
                        <button
                          onClick={e => { e.preventDefault(); e.stopPropagation(); chooseAllFromDisc(discName); }}
                          className={`shrink-0 text-[9px] px-2 py-0.5 border font-bold uppercase tracking-wide transition-colors
                            ${isChosen ? 'bg-amber-800 border-amber-600 text-amber-200' : 'border-zinc-600 text-zinc-400 hover:text-amber-400 hover:border-amber-700'}`}
                        >
                          {isChosen ? t('chosenBadge') : t('chooseWord')}
                        </button>
                      ) : selectedInDisc > 0 ? (
                        <span className="shrink-0 text-[9px] px-1.5 py-px bg-amber-900/40 border border-amber-800 text-amber-300 tracking-wide">{selectedInDisc}</span>
                      ) : (
                        <span className="shrink-0 text-[9px] text-zinc-600">{powersArr.length}</span>
                      )}
                    </summary>

                    {/* Powers grid — in all_from_one: shown as "all included when discipline chosen".
                        Smite is filtered out here — it's already shown as "Always known" above. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 p-2 pt-0.5">
                      {powersArr.map(p => {
                        const sel = isPowerSelected(discName, p.name);
                        const disabled = !sel && atLimit;
                        return (
                          <button
                            key={p.name}
                            disabled={disabled}
                            onClick={() => (psykerMode !== 'all_from_one' || isExtra) && togglePower(discName, p.name)}
                            className={`text-left px-3 py-2 border transition-colors
                              ${sel
                                ? 'bg-amber-900/30 border-amber-700 text-amber-300'
                                : disabled
                                  ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed opacity-50'
                                  : psykerMode === 'all_from_one' && !isExtra
                                    ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-default'
                                    : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700 text-zinc-200'
                              }`}
                          >
                            <div className="text-sm font-medium flex items-center gap-1.5">
                              {nm(p.name)}
                              {psykerMode === 'all_from_one' && isChosen && (
                                <span className="text-[8px] text-amber-600 uppercase tracking-wide">{t('includedBadge')}</span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-500 mt-0.5">
                              {[localiseAbility(p.type), complexityLabel(p.complexity), effectivePowerRange(keywords, p.range), p.cast_value ? `${t('castLabel')} ${p.cast_value}` : null]
                                .filter(Boolean).join(' · ')}
                            </div>
                            {p.effect && (
                              <div className="text-[11px] text-zinc-400 mt-1">{localiseAbility(p.effect)}</div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </details>
                );
              })}
              </div>
            )}
          </div>)}

          {/* ── Prayers ── */}
          {tab === 'prayers' && hasPrayers && (
            <div className="space-y-1">
              {(filteredPrayers as Power[]).map(p => {
                const sel = isPrayerSelected(p.name);
                return (
                  <button
                    key={p.name}
                    onClick={() => togglePrayer(p.name)}
                    className={`w-full text-left px-3 py-2 border transition-colors
                      ${sel
                        ? 'bg-amber-900/30 border-amber-700 text-amber-300'
                        : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700 text-zinc-200'
                      }`}
                  >
                    <div className="text-sm font-medium">{nm(p.name)}</div>
                    {/* Range/target/duration used to be dropped here, so a prayer's own reach was
                        invisible everywhere in the app (v1.70). Shown like psychic powers already do. */}
                    {powerMetaLine(p, keywords) && (
                      <div className="text-[10px] text-amber-600/90 uppercase tracking-wide mt-0.5">{powerMetaLine(p, keywords)}</div>
                    )}
                    {p.effect && (
                      <div className="text-[11px] text-zinc-400 mt-1">{localiseAbility(p.effect)}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* ── Infernal Pacts ── */}
          {tab === 'pacts' && hasPacts && (
            <div className="space-y-1">
              {(data.pacts as Power[]).map(p => {
                const sel = isPactSelected(p.name);
                return (
                  <button
                    key={p.name}
                    onClick={() => togglePact(p.name)}
                    className={`w-full text-left px-3 py-2 border transition-colors
                      ${sel
                        ? 'bg-amber-900/30 border-amber-700 text-amber-300'
                        : 'bg-zinc-800 border-zinc-700 hover:border-amber-700 hover:bg-zinc-700 text-zinc-200'
                      }`}
                  >
                    <div className="text-sm font-medium">{nm(p.name)}</div>
                    {powerMetaLine(p, keywords) && (
                      <div className="text-[10px] text-amber-600/90 uppercase tracking-wide mt-0.5">{powerMetaLine(p, keywords)}</div>
                    )}
                    {p.effect && (
                      <div className="text-[11px] text-zinc-400 mt-1">{localiseAbility(p.effect)}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-zinc-700 flex justify-end bg-zinc-800">
          <button onClick={onClose} className="px-4 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-200 text-sm hover:bg-zinc-600 uppercase tracking-wide">
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
}
