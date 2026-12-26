# Rules-model digest — Chaos Space Marines

> Per-faction digest of rules + keyword model, validated against canonical files.
> Fase 1 of the CSM .ods×.ods audit (2026-06-12). Covers Army Customisation, Animosity of the
> Gods, and all 10 armory sheets (General + 4 Marks + 5 Legions). Unit-by-unit audit (62
> datasheets) is a separate, later pass.

---

## Faction: Chaos Space Marines

**Sources read to build this digest:**
- `Informacion/Chaos Space Marines ENG.ods` — sheets: "Army Customisation", "Animosity of the
  Gods", "Armory", "Armory of Khorne/Nurgle/Slaanesh/Tzeentch", "Alpha Legion/Black
  Legion/Iron Warriors/Night Lords/Word Bearers Armory" (2026-06-12)
- `data/parsed/chaos_space_marines/archetypes.json`, `animosity.json`,
  `armory/{general,mark_*,legion_*}.json`
- `src/engine/codex_csm/traits.ts`, `src/engine/validators.ts`

### 1. Keyword vocabulary

- **Armour types:** Terminator (ᵀ glyph — gates the general Armory + 4 Mark Armories + 5 Legion
  Armories, all marked `armour_compat: ["Terminator"]`); Cataphractii (Nurgle-only, granted by
  "Cataphractii armor" equipment item, `armourKeyword: "Cataphractii"`, gates "Manreaper" and
  "Twin plague spewer" via `requires_keywords`).
- **Marks / sub-factions:** Undivided/Without, Khorne, Nurgle, Slaanesh, Tzeentch — drive
  Animosity of the Gods compatibility (5x5 matrix in `animosity.json`) and unlock the
  corresponding Mark Armory. A unit's `locked_mark` (if any) is fixed; otherwise a Mark can be
  purchased.
- **Unit types (additive, per Jump Pack Infantry precedent):** Bike, Jetbike, Jump Pack
  Infantry, Monstrous Infantry — all granted by armory equipment items via
  `effect.adds_unit_types` + matching `effect.stat_mod`/`grants_abilities`.
- **Legion keywords:** Alpha Legion / Black Legion / Iron Warriors / Night Lords / Red Corsairs /
  Word Bearers — granted via the 6 Legacies (`armory_key` unlocks that Legion's dedicated Armory
  sheet). Red Corsairs added in codex **1.03** (2026-08-11).
- **Other:** Cultist, Daemon, Priest (gates "Demagogue", Dark Apostle-only), Lieutenant (gates
  "Cursed blade"), Sorcerer (gates "Familiar"), Warpsmith (gates Iron Warriors melee weapons).

### 2. Wargear gating

| Item / group | Requires keyword | Excludes keyword | Notes |
|---|---|---|---|
| General Armory ᵀ items | — | non-Terminator models can't take | `armour_compat: ["Terminator"]` |
| Mark Armory (Khorne/Nurgle/Slaanesh/Tzeentch) | matching Mark | — | unlocked when Mark purchased/locked |
| Manreaper, Twin plague spewer | Cataphractii (Nurgle armory) | — | `requires_keywords` |
| Legion Armory (6x) | matching Legacy selected | — | `armory_key` on legacy |
| Demagogue | Priest | — | Dark Apostles only |
| Cursed blade | Lieutenant | — | |
| Familiar | Sorcerer | — | |
| Axe of the Forgemaster / Nest of Mechaserpents | Warpsmith | — | Iron Warriors armory |
| Chaos Space Marine bike / Steed of Slaanesh / Juggernaut of Khorne / Disc of Tzeentch | Infantry | — | mount upgrades, all `requires_keywords: ["Infantry"]` |

### 3. Points model

- Weapons/equipment: `p_unit` (regular models) vs `p_char` (Character models) — standard split,
  `null` = not purchasable for that model class, `-` in sheet.
- Veteran abilities (Counter-attack, Favoured enemy, Furious charge, Infiltrator, Outflank, Tank
  hunter, Terrain expert, Vanguard): `p_unit` (per model) + `p_veh` (per Wound/Hull point for
  Monstrous Creatures & Vehicles); Infiltrator/Vanguard have no `p_veh` (not applicable to
  vehicles).
- Vehicle upgrades (Additional armor, Blasphemous Rune, etc.): `p_unit` only, `category:
  'vehicle'`.
- Daemon weapons: `p_char` only (Daemon weapon/Greater Daemon weapon equipment items cost 0 —
  the cost is in the daemon-weapon ability itself).

### 4. Army rules / marks / special rules

- **Animosity of the Gods**: the army's most expensive HQ's Mark determines which other
  marks/units may join it (5x5 matrix, `animosity.json`). Suspended army-wide while Black
  Crusade is active.
- **Black Crusade** (trait): one designated HQ ("Black Crusade champion") bears all 4 Chaos god
  marks simultaneously; champion must not have `locked_mark`. Validated in `validators.ts`
  (exactly 1 champion required, Animosity skipped while active).
- **Marks count as veteran abilities** for all units (per `rules_csm_army.md`).
- Favored units / Summoning — see existing engine docs, not re-audited this pass.

### 5. Archetypes / Legacies / Traits

- 13 Archetypes, 6 Legacies (Arch Traitor→Word Bearers Armory, Hydra→Alpha Legion Armory, Iron
  Lord→Iron Warriors Armory, Night Haunter→Night Lords Armory, **Tyrant→Red Corsairs Armory**,
  Warmaster→Black Legion Armory), 17 Traits. Selection limits: 0-1 Archetype, 0-1 Legacy, 0-2 Traits (some traits via
  `enables_second_legacy`). All names confirmed 1:1 against the .ods "Army Customisation" sheet.

### 6. Findings this pass (all fixed v0.61, build ✓, local NOT pushed)

- **Malicious Volley** (trait): now correctly excludes "Heavy" weapons from Deflagrate(5+)
  (`resolver.ts` weapon-ability matcher).
- **Chaos Space Marine bike**: `effect` now includes `stat_mod` M+6/T+1/W+1 and free Combi-bolter grant via `effect.grants_weapons: ["Combi-bolter"]` (resolved v0.67, `ki-csm-bike-combibolter-grant-unmodelled-01`).
- **Daemonic stature**: `effect` now grants Deep Strike ability (was missing).
- **Juggernaut of Khorne**: `effect` now includes `stat_mod` M+6/T+1/W+2/A+1 (was missing).
- **Steed of Slaanesh**: `effect` now includes `stat_mod` M+6/T+1/W+1/A+1 (was missing).
- **Disc of Tzeentch**: `effect` now includes `stat_mod` M+6/W+1/A+1 (was missing); also fixed
  `adds_unit_types` from "Jet Bike" → "Jetbike" (matches own `desc` and Custodes-confirmed
  canonical spelling).

All 23 general-armory weapons, all general/Mark/Legion equipment, daemon weapons, veteran
abilities, and vehicle upgrades cross-checked 1:1 against the .ods — no further discrepancies
found in the Armory sections.

### 7. Open / next

- Unit-by-unit audit of all 62 CSM datasheets — not started, multi-session.
- Index "Army specific Rules" (Animosity, Favored Units, Mark of Chaos Undivided, the 4 Mark
  grants, Summoning) cross-checked against the engine — all correctly implemented
  (`resolver.ts`, `special-abilities.ts`, `validators.ts`). One real bug found: Favored Units'
  +1 Attack was being applied to units with no squad leader (no armory/champion armory access,
  e.g. Poxwalkers) — fixed v0.62 (gate added in `codex_csm/resolver.ts`).
- "Disciplines of Chaos" (6 disciplines incl. Cult Powers) — matches `psychic/disciplines.json`
  1:1, no fixes needed. "General psychic disciplines" sheet is just a hyperlink, no content to
  audit.
- Daemonkin tables (4 gods) — Khorne/Slaanesh/Nurgle matched the old `psychic/daemonkin.json` (removed 2026-12-26: the tables are read from the sheet, `ARCHETYPE_TABLES`); Tzeentch
  "Cabbalistic Rituals" had 2 missing + 2 mis-mapped effects, fixed v0.62. Added missing
  Khorne/Slaanesh description paragraphs (Nurgle's was already present).
- Infernal Pacts (6) and Prayers to the Dark Gods (10, incl. "Lower prayers") — match
  `psychic/pacts.json` / `psychic/prayers.json` 1:1, no fixes needed.
- `ki-csm-poxwalkers-slavesofdarkness-text-01` — **FIXED** (closed in known-issues.ts).

**"Lo demás" complete** — all non-unit CSM sheets audited. Next: unit-by-unit audit of the 62
datasheets.

---

## Codex 1.03 (2026-08-11) — full .ods×.ods delta

Diffed 1.02 vs 1.03 cell by cell across all sheets (87 → 88). Everything that changed:

1. **NEW SHEET "Red Corsairs Armory"** — 10 equipment items, every one ᵀ (Terminator-legal),
   no weapons and no vehicle upgrades. Wired as `armory/legion_red_corsairs.json`.
2. **NEW Legacy "Legacy of the Tyrant"** → `armory_key: "Red Corsairs"`.
3. **Legacy restriction re-worded** on Hydra / Iron Lord / Night Haunter (and the new Tyrant):
   *"Can only select **Chaos Space Marine** units with no Mark or the Mark of Chaos Undivided"*
   plus a new line *"Can select any Chaos Daemons units."* — the old text read as if the Mark
   restriction bound a Daemon ally too. Arch Traitor and Warmaster never carried it.
4. **Curze's Orb** (Night Lords Armory): *model* → **army** may re-roll one die per activation;
   5 → **10** pts.

Nothing else moved: no unit, stat, points or weapon change anywhere in the other 85 sheets.

### Reaver Lord — the one thing NOT modelled

*"Select a single item from any Space Marine or Chaos Space Marine Armory for the stated cost.
Requirements like 'Only for psykers' must be met. Unique."* No other item in the game prices
itself off a different item in a different faction's armoury. Ships as a selectable "Special"
cost contributing 0, same convention as the weapon-priced items; the cross-armoury picker is
open work (see known-issues `ki-csm-reaver-lord-cross-armory-01`).

**Sheet note for Dominic:** Trophy taker spells the ability "Terrífying"; stored as
"Terrifying" to match the glossary.
