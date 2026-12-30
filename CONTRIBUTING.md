# Contributing to Custom 40k Builder

**Read this in another language:** [Deutsch](CONTRIBUTING.de.md) · [Español](CONTRIBUTING.es.md) · [Русский](CONTRIBUTING.ru.md) · [日本語](CONTRIBUTING.ja.md)

Thanks for helping improve the builder. This guide covers everything you need to contribute, whether it's a data correction, a translation fix, new artwork, a bug fix, or a new feature.

---

## Table of contents

1. [Quick start](#quick-start)
2. [Reporting issues](#reporting-issues)
3. [Data corrections (no coding required)](#data-corrections-no-coding-required)
4. [Translations](#translations)
5. [Art contributions](#art-contributions)
6. [Code contributions](#code-contributions)
7. [Pull request checklist](#pull-request-checklist)

---

## Quick start

```bash
git clone https://github.com/Rigzar/custom40k-builder.git
cd custom40k-builder
npm install
npm run build   # must pass with zero errors
```

> **`scripts/` is git-ignored** — it holds the maintainer's dev tools. A small set is tracked on purpose (`git add -f scripts/<name>`): the guards (`check_*.ts` / `.cjs`), the sheet tools (`fetch_codex.cjs`, `unit_sync.cjs`, `check_unit_update.cjs`, `sync_codex_versions.cjs`, `convert_*.cjs`) and a few tests (`_gitfinda_test.mjs`, `_gitfinda_time_test.ts`, `_headers_test.ts`, `_ja_names_test.ts`, `_tts_*.ts`). Other scripts named in this guide are maintainer-local: ask in an issue if you need one. Run TypeScript scripts with `npx tsx scripts/<name>.ts`.

> **Do not run `npm run dev`** while making changes — use `npm run build` to verify correctness. Preview the app by opening `dist/index.html` after building, or open the live app at https://custom40k-builder.vercel.app.

---

## Reporting issues

Use GitHub Issues. Choose the right template:

- **Bug report** — something in the app behaves incorrectly (wrong points, option not showing, crash)
- **Data correction** — a unit's stats, weapons, options, or points don't match the rules

When filing an issue, always include:
- Faction name and unit name
- What you expected vs. what you got
- If it's a data issue: the page / section in the rules you're referencing

---

## Data corrections (no coding required)

This is the highest-impact way to contribute. Each faction lives in its own folder:

```
data/parsed/<faction>/
  units/              <- one pure .json per unit (every faction)
    troops/
      traitor_guard.json  <- a single unit: JSON only, no import/export
    hq/  elites/  ...      <- one folder per slot
    index.ts           <- the ONLY .ts: imports every .json, exports faction, slot_to_units, units
  unit-notes.md       <- (some factions) the old header comments, which JSON cannot hold
  armory/
    general.json      <- general armory (all models)
    mark_khorne.json  <- mark-specific armory (Chaos factions)
    legion_*.json     <- chapter / legacy armory (one per legacy)
  archetypes.json     <- archetypes, legacies, traits
  animosity.json      <- marks animosity/allied matrix (only factions with marks: CSM, CD)
  psychic/            <- disciplines, prayers, daemonkin
```

The two Horus Heresy supplements and the Legion of the Damned supplement follow the same layout in `data/parsed/horus_heresy_legiones_astartes/`,
`data/parsed/horus_heresy_forces_of_the_machine_god/` and `data/parsed/legion_of_the_damned/` (plus a `supplement.json` for the Armory and the
non-unit parts). **The app's faction keys do not always equal the folder names** (`horus_heresy`,
`legio_titanicus`): `src/data/loaders.ts` is the one place that maps them.

> **Every faction uses the same layout: pure JSON.** Each unit is a `.json` file with no `import` and no `export`,
> and the folder has exactly ONE `.ts`, `units/index.ts`, which imports them all. The reason is tooling: the
> codex author's collaborator updates data automatically from the sheets, and can only do that to a file that is
> 100% JSON. To edit a unit, open its `.json`. JSON has no comments, so the header notes the old `.ts` files
> carried now live in `data/parsed/<faction>/unit-notes.md` (Tyranids: `units/NOTES.md`). To ADD a unit you need
> TWO things: its `.json`, and one `import` plus one `units` entry in `units/index.ts` (and its name under the
> right slot in `slot_to_units`). `node scripts/convert_units_to_json.cjs <faction>` converts a faction that is
> still in the old format (dry run by default; `--lenient --write`, run under `npx tsx`, also loads files that
> are not literal JSON). Do not run the converter or the update scripts on your own data without asking.
>
> `node scripts/unit_sync.cjs "Codex/<faction>.ods" <faction>` compares a refreshed sheet with the unit files and prints every difference in points, stats and weapons (`--write` applies them, `--equipped` also rewrites the "equipped with" sentence when every item in it is a known weapon). It never touches option groups or ability texts: those need a human to wire them.

### Who owns which field — and what to do when the sheet is wrong

Unit files are **not all hand-written**. The author's Google Sheets are the source of truth for the
facts on a datasheet, and `UnwiseGetData/update_units.py` (see *Unit auto-update* at the end) rewrites
them. The split:

| Written by the sheet update (do **not** edit by hand) | Written by people (edit freely) |
|---|---|
| `name`, `models` (stats, points, min/max), `variant_models`, `min_cost`, `default_size`, `equipped_with`, `weapons`, `abilities`, `unit_type`, `is_monster`, `keywords` | `option_groups`, the flags `has_armory_access` / `champion_has_armory` / `is_character` / `is_psyker` / `advisor`, `armory/`, `archetypes.json`, `psychic/`, engine rules |

**If a sheet-owned value is wrong, the SHEET is wrong: tell the author, do not patch the JSON.** A
hand edit is overwritten by the next unit update, and a workaround in the engine hides a mistake the
author would fix in one cell. Say exactly which tab and row (*"Tau Hammerhead: the Railgun header has
no `*`"*), and send it in the issue or on Discord. Examples of what to report: a weapon header without
its `*` (the modes do not link), a name spelled two ways on one tab (`Servoarm` / `Servo arm`), a swap
option naming a weapon the unit's WEAPON table does not define, a table cell holding text that belongs
in another column. The **data guards** (`check_*.ts`) are for *our* code and *our* fields; do not teach
one to accept a sheet slip.

Admin "data overrides" (Inquisitor panel) of kind points, stat or weapon are ignored for the 19 factions the
script writes (`applyDataOverrides(data, list, sheetOwned)`): the sheet wins there. They still apply to the
Horus Heresy supplements, Legio Titanicus and Escalation.

### Adding a NEW unit

A unit is only real when it appears in **two** places. A name that is in only one of them is unreachable.

1. **`data/parsed/<faction>/units/<slot>/<unit>.json`** — the datasheet itself.
2. **`data/parsed/<faction>/units/index.ts`** — **TWO** entries, and this is the step that gets missed:
   - an `import dactylis from './heavy_support/dactylis.json';` line and, in the `units` map: `"Dactylis": dactylis as Unit,`
   - in `slot_to_units`, under the right slot: `"Dactylis",`

**A name in `slot_to_units` with no entry in the `units` map shows up in the catalogue and resolves
to nothing.** An Ork Lord of War sat unreachable that way for months.

**The name must match EXACTLY in all of them**, capitals included — the unit's own `"name"`, each
model row's `"name"`, the `units` map key and the `slot_to_units` entry. Everything in the engine
looks a unit up by that string, so one capital letter makes it a different unit.

**Read the stat row against its column headings.** The sheet runs
`No. | NAME | M | WS | BS | S | T | W | I | A | LD | SV | POINTS`, and `T W I A LD` run together:
the Dactylis went in with its Wounds and Leadership swapped. `No.` is the squad size, so `1-2`
means `min: 1, max: 2`.

**A weapon marked `*` on the sheet has profiles underneath it**, and each is its own entry named
`"<Weapon> - <Profile>"`. Copy one profile at a time, straight across that row, and never copy one
profile's ability list onto another — two profiles arrived with a neighbour's abilities and so were
missing their `AT(2)` entirely. An ability with an unclosed bracket (`Suppression(3`) resolves to
nothing at all, because lookup is by exact text.

**Do not copy "may select any number of Basic and Advanced Biomorphs (see Armory)"** or any
equivalent line into the unit's options. Those live in the faction's armoury and the app adds them.
Only options the datasheet itself names, with their own prices, belong in `option_groups`.

**Checking it without Node:** read your file next to the sheet field by field, then open the PR's
"Files changed" tab and confirm all three files above are there. If `units/index.ts` is not in the
list, the unit is not connected. Say so in the PR if you would like it run through the codex
comparison before merging — that tool prints one line per field that disagrees with the sheet.



### Workflow

1. Navigate to `data/parsed/<faction>/units/<slot>/` and open the relevant `.json` file.
2. The object uses the field names in the table below. JSON has no comments: if a unit needs a note, put it in `unit-notes.md` next to `units/`.
3. Compare each field against your copy of the rules.
4. Fix what's wrong, then run `npm run build` to confirm the JSON is valid and the app still compiles.
5. Open a Pull Request.

### Fields to check per unit

Fields from the sheet-owned column above are shown here so you know what to look for when you review a
sheet; report differences, do not edit them. `option_groups`, the flags, `armory/` and `archetypes.json`
are yours to fix.

| Field | What to check |
|---|---|
| `models[].points` | Points cost per model |
| `models[].min` / `models[].max` | Minimum and maximum model count |
| `models[].stats` | M / WS / BS / S / T / W / A / Ld / Save |
| `weapons[]` | All weapon profiles present; correct S / AP / D / Abilities |
| `option_groups[]` | Header text matches rules; all choices listed; correct points costs |
| `option_groups[].per_model` | Set `true` when the header says "for +X points **per model**" or "the entire squad may receive one of the following... **per model**" — applies to both inline options (`inline_pts`) and regular `choices[]` groups; without it the cost is charged once for the whole unit instead of scaling with squad size |
| `option_groups[].replaces` | List the exact weapon name(s) being removed by this swap. Required on any group meant to drop the old weapon from the weapon table — without it, the old AND new weapon both show. For a multi-profile weapon (e.g. "Taser lance - Charge" / "Taser lance - Melee"), list every profile name, not the shared prefix — matching is exact-name, not stripped. **Gotcha**: a choice name that happens to exactly equal an unconditionally-shown base weapon's name will hide that weapon by default — never give a purely-additive choice (granting MORE of a weapon already in `equipped_with`) the exact same name as that base weapon. |
| `option_groups[].choices[].name` (quantity-prefixed) | **Never** name a choice "two X" / "2 X" / "four X" etc. — the weapon-table gating matches a choice's name against the weapon's own name exactly, so a quantity prefix never matches and the weapon shows unconditionally even when unpurchased. Rename the choice to the bare singular weapon name (the header text already conveys "both"/"two"/etc.); price is unaffected. |
| `is_character` / `is_vehicle` / `is_psyker` | Unit classification flags |
| `champion_has_armory` | True only if the champion (sergeant-equivalent) can access the armory independently |
| `advisor` | True only for units that are advisors (e.g., Commissar) |
| `abilities[]` | Ability text present and correct |
| `unit_type` | Must use the canonical spelling from Core Rules: `Infantry`, `Bike`, `Character Model`, `Jet Bike`, `Jump Pack Infantry`, `Monstrous Creature`, `Monstrous Infantry`, `Walker`, `Flyer`, `Vehicle` |

### Constraint types for `option_groups`

| `constraint.type` | Meaning |
|---|---|
| `one` | Pick 0 or 1 from the list (most common) |
| `every` | Every model picks independently — cost is per model |
| `per_n` | M picks per N models (`constraint.per_n` specifies N, `constraint.count_per_n` specifies M — e.g. "for every 3 models, 1 may swap" is `per_n:3, count_per_n:1`) |
| `fixed_max` | Up to N picks total (`constraint.max` specifies N) |
| `fixed_max` + `reduced_when_selected` | The cap drops to a lower `max` once another group (`if_group`, by index) has a selection — e.g. Warbuggy: 3 small guns, but 1 if a big gun is taken |
| `per_n` on a group with no choices and `inline_pts` | A counted tick-box: a stepper up to the number of N-model blocks, priced per count — e.g. one Vox per Heavy Weapons Team |
| `mark` | Mark of Chaos selection |
| `veteran` | Veteran ability slot |
| `unique_upgrade` | Unit-level unique restriction |

Three flags on the group itself, not constraint types: `per_model: true` (the cost scales with the squad; example: Mek Gunz) and `shares_cap_with: [n]` (the groups of one sheet rule share the unit size; example: the two Shoota groups of the Boyz) and
`independent_choices: true` (every choice has its own cap instead of sharing one pool — the Tyranid
biomorph lists, where the old shared `max: 16` was the NUMBER OF OPTIONS, not a rule).
`variant_link` ties a group to a promotion in `variant_models` (Spanna, Overlord, Veteran Sergeant);
`applies_to_model` scopes a swap to one model row. **New choices go on the END of a list**: a saved army
stores the choice INDEX, so reordering silently moves people's selections.

### Adding a weapon, an armoury item, an archetype, a trait or a legacy

**The one thing to understand first: writing a rule down does not make it do anything.** Most of
these live in TWO places — the DATA, which makes it appear and be priced, and the ENGINE, which
makes it act. A sweep of every faction rule we had written down found 56 that nothing in the app
ever looked at. Many were table-only and correctly prose, but four were real bugs: a relic that
granted nothing, a ward save 13 datasheets never got, an army-wide upgrade that was free, and a
condition that was decoration.

`node scripts/audit_faction_rule_coverage.cjs <faction>` lists the rules the engine cannot act on.

**A weapon on a datasheet** goes in that unit's `weapons[]`. If the sheet marks it `*`, each profile
is its own entry named `"<Weapon> - <Profile>"`. If an option REPLACES a weapon, the option group
needs `replaces` listing the exact weapon name(s), every profile spelled out — without it both the
old and the new weapon show. Never put a quantity in a choice name ("two Flamers"): gating matches
the choice name against the weapon name exactly, so the weapon then shows whether or not it was
bought.

**An armoury item** goes in `armory/general.json` (or `mark_*.json` / `legion_*.json`). Copy the
price columns as the sheet has them — they are NORMAL / CHARACTER MODELS / MONSTROUS CREATURES &
VEHICLES, and the third is for Monstrous **Creatures** and vehicles, not Monstrous Infantry. Copy
the description verbatim: the engine reads it. `Unique` with a capital U means once per army;
"can be taken multiple times" and "every enhancement is unique per army" are both read from that
text. An item whose text quotes an ability in double quotes grants that ability automatically —
which is why the wording matters more than it looks.

**An archetype** is an entry in `archetypes.json` AND a rule in
`src/engine/archetypes/index.ts` (`ARCHETYPE_RULES`). The JSON alone makes it selectable and does
nothing else. Its `notes` are shown to the player and grant nothing; anything that must actually
happen — a slot remap, a cap, a granted ability — is a field on the rule object. Three Inquisition
archetypes still resolve to no rule at all, so the app offers them and they do nothing.

**A trait** is an entry in `archetypes.json` AND effects in that faction's `traits.ts`
(`TRAIT_EFFECTS`). Its three price columns match the armoury's, and a `*` means the cost is per
Wound or Hull point. Each effect carries `applies_to` — `all`, `creature`, `vehicle`, `character`,
`infantry`, `monster` or `psyker` — and that scope decides who gets it. A trait with no entry in
`TRAIT_EFFECTS` is selectable, costs points and changes nothing.

**A legacy** is an entry in `archetypes.json` whose `armory_key` **must match** the key used for
that faction in `src/data/loaders.ts`; if they diverge the armoury tab never appears. Where a
faction keeps all its legacy relics in one file, each relic's own text carries its restriction
("Alaitoc only.", "Ymyr Conglomerate only.") and the gate is derived from the legacy's own
description — so both sentences have to be copied exactly as written.

**A whole faction** is not a data drop: it needs its folder, a loader entry in
`src/data/loaders.ts`, and a row and column in the allied matrix in `src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`).
Open an issue before starting one.

### Armory file structure

`armory/general.json` holds weapons, equipment and daemon weapons available to all eligible models. Mark-specific armories (`armory/mark_khorne.json`, etc.) and chapter/legacy armories (`armory/legion_*.json`) follow the same structure:

```json
{
  "name": "Armory Name",
  "weapons": [...],
  "equipment": [...],
  "daemon_weapons": []
}
```

The `armory_key` field in each `archetypes.json` legacy entry **must match** the key used in `src/data/loaders.ts` for that faction's `armory_legions` object — if they diverge, the legacy armory tab will not appear. See `ki-legacy-armory-link-01` for the history.

---

## Translations

> **Russian (RU) and Japanese (JA) joined in October 2026.** The app and the wiki now have five languages: EN, DE, ES, RU, JA.
> - **UI labels:** `src/i18n/ru.json` and `src/i18n/ja.json` hold every key of the English table (same key names, same `{placeholders}`); `src/i18n/index.ts` loads them. Edit the JSON, run `npm run build`.
> - **Glossary descriptions (special rules / weapon abilities):** `src/data/ruleDescriptions.ru.json` and `.ja.json`, keyed by the rule key. Rule *names* stay English on purpose — they are the keywords printed on every datasheet.
> - **Banner, cheat sheets, supplement cards, changelog modal, messages:** each has its own per-language table in its component; add the `ru`/`ja` block next to `es`.
> - **Wiki:** `wiki/src/lib/i18n-builtin.ts` (UI + home page) per language; `npm run build` in `wiki/` builds every language into one `dist/` (English at the root, the others under `/de`, `/es`, `/ru`, `/ja`). The long Core Rules and Missions pages are translated block by block from the built English HTML (`wiki/scripts/extract-page-strings.mjs` → `wiki/src/data/page-strings/`, translations in `wiki/src/data/page-translations/<lang>.json`); after editing those English pages, re-run the extractor and add the new strings. Datasheet ability texts live in `src/data/abilityTexts.<lang>.json` (keyed by `abilityKey`), and the latest changelog entries in `src/data/changelog.i18n.json`.
> - The Inquisitor admin panel stays English; its translation editor covers all four non-English languages.

The app supports five languages: **English (EN)**, **German (DE)**, **Spanish (ES)**, **Russian (RU)** and **Japanese (JA)**. EN, DE and ES live inside `src/i18n/index.ts`; RU and JA live in `src/i18n/ru.json` and `ja.json` (see the note above). There are several separate places where translatable text lives — read the sections below before starting.

### 1. UI strings — `src/i18n/index.ts`

All interface labels, button text, and section headings live here. In `index.ts` the table is one object per language (`en`, `de`, `es`), each with the same keys:

```ts
// en: { ... appTitle: 'Custom 40k Army Builder', ... }
// de: { ... appTitle: 'Custom 40k Armeeliste', ... }
// es: { ... appTitle: 'Creador de Ejércitos Custom 40k', ... }
```
RU and JA are flat JSON files with the same key names. A key missing from a language falls back to English; a **new key must be added to the `TranslationKey` union in `index.ts` and to all five tables**.

**How to find untranslated UI strings:**
Search the file (and `ru.json` / `ja.json`) for entries where the value is identical to the English one — those are machine-translated or missing. Native-speaker corrections are always welcome.

**Adding or fixing a UI translation:**
1. Open `src/i18n/index.ts`.
2. Find the string (search for the English text).
3. Edit the `de` / `es` value (or the line in `ru.json` / `ja.json`).
4. Run `npm run build` — the file is TypeScript, so a typo will cause a build error.
5. Open a Pull Request. You do not need to fix every string — partial improvements are welcome.

> **German terminology:** use official Games Workshop German terminology, not literal translations. Slot names follow GW convention: `Standard` (Troops), `Elite` (Elites), `Sturm` (Fast Attack), `Unterstützung` (Heavy Support). Stat abbreviations: `Reichw.` (Range), `DS` (AP), `SW` (Damage). Armory is `Rüstkammer`.

### 2. Rule descriptions — changelog, known issues, and engine files

Rule text in the engine (trait descriptions, archetype notes, ability descriptions) is currently in **English only**. These are stored as plain strings in TypeScript engine files and in `src/data/changelog.ts` / `src/data/known-issues.ts`.

**How the canonical comment pattern helps translators:**
Each engine file (archetypes, traits, legacies) has the original rule text as a comment directly above the code that implements it, for example:

```ts
// SOURCE: CSM Army Customisation — Traits
// Blood Feud: If the unit uses a Charge order or gets charged by an enemy
// unit, it gains +1 to melee hit rolls until the end of the current battle
// round. COST: 5 normal · 0 character · 5 monster/vehicle
'Blood Feud': [
  { type: 'unit_ability', name: 'Blood Feud', desc: '...', applies_to: 'all' },
],
```

The comment gives you the exact English source text so you know precisely what `desc` should say in German or Spanish. You do not need to open the original HTML source files.

**To translate a rule description — making a field multi-language:**

Rule `desc` fields are currently plain English strings. To make one multi-language, change it from a `string` to an `I18nString` (defined in `src/data/changelog.ts`):

```ts
// Before — English only:
desc: 'The unit gains +1 to melee hit rolls when charging or charged.',

// After — three languages:
desc: {
  en: 'The unit gains +1 to melee hit rolls when charging or charged.',
  de: 'Die Einheit erhält +1 auf Nahkampf-Trefferproben, wenn sie angreift oder angegriffen wird.',
  es: 'La unidad gana +1 a las tiradas de golpe en cuerpo a cuerpo al cargar o ser cargada.',
},
```

The `useT()` hook in the UI resolves `I18nString` to the active language automatically — no UI changes needed, just the data change. Once you change the type, TypeScript will tell you to update every place that reads the field.

**Steps to convert a desc field:**
1. Change the field type in `types/data.ts` or the relevant interface from `string` to `I18nString` (import it from `'../data/changelog'`).
2. Update the value in the engine file to the `{ en, de, es }` object form.
3. Run `npm run build` — TypeScript will flag any remaining plain-string usages of that field so you don't miss any.
4. If you only have an English translation for now, you can use the same text for all three as a placeholder: `{ en: '...', de: '...', es: '...' }` — a native speaker can improve the DE/ES later.

**Changelog and Known Issues** (`src/data/changelog.ts`, `src/data/known-issues.ts`) already use `I18nString`. The changelog is written in English in `changelog.ts`; the German, Spanish, Russian and Japanese versions of the newest entries live in `src/data/changelog.i18n.json`, keyed by version, and **each language array must have exactly as many bullets as the English entry or the translation is silently ignored** (`scripts/_changelog_align_test.ts` checks it). Add the English bullet and the four translations in the same change. The landing-page announcement (`ANNOUNCEMENT_TEXT` in `LandingPage.tsx`) has a block per language too: add the same row in all five.

### Translation PRs

- For `i18n/index.ts`-only PRs you do not need the full dev environment. Edit the file, run `npm run build`, confirm it passes.
- If you are unsure about a translation, leave a note in the PR description.
- Machine translation is acceptable as a starting point; native speaker review is preferred.

---

## Art contributions

The app displays a faction-specific background image on the print view. Each background is a PNG file in `src/assets/`.

### What is needed

The following factions currently use a shared or placeholder background and could benefit from dedicated artwork:

| Faction | Current background |
|---|---|
| Space Marines | shared (Imperium) |
| Grey Knights | shared (Imperium) |
| Inquisition | shared (Imperium) |
| Assassins | shared (Imperium) |
| Eldar | generic fallback |
| Dark Eldar | generic fallback |
| Harlequins | generic fallback |
| Leagues of Votann | generic fallback |

### Requirements

- **Format:** PNG
- **Minimum size:** 1600 × 900 px (the image is used as a full-width background)
- **Style:** dark, atmospheric, suitable for a Warhammer 40k context
- **Copyright:** fan art and original artwork only. Do not submit scans or photographs of official Games Workshop artwork. The image must be your own work or licensed under a Creative Commons licence compatible with CC BY-NC-SA 4.0.

### Naming convention

Name your file `<factionKey>Background.png`, matching the camelCase faction key used in the codebase. Examples: `eldarBackground.png`, `darkEldarBackground.png`, `harlequisBackground.png`.

### How to register a new background

1. Add the PNG to `src/assets/`.
2. Open `src/components/PrintView.tsx`.
3. Import the image at the top of the file, following the pattern of existing imports.
4. Add an entry to the `FACTION_BG` object mapping the faction name to the imported image.
5. Run `npm run build` and confirm the image loads correctly.

### Submitting art

Open a Pull Request with the PNG file and the `PrintView.tsx` change. Include a note on the source or authorship of the image so it can be verified as CC-compatible.

---

## Code contributions

### Architecture overview

```
src/engine/     Game logic — edit here for rules, points, validation
src/components/ UI — edit here for visual changes
src/store/      Zustand state — army list CRUD and selections
src/types/      TypeScript types — Unit, Weapon, RosterEntry, etc.
src/data/       Static data — changelog, faction metadata
src/i18n/       Translation strings (EN / DE / ES in index.ts, RU / JA in ru.json / ja.json)
src/utils/      Shared helpers with no state of their own — stat maths, weapon names, psychic-power lookup, exports
src/lib/        Client helpers: API calls, Gitfinda time zones, head-to-head, mark maths
api/            Vercel serverless functions (12-function cap) and api/_lib/ shared code
data/parsed/    The faction data (JSON) — see "Data corrections"
wiki/           The wiki (Astro, five languages) — built separately with `npm run build` inside wiki/
UnwiseGetData/  The author's collaborator's sheet-update script (Python) — see "Unit auto-update"
scripts/        Dev tools and guards (git-ignored; a core set is tracked)
.github/        CI, CodeQL and the unit-update workflow (update-units.yml)
```

### Navigation — the four steps

Building an army is a linear flow of four steps, not a set of tabs. `App.tsx` holds all of the
navigation state: `screen` (`'home'` | `'flow'`), `step`, and `detachment` (which army the Units
step is showing). Nothing else in the app decides where the player is — if you find yourself
adding a second state machine inside a screen component, that is the mistake this replaced.

| File | Responsibility |
|---|---|
| `components/StepBar.tsx` | The step bar itself + the `Step` type and `STEP_ORDER`. Steps ②-④ are locked until a faction's data has loaded. On a phone only the active step keeps its label. |
| `components/LandingPage.tsx` | ONLY the front door — logo, release notes, admin announcement, quick-load, supplements. It must not grow screens of its own. |
| `components/FactionStep.tsx` | ① Battle Setup + saved armies + the faction grid. |
| `components/HideSkirmishInvalidToggle.tsx` | The Battle Setup switch (Skirmish only) that hides from the unit catalogue the units the Missions bar from the start. |
| `components/ReviewStep.tsx` | ④ Verdict, points (split per detachment), the full validation list, save/print/export. |
| `data/factionCatalog.ts` | `CATEGORIES` / `ALL_FACTIONS` / `DEFAULT_CODEX_VERSIONS` — plain data shared by the faction grid and the admin panel. |

Steps ② (Configuration) and ③ (Units) are rendered inline in `App.tsx`. ② owns everything about
the army that is not a unit: doctrine, legacy, traits, and the Allied Detachment. ③ owns the
catalogue and the list, with a Primary / Allied switch when an ally exists.

**Rules for anything you add here:** moving between steps must never discard data — the one
exception is switching to a different faction with units on the table, and it asks first. Any
screen a player can reach must have a visible way out that does not destroy their work.

> **New: [ARCHITECTURE.md](ARCHITECTURE.md)** explains how the data, the store, the engine and the views fit together, the special cases, and what to check when you touch each part. Read it before changing the engine.

### Engine files

| File | Responsibility |
|---|---|
| `points.ts` | Points calculation — base cost + options + traits + armory |
| `resolver.ts` | Unit profile resolution — applies marks, variants, archetypes, dispatches to `FACTION_RESOLVERS`; builds the weapon groups (`computeWeaponGroups`) and the counts (`modelRowCounts`, `fillMissingWeaponCounts`) |
| `slotUsage.ts` | How many slots of each role a roster occupies and the Army Organisation Plans (`getSlotUsage`, `getAopState`); re-exported by `validators.ts` |
| `freeSlots.ts` | Every rule that takes a unit out of a slot (`computeFreeSlotAdjustments` and the per-unit `compute...FreeSlots`); re-exported by `validators.ts` |
| `validation/archetypeRules.ts` | The archetype, Legacy, Mark and Legion checks of `validateArmy` (about 1,400 lines): one section per rule, each pushing into `ctx.items` |
| `validation/alliedArchetypeRules.ts` | The same checks for an Allied Detachment's own archetype |
| `validation/platoonRatios.ts` | Imperial Guard Platoon grouping ratios (ki-45b) |
| `archetypes/base.ts` | `ArchetypeRule` shape (every flag an archetype can set) + the `BASE` default — shared by every faction |
| `archetypes/index.ts` | `ARCHETYPE_RULES` — every archetype for every faction, keyed by name |
| `legacies.ts` | `legacyPowers(codex, legacies)`: the psychic power each Legacy gives to all psykers, read from its sentence; `isLegacyPowerList`: the group those powers are printed in, never a discipline to choose |
| `codex_<faction>/` | Per-faction engine module (one per faction) — every engine file for that faction lives here: `legacies.ts`, `traits.ts`, `resolver.ts`, `validator.ts`, `archetypes/{index.ts,rules.ts}` (when the faction needs them) and a `digest.md` audit reference. The faction's rules themselves are in `src/data/factionIndexRules.ts`, generated from the sheets |
| `dataOverrides.ts` | Admin corrections applied on load; ignored for sheet-owned factions (the sheet wins) |
| `slotOverrides.ts` | Slot / variant rules that depend on the roster entry (`ascendedKeywordLine`, …) |
| `marks.ts` | Which Marks of Chaos a unit has (`marksOf`, `allMarksOf`, `hasAllMarksVariant`) |
| `armour.ts` | Which armour a model wears (`wornArmour`: datasheet, option or Armory) and which one an item asks for (`armourAskedBy`), read from the sheet's text |
| `savedList.ts` | Cleans every list that comes from outside (file, code, shared link): `cleanSavedList` |
| `itemPrice.ts` | What an Armory item costs this buyer: the one place that picks the price column |
| `codex_imperial_guard/officerOrders.ts` | The Orders of the Imperial Guard officers, as the sheet groups them |
| `grantText.ts` | What a rule text gives its bearer all the time, and what only sometimes or to others |
| `namedRule.ts` | The text of a rule that an item or a Trait gives by name ("Shunt"), taken from the datasheet that prints it |
| `skirmishRules.ts`, `navyRules.ts`, `legendaryRetinue.ts` | Skirmish ally composition (1 Troops + at most 1 Elite / Fast Attack / Heavy Support, archetypes flagged `skirmish: true`); Imperial Navy "Warrant of Trade" (allied slots x2); Legendary Retinue (Navy / Inquisition HQ: up to 4 Infantry HQ models of other codices sharing one HQ slot); `skirmishPrintedStats` / `skirmishBarredAtStart`: the datasheet half of the Skirmish caps (2+ armour save, 4+ ward, Toughness above 8, armour value above 34), shared by the validator and that switch, so they cannot disagree. |
| `transportGate.ts`, `deploymentUpgrades.ts`, `traitEffects.ts`, `engagements.ts`, `sourceCompare.ts` | Transport eligibility; Webway strike / Lightning strike / Tellyporta pricing; trait effects; Skirmish / Pitched / Epic limits; comparing a unit against its source |
| `catalogueFilter.ts` | The Unit Catalogue's filter bar: reads keywords, ability names, weapon abilities and the Mark option group off the datasheet; used by `SlotPanel.tsx` |
| `equipMods.ts` | Parses equipment stat modifiers (e.g., "+1 S") |
| `keywords.ts` | Keyword-derivation seam for wargear gating — derives Chaos-Mark requirements (`itemRequiredMark`), Terminator-armour compatibility (`modelRestrictsToTermSubset`), Gravis compatibility (`modelRestrictsToGravisSubset`), and the Inquisition Ordo/Legacy unlock helpers (`inquisitionLegacyOrdoUnlocks`, `chamberMilitantOrdo`) in one place. Edit this (not `ArmoryModal`) when changing how armour/mark/Ordo gating is derived. **Glyph convention:** `ᵀ` = Terminator-compatible (NOT Mark of Tzeentch); the glyph marks are `ᴷ`/`ᴺ`/`ˢ` (Khorne/Nurgle/Slaanesh) only — Tzeentch is section-based (`armory_marks.Tzeentch`) and `ᶻ` is reserved if a glyph is ever needed. **When work touches the Tzeentch-vs-Terminator distinction, ask the maintainer — do not assume.** |

### Weapon names and firing modes (`src/utils/weaponName.ts`)

A multi-profile weapon is stored as one entry per mode, and the data uses **two spellings**:

```
Plasma pistol - Standard   /  Plasma pistol - Overcharged     (dash)
Plasma gun (Standard)      /  Plasma gun (Overheating)        (brackets)
```

`resolver.ts`, `PrintView.tsx` and `UnitCard.tsx` each split on `' - '` only, so every
bracket-spelled weapon was three different weapons as far as the app was concerned — the modes
printed as separate rows, and only one of them got the right quantity. Always use
`weaponBaseName` / `weaponMode` / `isModeRow` from this file; never re-implement the split.

**These are for WEAPON names only.** Stripping a trailing `(...)` is safe there — no weapon in the
game ends in brackets without it being a mode — but it is *not* safe on option-choice names, where
Orks have a choice ending `(counts as two arm weapons)`.

**Matching a swap choice to its weapon row** (`weaponKey`, `resolveChoiceWeapons` in the same file): option
choices are written by people and weapon rows by the sheet, so `Big Zzappa` / `Big zzappa` or `Two Grot bomms` /
`Grot bomm` must still meet. The helper tries the exact name, then `"X - "` multi-profile rows, then a loose key
(capitals, a leading count and a plural `s` ignored), then compound names (`A & B`). Use it anywhere a
choice name is looked up in `weapons[]`; never compare the two strings yourself.
`scripts/check_choice_weapons_match.ts` pins it.

### Counts on every row (`src/engine/resolver.ts`)

Every model row and every weapon row shows its count, **even when it is 1** (`1x Overlord`, `9x Marine +
1x Sergeant`, `3x Spanna`). Two fields carry them:

- `modelRowCounts[i]` — always a number, parallel to `modelsToShow`. **This is what the card, the Print View
  (both layouts) and the Battle View print.** A promoted model gets its own count (`variantCount`); a squad
  with one sizeable model row is sized by `item.size`; otherwise the squad's own row takes what the fixed
  models leave.
- `weaponGroups[].count` and `countOverrides` — the weapon "Nx" prefix. `fillMissingWeaponCounts` fills any
  group without a count with the models carrying it (times the copies `equipped_with` gives each).

`modelCounts` (nullable) still exists and **means something else**: "this row was split off by a
promotion". The weapon arithmetic reads null there as "not split", so do not print it.
A squad with a single sizeable model row (Lootas, Burna Boyz, Dire Avengers…) must count its weapons from
`item.size`, not the model minimum — the Lootas read `5x Deffgun` at 15 models until this was fixed.

```
npx tsx scripts/check_row_counts.ts        # model rows and weapon groups never uncounted
npx tsx scripts/check_sole_row_counts.ts   # the Lootas case, with and without Spannas
```

**Before changing shared arithmetic, snapshot it.** `scripts/_snap_profiles.ts` prints every unit's weapon
groups with each option taken alone; `SNAPMAX=1` does the same at the maximum squad size. Diff the output
before and after. Spot-checking the reported unit hides regressions in the other forty.

### The Armory modal (`src/components/ArmoryModal.tsx`)

- **Counts, not ticks.** An item that can be bought several times is a `[-] n/max [+]` stepper
  (`CopyStepper`); the single cap is `copyCap`, shared through `ArmoryCountsContext`. A strip at the top, "What
  you carry", lists every purchase with a ✕, the running total, the veteran slots `n/max` and "Remove all".
- **A greyed row says why** (`blockReason`: cap reached, unique per army, Kustom job slot taken, armour
  conflict, "Only for Mek", no price, veteran slots full). Add the reason next to the rule that blocks the
  row, with a key in all five languages.
- **Vehicles and units are separated by `category`** (`vehicle`, `veteran`, none). A non-character vehicle only
  sees vehicle equipment (and Ork Kustom jobs); do not widen that without checking the sheet.
- **A promotion block does not repeat the Armory button** when the unit already has unit-wide access
  (`has_armory_access`): the Necron Lord read as if the Overlord title unlocked it. The block only appears for
  champion-only access.
- **Weapon profiles with no price** in an Armory WEAPON table are weapons that vehicle upgrades or daemon
  weapons grant; they show greyed as "no price". That is the sheet's layout, not a bug to patch.

### Renamed and removed datasheets (`src/engine/unitRenames.ts`)

A saved army stores every entry by unit **NAME**. When the author renames or deletes a datasheet,
that name stops resolving — and every consumer in the app treats an unresolvable unit the same way:
`resolveUnit()` returns `undefined`, `UnitCard` returns `null`, and the points sum does `: 0`. The
result is the worst kind of failure: the entry renders **nothing**, costs **nothing**, and still
holds its slot. The player sees a slot header reading *"1 unit · 0 pts"* with no card under it, and
an army that quietly got cheaper.

So a codex update that renames or removes a unit needs one of two things:

- **Renamed** → add it to `RENAMED_UNITS` (keyed by faction display name). It is mapped forward on
  load, in both `importRoster` and the persist migration, so the player never notices. Keep entries
  forever; deleting one breaks somebody's saved list.
- **Removed** → add a short note to `REMOVED_UNITS`. This only improves the message. Detection does
  **not** depend on the table: the validator flags any entry that fails to resolve, and `ArmyList`
  renders a `MissingUnitCard` in its place with a Remove button.

- **An option GROUP the update deletes** → add its index, in the OLD numbering, to
  `REMOVED_OPTION_GROUPS`. `optionQty` is keyed `[groupIndex][choiceIndex]`, so dropping a group
  renumbers every group after it and a saved list's selections slide onto the wrong options.
  `applyOptionGroupRemovals()` drops the removed keys and shifts the survivors down on load, next
  to the two renames above. Space Marines 1.04 is the worked example: the Desolation Squad's Krak
  missile launcher swap disappeared because the Krak missile became a free second profile of the
  standard launcher, which would have turned every saved Veteran Sergeant upgrade into a Vengor
  launcher. Adding a new *choice* needs no migration as long as it goes on the END of the list.

Archetypes have the same problem and the same fix one file over — `RENAMED_ARCHETYPES` in
`src/engine/archetypes/index.ts`.

### Weapon swaps (`scripts/check_weapon_swaps.ts`)

An option group with `replaces: ["X"]` makes the engine take X away when the swap is bought.
Without it the new weapon is simply **added**, so the card shows both and a squad ends up with more
guns than models. Nothing errors and the points stay right — only the weapon list is wrong.

```
npx jiti scripts/check_weapon_swaps.ts
```

It flags any group whose header uses swap/replace/exchange wording, names a weapon the unit
carries, offers choices, and has no `replaces`. **Exits non-zero**, so it is safe in a pre-push
check. GH#116 was one of these and the sweep it prompted found 26 more across 9 factions.

Two shapes to read the header for before acting:

- **Only one weapon is given up even when two are named.** Inquisition Servitors: *"swap their
  Paired shock chargers **for a** Shock charger and..."* — the Shock charger is what you receive.
- **Chained swaps replace the PREVIOUS weapon, not the base loadout.** A Termagant is equipped with
  Spinefists; group 1 swaps those for a Fleshborer; group 2 then swaps *the Fleshborer*.

### Wargear that names a weapon (`scripts/check_weapon_grants.ts`)

An armoury item hands a weapon over in one of two ways: a structured `effect.grants_weapons`, or a
text parser that matches a few sentence shapes. The parser is easy to fall outside of, and when you
do, the player silently gets nothing:

```
"...+1 Wound, a twin shuriken catapult and the ability "Jet bike"."   compound sentence
"Additionally, it gains the "Cleansing flame" weapon."               not "the model gains"
"The model gains a Twin heavy stubber."                              "stubber" is no known suffix
```

That was 13 items in 9 factions (GH#119). The checker works the other way round — it takes the
faction's **real weapon names** and looks for them in item descriptions, which does not care how
the sentence is phrased.

```
npx jiti scripts/check_weapon_grants.ts
```

**Two things to know before you act on a hit.** It is a review list, not a verdict: a description
may legitimately mention a weapon in order to BOOST it ("the Immolator's Twin heavy flamer gains +1
Strength"). And `effect.grants_weapons` is resolved **only** against `armory_general.weapons`, so
naming a weapon that is not in that list grants nothing — add it there first as a granted-only
entry (both prices `null`, the "Ossific Blades" convention). The checker flags that case too.

### Faction data shapes (`scripts/check_faction_shapes.ts`)

`loaders.ts` stitches each faction together from ~20 dynamic JSON imports and returns the result
`as unknown as FactionData`. That cast is load-bearing, but it means **a field can have the wrong
shape at runtime and the compiler will still call it valid**.

That is not hypothetical. `pacts` defaulted to `{}` for the 18 factions with no `pacts.json` while
its type promised `Power[]`, so `data.pacts.find(...)` threw `find is not a function` and took down
the whole Print View for any army with a psychic power selected — for weeks, silently (GH#113).

```
npx jiti scripts/check_faction_shapes.ts
```

It walks all 21 factions through the real loader and asserts that everything the code calls
`.find()` on — `prayers`, `pacts`, each discipline, every armory section — really is an array.
**Run it after touching `loaders.ts`, any `psychic/` or `armory/` data file, or the `FactionData`
type.** Exits non-zero on the first problem.

### Is a faction rule WIRED, or only written down? (`scripts/audit_faction_rule_coverage.cjs`)

This takes every rule of every Index (`src/data/factionIndexRules.ts`) and every Archetype, Legacy and Trait, and asks
of each one: does its NAME appear anywhere the engine could ACT on it? `src/data/` and `src/types/` do not count.

```
node scripts/audit_faction_rule_coverage.cjs            # summary per faction
node scripts/audit_faction_rule_coverage.cjs --list     # every text-only rule
node scripts/audit_faction_rule_coverage.cjs necrons    # one faction
```

**Being named proves nothing. NOT being named proves the rule cannot fire** — that is the only
direction this trusts. It exists because a player found the Eldar *Webway strike* documented
correctly, printed correctly and wired to nothing; no data audit could see it, because the data was
right.

**The output is a worklist to READ, not a bug list.** Most entries are table action and correctly
prose. The category that matters is `army-rule`.

Two guards came out of the first pass, both worth copying the shape of:

- `check_weapon_grants_unit_ability.ts` — "if one model is equipped with X, the unit gains Y".
  **"Equipped with" means issued or taken as an option, NOT printed on the datasheet**; every
  buyable weapon is printed, so the loose reading is wrong on 11 of 12 Grey Knights sheets.
- `check_named_ward_abilities.ts` — an ability that IS a ward save while naming no number
  (Sororitas *Shield of Faith*, 6+, defined only in the Index). **The best value must still win**,
  so a 6+ never overwrites a better save, and `Aegis(X+)` must stay unparsed — it is a dispel roll.

### Relic enhancements (`scripts/check_enhancement_uniqueness.ts`)

Nineteen relics let you improve one weapon with one of +6″ Range / +1 Strength / -1 AP / +1 AT.
Ten of them also say **"Can be taken multiple times"**, and all nineteen say the enhancement is
**unique per army**.

```
npx tsx scripts/check_enhancement_uniqueness.ts
```

**The uniqueness line has TWO wordings.** Eighteen say "Every **enhancement** is unique per army";
the Adeptus Custodes *Vault weapon* says "Each **improvement** is unique per army". Match only the
first and that relic's rule is silently unenforced — `enhancementsUniquePerArmy()` accepts both.

**A relic that may be taken multiple times needs BOTH pickers to stay open**, not just the
enhancement one: the second copy must also say which weapon it improves. The guard names each gate
separately, and that is deliberate — an earlier version searched for the shared helper and passed
while the enhancement gate was still broken, because the weapon-target gate one line above matched
it. It was caught by driving the real modal, not by the check.

**The rule is enforced twice on purpose**: the picker greys out what is already taken, and a
validator flags duplicates — a list saved before the fix carries one, and no picker can retro-flag
that.

### Deployment rules bought per Wound (`scripts/check_deployment_upgrades.ts`)

Five factions sell a rule on their Index tab that lets one unit be set up differently, paid for per
Wound: Eldar/Harlequins **Webway strike**, Dark Eldar **Webway raid** (Infiltrators, +1/Wound,
infantry), Custodes **Lightning strike** (Deep Strike, +1/Wound or +4/Hull Point, Infantry/Walker)
and Orks **Tellyporta** (Deep Strike, +1/Wound, +4/Hull Point for vehicles and monstrous creatures).
They live in `src/engine/deploymentUpgrades.ts` and are toggled per roster entry.

```
npx tsx scripts/check_deployment_upgrades.ts
```

**"For each STARTED 1000 points" means CEIL**, as does the Ork "or part thereof" — the cap is
asserted at 1000 *and* 1001 precisely because this codebase has mixed up the floor/ceil pair before
("for every 500 points" is floor).

**`computeUnitPoints` takes `faction` as a REQUIRED parameter and must keep doing so.** Giving it a
default would let a forgotten call site under-charge in silence; required, the compiler names all
twelve. Pass `factionForEntry(item, data)`, never `data.faction` — an allied entry is priced against
the ALLY's faction, because an allied detachment picks its own Army Customisation.

**`resolveUnit` in `points.ts` is the unit LOOKUP, not a pricing call.** Its models carry the
datasheet's base cost and never move, so asserting a price delta through it always reads zero. Price
through `computeUnitPoints`, or through the resolver's `pts`.

### "Objective secured!" and allied detachments (`scripts/check_objective_secured_allies.ts`)

The Core Rules are absolute: *"Units that are taken in an allied detachment can never make use of
the 'Objective secured!' rule."* **The ability reaches a unit by three routes**, and gating one of
them is not enough:

1. the automatic conferral on every Troops selection (`resolver.ts`);
2. the Eldar Exarch power **Stand firm**, via `EXARCH_POWER_EFFECTS.unitAbility`;
3. **any armoury item whose description quotes the ability** — the generic quoted-ability parser in
   `equipMods` picks those up, so the Grey Knights Mandulian Reliquary grants it without any
   per-item wiring.

A fourth apparent route is prose: twelve archetype `notes` promise the ability and grant nothing.
Those stay, and `ArmyConfig.tsx` adds a caveat under them for the allied detachment instead.

```
npx tsx scripts/check_objective_secured_allies.ts
```

**The gate must test `factionSource` against the ACTIVE allied faction, never `factionSource`
alone:** an injected-supplement unit (Assassins, Horus Heresy) carries its own `factionSource`
without being an allied detachment in the rules sense, and keeps the ability. The guard asserts
that case, and it is the one a careless fix breaks while every other assertion still passes.

**If you add a probe here, set `slot` on the roster entry.** A `RosterEntry` carries its own slot
and `effectiveSlot` reads that, not `unit.slot` — the first run of this guard failed its own
Troops control because of it, which is exactly what that control is for.

### Allies: the matrix and the allied detachment (`check_rulebook_sections.cjs`, `check_allied_rules.ts`)

The Core Book's "Allies" section hands the list builder four things; the rest of it (auras, which
transport may carry whom, the Desperate Allies Leadership test) happens at the table.

```
node scripts/check_rulebook_sections.cjs
npx tsx scripts/check_allied_rules.ts
```

The first compares every cell of `src/data/alliedMatrixTable.ts` (the one table, read by the app and by the wiki) with the rulebook.
Seven archetypes REWRITE a row of the matrix; those have their own guard,
`check_ally_matrix_overrides.ts`.

The second asserts the allied mini-AOP against the Core Book's list and that a unique / once-per-army
selection still counts once when you ally with your own faction. **If you write a probe involving an
allied entry, give the FactionData an `allied` map** — `resolveUnit` sends an allied item to
`data.allied[factionSource]`, and without it every allied unit resolves to `undefined`, so checks
skip them and a silent "no error" reads as an engine bug. Both controls in that guard exist for
exactly that reason: one copy must be legal, and two in the primary must be flagged.

### Psychic power display (`scripts/check_psychic_display.ts`)

A roster entry stores powers, prayers and pacts as **bare name strings**; every rules detail
(range, target, cast value, duration, effect) lives in the psychic data and is resolved at render
time by `src/utils/psychicFormat.ts`. Two things can break that, and each is invisible to a check
that only tests the other:

- **A pool the lookup does not search.** `GENERAL_DISCIPLINES` (`src/data/generalDisciplines.ts`)
  is **not part of `FactionData`** — it is the six disciplines every psyker in the game may pick
  from. It has to be added to `findPowerByName`'s pools explicitly. It once was not, and all 31 of
  its powers resolved to nothing in all 19 factions.
- **A render site that never calls the formatter.** There are four: `PsychicModal`, `UnitCard`,
  `PrintView` and `PlayView` (the battle view). The unit card once formatted prayers and pacts and
  printed powers as a bare name.

```
npx tsx scripts/check_psychic_display.ts
```

It asserts both halves: every one of the ~808 selectable powers resolves to a non-empty meta line,
**and** each render site really calls the formatter — with comments stripped first, because the
components' comments name the very functions the check greps for. **Run it after adding a
discipline, a psychic data file, or a new place that displays a power.**

### Core Book unit types (`scripts/check_unit_types.ts`)

The Core Rules' "Unit Types" section is mostly **in-game action** — Tank Shock, firing arcs, the
Vehicle Damage Chart, Hover Mode — and that part correctly lives in the wiki as prose. Four of its
statements change something a **roster builder** owns, and this guard asserts those four across all
670 datasheets:

- **Monstrous Creature and Monstrous Infantry cannot enter transport vehicles.** Both say so under
  Movement. Watch out: `"Monstrous Infantry"` **contains the word "Infantry"**, so a
  `unit_type.includes('infantry')` test reads it as permission. That was a real bug, for 33 units.
- **`is_monster` means Monstrous *Creature*** (or Gargantuan), never Monstrous Infantry. The canon
  is the price header on every Army Customisation sheet: `NORMAL | CHARACTER MODELS | MONSTROUS
  CREATURES & VEHICLES`. The flag selects that third column, so putting it on Monstrous Infantry
  prices and filters the unit as a creature.
- **No vehicle prints a Leadership value** — "Vehicles automatically pass Leadership tests as they
  do not have a Leadership value."
- **Every Walker carries `is_vehicle`** — "Walker: Acts like Vehicles." This matters because every
  vehicle gate in the engine (armoury access, trait scope, HP-vs-W, points) reads the **flag**, not
  the `unit_type` string. A Flyer whose `unit_type` omits "Vehicle" while `is_vehicle` is true is
  therefore **correct**, not a fault.

```
npx tsx scripts/check_unit_types.ts
```

**Run it after editing any datasheet's `unit_type` or its `is_vehicle`/`is_monster`/`is_character`
flags, or after touching `transportGate.ts`.** Exits non-zero and names every offender. Jump Pack
Infantry's "gains Deep Strike" is the fifth builder-owned statement and has its own guard,
`scripts/check_jump_pack_deep_strike.ts`.

### Tabletop Simulator export

An army built here can still be exported as a file for Tabletop Simulator (the **TTS** button in Print View, `src/utils/ttsExport.ts`). It exports the army fully resolved — through the same `resolveUnitProfile` the unit card and Print View use — so whoever reads the file never needs a copy of the codex. The Tabletop Simulator mod that read it (the `tts/` and `public/tts/` folders) was removed on 2026-12-21 and will be rebuilt from scratch; it is in git history before that date, the **TTS** button and the export stay. `TTS_SCHEMA` is the payload's version: bump it when the shape changes. `_tts_sweep.ts` and `_tts_one.ts` check the export.

### Guards — which one to run

| After touching… | Run |
|---|---|
| model / weapon counts, `computeWeaponGroups`, squad sizing | `check_row_counts.ts`, `check_sole_row_counts.ts` |
| a choice name or `replaces` | `check_choice_weapons_match.ts`, `check_weapon_swaps.ts`* |
| Armory access, attendants, champion armory | `check_attendants_skip_armory.ts`, `check_equip_scoped_to_champion.ts` |
| the Ascended Daemon Prince / all-marks variants | `check_ascended_dp.ts` |
| admin overrides vs sheet-owned data | `check_overrides_do_not_hide_sheet.ts` |
| slots, second AOP, variant HQ | `check_second_aop_needs_full_first.ts`, `check_unit_slot_moves.ts`, `check_variant_hq_slot.ts` |
| a unit update from the sheets | `check_unit_update.cjs` |
| Gitfinda | `_gitfinda_test.mjs`, `_gitfinda_time_test.ts` |
| katakana names, option headings, changelog translations | `_ja_names_test.ts`, `_headers_test.ts`, `_changelog_align_test.ts` |
| limit sentences, free slots | `check_text_limits.ts`, `check_text_limits_shadow.ts` |
| options that name a weapon | `check_weapon_reference_spelling.ts` |
| CI guards, baseline | `run_guards.cjs`, `guards.baseline.json` |
| snapshots of slot usage and weapon rows | `snap.cjs`, `baselines/` |
| sheet data slips | `lint_sheet_data.ts` |
| the TTS export | `_tts_sweep.ts`, `_tts_one.ts` |

\* the guards in the sections above that are not in this table are maintainer-local; the rule they pin is described there.

### Names in katakana (`src/utils/localName.ts`, `src/data/names.ja.json`)

A Japanese player asked for names in katakana. **The data is never translated**: unit, weapon and option names are the keys the engine matches on, so changing them would silently break rules and saved lists. A name is turned into katakana only at the moment it is **drawn**, and only when the language is Japanese: `nm(w.name)` for names, `rl(w.type)` / `rl(w.abilities)` for weapon types and abilities, `eqText(equipped_with)` for the loadout line.

- `names.ja.json` is `{ "lower-cased English": "katakana" }` (~4,500 entries) and is a **separate lazy chunk** — the other four languages never download it. A name it does not know is shown in English, never blank.
- `jaName()` also understands `Plasma gun - Standard`, `Plasma gun (Standard)`, `A and B`, `Two lascannons`, `The X` and a trailing marker glyph (`ᴹ`).
- The loadout line is translated by **template**, not sentence by sentence (98% of them have the frame `Every X is equipped with: A; B.`), in all five languages; only Japanese also changes the names. A sentence that does not fit the frame is shown as written.
- To add a name, add a line to the table and run `npx tsx scripts/_ja_names_test.ts`: it reports, for every unit, model, weapon and option in the game, what is still English.
- A new place that draws a name needs `nm()` around it; nothing else.
- **The wiki** translates at build time through `wiki/src/lib/loc.ts` (`wn` names, `wr` weapon types and abilities, `wp` labels and sentences typed into a page, `wPhrase`, `wRange`, `wEquipped`, `wUnitType`, `wSlot`) and the label table `wiki/src/lib/phrases.ts`. It reuses the app's pure helpers (`src/utils/localName.ts`, `jaProse.ts`, `unitTypeLabel.ts`) and `src/data/names.ja.json`, copied in by `wiki/scripts/vendor.mjs`; the psychic general disciplines are vendored from the app too (the wiki used to keep a copy and it had drifted). Run `node wiki/scripts/vendor.mjs` before `node wiki/scripts/build-all.mjs` or the wiki builds with last build's copies. Never type English text into a wiki page: add a row to `phrases.ts`.
- **Wiki: what is generated and what is typed.** The Special Rules and Weapon Abilities tabs of the Core Rules page are generated from the glossary (`src/data/coreRules.ts`) in Core Rules order (`SPECIAL_KEYS` / `WEAPON_KEYS` in `wiki/src/pages/rules/index.astro`); the army-wide rules of each faction come from `src/data/factionIndexRules.ts`; archetype, Armory, psychic and prayer texts are translated line by line through `wd()` and `wiki/src/data/data-lines.json` (`{ lang: { "English line": "translation" } }`); `wiki/src/data/rule-fixes.de.json` overrides a German rule text that is stale. A new English line in the data shows in English in the other four wikis until it has an entry in `data-lines.json`. The rest of the Core Rules and Missions pages is typed by hand: after a Core Rules update change the English blocks and add the four translations in `wiki/src/data/page-translations/` (`node wiki/scripts/extract-page-strings.mjs` lists the blocks).
- Other English engine data has its own drawing helper, never a raw `{x.name}`: slots through `slotLabel(lang, slot)` (`src/utils/slotLabel.ts`), unit types through `unitTypeLabel(lang, type)` (`src/utils/unitTypeLabel.ts`), engagement names and rule lines through `engName`/`engNotes` (`src/utils/engagementText.ts`), psychic power type/target/duration through `powerMetaLine` (it uses the text table), and validator messages get their `{slot}`/`{unit}` values localised inside `T()` in `src/engine/validators.ts`. A hard-coded English label in a component is a bug: add a key to `src/i18n` (all five languages) instead.
- **Option-group headings** (`g.header`, the sentence above each option block) are translated sentence by sentence through `localiseAbility()` and `src/data/abilityTexts.<lang>.json`, keyed by a hash of the English text, exactly like a rule text. A heading the sheets reword has no translation until it is added; `npx tsx scripts/_headers_test.ts` lists every heading in the game that has none, in each of the four languages.
- **Checking the wiki is translated:** after `npm run build` in `wiki/`, `node wiki/scripts/_audit_all_i18n.mjs <lang>` compares every built page with its English twin and lists the long lines that are identical (weapon and unit names stay English on purpose in German, Spanish and Russian); `node wiki/scripts/_audit_page_i18n.mjs <lang> <path>` does it for chosen pages. The wiki gets its German rule texts from `wiki/src/data/wiki-translations.json` through `setRuleOverrides` in `wiki/src/lib/i18n.ts`.

### Keywords a unit gains from its army (`grantedKeywords` in `src/engine/keywords.ts`)

The single place where a roster entry gains a keyword its datasheet does not print (Dominic 2026-11-16: a Horus Heresy unit of a Legion CSM army with a Mark of Chaos is a "Chaos Space Marine"). Every keyword check that can see the entry goes through it: traits (`entryHasKeyword` in `store/army.ts` and `engine/resolver.ts`) and the Armory (`effectiveKeywords`' extra argument). Add a new grant there, never as another `unit.keywords.includes(...)` somewhere else.

### Model counts capped by another model, read from the sentence (`src/data/modelRatios.ts`)

"The unit may contain one Runtherd for every 3 Snotling Herd models" and "Per 5 Accursed Cultist models you may set up 1 Torment" cap one model row by the count of another (`ratio_per_n` / `ratio_of` on the model; the stepper in `UnitCard` and the validator enforce them). The unit update script owns the `models` rows and drops hand-written fields, so the two fields are derived from the sentence when the faction loads: do not write them in the unit file. The sheet's own minimum stays: the Accursed Cultists' "1-3 Torment" is one included and up to three, so the cap never lowers it. A sentence that names a model the unit does not have applies nothing and `scripts/check_model_ratios.ts` fails: fix the spelling on the sheet.

### "(see Warp Spiders)" shows that datasheet's text (`src/data/seeRefs.ts`)

An Armory sentence that names a rule in quotes and points to a unit ("gains the "Shunting" ability (see Warp Spiders)") shows that unit's own ability text on hover, in the builder (`RuleText`) and in the wiki (`ruleTextHtml`; the units come from `wiki/src/lib/seeUnits.ts`). The helper is shared and reaches the wiki through `wiki/scripts/vendor.mjs`. A quote right after a digit is an inch mark, not the start of a quoted name. It also resolves a unit's weapon ("Warp jaws"), the T'au drone datasheets ("Drone protocols") and an unquoted psychic power before "(see Tzeentch psychic discipline)". Guard: `scripts/check_see_refs.ts`.

### Armory restrictions read from the item text (`src/data/textGates.ts`)

An Armory item whose own text limits the buyer ("Kroot only", "Only for Infantry", "Painboy only", "Exo-armor only") gets its gate at load time from that sentence: `requires_keywords` / `requires_all_keywords` / `excludes_keywords` (unit type and flags), `requires_unit_names` (the unit, its models or its ACTIVE promotion) or `requires_owned_item` (another Armory item on the same model). An item that already carries a gate in the data is left alone, and a role sentence is only turned into a gate when some unit of the faction answers to it, so a misspelt name never locks an item away from everyone. Touch it when a sheet adds a new restriction wording; Legacy restrictions ("Vior'la Sept only") go through `legacyItemAllowed` instead.

### Safety nets: guards in CI, snapshots and the sheet lint

Three tools catch a regression before a player does. All of them are read-only against your sheets.

- **Guards** (`npm run guards`, `scripts/run_guards.cjs`): runs every `scripts/check_*` script, four at a time, and compares the result with `scripts/guards.baseline.json`. CI runs it on every push and pull request, and a failure that is not in the baseline blocks the merge. `known_failing` lists guards that wait for a sheet author (each with the reason); `needs_local_files` lists guards that read `Codex/` or `scratch_cx/`, which are not in the repository, so CI skips them. When you fix a slip and a known guard starts passing, the runner prints `NOW PASSES`: remove it from the baseline. `--only <name>` runs the guards whose file name contains that text. Two of them guard classes of bug rather than one rule: `check_every_option_changes_something.ts` buys every option choice of every unit through the real store and resolver and fails on a NEW option that changes neither points nor profile (today's 149, mostly text lines, are in `scripts/baselines/dead_options.txt`; run it with `--update` after a sheet update), and the translation tests (`_changelog_align_test`, `_headers_test`, `_ja_names_test`) keep the five languages in step. `check_no_option_breaks_validation.ts` does the same for the validator (every option bought alone must not make it print a NEW error; baseline `scripts/baselines/option_validation.txt`), both sweeps switch on the trait, archetype or legacy an option needs, and CI also builds the wiki in its five languages (job `wiki`). A step name with a colon followed by a space ("warning only: ...") is a YAML error that makes GitHub refuse the whole workflow, so `scripts/check_workflows_parse.cjs` parses every file in `.github/workflows` as part of the same run; quote such names. `scripts/check_render_every_card.ts` draws the card of every unit of every faction (default and largest size, five languages) and the Print View of a whole army per faction with the real store and components, and fails on a card that throws: the "white screen" class, which nothing else draws. `scripts/check_no_machine_paths.cjs` fails on a path from one computer inside a script. Every GitHub task runs the Node version written in `.nvmrc`; use the same one, or a check can pass on your computer and fail there.
- **Snapshots** (`npm run snap`, `scripts/snap.cjs`): measures slot usage and every validator message for each unit of every faction, and every unit's resolved weapon rows, then compares with `scripts/baselines/`. After a change in `src/` it must say `identical`; if it does not, read the lines it prints, because that is what the change did to the game. A sheet update legitimately moves the baselines: review the lines, then run `npm run snap:update` in the same commit.
- **Sheet lint** (`npx tsx scripts/lint_sheet_data.ts [faction ...]`): lists the slips in the loaded data that keep turning into bug reports: names with stray spaces, "equipped with" lines whose subject names no model of the unit, replaced weapons that are not on the unit, granted weapons that exist nowhere, models without stats, and options written for the whole unit on a squadron of single vehicles or walkers ("Must pick two weapons" on a Dreadnought squad of 2: write "Every model must pick two weapons"), and the same weapon (name, range, type, S, AP, D) with different abilities on two units of one faction (Lascannon AT(2) here, AT(3) there): not always a slip, so ask the author. Run it after every sheet update; its output is what you send to the sheet authors. CI runs `--check` as a warning: a NEW slip shows there but does not block the merge; `--write-baseline` accepts today's findings. It also lists, as a heads-up, every option that names a weapon with other capitals or spaces than the weapon row (the loader already points it at the right row, so nothing breaks; the loader records each correction in `weaponReferenceCorrections`).
- **Sheets against data** (`node scripts/check_sheets_vs_data.cjs`): compares every faction sheet in `Codex/` with the data (units, Armory items, prices and wording, archetypes, legacies, traits, psychic powers) in about 15 seconds. Differences already read and accepted are in `scripts/baselines/sheet_differences.txt`; a new one fails. Run it after changing a sheet (`--live` reads the copies `fetch_codex.cjs` downloaded), fix the data, and accept with `--update` only what is a sheet typo or another way of writing the same thing. CI skips it because the sheets are not in the repository.

### Rules read from the text of a sheet: ward saves, range bonuses, "pays no traits"

- **Ward save.** `wardSaveIn` (`src/engine/equipMods.ts`) is the one reader. A ward granted only in a moment or against some attacks ("as long as", "while within 3\"", "against ranged attacks", "once per game") is not the model's ward save and is left as text.
- **Whose is it, and when?** `grantText.ts` reads every item, option, Trait and ability text sentence by sentence. Only what the bearer has all the time reaches the profile; "a chosen unit gains...", "once per game..." and "against ranged attacks" stay as text. A new wording goes there, never in the view that shows it wrong. Check: `check_own_ability_lines.ts`.
- **What did it become, and what does the rule do?** A model that is upgraded to a Techmarine, an Apothecary, a psyker or a priest gets that role in one place (`addRole` in `keywords.ts`), and everything "Only for ..." follows. A rule given by name gets its text from `namedRule.ts`. Check: `check_named_rules.ts`.
- **What a unit has, in every view.** `ownAbilityLines` (`src/lib/battleProfile.ts`) is the only list of a unit's ability lines: the datasheet's, minus those of upgrades not bought (`upgradeLines`, `src/lib/upgradeGroups.ts`), plus the bought ones. The card, the prints, the Battle View and the Tabletop export use it.
- **Which Marks does it have?** Ask `marksOf` (`src/engine/marks.ts`); do not write `unit.locked_mark ?? item.mark`. The Ascended Daemon Prince and the Black Crusade champion have all four. Check: `check_marks_one_answer.ts`.
- **What does it cost?** Ask `itemPrice` (`src/engine/itemPrice.ts`). Who each printed price is for (character, monstrous creature, vehicle, Dynasty Scion...) is in `src/data/armoryColumns.ts`, copied from the head of each Armory tab; the wiki prints the same headings (`wiki/src/lib/armoryPrice.ts`). Check: `check_armory_columns.ts`.
- **A rule is worded once.** The tap text of a codex rule is the line of its Index tab (`INDEX_WORDED` in `src/data/coreRules.ts`); do not type a second version. Check: `check_rules_one_text.ts`.
- **Summaries written by hand go stale.** The wiki's Core Rules and Missions pages, the Field Manual (`CheatSheetModal.tsx`) and `src/data/ttsGame.ts` are typed. `check_rulebook_sections.cjs` keeps a fingerprint of every rulebook section and names the texts to re-read when one changes; re-read them, then run it with `--update`.
- **When does the wiki rebuild?** `wiki/scripts/should-skip-build.sh` compares everything since the last wiki deployment with the files the wiki copies (`node wiki/scripts/vendor.mjs --list`). Check: `check_wiki_rebuild.cjs`.
- **"One weapon gains..."** Which weapons an item may improve is read by `weaponTargetKind` / `requiresWeaponTarget` (`src/engine/equipMods.ts`), and what it gives by `readChosenWeaponEffect`. A new wording goes there, not in a list of item names. `check_weapon_target_items.ts` buys every such item and looks at the weapon's row.
- **What an option sells.** `src/data/soldWeaponProfiles.ts` gives the card the Armory profile of a weapon the datasheet sells without a row of its own. `check_sold_weapon_profiles.ts` buys every option, and checks that paid ammunition is not shown before. `check_archetype_slots.ts` tries every archetype sentence that moves units between slots.
- **Before retiring a failing check, read the sheet.** Two checks removed as out of date in November were right: one of them had caught the Ascended Daemon Prince.
- **Range bonus from a trait.** Use `weapon_range` (every ranged weapon) or `weapon_range_by_name` (the weapons the sheet names, matched against the weapon's own name). Do not leave a range increase as a `unit_ability` sentence only.
- **"They do not pay points for any army traits".** `paysNoTraitPoints` (`src/engine/textLimits.ts`) reads the sentence from the datasheet; the unit keeps the traits and is not charged.
- **Is this list safe to open?** A list can be written by anybody. `cleanSavedList` (`src/engine/savedList.ts`) lets in only the fields of a list and makes every count a number; a new field of `ArmyState` has to be named there or the app does not compile. Never build HTML from text (`dangerouslySetInnerHTML`): let React draw it. Check: `check_shared_list_safety.ts`.
- **"Can not be selected without having an Overlord in the army."** Read on every datasheet that prints it (`requires`), with no list to join. A Lord that bought "upgraded to an Overlord" counts as one (`entryNames`). `check_sheets_vs_data.cjs` reports a restriction line the app's data does not carry ("rule line not in the app"): add the line to the unit's `option_groups`, at the end. "Can't be selected without a Platoon Command Squad." is the same sentence for a unit that must be linked to it: `platoonRatios.ts` checks the link, and an archetype lifts it with `waivesRequiredUnit`.
- **A Legacy that names its Traits** (The Holy Trinity). Add it to `src/engine/forcedTraits.ts` (names and flat price); the store, the picker and the allied detachment all read it from there.
- **Items that exclude each other** ("Can not be taken together with other plagues", "Limit one crest per model"). `src/engine/itemFamilies.ts` reads the family from the item's own text; the Armory and the validator both use it, so a new item only needs the sentence.
- **Which armour does it wear, and who fits in a transport?** Ask `wornArmour` (`src/engine/armour.ts`) and `canBoard` (`src/engine/transportGate.ts`); both read the sheet's words ("Gravis armor only", "transport capacity of 10 infantry models or 1 Dreadnought"). Do not write an `armourKeyword` by hand. Check: `check_armour_and_transports.ts`.
- **Validator messages** go through `T('key', {...})` with the text in the five languages; `scripts/check_validator_messages_translated.cjs` fails on English written in the code.
- **Weapon ability lists** are read by `normaliseAbilityList` (`src/data/coreRules.ts`), applied to every weapon when a faction loads and by the wiki: a missing comma, a space before the value or another spelling of the name needs no fix in the data. Add a new spelling to `ABILITY_SPELLINGS` only when the Core Rules leave no doubt it is the same rule.
- Check: `npx tsx scripts/check_sororitas_gh347_350.ts`.

### When something crashes (`ErrorBoundary.tsx`, `src/lib/crashReport.ts`)

Each unit card, the validation box, the big modals and the whole page sit inside an `ErrorBoundary`. The page-level one first lets the self-repair in `index.html` clear a stale build and reload once; it shows its panel only if the same error comes back. "Send report" opens one public GitHub issue per crash (label `crash`), later lists arrive as comments. Never add the army name, account data or a draft book to it: `scripts/check_crash_report.ts` checks that for every faction.

### Lint and the daily sheet watch

- `npx eslint src --quiet` runs in CI and blocks real errors (hooks out of order, components rebuilt on every render). Style advice is a warning, see `eslint.config.js`.
- `watch-sheets.yml` runs `scripts/watch_sheets.cjs` every day against the public sheets and rules documents and keeps one issue labelled `sheet-update`. When a sheet's changes are in the app and `Codex/` has the new copy, run `node scripts/watch_sheets.cjs --update <faction>` and commit `scripts/baselines/sheet_rows.json`; the issue then closes itself.

### Where the big files went

`resolver.ts` keeps the unit profile; `loadout.ts` says which weapons a unit carries, `weaponGroups.ts` builds the weapon table and `weaponBoosts.ts` changes its rows. `ArmoryModal.tsx` uses `ArmoryRows.tsx` and `armoryPrices.ts`; `UnitCard.tsx` uses `UnitCardTables.tsx` and `unitCardIcons.ts`; `PrintView.tsx` uses `PrintCards.tsx`, `PrintPages.tsx` and `printTheme.ts` (faction symbols and colours). What `resolver.ts` exported can still be imported from it.

### A purchase reaches as many models as it was paid for

Where several models of a unit may buy, one Armory copy is for one model, leaders first. `src/engine/armoryCopies.ts` says who buys, how many copies fit and which are left over; `src/engine/weaponShares.ts` splits a weapon row between the models that have an improvement and those that do not; `src/lib/weaponRows.ts` gives the card, the Battle View, the printed list and the Tabletop export the same rows. Never apply an item to `item.size` models. Guard: `npx tsx scripts/check_armory_copies.ts` buys items in every unit of every codex.

Guard for the Armory windows: `npx tsx scripts/check_armory_windows_open.ts` opens every Armory, Veteran and Vehicle equipment button and fails if one is empty.

### Army rules, Traits and archetypes in the sheet's own words

What an Index rule, Trait, Legacy or archetype does is read from its sentence, and what the card prints is that sentence. Never write a summary of a rule in the code.

- `src/engine/indexEffects.ts`: the "Special rules" of the Index (`src/data/factionIndexRules.ts`, made by `node scripts/gen_index_rules.cjs --write` after `fetch_codex.cjs`). `armyResource` counts "for every 500 points of game size". `src/engine/alliedSecured.ts`: the ally's "Objective secured!". Guard: `check_index_rules.ts`.
  The same command reads the rules a codex prints on a tab of its own (Acts of Faith, Animosity of the Gods, Legendary Retinue, the Daemonkin tables); `check_sheet_tabs_shown.cjs` fails when a tab is on no screen. An archetype is described only by its `desc` from the sheet: do not write notes next to it.
- `src/engine/say.ts`: a sentence the engine shows (why a unit is greyed out, which units take no slot) is `say('key', {...})`, never English in the code. `check_validator_messages_translated.cjs` reads the engine and the screens, `check_army_texts_translated.ts` the texts of the sheets.
- `src/engine/optionCaps.ts` (`armyExtra`): what the rest of the army adds to an option's limit, such as "one weapon per HQ selection". `takenFromSameList` closes the other tick boxes of one printed list ("May be upgraded to one of the following: Priest, Psyker"): give those groups the same `one_of` value in the unit's JSON.
- Trait tables (`codex_<faction>/traits.ts`): only effects. `{ type: 'own_text' }` prints the sheet's sentence; `namedOwnText` (`src/engine/loadout.ts`) does the same for an item or a power, `markAbilityLine` (`src/lib/markMods.ts`) for a Mark. Guard: `check_own_words.ts`.
- `src/engine/closedArmory.ts`: what was bought from an Armory that is no longer open (Mark, Legacy, Trait, archetype), for every codex and both detachments. Guard: `check_closed_armories.ts`. It also reports gear on a unit whose sheet gives it no Armory at all (`mayBuyGear`).
- `src/engine/borrowedDaemonWeapon.ts`: the Daemon weapon of "Path of Damnation".
- `src/engine/archetypes/dataPatch.ts`: datasheets as an archetype changes them. `weaponExchanges` reads "must upgrade their X to a Y for +N points" and takes the profile of Y from the Armory. `validation/archetypeComposition.ts` checks what an archetype demands. Guard: `check_archetype_demands.ts`.
- Translations go sentence by sentence (`localiseAbility`): add only the sentences that changed to `src/data/abilityTexts.<lang>.json`. `check_own_words.ts` lists the ones missing.

### Two detachments, one set of rules

The main army and the allied detachment each have a codex and a customisation of their own. `src/engine/detachment.ts` answers which one a unit belongs to (`codexFor`, `stateFor`, `broughtFrom`); ask it instead of comparing `factionSource` by hand. `src/engine/catalogue.ts` lists the units a detachment may choose, `src/engine/validation/detachmentRules.ts` checks one detachment (it runs once for each) and `src/hooks/useSupportCodices.ts` loads the codices an archetype or Legacy opens. Guards: `check_allied_parity.ts`, `check_allied_same_rules.ts`.

Screens follow the same rule: `UnitCard`, `ArmoryModal`, `PsychicModal`, the printed list and the battle view ask once, at the top, for the unit's codex and customisation, and never read `store.archetype` or the main codex for a unit. `datasheetCodex` is the codex the datasheet was printed in (powers, Drones), `hostCodex` the army the unit serves in ("if the squad is part of a Space Marine army"), and the printed rules come from `detachmentsOf`, once per detachment. Guard: `npx tsx scripts/check_allied_screens.ts` draws the same units as main army and as ally and compares what the player sees.

**Rules are read from their text.** When a new item, Trait or archetype does nothing, look here first:

- `src/engine/traitScope.ts`: which units a Trait reaches ("Only for creature models and Walkers that do not already have a 4+ armor save"). A Trait's effects in the `traits.ts` files say `applies_to: 'all'`; the limit comes from the text. Traits are priced again in one place, the `set` of `src/store/army.ts`, after every change to the army. Guard: `check_trait_scope.ts` fails when a sheet brings a wording it cannot read.
- `src/engine/chosenWeaponText.ts`: items that improve one chosen weapon ask for it. Guard: `check_weapon_target_items.ts`.
- `src/engine/equipMods.ts` (`armourSaveIn`, `parseOptionText`): saves, armour values and stats in the text of items and options. Guard: `check_item_text_effects.ts`.
- `src/utils/numberWords.ts`: written numbers ("up to three"). Do not add another list of number words.
- Archetypes (`src/engine/archetypes/`): declare the sentence, never the unit in the engine. `requiresHqUnits` (HQs it must have), `requiresItems` (wargear a unit may only be taken with), `grants` (abilities given), `maxMovement`, `lowMoveMustEmbark`, `troopsCount: 'supplement'` (only the supplement's Troops count), `grantsAssassin`, `choiceBeside`. Guard: `check_archetype_text_effects.ts`; add a line there for every new archetype.
- No lookbehind (`(?<=`, `(?<!`) in regular expressions under `src/`: iOS before 16.4 shows a blank page. Guard: `check_no_lookbehind.cjs`.

### Swap options and weapon-improving items

- `src/engine/swapPool.ts` answers "how many models can still make this swap": it reads who carries the weapon from the loadout sentence, shares the pool between options that trade the same weapon, and works out "All remaining models may swap..." from what the others left (never stored as a number). `src/engine/optionCaps.ts` gives the maximum of every option counter. The unit card, the store, the price, the weapon table and the army check all ask these two; do not count models anywhere else. Guard: `npx tsx scripts/check_swap_pools.ts`.
- `src/engine/weaponBoostText.ts` reads what an item does to weapons from its own text ("All arc weapons of the model gain...", "The Immolator's Twin heavy flamer gains..."); `weaponBoosts.ts` applies it. A new item in one of those wordings needs no code. Guard: `npx tsx scripts/check_weapon_boost_text.ts`.
- `ownerModels()` in `swapPool.ts` says which model an option belongs to in the weapon table: the rows in the data, or the promoted model its sentence starts with ("The Exarch can swap..."). Guard: `npx tsx scripts/check_promoted_model_rows.ts`.
- `src/engine/validation/archetypeComposition.ts` is the one check of which units an archetype lets in, for the main army and for an allied detachment. It judges the archetype's own codex only, never the units it brings from a supplement. Guard: `npx tsx scripts/check_archetype_composition.ts`.
- `src/lib/wardSave.ts` is the one calculation of the ward save (`wardSave()` is `wardSources().value`). Guard: `npx tsx scripts/check_ward_save.ts`.
- `src/engine/loadoutText.ts` holds the reading of "Every X is equipped with: ..." (also "Xs and Ys are ..." and "... is additionally equipped with"): `loadoutOf(unit, model)` is what one model starts with. `loadoutSpeaksOf` (`src/engine/loadout.ts`) says whether a sentence speaks of somebody who is in the unit as built (an upgrade not taken is nobody): the loadout line, the weapon tables and the weapons held all ask it. Check: `scripts/check_upgrade_loadouts.ts`.
- `abilitiesOf()` in `src/lib/weaponRows.ts` writes the abilities column of a weapon for the card, the print, the battle view and the Tabletop export; never join the gained abilities yourself. A gain the sheet calls cumulative is passed as `cumulative Sunder(1)` and `abilityMerge.ts` adds it to the best value. An Eldar Exarch power is read from its sentence (`readModelWeaponsAbility()` in `weaponBoostText.ts`). Guard: `npx tsx scripts/check_weapon_abilities_once.ts`.
- `src/engine/weaponLedger.ts` says whose weapon it is: a row has what its models start with, plus what the options give (`weaponsOfChoice()` in `optionWeapons.ts`), plus what was bought, minus what was traded away. Do not ask "is this purchase the leader's?" anywhere else. Guard: `npx tsx scripts/check_option_weapon_counts.ts`.
- A choice with the name of a row of the profile table (`variant_models`) IS that model (`choiceVariant()` in `points.ts`), and the ability lines under a specialist's name belong to him alone (`upgradeGroups.ts`): do not copy them into the choice.

### Limit sentences a datasheet prints (`src/engine/textLimits.ts`)

A datasheet option line with nothing to pick can be a limit: "Only one Shield-Captain per army." (`unique`), "For every Dracon (HQ) selection, the army may include one Kabalite Trueborn unit." (`cap`) or "For each HQ selection, one Preacher may be selected that does not occupy an Elite slot." (`free`). One module reads them, so the sheet is the single source; before, each was a hand-written function per unit and a new sentence stayed plain text until somebody noticed. Two units that print the SAME unique sentence (the two Custodes Shield-Captains) share one cap. `TEXT_DRIVEN` in that file lists the units the reader enforces today (the Shield-Captain pair, Court of the Archon, Kabalite Trueborn, Preacher, and the free-slot units anchored to named units or to the game size: Servitors, Sub-Commander, Ethereal Guard, Cryptothralls, the Kroot escorts and Shaper, Spiritseer, Cultist Firebrand, the nine Genestealer Cults elites, Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood, Voidmaster, Hexmark Destroyer and Slaughterbound ("For each Lord or Skorpekh Lord, a Hexmark Destroyer can be chosen that does not occupy an elite slot.", "For every \"Eightbound\" unit, you may select one Slaughterbound without using up an Elite slot."; the Hexmark's anchor names are exact unit names, see `EXACT_ANCHORS`); the last wording is also read from an ability line such as "Concession: One unit of Crusaders can be selected for each Missionary or Preacher ..."). A game-size sentence keeps its rounding: "For every 500 points of game size" rounds down, "For each started 500 points" rounds up and the Commissar is anchored to Infantry selections (`infantryAnchored`). The older `compute...FreeSlots` functions in `src/engine/freeSlots.ts` still run for every other unit: move a unit into `TEXT_DRIVEN` (and delete its function) only when `npx tsx scripts/check_text_limits_shadow.ts` shows the reader reproduces it and a snapshot of every unit's slot usage is identical before and after. Never list a unit an old function already covers, it would be counted twice. A sheet that writes the limit in another wording is not read: ask the author for the usual sentence.

### Option groups from the sheet script: what the loader normalises (`src/data/loaders.ts`)

The script that turns the sheets into unit files writes every "Every X may..." line as a plain group, and the app cannot fix a sheet from the inside, so a few shapes are normalised when the faction loads. Do not hand-edit the generated unit files for these: add or adjust the rule in `loaders.ts`, and tell the sheet author when the sheet itself is wrong.

- `normaliseEveryModelPick`: a group headed "Every Mek Gun must select one weapon" is a pick for EACH model. Example: Ork Mek Gunz, size 1 to 2 used to keep ONE weapon; the group is now `per_model` and the weapon count and the price follow the unit size.
- `normaliseMustPickPerModel`: "Must pick one weapon from this list" on a unit of several models is a pick for EACH model (`every`), as on the Field Ordnance Battery. Example: the Knight Households Lancebreakers (teams of 1-4) came out of the script as one pick for all teams.
- `linkSharedCapGroups`: the sheet rule "Any number of models may do one of the following" is written as several groups. They get `shares_cap_with` (the indexes of the others) and `setOptionQty` in `src/store/army.ts` keeps the total at the unit size. Example: Boyz, "Replace their Choppa and Slugga with a Shoota" and "Be additionally equipped with a Shoota" together cannot pass 10 on a unit of 10.
- `requires_choice`: a swap for a weapon the model does not have yet (Boyz: "two Boyz equipped with a Shoota may swap it") stays on the card, greyed out and listing its choices with their prices, until the choice it needs is taken. Never hide a rule the sheet shows.
- `normaliseWeaponReferences`: an option that names a weapon ("Warp autopistol and Chainsword may be replaced") finds the unit's weapon whatever capitals or spaces the sheet used ("Warp Autopistol", "Shardlauncher "). Only what the engine reads (`replaces`, `removes_weapons`) is pointed at the weapon row's spelling; the names that are drawn stay as the sheet wrote them. Example: the Chaos Space Marines Tzaangors that swap to the Eldritch shield and Tzaangor blade now lose their Warp autopistol. Guard: `check_weapon_reference_spelling.ts`.

### Traits that are an upgrade, not a blanket bonus (`OPT_IN_TRAITS`, `src/store/army.ts`)

Space Marines "Purity above All" (Apothecary) and "Sons of Mars" (Techmarine), and Imperial Guard "Abhuman Auxiliaries", are a tick-box on each unit that uses them, and only those units pay. To add one, put its name in `OPT_IN_TRAITS` and, if it has a condition, in `optInTraitApplies`. Example: Sons of Mars is offered only on infantry that is not a character and can reach the Armory.

### A weapon boost bought by a sergeant (`championBoostSelIds`, `src/engine/resolver.ts`)

An Armory item such as the Ork "More Boom!" (+2 Strength) bought for the Nob or a Sergeant changes only HIS copy of the weapon: the resolver gives him a one-model row under his own name and leaves the squad's row alone. Who bought it is decided by who can: a price in `p_char` only, or a unit where only the champion has Armory access (Flash Gitz).

### Bringing the unit files up to date ("Run unit update")

The Inquisitor panel button starts the Action `update-units.yml`, which opens a pull request and never pushes to `main`. It only rewrites units; the Armory, Army Customisation, archetypes and psychic powers still follow the sheet by hand. After merging, raise the faction version in `src/data/factionCatalog.ts` only when those parts match too, and rename `Codex/<Faction> X.ods` (`node scripts/fetch_codex.cjs <faction>` tells you when the version moved).

### Guides for the complex cases

**1. "The app shows something different from the sheet"** (the Boyz report, November 2026)
1. Check what the player runs: the version badge in the top corner (for example `v1.88g`), then a hard refresh (Ctrl+Shift+R); the service worker can serve an old build.
2. Compare the sheet with the data: `node scripts/fetch_codex.cjs <faction>` says whether the live sheet moved; read the sheet's OPTIONS lines against the unit's `option_groups`.
3. Open the app, add the unit and read the card (in the browser pane, `get_page_text`). The data can match and the card can still hide a rule: look for `requires_choice`, `available_if`, `requires_trait`, `variant_link`.
4. Decide where it is wrong: the sheet (tell the author, never patch around it), a shape the script writes badly (`loaders.ts`), the card (`UnitCard.tsx`) or the engine (`resolver.ts`, `points.ts`).

**2. An option that depends on another choice** - which field to use
- The swap needs a weapon the model only gets from another group: `requires_choice` (Boyz: the Big shoota swap needs a Shoota).
- Taking this choice lowers the cap of another group: `reduced_when_selected` (Warbuggy: three small guns, one if it has a big gun).
- Two groups are really one sheet rule ("do one of the following"): `shares_cap_with` (Boyz: the two Shoota groups share the unit size).
- A model of the squad is promoted: `variant_link` (Boyz: one Boy becomes a Nob).
After the change, run the unit in the app and move every counter to its limit.

**3. Testing and pushing a change**
1. `npm run build` must pass. For a visible change, start the preview server, add the unit and read the card; never trust the data alone.
2. To push only some work while other commits stay local, make a worktree from `origin/main`, apply just those files, push from there, and keep your own branch as it is.
3. Do not push without the owner's yes, and raise the banner key and the revision letter at the push, not before.

### An Armory item that needs two picks, and a unit that does not use its slot

- **Two named picks in one item** (Eldar "Paragon of war": "It must chose two Exarch powers"): both names travel together in `ArmorySelection.chosenPower` as `"A + B"`. The Armory modal shows two selectors and will not add the item with one; `getActiveExarchPowers` in `src/engine/resolver.ts` splits the string. Use the same shape for any new item that must choose two things.
- **A unit that "does not use up a slot"** (Necrons Catacomb Command Barge: "Does not use up an HQ slot", one per Lord): write a `compute...FreeSlots` function in `src/engine/freeSlots.ts` that returns how many units are exempted and a note, and add it to `computeFreeSlotAdjustments`. The slot panel and the validator both read that one function, so the two can never disagree.

### Gitfinda — looking for a game (`api/_lib/gitfinda.js`, `src/components/GitfindaModal.tsx`)

A board where players post "I want a game" (army, Skirmish / Pitched / Epic, points, an IANA time zone and the times they are free), others browse and press **Match**, and each match gets a private chat. Built to Dominic's requirements document; **beta** — see `ki-gitfinda-beta-scope-01` for what it deliberately does not do yet (no email, no blocking).

| File | Job |
|---|---|
| `api/_lib/gitfinda.js` | **All the rules and all the SQL.** It receives `sql` as a parameter instead of importing it, so it can be tested against a real Postgres |
| `api/gitfinda/[action].js` | A thin route: logs the caller in, picks the action, turns a `Refusal` into JSON. It is the **12th and last** Vercel function the Hobby plan allows — fold a route into another before adding any more |
| `src/components/GitfindaModal.tsx` | Browse, Create, My posts, My matches + chat |
| `src/lib/gitfindaTime.ts` | Time zones: a slot is typed as wall-clock time in the poster's zone, stored as an instant, shown converted |
| `public/gitfinda/*.png` | The 9 clean icons from the mockup pack. The pack's faction emblems were NOT used (its README warns they may resemble existing iconography) — armies use `public/faction-symbols/` `logo.webp` / `logo-small.webp` is the goblin-on-a-rocket logo Dominic sent (black background, so it is drawn with `mix-blend-screen`). |

Things that are easy to get wrong:

- **Only `active` and `cancelled` are stored.** *Expired* (every slot has passed) and *Matched* (somebody matched) are derived when read — there is no job to run and nothing to keep in sync.
- **A refusal carries a translation key** (`gfErrArmy`, …) that the browser looks up, so the player reads it in their own language. A new refusal needs the key in `src/i18n/index.ts` (en, de, es) and `ru.json` / `ja.json`.
- **Never put `t` or an inline callback in a hook's dependencies.** `useT()` returns a new function on every render; doing it restarted the effects forever (an endless request loop and a chat that emptied itself). The component keeps the latest values in refs (`useLatest`).
- **The browser's army list is a copy of the server's** (`GITFINDA_ARMIES` / `ARMIES`); the test fails if they drift.

**Discord announcements.** When someone posts a game, `discordNotifier` can post a short message to the community's Discord through a webhook (`GITFINDA_DISCORD_WEBHOOK` in Vercel; **unset = off**, and the URL is a secret: never paste it in an issue or chat). The message id is stored in `gitfinda_posts.discord_message_id`; `discordRemover` deletes the webhook's own message when the game is cancelled, matched or expired (a 404 counts as gone). There is no cron slot left, so a **sweep** deletes finished games' messages a few at a time whenever somebody uses the board (at most once per 30 s per server instance), and `dropUserAnnouncements` runs before an admin deletes an account (the posts cascade, and the ids would be lost). The link in the message is `/?gitfinda=<id>`: `App.tsx` opens that very game after login.

Tests — run both after touching any of it:

```
npm i --no-save @electric-sql/pglite      # once; a dev-only Postgres that runs in memory
node scripts/_gitfinda_test.mjs           # every rule, against real SQL (118 checks, including the Discord notifier, remover, sweep and account deletion)
npx tsx scripts/_gitfinda_time_test.ts    # the time zone maths, including the daylight-saving edges
```

`_gitfinda_test.mjs` was checked by breaking the code on purpose (dropping the ownership check, the unique index…) and it failed where it should; do the same when you add a rule.

### When to edit legacy files

`legacies.ts` (top-level) is a thin cross-faction dispatcher — it controls **which disciplines and prayers the psychic modal shows** based on the active legacy, and which extra power a legacy always grants. Each faction's own legacy data (armory-access rules, mark restrictions, discipline/prayer maps) lives in that faction's `codex_<faction>/legacies.ts`, read through the dispatcher.

- **`codex_space_marines/legacies.ts`** — Edit this if:
  - You add a new SM legacy discipline that should be gated (add it to `SM_LEGACY_DISC_MAP` mapping discipline name → required legacy name).
  - You add a new prayer that only appears with Legacy of the Crusader (add it to `SM_CRUSADER_PRAYERS`).
  - You rename an existing SM legacy or discipline.
- **"All Psykers know the "X" psychic power in addition."** (Grey Knights, Genestealer Cults): nothing to edit. `legacyPowers` in the top-level `legacies.ts` reads the sentence and finds the power in the codex. Guard: `check_legacy_powers.ts`.
- **`codex_<faction>/legacies.ts`** — Edit this for a faction's Legacy armory-access rules or mark restrictions.

If you add a new faction with legacy-gated disciplines, create a `codex_<faction>/legacies.ts` file following the same pattern, wire it into `PsychicModal.tsx`, and register it in top-level `legacies.ts`'s `FACTION_LEGACY_NOTES` map if it also needs structured-note display.

### Data structure (per-faction folders)

Faction data lives in `data/parsed/<faction>/` — one folder per faction, not a flat directory of monoliths.

```
data/parsed/
  chaos_space_marines/
    units/<slot>/<unit>.json   one pure JSON per unit + units/index.ts (the only .ts)
    armory/
      general.json       Armory (general — all models access)
      mark_khorne.json   Mark-specific armory (Chaos factions only)
      legion_*.json      Legacy/chapter armory (one file per legacy)
    psychic/
      disciplines.json   Psychic disciplines array
      prayers.json       Prayers/incantations
      pacts.json         In-game mechanics (e.g. Blood Tithe, Daemonkin table)
    archetypes.json      { archetypes[], legacies[], traits[] }
    animosity.json       { animosity, allied }   <- only CSM/CD (marks animosity table)
    unit-notes.md        the header comments the old .ts files carried
  space_marines/         (same structure, no marks/animosity.json)
  horus_heresy_legiones_astartes/, horus_heresy_forces_of_the_machine_god/, legion_of_the_damned/   the three supplements (units/ + supplement.json)
  ...                    21 folders in all
```

The loader that assembles each faction's `FactionData` is **`src/data/loaders.ts`** — it imports the individual files with static string literals (required by Vite) and merges them. The engine receives exactly the same `FactionData` shape as before; only the file layout changed.

**Adding a new faction:**
1. Create `data/parsed/<faction>/` with a `units/` folder (see structure above) + `armory/general.json` at minimum.
2. Add optional sub-files (`archetypes.json`, `animosity.json` if the faction has marks, `psychic/`, more armory files) as needed.
3. Add a `case '<faction>'` in `src/data/loaders.ts` that loads the files and calls `asm(...)`.
4. Add the key to `FACTION_LOADERS` at the bottom of `loaders.ts`.
5. Register the faction in `src/data/factionCatalog.ts` (the `CATEGORIES` list that feeds the card grid, the admin availability toggles and the codex-version badges) and add its abbreviation / category to `src/components/FactionSymbol.tsx`.
6. Add engine rules if needed: `src/engine/codex_<faction>/` (resolver, archetypes, traits, legacies, validator). Also add the faction to `src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`) and, for the sheet update, to `UnwiseGetData/factions.csv`.

### Where to start / how to help

- **`OPEN_QUESTIONS.md`** (repo root) lists what the project needs help with: **rules questions**
  (an ambiguous rule that needs a canonical answer before it can be coded — you don't need to code to
  help) and **code issues** (engine/UI bugs a developer can fix).
- Open a GitHub issue with the matching template — **Rules question**, **Code issue**, **Data
  correction**, or **Bug report** (`.github/ISSUE_TEMPLATE/`). Answering a rules question unblocks the
  implementation; the maintainer wires it up.
- The in-app **Known Issues** panel (`src/data/known-issues.ts`) is the user-facing tracker; it and
  `OPEN_QUESTIONS.md` overlap on code issues but the latter also holds the unanswered rules questions.

### Structured rules effects & cost primitives (added v0.51–v0.52)

Some rules can't be expressed by the description text alone — they need structured fields the engine reads. **Watch the datasheet VERB when choosing the field.**

- **`OptionEffect`** (`types/data.ts`) — carried on a `Choice`, an `OptionGroup`, **or an `ArmoryItem`** (`item.effect`). Fields:
  - `stat_mod: [{ stat, delta }]` — e.g. `+6" M` from a jump pack.
  - `adds_unit_types: string[]` — **additive** type gain. Verb "**gains** the unit type X". The model keeps its existing type(s).
  - `set_unit_type: string` — **replacement** of the whole type line. Verb "**change** unit type **to** X".
  - `grants_abilities: string[]` — special rules granted (only what the datasheet states).
  - Effects are applied in `resolver.ts` (`applyEffect`) and are **de-duplicated against the model's base profile** — a type or ability the model already has is never re-added. Stats and quoted abilities of an armory item still come from `equipMods` (description parsing); `item.effect` only carries the type change.
  - **Type vs ability is not the same thing.** `"Jump Pack Infantry"` is a unit TYPE (gives Deep Strike); `"Jump pack"` is an ABILITY (does not). Model what the datasheet literally says.
- **`OptionGroup.per_model`** — set `true` on an inline option OR a regular `choices[]` group whose datasheet says "for +X points **per model**" (or "...receive one of the following upgrades **per model**"). The points engine then charges `inline_pts × unit size` (inline) or `choice.points × qty × unit size` (choices) instead of once for the whole unit. Flat one-off inline options (promote one Sergeant) and "every model may swap X" groups (whose `qty` already equals the chosen count) leave it unset.
- **`equipMods.ts`** — parses `+stat`, saves, and quoted abilities from an armory item's `desc`. It skips quoted unit-type words (they're handled by the type system) and de-duplicates granted abilities against the unit's base abilities.
- **Skirmish equipment caps** live in `validation/alliedArchetypeRules.ts` (inside the `eng.statCaps` block). They enforce the Missions-supplement restrictions: no gaining a 2+ armour save, 4+ or better invuln, T8+, a Damage-3 weapon, or more than one Unique armory item — all grounded in the Missions and Core Rules documents (`Codex/*.docx`). Add new caps here, not in the UI.

> **Encoding (mojibake):** when editing JSON or TS data by hand, keep files UTF-8. Garbled sequences like `â€"` (should be `—`) creep in from copy-paste; `scripts/_scan_mojibake.cjs` detects them. Don't paste from rich-text editors.

> **Proactive bug sweep:** `scripts/sanity_sweep.ts` imports the real production data/engine modules directly (run with `npx tsx scripts/sanity_sweep.ts`, no install needed) and flags structural red flags without waiting for a player bug report: dead option groups (`choices: []` on a constraint that expects real choices), `is_character`/`unit_type` contradictions, dangling unit-name references in `engine/archetypes`, dangling `slot_to_units` entries, `replaces` naming a weapon not on the unit, dangling `variant_link` references, and duplicate weapon names within one unit. It's a structural checker, not a rules checker — every hit still needs a human read before treating it as a confirmed bug (see the script's own header comments for known false-positive shapes). Re-run it after any data edit touching those fields, and especially before a release push.

> **Keeping the canon in sync:** `scripts/fetch_codex.cjs` downloads every faction spreadsheet straight from the author's Google Sheets (the links live in the hyperlink table inside `Codex/Custom40k Core Rules.docx`) and reports which of our `Codex/*.ods` copies are out of date, tab by tab. Run it bare to survey everything, or name factions to check just those. Adding `--apply` overwrites our copy — deliberately opt-in and per-faction, because **replacing a .ods means that faction is un-audited again and owes a full pass** (see the rule below). Never bulk-apply.

> **Keeping the RULES DOCUMENTS in sync:** `fetch_codex.cjs` covers the faction sheets and nothing else, so for a long time the three rulebooks could go stale with no signal at all — and did: our Core Rules copy sat at 1.262 while the live document had moved to 1.264. `scripts/fetch_docs.cjs` closes that. It pulls the Core Rules, Missions and Planetary Assault documents from their live Google Docs, compares the EXTRACTED TEXT rather than the file bytes (Google re-exports a different zip every time, so byte equality would report a change on every run), prints each document's `Rules version`, and exits non-zero if any of them differ. `--write` replaces the stale copies. Run it next to `fetch_codex.cjs` before any work that touches rules text — a rule quoted from a stale document is worse than no answer, because it looks right.

> **Auditing a faction against its sheet:** `scripts/ods_audit.cjs "Codex/<faction>.ods" <faction dir>` compares the spreadsheet with production unit by unit — model rows (name / min / max / stats / points), weapon profiles, the `equipped_with` sentence, and option-group choice names and prices — and prints the differences without writing anything. Add a unit name as a third argument to check just one. Read every line and decide each one: the sheet wins on FACTS, production wins on SEMANTICS, and the author's own typos (a stray trailing period, a copy-pasted unit name) show up here too. One spreadsheet artefact it already handles: a `No.` cell of `4-19` is stored as a DATE, so the tool reads the formatted text rather than the raw serial number — do not "fix" that in the sheet.


### Changelog vs Known Issues (important — split since v0.47)

These two files serve different purposes and must not be confused:

| File | What goes here |
|---|---|
| `src/data/changelog.ts` | Version history — one entry per release, English in `changelog.ts`, the other four languages in `changelog.i18n.json` |
| `src/data/known-issues.ts` | Bug and limitation tracking — status can be `known`, `investigating`, `fixed`, `by_design`, or `planned` |

**Before v0.47** both lived in `changelog.ts`. They are now separate. If you fix a known bug:
1. Open `src/data/known-issues.ts`, find the issue by its `id`, and set `status: 'fixed'`.
2. Add a line to the current version entry in `src/data/changelog.ts` describing the fix.

Do **not** edit `changelog.ts` to update issue statuses — it no longer contains `KNOWN_ISSUES`.

House rules the maintainer follows, so a PR does not trip over them:

- **A new version is cut only when the maintainer says so**; `CHANGELOG[0].version` is the version number.
  Extra fixes go into the current entry (at most two entries per day, grouped by topic).
- **The landing-page announcement shows only the current version's own fixes**, one clause per row, in all five
  languages. Bumping `ANNOUNCEMENT_KEY` re-shows it to everybody who dismissed it, so a styling change does not
  bump it.
- **Changelog entries older than 30 days are pruned** now and then (git keeps the history); fixed Known Issues
  of that age are hidden.
- **Changelog text is always English first**; anything a player will forward (a question for the author) is
  written in plain English.

### TypeScript conventions

- No `any` — use the types in `src/types/`
- Zero TypeScript errors required — `npm run build` must pass
- Prefer narrow types over wide ones; add to `src/types/` if a shape recurs
- No new dependencies without prior discussion in an issue

### Adding a missing data file to an existing faction

Many factions have some files still empty or missing. If you want to fill in data for a faction — for example adding its psychic disciplines, a legacy armory, or its archetypes — use the templates below. After creating or editing any file, run `npm run build` to confirm the JSON is valid.

**`archetypes.json`** — archetypes, legacies, and traits for this faction:
```json
{
  "archetypes": [
    {
      "name": "Archetype Name",
      "desc": "Full rule text from the Army Customisation sheet, exactly as written."
    }
  ],
  "legacies": [
    {
      "name": "Legacy Name",
      "desc": "Full rule text."
    }
  ],
  "traits": [
    {
      "name": "Trait Name",
      "desc": "Full rule text.",
      "pts_unit": "5",
      "pts_char": "0",
      "pts_monster": "5",
      "pts_veh": "5"
    }
  ]
}
```
> Trait cost columns: `pts_unit` = normal models, `pts_char` = character models, `pts_monster` / `pts_veh` = Monstrous Creatures & Vehicles (shared column). Use `"-"` for unavailable, `"5*"` for per-Wound/HP costs.

**`animosity.json`** — marks animosity / allied compatibility table (only factions with marks: CSM, CD):
```json
{
  "animosity": {},
  "allied": {}
}
```

**`armory/legion_<name>.json`** — a chapter, legacy, or sept armory:
```json
{
  "name": "Legacy of the Example",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
After creating this file, register it in `src/data/loaders.ts` — find the faction's `case` and add the new import + key to the `legions` object passed to `asm()`.

**`armory/mark_<god>.json`** — a Chaos mark-specific armory (Chaos factions only):
```json
{
  "name": "Mark of Khorne Armory",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
Register it in `loaders.ts` under the faction's `marks` object.

**`psychic/disciplines.json`** — psychic discipline definitions:
```json
[]
```

**`psychic/prayers.json`** — prayers / incantations:
```json
[]
```

> **After adding any file:** open `src/data/loaders.ts`, find the faction's `case`, and make sure the new file is imported and passed to `asm()`. Files that are never imported by the loader are never loaded by the app — the file alone is not enough.
3. Verify that `npm run build` passes and the faction loads in the app

### Events & Leagues (`api/events/[action].js`, `src/components/EventsModal.tsx`)

Organiser-run events and leagues, built to the author's requirements doc. Three tables:
`events`, `event_players`, `event_games`.

Three things the design settles up front, so they are not re-argued in a review:

- **An event and a league are the same row.** Everything except the standings is identical, so
  `is_league` only decides whether standings are generated. A separate table would have duplicated
  registration, approval and list assignment.
- **A reported game does not count until the OPPONENT confirms it**, and only the opponent can —
  not the organiser, or the confirmation would mean nothing. A rejected report becomes `disputed`
  and stays visible to the organiser rather than disappearing.
- **Standings are derived, never stored.** A stored table drifts the moment a game is disputed or
  corrected, and nothing here is expensive enough to cache.
- **When is registration open? One answer, `api/_lib/registration.js`.** The dates are the default and registration may not outlast the start, leagues included; the organiser can open it by hand for as long as they want (`events.reg_reopened_until`), and that wins until it passes. Joining, swapping the entered list, editing that saved army and reading a rival's list all ask it. Check, on the real endpoints and an in-memory Postgres: `node scripts/check_event_registration.cjs`.
- **An invitation is the only way into a private event** (`invite` in `api/events/[action].js`, `src/components/EventInvite.tsx`). Its code goes to the organiser and to no other answer. Check: `check_event_registration.cjs`.
- **Folders of the saved armies.** A folder is a name on the list (`rosters.folder`, `api/_lib/rosterFolders.js`); it exists while a list carries it. Filter, order and grouping are in `src/utils/rosterList.ts`, the screen pieces in `src/components/RosterFolders.tsx`. Check: `check_roster_folders.ts`.

`is_test` + the `reset-test` action exist because the feature is meant to be run closed first, with
invented players and lists, then wiped before it opens. That wipe is a real operation from day one
rather than a manual database clean-up.

**The module is alpha-gated**: the landing-page button is disabled for everyone except admins, the
same pattern Campaign uses.

**⚠ Before adding any endpoint under `api/`, read the note on the Vercel function cap below.**

### The 12-function cap (`api/`)

Vercel's Hobby plan caps a deployment at **12 serverless functions** and `api/` sits exactly at 12.
Files under `api/_lib/` are imported, not routed, so they do not count. This is why several routers
are `[action].js` files with a `switch` instead of one file per endpoint.

Adding a new endpoint means **freeing a slot first**. Check with:

```bash
find api -name "*.js" -not -path "api/_lib/*" | wc -l
```

### Rules-model digests (`src/data/rules-model/<faction>.md`)

Each audited faction has a Markdown digest in `src/data/rules-model/` (template: `_TEMPLATE.md`).
It records the faction's keyword vocabulary, wargear-gating rules, points model, per-slot datasheet
option-semantics, and an engine gap-check, all validated against the canonical source HTML and the
production JSON. These are reference documents for contributors and the engine — not loaded by the
app. When you audit or correct a faction's data, update its digest so it stays in sync.
Cross-faction supplements use the same folder and naming (e.g. `escalation.md` for the
Escalation / Lords of War supplement).

### Translations

If you add a UI string, add it for all five languages: EN / DE / ES in `src/i18n/index.ts` (plus the key in the `TranslationKey` union) and RU / JA in `src/i18n/ru.json` and `ja.json`. Never draw a raw English engine value in a component (`{x.name}`, a slot, a unit type, a validator message): use `nm()`, `slotLabel`, `unitTypeLabel`, `T()` and the helpers listed under *Names in katakana*. Machine translation is acceptable; native speaker review is welcome.

> **German translations:** use official Games Workshop German terminology, not literal translations. Slot names follow GW convention: `Standard` (Troops), `Elite` (Elites), `Sturm` (Fast Attack), `Unterstützung` (Heavy Support). Stat abbreviations: `Reichw.` (Range), `DS` (AP), `SW` (Damage). Armory is `Rüstkammer`, not `Waffenkammer`.

---

## Pull request checklist

Before opening a PR, confirm:

- [ ] `npm run build` passes with zero TypeScript errors
- [ ] The change is scoped to one thing (one unit, one bug, one feature)
- [ ] New UI strings have translations in all five languages (EN / DE / ES / RU / JA)
- [ ] You did not hand-edit a sheet-owned unit field (see *Who owns which field*); a sheet mistake is reported to the author instead
- [ ] If you touched the resolver, points or a data shape, you ran the guard for it (see the table in *Guards*) and, for shared arithmetic, diffed `_snap_profiles.ts` before/after
- [ ] A new script you want kept is added with `git add -f` (the folder is git-ignored); `git status` is checked before committing, never `git stash`
- [ ] If a known issue is fixed, the `status` in `src/data/known-issues.ts` is updated to `'fixed'`
- [ ] The PR description explains what changed and why (a link to the relevant issue is enough)

PRs that do not pass the build check will not be reviewed until they do.

---

## License

By contributing, you agree that your contributions will be licensed under the same [CC BY-NC-SA 4.0](LICENSE) license as the rest of the project.

## Unit auto-update (Inquisitor button)

`UnwiseGetData/update_units.py` downloads every faction's Google Sheet (`factions.csv` lists the sheet ids) and rewrites the **sheet-owned** keys of each unit file in `data/parsed/<faction>/units/` — name, models, variant models, min cost, default size, equipped with, weapons, abilities, unit type, is_monster and keywords. It never creates units and never touches `option_groups`, the flags (`has_armory_access`, `is_character`, …), the Armory, archetypes, psychic powers or prayers.

- **Run it from the app:** Inquisitor panel → Factions → *Unit auto-update* → **Run unit update**. That starts `.github/workflows/update-units.yml` (GitHub Actions), which runs the script, then `scripts/check_unit_update.cjs` (blocking problems: invalid JSON, non-text abilities, a lost `variant_models` key, empty models) and `scripts/sync_codex_versions.cjs` (moves the version badge in `src/data/factionCatalog.ts` when a sheet title changed), builds the app and opens a **pull request**. Nothing reaches `main` without a person merging it.
- **Server setup (one-off):** the Vercel project needs `GITHUB_DISPATCH_TOKEN` (fine-grained token for this repository with *Actions: read and write*); the repository needs *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*.
- **Run it locally:** `cd UnwiseGetData && python update_units.py` (Python 3.12+; `pip install openpyxl pandas requests simplejson`), then `node scripts/check_unit_update.cjs`.
- **Price tracking:** after an update, `cd UnwiseGetData && python price_tracker.py` records every price (each model, each option choice) in `UnwiseGetData/price_tracking/prices.json` next to what the points calculator says for the same stats (`price_calculator.py`, tables in `price_tables.json`, copied from `Codex/Points calculator_v5.5.xlsx`), and writes `price_tracking/changes.md` against the previous run: stats changed but the price did not, prices changed, new and removed units. The formula prices stats only (special rules are priced by hand), so a gap is a question for the designer, never an automatic correction. `python price_calculator.py` checks the formulas against the workbook's sample row. Nothing in `data/parsed` is modified.
- **Core Rules glossary:** after a new Core Rules version (`node scripts/fetch_docs.cjs --write`), `node scripts/gen_core_rules.cjs` reads the model and weapon abilities from the rulebook into `src/data/coreRules.generated.json` and appends a dated entry to `docs/core-rules-changelog.md` for every rule added, removed or reworded. `npx tsx scripts/check_core_rules_drift.ts` lists the rules whose text differs from the hand-written glossary in `src/data/coreRules.ts`. Codex rules are not generated: a codex overrides the Core Rules (FAQ 5).
- **Free Veteran abilities:** a character whose text says "can assign (a | two) free Veteran abilit(y|ies) to himself and a friendly unit" (Custodes Shield-Captain, Chaos Lieutenant, SM/GK Captain, Lieutenant, Centurion...) gets a picker on its card. `src/engine/freeVeterans.ts` reads the cap from that text and the options from the faction Armory items of category `veteran`; the choice is stored in `RosterEntry.freeVeterans` and the resolver grants it like a bought Veteran ability. Check: `npx tsx scripts/check_free_veterans.ts`.
- A file in `data/parsed/.../units/` must be named after its unit (`foetid_virion.json`), or the script cannot find it.
- It covers the 19 codices **and** the two Horus Heresy supplements (their folders; the app keys stay `horus_heresy` / `legio_titanicus`). Each sheet needs a line in `UnwiseGetData/factions.csv`, and a tab name over 31 characters has to be in the script's too-long-names list.
- **The pull request's checks sit at "action required"** because the bot opened it: a maintainer approves the run (or changes *Settings → Actions → General → Fork pull request workflows*), then merges. The PR body lists, unit by unit, what changed.
- **A unit update that makes a card worse is a sheet question** (a table the script splits into one ability per cell, a weapon header without `*`, a swap option whose weapon has no row). Report it to the author with the tab and the row; do not hand-edit the unit file, the next update undoes it. The Orks' ability tables are the worked example: they now arrive as one ability with the rows on separate lines, and ability text keeps its line breaks on the card and in the Print View.
- `node scripts/fetch_codex.cjs --apply <faction>` overwrites our local `Codex/*.ods` copy and marks that faction un-audited; do not run it just to look.
