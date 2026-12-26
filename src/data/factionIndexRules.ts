import type { FactionData } from '../types/data';

/**
 * The army-wide rules each codex prints under "Special rules" on its Index tab (Tyranids: Instinctive Behaviour, Psychic Feedback,
 * Shadow in the Warp). Generated from the sheets by scripts/gen_index_rules.cjs; the Print view lists them in an "Army rules" card,
 * because a player who only read the unit cards never saw them (Discord, Dave, 2026-11-13: "the Tyranid army wide rule doesn't appear").
 * Regenerate when a sheet's Index changes.
 */
export interface IndexRule {
  name: string;
  text: string;
  /** The rows the sheet prints under the rule: a table, or a sentence that names no rule of its own. */
  more?: string[];
}

/**
 * The army-wide rules of a codex: those its data carries (the Horus Heresy drafts, with the book an archetype opens as a supplement), else the table
 * below, and those of the other books it has units from (Legion of the Damned, Assassins, the Daemons of a cult army). A rule two books share is printed once.
 */
export function indexRulesOf(codex: Pick<FactionData, 'faction' | 'index_rules' | 'allied'>, supplement?: string | null, unitsFrom: string[] = []): IndexRule[] {
  const own = [...(codex.index_rules ?? FACTION_INDEX_RULES[codex.faction] ?? []), ...(supplement ? codex.allied?.[supplement]?.index_rules ?? [] : [])];
  const names = new Set(own.map(r => r.name));
  const brought = [...new Set(unitsFrom)].filter(k => k !== supplement || !codex.allied?.[k]?.index_rules).flatMap(k => {
    const book = codex.allied?.[k];
    return book ? book.index_rules ?? FACTION_INDEX_RULES[book.faction ?? ''] ?? [] : [];
  });
  return [...own, ...brought.filter(r => !names.has(r.name) && !!names.add(r.name))];
}

export const FACTION_INDEX_RULES: Record<string, IndexRule[]> = {
  "Adeptus Custodes": [
    { name: "Lightning strike", text: "For each started 1000 points of game size, one Infantry/Walker unit may be set up using the rules for Deep Strike for +1/+4 point(s) per Wound/Hull Point." },
    { name: "Shield Host", text: "- The model gains the \"Objective Secured!\" ability and can contest/hold a mission objective while in the same table quarter and within 12\" of it, instead of the regular 3\". - The model can never have more than one Battleshock Token. - If the model would lose a Melee combat, the result is changed to a draw. - The model may never receive the \"Escape\" order or \"Take Cover\" Meta order. - ALL of the model's attacks gain the \"Precision(5+)\" ability." },
  ],
  "Adeptus Mechanicus": [
    { name: "Canticles of the Omnissiah", text: "At the start of the Command phase, choose a single Canticle of the Omnissiah. All units with this rule that are partially within 9\" of a model with \"Choir Master\" roll a D6; on a 4+, they gain the benefits of the chosen Canticle until the end of the Battle Round." },
    { name: "Choir Master", text: "Units containing this model automatically pass their Canticle of the Omnissiah roll." },
    { name: "Cognis", text: "The weapon reduces its total penalty to hit rolls in ranged combat by -1, down to a minimum of 0." },
    { name: "Luminagen", text: "A unit that suffers one or more unsaved Wounds, glancing or penetrating hits caused by a weapon with this special rule counts its cover saves as being 1 point worse than normal until the end of the battle round. Furthermore, they suffer an additional -1 to hit penalty for Defensive fire." },
    { name: "Monotask", text: "This unit does not benefit from Canticles of the Omnissiah unless it is accompanied by a character with \"Choir Master\"." },
    { name: "Tesla", text: "To hit rolls of 5+ are always successful and the target suffers 2 additional automatic hits." },
  ],
  "Adeptus Sororitas": [
    { name: "Acts of Faith", text: "The unit may perform an Act of Faith. Each unit can use as many Acts of Faith per battle round as the army has Faith points, but can only benefit from one effect at a time. Attached character models gain the same benefit, if they have this rule. Even though character models are treated as their own unit in close combat, they benefit from the Act of Faith of the other participating unit." },
    { name: "Pious", text: "The unit generates the specified number of Faith Points for the army once during the first Rally phase and then again immediately when it is removed as a casualty." },
    { name: "Shield of Faith", text: "The model receives Ward(6+)" },
  ],
  "Assassins": [
    { name: "Cults Abominatioe", text: "Any Chaos army may select either a single Assassin or one of each for a single Elite slot." },
    { name: "Execution Force", text: "Any Imperial army may select either a single Assassin or one of each for a single Elite slot." },
  ],
  "Chaos Daemons": [
    { name: "Favored Units", text: "If a unit has a Mark of Chaos and starts the game with a number of models equal to the deity's sacred number (or a multiple thereof), it counts as favored. Squad leaders receive +1 attack and a personal icon. Squad leaders are single models within a unit that have sole access to the armory. The sacred numbers are as follow: 9 for Tzeentch, 8 for Khorne, 7 for Nurgle and 6 for Slaanesh." },
    { name: "Mark of Khorne", text: "The model gains +1 Attack. A character model or Monstrous Creature gains additionally +1 Strength. Vehicles cause double hits when performing a Tank Shock. Counts as a veteran ability." },
    { name: "Mark of Nurgle", text: "The model gains +1 Toughness. A character model or Monstrous Creature gains additionally +1 Wound. Vehicles may roll 2D6 during each Reinforcement phase. On a roll of 7+ they may either remove a \"Crew Shaken\" result, or one \"Engine Damage\" or one \"Weapon Damage\" or restore one lost HP. Counts as a veteran ability." },
    { name: "Mark of Slaanesh", text: "The model gains +1 Initiative. A character model or Monstrous Creature additionally gains additionally +2\" Movement. Vehicles lower the Ld or close combat result of hostile models by -1 within a 18\" range and by -2 within 9\". Counts as a veteran ability." },
    { name: "Mark of Tzeentch", text: "The model gains the \"Warded\" ability. A character model from the HQ slot or a Monstrous Creature becomes a psyker and knows 1 power from any discipline. If the model is already a psyker, instead it can manifest and deny an additional power per turn. Vehicles get a Warpflamer weapon (Range: 9\", Type: Assault 4, S: 4, AP: -1, Dmg: 1, Auto Hit, Sunder(1)). Counts as a veteran ability." },
  ],
  "Chaos Space Marines": [
    { name: "Animosity of the Gods", text: "See separate sheet." },
    { name: "Favored Units", text: "If a unit has a Mark of Chaos and starts the game with a number of models equal to the deity's sacred number (or a multiple thereof), it counts as favored. Squad leaders receive +1 attack and a personal icon. Squad leaders are single models within a unit that have sole access to the armory. The sacred numbers are as follow: 9 for Tzeentch, 8 for Khorne, 7 for Nurgle and 6 for Slaanesh." },
    { name: "Mark of Chaos Undivided", text: "The first time this model kills an enemy unit, it receives the benefits of one Mark of Chaos like a non-character model. If it kills a second unit, it gains the additional benefit like a character model would. After the third kill it receives one Daemon weapon ability from the chosen god. After the fourth kill the models base stats are replaced by those of a Daemon Prince of the chosen god. If the model loses its last Wound before getting at least one Mark of Chaos benefit, it is replaced with a Chaos Spawn under the control of the opposing player." },
    { name: "Mark of Khorne", text: "The model gains +1 Attack. A character model or Monstrous Creature gains additionally +1 Strength. Vehicles cause double hits when performing a Tank Shock. Counts as a veteran ability." },
    { name: "Mark of Nurgle", text: "The model gains +1 Toughness. A character model or Monstrous Creature gains additionally +1 Wound. Vehicles may roll 2D6 during each Reinforcement phase. On a roll of 7+ they may either remove a \"Crew Shaken\" result, or one \"Engine Damage\" or one \"Weapon Damage\" or restore one lost HP. Counts as a veteran ability." },
    { name: "Mark of Slaanesh", text: "The model gains +1 Initiative. A character model or Monstrous Creature additionally gains additionally +2\" Movement. Vehicles lower the Ld or close combat result of hostile models by -1 within a 18\" range and by -2 within 9\". Counts as a veteran ability." },
    { name: "Mark of Tzeentch", text: "The model gains the \"Warded\" ability. A character model from the HQ slot or a Monstrous Creature becomes a psyker and knows 1 power from any discipline. If the model is already a psyker, instead it can manifest and deny an additional power per turn. Vehicles get a Warpflamer weapon (Range: 9\", Type: Assault 4, S: 4, AP: -1, Dmg: 1, Auto Hit, Sunder(1)). Counts as a veteran ability." },
    { name: "Summoning", text: "If the army contains any units from the \"Chaos Daemons\" codex, these units must start the game as reserve, with the exception of Nurglings who can be deployed regularely. Character models are not allowed to join a unit from the Chaos Daemons codex and vice versa. Chaos Daemons can not be used to fulfill mandatory AOP selections." },
  ],
  "Dark Eldar": [
    { name: "Combat drugs", text: "After all units have been set up, you may pick a combat drug for the unit. Its effect last for the remaining battle." },
    { name: "Power through Pain", text: "Each time an enemy unit is destroyed, the army gains a \"Power Through Pain\" token, which is assigned a special rule from the list. Then distribute the token to any friendly unit with the \"Power Through Pain\" special rule. All models in a unit benefit from the bonus, but multiple markers with the same bonus don't stack. Effects: - Aegis(4+) - Berserk(5+) - Furious Charge - +1 Initiative - +1 Leadership - +1 Strength", more: ["Character models that join a unit pool their \"Power through Pain\" token together. Once they leave the unit, these tokens have to be split up evenly."] },
    { name: "Visitors of the Black Library", text: "The army has access to Harlequin units. Harlequins can not be the mandatory HQ selection." },
    { name: "Webway raid", text: "For each started 1000 points of game size, one infantry unit (including attached character models) may be set up using the rules for Infiltrators for +1 point per wound." },
  ],
  "Eldar": [
    { name: "Battle Focus", text: "\"Assault\", \"Grenade\" and \"Pistol\" type weapons ignore the to hit penalty for \"Advance\" and \"Charge\" orders. \"Heavy\" weapons can be used without penalty with a \"Move & Shoot\" order and with a -1 to hit penalty with \"Advance\" and \"Charge\" orders. All psychic powers are treated as \"Basic\"." },
    { name: "Shuriken", text: "To wound rolls of 5+ gain additional -2 AP." },
    { name: "Visitors of the Black Library", text: "The army has access to Harlequin units. Harlequins can not be the mandatory HQ selection." },
    { name: "Webway strike", text: "For each started 1000 points of game size, one unit (and any attached character) may gain the \"Infiltrator\" ability for +1 point per Wound." },
  ],
  "Genestealer Cults": [
    { name: "Ambush", text: "For each started 500 points of game size, one \"Ambush marker\" may be set up on the battlefield after all Infiltrators have been deployed, but before the first battle round starts. - The marker must be set up at least 12\" away from any enemy unit and at least 6\" away from a mission objective or another Ambush marker. - Units entering play from reserves with the \"Ambush\" rule may be set up within 3\" of it and be given any kind of order. - Any creature unit with the \"Ambush\" rule may \"embark\" into a marker like a transport vehicle, be removed from the field and put into reserves. - Units that enter reserves in this way automatically arrive during the Reinforcemente phase in the next battle round. - They do count towards the limit of how many units may arrive from reserves each round. - If an enemy unit is within 3\" of an Ambush marker during the Reinforcement phase, the marker is removed for the rest of the game." },
  ],
  "Grey Knights": [
    { name: "Nemesis warding stave", text: "If one model of the unit is equipped with this weapon, all models of the unit gain \"Parry\"." },
    { name: "Psykers and Force weapons", text: "If the entire unit can cast a psychic power, a specific model in the squad must be chosen for each attempt. Only that model can activate their Force weapon and suffer \"Perils of the Warp\" attacks." },
    { name: "Shrouding", text: "The model gains \"Deflect\" against all attacks that are more than 12\" away." },
    { name: "They Shall Know No Fear", text: "A pinned or fleeing unit automatically regroups at the start of the turn or when it reaches the edge of the board. It can never use the \"Take cover\" Defensive reaction." },
    { name: "Teleport strike", text: "For every full 2500 points of game size, the army gains 3 teleportation tokens. For each token a Grey Knights creature unit (including attached character models) or Dreadnought that is not currently in melee may be removed from the table at the start of its activation and immediately deployed according to the rules for Deep Strike." },
    { name: "True Grit", text: "The model may treat all of its ranged weapons during its Activation as \"Assault\" weapons (f.e. Rapid Fire 2 becomes Assault 2) and gains +1 attack for any combination of a ranged weapon with a melee weapon, not just for Pistols." },
  ],
  "Harlequins": [
    { name: "Shuriken", text: "To wound rolls of 5+ gain additional -2 AP." },
    { name: "Webway strike", text: "For each started 1000 points of game size, one infantry unit (including attached character models) may be set up using the rules for Infiltrators for +1 point per Wound." },
  ],
  "Imperial Guard": [
    { name: "Orders", text: "- For each model with the \"Officer\" rule in your army, that is not currently fleeing (two Battleshock tokens), you may select one or more Orders during the Reinforcement phase, that are in effect for your army for the remaining battle round. - Each of the Imperial Guard's own units (= units selected from this codex OR from the Imperial Guard units in the Escalation supplement) can use one of the previously selected orders at the specified time, as long as it is within 12\" of any Officer at the start of its activation. - An order is not consumed and any number of units can use the same order in a turn. - Unless otherwise stated, the effect of the order lasts until the end of the unit's activation. - Each unit can only benefit from a single order per turn. - An Officer knows all orders from the list of orders." },
    { name: "Weapon team crews", text: "Some units have the option to have their models form a \"Heavy weapons team\". These models use the \"Heavy Weapon Squad\" profile." },
  ],
  "Imperial Navy": [
    { name: "Warrant of Trade", text: "- Allied Troop units from \"Allies of Convenience\" retain their \"Objective Secured!\" ability. - Additionally, the army doubles its available slots for allied detachments." },
  ],
  "Inquisition": [
    { name: "Authority of the Inquisition", text: "Every model in the army with access to the Armory may select a single item from any Imperial faction. Does not apply to \"Legendary Retinue\"." },
  ],
  "Knight Households": [
    { name: "Allegiance", text: "Knight Households are treated like \"Imperial Guard\" in the ally matrix." },
    { name: "The Peasant's Duty", text: "Units with the <Feudal Levy> keyword gain a +1 bonus to their Leadership value if at least one <Noble> unit is within 12\" range, as long as that <Noble> unit does not possess 2 Battleshock tokens." },
    { name: "Super-heavy Vehicle", text: "- Follows the rules for vehicles with the following exceptions. - The model does not have to use Meta orders or fight in melee, if charged by an enemy unit. If charged by another super-heavy or gargantuan model, then resolve Meta orders and melee as usual. - The model is never bound in melee combat unless it is engaged by another super-heavy or gargantuan model. - The model automatically wins melee combat with a total of +1, unless the actual result is already better and in its favour. If engaged by another super-heavy or gargantuan model the melee combat is resolved as usual. - The models ignores any movement penalty due to difficult terrain and automatically passes checks for dangerous terrain. - Ward saves against strength D weapons can only be taken by other gargantuan or super-heavy models. - The model can always shoot one more weapon than it would normally be allowed to in regards to the distance that it moved. - Roll 1D6 after the model loses its last Hull Point. On a 4+ it explodes. The explosion radius is 2D6\" and resolved at S: 7 AP: -2 D: 2. - Super-heavy vehicles use their own vehicle damage chart:", more: ["D6 | Result","1 - Nothing happens","2 - Nothing happens","3 - Nothing happens","4 - Engine Damage - The vehicle reduces its movement speed by 1/6 of the starting profile value for the rest of the game. Completely immobilised vehicles can’t move anymore. If the movement speed cannot be reduced any further, the vehicle instead loses one Hull Point.","5 - Weapon Damage","6 - Structural Damage"] },
  ],
  "Leagues of Votann": [
    { name: "Eye of the Ancestors", text: "Everytime a friendly unit is removed from the game, place a Judgement token next to the enemy unit that caused the last wound. An enemy unit can't have more than 2 Judgement tokens at the same time. All friendly units attacking a target with at least 1 Judgement token gain the following, cumulative benefits:", more: ["Judgment tokens | Effect","1 | Re-roll 1 hit roll per activation","2 | Re-roll 1 wound roll per activation","Character models that join a unit pool their Judgement tokens together. Once they leave the unit, these tokens have to be split up evenly."] },
    { name: "Steady Advance", text: "The unit can never receive an \"Advance\" order and gains the \"Move through cover\" ability." },
    { name: "Void armor", text: "Enemy attacks reduce their AT and AP value by -1, to a minimum of 0 each." },
  ],
  "Legion of the Damned": [
    { name: "Aid unlooked for", text: "Units from this codex can only attach to and be joined by characters from this codex." },
    { name: "Flaming Vengeance", text: "All melee and ranged attacks made by units from this codex gain cumulative -1 AP and +1 AT." },
  ],
  "Necrons": [
    { name: "Gauss", text: "To wound rolls of 5+ against creatures are always successful. Armor penetration rolls of 5+ against vehicles gain a cumulative +1 AT and always inflict a Glancing Hit, unless the result is already sufficient for a Penetrating Hit." },
    { name: "Tesla", text: "To hit rolls of 5+ are always successful and the target suffers 2 additional automatic hits." },
    { name: "Reanimation Protocols", text: "The army receives 3 Reanimation Points (RPoints) for every 500 points of game size. These points can be used to heal wounded or fallen models. During the Reinforcement phase, each unit must be allocated at least as many RPoints with this rule as the number of wounds it has lost so far (including slain models). If the RPoints are not enough for all models, the player can decide which units receive the RPoints. A unit can only gain more RPoints than lost wounds if there is no other unit that has not yet gained as many RPoints as it has lost wounds. Roll one die for every RPoint. On a 4+, the unit regains one wound and the RPoint is retained for the upcoming Reinforcement phase. Damaged models have to be healed up first before any slain model can return to the unit. Slain models return with 1 Wound for each successful roll. On a 3, the unit gains no wound and the RPoint is retained for the upcoming Reinforcement phase. On a 1 or 2, the unit gains no wound and the RPoint is lost for the rest of the game. If a unit has been completely wiped out, remove all remaining Battleshock tokens and leave the last model on the field until the next Reinfocement phase, where it may be revived with RPoints. Such units take a -1 penalty on the roll. If the unit is not revived (either because no roll was successful or no attempt was made), it is permanently removed from play. Slain models that are restored with RPoints have to be placed into direct base contact with as many of the remaining models of the unit as possible. Unless the unit is still engaged with an enemy in melee, they may not be placed in direct base contact with an enemy model (and only with models that their unit is already engaged with). If the unit was completely killed, put them as close as possible to their last position into direction to their own deployment zone, outside of base contact with enemy models. Some units are able to gain \"temporary RPoints\". These RPoints are resolved normally as described above, but will be discarded automatically at the end of the current battle round and have no effect on the remaining RPoint pool of the player. If a model is killed by a weapon that has at least twice the Strength of its own Toughness, it cannot use Reanimation Protocols. For rules like \"Blood Tithe\" and \"Power through Pain\", a unit is only considered eliminated when it can no longer use RP, or no models make or succeed in their RP rolls in the upcoming Reinforcement phase. If it is the last round of a game, the unit is considered destroyed when it loses its last wound." },
  ],
  "Orks": [
    { name: "Dakka Dakka Dakka", text: "The unit reduces its total penalty to hit rolls in ranged combat by -1, down to a minimum of 0. Blast(x) weapons do not benefit from this rule." },
    { name: "Mob", text: "For every 5 models in your squad with this rule, the unit receives a cumulative bonus of +1 to its Leadership value. As long as a unit contains 20 or more models, it receives the \"Fearless\" special rule. In addition, any unit reduced to less than half of its starting strength may merge with another unit that has this rule for the remainder of the game. To do so, it must begin the battle round within 2\" of the unit it wishes to join. The merge occurs during the Rally phase, before any Leadership tests are taken. From that point on, the two units act as a single unit and receive only one shared order." },
    { name: "Ramshackle", text: "Units with this rule have to roll on the Ramshackle table when they lose their last Hull Point. Vehicles with a transport capacity roll on the Ramshackle table for transports. If the vehicle has been immobilized, the controlling player can roll with any order on the \"Ramshackle\" table in the next activation and apply the result." },
    { name: "Tellyporta", text: "For each started 1000 points of game size, one unit (and any attached character) may gain the \"Deep Strike\" ability for +1 point per Wound. Vehicles and Monstrous Creatures may be set up for +4 points per Hull Point / Wound. Individual models from a squadron are treated as independent units." },
    { name: "Waaagh!", text: "The army may declare a Waaagh! once per game at the beginning of the Command phase. Infantry and Walkers with the \"Waaagh!\" rule gain an additional Movement of 1D6\", which is not taken into account when determining which weapons they may fire. Other vehicles, Bikes and Jump pack infantry gain the \"Deflect\" ability instead if they have moved with their maximum possible movement value (but at least 8\"). The effects last from the beginning of the battle round where Waaagh! was used to the end of the next battle round. In a Skirmish game the effects end on the same battle round where Waaagh! was used." },
  ],
  "Space Marines": [
    { name: "They Shall Know No Fear", text: "A pinned or fleeing unit automatically regroups at the start of the turn or when it reaches the edge of the board. It may never use the \"Take cover\" Defensive reaction." },
  ],
  "Tau Empire": [
    { name: "Markerlight", text: "During each Reinforcement phase, place a number of Markerlight tokens next to each unit equal to the number of \"Markerlight“ shots they have. These Markerlight tokens can be assigned to enemy units that are targeted by the activated unit. Friendly units that are in range and line of sight of the target may assign their Markerlight tokens to it as well during the same activation. Markerlight tokens can be spent to gain a number of benefits (see table). # Token/Cost - Effect 1 - Re-roll a single wound roll. 1 - One Seeker missile equipped by the unit may automatically hit the target. 1 - Reduce the enemy Leadership by a cumulative 1 until the end of the battle round. 2 - Attacks gain the cumulative \"Sunder(1)\" ability. 2 - Reduce the to hit penalty for Defensive Fire by 1. 2 - Re-roll ranged to hit rolls of 1 . 2 - Re-roll a single armor penetration roll. 3 - The target must pass a Leadership test or gain a Battleshock token. 3 - The target is hit by a Seeker missile (see Armory) from outside the battlefield. Vehicles are hit on the side the unit would normally be able to hit. Example: A unit that wants to re-roll ranged to hit rolls of 1 and reduce the cover bonus for the enemy by 1 must remove a total of 4 tokens from the target unit. Limitations: - Markerlight tokens cannot be assigned to units that are locked in melee combat. - A maximum of 5 Markerlight tokens may be assigned per activation. - A unit must declare which Markerlight effects it wishes to use before making any Hit rolls. - A unit must spend its own Markerlight tokens before using tokens from friendly units. - Each Markerlight token may only be spent on a single effect from the table. Any unused tokens are discarded at the end of the battle round. Note that Markerlights are never \"shot\" like other ranged weapons and can be used regardless of the order of a unit. Some units have Markerlights shown in their profile with the \"Heavy\" type, but that is only for lore reasons." },
    { name: "Supporting Fire", text: "If a friendly unit within 6\" is the target of a charge and is using Defensive Fire, this unit may be activated in the same way to use Defensive fire at the charging enemy. Note that this is only doable with an unused order token and will use up that same token." },
  ],
  "Tyranids": [
    { name: "Instinctive Behaviour", text: "If the unit is outside of Synapse range during the Rally phase and has no Battleshock marker, it gains one. This marker can only be removed by being in Synapse range during the next Rally phase. If a unit outside of Synapse range has to flee, it moves towards the closest Synapse unit. Units that start off the board as reserves count as being within Synapse range during the Rally phase." },
    { name: "Psychic Feedback", text: "Whenever a model in your army would roll on the Perils of the Warp table, it instead suffers 1 Mortal Wound." },
    { name: "Shadow in the Warp", text: "Enemy psykers suffer a -1 penalty to manifest and deny psychic powers. Enemy units suffer a -1 penalty to their Leadership starting in the 3rd battle round. Both penalties are doubled for enemy units that are within Synapse range." },
    { name: "Synapse", text: "Units with this ability explode like a vehicle upon losing their last Wound. Friendly Tyranid units within 12\" of a model with this ability are in Synapse range: - They ignore modifiers to their Leadership value. - They always count as being at starting strength. - All Leadership tests are treated as successful, regardless of the result. - However, if the unit has suffered at least 1 unsaved Wound before taking the test and the result would normally fail, it suffers 1 Mortal Wound for each point by which the result exceeds its Leadership value. - They lose all existing Battleshock tokens at the start of the Rally phase." },
  ],
};
