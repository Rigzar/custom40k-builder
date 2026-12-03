import { useState, useEffect, Fragment } from 'react';
import * as api from '../lib/api';
import { ChangelogModal } from './ChangelogModal';
import { LanguageSelector } from './LanguageSelector';
import { ThemeToggle } from './ThemeToggle';
import { TextSizeToggle } from './TextSizeToggle';
import { SupplementModal, type SupplementKey } from './SupplementModal';
import { FactionSymbol } from './FactionSymbol';
import { Avatar } from './Avatar';
import { MessagesModal, InquisitorBadge } from './MessagesModal';
import { useT, useLanguage, type Language } from '../i18n';
import { useAuth } from '../hooks/useAuth';
import type { SavedArmy } from '../hooks/useSavedArmies';
import { CHANGELOG, versionLabel } from '../data/changelog';
import { DiscordIcon, DISCORD_INVITE_URL } from './DiscordLink';

const ANNOUNCEMENT_KEY = 'c40k_announcement_v193e_dismissed';

// v1.80 (2026-09-30) is a REAL version cut, so per [[feedback_version_cut_banner_scope]] this
// banner is RESET to ONLY v1.80's own content. Everything v1.78 announced lives on in the
// changelog modal; a reader who dismissed that card must not be shown its fixes again.
//
// LAYOUT (unchanged from v1.77, and it took two rounds to get there). Rigzar: "el banner da mucha
// info basura, da ladilla leerlo... GH#xxx ahora puede hacer tal cosa, resuelto", then "que se vea
// mas ordenado", then "es posible que los titulos sean pestanas desplegables? asi pueden estar
// todas compactas y la gente abre el que quiere".
//
// So: COLLAPSIBLE SECTIONS, each a two-column list, one clause per row, and the count on the
// header so a closed section still says how much is behind it. Keep each line to a single clause;
// anything needing a "because" belongs in the changelog.
//
// THE SECTIONS ARE BY SOURCE, and that is the whole point of having them. v1.78 first shipped
// with one "What changed" block holding everything, and Rigzar: "si antes estaba ordenado lo de
// las pestanitas del banner, ahora lo cambiaste? la gente tiene que saber que se reparo de
// github, que de discord etc... no todo en un mismo bloque, por algo creamos solapar pestanas".
// Right: a reader who filed an issue wants to know whether THEIRS was fixed, and someone who
// reported on Discord wants the same, and "we re-read the codices" is a different kind of news
// from either. One block answers none of those questions. Keep a section per source.
//
// A SECTION THAT ASKS, not just tells. Rigzar posted three open questions to the Discord bug
// channel to reach the people who filed them, and: "en el discord no lo van a ver... mi idea, una
// pequena pregunta con un link directo al github o al canal de los bugs". A question buried in a
// chat scrolls away in an hour and nobody opens a GitHub issue they did not file, so the ask goes
// where the reporter already is — on the front page, with the issue one click away. A row with a
// third element renders its source cell as a link.
//
// KEEP THIS SECTION EMPTY WHEN THERE IS NOTHING TO ASK. It only works while it is short and every
// line is genuinely blocked on a reader; a standing list of five is furniture.
//
// Append follow-ups to the right section while v1.78 stays open and bump ANNOUNCEMENT_KEY, or
// readers who dismissed the card never see the new ones.
/** `[source, what changed]`, or `[source, what we need, href]` for a row that asks the reader
 *  something. The href turns the source cell into a link — see the note beside ANNOUNCEMENT_TEXT. */
type AnnouncementRow = [string, string] | [string, string, string];
type AnnouncementSection = { label: string; rows: AnnouncementRow[] };
type AnnouncementLang = { title: string; intro: string; install: string; sections: AnnouncementSection[]; contrib: string; };
const ANNOUNCEMENT_TEXT: Record<Language, AnnouncementLang> = {
  en: {
    title: "{v}: rules explain themselves, fixed Marks are keywords, option wording checked",
    intro: "Hover or tap on a rule shows its text in many more places, a Mark a datasheet fixes counts as a keyword, and every option sentence was compared with the limit the app enforces. An allied Traitor Guard detachment reaches the Chaos armouries.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Rules explain themselves", "Hover or tap shows the Core Rules text for the keywords at the foot of a unit card, for rules written with a value (Ward(6+), Sunder(1), Blast(6)) and for unmistakable names (Deep Strike, Tank Hunter). An Armory item that says \"(see Warp Spiders)\" shows that datasheet's text too, in the builder and in the wiki (Celestine, TeCrisis)."],
        ["Fixed Marks are keywords", "A unit whose Mark the datasheet fixes (Rubric Marines, Plague Marines, Skull Cannon...) lists the god among its keywords, and every rule that reads keywords sees it: Khorne Berzerkers can take the Heavy bolter \"only for models with the Mark of Khorne\" (DemonGyro)."],
        ["Option wording", "Every ratio and every \"all models may swap\" sentence was compared with the limit the app enforces. The ones that disagreed are fixed and listed under their codex."],
        ["Machine spirit", "Space Marines and Grey Knights: one weapon without any modifiers. Adeptus Custodes (Magos-class): two."],
        ["Sheets", "Chaos Space Marines 1.13, Chaos Daemons 1.4, Space Marines 1.17, Grey Knights 1.5 Adeptus Custodes 1.9 and Orks 1.9 are in. Every other codex, the supplements, Core Rules 1.49, the Missions and Planetary Assault match the live sheets."],
        ["Armory data from the sheets", "Every codex now has the Armory access its sheet gives each unit: vehicles can take vehicle equipment, and the champion of units such as Havocs, Lootas, Hearthkyn Warriors and Pathfinders can take Armory items. A few single models (Tyranid Prime, Skorpekh Lord, Plasmacyte, Crusaders, Engineseer) follow their sheet's unit type (DemonGyro)."],
      ] },
      { label: "Bugs", rows: [
        ["Drop Pod Assault, Tyrannocyte Assault, Dreadclaw Assault", "One Dedicated Transport per selection of the army, so a Dreadnought or a Character gets its pod too (DemonGyro)."],
        ["Skirmish limits", "Combined armour value 34 and Toughness 8 are the ceiling of the single unit allowed: an Ironclad Dreadnought (36) is no longer valid (Birdy)."],
        ["Weapon pairs", "Options that buy two weapons (Valkyrie: two Heavy bolters; Stormraven: two Hurricane bolters) show 2x on the card, not 1x."],
        ["Allied Traits on load", "A saved list with an Allied Detachment keeps the Traits of its units when you open it (Sophtym)."],
        ["Storm shield", "Bundles such as \"Sentinel blade & Storm shield\" show the shield in the equipment list again (Dave)."],
        ["Swapped wargear", "When a single model swaps a weapon, the printed \"equipped with\" line and the ability of the replaced item follow the swap (Dave)."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Accursed Cultists", "The Torment is capped at one per five cultists, and the one the sheet includes stays with the unit."],
        ["Mark of Tzeentch", "Only a character from the HQ slot or a Monstrous Creature becomes a psyker: a Cultist Firebrand or a Master of Execution no longer does. The Master of Execution is a Character model."],
        ["Daemonic possession", "Reduces BS by 1 and WS by 1 (WS to a maximum of 4+); the Daemon ability gives the 5+ ward save."],
        ["Chaos Lord", "A Chaos Lord, a promoted Chaos Lieutenant, gets its second free Veteran ability (Firagon)."],
        ["Heldrake", "The Greater Baleflamer can be swapped again: the sheet header now names it."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Mutalith Vortex Beast", "Its fixed Mark of Tzeentch makes it a psyker, as the Mark says (Sophtym, #323)."],
        ["Mark of Tzeentch", "Same wording as Chaos Space Marines: only an HQ character or a Monstrous Creature becomes a psyker."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Allied Commissar", "A Commissar or a Penal Legion Squad in an Allied Detachment no longer blanks the page when you open the allies tab (Truesight)."],
        ["Allied Traitor Guard", "An Allied Detachment that is itself Traitor Guard reaches the Chaos Space Marines armouries (general and its Mark's) and the Chaos psychic disciplines, so its Tzeentch Psyker can take Tzeentch powers (Truesight)."],
        ["Heavy Ordnance Carriage, Destroyer Tank Hunter", "Each carriage picks its own weapon; each Destroyer of a squadron of two may swap or take its weapon."],
        ["Brood Brothers, Gue'vesa", "No Legacy can be selected, as the sheet says (#324)."],
        ["Hot-shot lasgun", "Range 18\" in the Armory of the Imperial Guard, Inquisition, Imperial Navy and Knight Households, as the sheets say."],
      ] },
      { label: "Space Marines", rows: [
        ["Infiltrator Squad", "One Helix Adept per 5 models (two in a squad of 10), not one at any size."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Sisters Novitiate", "Each of them may swap its Autogun, not just one model."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Mark and Doctrina", "A Dark Mechanicum Magos or Tech-Priest with a Mark of Chaos can still take its Doctrina Imperative (DemonGyro)."],
        ["Onager Dunecrawler, Archaeopter", "In a squadron of two, each vehicle may swap or take a weapon."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "\"Every model must pick two weapons\" is two per Deff Dread now, and the list reports one that has not picked them."],
        ["Limits", "Looted Valkyrie: each vehicle of a squadron of two. The Runtherd of the Snotlings (per 3 models) and of the Gretchins (per 10): capped by the models of their unit. Head Honcho to Red Gobbo: one per army."],
        ["Orks 1.9: Big Mek Dakkarig", "New HQ Walker with a Blitzkannon and a Multi-busta launcha. It needs a Big Mek in the army and does not use an HQ slot (one per Big Mek)."],
      ] },
      { label: "Tyranids", rows: [
        ["Tyranid Prime", "3 Attacks and 87 points, as the sheet says."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Patriarch", "Unit type Monstrous Infantry, as the sheet says."],
      ] },
      { label: "Eldar", rows: [
        ["Platforms", "Guardian Defenders' Heavy weapon platform and Storm Guardians' Serpent scale platform: one per 5 models."],
      ] },
      { label: "T'au Empire", rows: [
        ["Shas'el to Shas'o", "One per army, as the sheet says."],
        ["Armory prices", "Priced by slot, as the sheet columns POINTS and POINTS HQ say: an Ethereal Guard (HQ, not a Character) pays the HQ price."],
      ] },
      { label: "Knight Households", rows: [
        ["Lancebreakers, Siegebreakers", "Each team picks its own weapon."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Found something wrong? The in-app bug report form works \u2014 unit, engagement, archetype and a picture.",
  },
  de: {
    title: "{v}: Regeln erklären sich selbst, feste Marken sind Schlüsselwörter, Optionstexte geprüft",
    intro: "Regeltexte erscheinen an viel mehr Stellen per Hover oder Tippen, eine im Datenblatt festgelegte Marke zählt als Schlüsselwort, und jeder Optionssatz wurde mit der Grenze verglichen, die die App durchsetzt. Ein verbündetes Traitor-Guard-Kontingent erreicht die Chaos-Rüstkammern.",
    install: "",
    sections: [
      { label: "Allgemein", rows: [
        ["Regeln erklären sich selbst", "Hover oder Tippen zeigt den Core-Rules-Text für die Schlüsselwörter am Fuß der Einheitenkarte, für Regeln mit Wert (Ward(6+), Sunder(1), Blast(6)) und für eindeutige Namen (Deep Strike, Tank Hunter). Ein Rüstkammer-Gegenstand mit „(see Warp Spiders)“ zeigt auch den Text dieses Datenblatts, im Builder und im Wiki (Celestine, TeCrisis)."],
        ["Feste Marken sind Schlüsselwörter", "Eine Einheit, deren Marke das Datenblatt festlegt (Rubric Marines, Plague Marines, Skull Cannon...), führt den Gott unter ihren Schlüsselwörtern, und jede Regel, die Schlüsselwörter liest, sieht ihn: Khorne Berzerkers können den Heavy bolter „nur für Modelle mit dem Mal des Khorne“ nehmen (DemonGyro)."],
        ["Optionstexte", "Jedes Verhältnis und jeder Satz „alle Modelle dürfen tauschen“ wurde mit der Grenze verglichen, die die App durchsetzt. Was nicht übereinstimmte, ist korrigiert und steht unter dem jeweiligen Codex."],
        ["Machine spirit", "Space Marines und Grey Knights: eine Waffe ohne Modifikatoren. Adeptus Custodes (Magos-Klasse): zwei."],
        ["Datenblätter", "Chaos Space Marines 1.13, Chaos Daemons 1.4, Space Marines 1.17, Grey Knights 1.5 Adeptus Custodes 1.9 und Orks 1.9 sind eingearbeitet. Alle anderen Codices, die Supplements, Core Rules 1.49, die Missions und Planetary Assault stimmen mit den Online-Datenblättern überein."],
        ["Rüstkammerdaten aus den Datenblättern", "Jeder Codex hat jetzt den Rüstkammerzugang, den sein Datenblatt jeder Einheit gibt: Fahrzeuge können Fahrzeugausrüstung nehmen, und der Anführer von Einheiten wie Havocs, Lootas, Hearthkyn Warriors und Pathfinders kann Rüstkammergegenstände nehmen. Einige Einzelmodelle (Tyranid Prime, Skorpekh Lord, Plasmacyte, Crusaders, Engineseer) folgen dem Einheitentyp ihres Datenblatts (DemonGyro)."],
      ] },
      { label: "Fehler", rows: [
        ["Drop Pod Assault, Tyrannocyte Assault, Dreadclaw Assault", "Ein Dedicated Transport pro Auswahl der Armee, damit auch ein Dreadnought oder ein Charakter seine Kapsel bekommt (DemonGyro)."],
        ["Skirmish-Grenzen", "Kombinierter Panzerungswert 34 und Widerstand 8 sind die Obergrenze der einen erlaubten Einheit: ein Ironclad Dreadnought (36) ist nicht mehr gültig (Birdy)."],
        ["Waffenpaare", "Optionen, die zwei Waffen kaufen (Valkyrie: zwei Heavy bolter; Stormraven: zwei Hurricane bolter), zeigen auf der Karte 2x statt 1x."],
        ["Verbündete Eigenschaften beim Laden", "Eine gespeicherte Liste mit verbündetem Kontingent behält beim Öffnen die Eigenschaften ihrer Einheiten (Sophtym)."],
        ["Sturmschild", "Bündel wie \"Sentinel blade & Storm shield\" zeigen das Schild wieder in der Ausrüstungsliste (Dave)."],
        ["Getauschte Ausrüstung", "Tauscht ein Einzelmodell eine Waffe, folgen die gedruckte \"equipped with\"-Zeile und die Fähigkeit des ersetzten Gegenstands dem Tausch (Dave)."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Accursed Cultists", "Der Torment ist auf einen pro fünf Kultisten begrenzt, und der vom Datenblatt enthaltene bleibt bei der Einheit."],
        ["Mal des Tzeentch", "Nur ein Charakter aus dem HQ-Slot oder ein Monstrous Creature wird zum Psioniker: ein Cultist Firebrand oder ein Master of Execution nicht mehr. Der Master of Execution ist ein Charaktermodell."],
        ["Daemonic possession", "Senkt BS um 1 und WS um 1 (WS höchstens auf 4+); die Fähigkeit „Daemon“ gibt den 5+ Ward Save."],
        ["Chaos Lord", "Ein Chaos Lord, ein beförderter Chaos Lieutenant, erhält seine zweite kostenlose Veteranenfähigkeit (Firagon)."],
        ["Heldrake", "Der Greater Baleflamer lässt sich wieder tauschen: Die Kopfzeile im Datenblatt nennt ihn jetzt."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Mutalith Vortex Beast", "Seine feste Marke des Tzeentch macht ihn zum Psioniker, wie es die Marke sagt (Sophtym, #323)."],
        ["Mal des Tzeentch", "Gleicher Wortlaut wie bei den Chaos Space Marines: nur ein HQ-Charakter oder ein Monstrous Creature wird zum Psioniker."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Verbündeter Kommissar", "Ein Kommissar oder eine Penal Legion Squad in einem verbündeten Kontingent lässt die Seite beim Öffnen des Verbündeten-Tabs nicht mehr leer werden (Truesight)."],
        ["Verbündete Traitor Guard", "Ein verbündetes Kontingent, das selbst Traitor Guard ist, erreicht die Chaos-Space-Marines-Rüstkammern (allgemein und die seiner Marke) und die Chaos-Psi-Disziplinen; sein Tzeentch-Psioniker kann also Tzeentch-Kräfte nehmen (Truesight)."],
        ["Heavy Ordnance Carriage, Destroyer Tank Hunter", "Jede Lafette wählt ihre eigene Waffe; jeder Destroyer einer Staffel aus zwei darf seine Waffe tauschen oder nehmen."],
        ["Brood Brothers, Gue'vesa", "Es kann keine Legacy gewählt werden, wie das Datenblatt sagt (#324)."],
        ["Hot-shot lasgun", "Reichweite 18\" in der Rüstkammer von Imperial Guard, Inquisition, Imperial Navy und Knight Households, wie die Datenblätter es sagen."],
      ] },
      { label: "Space Marines", rows: [
        ["Infiltrator Squad", "Ein Helix Adept pro 5 Modelle (zwei in einer Einheit von 10), nicht einer bei jeder Größe."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Sisters Novitiate", "Jede von ihnen darf ihre Autogun tauschen, nicht nur ein Modell."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Marke und Doctrina", "Ein Magos oder Tech-Priest der Dark Mechanicum mit einer Marke des Chaos kann weiterhin seine Doctrina Imperative nehmen (DemonGyro)."],
        ["Onager Dunecrawler, Archaeopter", "In einer Staffel aus zwei darf jedes Fahrzeug eine Waffe tauschen oder nehmen."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "„Jedes Modell muss zwei Waffen wählen“ gilt jetzt pro Deff Dread, und die Liste meldet einen, der sie nicht gewählt hat."],
        ["Grenzen", "Looted Valkyrie: jedes Fahrzeug einer Staffel aus zwei. Der Runtherd der Snotlings (pro 3 Modelle) und der Gretchins (pro 10): begrenzt durch die Modelle ihrer Einheit. Head Honcho zu Red Gobbo: einer pro Armee."],
        ["Orks 1.9: Big Mek Dakkarig", "Neuer HQ-Läufer mit Blitzkannon und Multi-busta launcha. Er braucht einen Big Mek in der Armee und belegt keinen HQ-Platz (einer pro Big Mek)."],
      ] },
      { label: "Tyranids", rows: [
        ["Tyranid Prime", "3 Attacken und 87 Punkte, wie im Datenblatt."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Patriarch", "Einheitentyp Monstrous Infantry, wie im Datenblatt."],
      ] },
      { label: "Eldar", rows: [
        ["Plattformen", "Heavy weapon platform der Guardian Defenders und Serpent scale platform der Storm Guardians: eine pro 5 Modelle."],
      ] },
      { label: "T'au Empire", rows: [
        ["Shas'el zu Shas'o", "Einer pro Armee, wie im Datenblatt."],
        ["Rüstkammer-Preise", "Preis nach Slot, wie die Spalten POINTS und POINTS HQ im Datenblatt: eine Ethereal Guard (HQ, kein Charakter) zahlt den HQ-Preis."],
      ] },
      { label: "Knight Households", rows: [
        ["Lancebreakers, Siegebreakers", "Jedes Team wählt seine eigene Waffe."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Etwas gefunden, das nicht stimmt? Das Fehlerformular in der App funktioniert \u2014 Einheit, Engagement, Archetyp und ein Bild.",
  },
  es: {
    title: "{v}: las reglas se explican solas, las Marcas fijas son palabras clave, redacción de opciones revisada",
    intro: "El texto de una regla aparece al pasar el ratón o tocar en muchos más sitios, una Marca que fija la hoja cuenta como palabra clave y cada frase de opciones se comparó con el límite que aplica la app. Un destacamento aliado de Traitor Guard llega a las armerías del Caos.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Las reglas se explican solas", "Al pasar el ratón o tocar sale el texto de las Core Rules para las palabras clave al pie de la ficha, para las reglas escritas con valor (Ward(6+), Sunder(1), Blast(6)) y para nombres inconfundibles (Deep Strike, Tank Hunter). Un objeto de la Armería que dice \"(see Warp Spiders)\" muestra también el texto de esa ficha, en el constructor y en la wiki (Celestine, TeCrisis)."],
        ["Las Marcas fijas son palabras clave", "Una unidad cuya Marca fija la ficha (Rubric Marines, Plague Marines, Skull Cannon...) lleva al dios entre sus palabras clave, y toda regla que lee palabras clave lo ve: los Khorne Berzerkers pueden llevar el Heavy bolter \"solo para modelos con la Marca de Khorne\" (DemonGyro)."],
        ["Redacción de opciones", "Cada proporción y cada frase \"todos los modelos pueden cambiar\" se comparó con el límite que aplica la app. Las que no coincidían están corregidas y salen bajo su códice."],
        ["Machine spirit", "Space Marines y Grey Knights: un arma sin modificadores. Adeptus Custodes (clase Magos): dos."],
        ["Hojas", "Chaos Space Marines 1.13, Chaos Daemons 1.4, Space Marines 1.17, Grey Knights 1.5 Adeptus Custodes 1.9 y Orks 1.9 están incorporadas. Los demás códices, los suplementos, Core Rules 1.49, las Missions y Planetary Assault coinciden con las hojas en vivo."],
        ["Datos de armería de las hojas", "Cada códice tiene ahora el acceso a la armería que su hoja da a cada unidad: los vehículos pueden tomar equipo de vehículo, y el campeón de unidades como Havocs, Lootas, Hearthkyn Warriors y Pathfinders puede tomar objetos de la armería. Algunos modelos únicos (Tyranid Prime, Skorpekh Lord, Plasmacyte, Crusaders, Engineseer) siguen el tipo de unidad de su hoja (DemonGyro)."],
      ] },
      { label: "Errores", rows: [
        ["Drop Pod Assault, Tyrannocyte Assault, Dreadclaw Assault", "Un Dedicated Transport por selección del ejército, así que un Dreadnought o un Personaje también tiene su vaina (DemonGyro)."],
        ["Límites de Skirmish", "El valor de blindaje combinado 34 y la Resistencia 8 son el techo de la única unidad permitida: un Ironclad Dreadnought (36) ya no es válido (Birdy)."],
        ["Pares de armas", "Las opciones que compran dos armas (Valkyrie: dos Heavy bolters; Stormraven: dos Hurricane bolters) muestran 2x en la ficha, no 1x."],
        ["Rasgos de aliados al cargar", "Una lista guardada con destacamento aliado conserva los rasgos de sus unidades al abrirla (Sophtym)."],
        ["Escudo de tormenta", "Los paquetes como \"Sentinel blade & Storm shield\" vuelven a mostrar el escudo en la lista de equipo (Dave)."],
        ["Equipo cambiado", "Cuando un modelo único cambia un arma, la línea impresa \"equipped with\" y la habilidad del objeto sustituido siguen el cambio (Dave)."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Accursed Cultists", "El Torment se limita a uno por cada cinco cultistas, y el que incluye la hoja se queda con la unidad."],
        ["Marca de Tzeentch", "Solo un personaje de la ranura HQ o una Criatura Monstruosa se vuelve psíquico: un Cultist Firebrand o un Master of Execution ya no. El Master of Execution es un modelo Personaje."],
        ["Daemonic possession", "Reduce BS en 1 y WS en 1 (WS hasta un máximo de 4+); la habilidad Daemon da la salvación de ward 5+."],
        ["Chaos Lord", "Un Chaos Lord, un Chaos Lieutenant ascendido, recibe su segunda habilidad de veterano gratis (Firagon)."],
        ["Heldrake", "El Greater Baleflamer se puede cambiar otra vez: la cabecera de la hoja ya lo nombra."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Mutalith Vortex Beast", "Su Marca de Tzeentch fija lo hace psíquico, como dice la Marca (Sophtym, #323)."],
        ["Marca de Tzeentch", "Misma redacción que en Chaos Space Marines: solo un personaje de HQ o una Criatura Monstruosa se vuelve psíquico."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Comisario aliado", "Un Comisario o una Penal Legion Squad en un Destacamento Aliado ya no deja la página en blanco al abrir la pestaña de aliados (Truesight)."],
        ["Traitor Guard aliada", "Un Destacamento Aliado que es él mismo Traitor Guard llega a las armerías de Chaos Space Marines (la general y la de su Marca) y a las disciplinas psíquicas del Caos, así que su psíquico de Tzeentch puede elegir poderes de Tzeentch (Truesight)."],
        ["Heavy Ordnance Carriage, Destroyer Tank Hunter", "Cada cureña elige su propia arma; cada Destroyer de un escuadrón de dos puede cambiar o llevar su arma."],
        ["Brood Brothers, Gue'vesa", "No se puede elegir Legacy, como dice la hoja (#324)."],
        ["Hot-shot lasgun", "Alcance 18\" en la armería de Imperial Guard, Inquisition, Imperial Navy y Knight Households, como dicen las hojas."],
      ] },
      { label: "Space Marines", rows: [
        ["Infiltrator Squad", "Un Helix Adept por cada 5 modelos (dos en una unidad de 10), no uno con cualquier tamaño."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Sisters Novitiate", "Cada una puede cambiar su Autogun, no solo un modelo."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Marca y Doctrina", "Un Magos o Tech-Priest de la Dark Mechanicum con una Marca del Caos puede seguir llevando su Doctrina Imperative (DemonGyro)."],
        ["Onager Dunecrawler, Archaeopter", "En un escuadrón de dos, cada vehículo puede cambiar o llevar un arma."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "\"Cada modelo debe elegir dos armas\" es ahora por Deff Dread, y la lista avisa de uno que no las ha elegido."],
        ["Límites", "Looted Valkyrie: cada vehículo de un escuadrón de dos. El Runtherd de los Snotlings (por 3 modelos) y de los Gretchins (por 10): limitado por los modelos de su unidad. Head Honcho a Red Gobbo: uno por ejército."],
        ["Orks 1.9: Big Mek Dakkarig", "Nuevo Walker de HQ con Blitzkannon y Multi-busta launcha. Necesita un Big Mek en el ejército y no ocupa ranura de HQ (uno por Big Mek)."],
      ] },
      { label: "Tyranids", rows: [
        ["Tyranid Prime", "3 ataques y 87 puntos, como dice la hoja."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Patriarch", "Tipo de unidad Monstrous Infantry, como dice la hoja."],
      ] },
      { label: "Eldar", rows: [
        ["Plataformas", "Heavy weapon platform de los Guardian Defenders y Serpent scale platform de los Storm Guardians: una por 5 modelos."],
      ] },
      { label: "T'au Empire", rows: [
        ["Shas'el a Shas'o", "Uno por ejército, como dice la hoja."],
        ["Precios de la armería", "Se cobra por slot, como dicen las columnas POINTS y POINTS HQ de la hoja: una Ethereal Guard (HQ, no Personaje) paga el precio HQ."],
      ] },
      { label: "Knight Households", rows: [
        ["Lancebreakers, Siegebreakers", "Cada equipo elige su propia arma."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f \u00bfEncontraste algo mal? El formulario de reporte de la app funciona \u2014 unidad, engagement, arquetipo y una foto.",
  },
  ru: {
    title: "{v}: правила объясняют себя, фиксированные Метки — ключевые слова, формулировки опций проверены",
    intro: "Текст правила теперь показывается при наведении или касании в гораздо большем числе мест, Метка, заданная в карточке, считается ключевым словом, а каждая фраза про опции сверена с ограничением, которое применяет приложение. Союзный отряд Traitor Guard получает доступ к арсеналам Хаоса.",
    install: "",
    sections: [
      { label: "Общее", rows: [
        ["Правила объясняют себя", "При наведении или касании показывается текст Core Rules для ключевых слов внизу карточки, для правил со значением (Ward(6+), Sunder(1), Blast(6)) и для однозначных названий (Deep Strike, Tank Hunter). Предмет арсенала со словами «(see Warp Spiders)» показывает и текст той карточки — в конструкторе и в вики (Celestine, TeCrisis)."],
        ["Фиксированные Метки — ключевые слова", "Отряд, у которого карточка фиксирует Метку (Rubric Marines, Plague Marines, Skull Cannon...), содержит бога среди ключевых слов, и каждое правило, читающее ключевые слова, его видит: Khorne Berzerkers могут взять Heavy bolter «только для моделей с Меткой Кхорна» (DemonGyro)."],
        ["Формулировки опций", "Каждая пропорция и каждая фраза «все модели могут заменить» сверена с ограничением, которое применяет приложение. Расхождения исправлены и указаны под своим кодексом."],
        ["Machine spirit", "Space Marines и Grey Knights: одно оружие без модификаторов. Adeptus Custodes (класс Magos): два."],
        ["Таблицы", "Chaos Space Marines 1.13, Chaos Daemons 1.4, Space Marines 1.17, Grey Knights 1.5 Adeptus Custodes 1.9 и Orks 1.9 внесены. Остальные кодексы, дополнения, Core Rules 1.49, Missions и Planetary Assault совпадают с актуальными таблицами."],
        ["Данные арсенала из таблиц", "Теперь у каждого кодекса есть доступ к арсеналу, который таблица даёт каждому отряду: техника может брать оборудование техники, а чемпион таких отрядов, как Havocs, Lootas, Hearthkyn Warriors и Pathfinders, может брать предметы арсенала. Несколько одиночных моделей (Tyranid Prime, Skorpekh Lord, Plasmacyte, Crusaders, Engineseer) следуют типу отряда из своей таблицы (DemonGyro)."],
      ] },
      { label: "Ошибки", rows: [
        ["Drop Pod Assault, Tyrannocyte Assault, Dreadclaw Assault", "Один Dedicated Transport на каждый выбор армии, поэтому Dreadnought или Персонаж тоже получает свою капсулу (DemonGyro)."],
        ["Ограничения Skirmish", "Суммарное значение брони 34 и Стойкость 8 — потолок для единственного разрешённого отряда: Ironclad Dreadnought (36) больше не проходит (Birdy)."],
        ["Пары оружия", "Опции, дающие два оружия (Valkyrie: два Heavy bolter; Stormraven: два Hurricane bolter), показывают на карточке 2x, а не 1x."],
        ["Черты союзников при загрузке", "Сохранённый список с союзным отрядом сохраняет черты своих отрядов при открытии (Sophtym)."],
        ["Штормовой щит", "Наборы вроде \"Sentinel blade & Storm shield\" снова показывают щит в списке снаряжения (Dave)."],
        ["Заменённое снаряжение", "Когда одиночная модель меняет оружие, печатная строка \"equipped with\" и способность заменённого предмета следуют за заменой (Dave)."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Accursed Cultists", "Torment ограничен одним на пять культистов, а тот, что входит по таблице, остаётся с отрядом."],
        ["Метка Тзинча", "Пси-способным становится только персонаж из слота HQ или Monstrous Creature: Cultist Firebrand и Master of Execution — больше нет. Master of Execution — модель-персонаж."],
        ["Daemonic possession", "Снижает BS на 1 и WS на 1 (WS максимум до 4+); способность Daemon даёт Ward-спасбросок 5+."],
        ["Chaos Lord", "Chaos Lord, повышенный Chaos Lieutenant, получает вторую бесплатную способность ветерана (Firagon)."],
        ["Heldrake", "Greater Baleflamer снова можно заменить: заголовок в таблице теперь называет его."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Mutalith Vortex Beast", "Его фиксированная Метка Тзинча делает его пси-способным, как сказано в Метке (Sophtym, #323)."],
        ["Метка Тзинча", "Та же формулировка, что у Chaos Space Marines: пси-способным становится только персонаж HQ или Monstrous Creature."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Союзный комиссар", "Комиссар или Penal Legion Squad в союзном отряде больше не оставляет пустую страницу при открытии вкладки союзников (Truesight)."],
        ["Союзный Traitor Guard", "Союзный отряд, который сам Traitor Guard, получает арсеналы Chaos Space Marines (общий и своей Метки) и пси-дисциплины Хаоса, поэтому его псайкер Тзинча может брать силы Тзинча (Truesight)."],
        ["Heavy Ordnance Carriage, Destroyer Tank Hunter", "Каждая установка выбирает своё оружие; каждый Destroyer в паре может заменить или взять оружие."],
        ["Brood Brothers, Gue'vesa", "Legacy выбрать нельзя, как сказано в таблице (#324)."],
        ["Hot-shot lasgun", "Дальность 18\" в арсенале Imperial Guard, Inquisition, Imperial Navy и Knight Households, как в таблицах."],
      ] },
      { label: "Space Marines", rows: [
        ["Infiltrator Squad", "Один Helix Adept на каждые 5 моделей (два в отряде из 10), а не один при любом размере."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Sisters Novitiate", "Каждая из них может заменить свой Autogun, а не только одна модель."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Метка и Doctrina", "Magos или Tech-Priest Dark Mechanicum с Меткой Хаоса по-прежнему может взять Doctrina Imperative (DemonGyro)."],
        ["Onager Dunecrawler, Archaeopter", "В паре каждая машина может заменить или взять оружие."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "«Каждая модель должна выбрать два оружия» теперь считается на каждого Deff Dread, а список сообщает о том, кто их не выбрал."],
        ["Ограничения", "Looted Valkyrie: каждая машина в паре. Runtherd у Snotlings (на 3 модели) и у Gretchins (на 10): ограничен числом моделей отряда. Head Honcho в Red Gobbo: один на армию."],
        ["Orks 1.9: Big Mek Dakkarig", "Новый шагоход HQ с Blitzkannon и Multi-busta launcha. Ему нужен Big Mek в армии, и он не занимает слот HQ (один на каждого Big Mek)."],
      ] },
      { label: "Tyranids", rows: [
        ["Tyranid Prime", "3 атаки и 87 очков, как в таблице."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Patriarch", "Тип отряда Monstrous Infantry, как в таблице."],
      ] },
      { label: "Eldar", rows: [
        ["Платформы", "Heavy weapon platform у Guardian Defenders и Serpent scale platform у Storm Guardians: одна на 5 моделей."],
      ] },
      { label: "T'au Empire", rows: [
        ["Shas'el в Shas'o", "Один на армию, как сказано в таблице."],
        ["Цены арсенала", "Цена по слоту, как в столбцах POINTS и POINTS HQ таблицы: Ethereal Guard (HQ, не персонаж) платит цену HQ."],
      ] },
      { label: "Knight Households", rows: [
        ["Lancebreakers, Siegebreakers", "Каждая команда выбирает своё оружие."],
      ] },
    ],
    contrib: "👁️ Нашли ошибку? Форма отчёта об ошибках в приложении работает — отряд, формат боя, архетип и картинка.",
  },
  ja: {
    title: "{v}: ルールが自分で説明、固定マークはキーワード、オプション文言を確認",
    intro: "ルールの文章をホバーやタップで見られる場所が大きく増え、データシートが固定するマークはキーワードとして扱われ、すべてのオプション文がアプリの上限と照合されました。同盟のTraitor Guardはカオスのアーモリーを使えます。",
    install: "",
    sections: [
      { label: "全般", rows: [
        ["ルールが自分で説明", "ホバーやタップで、ユニットカード下部のキーワード、数値付きのルール（Ward(6+)、Sunder(1)、Blast(6)）、はっきりした名前（Deep Strike、Tank Hunter）のCore Rulesの文章が出ます。「(see Warp Spiders)」と書かれたアーモリーのアイテムは、そのデータシートの文章も表示します（ビルダーとウィキ。Celestine、TeCrisis）。"],
        ["固定マークはキーワード", "データシートがマークを固定するユニット（Rubric Marines、Plague Marines、Skull Cannon...）は、その神をキーワードに持ち、キーワードを読むすべてのルールがそれを認識します。Khorne Berzerkersは「Mark of Khorneのモデルのみ」のHeavy bolterを持てます（DemonGyro）。"],
        ["オプションの文言", "すべての比率と「全モデルが交換できる」の文を、アプリが適用する上限と照合しました。食い違っていたものは修正し、各コデックスの項目に記載しています。"],
        ["Machine spirit", "Space MarinesとGrey Knights：修正なしの武器1つ。Adeptus Custodes（Magos級）：2つ。"],
        ["シート", "Chaos Space Marines 1.13、Chaos Daemons 1.4、Space Marines 1.17、Grey Knights 1.5、Adeptus Custodes 1.9、Orks 1.9を反映しました。ほかのコデックス、サプリメント、Core Rules 1.49、Missions、Planetary Assaultは最新のシートと一致しています。"],
        ["シートからの武器庫データ", "すべてのコーデックスで、シートが各ユニットに与える武器庫の利用権が反映されました。車両は車両装備を選べ、Havocs、Lootas、Hearthkyn Warriors、Pathfinders などのチャンピオンは武器庫アイテムを選べます。一部の単独モデル（Tyranid Prime、Skorpekh Lord、Plasmacyte、Crusaders、Engineseer）はシートのユニットタイプに従います（DemonGyro）。"],
      ] },
      { label: "不具合", rows: [
        ["Drop Pod Assault、Tyrannocyte Assault、Dreadclaw Assault", "軍の選択ごとにDedicated Transportを1つ。Dreadnoughtやキャラクターもポッドを持てます（DemonGyro）。"],
        ["Skirmishの上限", "合計装甲値34とToughness 8は、許される1ユニットの上限です。Ironclad Dreadnought（36）は無効になりました（Birdy）。"],
        ["武器のペア", "武器を2つ購入するオプション（Valkyrie：Heavy bolter 2つ、Stormraven：Hurricane bolter 2つ）は、カードに1xではなく2xと表示されます。"],
        ["同盟軍の特性の読み込み", "同盟部隊付きの保存リストを開いても、各ユニットの特性が保持されます（Sophtym）。"],
        ["ストームシールド", "\"Sentinel blade & Storm shield\" のようなセットで、装備リストにシールドが再び表示されます（Dave）。"],
        ["交換した装備", "単独モデルが武器を交換すると、印刷される \"equipped with\" の行と、交換された品目の能力も交換に従います（Dave）。"],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Accursed Cultists", "Tormentはカルティスト5体につき1体までで、シートに含まれる1体はユニットに残ります。"],
        ["Mark of Tzeentch", "HQ枠のキャラクターかMonstrous Creatureだけがサイカーになります。Cultist FirebrandとMaster of Executionはなりません。Master of Executionはキャラクターモデルです。"],
        ["Daemonic possession", "BSを1、WSを1下げます（WSは最大4+まで）。Daemon能力が5+のウォードセーブを与えます。"],
        ["Chaos Lord", "昇格した Chaos Lieutenant である Chaos Lord が、2つ目の無料ベテラン能力を得ます（Firagon）。"],
        ["Heldrake", "Greater Baleflamer を再び交換できます。シートの見出しがこの名前になりました。"],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Mutalith Vortex Beast", "固定のMark of Tzeentchにより、マークの記述どおりサイカーになります（Sophtym、#323）。"],
        ["Mark of Tzeentch", "Chaos Space Marinesと同じ文言：HQのキャラクターかMonstrous Creatureだけがサイカーになります。"],
      ] },
      { label: "Imperial Guard", rows: [
        ["同盟のコミッサー", "同盟部隊のコミッサーやPenal Legion Squadがいても、同盟タブを開いたときにページが真っ白にならなくなりました（Truesight）。"],
        ["同盟のTraitor Guard", "自身がTraitor Guardである同盟部隊は、Chaos Space Marinesのアーモリー（一般とそのマークのもの）とカオスのサイキック・ディシプリンを使えるため、Tzeentchのサイカーが Tzeentchのパワーを選べます（Truesight）。"],
        ["Heavy Ordnance Carriage、Destroyer Tank Hunter", "各キャリッジが自分の武器を選びます。2両の部隊の各Destroyerが武器を交換または取得できます。"],
        ["Brood Brothers、Gue'vesa", "シートのとおり、Legacyは選べません（#324）。"],
        ["Hot-shot lasgun", "Imperial Guard、Inquisition、Imperial Navy、Knight Households の武器庫で射程18\"（シートのとおり）。"],
      ] },
      { label: "Space Marines", rows: [
        ["Infiltrator Squad", "Helix Adeptは5モデルにつき1体（10体の部隊で2体）で、どの規模でも1体ではありません。"],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Sisters Novitiate", "1体だけでなく、各自がAutogunを交換できます。"],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["マークとDoctrina", "カオスのマークを持つDark MechanicumのMagosやTech-Priestも、Doctrina Imperativeを持てます（DemonGyro）。"],
        ["Onager Dunecrawler、Archaeopter", "2両の部隊では、各車両が武器を交換または取得できます。"],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "「全モデルが2つの武器を選ぶ」はDeff Dread1体ごとになり、選んでいないものはリストが警告します。"],
        ["上限", "Looted Valkyrie：2両の部隊の各車両。SnotlingsとGretchinsのRuntherd（3モデルにつき／10モデルにつき）：ユニットのモデル数で上限。Head HonchoのRed Gobbo化：軍に1つ。"],
        ["Orks 1.9: Big Mek Dakkarig", "Blitzkannon と Multi-busta launcha を持つ新しい HQ ウォーカー。軍に Big Mek が必要で、HQ 枠を使いません（Big Mek 1体につき1体）。"],
      ] },
      { label: "Tyranids", rows: [
        ["Tyranid Prime", "シートのとおり、攻撃3回、87ポイント。"],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Patriarch", "シートのとおり、ユニットタイプは Monstrous Infantry。"],
      ] },
      { label: "Eldar", rows: [
        ["プラットフォーム", "Guardian DefendersのHeavy weapon platformとStorm GuardiansのSerpent scale platform：5モデルにつき1つ。"],
      ] },
      { label: "T'au Empire", rows: [
        ["Shas'elからShas'oへ", "シートどおり、軍に1つ。"],
        ["アーモリーの価格", "シートの POINTS と POINTS HQ の列どおり、スロットで価格が決まります：Ethereal Guard（HQ、キャラクターではない）はHQ価格です。"],
      ] },
      { label: "Knight Households", rows: [
        ["Lancebreakers、Siegebreakers", "各チームが自分の武器を選びます。"],
      ] },
    ],
    contrib: "👁️ 間違いを見つけましたか？アプリ内の不具合報告フォームをご利用ください — 部隊、交戦規模、アーキタイプ、画像を添えられます。",
  },
};
/* canvas-smoke placeholder — wire up here when user provides the effect */

function BoldSplitLine({ text }: { text: string }) {
  const parts = text.split(' — ');
  if (parts.length < 2) return <p>{text}</p>;
  return <p><strong className="text-emerald-400">{parts[0]}</strong> — {parts.slice(1).join(' — ')}</p>;
}

function ClipSvg() {
  return (
    <svg width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true">
      <rect x="1.5" y="0.5" width="11" height="15" rx="2.5" stroke="#52525b" strokeWidth="1.5" fill="#27272a"/>
      <rect x="4"   y="7"   width="6"  height="15" rx="1.5" stroke="#3f3f46" strokeWidth="1.5" fill="#3f3f46"/>
    </svg>
  );
}

function CommunityAnnouncement() {
  const { language } = useLanguage();
  const tt = useT();
  const tClose = tt('close');
  const tx = ANNOUNCEMENT_TEXT[language];
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(ANNOUNCEMENT_KEY) === 'true'
  );
  // The announcement opens FOLDED to its title line and a "Show the changes (N)" button (Rigzar, 2026-10-25: "el banner puede salir
  // plegado, es lo mas sano": fourteen faction headers are a long block at the top of the page). If the reader opens it, that is
  // remembered for THIS announcement only (it stores the key it was opened for), so the next announcement is folded again.
  const [folded, setFolded] = useState(() => { try { return localStorage.getItem('c40k_announcement_open') !== ANNOUNCEMENT_KEY; } catch { return true; } });
  const toggleFolded = () => setFolded(f => { const n = !f; try { n ? localStorage.removeItem('c40k_announcement_open') : localStorage.setItem('c40k_announcement_open', ANNOUNCEMENT_KEY); } catch { /* private window */ } return n; });
  if (dismissed) return null;
  return (
    <div className="relative mb-6">
      {/* Space for skull above the card */}
      <div className="h-14" />

      {/* Servo skull — large, centered, appears to hold the card from above */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 z-20 pointer-events-none select-none">
        <div className="relative inline-block w-28 h-28">
          <img
            src="/servo-skull.png"
            alt=""
            className="w-28 h-28 object-contain drop-shadow-[0_4px_20px_rgba(180,83,9,0.45)]"
            draggable={false}
          />
          <div className="servo-eye" aria-hidden="true" />
        </div>
      </div>

      {/* Binder clips at card top edge, connecting skull to document */}
      <div className="absolute top-14 left-0 right-0 flex justify-between px-8 z-10 pointer-events-none select-none">
        <ClipSvg /><ClipSvg /><ClipSvg />
      </div>

      {/* Ordo card — pt-14 so content clears the skull overlap */}
      <div className="bg-zinc-900 border border-zinc-700 border-t-2 border-t-amber-900/80 px-5 pt-14 pb-4">
        <div className="flex justify-between items-start gap-4">
          <button
            onClick={toggleFolded}
            aria-expanded={!folded}
            title={folded ? tt('playExpandAll') : tt('playCollapseAll')}
            className="flex-1 text-left text-[10px] text-amber-600 hover:text-amber-500 uppercase tracking-widest font-semibold mb-2 flex items-center gap-1.5 transition-colors"
          >
            <span className="opacity-60">⚙</span>
            <span>{tx.title.replace('{v}', 'v' + versionLabel(CHANGELOG[0]?.version))}</span>
            {/* A visible button, not a bare arrow: it has to be obvious that the card folds, and that the changes are inside it. */}
            <span className="ml-auto shrink-0 border border-amber-700/70 bg-amber-900/20 px-2 py-0.5 text-[10px] normal-case tracking-normal text-amber-400">
              {folded ? `${tt('bannerShow')} (${tx.sections.reduce((n, sec) => n + sec.rows.length, 0)}) ▾` : `${tt('bannerHide')} ▴`}
            </span>
          </button>
          <button
            onClick={() => { localStorage.setItem(ANNOUNCEMENT_KEY, 'true'); setDismissed(true); }}
            className="text-red-500 hover:text-red-300 text-lg leading-none shrink-0 transition-colors"
            title={tClose}
          >
            ×
          </button>
        </div>
        {/* The subtitle is always shown, folded or not. */}
        <p className="text-[12px] text-zinc-400 mb-2">{tx.intro}</p>
        {!folded && <div className="text-[12px] text-zinc-300 leading-relaxed space-y-2">
          {/* `install` is a highlighted block used only when a release leads with the PWA/offline
              news; empty on releases that don't (skipped so it leaves no gap). */}
          {tx.install && (
            <p className="border-l-2 border-emerald-600/70 bg-emerald-950/20 pl-3 py-2 text-zinc-200">
              {tx.install}
            </p>
          )}
          {/* v1.72 is a REAL version cut, so this banner carries ONLY v1.72's own content;
              v1.75's lines were removed -- see [[feedback_version_cut_banner_scope]]. Append
              here while v1.76 is open; cut a fresh banner when a new version is cut. */}
          {/* Sections, each a COLLAPSED two-column list. Rigzar: "es posible que los titulos sean
              pestanas desplegables? asi pueden estar todas compactas y la gente abre el que quiere".
              So the card opens as three headers and nothing else, and you open the one you care
              about. The COUNT is on the header for that reason — a closed section still has to tell
              you how much is behind it, or there is no reason to open it.

              Native <details>, not React state: it keeps its own open/closed, it is keyboard- and
              screen-reader-operable for free, and Ctrl+F still finds text inside a closed one in
              Chrome. The marker is hidden explicitly rather than relying on `display:flex`
              dropping it, which only some browsers do. */}
          {tx.sections.map(sec => (
            <details key={sec.label} className="group pt-1">
              <summary className="cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden flex items-center gap-2 py-1">
                <span className="text-[10px] uppercase tracking-widest text-amber-600/90 font-semibold shrink-0 group-hover:text-amber-500 transition-colors">
                  {sec.label}
                </span>
                <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">{sec.rows.length}</span>
                <span className="flex-1 h-px bg-zinc-700/60" />
                <span className="text-[10px] text-zinc-500 shrink-0 transition-transform group-open:rotate-180">▾</span>
              </summary>
              <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 items-baseline pt-1 pb-1">
                {sec.rows.map(([src, fix, href], i) => (
                  <Fragment key={i}>
                    {/* No `whitespace-nowrap`: a long label ("Close Combat Specialists") would hold the
                        column open and squeeze the fix into a sliver on a phone. A GH number has no
                        space in it, so it never wraps anyway. */}
                    {href
                      ? <a href={href} target="_blank" rel="noopener noreferrer"
                           className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold tabular-nums max-w-[9rem] underline decoration-amber-700/60 underline-offset-2 transition-colors">
                          {/* JSX TEXT IS NOT A JS STRING: a "\u2197" written here prints those six
                              characters, which is what the first version of this line did. Wrapped
                              in braces it is a real string literal and decodes. */}
                          {src} {'\u2197'}
                        </a>
                      : <span className="text-[11px] text-emerald-400 font-semibold tabular-nums max-w-[9rem]">{src}</span>}
                    <span className="text-[11.5px] text-zinc-300 leading-snug">{fix}</span>
                  </Fragment>
                ))}
              </div>
            </details>
          ))}
          <p className="text-zinc-400">{tx.contrib}</p>
        </div>}
      </div>
    </div>
  );
}

/** Separate, admin-authored announcement banner (from the DB), shown BELOW the release-notes card. */
/** Stable 32-bit hash of a string — used to key an announcement's dismissal by its CONTENT. */
/** Single key holding the content-hash of the admin announcement this browser dismissed. */
const ADMIN_ANN_DISMISSED_KEY = 'c40k_admin_ann_dismissed_hash';

/** Shown at the foot of every admin announcement — see the comment where it is rendered. */
const BROKEN_LIST_NOTE: Record<Language, string> = {
  en: '⚠️ A unit renamed to match the codex can disappear from a list that already contained it. If one of your lists comes back wrong, tell us on Discord and send us its .json — we will repair it and send it back.',
  de: '⚠️ Eine Einheit, die an den Codex angeglichen und dabei umbenannt wurde, kann aus einer Liste verschwinden, die sie bereits enthielt. Falls eine deiner Listen falsch zurückkommt, sag uns auf Discord Bescheid und schick uns ihre .json — wir reparieren sie und schicken sie zurück.',
  es: '⚠️ Una unidad renombrada para cuadrar con el códex puede desaparecer de una lista que ya la tenía. Si alguna de tus listas vuelve mal, dínoslo en Discord y mándanos su .json — te la arreglamos y te la devolvemos.',
  ru: '⚠️ Отряд, переименованный в соответствии с кодексом, может исчезнуть из списка, где он уже был. Если какой-то из ваших списков вернулся неправильным, сообщите нам в Discord и пришлите его .json — мы починим его и вернём.',
  ja: '⚠️ コデックスに合わせて名称変更された部隊が、すでにそれを含んでいたリストから消えることがあります。リストが正しく戻らなかった場合は、Discordでお知らせのうえ .json を送ってください — 修復してお返しします。',
};

function hashString(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function AdminAnnouncement({ setting }: { setting: api.AnnouncementSetting | null }) {
  const { language } = useLanguage();
  const tClose = useT()('close');
  // Dismissal is keyed off the announcement's CONTENT, and stored as the hash of the announcement
  // that was dismissed under ONE stable key. Earlier versions wrote a separate `..._<hash>_dismissed`
  // flag per announcement, which meant a browser that had dismissed anything under the older
  // scheme (where the key fell back to the literal 'default') kept a permanent "true" lying around
  // and could keep hiding banners. Storing the dismissed hash instead makes it self-healing: the
  // banner is hidden only while the CURRENT content hash equals the stored one, so writing a new
  // announcement — or editing an existing one — always shows it again, on every existing browser.
  const contentHash = setting
    ? hashString((setting.version || '') + JSON.stringify(setting.text ?? {}))
    : null;
  const [dismissedHash, setDismissedHash] = useState<string | null>(null);

  // The setting arrives asynchronously from /api/settings, so the hash is unknown on first render.
  // Re-read the stored value whenever it changes, or the initial (empty) state would stick.
  useEffect(() => {
    setDismissedHash(localStorage.getItem(ADMIN_ANN_DISMISSED_KEY));
  }, [contentHash]);
  const dismissed = !!contentHash && dismissedHash === contentHash;

  if (!setting || setting.enabled === false) return null;
  const t = setting.text?.[language] ?? setting.text?.en;
  const lines = (t?.lines ?? []).filter(Boolean);
  if (!t || (!t.title && !t.intro && lines.length === 0)) return null;   // nothing to show
  if (dismissed) return null;
  return (
    <div className="relative mb-6 bg-zinc-900 border border-sky-900/70 border-l-2 border-l-sky-500/80 px-5 py-4">
      <div className="flex justify-between items-start gap-4">
        <div className="text-[10px] text-sky-400 uppercase tracking-widest font-semibold mb-2 flex items-center gap-1.5">
          <span className="opacity-80">📣</span>
          {t.title}
        </div>
        <button
          onClick={() => {
            if (contentHash) localStorage.setItem(ADMIN_ANN_DISMISSED_KEY, contentHash);
            setDismissedHash(contentHash);
          }}
          className="text-red-500 hover:text-red-300 text-lg leading-none shrink-0 transition-colors"
          title={tClose}
        >×</button>
      </div>
      <div className="text-[12px] text-zinc-300 leading-relaxed space-y-2">
        {t.intro && <p>{t.intro}</p>}
        {lines.map((line, i) => <BoldSplitLine key={i} text={line} />)}
        {t.contrib && <p className="text-zinc-400">{t.contrib}</p>}
        {/* Standing support note, carried by every admin announcement: renaming a unit to match the
            codex orphans it in lists that already contain it, and the player can't tell that's what
            happened. Say so once, in the place everyone reads, with the way to get it fixed. */}
        <p className="text-[11px] text-zinc-500 border-t border-zinc-800 pt-2">{BROKEN_LIST_NOTE[language] ?? BROKEN_LIST_NOTE.en}</p>
        {setting.author && (
          <p className="text-[11px] text-zinc-500 flex items-center gap-1.5 pt-1">
            — <span className="text-amber-400">{setting.author}</span>
            <InquisitorBadge label="Inquisitor" />
          </p>
        )}
      </div>
    </div>
  );
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * The front door — logo, release notes, the admin announcement, quick-load and the supplements.
 *
 * It used to be all three of those AND a hidden three-state machine (`hero` → `setup` → `config`)
 * that carried Battle Setup, faction selection and Army Customisation, with the app's own
 * navigation bar switched off the whole time. Those two screens are real steps now
 * (`FactionStep` and App's Config step), so this component only owns the front door.
 */
interface Props {
  saves: SavedArmy[];
  /** Fetched once in App and passed down, so the settings endpoint is hit exactly once. */
  announcement: api.AnnouncementSetting | null;
  /** True when there is a faction picked and units on the table — offers "continue" over "start". */
  canResume: boolean;
  onStart: () => void;
  onResume: () => void;
  onLoadArmy: (save: SavedArmy) => void;
  onShowAuth: () => void;
  onShowCloudSaves?: () => void;
  onShowCommunity?: () => void;
  onShowCampaign?: () => void;
  onShowEvents?: () => void;
  onShowGitfinda?: () => void;
  onShowCheatSheets: () => void;
}

export function LandingPage({
  saves, announcement, canResume,
  onStart, onResume, onLoadArmy, onShowAuth, onShowCloudSaves, onShowCommunity, onShowCheatSheets,
  onShowCampaign,
  onShowEvents,
  onShowGitfinda,
}: Props) {
  const { language: wikiLang } = useLanguage();
  // The wiki is built once per language (en at the root, the others under /<code>).
  const wikiBase = 'https://custom40k-wiki.vercel.app' + (wikiLang === 'en' ? '' : '/' + wikiLang);
  const [showChangelog, setShowChangelog] = useState(false);
  // The fog is a pre-rendered image (see .fog-layer in index.css): no filter, no animation.
  const [openSupplement, setOpenSupplement] = useState<SupplementKey | null>(null);
  const [showMessages, setShowMessages] = useState(false);
  const [unread, setUnread] = useState(0);
  const latestVersion = CHANGELOG[0]?.version ?? '';
  const t = useT();
  const { loggedIn, username, avatar } = useAuth();
  const refreshUnread = () => { api.getUnreadCount().then(r => setUnread(r.count)).catch(() => {}); };
  useEffect(() => { if (loggedIn) refreshUnread(); else setUnread(0); }, [loggedIn]);
  // Gitfinda: how many unread chat messages / fresh matches are waiting, shown on its button.
  const [gfUnread, setGfUnread] = useState(0);
  useEffect(() => {
    if (!loggedIn) return;
    const load = () => api.gitfindaUnread().then(r => setGfUnread(r.unread)).catch(() => {});
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, 180000);
    return () => clearInterval(id);
  }, [loggedIn]);

  const displaySaves = saves.filter(s => s.id !== 'autosave-session' && !s.id.startsWith('autosave'));

  return (
      <div className="relative min-h-screen bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden">
        <div className="fog-layer" />

        {/* Top bar */}
        <div className="relative z-10 flex justify-between items-center px-5 py-3 border-b border-zinc-900">
          <div className="flex items-center gap-1">
            <LanguageSelector />
            <ThemeToggle />
            <TextSizeToggle />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowChangelog(true)}
              className="text-[11px] uppercase tracking-wide text-zinc-500 hover:text-amber-400 transition-colors"
            >
              v{versionLabel(latestVersion)}
            </button>
          </div>
        </div>

        {showChangelog && <ChangelogModal onClose={() => setShowChangelog(false)} />}
        {showMessages && <MessagesModal onClose={() => { setShowMessages(false); refreshUnread(); }} />}

        {/* Center content */}
        <div className="relative z-10 flex flex-col items-center pt-14 pb-8 px-6">

          {/* Logo */}
          <img
            src="/custom40k-logo.png"
            alt="Custom40k"
            className="w-64 sm:w-80 mb-8 object-contain select-none logo-glitch"
            draggable={false}
          />

          {/* Ornamental divider */}
          <div className="flex items-center gap-3 w-full max-w-xs mb-8 anim-divider anim-delay-1">
            <div className="flex-1 h-px bg-amber-900/50" />
            <div className="w-1.5 h-1.5 bg-amber-800 rotate-45 shrink-0" />
            <div className="flex-1 h-px bg-amber-900/50" />
          </div>

          {/* Announcement — always first after title */}
          <div className="w-full mb-2 anim-fade-up anim-delay-2">
            <CommunityAnnouncement />
            <AdminAnnouncement setting={announcement} />
          </div>

          {/* Quick-load: saved armies */}
          {displaySaves.length > 0 && (
            <div className="w-full max-w-xs mb-6 anim-fade-up anim-delay-3">
              <div className="text-[10px] uppercase tracking-widest text-zinc-600 mb-2 text-center">
                {t('savedArmies')}
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {displaySaves.slice(0, 4).map(save => (
                  <button
                    key={save.id}
                    onClick={() => onLoadArmy(save)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 bg-zinc-900 border border-zinc-800 hover:border-amber-800/60 hover:bg-zinc-800 transition-colors text-left"
                  >
                    <FactionSymbol factionKey={save.factionKey} size={22} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] text-zinc-200 truncate">{save.name}</div>
                      <div className="text-[10px] text-zinc-500">{save.totalPts} pts · {formatDate(save.savedAt)}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}


          {/* Action buttons 2×2 */}
          <div className="grid grid-cols-2 gap-3 w-full max-w-xs anim-fade-up anim-delay-4">
            <a
              href={wikiBase}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-zinc-100 text-[12px] uppercase tracking-wider transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
              {t('navWiki')}
            </a>

            <button
              onClick={() => loggedIn ? onShowCloudSaves?.() : onShowAuth()}
              className="btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-zinc-100 text-[12px] uppercase tracking-wider transition-colors"
            >
              {loggedIn && username
                ? <Avatar username={username} avatar={avatar} size={18} />
                : <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
              }
              {loggedIn ? (username ?? 'Account') : t('navLoginSignIn')}
            </button>

            {loggedIn && (
              <button
                onClick={() => setShowMessages(true)}
                className="btn-sweep relative flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-amber-700 text-zinc-300 hover:text-amber-300 text-[12px] uppercase tracking-wider transition-colors"
              >
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                {t('navMessages')}
                {unread > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-amber-700 text-amber-100 text-[9px] rounded-full px-1.5 py-0.5 leading-none">{unread}</span>
                )}
              </button>
            )}

            <a
              href={`${wikiBase}/glossary`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-zinc-100 text-[12px] uppercase tracking-wider transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
              {t('navGlossary')}
            </a>

            <button
              onClick={onShowCheatSheets}
              className="btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-zinc-100 text-[12px] uppercase tracking-wider transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" /></svg>
              {t('navFieldManual')}
            </button>

            <button
              onClick={onStart}
              className="flex items-center justify-center gap-2 py-3 px-4 bg-amber-800 border-2 border-amber-600 hover:bg-amber-700 text-white text-[12px] uppercase tracking-wider font-bold transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              {t('buildArmy')}
            </button>

            {/* Going Home never discards the list, so there has to be a way back into it. */}
            {canResume && (
              <button
                onClick={onResume}
                className="col-span-2 btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-emerald-800 hover:border-emerald-600 text-emerald-400 hover:text-emerald-300 text-[12px] uppercase tracking-wider transition-colors"
              >
                <span>↩</span>
                {t('continueArmy')}
              </button>
            )}

            <button
              onClick={() => onShowCommunity ? onShowCommunity() : (loggedIn ? onShowCloudSaves?.() : onShowAuth())}
              className="col-span-2 btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-amber-700 text-zinc-400 hover:text-amber-300 text-[12px] uppercase tracking-wider transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
              {t('navCommunityArmies')}
            </button>

            {/* Campaign (Planetary Assault) is open to every player as an ALPHA since 2026-10-24, signed in (the sign-in
                dialog opens for a visitor): sectors, supply, buildings, roster, battle log and weekly events. */}
            <button
              onClick={onShowCampaign}
              title={t('navCampaignAlphaOpen')}
              className="col-span-2 btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-amber-700 text-zinc-400 hover:text-amber-300 text-[12px] uppercase tracking-wider transition-colors"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v4.083M17.91 3.5A9 9 0 0121 12a9 9 0 01-9 9m0-18a9 9 0 00-9 9m9-9c1.657 0 3 1.343 3 3s-1.343 3-3 3-3-1.343-3-3 1.343-3 3-3zm0 18v-4a2 2 0 012-2h2.599" /></svg>
              {t('navCampaignAlphaOpen')}
            </button>

            {/* OPEN TO EVERYONE since 2026-09-14: the alpha gate came off once Dominic, Unwise and
                atypicalhero had run a league end to end and signed it off. Signing in is still
                required — an event needs an account to register, report and confirm against. */}
            {loggedIn ? (
              <button
                onClick={onShowEvents}
                title={t('navEvents')}
                className="col-span-2 btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-zinc-700 hover:border-amber-700 text-zinc-400 hover:text-amber-300 text-[12px] uppercase tracking-wider transition-colors"
              >
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 21h8m-4-4v4m-7-9a7 7 0 0014 0V4H5v8zm0 0H3a2 2 0 01-2-2V6h4m14 6h2a2 2 0 002-2V6h-4" /></svg>
                {t('navEvents')}
              </button>
            ) : (
              <button
                disabled
                title={t('navEventsSignIn')}
                className="col-span-2 flex items-center justify-center gap-2 py-3 px-4 border border-zinc-800 text-zinc-600 text-[12px] uppercase tracking-wider cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 21h8m-4-4v4m-7-9a7 7 0 0014 0V4H5v8zm0 0H3a2 2 0 01-2-2V6h4m14 6h2a2 2 0 002-2V6h-4" /></svg>
                {t('navEventsSignIn')}
              </button>
            )}

            {/* Gitfinda — looking for a game. Open to every signed-in player. */}
            {loggedIn ? (
              <button
                onClick={onShowGitfinda}
                title={t('gfButtonTitle')}
                className="col-span-2 btn-sweep flex items-center justify-center gap-2 py-3 px-4 border border-orange-800/70 hover:border-orange-500 text-orange-400/90 hover:text-orange-300 text-[12px] uppercase tracking-wider transition-colors"
              >
                <img src="/gitfinda/matched_gits_users.png" alt="" aria-hidden className="w-4 h-4 object-contain" />
                {t('gfButton')}
                {gfUnread > 0 && <span className="bg-orange-500 text-black rounded-full px-1.5 text-[10px] font-bold">{gfUnread}</span>}
              </button>
            ) : (
              <button
                disabled
                title={t('gfButtonTitle')}
                className="col-span-2 flex items-center justify-center gap-2 py-3 px-4 border border-zinc-800 text-zinc-600 text-[12px] uppercase tracking-wider cursor-not-allowed"
              >
                {t('gfButtonSignIn')}
              </button>
            )}
          </div>

          {/* DISCORD — back where it always was, but a real button in Discord's own blurple
              instead of an 11px grey line nobody could see (atypicalhero, 2026-09-30: "If people
              find the app first, that should be obvious to them to join us"). The colours are
              Discord's published brand blurple (#5865F2) and its hover shade (#4752C4). */}
          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 flex items-center justify-center gap-2 w-full max-w-xs py-3 px-4 bg-[#5865F2] hover:bg-[#4752C4] border-2 border-[#7983F5] text-white text-[12px] uppercase tracking-wider font-bold transition-colors anim-fade-up anim-delay-5"
          >
            <DiscordIcon className="w-4 h-4" />
            {t('navDiscordJoin')}
          </a>

        </div>

        {/* Supplements */}
        <div className="px-6 pb-6 max-w-sm mx-auto w-full anim-fade-up anim-delay-6">
          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-zinc-800" />
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-600 shrink-0">{t('supplements')}</span>
            <div className="flex-1 h-px bg-zinc-800" />
          </div>

          <div className="space-y-3">
            <button
              onClick={() => setOpenSupplement('horus_heresy')}
              className="btn-sweep relative flex items-center gap-4 px-5 py-5 w-full bg-zinc-900 border border-zinc-800 border-l-[4px] border-l-red-900 hover:bg-zinc-800/70 hover:border-zinc-700 hover:border-l-red-700 transition-all text-left group overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-red-950/30 to-transparent pointer-events-none" />
              <img src="/faction-symbols/horus-heresy.svg" alt="" className="relative z-10 shrink-0 symbol-tint" style={{ width: 54, height: 54, opacity: 0.75 }} draggable={false} />
              <div className="relative z-10 flex-1 min-w-0">
                <div className="text-zinc-100 text-[13px] font-bold uppercase tracking-wide mb-0.5">{t('suppHH')}</div>
                <div className="text-zinc-500 text-[10px] leading-relaxed">{t('hhCardDesc')}</div>
                <div className="text-red-900 group-hover:text-red-600 text-[10px] uppercase tracking-widest mt-1.5 transition-colors">{t('suppLegiones')}</div>
              </div>
              <svg className="relative z-10 w-4 h-4 text-red-900 group-hover:text-red-500 transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <button
              onClick={() => setOpenSupplement('legio_titanicus')}
              className="btn-sweep relative flex items-center gap-4 px-5 py-5 w-full bg-zinc-900 border border-zinc-800 border-l-[4px] border-l-orange-900 hover:bg-zinc-800/70 hover:border-zinc-700 hover:border-l-orange-700 transition-all text-left group overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-orange-950/30 to-transparent pointer-events-none" />
              <img src="/faction-symbols/horus-heresy.svg" alt="" className="relative z-10 shrink-0 symbol-tint" style={{ width: 54, height: 54, opacity: 0.75 }} draggable={false} />
              <div className="relative z-10 flex-1 min-w-0">
                <div className="text-zinc-100 text-[13px] font-bold uppercase tracking-wide mb-0.5">{t('mgCardTitle')}</div>
                <div className="text-zinc-500 text-[10px] leading-relaxed">{t('mgCardDesc')}</div>
                <div className="text-orange-900 group-hover:text-orange-600 text-[10px] uppercase tracking-widest mt-1.5 transition-colors">{t('suppTaghmata')}</div>
              </div>
              <svg className="relative z-10 w-4 h-4 text-orange-900 group-hover:text-orange-500 transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <button
              onClick={() => setOpenSupplement('escalation')}
              className="btn-sweep relative flex items-center gap-4 px-5 py-5 w-full bg-zinc-900 border border-zinc-800 border-l-[4px] border-l-amber-800 hover:bg-zinc-800/70 hover:border-zinc-700 hover:border-l-amber-600 transition-all text-left group overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-amber-950/30 to-transparent pointer-events-none" />
              <img src="/faction-symbols/escalation.svg" alt="" className="relative z-10 shrink-0 symbol-tint" style={{ width: 54, height: 54, opacity: 0.75 }} draggable={false} />
              <div className="relative z-10 flex-1 min-w-0">
                <div className="text-zinc-100 text-[13px] font-bold uppercase tracking-wide mb-0.5">{t('suppEsc')}</div>
                <div className="text-zinc-500 text-[10px] leading-relaxed">{t('escCardDesc')}</div>
                <div className="text-amber-800 group-hover:text-amber-600 text-[10px] uppercase tracking-widest mt-1.5 transition-colors">{t('lordsOfWar')}</div>
              </div>
              <svg className="relative z-10 w-4 h-4 text-amber-800 group-hover:text-amber-500 transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <button
              onClick={() => setOpenSupplement('assassins')}
              className="btn-sweep relative flex items-center gap-4 px-5 py-5 w-full bg-zinc-900 border border-zinc-800 border-l-[4px] border-l-zinc-600 hover:bg-zinc-800/70 hover:border-zinc-600 hover:border-l-zinc-400 transition-all text-left group overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-zinc-800/40 to-transparent pointer-events-none" />
              <img src="/faction-symbols/assassins.svg" alt="" className="relative z-10 shrink-0 symbol-tint" style={{ width: 54, height: 54, opacity: 0.75 }} draggable={false} />
              <div className="relative z-10 flex-1 min-w-0">
                <div className="text-zinc-100 text-[13px] font-bold uppercase tracking-wide mb-0.5">{t('suppAss')}</div>
                <div className="text-zinc-500 text-[10px] leading-relaxed">{t('assCardDesc')}</div>
                <div className="text-zinc-500 group-hover:text-zinc-300 text-[10px] uppercase tracking-widest mt-1.5 transition-colors">{t('suppExec')}</div>
              </div>
              <svg className="relative z-10 w-4 h-4 text-zinc-600 group-hover:text-zinc-300 transition-colors shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Supplement drawer — rendered at root level to escape any container z-index/overflow */}
        {openSupplement && <SupplementModal supplement={openSupplement} onClose={() => setOpenSupplement(null)} />}

      </div>
  );
}
