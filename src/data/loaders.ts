/**
 * Faction data loaders - assembles FactionData from the per-faction folder structure.
 *
 * Layout: data/parsed/<faction>/
 *   units.json           { faction, slot_to_units, units }
 *   armory/general.json  Armory (general, always present)
 *   armory/mark_*.json   one per Chaos mark (Khorne/Nurgle/Slaanesh/Tzeentch)
 *   armory/legion_*.json one per legacy armory (slug of legacy key)
 *   psychic/disciplines.json, pacts.json, prayers.json
 *   archetypes.json      { archetypes, legacies, traits }
 *   animosity.json       { animosity, allied }  — only CSM/CD (marks animosity table)
 *
 * Supplements: data/parsed/<name>/ (same folder layout as a faction, plus supplement.json for the non-unit parts)
 *
 * The assembled object mirrors the FactionData shape the engine expects unchanged.
 *
 * HOW TO ADD A NEW FACTION:
 *   1. Create data/parsed/<faction>/ with the files above.
 *   2. Add a `case '<faction>'` here that loads and assembles the files.
 *   3. Add the key to FACTION_LOADERS at the bottom.
 *   4. Register in data/factionCatalog.ts (App.tsx auto-picks up via FACTION_LOADERS).
 *   5. Add engine/factions/<faction>/ if it needs a custom resolver/traits/validators.
 */

import { normaliseAbilityList } from './coreRules';
import { addSoldWeaponProfiles } from './soldWeaponProfiles';
import type { Armory, FactionData, Unit } from '../types/data';
import { applyTextGates, openToNamedBuyers } from './textGates';
import { readArmour } from '../engine/armour';
import { applyArmoryColumns } from './armoryColumns';
import { applyModelRatios } from './modelRatios';
import { applyDataOverrides, type DataOverrides } from '../engine/dataOverrides';
import { applyKnightHouseholdRules } from './knightRules';
import { unitHasArmoryAccess } from './armoryAccess';

type Mod = { default: any };
const d = (m: Mod) => m.default;

async function asm(
  units: Mod, general: Mod, archdata: Mod, rules: Mod,
  marks: Record<string, Mod>, legions: Record<string, Mod>,
  psychic: { pacts?: Mod; prayers?: Mod; disciplines?: Mod },
): Promise<FactionData> {
  const u = d(units); const a = d(archdata); const r = d(rules);
  const am: Record<string, any> = {};
  for (const [k, v] of Object.entries(marks)) if (d(v)) am[k] = d(v);
  const al: Record<string, any> = {};
  for (const [k, v] of Object.entries(legions)) if (d(v)) al[k] = d(v);
  return {
    ...u,
    armory_general: d(general),
    armory_marks: am,
    armory_legions: al,
    archetypes: a?.archetypes ?? [],
    legacies: a?.legacies ?? [],
    traits: a?.traits ?? [],
    index_rules: a?.index_rules,
    animosity: r?.animosity ?? {},
    allied: r?.allied ?? {},
    // Defaults must match the DECLARED type, not just be falsy-ish: `disciplines` is a
    // Record and `pacts` is an array. `pacts` used to default to `{}` for the 18 factions
    // with no pacts.json, and because the return is cast `as unknown as FactionData` the
    // compiler never noticed -- `data.pacts.find(...)` then threw "find is not a function"
    // and took down the whole Print View for any unit with a psychic power selected (GH#113).
    disciplines: d(psychic.disciplines ?? { default: {} }) ?? {},
    pacts: d(psychic.pacts ?? { default: [] }) ?? [],
    prayers: d(psychic.prayers ?? { default: [] }) ?? [],
  } as unknown as FactionData;
}

const noArch = { default: { archetypes: [], legacies: [], traits: [] } };
const noRules = { default: { animosity: {}, allied: {} } };

async function loadFaction(key: string): Promise<FactionData> {
  switch (key) {

    case 'chaos_space_marines': {
      const [u, g, kh, nu, sl, tz, iron, word, alpha, night, black, redc, arch, rules, pacts, prayers, discs] = await Promise.all([
        import('../../data/parsed/chaos_space_marines/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/chaos_space_marines/armory/general.json'),
        import('../../data/parsed/chaos_space_marines/armory/mark_khorne.json'),
        import('../../data/parsed/chaos_space_marines/armory/mark_nurgle.json'),
        import('../../data/parsed/chaos_space_marines/armory/mark_slaanesh.json'),
        import('../../data/parsed/chaos_space_marines/armory/mark_tzeentch.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_iron_warriors.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_word_bearers.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_alpha_legion.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_night_lords.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_black_legion.json'),
        import('../../data/parsed/chaos_space_marines/armory/legion_red_corsairs.json'),
        import('../../data/parsed/chaos_space_marines/archetypes.json'),
        import('../../data/parsed/chaos_space_marines/animosity.json'),
        import('../../data/parsed/chaos_space_marines/psychic/pacts.json'),
        import('../../data/parsed/chaos_space_marines/psychic/prayers.json'),
        import('../../data/parsed/chaos_space_marines/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, rules,
        { Khorne: kh, Nurgle: nu, Slaanesh: sl, Tzeentch: tz },
        { 'Iron Warriors': iron, 'Word Bearers': word, 'Alpha Legion': alpha, 'Night Lords': night, 'Black Legion': black, 'Red Corsairs': redc },
        { pacts, prayers, disciplines: discs });
    }

    case 'chaos_daemons': {
      const [u, g, kh, nu, sl, tz, arch, rules, discs] = await Promise.all([
        import('../../data/parsed/chaos_daemons/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/chaos_daemons/armory/general.json'),
        import('../../data/parsed/chaos_daemons/armory/mark_khorne.json'),
        import('../../data/parsed/chaos_daemons/armory/mark_nurgle.json'),
        import('../../data/parsed/chaos_daemons/armory/mark_slaanesh.json'),
        import('../../data/parsed/chaos_daemons/armory/mark_tzeentch.json'),
        import('../../data/parsed/chaos_daemons/archetypes.json'),
        import('../../data/parsed/chaos_daemons/animosity.json'),
        import('../../data/parsed/chaos_daemons/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, rules, { Khorne: kh, Nurgle: nu, Slaanesh: sl, Tzeentch: tz }, {}, { disciplines: discs });
    }

    case 'space_marines': {
      const [u, g, arch, prayers, discs, rel, dw, da, ws, sw, fi, bt, ba, br, ih, rg, sa, ul] = await Promise.all([
        import('../../data/parsed/space_marines/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/space_marines/armory/general.json'),
        import('../../data/parsed/space_marines/archetypes.json'),
        import('../../data/parsed/space_marines/psychic/prayers.json'),
        import('../../data/parsed/space_marines/psychic/disciplines.json'),
        import('../../data/parsed/space_marines/armory/legion_relictors.json'),
        import('../../data/parsed/space_marines/armory/legion_death_watch.json'),
        import('../../data/parsed/space_marines/armory/legion_dark_angels.json'),
        import('../../data/parsed/space_marines/armory/legion_white_scars.json'),
        import('../../data/parsed/space_marines/armory/legion_space_wolves.json'),
        import('../../data/parsed/space_marines/armory/legion_imperial_fists.json'),
        import('../../data/parsed/space_marines/armory/legion_black_templars.json'),
        import('../../data/parsed/space_marines/armory/legion_blood_angels.json'),
        import('../../data/parsed/space_marines/armory/legion_blood_ravens.json'),
        // Codex 1.04 (September 2026) adds four chapter armouries.
        import('../../data/parsed/space_marines/armory/legion_iron_hands.json'),
        import('../../data/parsed/space_marines/armory/legion_raven_guard.json'),
        import('../../data/parsed/space_marines/armory/legion_salamanders.json'),
        import('../../data/parsed/space_marines/armory/legion_ultramarines.json'),
      ]);
      return asm(u, g, arch, noRules, {},
        { 'Relictors': rel, 'Death Watch': dw, 'Dark Angels': da, 'White Scars': ws, 'Space Wolves': sw, 'Imperial Fists': fi, 'Black Templars': bt, 'Blood Angels': ba, 'Blood Ravens': br,
          'Iron Hands': ih, 'Raven Guard': rg, 'Salamanders': sa, 'Ultramarines': ul },
        { prayers, disciplines: discs });
    }

    case 'imperial_guard': {
      const [u, g, arch, discs, prayers] = await Promise.all([
        import('../../data/parsed/imperial_guard/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/imperial_guard/armory/general.json'),
        import('../../data/parsed/imperial_guard/archetypes.json'),
        import('../../data/parsed/imperial_guard/psychic/disciplines.json'),
        import('../../data/parsed/imperial_guard/psychic/prayers.json'),
      ]);
      return asm(u, g, arch, noRules, {}, {}, { disciplines: discs, prayers });
    }

    case 'adeptus_mechanicus': {
      const [u, g, arch, leg, canticles] = await Promise.all([
        import('../../data/parsed/adeptus_mechanicus/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/adeptus_mechanicus/armory/general.json'),
        import('../../data/parsed/adeptus_mechanicus/archetypes.json'),
        import('../../data/parsed/adeptus_mechanicus/armory/legion_forge_world.json'),
        import('../../data/parsed/adeptus_mechanicus/canticles.json'),
      ]);
      const data = await asm(u, g, arch, noRules, {}, { 'Forge World': leg }, {});
      return { ...data, canticles: d(canticles) ?? [] };
    }

    case 'adeptus_custodes': {
      const [u, g, arch, leg] = await Promise.all([
        import('../../data/parsed/adeptus_custodes/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/adeptus_custodes/armory/general.json'),
        import('../../data/parsed/adeptus_custodes/archetypes.json'),
        import('../../data/parsed/adeptus_custodes/armory/legion_shield_host.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'Shield Host': leg }, {});
    }

    case 'adeptus_sororitas': {
      const [u, g, arch, leg, prayers] = await Promise.all([
        import('../../data/parsed/adeptus_sororitas/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/adeptus_sororitas/armory/general.json'),
        import('../../data/parsed/adeptus_sororitas/archetypes.json'),
        import('../../data/parsed/adeptus_sororitas/armory/legion_order.json'),
        import('../../data/parsed/adeptus_sororitas/psychic/prayers.json'),
      ]);
      // "Chamber Militant" archetype (replaces the old always-on "Witch hunters" rule):
      // Inquisition units are included "as if part of their own army" — own roster, no
      // [Allied] badge — only when that archetype is selected. See chamberMilitantOrdo().
      return asm(u, g, arch, noRules, {}, { 'Order': leg }, { prayers });
    }

    case 'grey_knights': {
      const [u, g, arch, prayers, discs] = await Promise.all([
        import('../../data/parsed/grey_knights/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/grey_knights/armory/general.json'),
        import('../../data/parsed/grey_knights/archetypes.json'),
        import('../../data/parsed/grey_knights/psychic/prayers.json'),
        import('../../data/parsed/grey_knights/psychic/disciplines.json'),
      ]);
      // "Chamber Militant" archetype (replaces the old always-on "Demon Hunters" rule):
      // Inquisition units are included "as if part of their own army" — own roster, no
      // [Allied] badge — only when that archetype is selected. See chamberMilitantOrdo().
      return asm(u, g, arch, noRules, {}, {}, { prayers, disciplines: discs });
    }

    case 'inquisition': {
      // The three Ordo armouries are LEGACY armouries -- `Inquisition 1.01.ods` ships them as
      // their own sheets and each is granted by its own Legacy ("Ordo Hereticus: The army has
      // access to the Ordo Hereticus Armory."). They used to be flattened into general.json,
      // so all 22 items were buyable with no Legacy chosen.
      const [u, g, arch, discs, prayers, her, mal, xen] = await Promise.all([
        import('../../data/parsed/inquisition/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/inquisition/armory/general.json'),
        import('../../data/parsed/inquisition/archetypes.json'),
        import('../../data/parsed/inquisition/psychic/disciplines.json'),
        import('../../data/parsed/inquisition/psychic/prayers.json'),
        import('../../data/parsed/inquisition/armory/legion_ordo_hereticus.json'),
        import('../../data/parsed/inquisition/armory/legion_ordo_malleus.json'),
        import('../../data/parsed/inquisition/armory/legion_ordo_xenos.json'),
      ]);
      return asm(u, g, arch, noRules, {},
        { 'Ordo Hereticus': her, 'Ordo Malleus': mal, 'Ordo Xenos': xen },
        { disciplines: discs, prayers });
    }

    case 'imperial_navy': {
      // (Imperial Navy 1.1:)
      // the Warrant of Trade slot rule lives in engine/navyRules.ts.
      const [u, g, arch, discs, prayers] = await Promise.all([
        import('../../data/parsed/imperial_navy/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/imperial_navy/armory/general.json'),
        import('../../data/parsed/imperial_navy/archetypes.json'),
        import('../../data/parsed/imperial_navy/psychic/disciplines.json'),
        import('../../data/parsed/imperial_navy/psychic/prayers.json'),
      ]);
      return asm(u, g, arch, noRules, {}, {}, { disciplines: discs, prayers });
    }

    // Knight Households (standalone Imperial codex, 2026-10-30): units, Armory (with Reputations and vehicle equipment) and two Archetypes.
    // Built from the author's sheet by scratch_cx/hh_codex/build_units.cjs knights, build_knights_armory.cjs and build_knights_arch.cjs.
    case 'knight_households': {
      const [u, g, arch] = await Promise.all([
        import('../../data/parsed/knight_households/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/knight_households/armory/general.json'),
        import('../../data/parsed/knight_households/archetypes.json'),
      ]);
      return asm(u, g, arch, noRules, {}, {}, {});
    }

    case 'assassins': {
      const [u, g] = await Promise.all([
        import('../../data/parsed/assassins/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/assassins/armory/general.json'),
      ]);
      return asm(u, g, noArch, noRules, {}, {}, {});
    }

    case 'tau_empire': {
      const [u, g, arch, leg, prayers, drones] = await Promise.all([
        import('../../data/parsed/tau_empire/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/tau_empire/armory/general.json'),
        import('../../data/parsed/tau_empire/archetypes.json'),
        import('../../data/parsed/tau_empire/armory/legion_sept.json'),
        import('../../data/parsed/tau_empire/psychic/prayers.json'),
        import('../../data/parsed/tau_empire/drones.json'),
      ]);
      const data = await asm(u, g, arch, noRules, {}, { 'Sept': leg }, { prayers });
      return { ...data, drones: d(drones)?.drones ?? [] };
    }

    case 'necrons': {
      const [u, g, arch, leg, discs] = await Promise.all([
        import('../../data/parsed/necrons/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/necrons/armory/general.json'),
        import('../../data/parsed/necrons/archetypes.json'),
        import('../../data/parsed/necrons/armory/legion_dynasty.json'),
        import('../../data/parsed/necrons/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'Dynasty': leg }, { disciplines: discs });
    }

    case 'orks': {
      const [u, g, arch, leg, discs] = await Promise.all([
        import('../../data/parsed/orks/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/orks/armory/general.json'),
        import('../../data/parsed/orks/archetypes.json'),
        import('../../data/parsed/orks/armory/legion_clan.json'),
        import('../../data/parsed/orks/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'Clan': leg }, { disciplines: discs });
    }

    case 'eldar': {
      const [u, g, arch, cw, yn, discs] = await Promise.all([
        import('../../data/parsed/eldar/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/eldar/armory/general.json'),
        import('../../data/parsed/eldar/archetypes.json'),
        import('../../data/parsed/eldar/armory/legion_craftworld.json'),
        import('../../data/parsed/eldar/armory/legion_ynnari.json'),
        import('../../data/parsed/eldar/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'Craftworld': cw, 'Ynnari': yn }, { disciplines: discs });
    }

    case 'dark_eldar': {
      const [u, g, arch, kabal, wych, coven] = await Promise.all([
        import('../../data/parsed/dark_eldar/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/dark_eldar/armory/general.json'),
        import('../../data/parsed/dark_eldar/archetypes.json'),
        import('../../data/parsed/dark_eldar/armory/legion_kabal.json'),
        import('../../data/parsed/dark_eldar/armory/legion_wych.json'),
        import('../../data/parsed/dark_eldar/armory/legion_coven.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'Kabal': kabal, 'Wych': wych, 'Coven': coven }, {});
    }

    case 'genestealer_cults': {
      const [u, g, arch, discs] = await Promise.all([
        import('../../data/parsed/genestealer_cults/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/genestealer_cults/armory/general.json'),
        import('../../data/parsed/genestealer_cults/archetypes.json'),
        import('../../data/parsed/genestealer_cults/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, {}, { disciplines: discs });
    }

    case 'harlequins': {
      const [u, g, arch, discs] = await Promise.all([
        import('../../data/parsed/harlequins/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/harlequins/armory/general.json'),
        import('../../data/parsed/harlequins/archetypes.json'),
        import('../../data/parsed/harlequins/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, {}, { disciplines: discs });
    }

    case 'leagues_of_votann': {
      const [u, g, arch, leg, discs] = await Promise.all([
        import('../../data/parsed/leagues_of_votann/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/leagues_of_votann/armory/general.json'),
        import('../../data/parsed/leagues_of_votann/archetypes.json'),
        import('../../data/parsed/leagues_of_votann/armory/legion_league.json'),
        import('../../data/parsed/leagues_of_votann/psychic/disciplines.json'),
      ]);
      return asm(u, g, arch, noRules, {}, { 'League': leg }, { disciplines: discs });
    }

    case 'tyranids': {
      const [u, g, arch, hiveFleets, discs] = await Promise.all([
        import('../../data/parsed/tyranids/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/tyranids/armory/general.json'),
        import('../../data/parsed/tyranids/archetypes.json'),
        import('../../data/parsed/tyranids/armory/legion_hive_fleet.json'),
        import('../../data/parsed/tyranids/psychic/disciplines.json'),
      ]);
      // legion_hive_fleet.json holds one sub-armory PER Hive Fleet ("Hive Fleet Kronos" etc, each
      // with just that fleet's own "<Fleet> only" item) rather than one shared "Hive Fleet" armory
      // with all 5 items pooled together — each Legacy's own `armory_key` in archetypes.json now
      // names its exact fleet, so ArmoryModal's existing activeLegionKeys filter (which already
      // shows only the armory_legions entries matching the selected Legacy, same as every other
      // faction's legion/chapter armory) naturally shows just the one item that Legacy grants,
      // instead of all 5 "Unique... X only" items regardless of which Legacy was picked.
      const legions: Record<string, Mod> = Object.fromEntries(
        Object.entries(d(hiveFleets)).map(([k, v]) => [k, { default: v }]),
      );
      return asm(u, g, arch, noRules, {}, legions, { disciplines: discs });
    }

    // The two Horus Heresy supplements use the same folder layout as every faction (units/<slot>/<unit>.json
    // plus units/index.ts), so the unit update can rewrite them; what is not a unit is in supplement.json.
    case 'horus_heresy': {
      const [u, rest] = await Promise.all([
        import('../../data/parsed/horus_heresy_legiones_astartes/units/index'),
        import('../../data/parsed/horus_heresy_legiones_astartes/supplement.json'),
      ]);
      return { ...d(rest as Mod), faction: u.faction, slot_to_units: u.slot_to_units, units: u.units } as unknown as FactionData;
    }

    case 'legio_titanicus': {
      const [u, rest] = await Promise.all([
        import('../../data/parsed/horus_heresy_forces_of_the_machine_god/units/index'),
        import('../../data/parsed/horus_heresy_forces_of_the_machine_god/supplement.json'),
      ]);
      return { ...d(rest as Mod), faction: u.faction, slot_to_units: u.slot_to_units, units: u.units } as unknown as FactionData;
    }

    // Alpha faction (admins and Servitors only, see factionCatalog.alpha): the loyal book of the Horus Heresy project, built from the Google book
    // by scratch_cx/hh_codex/build_*.cjs. Self-contained: its own units, general Armory, one Armory per Legion (opened by the Legacy) and its Archetypes / Legacies / Legion traits.
    case 'horus_heresy_loyal': {
      const [u, g, arch, discs, prayers, l0, l1, l2, l3, l4, l5, l6, l7, l8, l9, l10, l11, l12, l13, l14, l15, l16, l17, l18] = await Promise.all([
        import('../../data/parsed/horus_heresy_loyal/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/horus_heresy_loyal/armory/general.json'),
        import('../../data/parsed/horus_heresy_loyal/archetypes.json'),
        import('../../data/parsed/horus_heresy_loyal/disciplines.json'),
        import('../../data/parsed/horus_heresy_loyal/psychic/prayers.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_dark_angels.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_white_scars.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_space_wolves.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_imperial_fists.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_blood_angels.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_iron_hands.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_ultramarines.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_salamanders.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_raven_guard.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_emperors_children.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_iron_warriors.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_night_lords.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_world_eaters.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_death_guard.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_thousand_sons.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_sons_of_horus.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_word_bearers.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_alpha_legion.json'),
        import('../../data/parsed/horus_heresy_loyal/armory/legion_blackshield.json'),
      ]);
      const hh = await asm(u, g, arch, noRules, {}, { "Dark Angels": l0, "White Scars": l1, "Space Wolves": l2, "Imperial Fists": l3, "Blood Angels": l4, "Iron Hands": l5, "Ultramarines": l6, "Salamanders": l7, "Raven Guard": l8, "Emperor's Children": l9, "Iron Warriors": l10, "Night Lords": l11, "World Eaters": l12, "Death Guard": l13, "Thousand Sons": l14, "Sons of Horus": l15, "Word Bearers": l16, "Alpha Legion": l17, "Blackshields": l18 }, { disciplines: discs, prayers });
      return hh;
    }

    // Alpha faction (admins and Servitors only, see factionCatalog.alpha): the Mechanicum book of the Horus Heresy project (TeCrisis's draft), built by
    // scratch_cx/hh_codex/build_*.cjs + build_mech_extras.cjs. No Legions: units, one general Armory, its archetypes and traits, and the Cybertheurgy powers.
    case 'horus_heresy_mechanicum': {
      const [u, g, arch, discs, l0, l1, l2] = await Promise.all([
        import('../../data/parsed/horus_heresy_mechanicum/units/index').then(m => ({ default: { faction: m.faction, slot_to_units: m.slot_to_units, units: m.units } })),
        import('../../data/parsed/horus_heresy_mechanicum/armory/general.json'),
        import('../../data/parsed/horus_heresy_mechanicum/archetypes.json'),
        import('../../data/parsed/horus_heresy_mechanicum/disciplines.json'),
        import('../../data/parsed/horus_heresy_mechanicum/armory/legion_loyalist.json'),
        import('../../data/parsed/horus_heresy_mechanicum/armory/legion_traitor.json'),
        import('../../data/parsed/horus_heresy_mechanicum/armory/legion_explorator.json'),
      ]);
      // The three Legacies each open one Armory tab ("Gains access to the Loyalist / Traitor / Explorator Armory"), keyed by the Legacy's armory_key.
      return asm(u, g, arch, noRules, {}, { "Loyalist": l0, "Traitor": l1, "Explorator": l2 }, { disciplines: discs });
    }

    case 'legion_of_the_damned': {
      const [u, rest] = await Promise.all([
        import('../../data/parsed/legion_of_the_damned/units/index'),
        import('../../data/parsed/legion_of_the_damned/supplement.json'),
      ]);
      return { ...d(rest as Mod), faction: u.faction, slot_to_units: u.slot_to_units, units: u.units } as unknown as FactionData;
    }

    default:
      throw new Error('Unknown faction: ' + key);
  }
}

/**
 * Admin corrections fetched once from /api/settings and applied to every faction as it loads, so
 * a wrong point cost or stat can be fixed from the admin Source-check screen without a redeploy.
 * Fail-soft by design: if the fetch fails the app just uses the bundled data, which is what it did
 * before this existed — the builder must never depend on the network to open a faction.
 */
let overridesPromise: Promise<DataOverrides> | null = null;
function getDataOverrides(): Promise<DataOverrides> {
  if (typeof fetch !== 'function') return Promise.resolve({});
  overridesPromise ??= fetch('/api/settings', { credentials: 'include' })
    .then(r => (r.ok ? r.json() : null))
    .then(j => (j?.dataOverrides ?? {}) as DataOverrides)
    .catch(() => ({} as DataOverrides));
  return overridesPromise;
}

/** A faction exactly as bundled, WITHOUT the admin corrections: what the admin check compares them against. */
export async function loadBundledFaction(key: string): Promise<FactionData> {
  const data = await loadFaction(key);
  aliasRenamedUnits(data, key);   // an override addressed to an old unit name still reaches the renamed unit
  return data;
}

/** Drop the cached corrections so the next faction load re-reads them (used after an admin saves). */
export function refreshDataOverrides(): void { overridesPromise = null; }

/**
 * Units the codex renamed, old name → new name. A saved army stores the unit's NAME, so renaming a
 * unit orphans every list that contains it. Each old name is re-added to `units` as a
 * NON-ENUMERABLE alias for the renamed unit: a lookup by the old name still finds it, while
 * anything that walks the unit list (the pickers, the source check, the health tools) sees the unit
 * exactly once, under its new name.
 */
const UNIT_RENAMES: Record<string, Record<string, string>> = {
  chaos_space_marines: {
    'Decimator': 'Chaos Decimator',
    'Exalted Plague Champion': 'Foetid Virion',
    'Chaos Biker': 'Chaos Bikers',
  },
  orks: {
    'Cybork Slashaz': 'Cybork Slashas',
    'Deffkoptaz': 'Deffkoptas',
    'Flash Gits': 'Flash Gitz',
    'Killa Rig': 'Kill Rig',
    'Mekboy': 'Mekboyz',
    'Painboy': 'Painboyz',
  },
  genestealer_cults: { 'Abberants': 'Aberrants' },
  eldar: {
    'Corsair Voidreavers': 'Voidreavers',
    'Corsair Voidscarred': 'Voidscarred',
  },
  imperial_guard: {
    'Armoured  Sentinels': 'Armoured Sentinel',
    'Armoured Sentinels': 'Armoured Sentinel',
    'Atlas Recovery Vehicle': 'Atlas',
  },
  adeptus_mechanicus: { 'Tech Thralls': 'Tech-thralls' },
  tau_empire: {
    'Great Knarloc': 'Kroot Great Knarloc',
    'Tidewall Shieldline': 'Tidewall Shieldwall',
  },
  space_marines: { 'Fire Raptor': 'Fire Raptor Gunship' },
};

function aliasRenamedUnits(data: FactionData, factionKey: string): void {
  for (const [oldName, newName] of Object.entries(UNIT_RENAMES[factionKey] ?? {})) {
    const unit = data.units[newName];
    if (!unit || data.units[oldName]) continue;
    Object.defineProperty(data.units, oldName, { value: unit, enumerable: false, configurable: true });
  }
}

/**
 * The unit update sets `is_monster` with a case-sensitive test for "Monstrous Creature", so a sheet that writes
 * "Monstrous creature" (the Daemon Prince) came out with is_monster false and lost every Monstrous Creature rule
 * (greater Mark bonus, psyker, armory pricing). Derive it here, case-insensitively, so the sheet's spelling
 * cannot matter. Only ever turns it on: a unit the file already flags keeps its flag.
 */
function normaliseMonsterFlag(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    if (!unit.is_monster && /monstrous\s+creature/i.test(unit.unit_type ?? '')) unit.is_monster = true;
  }
}

/**
 * "Can be upgraded to a psyker for +5 points" (Inquisition, Inquisitor): the datasheet prints the psyker's rule for whoever buys it, and the unit
 * update reads that line as a flag of the unit, so an Inquisitor cast powers, and recited hymns, for free. A role the datasheet SELLS is not one it
 * has: the resolver gives it when the box is ticked (`effectivePsyker`, `effectivePriest`).
 */
function normaliseSoldRoles(data: FactionData): void {
  for (const unit of Object.values(data.units)) for (const g of unit.option_groups ?? []) {
    if (g.inline_pts == null) continue;
    if (/upgraded to a psyker/i.test(g.header)) unit.is_psyker = false;
    if (/upgraded to a priest/i.test(g.header)) unit.is_priest = false;
  }
}

/**
 * The unit update writes a sheet's keyword line "Cultist, Death Guard" as ONE keyword, so the Poxwalkers had neither "Cultist" nor
 * "Death Guard", and the Necron Lord and Cryptek ("Lord, Necron") were not Necrons for Eternal Conquerors (DemonGyro, Discord
 * 2026-11-17; 11 units). Split them here so the script's output format cannot matter, like normaliseMonsterFlag.
 */
function normaliseKeywordList(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    if (!(unit.keywords ?? []).some(k => k.includes(','))) continue;
    unit.keywords = [...new Set(unit.keywords.flatMap(k => k.split(',').map(x => x.trim()).filter(Boolean)))];
  }
}

/**
 * "Every Mek Gun must select one weapon": a mandatory pick for EACH model of the unit. The sheet script writes it as a plain
 * "one" group, so a unit of 2 guns paid and showed ONE weapon (Ork Mek Gunz, TeCrisis 2026-11-10). Marking the group per_model
 * makes the cost and the weapon count follow the unit size, as in the other "per model" groups.
 */
function normaliseEveryModelPick(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    for (const g of unit.option_groups ?? []) {
      if (!g.per_model && g.constraint?.type === 'one' && /^Every\s.+\smust select one\b/i.test(g.header ?? '')) g.per_model = true;
    }
  }
}

/**
 * "Must pick one weapon from this list" on a unit of SEVERAL models is a pick for each of them: the Field Ordnance Battery (1-4) and the Heavy
 * Ordnance Carriage (1-2) say it that way and are stored per model. The script writes the Knight Households Lancebreakers (teams of 1-4) and
 * Siegebreakers (1-2) as one pick for the whole unit (Rigzar, 2026-11-29: "per model, it is obvious"), so a list of two teams could arm only one.
 */
function normaliseMustPickPerModel(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    const total = (unit.models ?? []).reduce((s, m) => s + (m.max > 0 ? m.max : 0), 0);
    if (total < 2) continue;
    for (const g of unit.option_groups ?? []) {
      if (g.constraint?.type === 'one' && g.choices?.length && !g.per_model && /^Must pick (?:one|a) weapon from this list/i.test(g.header ?? '')) g.constraint = { ...g.constraint, type: 'every' };
    }
  }
}

/**
 * An option that gives a named rule ("Flickerfield", "Master of Sanctity", the Tyranid Biomorphs) carries that rule's text in the unit files. The
 * same text is an Armory item or a line of the datasheet, and the copy stayed on the old wording each time the sheet was reworded (96 of 270).
 * So the option only says WHICH rule it gives: the words are the Armory item's, else the datasheet's own line, else the one line every other
 * datasheet of the codex prints under that name.
 */
export function readGrantedLines(data: FactionData): void {
  const labelOf = (line: string) => /^([^:]{2,60}):\s/.exec(line)?.[1].trim().toLowerCase().replace(/\u2019/g, "'");
  const sources = (texts: [string, string][]) => {
    const by = new Map<string, Set<string>>();
    for (const [label, text] of texts) by.set(label, (by.get(label) ?? new Set()).add(text));
    return (label: string) => { const s = by.get(label); return s?.size === 1 ? [...s][0] : undefined; };
  };
  const items = Object.entries(data).filter(([k]) => k.startsWith('armory')).flatMap(([, v]) => armoriesIn(v)).flatMap(a => a.equipment ?? []);
  // The Biomorph lists print how a Biomorph is paid above the list; the Armory entry repeats it before the rule.
  const armoury = sources(items.filter(i => i.desc).map(i => [i.name.toLowerCase(), `${i.name}: ${i.desc!.replace(/^(?:Basic|Advanced|Special) Biomorph\. Point costs [^.]*\. /, '')}`]));
  const units = Object.values(data.units);
  const linesOf = (u: Unit) => (u.abilities ?? []).flatMap(l => { const k = labelOf(l); return k ? [[k, l] as [string, string]] : []; });
  const codex = sources(units.flatMap(linesOf));
  for (const u of units) {
    const own = sources(linesOf(u));
    for (const g of u.option_groups ?? []) for (const e of [g.effect, ...g.choices.map(c => c.effect)]) {
      if (!e?.grants_abilities) continue;
      e.grants_abilities = e.grants_abilities.map(line => { const k = labelOf(line); return (k && (armoury(k) ?? own(k) ?? codex(k))) || line; });
    }
  }
}

/** The armouries in one entry of the loaded codex: the armoury itself, or a table of them (one per Mark, one per Legacy). */
const armoriesIn = (v: unknown): Armory[] =>
  !v || typeof v !== 'object' ? [] : 'equipment' in v || 'weapons' in v ? [v as Armory] : Object.values(v).filter(x => x && typeof x === 'object') as Armory[];

/**
 * Who is an Advisor (Core Rules: "For each HQ selection, one copy of this unit may be taken without occupying an AOP slot") is what the datasheet's
 * ability line says today. The files carry a hand-set flag from when each sheet wrote the rule in its own words, and three units had lost it. The
 * Dark Commune still prints the sentence instead of the word.
 */
function normaliseAdvisor(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    unit.advisor = (unit.abilities ?? []).some(a => /(^|,\s*)Advisor\s*(,|\.|$)/.test(a) || /\bFor every HQ choice you may buy one .+? unit which doesn't take an Elite slot/i.test(a));
  }
}

/**
 * "Any number of models may do one of the following": the sheet script splits the alternatives into one group each, so the
 * counters ran independently and a unit of 10 could take 10 of each. The groups of one such rule share the unit size.
 * Only the Boyz use it today; detected by the wording of the two headers so a sheet fix keeps working.
 */
function linkSharedCapGroups(data: FactionData): void {
  for (const unit of Object.values(data.units)) {
    const idx: number[] = [];
    (unit.option_groups ?? []).forEach((g, i) => {
      if (g.constraint?.type === 'every' && /^Any number of models may (replace their .+ with a|be additionally equipped with a) /i.test(g.header ?? '')) idx.push(i);
    });
    if (idx.length < 2) continue;
    for (const i of idx) unit.option_groups[i].shares_cap_with = idx.filter(j => j !== i);
  }
}

/**
 * Units whose datasheet gives the Armory to a whole MODEL TYPE of a mixed unit, not to the unit or to one champion
 * ("Sslyth have access to weapons and gear from the Armory"). The unit flags cannot say it, and the sheet script does
 * not write it, so the list lives here. Faction key -> unit name -> the model names that hold the access.
 */
const ARMORY_MODEL_TYPES: Record<string, Record<string, string[]>> = {
  dark_eldar: { 'Court of the Archon': ['Sslyth'] },
};

function applyArmoryModelTypes(data: FactionData, key: string): void {
  for (const [unitName, types] of Object.entries(ARMORY_MODEL_TYPES[key] ?? {})) {
    const unit = data.units[unitName];
    if (unit && !unitHasArmoryAccess(unit)) unit.armory_model_types = types.filter(t => unit.models.some(m => m.name === t));
  }
}

/**
 * Eldar and Dark Eldar Index, "Visitors of the Black Library": "The army has access to Harlequin units. Harlequins can not be
 * the mandatory HQ selection." The own-army grant mechanism (`intrinsic_allies`, the same path as Chamber Militant's
 * Inquisition) was never switched on for them, so no Harlequin unit could be added (Ed, Discord 2026-11-17).
 */
const INTRINSIC_ALLIES: Record<string, { factions: string[]; notMandatoryHq?: string[] }> = {
  eldar: { factions: ['harlequins'], notMandatoryHq: ['harlequins'] },
  dark_eldar: { factions: ['harlequins'], notMandatoryHq: ['harlequins'] },
};
function applyIntrinsicAllies(data: FactionData, key: string): void {
  const r = INTRINSIC_ALLIES[key];
  if (!r) return;
  data.intrinsic_allies = [...new Set([...(data.intrinsic_allies ?? []), ...r.factions])];
  if (r.notMandatoryHq) data.intrinsic_allies_not_mandatory_hq = r.notMandatoryHq;
}

/**
 * A sheet may write the same weapon with another capital letter or a stray space in an option ("Big Zzappa" in the
 * choice, "Big zzappa" in the weapon row; "Shardlauncher" vs "Shardlauncher "), and the engine matches weapon names
 * exactly, so the option silently did nothing. Point the references the engine reads (what a group replaces and what a
 * choice removes) at the unit's own spelling of the weapon, ignoring case and spacing. Nothing that is DRAWN changes: the
 * weapon rows and the choice names keep the sheet's spelling.
 */
const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** Every reference the normaliser had to correct, per loaded faction, so the sheet check can tell the author (the data itself is already fixed). */
const weaponReferenceFixes = new WeakMap<FactionData, Array<{ unit: string; written: string; weaponRow: string }>>();
export const weaponReferenceCorrections = (data: FactionData) => weaponReferenceFixes.get(data) ?? [];
function normaliseWeaponReferences(data: FactionData): void {
  const fixes: Array<{ unit: string; written: string; weaponRow: string }> = [];
  weaponReferenceFixes.set(data, fixes);
  for (const unit of Object.values(data.units)) {
    for (const w of unit.weapons ?? []) {
      // "Zephyrglaive        ", "Kin’s wrath warhead" and "Astartes chainswordᴳ": spaces after the name, the curly apostrophe where the options type the
      // straight one, or the mark of the Armory row (which armour may buy it) copied onto a datasheet whose own loadout line writes the plain name.
      // Left in, no option finds the weapon it swaps or sells, and the weapon is on the model for free.
      const plain = w.name.trim().replace(/\s+/g, ' ').replace(/[‘’]/g, "'"), bare = plain.replace(/\s*[ᵀᴳ]+$/, '');
      const name = bare !== plain && nameKey(unit.equipped_with ?? '').includes(nameKey(bare)) ? bare : plain;
      if (name !== w.name) { fixes.push({ unit: unit.name, written: w.name, weaponRow: name }); w.name = name; }
    }
    const byKey = new Map<string, string>();
    for (const w of unit.weapons ?? []) byKey.set(nameKey(w.name), w.name);
    if (byKey.size === 0) continue;
    const own = new Set(byKey.values());
    const fix = (n: string) => {
      if (own.has(n)) return n;
      const hit = byKey.get(nameKey(n));
      if (hit && hit !== n) fixes.push({ unit: unit.name, written: n, weaponRow: hit });
      return hit ?? n;
    };
    for (const g of unit.option_groups ?? []) {
      if (g.replaces) g.replaces = g.replaces.map(fix);
      for (const c of g.choices ?? []) {
        if (c.effect?.removes_weapons) c.effect.removes_weapons = c.effect.removes_weapons.map(fix);
      }
    }
  }
}

/** Every ability list the loader had to correct, for the sheet check (the data itself is already right). */
const abilityListFixes = new WeakMap<FactionData, Array<{ where: string; written: string; read: string }>>();
export const abilityListCorrections = (data: FactionData) => abilityListFixes.get(data) ?? [];
/**
 * Weapon ability lists are typed by hand in the sheets. Every weapon row (datasheets, Armory, weapons an option grants) goes through
 * normaliseAbilityList, so the rule that reads "AT(4)" or "Ammo(1)" finds it even when the sheet forgot the comma before it.
 */
function normaliseWeaponAbilities(data: FactionData): void {
  // A footnote of the weapon table ("ˣ = Experimental weapons are unique") is not a weapon; a cell left out reads as "-". A row without its
  // range or type used to crash whatever improved it.
  for (const u of Object.values(data.units)) {
    if (!u.weapons?.length) continue;
    u.weapons = u.weapons.filter(w => w.range !== undefined || w.type !== undefined || w.s !== undefined);
    for (const w of u.weapons) for (const k of ['range', 'type', 's', 'ap', 'd', 'abilities'] as const) w[k] ??= '-';
  }
  const fixes: Array<{ where: string; written: string; read: string }> = [];
  abilityListFixes.set(data, fixes);
  const seen = new Set<object>();
  const walk = (o: unknown, owner: string): void => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) { for (const x of o) walk(x, owner); return; }
    const r = o as Record<string, unknown>;
    if (typeof r.abilities === 'string' && ('ap' in r || 'range' in r)) {
      const read = normaliseAbilityList(r.abilities);
      if (read !== r.abilities) {
        fixes.push({ where: [owner, r.name].filter(Boolean).join(' / '), written: r.abilities, read });
        r.abilities = read;
      }
    }
    const next = typeof r.unit_type === 'string' && typeof r.name === 'string' ? r.name : owner;
    for (const v of Object.values(r)) if (v && typeof v === 'object') walk(v, next);
  };
  walk(data, '');
}

/** Public loader map - used by App.tsx for both primary and allied faction loading. */
export const FACTION_LOADERS: Record<string, () => Promise<FactionData>> = Object.fromEntries(
  ['chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus',
   'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'imperial_navy', 'assassins', 'tau_empire',
   'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins', 'leagues_of_votann',
   'tyranids', 'horus_heresy', 'legio_titanicus', 'legion_of_the_damned', 'horus_heresy_loyal', 'horus_heresy_mechanicum', 'knight_households'].map(k => [k, async () => {
     const data = await loadFaction(k);
     aliasRenamedUnits(data, k);
     normaliseMonsterFlag(data);
     normaliseSoldRoles(data);
     normaliseAdvisor(data);
     readGrantedLines(data);
     normaliseKeywordList(data);
     normaliseWeaponReferences(data);
     normaliseEveryModelPick(data);
     normaliseMustPickPerModel(data);
     linkSharedCapGroups(data);
     applyArmoryModelTypes(data, k);
     applyArmoryColumns(data, k);
     readArmour(data);
     applyTextGates(data);
     openToNamedBuyers(data);
     applyModelRatios(data);
     applyIntrinsicAllies(data, k);
     if (k === 'knight_households') applyKnightHouseholdRules(data);
     // The supplements are not regenerated from a sheet by the unit update, so their corrections still apply.
     applyDataOverrides(data, (await getDataOverrides())[k], !['horus_heresy', 'legio_titanicus', 'legion_of_the_damned', 'escalation', 'horus_heresy_loyal', 'horus_heresy_mechanicum', 'knight_households'].includes(k));
     addSoldWeaponProfiles(data);
     normaliseWeaponAbilities(data);
     return data;
   }])
);
