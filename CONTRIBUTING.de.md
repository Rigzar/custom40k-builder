# Beitragen zum Custom 40k Builder

**Andere Sprachen:** [English](CONTRIBUTING.md) · [Español](CONTRIBUTING.es.md) · [Русский](CONTRIBUTING.ru.md) · [日本語](CONTRIBUTING.ja.md)

Danke, dass du den Builder verbesserst. Diese Anleitung erklärt alles, was du brauchst – egal ob du Datenfehler korrigierst, Übersetzungen verbesserst, Artwork einreichst, Bugs meldest oder neuen Code schreibst.

---

## Inhaltsverzeichnis

1. [Schnellstart](#schnellstart)
2. [Fehler melden](#fehler-melden)
3. [Datenkorrekturen (kein Code nötig)](#datenkorrekturen-kein-code-nötig)
4. [Übersetzungen](#übersetzungen)
5. [Artwork beitragen](#artwork-beitragen)
6. [Code-Beiträge](#code-beiträge)
7. [Pull-Request-Checkliste](#pull-request-checkliste)

---

## Schnellstart

```bash
git clone https://github.com/Rigzar/custom40k-builder.git
cd custom40k-builder
npm install
npm run build   # muss ohne Fehler durchlaufen
```

> **`scripts/` steht in der `.gitignore`**: der Ordner enthält die Entwicklungswerkzeuge des Maintainers. Eine kleine Auswahl ist absichtlich versioniert (`git add -f scripts/<name>`): die Guards (`check_*.ts` / `.cjs`), die Blatt-Werkzeuge (`fetch_codex.cjs`, `unit_sync.cjs`, `check_unit_update.cjs`, `sync_codex_versions.cjs`, `convert_*.cjs`) und einige Tests (`_gitfinda_test.mjs`, `_gitfinda_time_test.ts`, `_headers_test.ts`, `_ja_names_test.ts`, `_tts_*.ts`). Weitere Skripte, die dieser Leitfaden nennt, liegen nur beim Maintainer: frag in einem Issue danach. TypeScript-Skripte laufen mit `npx tsx scripts/<name>.ts`.

> **`npm run dev` nicht ausführen** – nutze `npm run build`, um Fehler zu prüfen. Die App kannst du anschließend über `dist/index.html` aufrufen oder direkt unter https://custom40k-builder.vercel.app testen.

---

## Fehler melden

Nutze GitHub Issues und wähle die passende Vorlage:

- **Bug report** – etwas funktioniert falsch (falsche Punkte, Option wird nicht angezeigt, Absturz)
- **Data correction** – Werte einer Einheit stimmen nicht mit den Regeln überein

Gib dabei immer an:
- Fraktion und Einheitenname
- Was du erwartet hast und was stattdessen passiert
- Bei Datenfehlern: die Seite oder den Abschnitt im Regelwerk als Quelle

---

## Datenkorrekturen (kein Code nötig)

Das ist die wirkungsvollste Art beizutragen. Jede Fraktion liegt in einem eigenen Ordner:

```
data/parsed/<fraktion>/
  units/              <- eine reine .json pro Einheit (alle Fraktionen)
    troops/
      traitor_guard.json  <- eine Einheit: nur JSON, kein import/export
    hq/  elites/  ...      <- ein Ordner pro Slot
    index.ts           <- die EINZIGE .ts: importiert alle .json, exportiert faction, slot_to_units, units
  unit-notes.md       <- (manche Fraktionen) die alten Kopfkommentare, die JSON nicht aufnehmen kann
    index.ts          <- baut slot_to_units + units der Fraktion zusammen
  armory/
    general.json      <- allgemeine Ruestkammer (alle Modelle)
    mark_khorne.json  <- zeichenspezifische Ruestkammer (Chaos-Fraktionen)
    legion_*.json     <- Kapitel-/Legacy-Ruestkammer (eine pro Legacy)
  archetypes.json     <- Archetypen, Legacies, Traits
  animosity.json      <- Mal-Animositaets-Tabelle / Verbuendeten-Matrix (nur Fraktionen mit Malen: CSM, CD)
  psychic/            <- Disziplinen, Gebete, Daemonkin
```

> **Alle Fraktionen nutzen dasselbe Layout: reines JSON.** Jede Einheit ist eine `.json` ohne `import` und `export`,
> und der Ordner hat genau EINE `.ts`, `units/index.ts`, die alle importiert. Der Grund ist das Werkzeug: der
> Mitarbeiter des Codex-Autors aktualisiert die Daten automatisch aus den Tabellen und kann das nur bei einer
> Datei, die zu 100 % JSON ist. Zum Bearbeiten einer Einheit oeffne ihre `.json`. JSON kennt keine Kommentare, die
> Kopfnotizen der alten `.ts` stehen deshalb in `data/parsed/<fraktion>/unit-notes.md` (Tyraniden: `units/NOTES.md`).
> Zum HINZUFUEGEN einer Einheit braucht es ZWEI Dinge: ihre `.json` und je einen `import` plus einen
> `units`-Eintrag in `units/index.ts` (und ihren Namen unter dem richtigen Slot in `slot_to_units`).
> `node scripts/convert_units_to_json.cjs <fraktion>` konvertiert eine Fraktion im alten Format (Trockenlauf
> als Standard). Fuehre den Konverter oder die Update-Skripte nicht ohne Rueckfrage auf deinen Daten aus.
>
> `node scripts/unit_sync.cjs "Codex/<fraktion>.ods" <fraktion>` vergleicht eine aktualisierte Tabelle mit den Einheitendateien und gibt jede Abweichung bei Punkten, Werten und Waffen aus (`--write` wendet sie an, `--equipped` schreibt auch den Satz "equipped with" um, wenn alle Eintraege bekannte Waffen sind). Optionsgruppen und Faehigkeitstexte fasst es nie an: die muss ein Mensch verdrahten.

Die beiden Horus-Heresy-Ergänzungen folgen demselben Layout in `data/parsed/horus_heresy_legiones_astartes/` und `data/parsed/horus_heresy_forces_of_the_machine_god/` und `data/parsed/legion_of_the_damned/` (plus eine `supplement.json` für die Rüstkammer und die Nicht-Einheiten-Teile). **Die Fraktionsschlüssel der App entsprechen nicht immer den Ordnernamen** (`horus_heresy`, `legio_titanicus`): `src/data/loaders.ts` ist die einzige Stelle, die sie zuordnet.

### Wer welches Feld schreibt — und was tun, wenn das Blatt falsch ist

Einheitendateien werden **nicht alle von Hand geschrieben**. Die Google-Tabellen des Autors sind die Quelle der Wahrheit für die Fakten jedes Datenblatts, und `UnwiseGetData/update_units.py` (siehe *Einheiten-Auto-Update* am Ende) schreibt sie neu. Die Aufteilung:

| Schreibt das Blatt-Update (**nicht** von Hand ändern) | Schreiben Menschen (frei bearbeiten) |
|---|---|
| `name`, `models` (Werte, Punkte, min/max), `variant_models`, `min_cost`, `default_size`, `equipped_with`, `weapons`, `abilities`, `unit_type`, `is_monster`, `keywords` | `option_groups`, die Flags `has_armory_access` / `champion_has_armory` / `is_character` / `is_psyker` / `advisor`, `armory/`, `archetypes.json`, `psychic/`, Engine-Regeln |

**Ist ein Wert aus der linken Spalte falsch, ist das BLATT falsch: sag es dem Autor, flicke nicht das JSON.** Eine Handänderung überschreibt das nächste Update, und ein Workaround in der Engine versteckt einen Fehler, den der Autor in einer Zelle behebt. Nenne genau Tab und Zeile (*„Tau Hammerhead: der Railgun-Kopfzeile fehlt das `*`“*) und schick es im Issue oder auf Discord. Beispiele, was zu melden ist: eine Waffen-Kopfzeile ohne ihr `*` (die Modi verknüpfen sich nicht), ein Name, der auf einem Tab zweimal verschieden geschrieben ist (`Servoarm` / `Servo arm`), eine Tauschoption, die eine Waffe nennt, die die WEAPON-Tabelle der Einheit nicht definiert, eine Zelle mit Text, der in eine andere Spalte gehört. Die **Daten-Guards** (`check_*.ts`) gelten für *unseren* Code und *unsere* Felder; bring keinem bei, einen Blattfehler zu akzeptieren.

Admin-„Datenkorrekturen“ (Inquisitor-Panel) der Art Punkte, Wert oder Waffe werden für die 19 Fraktionen, die das Skript schreibt, ignoriert (`applyDataOverrides(data, list, sheetOwned)`): dort gilt das Blatt. Für die Horus-Heresy-Ergänzungen, Legio Titanicus und Escalation gelten sie weiterhin.

### Eine NEUE Einheit hinzufuegen

Eine Einheit existiert erst, wenn sie an **zwei** Stellen steht. Ein Name, der nur an einer steht, ist unerreichbar.

1. **`data/parsed/<fraktion>/units/<slot>/<einheit>.json`** — das Datenblatt selbst.
2. **`data/parsed/<fraktion>/units/index.ts`** — **ZWEI** Eintraege, und dieser Schritt wird vergessen:
   - eine Zeile `import dactylis from './heavy_support/dactylis.json';` und in der `units`-Map: `"Dactylis": dactylis as Unit,`
   - in `slot_to_units` unter dem richtigen Slot: `"Dactylis",`

**Ein Name in `slot_to_units` ohne Eintrag in der `units`-Map erscheint im Katalog und loest sich
zu nichts auf.** Ein orkischer Lord of War war so monatelang unerreichbar.

**Der Name muss ueberall EXAKT uebereinstimmen**, Grossbuchstaben eingeschlossen: der `"name"` der
Einheit, der `"name"` jeder Modellzeile, der Schluessel der `units`-Map und der Eintrag in
`slot_to_units`. Die Engine sucht die Einheit ueber diese Zeichenkette.

**Lies die Statuszeile gegen ihre Spaltenkoepfe.** Das Blatt lautet
`No. | NAME | M | WS | BS | S | T | W | I | A | LD | SV | POINTS`, und `T W I A LD` stehen direkt
nebeneinander: beim Dactylis waren Wunden und Moral vertauscht. `No.` ist die Truppgroesse, `1-2`
heisst also `min: 1, max: 2`.

**Eine Waffe mit `*` hat Profile darunter**, jedes ein eigener Eintrag `"<Waffe> - <Profil>"`.
Kopiere ein Profil nach dem anderen entlang seiner Zeile und niemals die Faehigkeitsliste eines
Profils auf ein anderes: zwei kamen mit denen des Nachbarn und verloren dadurch ihr `AT(2)`. Eine
Faehigkeit mit nicht geschlossener Klammer (`Suppression(3`) loest sich zu nichts auf, denn gesucht
wird nach exaktem Text.

**Uebernimm "may select any number of Basic and Advanced Biomorphs (see Armory)"** nicht in die
Optionen der Einheit. Das liegt im Arsenal der Fraktion und wird von der App ergaenzt. In
`option_groups` gehoeren nur Optionen, die das Datenblatt selbst nennt, mit ihren Preisen.

**Pruefen ohne Node:** lies deine Datei Feld fuer Feld neben dem Blatt und oeffne dann den Tab
"Files changed" des PR, um alle drei Dateien von oben zu bestaetigen. Fehlt `units/index.ts`, ist
die Einheit nicht verbunden. Schreib in den PR, wenn wir sie vor dem Merge durch den
Codex-Vergleich laufen lassen sollen.


### Vorgehensweise

1. Navigiere zu `data/parsed/<fraktion>/units/<slot>/` und oeffne die passende `.json`-Datei.
2. Das Objekt nutzt die Feldnamen der Tabelle unten. JSON kennt keine Kommentare: braucht eine Einheit eine Notiz, gehoert sie in `unit-notes.md` neben `units/`.
3. Vergleiche die Felder mit deinem Regelwerk.
4. Korrigiere, was falsch ist, und fuehre dann `npm run build` aus.
5. Erstelle einen Pull Request.

### Zu pruefende Felder

Die Felder der Spalte „vom Blatt“ oben stehen hier, damit du weißt, worauf du beim Prüfen eines Blatts achtest; melde Unterschiede, bearbeite sie nicht. `option_groups`, die Flags, `armory/` und `archetypes.json` behebst du selbst.

| Feld | Was pruefen |
|---|---|
| `models[].points` | Punktekosten pro Modell |
| `models[].min` / `models[].max` | Mindest- und Hoechstanzahl an Modellen |
| `models[].stats` | M / WS / BS / S / T / W / A / Ld / Ruestung |
| `weapons[]` | Alle Waffenprofile vorhanden; korrekte S / DS / SW / Faehigkeiten |
| `option_groups[]` | Beschriftung passt zum Regelwerk; alle Optionen vorhanden; korrekte Punktekosten |
| `option_groups[].per_model` | `true` setzen wenn Header sagt "for +X points **per model**" oder "the entire squad may receive one of the following... **per model**" — gilt sowohl für Inline-Optionen (`inline_pts`) als auch für normale `choices[]`-Gruppen; ohne es wird der Preis einmalig für die ganze Einheit berechnet statt mit der Truppgröße zu skalieren |
| `option_groups[].replaces` | Den/die exakten Waffennamen angeben, die durch diesen Tausch entfernt werden. Erforderlich bei jeder Gruppe, die die alte Waffe aus der Waffentabelle entfernen soll -- ohne dieses Feld werden BEIDE Waffen angezeigt. Bei einer Waffe mit mehreren Profilen (z.B. "Taser lance - Charge" / "Taser lance - Melee") jeden Profilnamen einzeln angeben, nicht das gemeinsame Praefix -- der Abgleich erfolgt exakt, nicht gekuerzt. **Falle**: Eine Auswahl, deren Name exakt dem einer immer angezeigten Basiswaffe entspricht, blendet diese Waffe standardmaessig aus -- einer rein additiven Auswahl (die zusaetzliche Exemplare einer bereits in `equipped_with` vorhandenen Waffe gewaehrt) niemals denselben Namen wie dieser Basiswaffe geben. |
| `option_groups[].choices[].name` (mit Mengenpraefix) | **Niemals** eine Auswahl "two X" / "2 X" / "four X" usw. benennen -- die Waffentabellen-Filterung vergleicht den Namen der Auswahl exakt mit dem Waffennamen, ein Mengenpraefix passt also nie, und die Waffe wird unbedingt angezeigt, selbst wenn sie nicht gekauft wurde. Die Auswahl auf den blossen Einzahl-Waffennamen umbenennen (der Header-Text vermittelt "beide"/"zwei"/usw. bereits); der Preis bleibt unveraendert. |
| `is_character` / `is_vehicle` / `is_psyker` | Klassifizierungsflags der Einheit |
| `champion_has_armory` | Nur `true`, wenn der Champion eigenstaendig auf die Ruestkammer zugreifen kann |
| `advisor` | Nur `true` fuer Berater-Einheiten (z.B. Kommissar) |
| `abilities[]` | Faehigkeitentext vollstaendig und korrekt |
| `unit_type` | Kanonische Schreibweise der Kernregeln verwenden: `Infantry`, `Bike`, `Character Model`, `Jet Bike`, `Jump Pack Infantry`, `Monstrous Creature`, `Monstrous Infantry`, `Walker`, `Flyer`, `Vehicle` |

### Einschraenkungstypen fuer `option_groups`

| `constraint.type` | Bedeutung |
|---|---|
| `one` | 0 oder 1 Auswahl aus der Liste (haeufigster Typ) |
| `every` | Jedes Modell waehlt unabhaengig -- Kosten pro Modell |
| `per_n` | M Auswahlen pro N Modelle (`constraint.per_n` gibt N an, `constraint.count_per_n` gibt M an -- z.B. "fuer je 3 Modelle darf 1 tauschen" ist `per_n:3, count_per_n:1`) |
| `fixed_max` | Bis zu N Auswahlen insgesamt (`constraint.max` gibt N an) |
| `fixed_max` + `reduced_when_selected` | Die Obergrenze sinkt auf ein kleineres `max`, sobald eine andere Gruppe (`if_group`, per Index) eine Auswahl hat — z. B. Warbuggy: 3 kleine Waffen, aber 1 mit grosser Waffe |
| `per_n` bei einer Gruppe ohne choices mit `inline_pts` | Gezaehltes Kaestchen: ein Stepper bis zur Anzahl der N-Modell-Bloecke, Preis pro Anzahl — z. B. ein Vox pro Heavy Weapons Team |
| `mark` | Auswahl des Chaos-Zeichens |
| `veteran` | Veteranen-Faehigkeitsslot |
| `unique_upgrade` | Einheitenbezogene Einzigartigkeitsbeschraenkung |

Drei Flags der Gruppe selbst, keine Beschränkungstypen: `per_model: true` (die Kosten wachsen mit dem Trupp; Beispiel: Mek Gunz), `shares_cap_with: [n]` (die Gruppen einer Sheet-Regel teilen sich die Einheitengröße; Beispiel: die zwei Shoota-Gruppen der Boyz) und `independent_choices: true` (jede Wahl hat eine eigene Obergrenze statt eines gemeinsamen Topfs — die Tyraniden-Biomorph-Listen, bei denen das alte gemeinsame `max: 16` die ANZAHL DER OPTIONEN war, keine Regel). `variant_link` bindet eine Gruppe an eine Beförderung in `variant_models` (Spanna, Overlord, Veteranen-Sergeant); `applies_to_model` begrenzt einen Tausch auf eine Modellzeile. **Neue Wahlmöglichkeiten kommen ans ENDE einer Liste**: eine gespeicherte Armee hält den INDEX der Wahl, und Umsortieren verschiebt Auswahlen stillschweigend.

### Eine Waffe, ein Arsenal-Objekt, einen Archetyp, einen Trait oder ein Legacy hinzufuegen

**Das Wichtigste zuerst: eine Regel aufzuschreiben bewirkt noch nichts.** Die meisten leben an ZWEI
Stellen — den DATEN, die sie erscheinen und bepreisen lassen, und der ENGINE, die sie wirken
laesst. Ein Durchgang durch alle aufgeschriebenen Fraktionsregeln fand 56, auf die nichts in der
App je schaute. Viele davon gehoeren als Fließtext dorthin, aber vier waren echte Fehler: ein
Relikt, das nichts verlieh, eine Rettung, die 13 Datenblaetter nie bekamen, eine armeeweite
Verbesserung, die kostenlos war, und eine Bedingung, die bloße Zierde war.

`node scripts/audit_faction_rule_coverage.cjs <fraktion>` listet die Regeln, auf die die Engine
nicht reagieren kann.

**Eine Waffe auf einem Datenblatt** gehoert in dessen `weapons[]`. Traegt sie auf dem Blatt ein
`*`, ist jedes Profil ein eigener Eintrag `"<Waffe> - <Profil>"`. Ersetzt eine Option eine Waffe,
braucht die Gruppe `replaces` mit dem exakten Waffennamen — jedes Profil einzeln — sonst werden
alte und neue Waffe angezeigt. Niemals Mengen in einen Optionsnamen schreiben ("zwei Flammenwerfer"):
verglichen wird exakt gegen den Waffennamen, und die Waffe erscheint dann ungekauft.

**Ein Arsenal-Objekt** gehoert in `armory/general.json` (oder `mark_*.json` / `legion_*.json`).
Uebernimm die Preisspalten wie auf dem Blatt: NORMAL / CHARACTER MODELS / MONSTROUS CREATURES &
VEHICLES — die dritte gilt monstroesen **Kreaturen** und Fahrzeugen, nicht Monstrous Infantry.
Uebernimm den Beschreibungstext woertlich, denn die Engine liest ihn: `Unique` mit großem U heißt
einmal pro Armee, und sowohl "can be taken multiple times" als auch "every enhancement is unique
per army" werden aus diesem Text gelesen. Ein Objekt, dessen Text eine Faehigkeit in
Anfuehrungszeichen nennt, verleiht sie automatisch.

**Ein Archetyp** ist ein Eintrag in `archetypes.json` UND eine Regel in
`src/engine/archetypes/index.ts` (`ARCHETYPE_RULES`). Das JSON allein macht ihn waehlbar und sonst
nichts. Seine `notes` werden dem Spieler gezeigt und verleihen nichts; alles, was wirklich
geschehen soll — ein Slot-Wechsel, eine Obergrenze, eine verliehene Faehigkeit — ist ein Feld des
Regelobjekts. Drei Inquisition-Archetypen loesen bis heute zu gar keiner Regel auf.

**Ein Trait** ist ein Eintrag in `archetypes.json` UND Effekte in der `traits.ts` der Fraktion
(`TRAIT_EFFECTS`). Seine drei Preisspalten entsprechen denen des Arsenals, und ein `*` bedeutet
Kosten pro Wunde oder Strukturpunkt. Jeder Effekt traegt `applies_to` — `all`, `creature`,
`vehicle`, `character`, `infantry`, `monster` oder `psyker` — und dieser Geltungsbereich entscheidet,
wer ihn bekommt. Ein Trait ohne Eintrag in `TRAIT_EFFECTS` ist waehlbar, kostet Punkte und bewirkt
nichts.

**Ein Legacy** ist ein Eintrag in `archetypes.json`, dessen `armory_key` mit dem Schluessel der
Fraktion in `src/data/loaders.ts` **uebereinstimmen muss**; weichen sie ab, erscheint der
Arsenal-Tab nie. Haelt eine Fraktion alle Legacy-Relikte in einer Datei, traegt jedes Relikt seine
Einschraenkung im eigenen Text ("Alaitoc only.", "Ymyr Conglomerate only."), und die Sperre wird
aus der Beschreibung des Legacy selbst abgeleitet — beide Saetze muessen exakt uebernommen werden.

**Eine ganze Fraktion** ist kein bloßer Datenabwurf: sie braucht ihren Ordner, einen Eintrag in
`src/data/loaders.ts` sowie eine Zeile und eine Spalte in der Verbuendetenmatrix in
`src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`). Bitte vorher ein Issue eroeffnen.

### Ruestkammer-Dateistruktur

`armory/general.json` enthaelt Waffen, Ausruestung und Daemonwaffen. Zeichenspezifische Ruestkammern (`armory/mark_khorne.json` usw.) und Kapitel-/Legacy-Ruestkammern (`armory/legion_*.json`) folgen derselben Struktur:

```json
{
  "name": "Ruestkammername",
  "weapons": [...],
  "equipment": [...],
  "daemon_weapons": []
}
```

Das Feld `armory_key` in jedem Legacy-Eintrag in `archetypes.json` **muss** mit dem Schluessel in `src/data/loaders.ts` fuer das `armory_legions`-Objekt dieser Fraktion uebereinstimmen -- wenn sie abweichen, wird der Legacy-Ruestkammer-Tab nicht angezeigt.

---

## Übersetzungen

> **Russisch (RU) und Japanisch (JA) sind seit Oktober 2026 dabei.** App und Wiki haben jetzt fünf Sprachen: EN, DE, ES, RU, JA.
> - **UI-Beschriftungen:** `src/i18n/ru.json` und `src/i18n/ja.json` enthalten jeden Schlüssel der englischen Tabelle (gleiche Schlüsselnamen, gleiche `{Platzhalter}`); `src/i18n/index.ts` lädt sie. JSON bearbeiten, `npm run build` ausführen.
> - **Glossar-Beschreibungen (Sonderregeln / Waffenfähigkeiten):** `src/data/ruleDescriptions.ru.json` und `.ja.json`, nach Regelschlüssel sortiert. Regel*namen* bleiben absichtlich englisch — sie sind die Schlüsselwörter auf jedem Datenblatt.
> - **Banner, Cheat Sheets, Erweiterungskarten, Änderungsprotokoll, Nachrichten:** jede Komponente hat ihre eigene Sprachtabelle; den `ru`-/`ja`-Block neben `es` ergänzen.
> - **Wiki:** `wiki/src/lib/i18n-builtin.ts` (UI + Startseite) pro Sprache; `npm run build` in `wiki/` baut alle Sprachen in ein `dist/` (Englisch im Stamm, die anderen unter `/de`, `/es`, `/ru`, `/ja`). Die langen Seiten Grundregeln und Missionen sind in jeder Sprache noch englisch. Die langen Seiten Grundregeln und Missionen werden Block für Block aus dem gebauten englischen HTML übersetzt (`wiki/scripts/extract-page-strings.mjs` → `wiki/src/data/page-strings/`; Übersetzungen in `wiki/src/data/page-translations/<Sprache>.json`). Fähigkeitstexte der Datenblätter: `src/data/abilityTexts.<Sprache>.json`; die neuesten Changelog-Einträge: `src/data/changelog.i18n.json`.
> - Das Inquisitor-Adminpanel bleibt englisch; sein Übersetzungseditor deckt alle vier Nicht-Englisch-Sprachen ab.

Die App unterstützt fünf Sprachen: **Englisch (EN)**, **Deutsch (DE)**, **Spanisch (ES)**, **Russisch (RU)** und **Japanisch (JA)**. EN, DE und ES stehen in `src/i18n/index.ts`; RU und JA in `src/i18n/ru.json` und `ja.json` (siehe Hinweis oben). Übersetzbarer Text liegt an mehreren getrennten Orten — lies die folgenden Abschnitte, bevor du anfängst.

### 1. UI-Texte — `src/i18n/index.ts`

Alle Beschriftungen, Schaltflächentexte und Abschnittsüberschriften befinden sich hier. In `index.ts` ist die Tabelle ein Objekt pro Sprache (`en`, `de`, `es`), jedes mit denselben Schlüsseln:

```ts
// en: { ... appTitle: 'Custom 40k Army Builder', ... }
// de: { ... appTitle: 'Custom 40k Armeeliste', ... }
// es: { ... appTitle: 'Creador de Ejércitos Custom 40k', ... }
```
RU und JA sind flache JSON-Dateien mit denselben Schlüsselnamen. Ein Schlüssel, der in einer Sprache fehlt, fällt auf Englisch zurück; **ein neuer Schlüssel gehört in die Union `TranslationKey` in `index.ts` und in alle fünf Tabellen**.

**Nicht übersetzte Texte finden:**
Suche (auch in `ru.json` und `ja.json`) nach Einträgen, bei denen der Wert identisch mit dem englischen ist – das sind maschinell übersetzte oder fehlende Einträge. Korrekturen durch Muttersprachler sind immer willkommen.

**UI-Übersetzung hinzufügen oder korrigieren:**
1. Öffne `src/i18n/index.ts`.
2. Finde den Text (suche nach dem englischen Begriff).
3. Bearbeite den `de`- / `es`-Wert (oder die Zeile in `ru.json` / `ja.json`).
4. Führe `npm run build` aus – die Datei ist TypeScript, ein Tippfehler führt zu einem Build-Fehler.
5. Erstelle einen Pull Request. Du musst nicht alle Texte auf einmal übersetzen – Teilverbesserungen sind willkommen.

> **Deutsche Terminologie:** offizielle Games-Workshop-Terminologie verwenden, keine wörtlichen Übersetzungen. Slot-Namen: `Standard` (Troops), `Elite` (Elites), `Sturm` (Fast Attack), `Unterstützung` (Heavy Support). Stat-Abkürzungen: `Reichw.` (Range), `DS` (AP), `SW` (Damage). Rüstkammer, nicht Waffenkammer.

### 2. Regelbeschreibungen — Engine-Dateien und Daten

Regeltexte in der Engine (Trait-Beschreibungen, Archetyp-Hinweise, Fähigkeitsbeschreibungen) sind derzeit **nur auf Englisch**. Sie werden als einfache Strings in TypeScript-Engine-Dateien und in `src/data/changelog.ts` / `src/data/known-issues.ts` gespeichert.

**Wie das kanonische Kommentar-Muster beim Übersetzen hilft:**
Jede Engine-Datei (Archetypen, Traits, Legacies) hat den Originalregeltext als Kommentar direkt über dem Code, der ihn implementiert:

```ts
// QUELLE: CSM Heeresanpassung — Traits
// Blood Feud: Wenn die Einheit einen Angriffs-Befehl nutzt oder angegriffen wird,
// erhält sie bis zum Ende der aktuellen Schlachtrunde +1 auf Nahkampf-Trefferproben.
// KOSTEN: 5 normal · 0 Charakter · 5 Kreatur/Fahrzeug
'Blood Feud': [
  { type: 'unit_ability', name: 'Blood Feud', desc: '...', applies_to: 'all' },
],
```

Der Kommentar gibt dir genau den englischen Ausgangstext, den du übersetzen musst – ohne die HTML-Quelldateien öffnen zu müssen.

**Regelbeschreibung übersetzen — ein Feld mehrsprachig machen:**

Regel-`desc`-Felder sind derzeit einfache englische Strings. Um ein Feld mehrsprachig zu machen, ändere den Typ von `string` auf `I18nString` (definiert in `src/data/changelog.ts`):

```ts
// Vorher — nur Englisch:
desc: 'The unit gains +1 to melee hit rolls when charging or charged.',

// Nachher — drei Sprachen:
desc: {
  en: 'The unit gains +1 to melee hit rolls when charging or charged.',
  de: 'Die Einheit erhält +1 auf Nahkampf-Trefferproben, wenn sie angreift oder angegriffen wird.',
  es: 'La unidad gana +1 a las tiradas de golpe en cuerpo a cuerpo al cargar o ser cargada.',
},
```

Der `useT()`-Hook in der UI löst `I18nString` automatisch zur aktiven Sprache auf – keine UI-Änderungen notwendig, nur die Datenänderung. Sobald du den Typ änderst, zeigt TypeScript alle Stellen an, die das Feld lesen, damit du keine vergisst.

**Schritte zur Konvertierung eines desc-Feldes:**
1. Ändere den Typ des Feldes in `types/data.ts` oder der entsprechenden Schnittstelle von `string` auf `I18nString` (importieren aus `'../data/changelog'`).
2. Aktualisiere den Wert in der Engine-Datei auf die Objektform `{ en, de, es }`.
3. Führe `npm run build` aus – TypeScript markiert alle verbleibenden Plain-String-Verwendungen dieses Feldes, damit du keine übersiehst.
4. Wenn du zunächst nur eine englische Übersetzung hast, kannst du denselben Text als Platzhalter für alle drei verwenden: `{ en: '...', de: '...', es: '...' }` – ein Muttersprachler kann DE/ES später verbessern.

**Changelog und Known Issues** (`src/data/changelog.ts`, `src/data/known-issues.ts`) verwenden bereits `I18nString`. Der Changelog steht auf Englisch in `changelog.ts`; die deutschen, spanischen, russischen und japanischen Fassungen der neuesten Einträge stehen in `src/data/changelog.i18n.json`, je Version, und **jede Sprachliste muss genau so viele Punkte haben wie der englische Eintrag, sonst wird die Übersetzung stillschweigend ignoriert** (`scripts/_changelog_align_test.ts` prüft das). Füge den englischen Punkt und die vier Übersetzungen in derselben Änderung hinzu. Auch die Ankündigung der Startseite (`ANNOUNCEMENT_TEXT` in `LandingPage.tsx`) hat einen Block pro Sprache: füge dieselbe Zeile in allen fünf hinzu.

### Hinweise zu Übersetzungs-PRs

- Für PRs, die nur `i18n/index.ts` betreffen, musst du die vollständige Entwicklungsumgebung nicht einrichten. Bearbeite einfach die Datei und stelle sicher, dass der Build durchläuft.
- Wenn du dir bei einer Übersetzung unsicher bist, hinterlasse einen Hinweis in der PR-Beschreibung.
- Maschinelle Übersetzungen sind als Ausgangspunkt akzeptabel; Muttersprachler-Reviews werden bevorzugt.

---

## Artwork beitragen

Die App zeigt in der Druckansicht ein fraktionsspezifisches Hintergrundbild an. Jedes Bild ist eine PNG-Datei im Verzeichnis `src/assets/`.

### Was gebraucht wird

Die folgenden Fraktionen verwenden aktuell ein geteiltes oder allgemeines Hintergrundbild:

| Fraktion | Aktuelles Bild |
|---|---|
| Space Marines | geteilt (Imperium) |
| Grey Knights | geteilt (Imperium) |
| Inquisition | geteilt (Imperium) |
| Assassins | geteilt (Imperium) |
| Eldar | allgemeines Fallback |
| Dark Eldar | allgemeines Fallback |
| Harlequins | allgemeines Fallback |
| Leagues of Votann | allgemeines Fallback |

### Anforderungen

- **Format:** PNG
- **Mindestgröße:** 1600 × 900 px (das Bild wird als Vollbreiten-Hintergrund verwendet)
- **Stil:** dunkel, atmosphärisch, passend für Warhammer 40k
- **Urheberrecht:** Nur Fan-Art und Originalkunstwerke. Keine Scans oder Fotos offizieller Games-Workshop-Artworks. Das Bild muss dein eigenes Werk sein oder unter einer Creative-Commons-Lizenz stehen, die mit CC BY-NC-SA 4.0 kompatibel ist.

### Namenskonvention

Benenne deine Datei `<fraktionsschlüssel>Background.png` gemäß dem camelCase-Fraktionsschlüssel aus dem Code. Beispiele: `eldarBackground.png`, `darkEldarBackground.png`, `harlequinsBackground.png`.

### Neues Hintergrundbild registrieren

1. PNG-Datei zu `src/assets/` hinzufügen.
2. `src/components/PrintView.tsx` öffnen.
3. Das Bild oben in der Datei importieren (nach dem Muster der vorhandenen Importe).
4. Einen Eintrag im `FACTION_BG`-Objekt hinzufügen, der den Fraktionsnamen dem importierten Bild zuordnet.
5. `npm run build` ausführen und prüfen, ob das Bild korrekt geladen wird.

### Artwork einreichen

Erstelle einen Pull Request mit der PNG-Datei und der Änderung an `PrintView.tsx`. Füge einen Hinweis auf die Quelle oder Urheberschaft des Bildes hinzu, damit die CC-Kompatibilität geprüft werden kann.

---

## Code-Beiträge

### Architekturüberblick

```
src/engine/     Spiellogik – hier für Regeln, Punkte und Validierung
src/components/ UI – hier für visuelle Änderungen
src/store/      Zustand-Zustand – Armeelisten-CRUD und Auswahlen
src/types/      TypeScript-Typen – Unit, Weapon, RosterEntry usw.
src/data/       Statische Daten – Changelog, Fraktionsmetadaten
src/i18n/       Übersetzungstexte (EN / DE / ES in index.ts, RU / JA in ru.json / ja.json)
src/utils/      Geteilte Helfer ohne eigenen Zustand — Werte-Mathematik, Waffennamen, Kräfte-Lookup, Exporte
src/lib/        Client-Helfer: API-Aufrufe, Gitfinda-Zeitzonen, Kopf-an-Kopf, Mal-Mathematik
api/            Vercel-Serverless-Funktionen (Limit 12) und api/_lib/ mit dem gemeinsamen Code
data/parsed/    Die Fraktionsdaten (JSON) — siehe „Datenkorrekturen“
wiki/           Das Wiki (Astro, fünf Sprachen) — wird getrennt mit `npm run build` in wiki/ gebaut
UnwiseGetData/  Das Blatt-Update-Skript des Mitarbeiters des Autors (Python) — siehe „Einheiten-Auto-Update“
scripts/        Entwicklungswerkzeuge und Guards (in .gitignore; ein Kern ist versioniert)
.github/        CI, CodeQL und der Unit-Update-Workflow (update-units.yml)
```

### Navigation — die vier Schritte

Eine Armee zu bauen ist ein linearer Ablauf aus vier Schritten, kein Satz von Tabs. Der gesamte
Navigationszustand liegt in `App.tsx`: `screen` (`'home'` | `'flow'`), `step` und `detachment`
(welche Armee der Einheiten-Schritt zeigt). Keine andere Datei entscheidet, wo der Spieler ist —
wenn du eine zweite Zustandsmaschine innerhalb einer Bildschirm-Komponente anlegst, ist das genau
der Fehler, den das hier ersetzt hat.

| Datei | Zustaendigkeit |
|---|---|
| `components/StepBar.tsx` | Die Schrittleiste selbst + der Typ `Step` und `STEP_ORDER`. Die Schritte ②-④ sind gesperrt, bis die Daten einer Fraktion geladen sind. Auf dem Handy behaelt nur der aktive Schritt seine Beschriftung. |
| `components/LandingPage.tsx` | NUR die Startseite — Logo, Release-Notes, Admin-Ankuendigung, Schnellladen, Supplements. Sie darf keine eigenen Bildschirme mehr bekommen. |
| `components/FactionStep.tsx` | ① Schlachtvorbereitung + gespeicherte Armeen + das Fraktionsraster. |
| `components/HideSkirmishInvalidToggle.tsx` | Der Schalter der Schlachtvorbereitung (nur Skirmish), der Einheiten aus dem Katalog ausblendet, die die Missions von Anfang an ausschließen. |
| `components/ReviewStep.tsx` | ④ Urteil, Punkte (getrennt nach Detachment), die vollstaendige Pruefliste, Speichern/Drucken/Exportieren. |
| `data/factionCatalog.ts` | `CATEGORIES` / `ALL_FACTIONS` / `DEFAULT_CODEX_VERSIONS` — reine Daten, geteilt von Fraktionsraster und Admin-Panel. |

Die Schritte ② (Konfiguration) und ③ (Einheiten) werden direkt in `App.tsx` gerendert. ② enthaelt
alles an der Armee, was keine Einheit ist: Doktrin, Legacy, Traits und das verbuendete Detachment.
③ enthaelt Katalog und Liste, mit einem Umschalter Primaer / Verbuendet, sobald es einen
Verbuendeten gibt.

**Regeln fuer alles, was du hier ergaenzt:** Ein Schrittwechsel darf niemals Daten verwerfen — die
einzige Ausnahme ist der Wechsel zu einer anderen Fraktion, waehrend Einheiten in der Liste
stehen, und der fragt vorher nach. Jeder Bildschirm, den ein Spieler erreichen kann, braucht einen
sichtbaren Ausgang, der seine Arbeit nicht zerstoert.

> **Neu: [ARCHITECTURE.md](ARCHITECTURE.md)** (auf Englisch) erklärt, wie Daten, Store, Engine und Ansichten zusammenspielen, die Sonderfälle und was man beim Ändern jedes Teils prüfen muss. Vor Änderungen an der Engine lesen.

### Engine-Dateien

| Datei | Zuständigkeit |
|---|---|
| `points.ts` | Punkteberechnung – Grundkosten + Optionen + Eigenschaften + Rüstkammer |
| `resolver.ts` | Einheitenprofil-Auflösung – wendet Zeichen, Varianten und Archetypen an, dispatcht an `FACTION_RESOLVERS` Baut die Waffengruppen (`computeWeaponGroups`) und die Anzahlen (`modelRowCounts`, `fillMissingWeaponCounts`). |
| `slotUsage.ts` | Wie viele Slots jeder Rolle eine Liste belegt und die Army Organisation Plans (`getSlotUsage`, `getAopState`); wird von `validators.ts` re-exportiert |
| `freeSlots.ts` | Jede Regel, die eine Einheit aus einem Slot nimmt (`computeFreeSlotAdjustments` und die `compute...FreeSlots` je Einheit); wird von `validators.ts` re-exportiert |
| `validation/archetypeRules.ts` | Die Archetyp-, Legacy-, Mal- und Legion-Prüfungen von `validateArmy` (rund 1.400 Zeilen): ein Abschnitt je Regel, jeder schreibt in `ctx.items` |
| `validation/alliedArchetypeRules.ts` | Dieselben Prüfungen für den eigenen Archetyp eines Verbündeten-Kontingents |
| `validation/platoonRatios.ts` | Gruppierungsverhältnisse des Imperial-Guard-Platoons (ki-45b) |
| `archetypes/base.ts` | `ArchetypeRule`-Form (jedes Flag, das ein Archetyp setzen kann) + der `BASE`-Standard |
| `archetypes/index.ts` | `ARCHETYPE_RULES` – jeder Archetyp jeder Fraktion, nach Namen indiziert |
| `legacies.ts` | `legacyPowers(codex, legacies)`: die Psikraft, die jedes Legacy allen Psykern gibt, aus seinem Satz gelesen; `isLegacyPowerList`: die Gruppe, in der diese Kräfte stehen, nie eine wählbare Disziplin |
| `codex_<fraktion>/` | Fraktionsspezifisches Engine-Modul (eines pro Fraktion) – hier lebt der gesamte Engine-Code dieser Fraktion: `legacies.ts`, `traits.ts`, `resolver.ts`, `validator.ts`, `archetypes/{index.ts,rules.ts}` (falls benötigt) und eine `digest.md`-Audit-Referenz. Die Regeln der Fraktion selbst stehen in `src/data/factionIndexRules.ts`, erzeugt aus den Blättern |
| `dataOverrides.ts` | Admin-Korrekturen beim Laden; für blattgeschriebene Fraktionen ignoriert (das Blatt gewinnt) |
| `slotOverrides.ts` | Slot-/Varianten-Regeln, die vom Roster-Eintrag abhängen (`ascendedKeywordLine`, …) |
| `marks.ts` | Welche Marks of Chaos eine Einheit hat (`marksOf`, `allMarksOf`, `hasAllMarksVariant`) |
| `armour.ts` | Welche Rüstung ein Modell trägt (`wornArmour`: Datenblatt, Option oder Armory) und welche ein Gegenstand verlangt (`armourAskedBy`), aus dem Text der Tabelle gelesen |
| `savedList.ts` | Bereinigt jede Liste, die von außen kommt (Datei, Code, geteilter Link): `cleanSavedList` |
| `itemPrice.ts` | Was ein Armory-Gegenstand diesen Käufer kostet: die einzige Stelle, die die Preisspalte wählt |
| `codex_imperial_guard/officerOrders.ts` | Die Orders der Imperial-Guard-Offiziere, gruppiert wie im Blatt |
| `grantText.ts` | Was ein Regeltext seinem Träger dauerhaft gibt und was nur zeitweise oder anderen |
| `namedRule.ts` | Der Text einer Regel, die ein Gegenstand oder Trait nur beim Namen nennt ("Shunt"), aus dem Datenblatt, das ihn abdruckt |
| `skirmishRules.ts`, `navyRules.ts`, `legendaryRetinue.ts` | Skirmish-Verbündete (1 Troops + höchstens 1 Elite / Fast Attack / Heavy Support, Archetypen mit `skirmish: true`); Imperial Navy „Warrant of Trade“ (verbündete Plätze x2); Legendary Retinue (Navy / Inquisition HQ: bis zu 4 Infanterie-HQ-Modelle anderer Codizes in einem HQ-Platz); `skirmishPrintedStats` / `skirmishBarredAtStart`: der Datenblatt-Teil der Skirmish-Grenzen (Rüstungswurf 2+, Ward 4+, Widerstand über 8, Panzerwert über 34), vom Validator und diesem Schalter gemeinsam genutzt, damit sie sich nicht widersprechen. |
| `transportGate.ts`, `deploymentUpgrades.ts`, `traitEffects.ts`, `engagements.ts`, `sourceCompare.ts` | Transport-Berechtigung; Preise für Webway strike / Lightning strike / Tellyporta; Trait-Effekte; Skirmish-/Pitched-/Epic-Limits; eine Einheit mit ihrer Quelle vergleichen |
| `catalogueFilter.ts` | Filterleiste des Einheitenkatalogs: liest Schlüsselwörter, Fähigkeitsnamen, Waffenfähigkeiten und die Mal-Optionsgruppe aus dem Datenblatt; wird von `SlotPanel.tsx` verwendet |
| `equipMods.ts` | Parst Ausrüstungsstatmodifikatoren (z. B. „+1 S") |
| `keywords.ts` | Schlüsselwort-Ableitungsschicht für die Wargear-Freischaltung — leitet an einer Stelle die Chaos-Mal-Anforderungen (`itemRequiredMark`), die Terminator-Rüstungskompatibilität (`modelRestrictsToTermSubset`), die Gravis-Kompatibilität (`modelRestrictsToGravisSubset`) und die Inquisition-Ordo/Legacy-Freischalt-Helfer (`inquisitionLegacyOrdoUnlocks`, `chamberMilitantOrdo`) ab. Hier bearbeiten (nicht in `ArmoryModal`), wenn sich ändert, wie die Rüstungs-/Mal-/Ordo-Freischaltung abgeleitet wird. **Glyphen-Konvention:** `ᵀ` = Terminator-kompatibel (NICHT Mal des Tzeentch); die Mal-Glyphen sind nur `ᴷ`/`ᴺ`/`ˢ` (Khorne/Nurgle/Slaanesh) — Tzeentch ist sektionsbasiert (`armory_marks.Tzeentch`), und `ᶻ` ist reserviert, falls je ein Glyph nötig wird. **Wenn Arbeit die Tzeentch-vs-Terminator-Unterscheidung berührt, frage den Maintainer — nicht annehmen.** |

### Waffennamen und Feuermodi (`src/utils/weaponName.ts`)

Eine Waffe mit mehreren Profilen wird als ein Eintrag pro Modus gespeichert, und die Daten kennen
**zwei Schreibweisen**:

```
Plasma pistol - Standard   /  Plasma pistol - Overcharged     (Bindestrich)
Plasma gun (Standard)      /  Plasma gun (Overheating)        (Klammern)
```

`resolver.ts`, `PrintView.tsx` und `UnitCard.tsx` trennten nur an `' - '`, sodass jede
Klammer-Waffe für die App mehrere verschiedene Waffen war: die Modi erschienen als eigene Zeilen,
und nur einer trug die richtige Anzahl. Verwende immer `weaponBaseName` / `weaponMode` /
`isModeRow` aus dieser Datei; implementiere die Trennung nicht erneut.

**Nur für WAFFEN-Namen.** Ein abschließendes `(...)` dort zu entfernen ist sicher — keine Waffe im
Spiel endet auf Klammern, ohne dass es ein Modus ist — bei Options-Namen dagegen nicht: Orks haben
eine Auswahl, die auf `(counts as two arm weapons)` endet.

**Eine Tauschoption ihrer Waffenzeile zuordnen** (`weaponKey`, `resolveChoiceWeapons` in derselben Datei): Optionen schreiben Menschen, Waffenzeilen das Blatt, also müssen sich `Big Zzappa` / `Big zzappa` oder `Two Grot bomms` / `Grot bomm` trotzdem treffen. Der Helfer probiert den exakten Namen, dann Mehrprofil-Zeilen `"X - "`, dann einen lockeren Schlüssel (Groß-/Kleinschreibung, eine führende Zahl und das Plural-`s` werden ignoriert), dann zusammengesetzte Namen (`A & B`). Nutze ihn überall, wo ein Optionsname in `weapons[]` gesucht wird; vergleiche die beiden Strings nie selbst. `scripts/check_choice_weapons_match.ts` sichert das ab.

### Anzahlen in jeder Zeile (`src/engine/resolver.ts`)

Jede Modellzeile und jede Waffenzeile zeigt ihre Anzahl, **auch wenn sie 1 ist** (`1x Overlord`, `9x Marine + 1x Sergeant`, `3x Spanna`). Zwei Felder tragen sie:

- `modelRowCounts[i]` — immer eine Zahl, parallel zu `modelsToShow`. **Das drucken Karte, Druckansicht (beide Layouts) und Kampfansicht.** Ein befördertes Modell hat seine eigene Zahl (`variantCount`); ein Trupp mit nur einer skalierbaren Modellzeile wird über `item.size` bemessen; sonst nimmt die eigene Zeile des Trupps, was die festen Modelle übrig lassen.
- `weaponGroups[].count` und `countOverrides` — das „Nx“-Präfix der Waffen. `fillMissingWeaponCounts` füllt jede Gruppe ohne Zahl mit den Modellen, die sie tragen (mal die Exemplare, die `equipped_with` jedem gibt).

`modelCounts` (nullable) gibt es weiterhin und es **bedeutet etwas anderes**: „diese Zeile wurde durch eine Beförderung abgespalten“. Die Waffenarithmetik liest dort null als „nicht abgespalten“, drucke es also nicht. Ein Trupp mit einer einzigen skalierbaren Modellzeile (Lootas, Burna Boyz, Dire Avengers…) muss seine Waffen aus `item.size` zählen, nicht aus dem Modellminimum — die Lootas zeigten bei 15 Modellen `5x Deffgun`, bis das behoben wurde.

```
npx tsx scripts/check_row_counts.ts        # Modellzeilen und Waffengruppen nie ohne Zahl
npx tsx scripts/check_sole_row_counts.ts   # der Lootas-Fall, mit und ohne Spannas
```

**Bevor du gemeinsame Arithmetik änderst, mach einen Schnappschuss.** `scripts/_snap_profiles.ts` gibt die Waffengruppen jeder Einheit aus, jeweils mit einer einzelnen genommenen Option; `SNAPMAX=1` tut dasselbe bei maximaler Trupp-Größe. Vergleiche die Ausgabe vorher und nachher. Nur die gemeldete Einheit zu prüfen, versteckt Regressionen in den anderen vierzig.

### Das Rüstkammer-Fenster (`src/components/ArmoryModal.tsx`)

- **Anzahlen statt Häkchen.** Ein mehrfach kaufbares Objekt ist ein `[-] n/max [+]`-Stepper (`CopyStepper`); die einzige Obergrenze ist `copyCap`, geteilt über `ArmoryCountsContext`. Ein Streifen oben, „Was du trägst“, listet jeden Kauf mit einem ✕, die Summe, die Veteranen-Plätze `n/max` und „Alles entfernen“.
- **Eine ausgegraute Zeile sagt, warum** (`blockReason`: Limit erreicht, einmalig pro Armee, Kustom-Job-Platz belegt, Rüstungskonflikt, „Only for Mek“, kein Preis, Veteranen-Plätze voll). Füge den Grund neben der Regel hinzu, die die Zeile sperrt, mit einem Schlüssel in allen fünf Sprachen.
- **Fahrzeuge und Einheiten trennt `category`** (`vehicle`, `veteran`, keine). Ein Fahrzeug, das kein Charakter ist, sieht nur Fahrzeugausrüstung (und Ork-Kustom-Jobs); erweitere das nicht, ohne das Blatt zu prüfen.
- **Ein Beförderungsblock wiederholt den Rüstkammer-Knopf nicht**, wenn die Einheit schon einheitsweiten Zugang hat (`has_armory_access`): beim Necron Lord wirkte es, als schalte der Overlord-Titel ihn frei. Der Block erscheint nur bei Zugang allein für den Champion.
- **Waffenprofile ohne Preis** in einer WEAPON-Tabelle der Rüstkammer sind Waffen, die Fahrzeug-Upgrades oder Dämonenwaffen verleihen; sie erscheinen ausgegraut als „kein Preis“. Das ist das Layout des Blatts, kein Bug zum Flicken.

### Umbenannte und entfernte Datenblätter (`src/engine/unitRenames.ts`)

Eine gespeicherte Armee hält jeden Eintrag über den **NAMEN** der Einheit. Benennt der Autor ein
Datenblatt um oder löscht es, lässt sich der Name nicht mehr auflösen — und die gesamte App
behandelt eine nicht auflösbare Einheit gleich: `resolveUnit()` liefert `undefined`, `UnitCard`
macht `return null`, und die Punktesumme rechnet `: 0`. Das Ergebnis ist der schlimmstmögliche
Fehler: der Eintrag wird **gar nicht angezeigt**, kostet **0 Punkte** und belegt trotzdem seinen
Slot. Der Spieler sieht eine Slot-Überschrift *"1 unit · 0 pts"* ohne Karte darunter — und eine
Armee, die über Nacht stillschweigend billiger geworden ist.

Ein Codex-Update, das eine Einheit umbenennt oder entfernt, braucht deshalb eines von beidem:

- **Umbenannt** → in `RENAMED_UNITS` eintragen (nach Fraktions-Anzeigenamen). Der Name wird beim
  Laden weitergereicht, sowohl in `importRoster` als auch in der Persist-Migration — der Spieler
  merkt nichts. Einträge bleiben für immer stehen: einen zu löschen zerstört jemandes gespeicherte
  Liste.
- **Entfernt** → eine kurze Notiz in `REMOVED_UNITS`. Das verbessert nur die Meldung. Die Erkennung
  hängt **nicht** an der Tabelle: der Validator meldet jeden Eintrag, der sich nicht auflösen
  lässt, und `ArmyList` zeichnet stattdessen eine `MissingUnitCard` mit Entfernen-Button.

- **Eine Options-GRUPPE, die das Update löscht** → ihren Index in der ALTEN Nummerierung in
  `REMOVED_OPTION_GROUPS` eintragen. `optionQty` ist über `[Gruppe][Auswahl]` indiziert, also
  verschiebt das Entfernen einer Gruppe alle folgenden, und gespeicherte Auswahlen rutschen auf die
  falsche Option. `applyOptionGroupRemovals()` entfernt die gelöschten Schlüssel und zieht die
  übrigen beim Laden nach unten, direkt neben den beiden Umbenennungen oben. Das reale Beispiel ist
  Space Marines 1.04: der Krak-missile-launcher-Tausch des Desolation Squad fiel weg, weil die
  Krak-Rakete zum kostenlosen zweiten Profil des Standardwerfers wurde — ohne Migration wäre jedes
  gespeicherte Veteran-Sergeant-Upgrade zu einem Vengor launcher geworden. Eine neue *Auswahl*
  braucht keine Migration, solange sie ans ENDE der Liste kommt.

Archetypen haben dasselbe Problem und dieselbe Lösung eine Datei weiter: `RENAMED_ARCHETYPES` in
`src/engine/archetypes/index.ts`.

### Waffentausch (`scripts/check_weapon_swaps.ts`)

Eine Optionsgruppe mit `replaces: ["X"]` sorgt dafür, dass die Engine X entfernt, wenn der Tausch
gekauft wird. Ohne das wird die neue Waffe nur **hinzugefügt** — die Karte zeigt beide, und ein
Trupp hat am Ende mehr Waffen als Modelle. Nichts schlägt fehl, die Punkte stimmen; falsch ist nur
die Waffenliste.

```
npx jiti scripts/check_weapon_swaps.ts
```

Gemeldet wird jede Gruppe, deren Header swap/replace/exchange verwendet, eine Waffe der Einheit
nennt, Auswahlmöglichkeiten hat und kein `replaces` trägt. **Beendet sich mit Fehlercode**, taugt
also für eine Prüfung vor dem Push. GH#116 war so ein Fall; der Durchgang fand 26 weitere in 9
Fraktionen.

Zwei Formen, die man vorher lesen muss:

- **Manchmal werden zwei Waffen genannt, aber nur eine abgegeben.** Inquisition Servitors: *"swap
  their Paired shock chargers **for a** Shock charger and..."* — den Shock charger bekommt man.
- **Verkettete Tausche ersetzen die VORHERIGE Waffe, nicht die Grundausrüstung.** Ein Termagant hat
  Spinefists; Gruppe 1 tauscht sie gegen einen Fleshborer; Gruppe 2 tauscht *diesen Fleshborer*.

### Ausrüstung, die eine Waffe nennt (`scripts/check_weapon_grants.ts`)

Ein Armory-Gegenstand übergibt eine Waffe auf zwei Wegen: über ein strukturiertes
`effect.grants_weapons` oder über einen Textparser, der nur wenige Satzformen erkennt. Aus diesem
Parser fällt man leicht heraus — und dann bekommt der Spieler stillschweigend nichts:

```
"...+1 Wound, a twin shuriken catapult and the ability "Jet bike"."   zusammengesetzter Satz
"Additionally, it gains the "Cleansing flame" weapon."               nicht "the model gains"
"The model gains a Twin heavy stubber."                              "stubber" ist kein bekanntes Suffix
```

Betroffen waren 13 Gegenstände in 9 Fraktionen (GH#119). Der Checker geht den umgekehrten Weg: er
nimmt die **echten Waffennamen** der Fraktion und sucht sie in den Beschreibungen, unabhängig von
der Formulierung.

```
npx jiti scripts/check_weapon_grants.ts
```

**Zwei Hinweise, bevor du auf einen Treffer reagierst.** Es ist eine Prüfliste, kein Urteil: eine
Beschreibung darf eine Waffe auch nennen, um sie zu VERBESSERN. Und `effect.grants_weapons` wird
**nur** gegen `armory_general.weapons` aufgelöst — eine dort fehlende Waffe wird gar nicht
übergeben; sie muss zuerst als Nur-Gewährt-Eintrag ergänzt werden (beide Preise `null`, die
"Ossific Blades"-Konvention). Auch das meldet der Checker.

### Formen der Fraktionsdaten (`scripts/check_faction_shapes.ts`)

`loaders.ts` setzt jede Fraktion aus rund 20 dynamischen JSON-Importen zusammen und gibt das
Ergebnis als `as unknown as FactionData` zurück. Dieser Cast ist notwendig, bedeutet aber: **ein
Feld kann zur Laufzeit die falsche Form haben, und der Compiler hält es trotzdem für gültig.**

Das ist nicht theoretisch. `pacts` wurde für die 18 Fraktionen ohne `pacts.json` mit `{}` belegt,
obwohl der Typ `Power[]` versprach — `data.pacts.find(...)` warf `find is not a function` und legte
die gesamte Druckansicht lahm, sobald eine Armee eine psionische Kraft ausgewählt hatte; wochenlang,
unbemerkt (GH#113).

```
npx jiti scripts/check_faction_shapes.ts
```

Es führt alle 21 Fraktionen durch den echten Loader und prüft, dass alles, worauf der Code
`.find()` aufruft — `prayers`, `pacts`, jede Disziplin, jeder Armory-Abschnitt — wirklich ein Array
ist. **Nach Änderungen an `loaders.ts`, an Dateien in `psychic/` oder `armory/` oder am Typ
`FactionData` ausführen.** Beendet sich beim ersten Problem mit Fehlercode.

### Ist eine Fraktionsregel VERDRAHTET oder nur aufgeschrieben? (`scripts/audit_faction_rule_coverage.cjs`)

Es nimmt jede Regel jedes Index (`src/data/factionIndexRules.ts`) und jeden Archetyp, jedes Legacy und jeden Trait und fragt für jede:
Taucht ihr NAME irgendwo auf, wo die Engine HANDELN könnte? `src/data/` und `src/types/` zählen nicht.

```
node scripts/audit_faction_rule_coverage.cjs            # Übersicht je Fraktion
node scripts/audit_faction_rule_coverage.cjs --list     # alle unverdrahteten Regeln
node scripts/audit_faction_rule_coverage.cjs necrons    # eine Fraktion
```

**Genannt zu sein beweist nichts. NICHT genannt zu sein beweist, dass die Regel nicht feuern
kann** — nur dieser Richtung wird vertraut. Es gibt das Werkzeug, weil ein Spieler den Eldar
*Webway strike* fand: korrekt dokumentiert, korrekt gedruckt, an nichts verdrahtet. Keine
Datenprüfung konnte das sehen, denn die Daten stimmten.

**Die Ausgabe ist eine Leseliste, keine Fehlerliste.** Die meisten Einträge sind Tischhandlung und
zu Recht Fließtext. Die wichtige Kategorie ist `army-rule`.

Aus dem ersten Durchgang kamen zwei Guards, deren Form Nachahmung verdient:

- `check_weapon_grants_unit_ability.ts` — "wenn ein Modell X trägt, erhält die Einheit Y".
  **„Equipped with“ heißt ausgegeben oder als Option gewählt, NICHT auf dem Datenblatt gedruckt**;
  jede kaufbare Waffe wird gedruckt, die lockere Lesart ist auf 11 von 12 Blättern falsch.
- `check_named_ward_abilities.ts` — eine Fähigkeit, die eine Rettung IST, ohne eine Zahl zu nennen
  (Sororitas *Shield of Faith*, 6+, nur im Index definiert). **Der beste Wert muss weiterhin
  gewinnen**, eine 6+ darf nie eine bessere Rettung überschreiben, und `Aegis(X+)` muss ungeparst
  bleiben — es ist ein Bannwurf.

### Relikt-Verbesserungen (`scripts/check_enhancement_uniqueness.ts`)

Neunzehn Relikte verbessern eine Waffe um +6″ Reichweite / +1 Stärke / -1 DS / +1 AT. Zehn sagen
zusätzlich **„Can be taken multiple times“**, und alle neunzehn sagen, die Verbesserung sei
**einmalig pro Armee**.

```
npx tsx scripts/check_enhancement_uniqueness.ts
```

**Die Einmaligkeitszeile hat ZWEI Formulierungen.** Achtzehn sagen „Every **enhancement** is unique
per army“; das *Vault weapon* der Adeptus Custodes sagt „Each **improvement** is unique per army“.
Wer nur die erste trifft, setzt die Regel dieses einen Relikts still nicht durch —
`enhancementsUniquePerArmy()` akzeptiert beide.

**Ein mehrfach wählbares Relikt braucht BEIDE Auswahlfelder offen**, nicht nur das für die
Verbesserung: die zweite Kopie muss auch sagen, welche Waffe sie verbessert. Der Guard benennt
jedes Gate einzeln, und das mit Absicht — eine frühere Fassung suchte nach dem gemeinsamen Helfer
und war grün, während das Verbesserungs-Gate noch kaputt war, weil das Waffen-Gate eine Zeile
darüber passte. Aufgefallen ist es beim Bedienen des echten Modals, nicht durch die Prüfung.

**Die Regel wird bewusst zweifach durchgesetzt**: das Auswahlfeld graut Vergebenes aus, und ein
Validator meldet Duplikate — eine vor dem Fix gespeicherte Liste enthält eines, und kein
Auswahlfeld kann das nachträglich markieren.

### Aufstellungsregeln, die pro Wunde gekauft werden (`scripts/check_deployment_upgrades.ts`)

Fünf Fraktionen bieten auf ihrem Index-Blatt eine Regel an, mit der eine Einheit anders aufgestellt
wird, bezahlt pro Wunde: Eldar/Harlequins **Webway strike**, Dark Eldar **Webway raid**
(Infiltrators, +1/Wunde, Infanterie), Custodes **Lightning strike** (Deep Strike, +1/Wunde oder
+4/Strukturpunkt, Infantry/Walker) und Orks **Tellyporta** (Deep Strike, +1/Wunde, +4/SP für
Fahrzeuge und monströse Kreaturen). Sie liegen in `src/engine/deploymentUpgrades.ts` und werden pro
Listeneintrag geschaltet.

```
npx tsx scripts/check_deployment_upgrades.ts
```

**„For each STARTED 1000 points“ bedeutet CEIL**, ebenso das orkische „or part thereof“ — die
Obergrenze wird bei 1000 **und** 1001 geprüft, weil dieser Code das Paar floor/ceil schon einmal
verwechselt hat („for every 500 points“ ist floor).

**`computeUnitPoints` nimmt `faction` als PFLICHTPARAMETER und muss das bleiben.** Ein Standardwert
ließe eine vergessene Aufrufstelle still zu wenig berechnen; als Pflicht nennt der Compiler alle
zwölf. Übergib `factionForEntry(item, data)`, nie `data.faction`: ein verbündeter Eintrag wird mit
der Fraktion des VERBÜNDETEN bepreist, denn eine verbündete Abordnung wählt ihre eigene Army
Customisation.

**`resolveUnit` in `points.ts` ist das Nachschlagen der Einheit, keine Preisberechnung.** Seine
Modelle tragen die Grundkosten des Datenblatts und bewegen sich nie; eine Preisdifferenz darauf zu
prüfen ergibt immer null. Rechne über `computeUnitPoints` oder über `pts` des Resolvers.

### „Objective secured!“ und verbündete Abordnungen (`scripts/check_objective_secured_allies.ts`)

Die Core Rules sind eindeutig: *„Units that are taken in an allied detachment can never make use of
the 'Objective secured!' rule.“* **Die Fähigkeit erreicht eine Einheit auf drei Wegen**, und einen
davon abzusichern genügt nicht:

1. die automatische Verleihung an jede Troops-Auswahl (`resolver.ts`);
2. die Eldar-Exarchen-Kraft **Stand firm** über `EXARCH_POWER_EFFECTS.unitAbility`;
3. **jeder Arsenalgegenstand, dessen Beschreibung die Fähigkeit in Anführungszeichen nennt** — der
   generische Parser in `equipMods` greift sie auf, weshalb das Mandulian Reliquary der Grey
   Knights sie ohne eigene Verdrahtung verleiht.

Ein vierter scheinbarer Weg ist bloßer Text: zwölf Archetyp-`notes` versprechen die Fähigkeit und
verleihen nichts. Die bleiben; `ArmyConfig.tsx` setzt für die verbündete Abordnung einen Hinweis
darunter.

```
npx tsx scripts/check_objective_secured_allies.ts
```

**Die Prüfung muss `factionSource` gegen die AKTIVE verbündete Fraktion stellen, nie
`factionSource` allein:** eine eingefügte Supplement-Einheit (Assassins, Horus Heresy) trägt ihren
eigenen `factionSource`, ohne im Regelsinn eine verbündete Abordnung zu sein, und behält die
Fähigkeit. Der Guard prüft genau diesen Fall — den, den eine nachlässige Korrektur bricht,
während alles andere weiter durchläuft.

**Wer hier eine Sonde schreibt, muss `slot` im Listeneintrag setzen.** Eine `RosterEntry` trägt
ihren eigenen Slot, und `effectiveSlot` liest diesen, nicht `unit.slot` — der erste Lauf dieses
Guards scheiterte deshalb an seiner eigenen Troops-Kontrolle, wofür diese Kontrolle da ist.

### Verbündete: die Matrix und die verbündete Abordnung (`check_rulebook_sections.cjs`, `check_allied_rules.ts`)

Der Abschnitt "Allies" des Core Books gibt dem Listenbauer vier Dinge; der Rest (Auren, welcher
Transporter wen mitnehmen darf, der Leadership-Test bei Desperate Allies) passiert am Tisch.

```
node scripts/check_rulebook_sections.cjs
npx tsx scripts/check_allied_rules.ts
```

Der erste vergleicht jede Zelle von `src/data/alliedMatrixTable.ts` (die eine Tabelle, die App und Wiki lesen) mit dem Regelwerk.
Sieben Archetypen SCHREIBEN eine Zeile der Matrix um; dafür gibt es
den eigenen Guard `check_ally_matrix_overrides.ts`.

Der zweite prüft den verbündeten Mini-AOP gegen die Liste des Core Books und dass eine
Unique- bzw. Once-per-army-Auswahl auch dann nur einmal zählt, wenn man sich mit der eigenen
Fraktion verbündet. **Wer eine Sonde mit einem verbündeten Eintrag schreibt, muss der FactionData
eine `allied`-Map geben:** `resolveUnit` schickt einen verbündeten Eintrag an
`data.allied[factionSource]`; ohne sie löst jede verbündete Einheit zu `undefined` auf, Prüfungen
überspringen sie, und ein stilles „kein Fehler“ liest sich wie ein Engine-Bug. Genau dafür sind
die beiden Kontrollen in diesem Guard da: eine Kopie muss legal sein, zwei im primären
Detachement müssen gemeldet werden.

### Anzeige psionischer Kräfte (`scripts/check_psychic_display.ts`)

Ein Listeneintrag speichert Kräfte, Gebete und Pakte als **bloße Namensstrings**; jedes
Regeldetail (Reichweite, Ziel, Wirkwert, Dauer, Effekt) liegt in den psionischen Daten und wird
beim Rendern von `src/utils/psychicFormat.ts` aufgelöst. Zwei Dinge können das brechen, und jedes
ist für eine Prüfung unsichtbar, die nur das andere testet:

- **Ein Pool, den die Suche nicht durchsucht.** `GENERAL_DISCIPLINES`
  (`src/data/generalDisciplines.ts`) ist **nicht Teil von `FactionData`** — es sind die sechs
  Disziplinen, aus denen jeder Psioniker im Spiel wählen darf. Er muss den Pools von
  `findPowerByName` ausdrücklich hinzugefügt werden. Einmal war er es nicht, und alle 31 Kräfte
  lösten in allen 19 Fraktionen ins Leere auf.
- **Eine Render-Stelle, die den Formatierer nie aufruft.** Es gibt vier: `PsychicModal`,
  `UnitCard`, `PrintView` und `PlayView` (die Battle View). Die Einheitenkarte formatierte einst
  Gebete und Pakte und druckte Kräfte als bloßen Namen.

```
npx tsx scripts/check_psychic_display.ts
```

Geprüft werden beide Hälften: dass jede der ~808 wählbaren Kräfte zu einer nicht leeren
Metazeile auflöst **und** dass jede Render-Stelle den Formatierer wirklich aufruft — Kommentare
werden vorher entfernt, denn die Kommentare der Komponenten nennen genau die Funktionen, nach
denen gesucht wird. **Nach dem Hinzufügen einer Disziplin, einer psionischen Datendatei oder einer
neuen Anzeigestelle ausführen.**

### Einheitentypen des Core Books (`scripts/check_unit_types.ts`)

Der Abschnitt "Unit Types" der Core Rules besteht größtenteils aus **Handlungen im Spiel** — Tank
Shock, Feuerwinkel, Fahrzeug-Schadenstabelle, Hover Mode — und dieser Teil gehört zu Recht als
Fließtext ins Wiki. Vier seiner Aussagen ändern etwas, das dem **Listenbauer** gehört; dieser
Guard prüft sie über alle 670 Datenblätter:

- **Monstrous Creature und Monstrous Infantry können keine Transportfahrzeuge betreten.** Beide
  sagen es unter Movement. Achtung: `"Monstrous Infantry"` **enthält das Wort "Infantry"**, ein
  Test auf `unit_type.includes('infantry')` liest das also als Erlaubnis. Das war ein echter Fehler,
  bei 33 Einheiten.
- **`is_monster` bedeutet Monstrous *Creature*** (oder Gargantuan), nie Monstrous Infantry. Kanon
  ist die Preisüberschrift auf jedem Army-Customisation-Blatt: `NORMAL | CHARACTER MODELS |
  MONSTROUS CREATURES & VEHICLES`. Das Flag wählt diese dritte Spalte — auf Monstrous Infantry
  gesetzt, wird die Einheit als Kreatur bepreist und gefiltert.
- **Kein Fahrzeug druckt einen Leadership-Wert** — "Vehicles automatically pass Leadership tests as
  they do not have a Leadership value."
- **Jeder Walker trägt `is_vehicle`** — "Walker: Acts like Vehicles." Das zählt, weil jede
  Fahrzeugprüfung der Engine (Arsenalzugang, Trait-Geltungsbereich, HP statt W, Punkte) das **Flag**
  liest, nicht den `unit_type`-String. Ein Flyer, dessen `unit_type` "Vehicle" auslässt, während
  `is_vehicle` true ist, ist daher **korrekt** und kein Fehler.

```
npx tsx scripts/check_unit_types.ts
```

**Nach dem Bearbeiten des `unit_type` eines Datenblatts oder seiner Flags
`is_vehicle`/`is_monster`/`is_character` ausführen, ebenso nach Änderungen an
`transportGate.ts`.** Beendet sich mit Fehlercode und nennt jeden Verstoß. Das "gains Deep Strike"
von Jump Pack Infantry ist die fünfte Aussage und hat einen eigenen Guard,
`scripts/check_jump_pack_deep_strike.ts`.

### Export nach Tabletop Simulator

Eine hier gebaute Armee lässt sich weiterhin als Datei für Tabletop Simulator exportieren (der **TTS**-Knopf in der Druckansicht, `src/utils/ttsExport.ts`). Der Export liefert die Armee vollständig aufgelöst — über dasselbe `resolveUnitProfile`, das die Einheitenkarte und die Druckansicht nutzen —, deshalb braucht, wer die Datei liest, nie eine Kopie des Codex. Das Tabletop-Simulator-Mod, das sie las (die Ordner `tts/` und `public/tts/`), wurde am 2026-12-21 entfernt und wird von Grund auf neu gebaut; es steht in der Git-Historie vor diesem Datum; der **TTS**-Knopf und der Export bleiben. `TTS_SCHEMA` ist die Version der Nutzlast: erhöhe sie, wenn sich die Form ändert. `_tts_sweep.ts` und `_tts_one.ts` prüfen den Export.

### Wann die Legacy-Dateien bearbeitet werden müssen

`legacies.ts` (oberste Ebene) ist ein dünner fraktionsübergreifender Dispatcher – er steuert, **welche Disziplinen und Gebete das Psionik-Modal anzeigt**, abhängig vom aktiven Legacy, und welche Extra-Kraft ein Legacy immer gewährt. Die eigenen Legacy-Daten jeder Fraktion (Rüstkammer-Zugriff, Markierungsbeschränkungen, Disziplin-/Gebets-Maps) leben in ihrer `codex_<fraktion>/legacies.ts`, gelesen über den Dispatcher.

- **`codex_space_marines/legacies.ts`** – Diese Datei bearbeiten, wenn:
  - Eine neue SM-Legacy-Disziplin hinzugefügt wird, die gesperrt sein soll (in `SM_LEGACY_DISC_MAP` eintragen: Disziplinname → erforderlicher Legacy-Name).
  - Ein neues Gebet hinzugefügt wird, das nur mit dem Legacy of the Crusader erscheinen soll (zu `SM_CRUSADER_PRAYERS` hinzufügen).
  - Ein bestehendes SM-Legacy oder eine Disziplin umbenannt wird.
- **"All Psykers know the "X" psychic power in addition."** (Grey Knights, Genestealer Cults): nichts zu bearbeiten. `legacyPowers` im obersten `legacies.ts` liest den Satz und findet die Kraft im Codex. Prüfung: `check_legacy_powers.ts`.
- **`codex_<fraktion>/legacies.ts`** – Diese Datei bearbeiten für Legacy-Rüstkammer-Zugriffsregeln oder Markierungsbeschränkungen einer Fraktion.

Wenn eine neue Fraktion mit Legacy-gesperrten Disziplinen hinzugefügt wird, eine Datei `codex_<fraktion>/legacies.ts` nach demselben Muster erstellen, in `PsychicModal.tsx` einbinden, und – falls auch eine strukturierte Notiz angezeigt werden soll – in der `FACTION_LEGACY_NOTES`-Map von `legacies.ts` (oberste Ebene) registrieren.

### Datenstruktur (fraktionseigene Ordner)

Fraktionsdaten liegen in `data/parsed/<fraktion>/` -- ein Ordner pro Fraktion. Inhalt: `units/` (Struktur siehe oben), `armory/general.json`, `armory/mark_*.json`, `armory/legion_*.json`, `psychic/`, `archetypes.json`, `animosity.json` (nur CSM/CD). Die zwei Horus-Heresy-Supplemente (`horus_heresy_legiones_astartes/`, `horus_heresy_forces_of_the_machine_god/`) haben dasselbe Layout wie eine Fraktion (plus `supplement.json` für Armory und alles, was keine Einheit ist), Parser-Audit-Dateien in `_scratch/` (werden nie von der App geladen). Die Horus-Heresy-Ergänzungen haben je einen eigenen Ordner (`horus_heresy_legiones_astartes/`, `horus_heresy_forces_of_the_machine_god/`) mit `units/` und `supplement.json`; insgesamt gibt es 21 Fraktionsordner.

Der Loader, der jede `FactionData` zusammensetzt, ist **`src/data/loaders.ts`** -- er importiert die Einzeldateien mit statischen Pfaden (von Vite gefordert) und fuegt sie zusammen. Das Engine erhalt dasselbe Objekt wie vorher; nur die Dateiorganisation hat sich geandert.

**Keywords, die eine Einheit von ihrer Armee erhält (`grantedKeywords` in `src/engine/keywords.ts`).** Die einzige Stelle, an der ein Listeneintrag ein Keyword erhält, das sein Datenblatt nicht druckt (Dominic 2026-11-16: eine Horus-Heresy-Einheit einer Legion-CSM-Armee mit einem Mal des Chaos ist "Chaos Space Marine"). Alle Keyword-Prüfungen laufen darüber: Merkmale (`entryHasKeyword` in `store/army.ts` und `engine/resolver.ts`) und die Rüstkammer (das zusätzliche Argument von `effectiveKeywords`). Neue Vergaben gehören dorthin, nie als weiteres `unit.keywords.includes(...)` anderswo.

**Modellzahlen, die von einem anderen Modell begrenzt werden, aus dem Satz gelesen (`src/data/modelRatios.ts`).** "The unit may contain one Runtherd for every 3 Snotling Herd models" und "Per 5 Accursed Cultist models you may set up 1 Torment" begrenzen eine Modellzeile durch die Anzahl einer anderen (`ratio_per_n` / `ratio_of` am Modell; der Zähler in `UnitCard` und der Validator setzen es durch). Das Unit-Update-Skript besitzt die `models`-Zeilen und entfernt handgeschriebene Felder, daher werden die beiden Felder beim Laden der Fraktion aus dem Satz abgeleitet: nicht in die Unit-Datei schreiben. Das Minimum des Sheets bleibt: das "1-3 Torment" der Accursed Cultists ist einer inklusive und bis zu drei, die Grenze senkt es also nie. Ein Satz, der ein Modell nennt, das die Einheit nicht hat, wendet nichts an und `scripts/check_model_ratios.ts` schlägt fehl: die Schreibweise im Sheet korrigieren.

**"(see Warp Spiders)" zeigt den Text dieses Datenblatts (`src/data/seeRefs.ts`).** Ein Armory-Satz, der eine Regel in Anführungszeichen nennt und auf eine Einheit verweist ("gains the "Shunting" ability (see Warp Spiders)"), zeigt beim Überfahren den eigenen Fähigkeitstext dieser Einheit, im Builder (`RuleText`) und im Wiki (`ruleTextHtml`; die Einheiten kommen aus `wiki/src/lib/seeUnits.ts`). Der Helfer ist geteilt und kommt über `wiki/scripts/vendor.mjs` ins Wiki. Ein Anführungszeichen direkt nach einer Ziffer ist ein Zollzeichen, kein Beginn eines Namens. Es löst auch die Waffe einer Einheit ("Warp jaws"), die T'au-Drohnen-Datenblätter ("Drone protocols") und eine unzitierte psionische Kraft vor "(see Tzeentch psychic discipline)" auf. Guard: `scripts/check_see_refs.ts`.

**Rüstkammer-Beschränkungen aus dem Gegenstandstext (`src/data/textGates.ts`).** Ein Gegenstand, dessen Text den Käufer einschränkt ("Kroot only", "Only for Infantry", "Painboy only", "Exo-armor only"), erhält seine Sperre beim Laden aus diesem Satz: `requires_keywords` / `requires_all_keywords` / `excludes_keywords` (Einheitentyp und Flags), `requires_unit_names` (die Einheit, ihre Modelle oder ihre AKTIVE Beförderung) oder `requires_owned_item` (ein anderer Rüstkammer-Gegenstand am selben Modell). Hat der Gegenstand schon eine Sperre in den Daten, bleibt er unverändert; ein Rollensatz wird nur zur Sperre, wenn eine Einheit der Fraktion so heißt. Anpassen, wenn ein Blatt eine neue Formulierung einführt; Legacy-Beschränkungen ("Vior'la Sept only") prüft `legacyItemAllowed`.

**Neue Fraktion hinzufuegen:** Ordner + Dateien erstellen → `case` in `loaders.ts` hinzufuegen → zu `FACTION_LOADERS` hinzufuegen → in `data/factionCatalog.ts` registrieren und Abkuerzung/Kategorie in `FactionSymbol.tsx` eintragen → (optional) `engine/factions/<fraktion>/` fuer eigene Resolver/Traits/Validatoren. Trage die Fraktion außerdem in `src/data/alliedMatrixTable.ts` (+ `FACTION_TO_CODE`, `alliedMatrix.ts`) und, für das Blatt-Update, in `UnwiseGetData/factions.csv` ein. Die Engine der Fraktion liegt in `src/engine/codex_<fraktion>/`.

### Wo anfangen / wie helfen

- **`OPEN_QUESTIONS.md`** (Repo-Wurzel) listet, wo das Projekt Hilfe braucht: **Regelfragen** (eine
  mehrdeutige Regel, die eine kanonische Antwort braucht, bevor sie programmiert werden kann — du
  musst nicht coden, um zu helfen) und **Code-Probleme** (Engine-/UI-Bugs, die ein Entwickler beheben kann).
- Öffne ein GitHub-Issue mit der passenden Vorlage — **Rules question**, **Code issue**, **Data
  correction** oder **Bug report** (`.github/ISSUE_TEMPLATE/`). Eine Regelfrage zu beantworten gibt
  die Umsetzung frei; der Maintainer baut sie ein.
- Das In-App-**Known-Issues**-Panel (`src/data/known-issues.ts`) ist der nutzerseitige Tracker; es
  überschneidet sich mit `OPEN_QUESTIONS.md` bei den Code-Problemen, aber Letzteres enthält zusätzlich
  die unbeantworteten Regelfragen.

### Strukturierte Regel-Effekte & Kosten-Primitive (hinzugefügt v0.51–v0.52)

Manche Regeln lassen sich nicht allein über den Beschreibungstext ausdrücken — sie brauchen strukturierte Felder, die die Engine liest. **Achte beim Wählen des Feldes auf das VERB des Datenblatts.**

- **`OptionEffect`** (`types/data.ts`) — getragen von einem `Choice`, einer `OptionGroup` **oder einem `ArmoryItem`** (`item.effect`). Felder:
  - `stat_mod: [{ stat, delta }]` — z.B. `+6" M` durch ein Sprungmodul.
  - `adds_unit_types: string[]` — **additiver** Typgewinn. Verb "**gains** the unit type X". Das Modell behält seine vorhandenen Typen.
  - `set_unit_type: string` — **Ersetzung** der ganzen Typzeile. Verb "**change** unit type **to** X".
  - `grants_abilities: string[]` — gewährte Sonderregeln (nur was das Datenblatt nennt).
  - Effekte werden in `resolver.ts` (`applyEffect`) angewendet und **gegen das Basisprofil des Modells dedupliziert** — ein bereits vorhandener Typ/eine Fähigkeit wird nie erneut hinzugefügt. Stats und Fähigkeiten in Anführungszeichen eines Armory-Gegenstands kommen weiterhin aus `equipMods` (Beschreibungs-Parsing); `item.effect` trägt nur die Typänderung.
  - **Typ und Fähigkeit sind nicht dasselbe.** `"Jump Pack Infantry"` ist ein Einheiten-TYP (gibt Deep Strike); `"Jump pack"` ist eine FÄHIGKEIT (nicht). Modelliere, was das Datenblatt wörtlich sagt.
- **`OptionGroup.per_model`** — auf `true` setzen bei einer Inline-Option ODER einer normalen `choices[]`-Gruppe, deren Datenblatt "for +X points **per model**" sagt (oder "...receive one of the following upgrades **per model**"). Die Punkte-Engine berechnet dann `inline_pts × Einheitengröße` (inline) bzw. `choice.points × qty × Einheitengröße` (choices) statt einmalig für die ganze Einheit. Flache Einmal-Inline-Optionen (einen Sergeant befördern) und "every model may swap X"-Gruppen (deren `qty` schon der gewählten Anzahl entspricht) lassen es ungesetzt.
- **`equipMods.ts`** — parst `+Stat`, Rettungswürfe und Fähigkeiten in Anführungszeichen aus dem `desc` eines Armory-Gegenstands. Es überspringt zitierte Einheitentyp-Wörter (die das Typsystem behandelt) und dedupliziert gewährte Fähigkeiten gegen die Basis-Fähigkeiten der Einheit.
- **Skirmish-Ausrüstungs-Caps** liegen in `validation/alliedArchetypeRules.ts` (im `eng.statCaps`-Block). Sie setzen die Beschränkungen des Missions-Supplements durch: kein Erlangen eines 2+ Rüstungswurfs, 4+ oder besseren Rettungswurfs, T8+, einer Schaden-3-Waffe oder mehr als eines Unique-Armory-Gegenstands — alles fundiert in den Dokumenten Missions und Core Rules (`Codex/*.docx`). Neue Caps hier hinzufügen, nicht in der UI.

> **Kodierung (Mojibake):** Beim manuellen Bearbeiten von JSON oder TS die Dateien UTF-8 halten. Verstümmelte Sequenzen wie `â€"` (sollte `—` sein) schleichen sich beim Kopieren ein; `scripts/_scan_mojibake.cjs` erkennt sie. Nicht aus Rich-Text-Editoren einfügen.

> **Proaktiver Bug-Sweep:** `scripts/sanity_sweep.ts` importiert direkt die echten Produktions-Daten-/Engine-Module (ausführen mit `npx tsx scripts/sanity_sweep.ts`, keine Installation nötig) und meldet strukturelle Auffälligkeiten, ohne auf einen Spieler-Bugreport zu warten: leere Options-Gruppen (`choices: []` bei einem Constraint, der echte Choices erwartet), `is_character`/`unit_type`-Widersprüche, hängende Unit-Namen-Referenzen in `engine/archetypes`, hängende `slot_to_units`-Einträge, `replaces`, das eine nicht vorhandene Waffe der Unit benennt, hängende `variant_link`-Referenzen und doppelte Waffennamen innerhalb einer Unit. Es ist ein STRUKTURELLER Checker, kein Regel-Checker — jeder Treffer braucht eine menschliche Prüfung, bevor er als bestätigter Bug gilt (siehe die Kommentare im Skript selbst für bekannte falsch-positive Fälle). Nach jeder Datenänderung, die diese Felder betrifft, erneut ausführen — besonders vor einem Release-Push.

> **Kanon synchron halten:** `scripts/fetch_codex.cjs` lädt jede Fraktions-Tabelle direkt aus den Google Sheets des Autors (die Links stehen in der Hyperlink-Tabelle in `Codex/Custom40k Core Rules.docx`) und meldet Tab für Tab, welche unserer `Codex/*.ods`-Kopien veraltet sind. Ohne Argumente prüft es alles, mit Fraktionsnamen nur diese. `--apply` überschreibt unsere Kopie — bewusst opt-in und pro Fraktion, denn **eine ersetzte .ods bedeutet, dass die Fraktion wieder als nicht auditiert gilt und einen vollständigen Durchgang schuldet**. Niemals alles auf einmal übernehmen.

> **Die REGELDOKUMENTE synchron halten:** `fetch_codex.cjs` deckt nur die Fraktions-Tabellen ab, deshalb konnten die drei Regelwerke lange ohne jedes Signal veralten — und taten es: unsere Core-Rules-Kopie stand auf 1.262, während das Livedokument bereits bei 1.264 war. `scripts/fetch_docs.cjs` schließt diese Lücke. Es holt die Dokumente Core Rules, Missions und Planetary Assault aus ihren Live-Google-Docs, vergleicht den EXTRAHIERTEN TEXT statt der Dateibytes (Google exportiert jedes Mal ein anderes Zip, Byte-Gleichheit würde also bei jedem Lauf eine Änderung melden), gibt die `Rules version` jedes Dokuments aus und endet mit einem Fehlercode, falls eines abweicht. `--write` ersetzt die veralteten Kopien. Vor jeder Arbeit an Regeltexten zusammen mit `fetch_codex.cjs` ausführen — eine aus einem veralteten Dokument zitierte Regel ist schlimmer als keine Antwort, weil sie richtig aussieht.

> **Fraktion gegen ihre Tabelle prüfen:** `scripts/ods_audit.cjs "Codex/<Fraktion>.ods" <Fraktionsordner>` vergleicht Tabelle und Produktion Einheit für Einheit — Modellzeilen (Name / min / max / Werte / Punkte), Waffenprofile, den `equipped_with`-Satz sowie Namen und Preise der Option-Choices — und gibt die Unterschiede aus, ohne etwas zu schreiben. Ein Einheitenname als drittes Argument prüft nur diese. Jede Zeile lesen und einzeln entscheiden: Die Tabelle gewinnt bei FAKTEN, die Produktion bei SEMANTIK, und auch die Tippfehler des Autors tauchen hier auf. Ein Tabellen-Artefakt ist bereits behandelt: eine `No.`-Zelle wie `4-19` wird als DATUM gespeichert, deshalb liest das Werkzeug den formatierten Text statt der Seriennummer — das nicht in der Tabelle "korrigieren".


### Changelog vs. Known Issues (wichtig – seit v0.47 getrennt)

Diese beiden Dateien haben unterschiedliche Zwecke und dürfen nicht verwechselt werden:

| Datei | Was hier hineingehört |
|---|---|
| `src/data/changelog.ts` | Versionshistorie – ein Eintrag pro Release; Englisch in `changelog.ts`, die anderen vier Sprachen in `changelog.i18n.json` |
| `src/data/known-issues.ts` | Bug- und Einschränkungs-Tracking – Status kann `known`, `investigating`, `fixed`, `by_design` oder `planned` sein |

**Vor v0.47** lagen beide in `changelog.ts`. Sie sind jetzt getrennt. Wenn ein bekannter Bug behoben wird:
1. `src/data/known-issues.ts` öffnen, das Issue anhand seiner `id` finden und `status: 'fixed'` setzen.
2. Eine Zeile in den aktuellen Versions-Eintrag in `src/data/changelog.ts` einfügen, die den Fix beschreibt.

**Nicht** `changelog.ts` bearbeiten, um Issue-Status zu aktualisieren – die Datei enthält `KNOWN_ISSUES` nicht mehr.

Hausregeln des Maintainers, damit ein PR nicht darüber stolpert:

- **Eine neue Version wird nur geschnitten, wenn der Maintainer es sagt**; `CHANGELOG[0].version` ist die Versionsnummer. Weitere Fixes kommen in den aktuellen Eintrag (höchstens zwei Einträge pro Tag, nach Thema gruppiert).
- **Die Ankündigung der Startseite zeigt nur die eigenen Fixes der aktuellen Version**, eine Klausel pro Zeile, in allen fünf Sprachen. Ein Erhöhen von `ANNOUNCEMENT_KEY` zeigt sie allen wieder, die sie geschlossen haben, also erhöht eine Stiländerung ihn nicht.
- **Changelog-Einträge, die älter als 30 Tage sind, werden gelegentlich entfernt** (git behält die Historie); behobene Known Issues dieses Alters werden ausgeblendet.
- **Changelog-Text steht immer zuerst auf Englisch**; alles, was ein Spieler weiterleiten wird (eine Frage an den Autor), wird in einfachem Englisch geschrieben.

### TypeScript-Konventionen

- Kein `any` – die Typen aus `src/types/` verwenden
- Null TypeScript-Fehler erforderlich – `npm run build` muss durchlaufen
- Schmale Typen gegenüber breiten bevorzugen; bei wiederkehrenden Strukturen zu `src/types/` hinzufügen
- Keine neuen Abhängigkeiten ohne vorherige Diskussion in einem Issue

### Fehlende Datei zu einer bestehenden Fraktion hinzufügen

Viele Fraktionen haben noch leere oder fehlende Dateien. Wenn du Daten für eine Fraktion ergänzen möchtest – z. B. ihre psychischen Disziplinen, eine Legacy-Rüstkammer oder ihre Archetypen – verwende die untenstehenden Templates. Führe nach dem Erstellen oder Bearbeiten einer Datei `npm run build` aus, um die JSON-Gültigkeit zu bestätigen.

**`archetypes.json`** — Archetypen, Legacies und Traits der Fraktion:
```json
{
  "archetypes": [
    {
      "name": "Name des Archetyps",
      "desc": "Vollständiger Regeltext aus dem Heeresanpassungs-Blatt, genau wie geschrieben."
    }
  ],
  "legacies": [
    {
      "name": "Name des Legacy",
      "desc": "Vollständiger Regeltext."
    }
  ],
  "traits": [
    {
      "name": "Name des Traits",
      "desc": "Vollständiger Regeltext.",
      "pts_unit": "5",
      "pts_char": "0",
      "pts_monster": "5",
      "pts_veh": "5"
    }
  ]
}
```
> Kostenspalten: `pts_unit` = normale Modelle, `pts_char` = Charaktermodelle, `pts_monster` / `pts_veh` = Monströse Kreaturen & Fahrzeuge (gemeinsame Spalte). `"-"` für nicht verfügbar, `"5*"` für Kosten pro Wunde/Rumpfpunkt.

**`animosity.json`** — Mal-Animositäts-Tabelle / Verbündeten-Kompatibilitätsmatrix (nur Fraktionen mit Malen: CSM, CD):
```json
{
  "animosity": {},
  "allied": {}
}
```

**`armory/legion_<name>.json`** — Kapitel-, Legacy- oder Sept-Rüstkammer:
```json
{
  "name": "Legacy of the Example",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
Registriere die Datei anschließend in `src/data/loaders.ts` – finde den `case` der Fraktion und füge den neuen Import und Schlüssel im `legions`-Objekt hinzu, das an `asm()` übergeben wird.

**`armory/mark_<gott>.json`** — Mal-spezifische Rüstkammer (nur Chaos-Fraktionen):
```json
{
  "name": "Rüstkammer Mal des Khorne",
  "weapons": [],
  "equipment": [],
  "daemon_weapons": []
}
```
In `loaders.ts` unter dem `marks`-Objekt der Fraktion registrieren.

**`psychic/disciplines.json`** — Psychische Disziplinen:
```json
[]
```

**`psychic/prayers.json`** — Gebete / Beschwörungen:
```json
[]
```

> **Nach dem Hinzufügen einer Datei:** öffne `src/data/loaders.ts`, finde den `case` der Fraktion und stelle sicher, dass die neue Datei importiert und an `asm()` übergeben wird. Dateien, die nie vom Loader importiert werden, werden nie von der App geladen – die Datei allein reicht nicht.

### Events & Leagues (`api/events/[action].js`, `src/components/EventsModal.tsx`)

Vom Organisator geführte Events und Ligen, gebaut nach dem Anforderungsdokument des Autors. Drei
Tabellen: `events`, `event_players`, `event_games`.

Drei Entscheidungen, die das Design von vornherein festlegt:

- **Ein Event und eine Liga sind dieselbe Zeile.** Alles außer der Tabelle ist identisch, also
  entscheidet `is_league` nur, ob Standings erzeugt werden. Eine eigene Tabelle hätte Anmeldung,
  Freigabe und Listenzuordnung dupliziert.
- **Ein gemeldetes Spiel zählt erst, wenn der GEGNER es bestätigt** — und nur er kann das, nicht der
  Organisator, sonst wäre die Bestätigung wertlos. Ein abgelehnter Bericht wird `disputed` und
  bleibt für den Organisator sichtbar, statt zu verschwinden.
- **Die Tabelle wird berechnet, nie gespeichert.** Eine gespeicherte Tabelle läuft auseinander,
  sobald ein Spiel angefochten oder korrigiert wird.
- **Wann ist die Anmeldung offen? Eine Antwort, `api/_lib/registration.js`.** Die Daten sind der Normalfall, und die Anmeldung darf nicht über den Start hinausgehen, auch bei Ligen nicht; der Organisator kann sie von Hand öffnen, so lange er will (`events.reg_reopened_until`), und das gilt, bis die Zeit abgelaufen ist. Beitreten, die eingetragene Liste wechseln, diese gespeicherte Armee bearbeiten und die Liste eines Gegners lesen fragen alle dort. Prüfung mit den echten Endpunkten und einem Postgres im Speicher: `node scripts/check_event_registration.cjs`.
- **In ein privates Event kommt man nur mit der Einladung** (`invite` in `api/events/[action].js`, `src/components/EventInvite.tsx`). Ihr Code geht an den Organisator und steht in keiner anderen Antwort. Prüfung: `check_event_registration.cjs`.
- **Ordner der gespeicherten Armeen.** Ein Ordner ist ein Name an der Liste (`rosters.folder`, `api/_lib/rosterFolders.js`); er besteht, solange eine Liste ihn trägt. Filter, Reihenfolge und Gruppen stehen in `src/utils/rosterList.ts`, die Bildschirmteile in `src/components/RosterFolders.tsx`. Prüfung: `check_roster_folders.ts`.

`is_test` und die Aktion `reset-test` gibt es, weil das Feature erst geschlossen laufen soll — mit
erfundenen Spielern und Listen — und vor der Öffnung geleert wird. Dieses Leeren ist von Anfang an
eine echte Operation und keine Handarbeit in der Datenbank.

**Das Modul ist Alpha-gesperrt**: der Button auf der Startseite ist für alle außer Admins
deaktiviert, genau wie bei Campaign.

**⚠ Vor jedem neuen Endpoint unter `api/` das Limit von Vercel-Funktionen beachten.**

### Guards — welchen ausführen

| Nach Änderungen an… | Ausführen |
|---|---|
| Modell-/Waffenanzahlen, `computeWeaponGroups`, Trupp-Größe | `check_row_counts.ts`, `check_sole_row_counts.ts` |
| einem Optionsnamen oder `replaces` | `check_choice_weapons_match.ts`, `check_weapon_swaps.ts`* |
| Rüstkammer-Zugang, Begleiter, Champion-Rüstkammer | `check_attendants_skip_armory.ts`, `check_equip_scoped_to_champion.ts` |
| dem Aufgestiegenen Daemon Prince / Alle-Male-Varianten | `check_ascended_dp.ts` |
| Admin-Korrekturen gegenüber Blattdaten | `check_overrides_do_not_hide_sheet.ts` |
| Slots, zweiter AOP, Varianten-HQ | `check_second_aop_needs_full_first.ts`, `check_unit_slot_moves.ts`, `check_variant_hq_slot.ts` |
| einem Einheiten-Update aus den Blättern | `check_unit_update.cjs` |
| Gitfinda | `_gitfinda_test.mjs`, `_gitfinda_time_test.ts` |
| Katakana-Namen, Options-Überschriften, Changelog-Übersetzungen | `_ja_names_test.ts`, `_headers_test.ts`, `_changelog_align_test.ts` |
| Limit-Sätze, freie Slots | `check_text_limits.ts`, `check_text_limits_shadow.ts` |
| Optionen, die eine Waffe nennen | `check_weapon_reference_spelling.ts` |
| CI-Guards, Baseline | `run_guards.cjs`, `guards.baseline.json` |
| Schnappschüsse von Slots und Waffenzeilen | `snap.cjs`, `baselines/` |
| Fehler in den Sheet-Daten | `lint_sheet_data.ts` |
| dem TTS-Export | `_tts_sweep.ts`, `_tts_one.ts` |

\* die Guards in den Abschnitten oben, die nicht in dieser Tabelle stehen, liegen nur beim Maintainer; die Regel, die sie absichern, ist dort beschrieben.

### Namen in Katakana (`src/utils/localName.ts`, `src/data/names.ja.json`)

Ein japanischer Spieler wollte die Namen in Katakana. **Die Daten werden nie übersetzt**: Namen von Einheiten, Waffen und Optionen sind die Schlüssel, mit denen die Engine vergleicht; sie zu ändern würde Regeln und gespeicherte Listen stillschweigend kaputt machen. Ein Name wird nur im Moment des **Zeichnens** in Katakana umgesetzt, und nur bei japanischer Sprache: `nm(w.name)` für Namen, `rl(w.type)` / `rl(w.abilities)` für Waffenarten und Fähigkeiten, `eqText(equipped_with)` für die Ausrüstungszeile.

- `names.ja.json` ist `{ "englisch klein": "Katakana" }` (~4.500 Einträge) und ein **eigener, bei Bedarf geladener Chunk** — die anderen vier Sprachen laden ihn nie. Ein unbekannter Name wird englisch angezeigt, nie leer.
- `jaName()` versteht auch `Plasma gun - Standard`, `Plasma gun (Standard)`, `A and B`, `Two lascannons`, `The X` und ein Marker-Zeichen am Ende (`ᴹ`).
- Die Ausrüstungszeile wird per **Vorlage** übersetzt, nicht Satz für Satz (98 % haben den Rahmen `Every X is equipped with: A; B.`), in allen fünf Sprachen; nur Japanisch ändert zusätzlich die Namen. Ein Satz, der nicht passt, wird unverändert gezeigt.
- Um einen Namen hinzuzufügen, eine Zeile in die Tabelle schreiben und `npx tsx scripts/_ja_names_test.ts` ausführen: Es zeigt für jede Einheit, jedes Modell, jede Waffe und Option, was noch englisch ist.
- Eine neue Stelle, die einen Namen zeichnet, braucht `nm()` drumherum; mehr nicht.
- **Das Wiki** übersetzt beim Bauen über `wiki/src/lib/loc.ts` (`wn` Namen, `wr` Waffentypen und Fähigkeiten, `wp` in Seiten getippte Beschriftungen und Sätze, `wPhrase`, `wRange`, `wEquipped`, `wUnitType`, `wSlot`) und die Beschriftungstabelle `wiki/src/lib/phrases.ts`. Es nutzt die reinen Helfer der App (`src/utils/localName.ts`, `jaProse.ts`, `unitTypeLabel.ts`) und `src/data/names.ja.json`, die `wiki/scripts/vendor.mjs` hineinkopiert; auch die allgemeinen Psi-Disziplinen kommen aus der App (das Wiki hatte eine eigene Kopie, die abgedriftet war). Führe `node wiki/scripts/vendor.mjs` vor `node wiki/scripts/build-all.mjs` aus, sonst baut das Wiki mit den Kopien vom letzten Mal. Tippe nie englischen Text in eine Wiki-Seite: ergänze eine Zeile in `phrases.ts`.
- **Wiki: was erzeugt und was von Hand geschrieben wird.** Die Tabs Sonderregeln und Waffenfähigkeiten der Core-Rules-Seite werden aus dem Glossar (`src/data/coreRules.ts`) in der Reihenfolge der Core Rules erzeugt (`SPECIAL_KEYS` / `WEAPON_KEYS` in `wiki/src/pages/rules/index.astro`); die Armeeregeln jeder Fraktion kommen aus `src/data/factionIndexRules.ts`; Texte zu Archetypen, Armory, psionischen Kräften und Gebeten werden zeilenweise über `wd()` und `wiki/src/data/data-lines.json` übersetzt (`{ Sprache: { "englische Zeile": "Übersetzung" } }`); `wiki/src/data/rule-fixes.de.json` überschreibt einen veralteten deutschen Regeltext. Eine neue englische Zeile in den Daten erscheint in den anderen vier Wikis auf Englisch, bis sie einen Eintrag in `data-lines.json` hat. Der Rest der Seiten Core Rules und Missions wird von Hand geschrieben: Nach einem Core-Rules-Update die englischen Blöcke ändern und die vier Übersetzungen in `wiki/src/data/page-translations/` ergänzen (`node wiki/scripts/extract-page-strings.mjs` listet die Blöcke).
- Andere englische Engine-Daten haben ihren eigenen Zeichenhelfer, nie ein rohes `{x.name}`: Slots über `slotLabel(lang, slot)` (`src/utils/slotLabel.ts`), Einheitentypen über `unitTypeLabel(lang, typ)` (`src/utils/unitTypeLabel.ts`), Engagement-Namen und Regelzeilen über `engName`/`engNotes` (`src/utils/engagementText.ts`), Typ/Ziel/Dauer von Psikräften über `powerMetaLine` (nutzt die Texttabelle), und Prüfmeldungen lokalisieren ihre `{slot}`/`{unit}`-Werte in `T()` in `src/engine/validators.ts`. Eine fest eingetippte englische Beschriftung in einer Komponente ist ein Fehler: lege stattdessen einen Schlüssel in `src/i18n` an (in allen fünf Sprachen).
- **Überschriften von Optionsgruppen** (`g.header`, der Satz über jedem Optionsblock) werden Satz für Satz über `localiseAbility()` und `src/data/abilityTexts.<lang>.json` übersetzt, Schlüssel ist ein Hash des englischen Textes, genau wie bei einem Regeltext. Eine von den Blättern umformulierte Überschrift hat keine Übersetzung, bis sie ergänzt wird; `npx tsx scripts/_headers_test.ts` listet jede Überschrift des Spiels ohne Übersetzung auf, in allen vier Sprachen.
- **Prüfen, ob das Wiki übersetzt ist:** nach `npm run build` in `wiki/` vergleicht `node wiki/scripts/_audit_all_i18n.mjs <Sprache>` jede gebaute Seite mit ihrem englischen Zwilling und listet die langen Zeilen, die identisch sind (Waffen- und Einheitennamen bleiben auf Deutsch, Spanisch und Russisch absichtlich englisch); `node wiki/scripts/_audit_page_i18n.mjs <Sprache> <Pfad>` tut das für ausgewählte Seiten. Das Wiki bekommt seine deutschen Regeltexte aus `wiki/src/data/wiki-translations.json` über `setRuleOverrides` in `wiki/src/lib/i18n.ts`.

### Sicherheitsnetze: Guards in der CI, Schnappschüsse und der Sheet-Lint

Drei Werkzeuge fangen eine Regression ab, bevor ein Spieler sie sieht. Keines verändert deine Sheets.

- **Guards** (`npm run guards`, `scripts/run_guards.cjs`): führt jedes `scripts/check_*`-Skript aus, vier gleichzeitig, und vergleicht das Ergebnis mit `scripts/guards.baseline.json`. Die CI führt es bei jedem Push und Pull Request aus; ein Fehler, der nicht in der Baseline steht, blockiert den Merge. `known_failing` listet Guards, die auf einen Sheet-Autor warten (jeweils mit Grund); `needs_local_files` listet Guards, die `Codex/` oder `scratch_cx/` lesen, die nicht im Repository liegen; die CI überspringt sie. Wenn du einen Fehler behebst und ein bekannter Guard grün wird, druckt das Skript `NOW PASSES`: nimm ihn aus der Baseline. `--only <Name>` führt die Guards aus, deren Dateiname diesen Text enthält. Zwei davon bewachen eine Fehlerklasse statt einer Regel: `check_every_option_changes_something.ts` kauft jede Option jeder Einheit über den echten Store und Resolver und schlägt bei einer NEUEN Option fehl, die weder Punkte noch Profil ändert (die heutigen 149, meist Textzeilen, stehen in `scripts/baselines/dead_options.txt`; nach einem Sheet-Update mit `--update` ausführen), und die Übersetzungstests (`_changelog_align_test`, `_headers_test`, `_ja_names_test`) halten die fünf Sprachen im Gleichschritt. `check_no_option_breaks_validation.ts` macht dasselbe für den Validator (jede einzeln gekaufte Option darf keinen NEUEN Fehler auslösen; Baseline `scripts/baselines/option_validation.txt`), beide Durchläufe schalten das Merkmal, den Archetyp oder das Legacy ein, das eine Option braucht, und die CI baut außerdem das Wiki in seinen fünf Sprachen (Job `wiki`). Ein Schrittname mit Doppelpunkt und Leerzeichen ("warning only: ...") ist ein YAML-Fehler, wegen dem GitHub den ganzen Workflow ablehnt; deshalb liest `scripts/check_workflows_parse.cjs` im selben Lauf jede Datei in `.github/workflows`; setze solche Namen in Anführungszeichen. `scripts/check_render_every_card.ts` zeichnet die Karte jeder Einheit jeder Fraktion (Standard- und Maximalgröße, fünf Sprachen) und die Druckansicht einer ganzen Armee pro Fraktion mit dem echten Store und den echten Komponenten und schlägt fehl, wenn eine Karte einen Fehler wirft: die Klasse "weißer Bildschirm", die sonst keine Prüfung zeichnet. `scripts/check_no_machine_paths.cjs` schlägt fehl, wenn ein Skript einen Pfad von einem einzelnen Rechner enthält. Alle GitHub-Aufgaben laufen mit der Node-Version aus `.nvmrc`; nimm dieselbe, sonst kann eine Prüfung bei dir bestehen und dort scheitern.
- **Schnappschüsse** (`npm run snap`, `scripts/snap.cjs`): misst Slot-Belegung und jede Validator-Meldung für jede Einheit jeder Fraktion sowie die aufgelösten Waffenzeilen jeder Einheit und vergleicht mit `scripts/baselines/`. Nach einer Änderung in `src/` muss `identical` erscheinen; sonst lies die ausgegebenen Zeilen, denn das hat die Änderung im Spiel bewirkt. Ein Sheet-Update verschiebt die Baselines zu Recht: prüfe die Zeilen und führe `npm run snap:update` im selben Commit aus.
- **Sheet-Lint** (`npx tsx scripts/lint_sheet_data.ts [Fraktion ...]`): listet die Fehler in den geladenen Daten, die immer wieder zu Bug-Reports werden: Namen mit überzähligen Leerzeichen, "equipped with"-Zeilen, deren Subjekt kein Modell der Einheit nennt, ersetzte Waffen, die nicht zur Einheit gehören, gewährte Waffen, die nirgends existieren, Modelle ohne Werte und Optionen, die für die ganze Einheit geschrieben sind, obwohl sie aus mehreren einzelnen Fahrzeugen oder Läufern bestehen kann („Must pick two weapons“ bei zwei Dreadnoughts: schreibe „Every model must pick two weapons“) und dieselbe Waffe (Name, Reichweite, Typ, S, AP, D) mit unterschiedlichen Fähigkeiten auf zwei Einheiten einer Fraktion (Lascannon hier AT(2), dort AT(3)): nicht immer ein Fehler, also frage den Autor. Führe es nach jedem Sheet-Update aus; seine Ausgabe schickst du an die Sheet-Autoren. Die CI führt `--check` als Warnung aus: ein NEUER Fehler erscheint dort, blockiert den Merge aber nicht; `--write-baseline` übernimmt die heutigen Funde. Außerdem listet er als Hinweis jede Option, die eine Waffe mit anderer Groß-/Kleinschreibung oder anderen Leerzeichen als die Waffenzeile nennt (der Loader zeigt sie schon auf die richtige Zeile, nichts bricht; er hält jede Korrektur in `weaponReferenceCorrections` fest).
- **Sheets gegen Daten** (`node scripts/check_sheets_vs_data.cjs`): vergleicht jedes Fraktions-Sheet in `Codex/` mit den Daten (Einheiten, Armory-Gegenstände, Preise und Texte, Archetypen, Legacies, Traits, psychische Kräfte) in etwa 15 Sekunden. Bereits gelesene und akzeptierte Unterschiede stehen in `scripts/baselines/sheet_differences.txt`; ein neuer schlägt fehl. Nach einer Sheet-Änderung ausführen (`--live` liest die von `fetch_codex.cjs` geladenen Kopien), die Daten korrigieren und mit `--update` nur akzeptieren, was ein Tippfehler im Sheet oder eine andere Schreibweise ist. Die CI überspringt es, weil die Sheets nicht im Repository liegen.

### Regeln aus dem Text des Datenblatts: Ward-Save, Reichweitenbonus, "zahlt keine Traits"

- **Ward-Save.** `wardSaveIn` (`src/engine/equipMods.ts`) ist der einzige Leser. Ein Ward, der nur in einem Moment oder gegen bestimmte Angriffe gilt ("as long as", "while within 3\"", "against ranged attacks", "once per game"), ist nicht der Ward des Modells und bleibt Text.
- **Wem gehört es, und wann?** `grantText.ts` liest den Text jedes Gegenstands, jeder Option, jedes Traits und jeder Fähigkeit Satz für Satz. Ins Profil kommt nur, was der Träger immer hat; "a chosen unit gains...", "once per game..." und "against ranged attacks" bleiben Text. Eine neue Formulierung gehört dorthin, nie in die Ansicht, die sie falsch zeigt. Prüfung: `check_own_ability_lines.ts`.
- **Was ist es geworden, und was tut die Regel?** Ein Modell, das zum Techmarine, Apothecary, Psioniker oder Priester aufgewertet wird, bekommt diese Rolle an einer Stelle (`addRole` in `keywords.ts`), und alles mit "Only for ..." folgt ihr. Eine nur beim Namen genannte Regel bekommt ihren Text aus `namedRule.ts`. Prüfung: `check_named_rules.ts`.
- **Was eine Einheit hat, in jeder Ansicht.** `ownAbilityLines` (`src/lib/battleProfile.ts`) ist die einzige Liste der Fähigkeitszeilen einer Einheit: die des Datenblatts, ohne die nicht gekaufter Aufwertungen (`upgradeLines`, `src/lib/upgradeGroups.ts`), plus die gekauften. Karte, Druck, Battle View und Tabletop-Export nutzen sie.
- **Welche Marks hat sie?** Frage `marksOf` (`src/engine/marks.ts`); schreibe nicht `unit.locked_mark ?? item.mark`. Der Ascended Daemon Prince und der Black-Crusade-Champion haben alle vier. Prüfung: `check_marks_one_answer.ts`.
- **Was kostet es?** Frage `itemPrice` (`src/engine/itemPrice.ts`). Für wen welcher gedruckte Preis gilt (Charakter, Monstrous Creature, Fahrzeug, Dynasty Scion ...), steht in `src/data/armoryColumns.ts`, übernommen aus dem Kopf jedes Armory-Tabs; das Wiki druckt dieselben Überschriften (`wiki/src/lib/armoryPrice.ts`). Prüfung: `check_armory_columns.ts`.
- **Eine Regel wird einmal formuliert.** Der Tipp-Text einer Codex-Regel ist die Zeile ihres Index-Tabs (`INDEX_WORDED` in `src/data/coreRules.ts`); schreibe keine zweite Fassung. Prüfung: `check_rules_one_text.ts`.
- **Von Hand geschriebene Zusammenfassungen veralten.** Die Seiten Core Rules und Missions des Wikis, das Feldhandbuch (`CheatSheetModal.tsx`) und `src/data/ttsGame.ts` sind getippt. `check_rulebook_sections.cjs` merkt sich einen Fingerabdruck jedes Regelwerk-Abschnitts und nennt bei einer Änderung die Texte, die neu gelesen werden müssen; lies sie und führe es dann mit `--update` aus.
- **Wann wird das Wiki neu gebaut?** `wiki/scripts/should-skip-build.sh` vergleicht alles seit dem letzten Wiki-Deployment mit den Dateien, die das Wiki kopiert (`node wiki/scripts/vendor.mjs --list`). Prüfung: `check_wiki_rebuild.cjs`.
- **"One weapon gains..."** Welche Waffen ein Gegenstand verbessern darf, lesen `weaponTargetKind` / `requiresWeaponTarget` (`src/engine/equipMods.ts`), und was er gibt, `readChosenWeaponEffect`. Eine neue Formulierung gehört dorthin, nicht in eine Namensliste. `check_weapon_target_items.ts` kauft jeden solchen Gegenstand und prüft die Zeile der Waffe.
- **Was eine Option verkauft.** `src/data/soldWeaponProfiles.ts` gibt der Karte das Armory-Profil einer Waffe, die das Datenblatt ohne eigene Zeile verkauft. `check_sold_weapon_profiles.ts` kauft jede Option und prüft, dass bezahlte Munition nicht vorher erscheint. `check_archetype_slots.ts` testet jeden Archetyp-Satz, der Einheiten verschiebt.
- **Bevor du eine fehlschlagende Prüfung entfernst, lies das Datenblatt.** Zwei im November als veraltet entfernte Prüfungen hatten recht: Eine davon hatte den Fehler beim Ascended Daemon Prince erkannt.
- **Reichweitenbonus eines Traits.** `weapon_range` (alle Fernkampfwaffen) oder `weapon_range_by_name` (die vom Datenblatt genannten Waffen, verglichen mit dem Waffennamen) verwenden. Eine Reichweitenerhöhung nicht nur als `unit_ability`-Satz stehen lassen.
- **"They do not pay points for any army traits".** `paysNoTraitPoints` (`src/engine/textLimits.ts`) liest den Satz vom Datenblatt; die Einheit behält die Traits und zahlt sie nicht.
- **Ist diese Liste sicher?** Eine Liste kann jeder schreiben. `cleanSavedList` (`src/engine/savedList.ts`) lässt nur die Felder einer Liste durch und macht jede Anzahl zu einer Zahl; ein neues Feld von `ArmyState` muss dort genannt werden, sonst kompiliert die App nicht. Baue nie HTML aus Text (`dangerouslySetInnerHTML`): Das zeichnet React. Prüfung: `check_shared_list_safety.ts`.
- **"Can not be selected without having an Overlord in the army."** Wird auf jedem Datenblatt gelesen, das den Satz druckt (`requires`), ohne Liste. Ein Lord mit "upgraded to an Overlord" zählt als Overlord (`entryNames`). `check_sheets_vs_data.cjs` meldet eine Einschränkung, die in den Daten fehlt ("rule line not in the app"): die Zeile am Ende von `option_groups` der Einheit ergänzen. "Can't be selected without a Platoon Command Squad." ist derselbe Satz für eine Einheit, die damit verknüpft sein muss: `platoonRatios.ts` prüft die Verknüpfung, und ein Archetyp hebt sie mit `waivesRequiredUnit` auf.
- **Eine Legacy, die ihre Traits nennt** (The Holy Trinity). In `src/engine/forcedTraits.ts` eintragen (Namen und Pauschalpreis); Store, Auswahl und verbündetes Kontingent lesen es von dort.
- **Gegenstände, die einander ausschließen** ("Can not be taken together with other plagues", "Limit one crest per model"). `src/engine/itemFamilies.ts` liest die Familie aus dem Text des Gegenstands; Armory und Validator nutzen beide diese Stelle, ein neuer Gegenstand braucht also nur den Satz.
- **Welche Rüstung trägt es, und wer passt in einen Transporter?** Frage `wornArmour` (`src/engine/armour.ts`) und `canBoard` (`src/engine/transportGate.ts`); beide lesen die Worte der Tabelle ("Gravis armor only", "transport capacity of 10 infantry models or 1 Dreadnought"). Schreibe kein `armourKeyword` von Hand. Prüfung: `check_armour_and_transports.ts`.
- **Validator-Meldungen** laufen über `T('key', {...})` mit Text in den fünf Sprachen; `scripts/check_validator_messages_translated.cjs` schlägt bei Englisch im Code fehl.
- **Listen von Waffenfähigkeiten** liest `normaliseAbilityList` (`src/data/coreRules.ts`), beim Laden einer Fraktion auf jede Waffe angewendet und auch im Wiki: Ein fehlendes Komma, ein Leerzeichen vor dem Wert oder eine andere Schreibweise braucht keine Korrektur in den Daten. Eine neue Schreibweise nur dann in `ABILITY_SPELLINGS` eintragen, wenn die Core Rules keinen Zweifel lassen, dass es dieselbe Regel ist.
- Prüfung: `npx tsx scripts/check_sororitas_gh347_350.ts`.

### Wenn etwas abstürzt (`ErrorBoundary.tsx`, `src/lib/crashReport.ts`)

Jede Einheitenkarte, das Prüffeld, die großen Fenster und die ganze Seite liegen in einem `ErrorBoundary`. Der äußerste lässt zuerst die Selbstreparatur in `index.html` einen veralteten Build löschen und einmal neu laden; sein Panel erscheint nur, wenn derselbe Fehler wiederkommt. „Bericht senden“ öffnet ein öffentliches GitHub-Issue pro Absturz (Label `crash`), weitere Listen kommen als Kommentare. Niemals den Armeenamen, Kontodaten oder ein Entwurfsbuch hinzufügen: `scripts/check_crash_report.ts` prüft das für jede Fraktion.

### Lint und die tägliche Überwachung der Sheets

- `npx eslint src --quiet` läuft im CI und blockiert echte Fehler (Hooks in falscher Reihenfolge, bei jedem Render neu erzeugte Komponenten). Stilhinweise sind Warnungen, siehe `eslint.config.js`.
- `watch-sheets.yml` führt täglich `scripts/watch_sheets.cjs` gegen die öffentlichen Sheets und Regeldokumente aus und pflegt ein Issue mit dem Label `sheet-update`. Sind die Änderungen eines Sheets in der App und liegt die neue Kopie in `Codex/`, `node scripts/watch_sheets.cjs --update <Fraktion>` ausführen und `scripts/baselines/sheet_rows.json` committen; das Issue schließt sich dann selbst.

### Wohin die großen Dateien gewandert sind

`resolver.ts` behält das Einheitenprofil; `loadout.ts` sagt, welche Waffen eine Einheit trägt, `weaponGroups.ts` baut die Waffentabelle und `weaponBoosts.ts` ändert ihre Zeilen. `ArmoryModal.tsx` nutzt `ArmoryRows.tsx` und `armoryPrices.ts`; `UnitCard.tsx` nutzt `UnitCardTables.tsx` und `unitCardIcons.ts`; `PrintView.tsx` nutzt `PrintCards.tsx`, `PrintPages.tsx` und `printTheme.ts` (Fraktionssymbole und -farben). Was `resolver.ts` exportierte, lässt sich weiterhin von dort importieren.

### Ein Kauf erreicht so viele Modelle, wie bezahlt wurden

Dürfen mehrere Modelle einer Einheit kaufen, gilt ein Armory-Exemplar für ein Modell, Anführer zuerst. `src/engine/armoryCopies.ts` sagt, wer kauft, wie viele Exemplare passen und welche übrig sind; `src/engine/weaponShares.ts` teilt eine Waffenzeile zwischen Modellen mit und ohne Verbesserung; `src/lib/weaponRows.ts` gibt Karte, Schlachtansicht, Ausdruck und Tabletop-Export dieselben Zeilen. Wende einen Gegenstand nie auf `item.size` Modelle an. Prüfung: `npx tsx scripts/check_armory_copies.ts` kauft Gegenstände in jeder Einheit jedes Codex.

Prüfung für die Armory-Fenster: `npx tsx scripts/check_armory_windows_open.ts` öffnet jeden Knopf für Armory, Veteranen und Fahrzeugausrüstung und schlägt fehl, wenn eines leer ist.

### Armeeregeln, Traits und Archetypen in den Worten des Blatts

Was eine Index-Regel, ein Trait, ein Legacy oder ein Archetyp bewirkt, wird aus seinem Satz gelesen, und die Karte druckt genau diesen Satz. Schreibe nie eine Zusammenfassung einer Regel in den Code.

- `src/engine/indexEffects.ts`: die "Special rules" des Index (`src/data/factionIndexRules.ts`, erzeugt mit `node scripts/gen_index_rules.cjs --write` nach `fetch_codex.cjs`). `armyResource` zählt "for every 500 points of game size". `src/engine/alliedSecured.ts`: das "Objective secured!" des Verbündeten. Prüfung: `check_index_rules.ts`.
  Derselbe Befehl liest die Regeln, die ein Codex auf einem eigenen Tab druckt (Acts of Faith, Animosity of the Gods, Legendary Retinue, die Daemonkin-Tabellen); `check_sheet_tabs_shown.cjs` schlägt fehl, wenn ein Tab auf keinem Bildschirm erscheint. Ein Archetype wird nur durch sein `desc` aus dem Blatt beschrieben: keine eigenen Notizen daneben schreiben.
- `src/engine/say.ts`: ein Satz, den die Engine anzeigt (warum eine Einheit ausgegraut ist, welche keinen Slot belegt), ist `say('key', {...})`, nie Englisch im Code. `check_validator_messages_translated.cjs` liest die Engine und die Bildschirme, `check_army_texts_translated.ts` die Texte der Blätter.
- `src/engine/optionCaps.ts` (`armyExtra`): was der Rest der Armee zum Limit einer Option beiträgt, etwa "one weapon per HQ selection". `takenFromSameList` schließt die übrigen Kästchen derselben gedruckten Liste ("May be upgraded to one of the following: Priest, Psyker"): Gib diesen Gruppen im JSON der Einheit denselben `one_of`-Wert.
- Trait-Tabellen (`codex_<fraktion>/traits.ts`): nur Effekte. `{ type: 'own_text' }` druckt den Satz des Blatts; `namedOwnText` (`src/engine/loadout.ts`) macht dasselbe für einen Gegenstand oder eine Kraft, `markAbilityLine` (`src/lib/markMods.ts`) für eine Mark. Prüfung: `check_own_words.ts`.
- `src/engine/closedArmory.ts`: was aus einem Armory gekauft wurde, das nicht mehr offen ist (Mark, Legacy, Trait, Archetyp), für jeden Codex und beide Detachments. Prüfung: `check_closed_armories.ts`. Es meldet auch Ausrüstung an einer Einheit, deren Tabelle ihr gar kein Armory gibt (`mayBuyGear`).
- `src/engine/borrowedDaemonWeapon.ts`: die Daemon weapon von "Path of Damnation".
- `src/engine/archetypes/dataPatch.ts`: Datenblätter, wie ein Archetyp sie ändert. `weaponExchanges` liest "must upgrade their X to a Y for +N points" und nimmt das Profil von Y aus dem Armory. `validation/archetypeComposition.ts` prüft, was ein Archetyp verlangt. Prüfung: `check_archetype_demands.ts`.
- Übersetzt wird Satz für Satz (`localiseAbility`): nur die geänderten Sätze in `src/data/abilityTexts.<lang>.json` ergänzen. `check_own_words.ts` listet die fehlenden auf.

### Zwei Kontingente, ein Regelwerk

Hauptarmee und verbündetes Kontingent haben je einen eigenen Codex und eigene Anpassungen. `src/engine/detachment.ts` sagt, zu welchem eine Einheit gehört (`codexFor`, `stateFor`, `broughtFrom`); frag dort, statt `factionSource` von Hand zu vergleichen. `src/engine/catalogue.ts` nennt die wählbaren Einheiten eines Kontingents, `src/engine/validation/detachmentRules.ts` prüft ein Kontingent (läuft für jedes einmal) und `src/hooks/useSupportCodices.ts` lädt die Codizes, die ein Archetyp oder Legacy öffnet. Prüfungen: `check_allied_parity.ts`, `check_allied_same_rules.ts`.

Für die Ansichten gilt dieselbe Regel: `UnitCard`, `ArmoryModal`, `PsychicModal`, der Ausdruck und die Schlachtansicht fragen einmal, ganz oben, nach Codex und Anpassungen der Einheit und lesen für eine Einheit nie `store.archetype` oder den Hauptcodex. `datasheetCodex` ist der Codex, in dem das Datenblatt steht (Kräfte, Drones), `hostCodex` die Armee, in der die Einheit dient ("if the squad is part of a Space Marine army"), und die gedruckten Regeln kommen aus `detachmentsOf`, einmal pro Kontingent. Prüfung: `npx tsx scripts/check_allied_screens.ts` zeichnet dieselben Einheiten als Hauptarmee und als Verbündete und vergleicht, was der Spieler sieht.

**Regeln werden aus ihrem Text gelesen.** Wenn ein neuer Gegenstand, Trait oder Archetyp nichts bewirkt, zuerst hier nachsehen:

- `src/engine/traitScope.ts`: welche Einheiten ein Trait erreicht ("Only for creature models and Walkers that do not already have a 4+ armor save"). Die Effekte in den `traits.ts` tragen `applies_to: 'all'`; die Grenze kommt aus dem Text. Traits werden an einer Stelle neu berechnet, im `set` von `src/store/army.ts`, nach jeder Änderung der Armee. Prüfung: `check_trait_scope.ts` schlägt fehl, wenn eine Tabelle eine unbekannte Formulierung bringt.
- `src/engine/chosenWeaponText.ts`: Gegenstände, die eine gewählte Waffe verbessern, fragen nach ihr. Prüfung: `check_weapon_target_items.ts`.
- `src/engine/equipMods.ts` (`armourSaveIn`, `parseOptionText`): Rettungswürfe, Panzerung und Werte im Text von Gegenständen und Optionen. Prüfung: `check_item_text_effects.ts`.
- `src/utils/numberWords.ts`: ausgeschriebene Zahlen ("up to three"). Keine weitere Liste mit Zahlwörtern anlegen.
- Archetypen (`src/engine/archetypes/`): den Satz deklarieren, nie die Einheit in der Engine. `requiresHqUnits` (Pflicht-HQs), `requiresItems` (Ausrüstung, ohne die eine Einheit nicht erlaubt ist), `grants` (verliehene Fähigkeiten), `maxMovement`, `lowMoveMustEmbark`, `troopsCount: 'supplement'` (nur Troops des Supplements zählen), `grantsAssassin`, `choiceBeside`. Prüfung: `check_archetype_text_effects.ts`; für jeden neuen Archetyp eine Zeile ergänzen.
- Kein Lookbehind (`(?<=`, `(?<!`) in regulären Ausdrücken unter `src/`: iOS vor 16.4 zeigt eine leere Seite. Prüfung: `check_no_lookbehind.cjs`.

### Tauschoptionen und Gegenstände, die Waffen verbessern

- `src/engine/swapPool.ts` beantwortet "wie viele Modelle können noch tauschen": Es liest aus dem Ausrüstungssatz, wer die Waffe trägt, teilt den Vorrat zwischen Optionen, die dieselbe Waffe tauschen, und berechnet "All remaining models may swap..." aus dem Rest (nie als Zahl gespeichert). `src/engine/optionCaps.ts` liefert das Maximum jedes Zählers. Karte, Store, Preis, Waffentabelle und Armeeprüfung fragen diese beiden; zähle Modelle nirgendwo sonst. Prüfung: `npx tsx scripts/check_swap_pools.ts`.
- `src/engine/weaponBoostText.ts` liest aus dem Text des Gegenstands, was er mit Waffen macht ("All arc weapons of the model gain...", "The Immolator's Twin heavy flamer gains..."); `weaponBoosts.ts` wendet es an. Ein neuer Gegenstand in dieser Formulierung braucht keinen Code. Prüfung: `npx tsx scripts/check_weapon_boost_text.ts`.
- `ownerModels()` in `swapPool.ts` sagt, zu welchem Modell eine Option in der Waffentabelle gehört: die Zeilen aus den Daten oder das beförderte Modell, mit dem ihr Satz beginnt ("The Exarch can swap..."). Prüfung: `npx tsx scripts/check_promoted_model_rows.ts`.
- `src/engine/validation/archetypeComposition.ts` ist die einzige Prüfung, welche Einheiten ein Archetyp zulässt, für die Hauptarmee und für ein verbündetes Kontingent. Sie beurteilt nur den eigenen Codex des Archetyps, nie die Einheiten, die er aus einem Supplement mitbringt. Prüfung: `npx tsx scripts/check_archetype_composition.ts`.
- `src/lib/wardSave.ts` ist die einzige Berechnung des Ward-Saves (`wardSave()` ist `wardSources().value`). Prüfung: `npx tsx scripts/check_ward_save.ts`.
- `src/engine/loadoutText.ts` enthält das Lesen von "Every X is equipped with: ..." (auch "Xs and Ys are ..." und "... is additionally equipped with"): `loadoutOf(unit, model)` ist die Startausrüstung eines Modells. `loadoutSpeaksOf` (`src/engine/loadout.ts`) sagt, ob ein Satz von jemandem spricht, der in der gebauten Einheit ist (eine nicht genommene Aufwertung ist niemand): Ausrüstungszeile, Waffentabellen und getragene Waffen fragen alle dort. Prüfung: `scripts/check_upgrade_loadouts.ts`.
- `abilitiesOf()` in `src/lib/weaponRows.ts` schreibt die Fähigkeitenspalte einer Waffe für Karte, Ausdruck, Kampfansicht und Tabletop-Export; füge erhaltene Fähigkeiten nie selbst an. Was die Tabelle kumulativ nennt, wird als `cumulative Sunder(1)` übergeben, und `abilityMerge.ts` addiert es zum besten Wert. Eine Exarch-Kraft der Eldar wird aus ihrem Satz gelesen (`readModelWeaponsAbility()` in `weaponBoostText.ts`). Prüfung: `npx tsx scripts/check_weapon_abilities_once.ts`.
- `src/engine/weaponLedger.ts` sagt, wem eine Waffe gehört: Eine Zeile hat die Startausrüstung ihrer Modelle, plus was Optionen geben (`weaponsOfChoice()` in `optionWeapons.ts`), plus Gekauftes, minus Getauschtes. Frage nirgendwo sonst "gehört dieser Kauf dem Anführer?". Prüfung: `npx tsx scripts/check_option_weapon_counts.ts`.
- Eine Auswahl mit dem Namen einer Zeile der Profiltabelle (`variant_models`) IST dieses Modell (`choiceVariant()` in `points.ts`), und die Regeln unter dem Namen eines Spezialisten gehören nur ihm (`upgradeGroups.ts`): Kopiere sie nicht in die Auswahl.

### Limit-Sätze, die ein Datenblatt druckt (`src/engine/textLimits.ts`)

Eine Optionszeile eines Datenblatts ohne Auswahl kann ein Limit sein: "Only one Shield-Captain per army." (`unique`), "For every Dracon (HQ) selection, the army may include one Kabalite Trueborn unit." (`cap`) oder "For each HQ selection, one Preacher may be selected that does not occupy an Elite slot." (`free`). Ein einziges Modul liest sie, damit das Sheet die einzige Quelle ist; früher war jedes eine von Hand geschriebene Funktion pro Einheit, und ein neuer Satz blieb Text, bis es jemand bemerkte. Zwei Einheiten, die DENSELBEN `unique`-Satz drucken (die beiden Shield-Captains der Custodes), teilen sich ein Limit. `TEXT_DRIVEN` in dieser Datei listet die Einheiten, die der Leser heute durchsetzt (das Shield-Captain-Paar, Court of the Archon, Kabalite Trueborn, Preacher sowie die Einheiten mit freiem Slot, die an benannte Einheiten oder an die Spielgröße gebunden sind: Servitors, Sub-Commander, Ethereal Guard, Cryptothralls, die Kroot-Eskorten und der Shaper, Spiritseer, Cultist Firebrand, die neun Genestealer-Cults-Elites, Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood, Voidmaster, Hexmark Destroyer und Slaughterbound ("For each Lord or Skorpekh Lord, a Hexmark Destroyer can be chosen that does not occupy an elite slot.", "For every \"Eightbound\" unit, you may select one Slaughterbound without using up an Elite slot."; die Ankernamen des Hexmark sind exakte Einheitennamen, siehe `EXACT_ANCHORS`); die letzte Formulierung wird auch aus einer Fähigkeitszeile wie "Concession: One unit of Crusaders can be selected for each Missionary or Preacher ..." gelesen). Ein Satz zur Spielgröße behält seine Rundung: "For every 500 points of game size" rundet ab, "For each started 500 points" rundet auf; der Commissar ist an Infanterie-Auswahlen gebunden (`infantryAnchored`). Die älteren `compute...FreeSlots`-Funktionen in `src/engine/freeSlots.ts` laufen für alle anderen Einheiten weiter: verschiebe eine Einheit nur dann nach `TEXT_DRIVEN` (und lösche ihre Funktion), wenn `npx tsx scripts/check_text_limits_shadow.ts` zeigt, dass der Leser sie nachbildet, und ein Schnappschuss der Slot-Nutzung aller Einheiten vorher und nachher identisch ist. Nie eine Einheit eintragen, die eine alte Funktion schon abdeckt, sie würde doppelt gezählt. Ein Sheet, das das Limit anders formuliert, wird nicht gelesen: bitte den Autor um den üblichen Satz.

### Optionsgruppen aus dem Sheet-Skript: was der Loader normalisiert (`src/data/loaders.ts`)

Das Skript, das die Sheets in Einheitendateien umwandelt, schreibt jede Zeile "Every X may..." als einfache Gruppe, und die App kann ein Sheet nicht von innen reparieren. Deshalb werden einige Formen beim Laden der Fraktion normalisiert. Bearbeite die erzeugten Einheitendateien dafür nicht von Hand: ergänze oder ändere die Regel in `loaders.ts` und sag dem Sheet-Autor Bescheid, wenn der Fehler im Sheet liegt.

- `normaliseEveryModelPick`: eine Gruppe mit der Überschrift "Every Mek Gun must select one weapon" ist eine Wahl für JEDES Modell. Beispiel: Ork Mek Gunz; von Größe 1 auf 2 blieb EINE Waffe; jetzt ist die Gruppe `per_model`, und Waffenanzahl und Preis folgen der Einheitengröße.
- `normaliseMustPickPerModel`: "Must pick one weapon from this list" bei einer Einheit mit mehreren Modellen ist eine Wahl für JEDES Modell (`every`), wie bei der Field Ordnance Battery. Beispiel: die Lancebreakers der Knight Households (Teams zu 1-4) kamen aus dem Skript als eine Wahl für alle Teams.
- `linkSharedCapGroups`: die Sheet-Regel "Any number of models may do one of the following" steht als mehrere Gruppen im Skript-Ergebnis. Sie bekommen `shares_cap_with` (die Indizes der anderen), und `setOptionQty` in `src/store/army.ts` hält die Summe bei der Einheitengröße. Beispiel: Boyz, "Replace their Choppa and Slugga with a Shoota" und "Be additionally equipped with a Shoota" zusammen dürfen bei 10 Modellen nicht über 10 kommen.
- `requires_choice`: ein Tausch gegen eine Waffe, die das Modell noch nicht hat (Boyz: "two Boyz equipped with a Shoota may swap it"), bleibt auf der Karte, ausgegraut und mit seinen Optionen samt Preisen, bis die nötige Wahl getroffen ist. Verstecke nie eine Regel, die das Sheet zeigt.
- `normaliseWeaponReferences`: eine Option, die eine Waffe nennt ("Warp autopistol and Chainsword may be replaced"), findet die Waffe der Einheit, egal welche Groß- und Kleinschreibung oder Leerzeichen das Sheet benutzt ("Warp Autopistol", "Shardlauncher "). Nur was die Engine liest (`replaces`, `removes_weapons`) wird auf die Schreibweise der Waffenzeile gesetzt; gezeichnete Namen bleiben wie im Sheet. Beispiel: die Chaos-Space-Marines-Tzaangors, die auf Eldritch shield und Tzaangor blade tauschen, verlieren jetzt ihre Warp autopistol. Guard: `check_weapon_reference_spelling.ts`.

### Eigenschaften, die ein Upgrade und kein Pauschalbonus sind (`OPT_IN_TRAITS`, `src/store/army.ts`)

"Purity above All" (Apothecary) und "Sons of Mars" (Techmarine) bei den Space Marines sowie "Abhuman Auxiliaries" bei der Imperialen Armee sind ein Kästchen an jeder Einheit, die sie nutzt, und nur diese Einheiten zahlen. Um eine hinzuzufügen, trage ihren Namen in `OPT_IN_TRAITS` ein und, falls es eine Bedingung gibt, in `optInTraitApplies`. Beispiel: Sons of Mars wird nur für Infanterie angeboten, die kein Charakter ist und das Arsenal erreichen kann.

### Waffenverbesserung, die ein Sergeant kauft (`championBoostSelIds`, `src/engine/resolver.ts`)

Ein Arsenal-Gegenstand wie das Ork-"More Boom!" (+2 Stärke), den der Nob oder ein Sergeant kauft, ändert nur SEINE Kopie der Waffe: der Resolver gibt ihm eine Ein-Modell-Zeile unter seinem eigenen Namen und lässt die Zeile der Einheit in Ruhe. Wer ihn kauft, entscheidet, wer ihn kaufen kann: ein Preis nur in `p_char` oder eine Einheit, in der nur der Champion Arsenalzugang hat (Flash Gitz).

### Die Einheitendateien aktualisieren ("Run unit update")

Der Knopf im Inquisitor-Panel startet die Action `update-units.yml`, die einen Pull Request öffnet und nie auf `main` pusht. Sie schreibt nur Einheiten neu; Arsenal, Army Customisation, Archetypen und psychische Kräfte folgen weiter von Hand dem Sheet. Erhöhe nach dem Merge die Fraktionsversion in `src/data/factionCatalog.ts` nur, wenn auch diese Teile übereinstimmen, und benenne `Codex/<Fraktion> X.ods` um (`node scripts/fetch_codex.cjs <Fraktion>` meldet es, wenn sich die Version ändert).

### Anleitungen für die komplexen Fälle

**1. "Die App zeigt etwas anderes als das Sheet"** (die Boyz-Meldung, November 2026)
1. Prüfe, was der Spieler nutzt: das Versionsabzeichen in der Ecke (zum Beispiel `v1.88g`), dann ein erzwungenes Neuladen (Strg+Umschalt+R); der Service Worker kann einen alten Stand ausliefern.
2. Vergleiche Sheet und Daten: `node scripts/fetch_codex.cjs <Fraktion>` zeigt, ob sich das Live-Sheet bewegt hat; lies die OPTIONS-Zeilen des Sheets gegen die `option_groups` der Einheit.
3. Öffne die App, füge die Einheit hinzu und lies die Karte (im Browser-Panel `get_page_text`). Die Daten können stimmen und die Karte kann trotzdem eine Regel verstecken: achte auf `requires_choice`, `available_if`, `requires_trait`, `variant_link`.
4. Entscheide, wo der Fehler liegt: im Sheet (sag es dem Autor, nie außen herum flicken), in einer Form, die das Skript schlecht schreibt (`loaders.ts`), in der Karte (`UnitCard.tsx`) oder in der Engine (`resolver.ts`, `points.ts`).

**2. Eine Option, die von einer anderen Wahl abhängt** - welches Feld
- Der Tausch braucht eine Waffe, die das Modell nur aus einer anderen Gruppe bekommt: `requires_choice` (Boyz: der Tausch gegen Big shoota braucht eine Shoota).
- Diese Wahl senkt die Obergrenze einer anderen Gruppe: `reduced_when_selected` (Warbuggy: drei kleine Waffen, eine mit großer Waffe).
- Zwei Gruppen sind eigentlich eine Sheet-Regel ("do one of the following"): `shares_cap_with` (Boyz: die zwei Shoota-Gruppen teilen sich die Einheitengröße).
- Ein Modell des Trupps wird befördert: `variant_link` (Boyz: ein Boy wird zum Nob).
Teste nach der Änderung die Einheit in der App und fahre jeden Zähler bis zur Grenze.

**3. Eine Änderung testen und pushen**
1. `npm run build` muss durchlaufen. Starte bei sichtbaren Änderungen den Vorschau-Server, füge die Einheit hinzu und lies die Karte; verlass dich nie nur auf die Daten.
2. Um nur einen Teil zu pushen, während andere Commits lokal bleiben, lege einen Worktree von `origin/main` an, wende nur diese Dateien an, pushe von dort und lass deinen Branch unverändert.
3. Pushe nicht ohne das Ja des Besitzers, und erhöhe Banner-Schlüssel und Revisionsbuchstaben beim Push, nicht vorher.

### Ein Arsenal-Gegenstand mit zwei Wahlen und eine Einheit, die ihren Slot nicht braucht

- **Zwei benannte Wahlen in einem Gegenstand** (Eldar "Paragon of war": "It must chose two Exarch powers"): beide Namen stehen zusammen in `ArmorySelection.chosenPower` als `"A + B"`. Das Arsenal-Fenster zeigt zwei Auswahlfelder und fügt den Gegenstand mit nur einer Wahl nicht hinzu; `getActiveExarchPowers` in `src/engine/resolver.ts` trennt den Text. Nutze dieselbe Form für jeden neuen Gegenstand, der zwei Dinge wählen muss.
- **Eine Einheit, die "keinen Slot belegt"** (Necrons Catacomb Command Barge: "Does not use up an HQ slot", eine pro Lord): schreibe in `src/engine/freeSlots.ts` eine Funktion `compute...FreeSlots`, die zurückgibt, wie viele Einheiten befreit sind, plus eine Notiz, und füge sie zu `computeFreeSlotAdjustments` hinzu. Slot-Panel und Validator lesen diese eine Funktion, deshalb können sie sich nie widersprechen.

### Gitfinda — Spieler gesucht (`api/_lib/gitfinda.js`, `src/components/GitfindaModal.tsx`)

Eine Tafel, auf der Spieler „ich suche ein Spiel“ veröffentlichen (Armee, Skirmish / Pitched / Epic, Punkte, eine IANA-Zeitzone und ihre freien Zeiten); andere durchsuchen sie und drücken **Match**, und jedes Match bekommt einen privaten Chat. Nach Dominics Anforderungsdokument gebaut; **Beta** — was bewusst noch fehlt (keine E-Mail, kein Blockieren), steht in `ki-gitfinda-beta-scope-01`.

| Datei | Aufgabe |
|---|---|
| `api/_lib/gitfinda.js` | **Alle Regeln und das ganze SQL.** Es bekommt `sql` als Parameter statt es zu importieren, damit es gegen ein echtes Postgres getestet werden kann |
| `api/gitfinda/[action].js` | Eine dünne Route: meldet den Aufrufer an, wählt die Aktion, macht aus einem `Refusal` JSON. Sie ist die **12. und letzte** Vercel-Funktion, die der Hobby-Plan erlaubt — leg eine Route in eine andere, bevor du weitere hinzufügst |
| `src/components/GitfindaModal.tsx` | Durchsuchen, Erstellen, Meine Beiträge, Meine Matches + Chat |
| `src/lib/gitfindaTime.ts` | Zeitzonen: Eine Zeit wird als Uhrzeit in der Zone des Posters eingegeben, als Zeitpunkt gespeichert und umgerechnet angezeigt |
| `public/gitfinda/*.png` | Die 9 sauberen Symbole aus dem Mockup-Paket. Die Fraktionsembleme des Pakets wurden NICHT verwendet (die README warnt vor Ähnlichkeit mit bestehender Ikonografie) — Armeen nutzen `public/faction-symbols/` `logo.webp` / `logo-small.webp` ist das Goblin-auf-der-Rakete-Logo von Dominic (schwarzer Hintergrund, daher mit `mix-blend-screen` gezeichnet). |

Leicht falsch zu machen:

- **Nur `active` und `cancelled` werden gespeichert.** *Expired* (alle Zeiten vorbei) und *Matched* (jemand hat gematcht) werden beim Lesen abgeleitet — es gibt keinen Job und nichts zu synchronisieren.
- **Eine Ablehnung trägt einen Übersetzungsschlüssel** (`gfErrArmy`, …), den der Browser nachschlägt, damit der Spieler sie in seiner Sprache liest. Eine neue Ablehnung braucht den Schlüssel in `src/i18n/index.ts` (en, de, es) und in `ru.json` / `ja.json`.
- **Nie `t` oder einen Inline-Callback in die Abhängigkeiten eines Hooks setzen.** `useT()` gibt bei jedem Rendern eine neue Funktion zurück; das startete die Effekte endlos neu (eine Endlosschleife von Anfragen und ein Chat, der sich selbst leerte). Die Komponente hält die letzten Werte in Refs (`useLatest`).
- **Die Armeeliste des Browsers ist eine Kopie der des Servers** (`GITFINDA_ARMIES` / `ARMIES`); der Test schlägt fehl, wenn sie auseinanderlaufen.

**Discord-Ankündigungen.** Wenn jemand ein Spiel einstellt, kann `discordNotifier` über einen Webhook eine kurze Nachricht an den Discord der Community senden (`GITFINDA_DISCORD_WEBHOOK` in Vercel; **nicht gesetzt = aus**, und die URL ist ein Geheimnis: niemals in ein Issue oder einen Chat einfügen). Die Nachrichten-ID steht in `gitfinda_posts.discord_message_id`; `discordRemover` löscht die eigene Nachricht des Webhooks, wenn das Spiel abgesagt, gematcht oder abgelaufen ist (ein 404 gilt als gelöscht). Es ist kein Cron-Platz mehr frei, also löscht ein **Sweep** die Nachrichten beendeter Spiele wenige auf einmal, sobald jemand das Brett nutzt (höchstens alle 30 s pro Server-Instanz), und `dropUserAnnouncements` läuft, bevor ein Admin ein Konto löscht (die Beiträge verschwinden per Kaskade, und die IDs gingen verloren). Der Link in der Nachricht ist `/?gitfinda=<id>`: `App.tsx` öffnet nach dem Login genau dieses Spiel.

Tests — nach jeder Änderung beide ausführen:

```
npm i --no-save @electric-sql/pglite      # einmalig; ein reines Entwicklungs-Postgres im Speicher
node scripts/_gitfinda_test.mjs           # jede Regel, gegen echtes SQL
npx tsx scripts/_gitfinda_time_test.ts    # die Zeitzonenrechnung, auch die Zeitumstellungen
```

`_gitfinda_test.mjs` wurde geprüft, indem der Code absichtlich kaputt gemacht wurde (Besitzprüfung, Unique-Index…), und er schlug an der richtigen Stelle fehl; mach dasselbe, wenn du eine Regel hinzufügst.

### Das 12-Funktionen-Limit (`api/`)

Vercels Hobby-Plan begrenzt ein Deployment auf **12 Serverless-Funktionen**, und `api/` liegt genau
bei 12. Dateien unter `api/_lib/` werden importiert, nicht geroutet, und zählen daher nicht. Darum
sind mehrere Router `[action].js`-Dateien mit einem `switch` statt einer Datei pro Endpoint.

Ein neuer Endpoint heißt: **vorher einen Platz frei machen**. Prüfen mit:

```bash
find api -name "*.js" -not -path "api/_lib/*" | wc -l
```

### Regelmodell-Digests (`src/data/rules-model/<faction>.md`)

Jede geprüfte Fraktion hat ein Markdown-Digest in `src/data/rules-model/` (Vorlage:
`_TEMPLATE.md`). Es hält das Keyword-Vokabular der Fraktion, die Wargear-Gating-Regeln, das
Punktemodell, die Option-Semantik je Datasheet-Slot sowie eine Engine-Lückenprüfung fest — alles
gegen das kanonische Quell-HTML und die Produktions-JSON validiert. Es sind Referenzdokumente für
Mitwirkende und die Engine — die App lädt sie nicht. Wenn du die Daten einer Fraktion prüfst oder
korrigierst, aktualisiere ihr Digest, damit es synchron bleibt.
Fraktionsübergreifende Supplements nutzen denselben Ordner und dieselbe Namensgebung
(z. B. `escalation.md` für das Escalation- / Lords-of-War-Supplement).

### Übersetzungen

Wenn du einen neuen UI-Text hinzufügst, füge ihn in allen fünf Sprachen hinzu: EN / DE / ES in `src/i18n/index.ts` (plus den Schlüssel in der Union `TranslationKey`) und RU / JA in `src/i18n/ru.json` und `ja.json`. Zeichne nie einen rohen englischen Engine-Wert in einer Komponente (`{x.name}`, einen Slot, einen Einheitentyp, eine Validator-Meldung): nutze `nm()`, `slotLabel`, `unitTypeLabel`, `T()` und die Helfer aus *Namen in Katakana*. Maschinelle Übersetzungen sind für ES und DE akzeptabel; Muttersprachler-Review ist willkommen.

> **Deutsche Übersetzungen:** offizielle Games-Workshop-Terminologie verwenden, keine wörtlichen Übersetzungen. Slot-Namen folgen der GW-Konvention: `Standard` (Troops), `Elite` (Elites), `Sturm` (Fast Attack), `Unterstützung` (Heavy Support). Stat-Abkürzungen: `Reichw.` (Reichweite), `DS` (Durchschlag), `SW` (Schadenswert). Rüstkammer heißt `Rüstkammer`, nicht `Waffenkammer`.

---

## Pull-Request-Checkliste

Vor dem Erstellen eines PR sicherstellen:

- [ ] `npm run build` läuft ohne TypeScript-Fehler durch
- [ ] Die Änderung ist auf eine Sache beschränkt (eine Einheit, ein Bug, ein Feature)
- [ ] Neue UI-Texte haben Übersetzungen in allen fünf Sprachen (EN / DE / ES / RU / JA)
- [ ] Wenn ein bekanntes Problem behoben wurde, ist der `status` in `src/data/known-issues.ts` auf `'fixed'` gesetzt
- [ ] Du hast kein vom Blatt geschriebenes Einheitenfeld von Hand geändert (siehe *Wer welches Feld schreibt*); ein Blattfehler wird dem Autor gemeldet
- [ ] Hast du Resolver, Punkte oder eine Datenform angefasst, lief der passende Guard (Tabelle unter *Guards*) und, bei gemeinsamer Arithmetik, wurde `_snap_profiles.ts` vorher/nachher verglichen
- [ ] Ein neues Skript, das bleiben soll, kommt mit `git add -f` hinzu (der Ordner steht in der `.gitignore`); vor dem Commit prüfst du `git status` und benutzt nie `git stash`
- [ ] Die PR-Beschreibung erklärt, was und warum geändert wurde (ein Link zum jeweiligen Issue reicht)

PRs, die den Build-Check nicht bestehen, werden erst nach der Behebung überprüft.

---

## Lizenz

Mit deinem Beitrag stimmst du zu, dass deine Änderungen unter der gleichen Lizenz [CC BY-NC-SA 4.0](LICENSE) wie der Rest des Projekts veröffentlicht werden.

## Einheiten-Auto-Update (Inquisitor-Knopf)

`UnwiseGetData/update_units.py` lädt das Google-Sheet jeder Fraktion herunter (`factions.csv` listet die IDs) und überschreibt die **vom Blatt verantworteten** Schlüssel jeder Einheitendatei in `data/parsed/<Fraktion>/units/` — Name, Modelle, Varianten, Mindestkosten, Standardgröße, equipped with, Waffen, Fähigkeiten, Einheitentyp, is_monster und Keywords. Es legt nie Einheiten an und berührt nie `option_groups`, die Flags (`has_armory_access`, `is_character`, …), das Armory, Archetypen, psychische Kräfte oder Prayers.

- **Aus der App starten:** Inquisitor-Panel → Factions → *Unit auto-update* → **Run unit update**. Das startet `.github/workflows/update-units.yml` (GitHub Actions), das das Skript ausführt, dann `scripts/check_unit_update.cjs` (blockierende Probleme: ungültiges JSON, Fähigkeiten ohne Text, ein verlorener `variant_models`-Schlüssel, leere Modelle) und `scripts/sync_codex_versions.cjs` (setzt das Versionsabzeichen in `src/data/factionCatalog.ts` um, wenn sich ein Blatt-Titel geändert hat), die App baut und einen **Pull Request** öffnet. Nichts erreicht `main`, ohne dass ein Mensch es merged.
- **Server-Einrichtung (einmalig):** Das Vercel-Projekt braucht `GITHUB_DISPATCH_TOKEN` (fein granulares Token für dieses Repository mit *Actions: read and write*); das Repository braucht *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*.
- **Lokal starten:** `cd UnwiseGetData && python update_units.py` (Python 3.12+; `pip install openpyxl pandas requests simplejson`), danach `node scripts/check_unit_update.cjs`.
- **Preisverfolgung:** Nach einem Update speichert `cd UnwiseGetData && python price_tracker.py` jeden Preis (jedes Modell, jede Option) in `UnwiseGetData/price_tracking/prices.json` neben dem, was der Punkterechner für dieselben Werte ergibt (`price_calculator.py`, Tabellen in `price_tables.json`, kopiert aus `Codex/Points calculator_v5.5.xlsx`), und schreibt `price_tracking/changes.md` gegenüber dem vorigen Lauf: Werte geändert, Preis nicht; geänderte Preise; neue und entfernte Einheiten. Die Formel bepreist nur Werte (Sonderregeln werden von Hand bepreist), eine Abweichung ist also eine Frage an den Designer, nie eine automatische Korrektur. `python price_calculator.py` prüft die Formeln an der Beispielzeile der Arbeitsmappe. An `data/parsed` wird nichts verändert.
- **Core-Rules-Glossar:** Nach einer neuen Core-Rules-Version (`node scripts/fetch_docs.cjs --write`) liest `node scripts/gen_core_rules.cjs` die Modell- und Waffenfähigkeiten aus dem Regelwerk in `src/data/coreRules.generated.json` und hängt für jede neue, entfernte oder umformulierte Regel einen datierten Eintrag an `docs/core-rules-changelog.md` an. `npx tsx scripts/check_core_rules_drift.ts` listet die Regeln, deren Text vom handgeschriebenen Glossar in `src/data/coreRules.ts` abweicht. Codex-Regeln werden nicht generiert: ein Codex hat Vorrang vor den Core Rules (FAQ 5).
- **Kostenlose Veteranenfähigkeiten:** Ein Charakter, dessen Text "can assign (a | two) free Veteran abilit(y|ies) to himself and a friendly unit" sagt (Custodes Shield-Captain, Chaos Lieutenant, SM/GK Captain, Lieutenant, Centurion...), bekommt eine Auswahl auf seiner Karte. `src/engine/freeVeterans.ts` liest die Obergrenze aus diesem Text und die Optionen aus den Armory-Gegenständen der Fraktion mit der Kategorie `veteran`; die Wahl steht in `RosterEntry.freeVeterans`, und der Resolver gewährt sie wie eine gekaufte Veteranenfähigkeit. Prüfung: `npx tsx scripts/check_free_veterans.ts`.
- Eine Datei in `data/parsed/.../units/` muss nach ihrer Einheit benannt sein (`foetid_virion.json`), sonst findet das Skript sie nicht.
- Es deckt die 19 Codizes **und** die beiden Horus-Heresy-Ergänzungen ab (deren Ordner; die App-Schlüssel bleiben `horus_heresy` / `legio_titanicus`). Jedes Blatt braucht eine Zeile in `UnwiseGetData/factions.csv`, und ein Tab-Name über 31 Zeichen muss in der Liste zu langer Namen des Skripts stehen.
- **Die Prüfungen des Pull Requests stehen auf „action required“**, weil ihn der Bot geöffnet hat: ein Maintainer gibt den Lauf frei (oder ändert *Settings → Actions → General → Fork pull request workflows*) und führt ihn dann zusammen. Der PR-Text listet Einheit für Einheit, was sich geändert hat.
- **Ein Update, das eine Karte verschlechtert, ist eine Frage ans Blatt** (eine Tabelle, die das Skript in eine Fähigkeit pro Zelle zerlegt, eine Waffen-Kopfzeile ohne `*`, eine Tauschoption, deren Waffe keine Zeile hat). Melde es dem Autor mit Tab und Zeile; ändere die Einheitendatei nicht von Hand, das nächste Update macht es rückgängig. Die Ork-Fähigkeitstabellen sind das gelöste Beispiel: Sie kommen jetzt als eine Fähigkeit mit den Zeilen untereinander, und Fähigkeitstexte behalten ihre Zeilenumbrüche auf der Karte und in der Druckansicht.
- `node scripts/fetch_codex.cjs --apply <fraktion>` überschreibt unsere lokale Kopie in `Codex/*.ods` und markiert die Fraktion als ungeprüft; führe es nicht nur zum Anschauen aus.
