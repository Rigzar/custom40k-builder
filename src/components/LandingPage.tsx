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

const ANNOUNCEMENT_KEY = 'c40k_announcement_v195l_dismissed';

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
    title: "{v}: Core Rules 1.50, Hastarii, Harlequin Army Customisation and an Experimental rules switch",
    intro: "The December sheets are in: Core Rules 1.50 (Strength D, skip token, any number of Dedicated Transports), the new Hastarii for Mechanicus, army customisation for Harlequins and a Preferences switch for the experimental rules of Custodes and Necrons.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Skirmish weapon Damage", "A weapon with Damage 3 or better on a unit's datasheet, or bought from its own options (Conversion beamer, Mining laser, Demolisher cannon), is now an error in Skirmish, and the \"hide units not legal in Skirmish\" switch hides the 37 units that start with one."],
        ["Core Rules 1.50", "Strength D no longer penetrates AV 10 or less automatically (an armor penetration roll of 2+ always penetrates), the skip token is used instead of activating and cannot be used two turns in a row, and Pinned halves only the movement statistic."],
        ["Dedicated Transports", "Any number may be taken, as long as an eligible unit starts the game inside them: the cap now counts every unit that can embark, not only plain Infantry. Skirmish stays at 0-1."],
        ["Experimental rules switch", "Preferences has a new \"Experimental rules\" box, off by default. With it on, an army whose faction has experimental rules (Custodes: incoming Strength -1; Necrons: Gauss -1 AP, Tesla Sunder) is saved and shown with an \"Experimental\" tag, and the print gets the rules block (Rigzar)."],
        ["Sheets updated", "Custodes 1.10, Eldar 1.15, Dark Eldar 1.11, Necrons 1.16, Mechanicus 1.8, Harlequins 1.6, Imperial Guard, Space Marines, Tyranids, Chaos Space Marines, Knight Households and T'au."],
        ["Translations", "About 220 datasheet ability sentences that were still in English now have German, Spanish, Russian and Japanese text (machine-assisted, not yet checked by native speakers)."],
        ["Wiki translations", "The Core Rules formation cards, the Orks army rules and a few Space Marines Armory notes were still in English in German, Spanish, Russian and Japanese; they are translated now."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Hastarii", "Hastarii Exterminators (Elites, 235 pts) and Hastarii Fusiliers (Heavy Support, 340 pts) are in."],
      ] },
      { label: "Harlequins", rows: [
        ["Army customisation", "New archetypes Faolchu's Blade (Skyweavers and Voidweavers as Troops), The Heroes Path (third HQ slot, Great Harlequin becomes an Elite) and Visitors from the webway, plus the Dark, Light and Twilight traits."],
      ] },
      { label: "Adeptus Custodes", rows: [
        ["Vertus Praetors", "Minimum unit size is now 2."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Bloodletters and Bloodcrushers", "Brass armor now gives the 3+ save. It was priced but never changed the save."],
      ] },
      { label: "Eldar", rows: [
        ["Warp Spider Exarch", "The Exarch's Powerblades went to the whole squad (5x). They are now 1x."],
        ["Distortion", "The rule tooltip now matches the ability text: -1 to armor penetration and wound rolls."],
        ["Hemlock Wraithfighter", "Half the shots."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Command Squads", "The Platoon and Company Command Squads let you swap up to four Lasguns for Special weapons one by one, as the sheet says, instead of an all-or-nothing choice that gave plasma guns to every model."],
        ["Penal Legion Squad", "The squad's one upgrade per model (Lasgun, or Close combat weapon and Las pistol) now counts every model: a squad of 10 reads 9x and 1x, not 1x and 2x (GH#336)."],
        ["Tempestus Scions", "Captains can now be taken, as the sheet says."],
        ["Fanatism", "Costs 5 points."],
      ] },
      { label: "Imperial Navy", rows: [
        ["Henchman Warband", "The Navy's Henchman Warband now talks about the Rogue Trader and the Rogue Trader Majoris (6 or 12 specialist models), not the Inquisitor Lord."],
      ] },
      { label: "Necrons", rows: [
        ["Triarch Stalker", "The Reinforced forelimbs weapon is AT(1), Extra Attack(2), and the upgrade only gives WS 3+ (no longer +2 Attacks)."],
        ["Canoptek", "Scarabs' explosion is Strength 4, AP -1; the Doomstalker has a second firing profile for the Doomsday blaster."],
      ] },
      { label: "Space Marines", rows: [
        ["1st Company", "Honor Guard taken as Troops now counts towards the Troops minimum, so the requirement no longer asks for more Troops (R'shar)."],
        ["Intercessor Squad", "A heavy weapon bought for an Intercessor now takes a Bolt rifle off the count: five Intercessors with one Heavy bolter read 4 Bolt rifles, not 5 (mattrubin)."],
        ["Watch spear", "Only for Lieutenants. Two more items in the Salamanders armory."],
      ] },
      { label: "Tyranids", rows: [
        ["Prime and Von Ryan's", "The Tyranid Prime gains 1 Attack; Von Ryan's Leaper Brood gains +1 Strength and +1 Toughness and moves to Fast Attack."],
      ] },
      { label: "Bugs", rows: [
        ["Battle-Pilgrym swap (TeCrisis)", "The Horus Heresy Skitarii Battle-Pilgrym Corpus option to swap the Voltlock arquebus added eight of each weapon and kept the arquebus; it now takes one away and adds one Power sword and one Voltlock handgun."],
        ["Escalation", "The Fellblade, Spartan and their Chaos versions: the Laser destroyer reads Armorbane(1), as the sheet and Core Rules say, not Lance(1)."],
        ["Blood Ravens I.O.U", "The I.O.U picker showed the Reaver Lord's heading. It now shows the sheet's text, and no longer applies \"only for xy\" requirements to the item it fetches."],
        ["Blood Ravens I.O.U", "Tyranid Biomorphs are no longer offered: they are not weapon or equipment items."],
        ["Armory access", "The Armory is now read from each model's own entry instead of two unit flags. Legion of the Damned (Sergeant and Ancient only) and the Indomitus Crusader and Bike Squad buttons are unchanged; Enginseers no longer pass the Armory to their Servitors; Henchman Warband added."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Found something wrong? The in-app bug report form works \u2014 unit, engagement, archetype and a picture.",
  },
  de: {
    title: "{v}: Core Rules 1.50, Hastarii, Armeeanpassung der Harlequins und ein Schalter für experimentelle Regeln",
    intro: "Die Dezember-Datenblätter sind eingearbeitet: Core Rules 1.50 (Stärke D, Skip-Marker, beliebig viele Dedicated Transports), die neuen Hastarii für Mechanicus, Armeeanpassung für Harlequins und ein Schalter in den Einstellungen für die experimentellen Regeln von Custodes und Necrons.",
    install: "",
    sections: [
      { label: "Allgemein", rows: [
        ["Waffenschaden in Skirmish", "Eine Waffe mit Schaden 3 oder höher im Datasheet einer Einheit oder aus ihren eigenen Optionen (Conversion beamer, Mining laser, Demolisher cannon) ist in Skirmish jetzt ein Fehler, und der Schalter \"In Skirmish nicht erlaubte Einheiten ausblenden\" blendet die 37 Einheiten aus, die mit einer solchen Waffe starten."],
        ["Core Rules 1.50", "Stärke D durchschlägt Panzerung 10 oder weniger nicht mehr automatisch (ein Panzerungsdurchschlagswurf von 2+ durchschlägt immer), der Skip-Marker ersetzt das Aktivieren und kann nicht in zwei Runden hintereinander genutzt werden, und Pinned halbiert nur den Bewegungswert."],
        ["Dedicated Transports", "Beliebig viele sind erlaubt, solange eine berechtigte Einheit das Spiel darin beginnt: Die Grenze zählt jetzt jede Einheit, die einsteigen kann, nicht nur normale Infanterie. Skirmish bleibt bei 0-1."],
        ["Schalter für experimentelle Regeln", "Die Einstellungen haben ein neues Feld \"Experimentelle Regeln\", standardmäßig aus. Ist es an, wird eine Armee, deren Fraktion experimentelle Regeln hat (Custodes: eingehende Stärke -1; Necrons: Gauss -1 AP, Tesla Sunder), mit dem Kennzeichen \"Experimentell\" gespeichert und angezeigt, und der Druck enthält den Regelblock (Rigzar)."],
        ["Datenblätter aktualisiert", "Custodes 1.10, Eldar 1.15, Dark Eldar 1.11, Necrons 1.16, Mechanicus 1.8, Harlequins 1.6, Imperial Guard, Space Marines, Tyranids, Chaos Space Marines, Knight Households und T'au."],
        ["Übersetzungen", "Rund 220 Fähigkeitssätze auf Datenblättern, die noch englisch waren, gibt es jetzt auf Deutsch, Spanisch, Russisch und Japanisch (maschinell unterstützt, noch nicht von Muttersprachlern geprüft)."],
        ["Wiki-Übersetzungen", "Die Formationskarten der Core Rules, die Armeeregeln der Orks und einige Armory-Hinweise der Space Marines waren auf Deutsch, Spanisch, Russisch und Japanisch noch englisch; sie sind jetzt übersetzt."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Hastarii", "Hastarii Exterminators (Elite, 235 Pkt.) und Hastarii Fusiliers (Schwere Unterstützung, 340 Pkt.) sind dabei."],
      ] },
      { label: "Harlequins", rows: [
        ["Armeeanpassung", "Neue Archetypen Faolchu's Blade (Skyweavers und Voidweavers als Truppen), The Heroes Path (dritter HQ-Platz, Great Harlequin wird Elite) und Visitors from the webway, dazu die Merkmale Dark, Light und Twilight."],
      ] },
      { label: "Adeptus Custodes", rows: [
        ["Vertus Praetors", "Die Mindestgröße der Einheit ist jetzt 2."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Bloodletters und Bloodcrushers", "Brass armor gibt jetzt den 3+-Rettungswurf. Sie wurde berechnet, änderte aber nie den Rettungswurf."],
      ] },
      { label: "Eldar", rows: [
        ["Warp Spider Exarch", "Die Powerblades des Exarchen gingen an die ganze Einheit (5x). Jetzt sind es 1x."],
        ["Distortion", "Der Regel-Tooltip entspricht jetzt dem Fähigkeitstext: -1 auf Rüstungsdurchschlag und Verwundungswürfe."],
        ["Hemlock Wraithfighter", "Halbe Schusszahl."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Command Squads", "Platoon und Company Command Squad können bis zu vier Lasguns einzeln gegen Spezialwaffen tauschen, wie das Blatt es sagt, statt einer Alles-oder-nichts-Wahl, die jedem Modell Plasmawerfer gab."],
        ["Penal Legion Squad", "Die eine Aufwertung pro Modell der Einheit (Lasgun oder Close combat weapon und Las pistol) zählt jetzt jedes Modell: eine Einheit mit 10 Modellen zeigt 9x und 1x, nicht 1x und 2x (GH#336)."],
        ["Tempestus Scions", "Captains können jetzt gewählt werden, wie in der Tabelle."],
        ["Fanatism", "Kostet 5 Punkte."],
      ] },
      { label: "Imperial Navy", rows: [
        ["Henchman Warband", "Die Henchman Warband der Navy nennt jetzt den Rogue Trader und den Rogue Trader Majoris (6 oder 12 Spezialistenmodelle), nicht den Inquisitor Lord."],
      ] },
      { label: "Necrons", rows: [
        ["Triarch Stalker", "Die Waffe Reinforced forelimbs ist AT(1), Extra Attack(2), und das Upgrade gibt nur noch WS 3+ (nicht mehr +2 Attacken)."],
        ["Canoptek", "Die Explosion der Scarabs ist Stärke 4, AP -1; der Doomstalker hat ein zweites Feuerprofil für den Doomsday blaster."],
      ] },
      { label: "Space Marines", rows: [
        ["1st Company", "Ein als Troops genommener Honor Guard zählt jetzt zum Troops-Minimum, die Anforderung verlangt also nicht mehr zusätzliche Troops (R'shar)."],
        ["Intercessor Squad", "Eine für einen Intercessor gekaufte schwere Waffe nimmt jetzt ein Bolt rifle von der Zahl: fünf Intercessors mit einem Heavy bolter zeigen 4 Bolt rifles, nicht 5 (mattrubin)."],
        ["Watch spear", "Nur für Lieutenants. Zwei weitere Gegenstände in der Salamanders-Armory."],
      ] },
      { label: "Tyranids", rows: [
        ["Prime und Von Ryan's", "Der Tyranid Prime erhält 1 Attacke; Von Ryan's Leaper Brood erhält +1 Stärke und +1 Widerstand und wechselt zu Fast Attack."],
      ] },
      { label: "Fehler", rows: [
        ["Battle-Pilgrym-Tausch (TeCrisis)", "Die Option der Horus-Heresy-Skitarii Battle-Pilgrym Corpus, die Voltlock arquebus zu tauschen, fügte acht von jeder Waffe hinzu und behielt die arquebus; jetzt nimmt sie eine weg und fügt ein Power sword und eine Voltlock handgun hinzu."],
        ["Escalation", "Fellblade, Spartan und ihre Chaos-Versionen: Der Laser destroyer lautet Armorbane(1), wie im Datenblatt und in den Core Rules, nicht Lance(1)."],
        ["Blood Ravens I.O.U", "Die I.O.U-Auswahl zeigte die Überschrift des Reaver Lord. Sie zeigt jetzt den Text der Tabelle und wendet \"only for xy\"-Voraussetzungen auf den geholten Gegenstand nicht mehr an."],
        ["Blood Ravens I.O.U", "Tyranid-Biomorphe werden nicht mehr angeboten: Sie sind keine Waffen- oder Ausrüstungsgegenstände."],
        ["Armory-Zugang", "Der Armory-Zugang wird jetzt aus dem Eintrag jedes Modells gelesen statt aus zwei Einheiten-Flags. Legion of the Damned (nur Sergeant und Ancient) sowie die Buttons von Indomitus Crusader und Bike Squad bleiben unverändert; Enginseers geben die Armory nicht mehr an ihre Servitors weiter; Henchman Warband ergänzt."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Etwas gefunden, das nicht stimmt? Das Fehlerformular in der App funktioniert \u2014 Einheit, Engagement, Archetyp und ein Bild.",
  },
  es: {
    title: "{v}: Core Rules 1.50, Hastarii, personalización de ejército de Harlequins e interruptor de reglas experimentales",
    intro: "Las hojas de diciembre están dentro: Core Rules 1.50 (Fuerza D, ficha de salto, cualquier número de Transportes Dedicados), los nuevos Hastarii de Mechanicus, personalización de ejército para Harlequins y un interruptor en Preferencias para las reglas experimentales de Custodes y Necrons.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Daño de armas en Skirmish", "Un arma con Daño 3 o más en la ficha de una unidad, o comprada de sus propias opciones (Conversion beamer, Mining laser, Demolisher cannon), ahora es un error en Skirmish, y el interruptor \"ocultar unidades no legales en Skirmish\" oculta las 37 unidades que empiezan con una."],
        ["Core Rules 1.50", "La Fuerza D ya no penetra automáticamente el blindaje 10 o menos (una tirada de penetración de 2+ siempre penetra), la ficha de salto se usa en lugar de activar y no puede usarse dos turnos seguidos, y Pinned reduce a la mitad solo el movimiento."],
        ["Transportes Dedicados", "Se puede llevar cualquier número, siempre que una unidad elegible empiece la partida dentro: el tope cuenta ahora cada unidad que puede embarcar, no solo la Infantería normal. Skirmish sigue en 0-1."],
        ["Interruptor de reglas experimentales", "Preferencias tiene una casilla nueva \"Reglas experimentales\", apagada por defecto. Con ella activa, un ejército cuya facción tiene reglas experimentales (Custodes: Fuerza entrante -1; Necrons: Gauss -1 AP, Tesla Sunder) se guarda y se muestra con la etiqueta \"Experimental\", y la impresión incluye el bloque de reglas (Rigzar)."],
        ["Hojas actualizadas", "Custodes 1.10, Eldar 1.15, Dark Eldar 1.11, Necrons 1.16, Mechanicus 1.8, Harlequins 1.6, Imperial Guard, Space Marines, Tyranids, Chaos Space Marines, Knight Households y T'au."],
        ["Traducciones", "Unas 220 frases de habilidades de ficha que seguían en inglés ya tienen texto en alemán, español, ruso y japonés (con ayuda de traducción automática, aún sin revisar por nativos)."],
        ["Traducciones del wiki", "Las tarjetas de formación de las Core Rules, las reglas de ejército de Orks y algunas notas de la armería de Space Marines seguían en inglés en alemán, español, ruso y japonés; ya están traducidas."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Hastarii", "Hastarii Exterminators (Elites, 235 pts) y Hastarii Fusiliers (Apoyo pesado, 340 pts) ya están."],
      ] },
      { label: "Harlequins", rows: [
        ["Personalización de ejército", "Arquetipos nuevos Faolchu's Blade (Skyweavers y Voidweavers como Tropas), The Heroes Path (tercer hueco de HQ, el Great Harlequin pasa a Élite) y Visitors from the webway, más los rasgos Dark, Light y Twilight."],
      ] },
      { label: "Adeptus Custodes", rows: [
        ["Vertus Praetors", "El tamaño mínimo de la unidad es ahora 2."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Bloodletters y Bloodcrushers", "Brass armor ahora da la salvación 3+. Tenía precio pero nunca cambiaba la salvación."],
      ] },
      { label: "Eldar", rows: [
        ["Warp Spider Exarch", "Las Powerblades del Exarch iban a toda la escuadra (5x). Ahora son 1x."],
        ["Distortion", "El tooltip de la regla ahora coincide con el texto de la habilidad: -1 a la penetración de armadura y a las tiradas de herir."],
        ["Hemlock Wraithfighter", "La mitad de los disparos."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Command Squads", "Los Platoon y Company Command Squads pueden cambiar hasta cuatro Lasguns por armas especiales una a una, como dice la hoja, en vez de una opción de todo o nada que daba plasma a cada modelo."],
        ["Penal Legion Squad", "La mejora única por modelo de la escuadra (Lasgun, o Close combat weapon y Las pistol) ahora cuenta a cada modelo: una escuadra de 10 muestra 9x y 1x, no 1x y 2x (GH#336)."],
        ["Tempestus Scions", "Ya se pueden coger Captains, como dice la hoja."],
        ["Fanatism", "Cuesta 5 puntos."],
      ] },
      { label: "Imperial Navy", rows: [
        ["Henchman Warband", "El Henchman Warband de la Navy ahora habla del Rogue Trader y del Rogue Trader Majoris (6 o 12 modelos especialistas), no del Inquisitor Lord."],
      ] },
      { label: "Necrons", rows: [
        ["Triarch Stalker", "El arma Reinforced forelimbs es AT(1), Extra Attack(2) y la mejora solo da WS 3+ (ya no +2 Ataques)."],
        ["Canoptek", "La explosión de los Scarabs es Fuerza 4, AP -1; el Doomstalker tiene un segundo perfil de disparo para el Doomsday blaster."],
      ] },
      { label: "Space Marines", rows: [
        ["1st Company", "El Honor Guard tomado como Troops ahora cuenta para el mínimo de Troops, así que el requisito ya no pide más Troops (R'shar)."],
        ["Intercessor Squad", "Un arma pesada comprada para un Intercessor ahora quita un Bolt rifle del recuento: cinco Intercessors con un Heavy bolter muestran 4 Bolt rifles, no 5 (mattrubin)."],
        ["Watch spear", "Solo para Lieutenants. Dos objetos más en la armería de Salamanders."],
      ] },
      { label: "Tyranids", rows: [
        ["Prime y Von Ryan's", "El Tyranid Prime gana 1 Ataque; Von Ryan's Leaper Brood gana +1 Fuerza y +1 Resistencia y pasa a Ataque rápido."],
      ] },
      { label: "Errores", rows: [
        ["Cambio del Battle-Pilgrym (TeCrisis)", "La opción del Battle-Pilgrym Corpus de los Skitarii de Horus Heresy para cambiar la Voltlock arquebus añadía ocho de cada arma y se quedaba con la arquebus; ahora quita una y añade una Power sword y una Voltlock handgun."],
        ["Escalation", "Fellblade, Spartan y sus versiones Chaos: el Laser destroyer pone Armorbane(1), como dicen la hoja y las Core Rules, no Lance(1)."],
        ["Blood Ravens I.O.U", "El selector del I.O.U mostraba el título del Reaver Lord. Ahora muestra el texto de la hoja y ya no aplica los requisitos \"only for xy\" al objeto que coge."],
        ["Blood Ravens I.O.U", "Los biomorfos de Tyranids ya no se ofrecen: no son armas ni equipo."],
        ["Acceso a la Armería", "La Armería se lee ahora de la entrada de cada modelo en lugar de dos banderas de unidad. Legion of the Damned (solo Sergeant y Ancient) y los botones de Indomitus Crusader y Bike Squad no cambian; los Enginseers ya no pasan la Armería a sus Servitors; Henchman Warband añadida."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f \u00bfEncontraste algo mal? El formulario de reporte de la app funciona \u2014 unidad, engagement, arquetipo y una foto.",
  },
  ru: {
    title: "{v}: Core Rules 1.50, Hastarii, настройка армии Harlequins и переключатель экспериментальных правил",
    intro: "Декабрьские листы применены: Core Rules 1.50 (Сила D, жетон пропуска, любое число Dedicated Transports), новые Hastarii для Mechanicus, настройка армии для Harlequins и переключатель в настройках для экспериментальных правил Custodes и Necrons.",
    install: "",
    sections: [
      { label: "Общее", rows: [
        ["Урон оружия в Skirmish", "Оружие с уроном 3 или выше в датащите отряда или купленное из его собственных опций (Conversion beamer, Mining laser, Demolisher cannon) теперь ошибка в Skirmish, а переключатель «скрыть отряды, недоступные в Skirmish» скрывает 37 отрядов, которые начинают с таким оружием."],
        ["Core Rules 1.50", "Сила D больше не пробивает броню 10 и ниже автоматически (бросок на пробитие 2+ пробивает всегда), жетон пропуска используется вместо активации и не может применяться два хода подряд, а Pinned уменьшает вдвое только движение."],
        ["Dedicated Transports", "Можно брать любое число, если подходящий отряд начинает игру внутри: предел теперь считает каждый отряд, который может сесть, а не только обычную пехоту. В Skirmish по-прежнему 0-1."],
        ["Переключатель экспериментальных правил", "В настройках появилась галочка «Экспериментальные правила», по умолчанию выключена. Когда она включена, армия, у фракции которой есть экспериментальные правила (Custodes: входящая Сила -1; Necrons: Gauss -1 AP, Tesla Sunder), сохраняется и показывается с меткой «Экспериментально», а в печать добавляется блок правил (Rigzar)."],
        ["Листы обновлены", "Custodes 1.10, Eldar 1.15, Dark Eldar 1.11, Necrons 1.16, Mechanicus 1.8, Harlequins 1.6, Imperial Guard, Space Marines, Tyranids, Chaos Space Marines, Knight Households и T'au."],
        ["Переводы", "Около 220 предложений способностей в карточках, остававшихся на английском, теперь есть на немецком, испанском, русском и японском (с машинной помощью, пока без проверки носителями языка)."],
        ["Переводы вики", "Карточки построения в Core Rules, правила армии Orks и несколько заметок об арсенале Space Marines оставались на английском в немецком, испанском, русском и японском; теперь они переведены."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Hastarii", "Добавлены Hastarii Exterminators (Элита, 235 очк.) и Hastarii Fusiliers (Тяжёлая поддержка, 340 очк.)."],
      ] },
      { label: "Harlequins", rows: [
        ["Настройка армии", "Новые архетипы Faolchu's Blade (Skyweavers и Voidweavers как Основа), The Heroes Path (третий слот HQ, Great Harlequin становится Элитой) и Visitors from the webway, а также черты Dark, Light и Twilight."],
      ] },
      { label: "Adeptus Custodes", rows: [
        ["Vertus Praetors", "Минимальный размер отряда теперь 2."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Bloodletters и Bloodcrushers", "Brass armor теперь даёт спасбросок 3+. Она стоила очки, но спасбросок не менялся."],
      ] },
      { label: "Eldar", rows: [
        ["Warp Spider Exarch", "Powerblades Эксарха получал весь отряд (5x). Теперь 1x."],
        ["Distortion", "Подсказка к правилу теперь совпадает с текстом способности: -1 к пробиванию брони и к броскам на ранение."],
        ["Hemlock Wraithfighter", "Вдвое меньше выстрелов."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Command Squads", "Platoon и Company Command Squad могут заменить до четырёх Lasgun на специальное оружие по одному, как в таблице, вместо выбора «всё или ничего», который давал плазмаган каждой модели."],
        ["Penal Legion Squad", "Единственное улучшение на модель (Lasgun или Close combat weapon и Las pistol) теперь учитывается для каждой модели: отряд из 10 показывает 9x и 1x, а не 1x и 2x (GH#336)."],
        ["Tempestus Scions", "Теперь можно брать Captains, как в таблице."],
        ["Fanatism", "Стоит 5 очков."],
      ] },
      { label: "Imperial Navy", rows: [
        ["Henchman Warband", "Henchman Warband флота теперь говорит о Rogue Trader и Rogue Trader Majoris (6 или 12 специалистов), а не об Inquisitor Lord."],
      ] },
      { label: "Necrons", rows: [
        ["Triarch Stalker", "Оружие Reinforced forelimbs — AT(1), Extra Attack(2), а улучшение даёт только WS 3+ (больше не +2 атаки)."],
        ["Canoptek", "Взрыв Scarabs: Сила 4, AP -1; у Doomstalker появился второй профиль стрельбы для Doomsday blaster."],
      ] },
      { label: "Space Marines", rows: [
        ["1st Company", "Honor Guard, взятая как Troops, теперь учитывается в минимуме Troops, и требование больше не просит дополнительных Troops (R'shar)."],
        ["Intercessor Squad", "Купленное тяжёлое оружие для Intercessor теперь убирает один Bolt rifle из счёта: пять Intercessors с одним Heavy bolter показывают 4 Bolt rifle, а не 5 (mattrubin)."],
        ["Watch spear", "Только для Lieutenants. Ещё два предмета в арсенале Salamanders."],
      ] },
      { label: "Tyranids", rows: [
        ["Prime и Von Ryan's", "Tyranid Prime получает 1 Атаку; Von Ryan's Leaper Brood получает +1 Силу и +1 Стойкость и переходит в Fast Attack."],
      ] },
      { label: "Ошибки", rows: [
        ["Обмен у Battle-Pilgrym (TeCrisis)", "Опция Skitarii Battle-Pilgrym Corpus из Horus Heresy заменить Voltlock arquebus добавляла по восемь единиц каждого оружия и оставляла arquebus; теперь она убирает одну и добавляет один Power sword и один Voltlock handgun."],
        ["Escalation", "Fellblade, Spartan и их версии Chaos: Laser destroyer теперь Armorbane(1), как в листе и Core Rules, а не Lance(1)."],
        ["Blood Ravens I.O.U", "Выбор I.O.U показывал заголовок Reaver Lord. Теперь показан текст из таблицы, а требования \"only for xy\" к выбранному предмету больше не применяются."],
        ["Blood Ravens I.O.U", "Биоморфы тиранидов больше не предлагаются: это не оружие и не снаряжение."],
        ["Доступ к арсеналу", "Доступ к арсеналу теперь читается из записи каждой модели, а не из двух флагов юнита. Legion of the Damned (только Sergeant и Ancient) и кнопки Indomitus Crusader и Bike Squad не изменились; Enginseer больше не передаёт арсенал своим Servitor; добавлен Henchman Warband."],
      ] },
    ],
    contrib: "👁️ Нашли ошибку? Форма отчёта об ошибках в приложении работает — отряд, формат боя, архетип и картинка.",
  },
  ja: {
    title: "{v}: Core Rules 1.50、Hastarii、Harlequinの軍隊カスタマイズ、実験的ルールのスイッチ",
    intro: "12月のシートを反映しました。Core Rules 1.50(強さD、スキップトークン、Dedicated Transportsの数制限なし)、Mechanicusの新しいHastarii、Harlequinの軍隊カスタマイズ、CustodesとNecronsの実験的ルールを切り替える設定スイッチです。",
    install: "",
    sections: [
      { label: "全般", rows: [
        ["スカーミッシュの武器ダメージ", "ユニットのデータシート上、または自身のオプションで購入した、ダメージ3以上の武器（Conversion beamer、Mining laser、Demolisher cannon）は、スカーミッシュでエラーになります。「スカーミッシュで使えないユニットを隠す」スイッチは、そうした武器を持って始まる37ユニットを隠します。"],
        ["Core Rules 1.50", "強さDは装甲10以下を自動では貫通しなくなりました(貫通ロール2+は常に貫通)。スキップトークンは起動の代わりに使い、2ターン連続では使えません。Pinnedは移動値だけを半分にします。"],
        ["Dedicated Transports", "対象のユニットが中でゲームを始める限り、何台でも選べます。上限は通常の歩兵だけでなく、搭乗できるすべてのユニットを数えます。Skirmishは0-1のままです。"],
        ["実験的ルールのスイッチ", "設定に「実験的ルール」のチェックボックスが加わりました(初期値はオフ)。オンにすると、実験的ルールを持つ勢力(Custodes:受ける強さ-1、Necrons:Gauss -1 AP、Tesla Sunder)の軍隊に「実験的」タグが付いて保存・表示され、印刷にルール欄が入ります(Rigzar)。"],
        ["シート更新", "Custodes 1.10、Eldar 1.15、Dark Eldar 1.11、Necrons 1.16、Mechanicus 1.8、Harlequins 1.6、Imperial Guard、Space Marines、Tyranids、Chaos Space Marines、Knight Households、T'auを反映しました。"],
        ["翻訳", "英語のままだったデータシートのアビリティ文およそ220件に、ドイツ語・スペイン語・ロシア語・日本語の文が付きました（機械翻訳を併用、ネイティブによる確認はまだです）。"],
        ["Wikiの翻訳", "Core Rulesの隊形カード、Orksの軍ルール、Space Marinesのアーモリーの注記が、ドイツ語・スペイン語・ロシア語・日本語でまだ英語のままでしたが、翻訳されました。"],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Hastarii", "Hastarii Exterminators(エリート、235点)とHastarii Fusiliers(ヘビーサポート、340点)を追加しました。"],
      ] },
      { label: "Harlequins", rows: [
        ["軍隊カスタマイズ", "新しいアーキタイプ Faolchu's Blade(SkyweaversとVoidweaversがトループ)、The Heroes Path(HQ枠が3つ目、Great Harlequinはエリートに)、Visitors from the webway、そして特性 Dark、Light、Twilight。"],
      ] },
      { label: "Adeptus Custodes", rows: [
        ["Vertus Praetors", "最小ユニットサイズが2になりました。"],
      ] },
      { label: "Chaos Daemons", rows: [
        ["BloodlettersとBloodcrushers", "Brass armorが3+セーヴを与えるようになりました。ポイントは加算されていましたが、セーヴは変わっていませんでした。"],
      ] },
      { label: "Eldar", rows: [
        ["Warp Spider Exarch", "エクサークのPowerbladesが部隊全体（5x）に付いていました。1xになりました。"],
        ["Distortion", "ルールのツールチップが能力の文章と一致しました：装甲貫通とウーンドロールに-1。"],
        ["Hemlock Wraithfighter", "射撃回数が半分になりました。"],
      ] },
      { label: "Imperial Guard", rows: [
        ["Command Squads", "Platoon・Company Command Squadは、シートどおり、最大4丁のLasgunを特殊武器へ1丁ずつ交換できます。全モデルにプラズマガンが付く「全部か無か」の選択ではなくなりました。"],
        ["Penal Legion Squad", "分隊の「1モデルにつき1つ」のアップグレード（LasgunまたはClose combat weaponとLas pistol）が全モデルに数えられるようになりました。10人の分隊は1xと2xではなく9xと1xと表示されます (GH#336)。"],
        ["Tempestus Scions", "シートどおり Captain を選べるようになりました。"],
        ["Fanatism", "コストは5点です。"],
      ] },
      { label: "Imperial Navy", rows: [
        ["Henchman Warband", "海軍のHenchman Warbandの記述が、Inquisitor LordではなくRogue TraderとRogue Trader Majoris（専門モデル6体または12体）になりました。"],
      ] },
      { label: "Necrons", rows: [
        ["Triarch Stalker", "Reinforced forelimbs は AT(1), Extra Attack(2) になり、アップグレードは WS 3+ のみ（+2 アタックは廃止）。"],
        ["Canoptek", "Scarabsの爆発は強さ4、AP -1。Doomstalkerに、Doomsday blasterの2つ目の射撃プロファイルが加わりました。"],
      ] },
      { label: "Space Marines", rows: [
        ["1st Company", "TroopsとしてHonor Guardを選ぶと、Troopsの最低数に数えられるようになり、追加のTroopsを求められなくなりました (R'shar)。"],
        ["Intercessor Squad", "Intercessorに重火器を買うと、Bolt rifleの数が1つ減るようになりました。Heavy bolterを1つ買った5人のIntercessorsはBolt rifle 4丁と表示されます (mattrubin)。"],
        ["Watch spear", "Lieutenant専用になりました。Salamanders武器庫にアイテムが2つ加わりました。"],
      ] },
      { label: "Tyranids", rows: [
        ["PrimeとVon Ryan's", "Tyranid Primeは攻撃回数+1。Von Ryan's Leaper Broodは強さ+1、耐久+1でFast Attackに移動しました。"],
      ] },
      { label: "不具合", rows: [
        ["Battle-Pilgrymの交換 (TeCrisis)", "Horus HeresyのSkitarii Battle-Pilgrym CorpusでVoltlock arquebusを交換するオプションは、各武器を8つずつ追加してarquebusを残していました。今はarquebusを1つ外し、Power swordとVoltlock handgunを1つずつ追加します。"],
        ["Escalation", "Fellblade、Spartanとそのカオス版:Laser destroyerはLance(1)ではなく、シートとCore Rulesどおり Armorbane(1) です。"],
        ["Blood Ravens I.O.U", "I.O.U の選択画面に Reaver Lord の見出しが出ていました。シートの文言を表示し、取得したアイテムに「only for xy」の条件を適用しないようにしました。"],
        ["Blood Ravens I.O.U", "ティラニッドのバイオモーフは対象外になりました（武器・装備ではないため）。"],
        ["アーモリーの利用権", "アーモリーの利用権は、2つのユニットフラグではなく各モデルの項目から読み取るようになりました。Legion of the Damned（Sergeant と Ancient のみ）、Indomitus Crusader と Bike Squad のボタンは変わりません。Enginseer は Servitor にアーモリーを引き継がなくなり、Henchman Warband を追加。"],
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
