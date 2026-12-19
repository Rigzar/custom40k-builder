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

const ANNOUNCEMENT_KEY = 'c40k_announcement_v196d_dismissed';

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
    title: "{v}: Eldar, Imperial Guard, Necrons and Space Marines sheets, and Core Rules 1.50 text changes",
    intro: "The new sheets are in (Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7, plus Orks, Tyranids and Leagues of Votann), the Core Rules 1.50 text changed in three places, and the Mounted Pistoleers swap is fixed.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Vehicle squadrons", "A veteran ability on a squadron of vehicles is bought once for the whole squadron and costs every vehicle in it (a Doomstalker pair now pays 12, not 6)."],
        ["Skirmish point limits", "The \"hide units not legal in Skirmish\" switch now also hides an HQ over 150 points and any other unit outside Troops over 300 (Wraithseer, Yncarne, Daemon Prince...), the same rule the validator already applied."],
        ["Skirmish second AOP", "A slot whose every unit is barred in Skirmish now counts as filled when working out whether a second AOP opens, as the Missions say (Genestealer Cults, whose only Heavy Support is barred by its armour)."],
        ["Core Rules 1.50", "Advance no longer repeats the 1\" distance from enemy models, vehicles (friendly or enemy) must be bypassed when moving, and the Leadership test of Suppressive Fire is taken after all of the unit's ranged attacks are resolved."],
        ["Sheets updated", "Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7 (Neuro disruptor price), Leagues of Votann 1.9, Orks 1.9 and Tyranids 1.15, plus the Venerable upgrade and the Dreadnought keyword on the Grey Knights and Chaos Space Marines Dreadnoughts."],
      ] },
      { label: "Eldar", rows: [
        ["Swooping Hawks", "Haywire grenades now have AT(2). A Hawk costs 38 and an Exarch 62, and the unit gets the Grenade pack ability."],
        ["Sheet 1.17", "Children of Prophecy charges 5 points per character, and Armorbane is written without the plus on Wasps, Hornets, Falcon and Fire Prism."],
        ["Hungering blade", "Adds its Extra Attack(4) to the weapon's own Extra Attack instead of replacing it (Biting blade 3 becomes 7, Mirrorswords and Powerblades 2 become 6)."],
        ["Webway strike", "Webway strike can now be taken by any unit."],
        ["Wraithblades and Wraithlord", "The Wraithblades' Ghostaxe and Ghostswords have no range, and the Wraithlord's Bright lance is Armorbane(2)."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Demolition charges", "Profiles and prices follow sheet 1.8."],
        ["Second AOP in Skirmish", "Filling the first AOP now opens the second one even though the Goliath Rockgrinder, your only Heavy Support, is barred in Skirmish."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Officer", "The six units that give orders carry the Officer keyword, and the Macharius cross, Personal vox and Seasoned officer now say Only for Officer units."],
        ["Tempestus Scions", "Can be taken in Skirmish."],
      ] },
      { label: "Inquisition", rows: [
        ["Henchman Warband", "The card no longer lists ten Las pistols (Inquisition and Imperial Navy): the datasheet carried twelve identical duplicate weapon rows, one per specialist."],
      ] },
      { label: "Knight Households", rows: [
        ["Mounted Pistoleers", "When every model swaps both Hot-shot las pistols, the pistol no longer stays on the datasheet."],
      ] },
      { label: "Leagues of Votann", rows: [
        ["Frontier Momentum", "Wording updated to match the sheet."],
      ] },
      { label: "Necrons", rows: [
        ["Destroyer Cult", "Can take the Hexmark Destroyer."],
        ["Canoptek", "The Reanimator and the Doomstalker gain Move through cover, and the Doomstalker costs 242 points."],
        ["Triarch Stalker", "Its Twin heavy gauss cannon is AT(3) and Gauss."],
        ["Tachyon arrow", "Strength D instead of 10."],
      ] },
      { label: "Orks", rows: [
        ["More Dakka! on several models", "Two Mekboyz who each bought More Dakka! for their Tellyport blasta get Heavy 3 on each, not Heavy 5 on both."],
        ["Character units", "The unit type of the Boss, Big Mek, Dok, Head Honcho, Weirdboy, Mekboyz, Painboyz and Banna Wava reads \"Character, Infantry\"; the Gretchins' and Snotlings' text says Characters cannot join them."],
      ] },
      { label: "Space Marines", rows: [
        ["Ironclad Dreadnought", "Hunter-killer missiles are two per model and the weapon profile shows on the card."],
        ["Centurion Assault Squad", "New Elites unit (309 points)."],
        ["Venerable and March of the Ancients", "Dreadnoughts can take the Venerable upgrade. Under March of the Ancients it costs 8 and is no longer unique."],
        ["Techmarine", "A second Servo arm for +20 points."],
        ["Cursed Founding", "The trait has the new text of sheet 1.21, and its five improvements are applied to your units."],
        ["Reiver Marines", "Gain Hunter and lose Precision insertion."],
      ] },
      { label: "Tyranids", rows: [
        ["Harpy", "No longer lists a Spore Mine cysts weapon."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Found something wrong? The in-app bug report form works \u2014 unit, engagement, archetype and a picture.",
  },
  de: {
    title: "{v}: Datenblätter von Eldar, Imperial Guard, Necrons und Space Marines und Textänderungen der Core Rules 1.50",
    intro: "Die neuen Datenblätter sind eingearbeitet (Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7 sowie Orks, Tyranids und Leagues of Votann), der Text der Core Rules 1.50 wurde an drei Stellen angepasst, und der Waffentausch der Mounted Pistoleers ist behoben.",
    install: "",
    sections: [
      { label: "Allgemein", rows: [
        ["Fahrzeugstaffeln", "Eine Veteranenfähigkeit für eine Fahrzeugstaffel wird einmal für die ganze Staffel gekauft und kostet jedes Fahrzeug darin (ein Doomstalker-Paar zahlt jetzt 12, nicht 6)."],
        ["Skirmish-Punktgrenzen", "Der Schalter \"In Skirmish nicht erlaubte Einheiten ausblenden\" blendet jetzt auch ein HQ über 150 Punkten und jede andere Einheit außerhalb von Troops über 300 aus (Wraithseer, Yncarne, Daemon Prince ...), nach derselben Regel, die der Prüfer schon anwandte."],
        ["Skirmish: zweiter AOP", "Ein Slot, dessen Einheiten in Skirmish alle gesperrt sind, gilt jetzt als gefüllt, wenn geprüft wird, ob ein zweiter AOP sich öffnet, wie es die Missions sagen (Genestealer Cults, deren einzige Heavy Support durch ihre Panzerung gesperrt ist)."],
        ["Core Rules 1.50", "Advance wiederholt den Abstand von 1\" zu gegnerischen Modellen nicht mehr, Fahrzeuge (eigene wie gegnerische) müssen beim Bewegen umgangen werden, und der Ld-Test von Suppressive Fire wird abgelegt, nachdem alle Fernkampfangriffe der Einheit abgehandelt sind."],
        ["Blätter aktualisiert", "Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7 (Preis des Neuro disruptor), Leagues of Votann 1.9, Orks 1.9 und Tyranids 1.15, dazu das Upgrade Venerable und das Schlüsselwort Dreadnought bei den Dreadnoughts der Grey Knights und der Chaos Space Marines."],
      ] },
      { label: "Eldar", rows: [
        ["Swooping Hawks", "Haywire-Granaten haben jetzt AT(2). Ein Hawk kostet 38 und ein Exarch 62, und die Einheit erhält die Fähigkeit Grenade pack."],
        ["Blatt 1.17", "Children of Prophecy kostet 5 Punkte pro Charakter, und Armorbane steht bei Wasps, Hornets, Falcon und Fire Prism ohne Plus."],
        ["Hungering blade", "Addiert sein Extra Attack(4) zum Extra Attack der Waffe, statt es zu ersetzen (Biting blade 3 wird 7, Mirrorswords und Powerblades 2 werden 6)."],
        ["Webway strike", "Webway strike kann jetzt von jeder Einheit genommen werden."],
        ["Wraithblades und Wraithlord", "Ghostaxe und Ghostswords der Wraithblades haben keine Reichweite, und die Bright lance des Wraithlord hat Armorbane(2)."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Demolition charges", "Profile und Preise folgen jetzt dem Blatt 1.8."],
        ["Zweiter AOP in Skirmish", "Ist der erste AOP gefüllt, öffnet sich jetzt der zweite, obwohl der Goliath Rockgrinder, eure einzige Heavy Support, in Skirmish gesperrt ist."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Officer", "Die sechs Einheiten, die Befehle geben, tragen das Schlüsselwort Officer, und Macharius cross, Personal vox und Seasoned officer gelten nur für Officer-Einheiten."],
        ["Tempestus Scions", "Können in Skirmish gewählt werden."],
      ] },
      { label: "Inquisition", rows: [
        ["Henchman Warband", "Die Karte listet nicht mehr zehn Las pistols auf (Inquisition und Imperial Navy): Das Datenblatt enthielt zwölf identische doppelte Waffenzeilen, eine pro Spezialist."],
      ] },
      { label: "Knight Households", rows: [
        ["Mounted Pistoleers", "Tauschen alle Modelle beide Hot-shot las pistols, bleibt die Pistole nicht mehr auf dem Datenblatt stehen."],
      ] },
      { label: "Leagues of Votann", rows: [
        ["Frontier Momentum", "Wortlaut an das Datenblatt angepasst."],
      ] },
      { label: "Necrons", rows: [
        ["Destroyer Cult", "Kann den Hexmark Destroyer wählen."],
        ["Canoptek", "Reanimator und Doomstalker erhalten Move through cover, und der Doomstalker kostet 242 Punkte."],
        ["Triarch Stalker", "Seine Twin heavy gauss cannon hat AT(3) und Gauss."],
        ["Tachyon arrow", "Stärke D statt 10."],
      ] },
      { label: "Orks", rows: [
        ["More Dakka! bei mehreren Modellen", "Zwei Mekboyz, die jeweils More Dakka! für ihre Tellyport blasta gekauft haben, erhalten Heavy 3 pro Waffe, nicht Heavy 5 auf beiden."],
        ["Charaktereinheiten", "Der Einheitentyp von Boss, Big Mek, Dok, Head Honcho, Weirdboy, Mekboyz, Painboyz und Banna Wava lautet \"Character, Infantry\"; der Text der Gretchins und Snotlings sagt, dass Charaktere sich ihnen nicht anschließen können."],
      ] },
      { label: "Space Marines", rows: [
        ["Ironclad Dreadnought", "Hunter-killer-Raketen gibt es zwei pro Modell, und das Waffenprofil erscheint auf der Karte."],
        ["Centurion Assault Squad", "Neue Elites-Einheit (309 Punkte)."],
        ["Venerable und March of the Ancients", "Dreadnoughts können das Upgrade Venerable nehmen. Unter March of the Ancients kostet es 8 und ist nicht mehr einzigartig."],
        ["Techmarine", "Ein zweiter Servo arm für +20 Punkte."],
        ["Cursed Founding", "Die Armeeeigenschaft hat den neuen Text des Blatts 1.21, und ihre fünf Verbesserungen werden auf eure Einheiten angewendet."],
        ["Reiver Marines", "Erhalten Hunter und verlieren Precision insertion."],
      ] },
      { label: "Tyranids", rows: [
        ["Harpy", "Führt keine Waffe Spore Mine cysts mehr auf."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Etwas gefunden, das nicht stimmt? Das Fehlerformular in der App funktioniert \u2014 Einheit, Engagement, Archetyp und ein Bild.",
  },
  es: {
    title: "{v}: hojas de Eldar, Imperial Guard, Necrons y Space Marines, y cambios de texto en las Core Rules 1.50",
    intro: "Entran las hojas nuevas (Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7, además de Orks, Tyranids y Leagues of Votann), el texto de las Core Rules 1.50 cambia en tres sitios y se arregla el cambio de armas de los Mounted Pistoleers.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Escuadrones de vehículos", "Una habilidad de veterano en un escuadrón de vehículos se compra una vez para todo el escuadrón y cuesta por cada vehículo (una pareja de Doomstalker ahora paga 12, no 6)."],
        ["Límites de puntos en Skirmish", "El interruptor \"ocultar unidades no legales en Skirmish\" ahora también oculta un HQ de más de 150 puntos y cualquier otra unidad fuera de Troops de más de 300 (Wraithseer, Yncarne, Daemon Prince...), con la misma regla que ya aplicaba el validador."],
        ["Segundo AOP en Skirmish", "Un slot cuyas unidades están todas prohibidas en Skirmish ahora cuenta como lleno al decidir si se abre un segundo AOP, como dicen las Missions (Genestealer Cults, cuyo único Heavy Support está prohibido por su blindaje)."],
        ["Core Rules 1.50", "Advance ya no repite la distancia de 1\" a los modelos enemigos, los vehículos (amigos o enemigos) deben rodearse al mover, y la prueba de Ld de Suppressive Fire se hace después de resolver todos los ataques a distancia de la unidad."],
        ["Hojas actualizadas", "Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7 (precio del Neuro disruptor), Leagues of Votann 1.9, Orks 1.9 y Tyranids 1.15, más la mejora Venerable y la palabra clave Dreadnought en los Dreadnoughts de los Grey Knights y los Chaos Space Marines."],
      ] },
      { label: "Eldar", rows: [
        ["Swooping Hawks", "Las granadas Haywire ahora tienen AT(2). Un Hawk cuesta 38 y un Exarch 62, y la unidad gana la habilidad Grenade pack."],
        ["Hoja 1.17", "Children of Prophecy cobra 5 puntos por personaje, y Armorbane se escribe sin el más en Wasps, Hornets, Falcon y Fire Prism."],
        ["Hungering blade", "Suma su Extra Attack(4) al Extra Attack del arma en lugar de reemplazarlo (Biting blade pasa de 3 a 7, Mirrorswords y Powerblades de 2 a 6)."],
        ["Webway strike", "Webway strike ahora puede tomarlo cualquier unidad."],
        ["Wraithblades y Wraithlord", "El Ghostaxe y las Ghostswords de los Wraithblades no tienen alcance, y la Bright lance del Wraithlord es Armorbane(2)."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Demolition charges", "Perfiles y precios siguen la hoja 1.8."],
        ["Segundo AOP en Skirmish", "Llenar el primer AOP ahora abre el segundo aunque el Goliath Rockgrinder, tu único Heavy Support, esté prohibido en Skirmish."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Officer", "Las seis unidades que dan órdenes llevan la palabra clave Officer, y la Macharius cross, el Personal vox y el Seasoned officer ahora son solo para unidades Officer."],
        ["Tempestus Scions", "Se pueden elegir en Skirmish."],
      ] },
      { label: "Inquisition", rows: [
        ["Henchman Warband", "La carta ya no lista diez Las pistols (Inquisición e Imperial Navy): la ficha traía doce filas de arma idénticas repetidas, una por especialista."],
      ] },
      { label: "Knight Households", rows: [
        ["Mounted Pistoleers", "Cuando todos los modelos cambian ambas Hot-shot las pistols, la pistola ya no se queda en la hoja de la unidad."],
      ] },
      { label: "Leagues of Votann", rows: [
        ["Frontier Momentum", "Texto ajustado a la hoja."],
      ] },
      { label: "Necrons", rows: [
        ["Destroyer Cult", "Puede llevar el Hexmark Destroyer."],
        ["Canoptek", "El Reanimator y el Doomstalker ganan Move through cover, y el Doomstalker cuesta 242 puntos."],
        ["Triarch Stalker", "Su Twin heavy gauss cannon es AT(3) y Gauss."],
        ["Tachyon arrow", "Fuerza D en lugar de 10."],
      ] },
      { label: "Orks", rows: [
        ["More Dakka! en varios modelos", "Dos Mekboyz que compran cada uno More Dakka! para su Tellyport blasta tienen Heavy 3 en cada una, no Heavy 5 en las dos."],
        ["Unidades Character", "El tipo de unidad del Boss, Big Mek, Dok, Head Honcho, Weirdboy, Mekboyz, Painboyz y Banna Wava dice \"Character, Infantry\"; el texto de los Gretchins y Snotlings dice que los Characters no pueden unirse a ellos."],
      ] },
      { label: "Space Marines", rows: [
        ["Ironclad Dreadnought", "Los misiles Hunter-killer son dos por modelo y el perfil del arma aparece en la ficha."],
        ["Centurion Assault Squad", "Nueva unidad de Elites (309 puntos)."],
        ["Venerable y March of the Ancients", "Los Dreadnoughts pueden tomar la mejora Venerable. Con March of the Ancients cuesta 8 y ya no es única."],
        ["Techmarine", "Un segundo Servo arm por +20 puntos."],
        ["Cursed Founding", "El rasgo tiene el texto nuevo de la hoja 1.21, y sus cinco mejoras se aplican a tus unidades."],
        ["Reiver Marines", "Ganan Hunter y pierden Precision insertion."],
      ] },
      { label: "Tyranids", rows: [
        ["Harpy", "Ya no lista un arma Spore Mine cysts."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f \u00bfEncontraste algo mal? El formulario de reporte de la app funciona \u2014 unidad, engagement, arquetipo y una foto.",
  },
  ru: {
    title: "{v}: листы Eldar, Imperial Guard, Necrons и Space Marines и правки текста Core Rules 1.50",
    intro: "Новые листы внесены (Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7, а также Orks, Tyranids и Leagues of Votann), текст Core Rules 1.50 изменён в трёх местах, а обмен оружия у Mounted Pistoleers исправлен.",
    install: "",
    sections: [
      { label: "Общее", rows: [
        ["Отряды техники", "Способность ветеранов для отряда техники покупается один раз на весь отряд и оплачивается за каждую машину (пара Doomstalker теперь платит 12, а не 6)."],
        ["Лимиты очков в Skirmish", "Переключатель «скрыть отряды, недоступные в Skirmish» теперь скрывает и HQ дороже 150 очков, и любой другой отряд вне Troops дороже 300 (Wraithseer, Yncarne, Daemon Prince...) — по тому же правилу, которое уже применял валидатор."],
        ["Второй AOP в Skirmish", "Слот, все отряды которого запрещены в Skirmish, теперь считается заполненным при проверке открытия второго AOP, как сказано в Missions (Genestealer Cults, чей единственный Heavy Support запрещён из-за брони)."],
        ["Core Rules 1.50", "Advance больше не повторяет дистанцию 1\" до вражеских моделей, технику (свою и вражескую) нужно обходить при движении, а проверка Ld от Suppressive Fire проходит после того, как разрешены все дальние атаки отряда."],
        ["Листы обновлены", "Eldar 1.16, Imperial Guard 1.18, Necrons 1.20, Space Marines 1.21, Genestealer Cults 1.8, Harlequins 1.7 (цена Neuro disruptor), Leagues of Votann 1.9, Orks 1.9 и Tyranids 1.15, а также улучшение Venerable и ключевое слово Dreadnought у Дредноутов Grey Knights и Chaos Space Marines."],
      ] },
      { label: "Eldar", rows: [
        ["Swooping Hawks", "Гранаты Haywire теперь имеют AT(2). Hawk стоит 38, Exarch 62, а отряд получает способность Grenade pack."],
        ["Таблица 1.17", "Children of Prophecy берёт 5 очков за персонажа, а Armorbane у Wasps, Hornets, Falcon и Fire Prism пишется без плюса."],
        ["Hungering blade", "Прибавляет свой Extra Attack(4) к Extra Attack оружия, а не заменяет его (Biting blade 3 становится 7, Mirrorswords и Powerblades 2 становятся 6)."],
        ["Webway strike", "Webway strike теперь может взять любой отряд."],
        ["Wraithblades и Wraithlord", "У Ghostaxe и Ghostswords Wraithblades нет дальности, а Bright lance Wraithlord имеет Armorbane(2)."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Demolition charges", "Профили и цены теперь по таблице 1.8."],
        ["Второй AOP в Skirmish", "Заполнение первого AOP теперь открывает второй, хотя Goliath Rockgrinder, ваш единственный Heavy Support, запрещён в Skirmish."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Officer", "Шесть отрядов, отдающих приказы, получили ключевое слово Officer, а Macharius cross, Personal vox и Seasoned officer теперь только для отрядов Officer."],
        ["Tempestus Scions", "Можно брать в Skirmish."],
      ] },
      { label: "Inquisition", rows: [
        ["Henchman Warband", "Карточка больше не перечисляет десять Las pistol (Inquisition и Imperial Navy): в датащите было двенадцать одинаковых дублирующих строк оружия, по одной на специалиста."],
      ] },
      { label: "Knight Households", rows: [
        ["Mounted Pistoleers", "Когда все модели меняют обе Hot-shot las pistols, пистолет больше не остаётся в листе отряда."],
      ] },
      { label: "Leagues of Votann", rows: [
        ["Frontier Momentum", "Формулировка приведена в соответствие с листом."],
      ] },
      { label: "Necrons", rows: [
        ["Destroyer Cult", "Может взять Hexmark Destroyer."],
        ["Canoptek", "Reanimator и Doomstalker получают Move through cover, а Doomstalker стоит 242 очка."],
        ["Triarch Stalker", "Его Twin heavy gauss cannon имеет AT(3) и Gauss."],
        ["Tachyon arrow", "Сила D вместо 10."],
      ] },
      { label: "Orks", rows: [
        ["More Dakka! у нескольких моделей", "Два Mekboyz, каждый из которых купил More Dakka! для своей Tellyport blasta, получают Heavy 3 на каждой, а не Heavy 5 на обеих."],
        ["Персонажи", "Тип отряда у Boss, Big Mek, Dok, Head Honcho, Weirdboy, Mekboyz, Painboyz и Banna Wava теперь «Character, Infantry»; в тексте Gretchins и Snotlings сказано, что персонажи не могут к ним присоединяться."],
      ] },
      { label: "Space Marines", rows: [
        ["Ironclad Dreadnought", "Ракеты Hunter-killer берутся по две на модель, а профиль оружия виден на карточке."],
        ["Centurion Assault Squad", "Новый отряд Elites (309 очков)."],
        ["Venerable и March of the Ancients", "Дредноуты могут взять улучшение Venerable. При March of the Ancients оно стоит 8 и больше не уникально."],
        ["Techmarine", "Второй Servo arm за +20 очков."],
        ["Cursed Founding", "У черты новый текст из таблицы 1.21, и её пять улучшений применяются к вашим отрядам."],
        ["Reiver Marines", "Получают Hunter и теряют Precision insertion."],
      ] },
      { label: "Tyranids", rows: [
        ["Harpy", "Больше не имеет оружия Spore Mine cysts."],
      ] },
    ],
    contrib: "👁️ Нашли ошибку? Форма отчёта об ошибках в приложении работает — отряд, формат боя, архетип и картинка.",
  },
  ja: {
    title: "{v}: Eldar・Imperial Guard・Necrons・Space Marinesのシートと、Core Rules 1.50の文面修正",
    intro: "新しいシート(Eldar 1.16、Imperial Guard 1.18、Necrons 1.20、Space Marines 1.21、Genestealer Cults 1.8、Harlequins 1.7、およびOrks、Tyranids、Leagues of Votann)を反映し、Core Rules 1.50の文面を3か所直し、Mounted Pistoleersの武器交換を修正しました。",
    install: "",
    sections: [
      { label: "全般", rows: [
        ["車両部隊", "車両部隊のベテラン能力は部隊全体で1回購入し、部隊内の全車両分のコストがかかります（Doomstalker 2両は6ではなく12ポイント）。"],
        ["スカーミッシュのポイント上限", "「スカーミッシュで使えないユニットを隠す」スイッチは、150ポイントを超えるHQと、Troops以外で300ポイントを超えるユニット（Wraithseer、Yncarne、Daemon Prince など）も隠すようになりました。検証がすでに使っていた規則と同じです。"],
        ["スカーミッシュの2つ目のAOP", "全ユニットがスカーミッシュで禁止されているスロットは、2つ目のAOPが開くかの判定で埋まっているものとして数えます（Missionsのとおり。唯一のHeavy Supportが装甲で禁止されるGenestealer Cults）。"],
        ["Core Rules 1.50", "Advanceは敵モデルから1\"離れる距離を繰り返さなくなり、車両(味方も敵も)は移動時に迂回する必要があり、Suppressive FireのLdテストは部隊のすべての遠距離攻撃が解決された後に行います。"],
        ["シート更新", "Eldar 1.16、Imperial Guard 1.18、Necrons 1.20、Space Marines 1.21、Genestealer Cults 1.8、Harlequins 1.7（Neuro disruptorの価格）、Leagues of Votann 1.9、Orks 1.9、Tyranids 1.15。あわせて、Grey KnightsとChaos Space MarinesのDreadnoughtにVenerable強化とDreadnoughtキーワードを追加。"],
      ] },
      { label: "Eldar", rows: [
        ["Swooping Hawks", "Haywireグレネードが AT(2) になりました。Hawkは38、Exarchは62ポイントで、部隊は Grenade pack 能力を得ます。"],
        ["シート1.17", "Children of Prophecy はキャラクター1体につき5ポイントになり、Wasps、Hornets、Falcon、Fire Prism の Armorbane はプラス記号なしで表記されます。"],
        ["Hungering blade", "武器自身のExtra Attackを置き換えず、Extra Attack(4)を加算します（Biting bladeは3から7、MirrorswordsとPowerbladesは2から6）。"],
        ["Webway strike", "Webway strikeを任意のユニットが選べるようになりました。"],
        ["WraithbladesとWraithlord", "WraithbladesのGhostaxeとGhostswordsには射程がなく、WraithlordのBright lanceはArmorbane(2)です。"],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Demolition charges", "プロファイルと価格をシート1.8に合わせました。"],
        ["スカーミッシュの2つ目のAOP", "唯一のHeavy SupportであるGoliath Rockgrinderがスカーミッシュで禁止されていても、最初のAOPを埋めれば2つ目が開くようになりました。"],
      ] },
      { label: "Imperial Guard", rows: [
        ["Officer", "命令を出す6ユニットにOfficerキーワードを追加し、Macharius cross、Personal vox、Seasoned officerはOfficerユニット専用になりました。"],
        ["Tempestus Scions", "Skirmishで選べます。"],
      ] },
      { label: "Inquisition", rows: [
        ["Henchman Warband", "カードに Las pistol が10丁並ばなくなりました（InquisitionとImperial Navy）。データシートに、専門家ごとに同じ武器行が12行重複していました。"],
      ] },
      { label: "Knight Households", rows: [
        ["Mounted Pistoleers", "全モデルが両方のHot-shot las pistolを交換すると、そのピストルがデータシートに残らなくなりました。"],
      ] },
      { label: "Leagues of Votann", rows: [
        ["Frontier Momentum", "文面をシートに合わせました。"],
      ] },
      { label: "Necrons", rows: [
        ["Destroyer Cult", "Hexmark Destroyerを選べます。"],
        ["Canoptek", "ReanimatorとDoomstalkerがMove through coverを得て、Doomstalkerは242ポイントです。"],
        ["Triarch Stalker", "Twin heavy gauss cannonはAT(3)とGaussです。"],
        ["Tachyon arrow", "強さは10ではなくDです。"],
      ] },
      { label: "Orks", rows: [
        ["複数モデルのMore Dakka!", "各自Tellyport blastaにMore Dakka!を買った2体のMekboyzは、両方がHeavy 5ではなく、それぞれHeavy 3になります。"],
        ["Characterユニット", "Boss、Big Mek、Dok、Head Honcho、Weirdboy、Mekboyz、Painboyz、Banna Wavaのユニットタイプは「Character, Infantry」になり、GretchinsとSnotlingsの文面はCharacterが加われないと書かれています。"],
      ] },
      { label: "Space Marines", rows: [
        ["Ironclad Dreadnought", "Hunter-killerミサイルは1モデルにつき2発で、武器プロファイルがカードに表示されます。"],
        ["Centurion Assault Squad", "新しいElitesユニット（309ポイント）。"],
        ["VenerableとMarch of the Ancients", "DreadnoughtがVenerable強化を選べます。March of the Ancientsでは8ポイントで、ユニークではなくなりました。"],
        ["Techmarine", "2つ目のServo armを+20ポイントで追加。"],
        ["Cursed Founding", "特性がシート1.21の新しいテキストになり、5つの強化がユニットに適用されます。"],
        ["Reiver Marines", "Hunterを得て、Precision insertionを失います。"],
      ] },
      { label: "Tyranids", rows: [
        ["Harpy", "Spore Mine cystsの武器は載らなくなりました。"],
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
