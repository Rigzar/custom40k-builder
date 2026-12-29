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

const ANNOUNCEMENT_KEY = 'c40k_announcement_v199f_dismissed';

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
    title: "{v}: folders for your armies and invitations to private events",
    intro: "Sort, search and filter your saved armies, invite friends to a private event with a link, and see Dreadnoughts ride in their Drop Pods.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["My armies", "Put saved armies in folders, search them, filter by faction and sort by date, name, points or faction. The folders are the same on phone and computer."],
        ["Private events", "The organiser has an invitation link to send. Whoever opens it asks to join and the organiser approves. Private and public can be changed later."],
        ["Dedicated Transports", "Each transport takes who its datasheet names: Dreadnoughts in a Drop Pod, Helbrutes in a Dreadclaw, Deff Dreads in a Kan, Wraithguard in a Wave Serpent, Aberrants in a Goliath Truck. One that nobody can ride in is now an error."],
        ["Armour", "Items that ask for an armour look at what the model really wears. Two armours the sheet does not let you combine, or two T'au battlesuits, on one model are now an error."],
        ["Equipment of a unit", "The equipment line names only who is in the unit, on the card, in print and in the Tabletop export: Cryptek, Foetid Virion, Exarchs, Klaivex, Spanna, Bike Squads and more."],
        ["Events and leagues", "Any account can create one and runs only its own. Organisers can open registration at any moment, and can take a wrong list off a player."],
        ["Names", "Foul Infusion (Foetid Virion), Twin lascannons (both Land Raiders) and the Desolation Sergeant are spelled right."],
        ["Weapon counts (Birdy)", "What a model starts with, plus its options, plus the Armory, minus what it swapped. Every weapon option was checked."],
        ["Squad leaders in the Armory", "They can improve the weapons they really carry, not the squad's."],
        ["Your saved lists", "Items that improve a weapon have to be bought again choosing the weapon, and items the sheet closes with a \"-\" can no longer be bought. The army check tells you."],
        ["Armory prices", "Each unit pays the price its sheet prints for it: characters, Crypteks, Greater Daemons, the HQ slot..."],
        ["Weapons", "The card shows the weapons you bought, and only those."],
        ["Units that take no slot", "Read from each datasheet: one free copy per HQ selection, with no box to tick."],
        ["Upgraded models (GH#362)", "A model upgraded to a psyker can buy the items for psykers only."],
        ["Rule texts and tables", "They use the words of the sheets, in five languages, and tables no screen showed are in the app, the print and the wiki."],
        ["Wiki", "It follows the app again, with Core Rules 1.51."],
      ] },
      { label: "Bugs", rows: [
        ["Prints, battle view and Tabletop export", "They no longer repeat an ability of a weapon, as in \"Sunder(1), Sunder(1)\"; only the better value shows."],
        ["New army, same codex", "After \"Clear\" the app took the new list for Chaos Space Marines; it now keeps your codex."],
        ["Prints and Tabletop export", "They no longer show upgrades you did not select."],
        ["Items that lower a characteristic", "The -1 Toughness of Grot Mega armor and Thrill Seeker and the -1 Initiative of the Mukaali show in the profile."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Palatine, Canoness (GH#361)", "They show their own 6+ ward save, not the 5+ they give to others."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Ascended Daemon Prince", "He counts as having all four Marks: psychic powers, the four Mark Armouries and their disciplines."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Foetid Virion specialists", "Each one has only his own weapons and rules; three of them have BS 5+ and SV 5+, as on the sheet."],
        ["Foetid Virion, Chosen", "One free Foetid Virion per HQ selection (it was five); more Chosen than the free ones can use a slot."],
      ] },
      { label: "Space Marines", rows: [
        ["Gravis armor (GH#364)", "A character in Gravis armor can buy the Auto boltstorm gauntlet again. The Chain fist needs Terminator armour, as the sheet says."],
        ["Deathwing Knights", "The Knight Master's Flail or Relic blade is only on his row."],
        ["Sons of Mars, Purity above All (GH#362)", "The squad counts as having its Techmarine or Apothecary, and the card explains what he does."],
      ] },
      { label: "Grey Knights", rows: [
        ["Soul imprint, Augurium scrolls, Deimos masterwork", "They did nothing; now they ask for the weapon and improve it."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Platoon Command Squad", "A Lieutenant with a weapon from the Armory no longer gets the squad's power sword or power fist too."],
        ["Commissar", "One free copy per HQ selection (it was one per Infantry unit)."],
      ] },
      { label: "Inquisition", rows: [
        ["Massive Orbital Strike", "Back as a Lord of War in Epic battles."],
      ] },
      { label: "Eldar", rows: [
        ["Armorbane", "Written Armorbane(1) or Armorbane(2) on every datasheet, without the plus. Also on the Lynx and the Vampire."],
        ["Burning heat", "This Exarch power gives ranged weapons a cumulative Sunder(1): a weapon that has it already goes to Sunder(2)."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "Extra Dread klaws add up to 3 and 4."],
      ] },
      { label: "T'au Empire", rows: [
        ["Kroot Farstalkers", "Rifles on the Kroot, Ripping fangs on the Hounds."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Pennant of Ascension (GH#363)", "The Acolyte Iconward can buy it, for 15 points."],
        ["Atalan Jackals", "The Heavy stubber is only on the Wolfquads; only the Jackals take Demolition charges."],
      ] },
      { label: "Necrons", rows: [
        ["Cryptek specialists", "Shown as one model under their own name, also with a weapon from the Armory."],
        ["Crypteks", "They can buy from their Dynasty's Armory."],
      ] },
      { label: "Adeptus Custodes, Leagues of Votann", rows: [
        ["Sagittarum Custodians, Ironkin Steeljacks", "They stay Troops with the Tharanatoi and Einhyr Guard archetypes."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Found something wrong? The in-app bug report form works \u2014 unit, engagement, archetype and a picture.",
  },
  de: {
    title: "{v}: Ordner für deine Armeen und Einladungen zu privaten Events",
    intro: "Sortiere, durchsuche und filtere deine gespeicherten Armeen, lade Freunde per Link zu einem privaten Event ein und lass Dreadnoughts in ihren Drop Pods mitfahren.",
    install: "",
    sections: [
      { label: "Allgemein", rows: [
        ["Meine Armeen", "Lege gespeicherte Armeen in Ordner, durchsuche sie, filtere nach Fraktion und sortiere nach Datum, Name, Punkten oder Fraktion. Die Ordner sind auf Handy und Computer dieselben."],
        ["Private Events", "Der Organisator hat einen Einladungslink zum Verschicken. Wer ihn öffnet, fragt an, und der Organisator bestätigt. Privat und öffentlich lassen sich später ändern."],
        ["Dedizierte Transporter", "Jeder Transporter nimmt mit, wen sein Datenblatt nennt: Dreadnoughts im Drop Pod, Helbrutes im Dreadclaw, Deff Dreads im Kan, Wraithguard im Wave Serpent, Aberrants im Goliath Truck. Einer, in dem niemand mitfahren kann, ist jetzt ein Fehler."],
        ["Rüstung", "Gegenstände, die eine Rüstung verlangen, prüfen, was das Modell wirklich trägt. Zwei laut Tabelle nicht kombinierbare Rüstungen oder zwei T'au-Battlesuits an einem Modell sind jetzt ein Fehler."],
        ["Ausrüstung einer Einheit", "Die Ausrüstungszeile nennt nur, wer in der Einheit ist, auf der Karte, im Druck und im Tabletop-Export: Cryptek, Foetid Virion, Exarchen, Klaivex, Spanna, Bike Squads und mehr."],
        ["Events und Ligen", "Jedes Konto kann welche erstellen und leitet nur die eigenen. Organisatoren können die Anmeldung jederzeit öffnen und einem Spieler eine falsche Liste entfernen."],
        ["Namen", "Foul Infusion (Foetid Virion), Twin lascannons (beide Land Raider) und der Desolation Sergeant sind richtig geschrieben."],
        ["Waffenzahlen (Birdy)", "Startausrüstung plus Optionen plus Armory minus Getauschtes. Jede Waffenoption wurde geprüft."],
        ["Truppanführer in der Armory", "Sie können die Waffen verbessern, die sie wirklich tragen, nicht die des Trupps."],
        ["Deine gespeicherten Listen", "Gegenstände, die eine Waffe verbessern, musst du neu kaufen und dabei die Waffe wählen; was die Tabelle mit \"-\" sperrt, ist nicht mehr käuflich. Die Armeeprüfung sagt es dir."],
        ["Armory-Preise", "Jede Einheit zahlt den Preis, den ihre Tabelle für sie nennt: Charaktere, Crypteks, Greater Daemons, HQ-Slot..."],
        ["Waffen", "Die Karte zeigt die Waffen, die du gekauft hast, und nur die."],
        ["Einheiten ohne Slot", "Kommt aus jedem Datenblatt: ein freies Exemplar pro HQ-Auswahl, ohne Häkchen."],
        ["Aufgewertete Modelle (GH#362)", "Ein zum Psioniker aufgewertetes Modell kann die Gegenstände nur für Psioniker kaufen."],
        ["Regeltexte und Tabellen", "Sie nutzen die Worte der Tabellen, in fünf Sprachen; bisher fehlende Tabellen stehen in App, Ausdruck und Wiki."],
        ["Wiki", "Folgt wieder der App, mit Core Rules 1.51."],
      ] },
      { label: "Fehler", rows: [
        ["Ausdruck, Kampfansicht und Tabletop-Export", "Wiederholen keine Fähigkeit einer Waffe mehr, wie \"Sunder(1), Sunder(1)\"; nur der bessere Wert erscheint."],
        ["Neue Armee, gleicher Codex", "Nach \"Leeren\" hielt die App die neue Liste für Chaos Space Marines; jetzt bleibt dein Codex."],
        ["Ausdruck und Tabletop-Export", "Zeigen keine Aufwertungen mehr, die du nicht gewählt hast."],
        ["Gegenstände, die einen Wert senken", "-1 Toughness von Grot Mega armor und Thrill Seeker und -1 Initiative des Mukaali stehen im Profil."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Palatine, Canoness (GH#361)", "Zeigen ihren eigenen 6+ Ward Save, nicht den 5+, den sie anderen geben."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Ascended Daemon Prince", "Zählt, als hätte er alle vier Marks: Psikräfte, die vier Mark-Armorys und ihre Disziplinen."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Spezialisten des Foetid Virion", "Jeder hat nur seine eigenen Waffen und Regeln; drei von ihnen haben BS 5+ und SV 5+, wie in der Tabelle."],
        ["Foetid Virion, Chosen", "Ein freier Foetid Virion pro HQ-Auswahl (vorher fünf); weitere Chosen können einen Slot nutzen."],
      ] },
      { label: "Space Marines", rows: [
        ["Gravis armor (GH#364)", "Ein Charakter in Gravis armor kann den Auto boltstorm gauntlet wieder kaufen. Die Chain fist braucht Terminatorrüstung, wie es in der Tabelle steht."],
        ["Deathwing Knights", "Flail oder Relic blade des Knight Master stehen nur in seiner Zeile."],
        ["Sons of Mars, Purity above All (GH#362)", "Der Trupp zählt als Trupp mit Techmarine oder Apothecary, und die Karte erklärt, was er tut."],
      ] },
      { label: "Grey Knights", rows: [
        ["Soul imprint, Augurium scrolls, Deimos masterwork", "Hatten keine Wirkung; jetzt fragen sie nach der Waffe und verbessern sie."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Platoon Command Squad", "Ein Lieutenant mit einer Waffe aus der Armory erhält nicht mehr zusätzlich Power sword oder Power fist des Trupps."],
        ["Commissar", "Ein freies Exemplar pro HQ-Auswahl (vorher eins pro Infantry-Einheit)."],
      ] },
      { label: "Inquisition", rows: [
        ["Massive Orbital Strike", "Wieder da als Lord of War in Epic-Schlachten."],
      ] },
      { label: "Eldar", rows: [
        ["Armorbane", "Steht auf jedem Datenblatt als Armorbane(1) oder Armorbane(2), ohne das Plus. Auch bei Lynx und Vampire."],
        ["Burning heat", "Diese Exarch-Kraft gibt Fernkampfwaffen ein kumulatives Sunder(1): Eine Waffe, die es schon hat, kommt auf Sunder(2)."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "Weitere Dread klaws ergeben 3 und 4."],
      ] },
      { label: "T'au Empire", rows: [
        ["Kroot Farstalkers", "Gewehre bei den Kroot, Ripping fangs bei den Hounds."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Pennant of Ascension (GH#363)", "Der Acolyte Iconward kann es für 15 Punkte kaufen."],
        ["Atalan Jackals", "Der Heavy stubber gehört nur den Wolfquads; nur die Jackals nehmen Demolition charges."],
      ] },
      { label: "Necrons", rows: [
        ["Cryptek-Spezialisten", "Erscheinen als ein Modell mit eigenem Namen, auch mit einer Waffe aus der Armory."],
        ["Crypteks", "Können aus der Armory ihrer Dynasty kaufen."],
      ] },
      { label: "Adeptus Custodes, Leagues of Votann", rows: [
        ["Sagittarum Custodians, Ironkin Steeljacks", "Bleiben mit den Archetypen Tharanatoi und Einhyr Guard Troops."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Etwas gefunden, das nicht stimmt? Das Fehlerformular in der App funktioniert \u2014 Einheit, Engagement, Archetyp und ein Bild.",
  },
  es: {
    title: "{v}: carpetas para tus ejércitos e invitaciones a eventos privados",
    intro: "Ordena, busca y filtra tus ejércitos guardados, invita a tus amigos a un evento privado con un enlace y lleva a tus Dreadnoughts en Drop Pod.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Mis ejércitos", "Pon tus ejércitos guardados en carpetas, búscalos, filtra por facción y ordena por fecha, nombre, puntos o facción. Las carpetas son las mismas en el móvil y en el ordenador."],
        ["Eventos privados", "El organizador tiene un enlace de invitación para mandar. Quien lo abre pide entrar y el organizador lo aprueba. Se puede cambiar entre privado y público más tarde."],
        ["Transportes dedicados", "Cada transporte lleva a quien nombra su ficha: Dreadnoughts en Drop Pod, Helbrutes en Dreadclaw, Deff Dreads en Kan, Wraithguard en Wave Serpent, Aberrants en Goliath Truck. Uno en el que no puede ir nadie es ahora un error."],
        ["Armadura", "Los objetos que piden una armadura miran la que el modelo lleva de verdad. Dos armaduras que la hoja no deja combinar, o dos battlesuits de T'au, en un modelo son ahora un error."],
        ["Equipo de una unidad", "La línea de equipo nombra solo a quien está en la unidad, en la ficha, al imprimir y al exportar a Tabletop: Cryptek, Foetid Virion, Exarcas, Klaivex, Spanna, Bike Squads y más."],
        ["Eventos y ligas", "Cualquier cuenta puede crear uno y solo maneja los suyos. El organizador puede abrir la inscripción cuando quiera y quitarle a un jugador una lista equivocada."],
        ["Nombres", "Foul Infusion (Foetid Virion), Twin lascannons (los dos Land Raider) y el Desolation Sergeant están bien escritos."],
        ["Número de armas (Birdy)", "Lo que lleva el modelo de inicio, más sus opciones, más la Armería, menos lo que cambió. Se probaron todas las opciones de armas."],
        ["Líderes de escuadra en la Armería", "Pueden mejorar las armas que de verdad llevan, no las de la escuadra."],
        ["Tus listas guardadas", "Los objetos que mejoran un arma hay que comprarlos otra vez eligiendo el arma, y lo que la hoja cierra con \"-\" ya no se puede comprar. La validación te avisa."],
        ["Precios de la Armería", "Cada unidad paga el precio que su hoja le pone: personajes, Crypteks, Greater Daemons, hueco de HQ..."],
        ["Armas", "La ficha muestra las armas que has comprado, y solo esas."],
        ["Unidades que no ocupan hueco", "Se lee de cada ficha: una copia gratis por cada HQ, sin marcar ninguna casilla."],
        ["Modelos mejorados (GH#362)", "Un modelo mejorado a psíquico puede comprar los objetos solo para psíquicos."],
        ["Textos y tablas de reglas", "Usan las palabras de las hojas, en cinco idiomas, y las tablas que no salían en ninguna pantalla están en la app, la impresión y la wiki."],
        ["Wiki", "Vuelve a ir al día con la app, con las Core Rules 1.51."],
      ] },
      { label: "Errores", rows: [
        ["Impresión, modo batalla y exportación a Tabletop", "Ya no repiten una habilidad de un arma, como \"Sunder(1), Sunder(1)\"; solo sale el mejor valor."],
        ["Ejército nuevo, mismo códex", "Al vaciar la lista, la app la tomaba por Chaos Space Marines; ahora mantiene tu códex."],
        ["Impresión y exportación a Tabletop", "Ya no muestran mejoras que no has elegido."],
        ["Objetos que bajan un atributo", "El -1 de Resistencia de Grot Mega armor y Thrill Seeker y el -1 de Iniciativa del Mukaali salen en el perfil."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Palatine, Canoness (GH#361)", "Muestran su propia salvación 6+, no la de 5+ que dan a otros."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Ascended Daemon Prince", "Cuenta como que tiene las cuatro Marcas: poderes psíquicos, las cuatro armerías y sus disciplinas."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Especialistas del Foetid Virion", "Cada uno tiene solo sus armas y reglas; tres de ellos tienen BS 5+ y SV 5+, como en la hoja."],
        ["Foetid Virion, Chosen", "Un Foetid Virion gratis por cada HQ (eran cinco); los Chosen de más pueden ocupar un hueco."],
      ] },
      { label: "Space Marines", rows: [
        ["Gravis armor (GH#364)", "Un personaje con Gravis armor puede volver a comprar el Auto boltstorm gauntlet. El Chain fist necesita armadura Terminator, como dice la hoja."],
        ["Deathwing Knights", "El Flail o la Relic blade del Knight Master salen solo en su fila."],
        ["Sons of Mars, Purity above All (GH#362)", "La escuadra cuenta como que tiene su Techmarine o Apothecary, y la ficha explica qué hace."],
      ] },
      { label: "Grey Knights", rows: [
        ["Soul imprint, Augurium scrolls, Deimos masterwork", "No hacían nada; ahora preguntan por el arma y la mejoran."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Platoon Command Squad", "Un Lieutenant con un arma de la Armería ya no recibe además la power sword o el power fist de la escuadra."],
        ["Commissar", "Una copia gratis por cada HQ (era una por unidad de Infantry)."],
      ] },
      { label: "Inquisition", rows: [
        ["Massive Orbital Strike", "Vuelve como Lord of War en batallas Epic."],
      ] },
      { label: "Eldar", rows: [
        ["Armorbane", "Se escribe Armorbane(1) o Armorbane(2) en todas las fichas, sin el signo más. También en el Lynx y el Vampire."],
        ["Burning heat", "Este poder de Exarch da a las armas a distancia un Sunder(1) acumulativo: un arma que ya lo tiene pasa a Sunder(2)."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "Las Dread klaws extra suman 3 y 4."],
      ] },
      { label: "T'au Empire", rows: [
        ["Kroot Farstalkers", "Rifles en los Kroot, Ripping fangs en los Hounds."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Pennant of Ascension (GH#363)", "El Acolyte Iconward puede comprarlo por 15 puntos."],
        ["Atalan Jackals", "El Heavy stubber es solo de los Wolfquads; solo los Jackals llevan Demolition charges."],
      ] },
      { label: "Necrons", rows: [
        ["Especialistas Cryptek", "Salen como un solo modelo con su propio nombre, también con un arma de la Armería."],
        ["Crypteks", "Pueden comprar en la Armería de su Dinastía."],
      ] },
      { label: "Adeptus Custodes, Leagues of Votann", rows: [
        ["Sagittarum Custodians, Ironkin Steeljacks", "Siguen siendo Troops con los arquetipos Tharanatoi y Einhyr Guard."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f \u00bfEncontraste algo mal? El formulario de reporte de la app funciona \u2014 unidad, engagement, arquetipo y una foto.",
  },
  ru: {
    title: "{v}: папки для армий и приглашения на закрытые события",
    intro: "Сортируйте, ищите и фильтруйте сохранённые армии, приглашайте друзей на закрытое событие по ссылке и сажайте Dreadnought в Drop Pod.",
    install: "",
    sections: [
      { label: "Общее", rows: [
        ["Мои армии", "Раскладывайте сохранённые армии по папкам, ищите, фильтруйте по фракции и сортируйте по дате, названию, очкам или фракции. Папки одни и те же на телефоне и на компьютере."],
        ["Закрытые события", "У организатора есть ссылка-приглашение. Открывший её просит участия, а организатор одобряет. Событие можно позже сделать закрытым или открытым."],
        ["Выделенный транспорт", "Каждый транспорт берёт тех, кого называет его даташит: Dreadnought в Drop Pod, Helbrute в Dreadclaw, Deff Dread в Kan, Wraithguard в Wave Serpent, Aberrants в Goliath Truck. Транспорт, в котором некому ехать, теперь ошибка."],
        ["Броня", "Предметы, которым нужна броня, смотрят, что на модели на самом деле. Две брони, которые таблица не разрешает сочетать, или два боескафандра T'au на одной модели теперь ошибка."],
        ["Снаряжение отряда", "Строка снаряжения называет только тех, кто есть в отряде: на карточке, в печати и в экспорте для Tabletop. Это Cryptek, Foetid Virion, экзархи, Klaivex, Spanna, Bike Squad и другие."],
        ["События и лиги", "Создать их может любая учётная запись, и управляет она только своими. Организатор может открыть регистрацию в любой момент и убрать у игрока неверный список."],
        ["Названия", "Foul Infusion (Foetid Virion), Twin lascannons (оба Land Raider) и Desolation Sergeant записаны правильно."],
        ["Количество оружия (Birdy)", "Стартовое снаряжение плюс опции плюс Armory минус обменянное. Проверена каждая опция оружия."],
        ["Командиры отрядов в Armory", "Могут улучшать оружие, которое действительно носят, а не оружие отряда."],
        ["Ваши сохранённые списки", "Предметы, улучшающие оружие, нужно купить заново, выбрав оружие, а то, что лист закрывает знаком \"-\", купить больше нельзя. Проверка армии подскажет."],
        ["Цены Armory", "Каждый отряд платит цену, указанную для него в листе: персонажи, Crypteks, Greater Daemons, слот HQ..."],
        ["Оружие", "Карточка показывает купленное оружие, и только его."],
        ["Отряды без слота", "Берётся из каждого листа: одна бесплатная копия за каждый выбор HQ, без галочек."],
        ["Улучшенные модели (GH#362)", "Модель, улучшенная до псайкера, может покупать предметы только для псайкеров."],
        ["Тексты и таблицы правил", "Используют слова самих листов на пяти языках; таблицы, которых нигде не было, есть в приложении, распечатке и вики."],
        ["Вики", "Снова обновляется вместе с приложением, с Core Rules 1.51."],
      ] },
      { label: "Ошибки", rows: [
        ["Распечатка, режим битвы и экспорт в Tabletop", "Больше не повторяют способность оружия, как \"Sunder(1), Sunder(1)\"; показано только лучшее значение."],
        ["Новая армия, тот же кодекс", "После очистки приложение считало новый список Chaos Space Marines; теперь кодекс сохраняется."],
        ["Распечатка и экспорт в Tabletop", "Больше не показывают улучшения, которые вы не выбирали."],
        ["Предметы, снижающие характеристику", "-1 Toughness у Grot Mega armor и Thrill Seeker и -1 Initiative у Mukaali видны в профиле."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Palatine, Canoness (GH#361)", "Показывают собственный спасбросок 6+, а не 5+, который дают другим."],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Ascended Daemon Prince", "Считается имеющим все четыре Метки: психосилы, четыре Armory Меток и их дисциплины."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Специалисты Foetid Virion", "У каждого только своё оружие и правила; у троих BS 5+ и SV 5+, как в листе."],
        ["Foetid Virion, Chosen", "Один бесплатный Foetid Virion за выбор HQ (было пять); лишние Chosen могут занять слот."],
      ] },
      { label: "Space Marines", rows: [
        ["Gravis armor (GH#364)", "Персонаж в Gravis armor снова может купить Auto boltstorm gauntlet. Для Chain fist нужна терминаторская броня, как сказано в таблице."],
        ["Deathwing Knights", "Flail или Relic blade у Knight Master показаны только в его строке."],
        ["Sons of Mars, Purity above All (GH#362)", "Отряд считается имеющим Techmarine или Apothecary, а карточка объясняет, что он делает."],
      ] },
      { label: "Grey Knights", rows: [
        ["Soul imprint, Augurium scrolls, Deimos masterwork", "Ничего не делали; теперь просят выбрать оружие и улучшают его."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Platoon Command Squad", "Lieutenant с оружием из Armory больше не получает вдобавок power sword или power fist отряда."],
        ["Commissar", "Одна бесплатная копия за выбор HQ (было по одной на отряд Infantry)."],
      ] },
      { label: "Inquisition", rows: [
        ["Massive Orbital Strike", "Вернулся как Lord of War в битвах Epic."],
      ] },
      { label: "Eldar", rows: [
        ["Armorbane", "Во всех листах данных записан как Armorbane(1) или Armorbane(2), без плюса. Также у Lynx и Vampire."],
        ["Burning heat", "Эта сила экзарха даёт дальнобойному оружию кумулятивный Sunder(1): оружие, у которого он уже есть, получает Sunder(2)."],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "Дополнительные Dread klaws дают 3 и 4."],
      ] },
      { label: "T'au Empire", rows: [
        ["Kroot Farstalkers", "Винтовки у Kroot, Ripping fangs у Hounds."],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Pennant of Ascension (GH#363)", "Acolyte Iconward может купить его за 15 очков."],
        ["Atalan Jackals", "Heavy stubber только у Wolfquads; Demolition charges берут только Jackals."],
      ] },
      { label: "Necrons", rows: [
        ["Специалисты Cryptek", "Показаны одной моделью под своим именем, даже с оружием из Armory."],
        ["Crypteks", "Могут покупать в Armory своей Династии."],
      ] },
      { label: "Adeptus Custodes, Leagues of Votann", rows: [
        ["Sagittarum Custodians, Ironkin Steeljacks", "Остаются Troops с архетипами Tharanatoi и Einhyr Guard."],
      ] },
    ],
    contrib: "👁️ Нашли ошибку? Форма отчёта об ошибках в приложении работает — отряд, формат боя, архетип и картинка.",
  },
  ja: {
    title: "{v}: アーミーのフォルダーと非公開イベントへの招待",
    intro: "保存したアーミーを並べ替え、検索、絞り込みでき、非公開イベントにはリンクで友人を招待でき、DreadnoughtはDrop Podに乗れるようになりました。",
    install: "",
    sections: [
      { label: "全般", rows: [
        ["自分のアーミー", "保存したアーミーをフォルダーに分け、検索し、勢力で絞り込み、日付、名前、ポイント、勢力で並べ替えられます。フォルダーはスマートフォンでもパソコンでも同じです。"],
        ["非公開イベント", "主催者は招待リンクを送れます。開いた人が参加を申請し、主催者が承認します。非公開と公開は後から変更できます。"],
        ["専用輸送車両", "各車両のデータシートに書かれたユニットが乗れます。DreadnoughtはDrop Pod、HelbruteはDreadclaw、Deff DreadはKan、WraithguardはWave Serpent、AberrantsはGoliath Truckです。誰も乗れない車両はエラーになります。"],
        ["アーマー", "アーマーを条件とするアイテムは、モデルが実際に着ているものを見ます。シートで併用できないアーマー2つや、T'auのバトルスーツ2つを1体に付けるとエラーになります。"],
        ["ユニットの装備", "装備欄は、カード、印刷、Tabletop出力のすべてで、ユニットにいるモデルだけを表示します（Cryptek、Foetid Virion、Exarch、Klaivex、Spanna、Bike Squadなど）。"],
        ["イベントとリーグ", "どのアカウントでも作成でき、管理できるのは自分のものだけです。主催者はいつでも登録受付を開き、プレイヤーの間違ったリストを外せます。"],
        ["名称", "Foul Infusion（Foetid Virion）、Twin lascannons（両方のLand Raider）、Desolation Sergeantの表記を修正しました。"],
        ["武器の数 (Birdy)", "初期装備+オプション+アーマリー−交換した分。すべての武器オプションを確認しました。"],
        ["アーマリーでの分隊リーダー", "分隊の武器ではなく、本人が実際に持つ武器を強化できます。"],
        ["保存済みのリスト", "武器を強化するアイテムは、武器を選んで買い直す必要があります。シートで「-」になっているものは購入できなくなりました。アーミーチェックが知らせます。"],
        ["アーマリーのポイント", "各ユニットは、シートに書かれた自分用のポイントを支払います（キャラクター、Cryptek、Greater Daemon、HQ枠など）。"],
        ["武器", "カードには、購入した武器だけが表示されます。"],
        ["枠を使わないユニット", "各データシートから読み取ります。HQ選択1つにつき1ユニットが無料枠になり、チェックは不要です。"],
        ["アップグレードしたモデル (GH#362)", "サイカーになったモデルは、サイカー専用アイテムを購入できます。"],
        ["ルール文と表", "シートの文章を5言語で表示します。これまで表示されなかった表も、アプリ、印刷、Wikiに載りました。"],
        ["Wiki", "再びアプリと同じ内容になり、Core Rules 1.51に対応しました。"],
      ] },
      { label: "不具合", rows: [
        ["印刷、バトル表示、Tabletopへの書き出し", "「Sunder(1), Sunder(1)」のように武器の能力が重複しなくなり、良いほうの値だけが表示されます。"],
        ["同じコデックスで新しい軍", "リストを消去すると新しいリストがChaos Space Marines扱いになっていました。現在はコデックスが維持されます。"],
        ["印刷とTabletop出力", "選んでいないアップグレードは表示されなくなりました。"],
        ["能力値を下げるアイテム", "Grot Mega armorとThrill SeekerのToughness -1、MukaaliのInitiative -1がプロフィールに反映されます。"],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Palatine、Canoness (GH#361)", "他のユニットに与える5+ではなく、自分自身の6+ウォードセーブが表示されます。"],
      ] },
      { label: "Chaos Daemons", rows: [
        ["Ascended Daemon Prince", "4つのMarkすべてを持つものとして扱われ、サイキックパワー、4つのMarkアーマリー、その系統を使えます。"],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Foetid Virion のスペシャリスト", "各自の武器とルールだけを持ちます。うち3種はシートどおり BS 5+、SV 5+ です。"],
        ["Foetid Virion、Chosen", "無料のFoetid VirionはHQ選択1つにつき1ユニットです（以前は5）。無料枠を超えたChosenは枠を使って編成できます。"],
      ] },
      { label: "Space Marines", rows: [
        ["Gravis armor（GH#364）", "Gravis armorのキャラクターが、Auto boltstorm gauntletを再び購入できます。Chain fistには、シートのとおりTerminatorアーマーが必要です。"],
        ["Deathwing Knights", "Knight Master の Flail や Relic blade は本人の行だけに表示されます。"],
        ["Sons of Mars、Purity above All (GH#362)", "部隊にTechmarineまたはApothecaryがいるものとして扱われ、その効果がカードに表示されます。"],
      ] },
      { label: "Grey Knights", rows: [
        ["Soul imprint、Augurium scrolls、Deimos masterwork", "効果がありませんでしたが、武器を選んで強化できるようになりました。"],
      ] },
      { label: "Imperial Guard", rows: [
        ["Platoon Command Squad", "アーマリーで武器を買った Lieutenant に、分隊の power sword や power fist が付かなくなりました。"],
        ["Commissar", "無料枠はHQ選択1つにつき1ユニットです（以前はInfantryユニットごと）。"],
      ] },
      { label: "Inquisition", rows: [
        ["Massive Orbital Strike", "EpicバトルのLord of Warとして復活しました。"],
      ] },
      { label: "Eldar", rows: [
        ["Armorbane", "すべてのデータシートでプラスなしのArmorbane(1)またはArmorbane(2)と表記されます。LynxとVampireも同じです。"],
        ["Burning heat", "このExarchパワーは射撃武器に累積するSunder(1)を与えます。すでに持つ武器はSunder(2)になります。"],
      ] },
      { label: "Orks", rows: [
        ["Deff Dreads", "追加の Dread klaw は3本、4本と増えます。"],
      ] },
      { label: "T'au Empire", rows: [
        ["Kroot Farstalkers", "ライフルは Kroot に、Ripping fangs は Hound に表示されます。"],
      ] },
      { label: "Genestealer Cults", rows: [
        ["Pennant of Ascension (GH#363)", "Acolyte Iconwardが15ポイントで購入できます。"],
        ["Atalan Jackals", "Heavy stubber は Wolfquad だけ、Demolition charge は Jackal だけが持てます。"],
      ] },
      { label: "Necrons", rows: [
        ["Cryptek のスペシャリスト", "アーマリーの武器を持っていても、自分の名前の1体として表示されます。"],
        ["Cryptek", "自分のDynastyのアーマリーから購入できます。"],
      ] },
      { label: "Adeptus Custodes, Leagues of Votann", rows: [
        ["Sagittarum Custodians、Ironkin Steeljacks", "TharanatoiとEinhyr GuardのアーキタイプでもTroopsのままです。"],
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
  const toggleFolded = () => setFolded(f => { const n = !f; try { if (n) localStorage.removeItem('c40k_announcement_open'); else localStorage.setItem('c40k_announcement_open', ANNOUNCEMENT_KEY); } catch { /* private window */ } return n; });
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
