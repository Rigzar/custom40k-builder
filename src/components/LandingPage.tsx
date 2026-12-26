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

const ANNOUNCEMENT_KEY = 'c40k_announcement_v198e_dismissed';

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
    title: "{v}: what you buy goes on the models you paid for",
    intro: "One Armory copy improves one model, and army rules, Traits, archetypes and Legacies follow the text of their sheets.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Armory in squads", "One copy of an item improves one model (Chosen, Nobz, Crisis Teams, Tyranid broods and about a hundred more). Saved lists keep their points; press \"all\" next to the item to buy it for the whole squad."],
        ["Sergeants and champions", "What a squad's leader buys shows on his own row only."],
        ["Index rules", "The army rules of every codex were compared with the app, and the printed list shows them complete."],
        ["Archetypes and Traits", "Each one asks for what its sheet says and reaches the units it names, so a saved list may show a new error."],
        ["Changing Legacy", "A relic you already bought stays on the unit and the army check now marks it in red; nothing is deleted."],
        ["Texts", "Cards show the sheet's own sentences, and about 210 that were still in English are translated."],
        ["Allied detachments", "Their cards show their own Army Traits, deployment upgrades, Kabal, Coven or Cult and officer orders, and the print and battle view add their rules and powers."],
        ["Army Traits", "Each one reaches the units and weapons its text names, and only they pay. Dreadnoughts and other Walkers now have, and pay for, the Traits for \"creature models and Walkers\"."],
        ["Archetypes", "Everything their text asks for is checked, so a saved list may show a new error (Artillery Company, The Swift Blade, Krumpa Kompany, Destroyer Cult, The Heroes Path...)."],
        ["Items that improve one weapon (GH#356)", "Master-crafted weapon and similar items ask which weapon they go on, in every codex."],
        ["Older iPhones and iPads", "The page opens again on iOS versions before 16.4."],
        ["Weapon swaps", "A \"can swap\" option counts only the models that carry that weapon, in the price, the profiles and the army check. A saved list that went over the limit may now show an error."],
        ["Items that improve a weapon", "Their effect is read from the item's own text, so it lands on the weapon it names."],
        ["If something breaks", "Only that unit's card shows the error. \"Send report\" sends it with your list, without its name or your account; the report is public on GitHub."],
        ["Battle view", "An opened section of psychic powers, prayers or pacts no longer closes on its own."],
        ["Ward saves with a condition", "\"Ward(5+) against ranged attacks\" or \"in melee\" stays as text instead of showing as the normal ward save (Corsairs, Storm Guardians, Exorcists, T'au Shield Drones...)."],
        ["Weapon abilities", "A missing comma in a sheet no longer hides the second ability: Hekaton Land Fortress AT(4), Y'vahra Sunder(1)."],
        ["Army check in your language", "About forty messages that were always in English are now translated."],
        ["Army limits", "The free-slot sentences of the Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood and Voidmaster are read from the sheet itself."],
        ["Options that need a Mark", "A weapon marked \"(Nurgle only)\" now says it is only available with that Mark, instead of the opposite."],
      ] },
      { label: "Necrons", rows: [
        ["Catacomb Command Barge", "Listed under HQ, and it needs an Overlord (a Lord with the upgrade)."],
      ] },
      { label: "Orks", rows: [
        ["Tellyporta", "A squadron pays for it once per vehicle."],
        ["Upgrades", "'Eavy armor (Cybork Slashas) and 'Eavy plates (Mekboy Junka) now change the profile."],
        ["Big Mek Dakkarig", "It needs a Big Mek in the army."],
      ] },
      { label: "Eldar", rows: [
        ["Exarchs (GH#354)", "An Exarch who swaps his weapon keeps his own row in the weapon table."],
        ["Storm Guardians", "\"All remaining Guardians can swap\" works together with flamers and fusion guns, and you pay only for the models that swap."],
        ["Warlocks", "The free Elite slot (one for every 500 points of game size) is given without ticking a box."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Conscript Infantry Platoon (GH#357)", "The army check asks for its Platoon Command Squad."],
        ["Upgrades", "Carapace Armor, Flak Armor and the Sentinel chainsaw now change the profile."],
        ["Traitor Guard", "One Mark picker instead of two."],
      ] },
      { label: "Space Marines", rows: [
        ["Legion of the Damned (GH#358, GH#359, GH#360)", "Its Armory and Vehicle equipment open on the Space Marines' items, also as an ally."],
        ["Bike Squad", "Its Bolt pistol, grenades and Twin boltgun are back on the card."],
        ["Path of Damnation", "It sells its Daemon weapon and asks for exactly one in the army."],
        ["Legion of the Damned as an ally (GH#353)", "Its units no longer give an army error."],
        ["Legion of the Damned", "Only one unit per army, as the sheet says."],
        ["Kill Team Veterans", "The Infernus heavy bolter has Combi."],
        ["Sheet 1.22", "Assault Squad: Flamer, Plasma pistol and Eviscerator options. Dreadnought: Dreadfire flamer."],
        ["Apparitions (GH#346)", "The Warded it gives now shows a 6+ ward save, or improves the one the unit already has."],
      ] },
      { label: "Knight Households", rows: [
        ["Freeblade", "It asks for one Scion and one Knight."],
        ["Freeblade as an ally (GH#344)", "It is no longer reported as missing Troops and its Knight is accepted."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Shield of Faith (GH#355)", "The unit card shows its 6+ ward save."],
        ["Holy promethium (GH#351)", "The Immolator's Twin heavy flamer gets +1 Strength and Suppression(3); the tank's own Strength no longer changes."],
        ["The Holy Trinity (GH#347)", "Its three traits apply to every unit and are fixed by the Legacy. Not available in Skirmish, as the author confirmed."],
        ["Rites of Fire (GH#348)", "The longer range now shows on the weapon profiles."],
        ["Dogmata (GH#349)", "Shows her 6+ ward save; the 5+ only holds near an objective."],
        ["Geminae Superia (GH#350)", "They no longer pay points for army traits."],
        ["Arco-flagellants", "One unit for each Missionary or Preacher no longer takes an Elite slot, like the Crusaders."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Cult archetypes", "Chaos Daemons units are limited per slot, as the Index says."],
        ["All is Dust, Plaguehost", "Inferno weapons and Warpflamers have their own profile and price; Plaguehost exchanges Frag for Blight grenades."],
        ["Armory", "A model can carry only one plague; the second is blocked with the reason."],
        ["Abaddon's Chosen", "Four HQs with four different Marks; the fifth is free."],
      ] },
      { label: "Grey Knights, Genestealer Cults", rows: [
        ["Legacy powers", "The power a Legacy gives to all psykers is on the card and is no longer a discipline to pick. If you had picked one, choose the discipline again."],
      ] },
      { label: "Dark Eldar", rows: [
        ["Ynnari", "The archetype opens the Ynnari Armory of the Eldar codex."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Overloaded systems", "It was paid for and did nothing; arc weapons now gain AT(1)."],
      ] },
      { label: "T'au Empire", rows: [
        ["Support Turrets", "The army check asks for the unit their sheet names."],
        ["Commander", "Giving a relic to one of his weapons no longer breaks the card."],
        ["Overdrive Power Systems (Bork'an)", "It was paid for and did nothing; ranged weapons now gain +1 Strength."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Found something wrong? The in-app bug report form works \u2014 unit, engagement, archetype and a picture.",
  },
  de: {
    title: "{v}: Gekauftes bekommen die Modelle, für die du bezahlt hast",
    intro: "Ein Gegenstand aus der Armory verbessert ein Modell; Armeeregeln, Traits, Archetypen und Legacies folgen dem Text ihrer Sheets.",
    install: "",
    sections: [
      { label: "Allgemein", rows: [
        ["Armory in Trupps", "Ein Exemplar verbessert ein Modell (Chosen, Nobz, Crisis Teams, Tyraniden-Rotten und rund hundert weitere). Gespeicherte Listen behalten ihre Punkte; \"alle\" neben dem Gegenstand kauft ihn für den ganzen Trupp."],
        ["Sergeants und Champions", "Was der Anführer eines Trupps kauft, steht nur in seiner eigenen Zeile."],
        ["Index-Regeln", "Die Armeeregeln jedes Codex wurden mit der App verglichen; der Ausdruck zeigt sie vollständig."],
        ["Archetypen und Traits", "Jeder verlangt, was sein Sheet sagt, und gilt für die Einheiten, die er nennt; eine gespeicherte Liste kann daher einen neuen Fehler zeigen."],
        ["Legacy wechseln", "Ein schon gekauftes Relikt bleibt bei der Einheit und wird in der Armeeprüfung rot markiert; nichts wird gelöscht."],
        ["Texte", "Karten zeigen die Sätze des Sheets; rund 210, die noch auf Englisch waren, sind übersetzt."],
        ["Verbündete Abteilungen", "Ihre Karten zeigen eigene Army Traits, Aufstellungs-Upgrades, Kabal, Coven oder Cult und Offiziersbefehle; Ausdruck und Schlachtansicht enthalten ihre Regeln und Kräfte."],
        ["Army Traits", "Jeder gilt für die Einheiten und Waffen, die sein Text nennt, und nur diese zahlen. Dreadnoughts und andere Walker haben und bezahlen jetzt die Traits für \"creature models and Walkers\"."],
        ["Archetypen", "Alles, was ihr Text verlangt, wird geprüft; eine gespeicherte Liste kann daher einen neuen Fehler zeigen (Artillery Company, The Swift Blade, Krumpa Kompany, Destroyer Cult, The Heroes Path...)."],
        ["Gegenstände für eine Waffe (GH#356)", "Master-crafted weapon und ähnliche Gegenstände fragen in jedem Codex, für welche Waffe sie gelten."],
        ["Ältere iPhones und iPads", "Die Seite öffnet sich wieder auf iOS vor 16.4."],
        ["Waffentausch", "Eine Tauschoption zählt nur die Modelle, die diese Waffe tragen: beim Preis, bei den Profilen und in der Armeeprüfung. Eine gespeicherte Liste über dem Limit kann jetzt einen Fehler zeigen."],
        ["Gegenstände, die eine Waffe verbessern", "Ihre Wirkung wird aus dem Text des Gegenstands gelesen und trifft die Waffe, die er nennt."],
        ["Wenn etwas kaputtgeht", "Nur die Karte dieser Einheit zeigt den Fehler. „Bericht senden“ schickt ihn mit deiner Liste, ohne ihren Namen und ohne dein Konto; der Bericht ist öffentlich auf GitHub."],
        ["Gefechtsansicht", "Ein geöffneter Abschnitt mit Psikräften, Gebeten oder Pakten schließt sich nicht mehr von selbst."],
        ["Ward-Saves mit Bedingung", "\"Ward(5+) against ranged attacks\" oder \"in melee\" bleibt Text und wird nicht mehr als normaler Ward-Save gezeigt (Corsairs, Storm Guardians, Exorcists, T'au Shield Drones ...)."],
        ["Waffenfähigkeiten", "Ein fehlendes Komma im Sheet verbirgt nicht mehr die zweite Fähigkeit: Hekaton Land Fortress AT(4), Y'vahra Sunder(1)."],
        ["Armeeprüfung in deiner Sprache", "Rund vierzig Meldungen, die immer auf Englisch waren, sind jetzt übersetzt."],
        ["Armeelimits", "Die Sätze zum freien Slot von Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood und Voidmaster werden direkt aus dem Datenblatt gelesen."],
        ["Optionen, die ein Mal brauchen", "Eine Waffe mit \"(Nurgle only)\" sagt jetzt, dass sie nur mit diesem Mal verfügbar ist, statt des Gegenteils."],
      ] },
      { label: "Necrons", rows: [
        ["Catacomb Command Barge", "Steht unter HQ und braucht einen Overlord (einen Lord mit der Aufwertung)."],
      ] },
      { label: "Orks", rows: [
        ["Tellyporta", "Eine Staffel bezahlt es einmal pro Fahrzeug."],
        ["Upgrades", "'Eavy armor (Cybork Slashas) und 'Eavy plates (Mekboy Junka) ändern jetzt das Profil."],
        ["Big Mek Dakkarig", "Er braucht einen Big Mek in der Armee."],
      ] },
      { label: "Eldar", rows: [
        ["Exarchs (GH#354)", "Ein Exarch, der seine Waffe tauscht, behält seine eigene Zeile in der Waffentabelle."],
        ["Storm Guardians", "\"All remaining Guardians can swap\" funktioniert zusammen mit Flammenwerfern und Fusionsstrahlern, und du zahlst nur für die Modelle, die tauschen."],
        ["Warlocks", "Der freie Elite-Slot (einer je 500 Punkte Spielgröße) wird ohne Kästchen vergeben."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Conscript Infantry Platoon (GH#357)", "Die Armeeprüfung verlangt den Platoon Command Squad."],
        ["Upgrades", "Carapace Armor, Flak Armor und die Sentinel chainsaw ändern jetzt das Profil."],
        ["Traitor Guard", "Eine Mark-Auswahl statt zwei."],
      ] },
      { label: "Space Marines", rows: [
        ["Legion of the Damned (GH#358, GH#359, GH#360)", "Armory und Vehicle equipment zeigen die Gegenstände der Space Marines, auch als Verbündete."],
        ["Bike Squad", "Bolt pistol, Granaten und Twin boltgun stehen wieder auf der Karte."],
        ["Path of Damnation", "Verkauft jetzt seine Daemon weapon und verlangt genau eine in der Armee."],
        ["Legion of the Damned als Verbündete (GH#353)", "Ihre Einheiten lösen keinen Armeefehler mehr aus."],
        ["Legion of the Damned", "Nur eine Einheit pro Armee, wie im Sheet."],
        ["Kill Team Veterans", "Der Infernus heavy bolter hat Combi."],
        ["Sheet 1.22", "Assault Squad: Optionen für Flamer, Plasma pistol und Eviscerator. Dreadnought: Dreadfire flamer."],
        ["Apparitions (GH#346)", "Das Warded, das es gibt, zeigt jetzt einen 6+-Ward-Save oder verbessert den, den die Einheit schon hat."],
      ] },
      { label: "Knight Households", rows: [
        ["Freeblade", "Verlangt einen Scion und einen Knight."],
        ["Freeblade als Verbündete (GH#344)", "Es wird nicht mehr als fehlende Troops gemeldet und sein Knight wird akzeptiert."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Shield of Faith (GH#355)", "Die Einheitenkarte zeigt den 6+-Ward-Save."],
        ["Holy promethium (GH#351)", "Der Twin heavy flamer des Immolator bekommt +1 Stärke und Suppression(3); die Stärke des Panzers ändert sich nicht mehr."],
        ["The Holy Trinity (GH#347)", "Die drei Traits gelten für jede Einheit und sind durch die Legacy festgelegt. In Skirmish nicht verfügbar, wie der Autor bestätigt hat."],
        ["Rites of Fire (GH#348)", "Die größere Reichweite steht jetzt in den Waffenprofilen."],
        ["Dogmata (GH#349)", "Zeigt ihren 6+-Ward-Save; die 5+ gilt nur nahe einem Missionsziel."],
        ["Geminae Superia (GH#350)", "Sie zahlen keine Punkte mehr für Armee-Traits."],
        ["Arco-flagellants", "Eine Einheit je Missionary oder Preacher belegt keinen Elite-Slot mehr, wie die Crusaders."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Kult-Archetypen", "Einheiten der Chaos Daemons sind pro Slot begrenzt, wie es der Index sagt."],
        ["All is Dust, Plaguehost", "Inferno-Waffen und Warpflamer haben eigenes Profil und eigenen Preis; Plaguehost tauscht Frag gegen Blight grenades."],
        ["Armory", "Ein Modell kann nur eine Plague tragen; die zweite ist mit Begründung gesperrt."],
        ["Abaddon's Chosen", "Vier HQs mit vier verschiedenen Marks; das fünfte ist frei."],
      ] },
      { label: "Grey Knights, Genestealer Cults", rows: [
        ["Legacy-Kräfte", "Die Kraft, die eine Legacy allen Psionikern gibt, steht auf der Karte und ist keine wählbare Disziplin mehr. Wer sie gewählt hatte, wählt die Disziplin neu."],
      ] },
      { label: "Dark Eldar", rows: [
        ["Ynnari", "Der Archetyp öffnet die Ynnari Armory des Eldar-Codex."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Overloaded systems", "Kostete Punkte und tat nichts; Arc-Waffen erhalten jetzt AT(1)."],
      ] },
      { label: "T'au Empire", rows: [
        ["Support Turrets", "Die Armeeprüfung verlangt die Einheit, die ihr Sheet nennt."],
        ["Commander", "Ein Relikt für eine seiner Waffen bringt die Karte nicht mehr zum Absturz."],
        ["Overdrive Power Systems (Bork'an)", "Kostete Punkte und tat nichts; Fernkampfwaffen erhalten jetzt +1 Stärke."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f Etwas gefunden, das nicht stimmt? Das Fehlerformular in der App funktioniert \u2014 Einheit, Engagement, Archetyp und ein Bild.",
  },
  es: {
    title: "{v}: lo que compras va a las miniaturas que has pagado",
    intro: "Una copia de la Armería mejora una miniatura, y las reglas de ejército, rasgos, arquetipos y legados siguen el texto de sus hojas.",
    install: "",
    sections: [
      { label: "General", rows: [
        ["Armería en escuadras", "Una copia de un objeto mejora una miniatura (Chosen, Nobz, Crisis Teams, camadas tiránidas y unas cien unidades más). Las listas guardadas conservan sus puntos; pulsa \"todos\" junto al objeto para comprarlo para toda la escuadra."],
        ["Sargentos y campeones", "Lo que compra el líder de una escuadra sale solo en su fila."],
        ["Reglas del Index", "Las reglas de ejército de cada códex se compararon con la app, y la lista impresa las muestra completas."],
        ["Arquetipos y rasgos", "Cada uno pide lo que dice su hoja y llega a las unidades que nombra, así que una lista guardada puede mostrar un error nuevo."],
        ["Cambiar de legado", "La reliquia que ya compraste se queda en la unidad y la validación la marca en rojo; no se borra nada."],
        ["Textos", "Las fichas muestran las frases de la hoja, y unas 210 que seguían en inglés están traducidas."],
        ["Destacamentos aliados", "Sus fichas muestran sus propios rasgos, mejoras de despliegue, Kabal, Coven o Cult y órdenes de oficial; la impresión y la vista de batalla añaden sus reglas y poderes."],
        ["Rasgos de ejército", "Cada uno llega a las unidades y armas que nombra su texto, y solo esas pagan. Los Dreadnoughts y demás Walkers tienen, y pagan, los rasgos para \"creature models and Walkers\"."],
        ["Arquetipos", "Se comprueba todo lo que pide su texto, así que una lista guardada puede mostrar un error nuevo (Artillery Company, The Swift Blade, Krumpa Kompany, Destroyer Cult, The Heroes Path...)."],
        ["Objetos que mejoran un arma (GH#356)", "Master-crafted weapon y otros parecidos preguntan a qué arma van, en todos los códices."],
        ["iPhones y iPads antiguos", "La página vuelve a abrirse en versiones de iOS anteriores a la 16.4."],
        ["Cambios de arma", "Una opción de cambiar arma cuenta solo los modelos que la llevan: en el precio, en los perfiles y en la revisión del ejército. Una lista guardada que se pasaba del límite puede dar error ahora."],
        ["Objetos que mejoran un arma", "Su efecto se lee del propio texto del objeto y se aplica al arma que nombra."],
        ["Si algo falla", "Solo la ficha de esa unidad muestra el error. «Enviar informe» lo manda con tu lista, sin su nombre ni tu cuenta; el informe es público en GitHub."],
        ["Vista de batalla", "Una sección abierta de poderes psíquicos, plegarias o pactos ya no se cierra sola."],
        ["Salvaciones de ward con condición", "\"Ward(5+) against ranged attacks\" o \"in melee\" se queda como texto y ya no sale como la salvación normal (Corsairs, Storm Guardians, Exorcists, Shield Drones de T'au...)."],
        ["Habilidades de arma", "Una coma olvidada en la hoja ya no esconde la segunda habilidad: Hekaton Land Fortress AT(4), Y'vahra Sunder(1)."],
        ["Avisos del ejército en tu idioma", "Unos cuarenta mensajes que salían siempre en inglés ya están traducidos."],
        ["Límites del ejército", "Las frases de hueco gratis de Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood y Voidmaster se leen de la propia hoja."],
        ["Opciones que piden una Marca", "Un arma marcada \"(Nurgle only)\" ahora dice que solo está disponible con esa Marca, en lugar de lo contrario."],
      ] },
      { label: "Necrons", rows: [
        ["Catacomb Command Barge", "Sale en HQ y necesita un Overlord (un Lord con la mejora)."],
      ] },
      { label: "Orks", rows: [
        ["Tellyporta", "Un escuadrón lo paga una vez por vehículo."],
        ["Mejoras", "'Eavy armor (Cybork Slashas) y 'Eavy plates (Mekboy Junka) ya cambian el perfil."],
        ["Big Mek Dakkarig", "Necesita un Big Mek en el ejército."],
      ] },
      { label: "Eldar", rows: [
        ["Exarchs (GH#354)", "Un Exarch que cambia de arma conserva su propia fila en la tabla de armas."],
        ["Storm Guardians", "\"All remaining Guardians can swap\" funciona junto con lanzallamas y fusiles de fusión, y pagas solo por los modelos que cambian."],
        ["Warlocks", "El hueco de Elite gratis (uno por cada 500 puntos de partida) se da sin marcar ninguna casilla."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Conscript Infantry Platoon (GH#357)", "La validación pide su Platoon Command Squad."],
        ["Mejoras", "Carapace Armor, Flak Armor y la Sentinel chainsaw ya cambian el perfil."],
        ["Traitor Guard", "Un solo selector de Marca en vez de dos."],
      ] },
      { label: "Space Marines", rows: [
        ["Legion of the Damned (GH#358, GH#359, GH#360)", "Su Armería y su equipo de vehículo muestran los objetos de Space Marines, también como aliados."],
        ["Bike Squad", "Su Bolt pistol, sus granadas y su Twin boltgun vuelven a salir en la ficha."],
        ["Path of Damnation", "Ya vende su Daemon weapon y pide exactamente una en el ejército."],
        ["Legion of the Damned como aliado (GH#353)", "Sus unidades ya no dan error de ejército."],
        ["Legion of the Damned", "Solo una unidad por ejército, como dice la hoja."],
        ["Kill Team Veterans", "El Infernus heavy bolter tiene Combi."],
        ["Hoja 1.22", "Assault Squad: opciones de Flamer, Plasma pistol y Eviscerator. Dreadnought: Dreadfire flamer."],
        ["Apparitions (GH#346)", "El Warded que da ahora muestra una salvación de ward 6+, o mejora la que la unidad ya tiene."],
      ] },
      { label: "Knight Households", rows: [
        ["Freeblade", "Pide un Scion y un Knight."],
        ["Freeblade como aliado (GH#344)", "Ya no se avisa de que faltan Troops y se acepta su Knight."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Shield of Faith (GH#355)", "La ficha muestra su salvación de ward 6+."],
        ["Holy promethium (GH#351)", "El Twin heavy flamer del Immolator recibe +1 Fuerza y Suppression(3); la Fuerza del tanque ya no cambia."],
        ["The Holy Trinity (GH#347)", "Sus tres traits se aplican a todas las unidades y los fija la Legacy. No está disponible en Skirmish, como confirmó el autor."],
        ["Rites of Fire (GH#348)", "El alcance extra ya aparece en los perfiles de arma."],
        ["Dogmata (GH#349)", "Muestra su salvación de ward 6+; la de 5+ solo vale cerca de un objetivo."],
        ["Geminae Superia (GH#350)", "Ya no pagan puntos por los traits del ejército."],
        ["Arco-flagellants", "Una unidad por cada Missionary o Preacher ya no ocupa un hueco de Elite, como las Crusaders."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Arquetipos de culto", "Las unidades de Chaos Daemons tienen límite por slot, como dice el Index."],
        ["All is Dust, Plaguehost", "Las armas Inferno y los Warpflamer tienen su propio perfil y precio; Plaguehost cambia Frag por Blight grenades."],
        ["Armería", "Un modelo solo puede llevar una plague; la segunda se bloquea con su motivo."],
        ["Abaddon's Chosen", "Cuatro HQ con cuatro Marks distintas; la quinta es libre."],
      ] },
      { label: "Grey Knights, Genestealer Cults", rows: [
        ["Poderes de legado", "El poder que un legado da a todos los psíquicos sale en la ficha y ya no es una disciplina elegible. Si la tenías elegida, vuelve a elegir disciplina."],
      ] },
      { label: "Dark Eldar", rows: [
        ["Ynnari", "El arquetipo abre la Armería Ynnari del códex Eldar."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Overloaded systems", "Se pagaba y no hacía nada; ahora las armas arc ganan AT(1)."],
      ] },
      { label: "T'au Empire", rows: [
        ["Support Turrets", "La validación pide la unidad que nombra su hoja."],
        ["Commander", "Dar una reliquia a una de sus armas ya no rompe la ficha."],
        ["Overdrive Power Systems (Bork'an)", "Se pagaba y no hacía nada; ahora las armas a distancia ganan +1 Fuerza."],
      ] },
    ],
    contrib: "\ud83d\udc41\ufe0f \u00bfEncontraste algo mal? El formulario de reporte de la app funciona \u2014 unidad, engagement, arquetipo y una foto.",
  },
  ru: {
    title: "{v}: купленное получают те модели, за которые вы заплатили",
    intro: "Один предмет из Armory улучшает одну модель, а правила армии, черты, архетипы и Legacy следуют тексту своих листов.",
    install: "",
    sections: [
      { label: "Общее", rows: [
        ["Armory в отрядах", "Один предмет улучшает одну модель (Chosen, Nobz, Crisis Teams, выводки тиранидов и ещё около ста отрядов). Очки сохранённых списков не меняются; кнопка «всем» рядом с предметом покупает его всему отряду."],
        ["Сержанты и чемпионы", "То, что покупает командир отряда, видно только в его строке."],
        ["Правила Index", "Армейские правила каждого кодекса сверены с приложением; в распечатке они показаны полностью."],
        ["Архетипы и черты", "Каждый требует того, что сказано в его листе, и действует на названные отряды, поэтому сохранённый список может показать новую ошибку."],
        ["Смена Legacy", "Уже купленная реликвия остаётся у отряда, а проверка армии отмечает её красным; ничего не удаляется."],
        ["Тексты", "Карточки показывают предложения самого листа; около 210 фраз, остававшихся на английском, переведены."],
        ["Союзные отряды", "На карточках видны их собственные армейские черты, улучшения развёртывания, Kabal, Coven или Cult и приказы офицеров; в распечатке и боевом виде есть их правила и психосилы."],
        ["Армейские черты", "Каждая действует на отряды и оружие, названные в её тексте, и платят только они. Dreadnought и другие Walker теперь получают и оплачивают черты для \"creature models and Walkers\"."],
        ["Архетипы", "Проверяется всё, чего требует их текст, поэтому в сохранённом списке может появиться новая ошибка (Artillery Company, The Swift Blade, Krumpa Kompany, Destroyer Cult, The Heroes Path...)."],
        ["Предметы для одного оружия (GH#356)", "Master-crafted weapon и подобные предметы спрашивают, к какому оружию они относятся, во всех кодексах."],
        ["Старые iPhone и iPad", "Страница снова открывается на iOS до 16.4."],
        ["Замена оружия", "Опция замены считает только модели, у которых есть это оружие: в цене, профилях и проверке армии. Сохранённый список сверх предела теперь может показать ошибку."],
        ["Предметы, улучшающие оружие", "Их действие читается из текста самого предмета и применяется к названному в нём оружию."],
        ["Если что-то сломалось", "Ошибку показывает только карточка этого отряда. «Отправить отчёт» присылает её вместе со списком, без его названия и вашего аккаунта; отчёт публикуется на GitHub."],
        ["Режим боя", "Открытый раздел с психосилами, молитвами или пактами больше не закрывается сам."],
        ["Ward-спасброски с условием", "\"Ward(5+) against ranged attacks\" или \"in melee\" остаётся текстом и больше не показывается как обычный ward-спасбросок (Corsairs, Storm Guardians, Exorcists, Shield Drones T'au...)."],
        ["Способности оружия", "Пропущенная в таблице запятая больше не скрывает вторую способность: Hekaton Land Fortress AT(4), Y'vahra Sunder(1)."],
        ["Проверка армии на вашем языке", "Около сорока сообщений, которые всегда были на английском, теперь переведены."],
        ["Лимиты армии", "Фразы о бесплатном слоте у Crusaders, Arco-flagellants, Geminae Superia, Einhyr Champion, Tyrant Guard Brood и Voidmaster теперь читаются прямо из таблицы."],
        ["Опции, требующие Метку", "Оружие с пометкой \"(Nurgle only)\" теперь сообщает, что доступно только с этой Меткой, а не наоборот."],
      ] },
      { label: "Necrons", rows: [
        ["Catacomb Command Barge", "Находится в разделе HQ и требует Overlord (Lord с улучшением)."],
      ] },
      { label: "Orks", rows: [
        ["Tellyporta", "Эскадрон платит за него отдельно за каждую машину."],
        ["Улучшения", "'Eavy armor (Cybork Slashas) и 'Eavy plates (Mekboy Junka) теперь меняют профиль."],
        ["Big Mek Dakkarig", "Требует Big Mek в армии."],
      ] },
      { label: "Eldar", rows: [
        ["Exarchs (GH#354)", "Exarch, сменивший оружие, сохраняет свою строку в таблице оружия."],
        ["Storm Guardians", "\"All remaining Guardians can swap\" работает вместе с огнемётами и термоядерными ружьями, и вы платите только за модели, которые меняют оружие."],
        ["Warlocks", "Бесплатный слот Элиты (один на каждые 500 очков размера игры) даётся без отметки."],
      ] },
      { label: "Imperial Guard", rows: [
        ["Conscript Infantry Platoon (GH#357)", "Проверка армии требует для него Platoon Command Squad."],
        ["Улучшения", "Carapace Armor, Flak Armor и Sentinel chainsaw теперь меняют профиль."],
        ["Traitor Guard", "Один выбор Mark вместо двух."],
      ] },
      { label: "Space Marines", rows: [
        ["Legion of the Damned (GH#358, GH#359, GH#360)", "Armory и Vehicle equipment открывают предметы Space Marines, в том числе у союзников."],
        ["Bike Squad", "Bolt pistol, гранаты и Twin boltgun снова показаны на карточке."],
        ["Path of Damnation", "Теперь продаёт своё Daemon weapon и требует ровно одно на армию."],
        ["Legion of the Damned в союзниках (GH#353)", "Её отряды больше не вызывают ошибку армии."],
        ["Legion of the Damned", "Только один отряд на армию, как в таблице."],
        ["Kill Team Veterans", "У Infernus heavy bolter есть Combi."],
        ["Таблица 1.22", "Assault Squad: опции Flamer, Plasma pistol и Eviscerator. Dreadnought: Dreadfire flamer."],
        ["Apparitions (GH#346)", "Выдаваемый ими Warded теперь даёт ward-спасбросок 6+ или улучшает уже имеющийся."],
      ] },
      { label: "Knight Households", rows: [
        ["Freeblade", "Требует одного Scion и одного Knight."],
        ["Freeblade как союзник (GH#344)", "Больше не сообщается о нехватке Troops, его Knight принимается."],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Shield of Faith (GH#355)", "На карточке виден ward-спасбросок 6+."],
        ["Holy promethium (GH#351)", "Twin heavy flamer машины Immolator получает +1 к Силе и Suppression(3); Сила самого танка больше не меняется."],
        ["The Holy Trinity (GH#347)", "Три её черты действуют на каждый отряд и заданы самой Legacy. Недоступна в Skirmish, как подтвердил автор."],
        ["Rites of Fire (GH#348)", "Увеличенная дальность теперь видна в профилях оружия."],
        ["Dogmata (GH#349)", "Показан её ward-спасбросок 6+; 5+ действует только рядом с целью миссии."],
        ["Geminae Superia (GH#350)", "Больше не платят очки за черты армии."],
        ["Arco-flagellants", "Один отряд на каждого Missionary или Preacher больше не занимает слот Элиты, как и Crusaders."],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["Культовые архетипы", "Число отрядов Chaos Daemons на слот ограничено, как сказано в Index."],
        ["All is Dust, Plaguehost", "У оружия Inferno и Warpflamer свой профиль и цена; Plaguehost меняет Frag на Blight grenades."],
        ["Armory", "Модель может нести только одну plague; вторая блокируется с указанием причины."],
        ["Abaddon's Chosen", "Четыре HQ с четырьмя разными Marks; пятый свободный."],
      ] },
      { label: "Grey Knights, Genestealer Cults", rows: [
        ["Силы Legacy", "Сила, которую Legacy даёт всем псайкерам, показана на карточке и больше не выбирается как дисциплина. Если вы её выбрали, выберите дисциплину заново."],
      ] },
      { label: "Dark Eldar", rows: [
        ["Ynnari", "Архетип открывает Ynnari Armory из кодекса Eldar."],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Overloaded systems", "Стоил очков и ничего не делал; теперь arc-оружие получает AT(1)."],
      ] },
      { label: "T'au Empire", rows: [
        ["Support Turrets", "Проверка армии требует отряд, названный в их листе."],
        ["Commander", "Реликвия для его оружия больше не ломает карточку."],
        ["Overdrive Power Systems (Bork'an)", "Стоил очков и ничего не делал; теперь стрелковое оружие получает +1 к Силе."],
      ] },
    ],
    contrib: "👁️ Нашли ошибку? Форма отчёта об ошибках в приложении работает — отряд, формат боя, архетип и картинка.",
  },
  ja: {
    title: "{v}: 購入したものは、ポイントを払ったモデルに付きます",
    intro: "アーマリーのアイテム1個はモデル1体を強化します。アーミールール、トレイト、アーキタイプ、レガシーはシートの本文に従います。",
    install: "",
    sections: [
      { label: "全般", rows: [
        ["分隊のアーマリー", "アイテム1個はモデル1体を強化します（Chosen、Nobz、Crisis Teams、ティラニッドの群れなど約100ユニット）。保存済みリストのポイントは変わりません。分隊全員分を買うには、アイテム横の「全員」ボタンを押してください。"],
        ["軍曹とチャンピオン", "分隊リーダーが購入したものは、リーダーの行だけに表示されます。"],
        ["Indexのルール", "すべてのコデックスのアーミールールをアプリと照合しました。印刷リストには全文が表示されます。"],
        ["アーキタイプとトレイト", "それぞれシートに書かれた条件を確認し、名指しされたユニットに適用されます。そのため、保存済みリストに新しいエラーが出ることがあります。"],
        ["レガシーの変更", "購入済みのレリックはユニットに残り、アーミーチェックで赤く表示されます。何も削除されません。"],
        ["テキスト", "カードにはシートの本文がそのまま表示されます。英語のままだった約210文を翻訳しました。"],
        ["同盟部隊", "カードに独自のアーミートレイト、展開アップグレード、Kabal・Coven・Cult、士官の命令が表示され、印刷とバトルビューにルールとパワーが加わりました。"],
        ["アーミートレイト", "本文が指定するユニットと武器だけに適用され、ポイントを払うのもそのユニットだけです。Dreadnoughtなどのwalkerは「creature models and Walkers」向けのトレイトを得て、その分を支払います。"],
        ["アーキタイプ", "本文の条件をすべて確認するため、保存済みのリストに新しいエラーが出ることがあります（Artillery Company、The Swift Blade、Krumpa Kompany、Destroyer Cult、The Heroes Pathなど）。"],
        ["武器を1つ強化するアイテム (GH#356)", "Master-crafted weaponなどのアイテムは、すべてのコデックスで対象の武器を選べます。"],
        ["古いiPhoneとiPad", "iOS 16.4より前のバージョンでもページが開くようになりました。"],
        ["武器の交換", "交換オプションは、その武器を持つモデルだけを数えます(ポイント、プロファイル、アーミーチェック)。上限を超えていた保存済みリストにはエラーが出ることがあります。"],
        ["武器を強化するアイテム", "効果はアイテム自身の文章から読み取り、そこに書かれた武器に適用します。"],
        ["不具合が起きたとき", "そのユニットのカードだけにエラーが表示されます。「レポートを送信」は、リスト名とアカウントを含めずにリストと一緒に送ります。レポートはGitHubで公開されます。"],
        ["バトルビュー", "開いたサイキックパワー、祈り、契約の欄が勝手に閉じなくなりました。"],
        ["条件つきのウォードセーブ", "\"Ward(5+) against ranged attacks\" や \"in melee\" は文章のままとなり、通常のウォードセーブとして表示されません(Corsairs、Storm Guardians、Exorcists、T'auのShield Dronesなど)。"],
        ["武器アビリティ", "シートのカンマ抜けで2つ目のアビリティが隠れなくなりました:Hekaton Land FortressのAT(4)、Y'vahraのSunder(1)。"],
        ["あなたの言語での軍勢チェック", "常に英語だった約40のメッセージを翻訳しました。"],
        ["軍勢の上限", "Crusaders、Arco-flagellants、Geminae Superia、Einhyr Champion、Tyrant Guard Brood、Voidmasterの無料枠の文を、シート自体から読み取ります。"],
        ["印が必要なオプション", "\"(Nurgle only)\" と書かれた武器は、その印がある時だけ使えると表示します(これまでは逆でした)。"],
      ] },
      { label: "Necrons", rows: [
        ["Catacomb Command Barge", "HQに表示され、Overlord（アップグレードしたLord）が必要です。"],
      ] },
      { label: "Orks", rows: [
        ["Tellyporta", "車両部隊は1両ごとにポイントを払います。"],
        ["アップグレード", "'Eavy armor（Cybork Slashas）と'Eavy plates（Mekboy Junka）がプロファイルに反映されます。"],
        ["Big Mek Dakkarig", "軍勢にBig Mekが必要です。"],
      ] },
      { label: "Eldar", rows: [
        ["Exarchs (GH#354)", "武器を交換したExarchは、武器表で自分の行を保ちます。"],
        ["Storm Guardians", "「All remaining Guardians can swap」は火炎放射器やフュージョンガンと併用でき、ポイントは交換するモデルの分だけです。"],
        ["Warlocks", "無料のエリート枠（ゲームサイズ500ポイントごとに1つ）は、チェックなしで適用されます。"],
      ] },
      { label: "Imperial Guard", rows: [
        ["Conscript Infantry Platoon (GH#357)", "アーミーチェックがPlatoon Command Squadを要求します。"],
        ["アップグレード", "Carapace Armor、Flak Armor、Sentinel chainsawがプロファイルに反映されます。"],
        ["Traitor Guard", "Markの選択欄が2つから1つになりました。"],
      ] },
      { label: "Space Marines", rows: [
        ["Legion of the Damned (GH#358, GH#359, GH#360)", "アーマリーと車両装備にスペースマリーンのアイテムが表示されます（同盟でも同様）。"],
        ["Bike Squad", "Bolt pistol、グレネード、Twin boltgunが再びカードに表示されます。"],
        ["Path of Damnation", "Daemon weaponを購入できるようになり、アーミーにちょうど1つ必要です。"],
        ["同盟のLegion of the Damned (GH#353)", "ユニットがアーミーエラーを出さなくなりました。"],
        ["Legion of the Damned", "シートどおり、1軍に1ユニットだけです。"],
        ["Kill Team Veterans", "Infernus heavy bolterにCombiが付きます。"],
        ["シート 1.22", "Assault Squad:Flamer、Plasma pistol、Evisceratorのオプション。Dreadnought:Dreadfire flamer。"],
        ["Apparitions (GH#346)", "付与されるWardedが6+のウォードセーブとして表示され、すでに持っている場合は1段階改善されます。"],
      ] },
      { label: "Knight Households", rows: [
        ["Freeblade", "Scion 1体とKnight 1体が必要です。"],
        ["同盟のFreeblade (GH#344)", "Troops不足と報告されなくなり、そのKnightが受け入れられます。"],
      ] },
      { label: "Adeptus Sororitas", rows: [
        ["Shield of Faith (GH#355)", "ユニットカードに6+のウォードセーブが表示されます。"],
        ["Holy promethium (GH#351)", "ImmolatorのTwin heavy flamerが+1筋力とSuppression(3)を得ます。戦車自体の筋力は変わりません。"],
        ["The Holy Trinity (GH#347)", "3つの特性がすべてのユニットに適用され、Legacyによって固定されます。作者の確認により、Skirmishでは使用できません。"],
        ["Rites of Fire (GH#348)", "延長された射程が武器プロフィールに表示されます。"],
        ["Dogmata (GH#349)", "6+のウォードセーブを表示します。5+はミッション目標の近くでのみ有効です。"],
        ["Geminae Superia (GH#350)", "軍勢の特性のポイントを払わなくなりました。"],
        ["Arco-flagellants", "Missionary または Preacher 1人につき1ユニットは、Crusadersと同様にエリート枠を使いません。"],
      ] },
      { label: "Chaos Space Marines", rows: [
        ["カルトのアーキタイプ", "Indexのとおり、Chaos Daemonsのユニット数はスロットごとに制限されます。"],
        ["All is Dust、Plaguehost", "Inferno武器とWarpflamerに固有のプロファイルとポイントが付きました。PlaguehostはFrag grenadesをBlight grenadesに交換します。"],
        ["Armory", "1体が持てるplagueは1つだけです。2つ目は理由つきで選べません。"],
        ["Abaddon's Chosen", "異なる4つのMarkを持つHQが4つ必要で、5つ目は自由です。"],
      ] },
      { label: "Grey Knights, Genestealer Cults", rows: [
        ["レガシーのパワー", "レガシーが全サイカーに与えるパワーはカードに表示され、ディシプリンとしては選べなくなりました。選んでいた場合は、ディシプリンを選び直してください。"],
      ] },
      { label: "Dark Eldar", rows: [
        ["Ynnari", "このアーキタイプで、EldarコデックスのYnnariアーマリーを使えます。"],
      ] },
      { label: "Adeptus Mechanicus", rows: [
        ["Overloaded systems", "ポイントを払っても効果がありませんでしたが、arc武器がAT(1)を得るようになりました。"],
      ] },
      { label: "T'au Empire", rows: [
        ["Support Turrets", "シートに書かれたユニットが必要です。"],
        ["Commander", "武器にレリックを与えてもカードが壊れなくなりました。"],
        ["Overdrive Power Systems (Bork'an)", "ポイントを払っても効果がありませんでしたが、射撃武器が+1筋力を得るようになりました。"],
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
