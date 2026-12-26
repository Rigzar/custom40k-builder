import CORE_GEN from './coreRules.generated.json';
import RU_DESC from './ruleDescriptions.ru.json';
import JA_DESC from './ruleDescriptions.ja.json';
import ES_DESC from './ruleDescriptions.es.json';
import AB_DE from './abilityTexts.de.json';
import AB_ES from './abilityTexts.es.json';
import AB_RU from './abilityTexts.ru.json';
import AB_JA from './abilityTexts.ja.json';
import { jaProse } from '../utils/jaProse';
import { FACTION_INDEX_RULES } from './factionIndexRules';
/**
 * Core Rules glossary — weapon abilities and model special rules.
 * Keys are lowercase, trimmed, with no parameters (parameters are extracted at lookup time).
 * Descriptions use {X} as placeholder for the extracted parameter value.
 */
export interface RuleEntry {
  name: string;
  description: string;
}

/**
 * Exported read-only so the structured query layer (engine/specialRules.ts) can validate
 * keys against the SAME canonical glossary instead of duplicating the ~120-entry vocabulary.
 * One source of truth — the two layers can never drift apart. Do not mutate from outside.
 */
export const CORE_WEAPON_ABILITIES: Record<string, RuleEntry> = {
  // ── Weapon abilities ──────────────────────────────────────────────────────
  'ammo': {
    name: 'Ammo({X})',
    description: 'Wargear with this special rule can only be used {X} times per game. Can only be the target of a "Weapon Damage" result if at least one use is left.',
  },
  'anti-air': {
    name: 'Anti-Air',
    description: 'Attacks made with this weapon against models with the Anti-Grav, Jet Bike, or Jump Pack special rules or the Flyer unit type gain +1 to hit rolls and +1 Strength.',
  },
  // Core Rules 1.279: "Armorbane(x) - The weapon gains a +x bonus for armor penetration rolls." It used to be a fixed +3, and Lance(+x)
  // was folded into it (Lance(2) is now Armorbane(2)). A bare "Armorbane" still on a datasheet that has not been updated yet reads as the
  // old +3, see lookupRule.
  'armorbane': {
    name: 'Armorbane({X})',
    description: 'The weapon gains a +{X} bonus for armor penetration rolls.',
  },
  'at': {
    name: 'AT({X})',
    description: 'Can cause Penetrating Hits. On a Penetrating Hit, roll {X} dice on the Vehicle Damage Chart and apply all results.',
  },
  // Core Rules 1.262 merged Barrage, Explosive and Colossal Blast into ONE ability with a value:
  // Explosive = Blast(4), Barrage = Blast(6), Colossal Blast = Blast(8). Their three entries are
  // gone from the glossary because no weapon carries those names any more.
  'auto hit': {
    name: 'Auto Hit',
    description: 'The weapon hits automatically.',
  },
  'beam': {
    name: 'Beam',
    description: 'Choose a target and make a hit roll with the weapon as normal. If the hit is successful, draw a 1mm straight line from the nearest point of the shooting model\'s base to the nearest point of a model in the target unit. Make a wound roll against the target unit and any other units the line passes over.',
  },
  'blast': {
    name: 'Blast({X})',
    description: 'A successful hit roll with this weapon generates 1 hit per model in the target unit, to a maximum of {X} hits. An unsuccessful hit roll can be re-rolled once and can only generate half (rounded down) that many maximum hits.',
  },
  'blind': {
    name: 'Blind',
    description: 'If a weapon with this rule scores at least one hit, the target unit may only perform a Disorderly Charge.',
  },
  'blood drinker': {
    name: 'Blood Drinker',
    description: 'For each Wound loss the model causes, it regains 1 Wound, up to the starting value in its profile. Example: A weapon with Damage 2 killing a unit with 1 Wound would restore 1 Wound.',
  },
  'bomb': {
    name: 'Bomb',
    description: 'The range of this weapon is unaffected by the range reduction rules for Flyers.',
  },
  'charge': {
    name: 'Charge',
    description: 'A weapon profile with this ability can only be used if the model is using a Charge command (even if making a Disorderly Charge).',
  },
  'combi': {
    name: 'Combi',
    description: 'Combination weapons, like the "Combi-melta," combine two profiles into one. A combi-weapon can fire both profiles simultaneously at the same target, with a -1 penalty to hit.',
  },
  'deadly': {
    name: 'Deadly({X})',
    description: 'For each unmodified wound roll of {X} that successfully wounds the target, increase the Damage value of that attack by 1.',
  },
  'decimate': {
    name: 'Decimate',
    description: 'Wound rolls gain a +1 bonus. Does not work against Vehicles.',
  },
  'deflagrate': {
    name: 'Deflagrate({X})',
    description: 'Each successful unmodified hit roll of {X} scores one additional hit. Does not work with Blast(x) weapons.',
  },
  'extra attack': {
    name: 'Extra Attack({X})',
    // 1.262 split this in two: the cap moved out into Limit(x), so a weapon that had the old
    // capped Extra Attack now carries BOTH, and everything that said Flurry now says this.
    description: 'A ranged weapon can be used {X} times with its profile during each activation, in addition to the model\'s normal shooting attacks. A melee weapon makes {X} attacks with its profile during each activation, in addition to the model\'s normal Attacks (A). A model may only benefit from extra attacks from one Armoury weapon.',
  },
  'force weapon': {
    name: 'Force Weapon',
    description: 'If the bearer successfully manifests at least one psychic power during their activation, any Force weapon they carry gains +1 Damage for the remainder of the battle round.',
  },
  'grav': {
    name: 'Grav',
    description: "Unless it would already be better, the wound roll equals the enemy unit's armor save. Unless already worse, the armor save against this weapon is always 5+. Does not work against Vehicles.",
  },
  'graviton': {
    name: 'Graviton',
    description: 'Creatures that lose a wound by this weapon must pass a Strength test or suffer another wound with S: 4 AP: 0 D: 1; Seeking. This is in addition to the actual wound roll. If the target enemy unit is in cover and at least one hit is scored with this weapon, the target counts as being in dangerous terrain until the end of the next activation of the target unit.',
  },
  'gruesome': {
    name: 'Gruesome',
    description: 'Every wound caused by a weapon with this rule counts as two for combat resolution. Models that are caught while fleeing from close combat suffer an additional automatic wound from this weapon.',
  },
  'hover mode': {
    name: 'Hover Mode',
    description: 'The model is eligible to use the "Stand & Shoot" order to land.',
  },
  'haywire': {
    name: 'Haywire',
    description: 'Each hit causes one automatic penetrating hit against a Vehicle, in addition to any normal damage. Does not work against Creatures.',
  },
  'life curse': {
    name: 'Life Curse',
    description: 'A single wound roll can be re-rolled against Creatures. If multiple models in a unit have the same weapon with this rule, they can make their wound rolls together. In this case, one wound roll per model may be re-rolled.',
  },
  'limit': {
    name: 'Limit({X})',
    description: 'Only {X} attacks can be made with this weapon each turn.',
  },
  'indirect': {
    name: 'Indirect',
    description: 'The weapon can target enemy units and cause casualties without LOS. Targets only gain a cover bonus if they are in a terrain zone. Weapons can only be fired indirectly using the "Stand & Shoot" command.',
  },
  'master-crafted': {
    name: 'Master-crafted',
    description: 'A single hit roll can be re-rolled. If the weapon has the "Blast(x)" or "Auto Hit" ability, a single wound or armor penetration roll can be re-rolled instead. If multiple models in a unit have the same weapon with this rule, the corresponding hit rolls can be made together. In this case, one hit roll per model may be re-rolled. Can\'t be used on "Grenade" type weapons or weapons with the "Ammo(x)" ability.',
  },
  'melta': {
    name: 'Melta',
    description: "When targeting units within half the weapon's maximum range, the weapon gains +1 Damage, +2 AT and gains a +3 bonus for armor penetration.",
  },
  'monofilament': {
    name: 'Monofilament',
    description: 'If at least one hit has been scored with the weapon, the target counts as being in dangerous terrain until the end of the next activation of the target unit.',
  },
  'overheating': {
    name: 'Overheating',
    description: 'Self-Inflicted Damage on Hit Rolls: Each roll of a 1 on a hit roll with this weapon causes the user to suffer a Mortal Wound. If the model is a vehicle, it instead suffers a glancing hit using the weapon\'s AT value. Re-Roll Restriction: If the model has any ability to re-roll hit rolls (such as from Blast(x), Psychic effects, or other rules), the result of the initial roll determines whether the weapon is overheating. Automatic Hits: For weapons that hit automatically, any roll of a 1 when determining wound rolls causes the user to suffer the same penalty: a Mortal Wound or, for vehicles, a glancing hit using the weapon\'s AT value. Wound Assignment: Wounds caused by Overheating must be allocated first to models equipped with Overheating weapons. These wounds cannot spill over to other models without Overheating weapons, overriding the standard rule that entire models must be removed first.',
  },
  'piercing': {
    name: 'Piercing({X})',
    description: 'Unmodified wound rolls of {X} always succeed and improve the attack\'s AP by -2. Successful armor penetration rolls of {X} gain a +2 bonus to the result and are considered to have AT(1) unless their AT is already higher.',
  },
  'poison': {
    name: 'Poison({X})',
    description: 'Unmodified wound rolls of {X} against creatures always succeed. Can be affected by effects that give bonuses or penalties to wound rolls.',
  },
  'precision': {
    name: 'Precision({X})',
    description: "Each successful unmodified hit roll of {X} automatically wounds creatures. Can't be used with \"Blast(x)\" weapons.",
  },
  'psi-shock': {
    name: 'Psi-shock',
    description: 'If a creature unit gets hit, a randomly chosen psyker model in that unit must pass a Leadership value test or suffer 1D3 Mortal Wounds. If a vehicle unit gets hit, a randomly chosen psyker model in that unit must pass a Leadership value test or suffer 1D3 instances of Critical Damage. Each additional hit from the same unit during the same activation incurs a cumulative -1 penalty for the test. Can\'t be triggered more than once per activated unit.',
  },
  'quick': {
    name: 'Quick({X})',
    description: 'The model gains {X} to its Initiative.',
  },
  'rad': {
    name: 'Rad',
    description: 'A unit hit by this weapon suffers a -1 penalty to its Toughness value until the end of its next activation.',
  },
  'rending': {
    name: 'Rending({X})',
    description: 'Each successful unmodified wound roll of {X} improves the attack\'s AP by -1.',
  },
  'seeking': {
    name: 'Seeking',
    description: 'Enemy units in cover do not gain any cover benefit against this weapon and are treated as being outside of cover.',
  },
  'shield breaker': {
    name: 'Shield Breaker({X})',
    description: 'Ward saves of enemy models are degraded by {X}.',
  },
  'shred': {
    name: 'Shred',
    description: 'The model may re-roll any wound rolls made with this weapon. Does not work against Vehicles.',
  },
  'slow': {
    name: 'Slow({X})',
    description: 'The model suffers {X} to its Initiative.',
  },
  'sniper': {
    name: 'Sniper',
    description: 'The model gains +1 Ballistic Skill when using a weapon with this ability. The model may select a specific character model in the target unit for all to hit and to wound rolls. Use the target\'s individual defensive profile for hitting and wounding it. Models with the Bodyguard ability must be targeted first, before a character model may be selected.',
  },
  'soul burn': {
    name: 'Soul Burn({X})',
    description: 'Each successful unmodified wound roll of {X} against Creatures inflicts 1 Mortal Wound in addition to normal weapon damage, even if the wound gets saved. Does not work against Vehicles. Excess wounds do not spill over to the next model, as the Mortal Wound is part of the original attack.',
  },
  'sunder': {
    name: 'Sunder({X})',
    description: 'Enemy units in cover reduce the benefit to their armor save from cover by -{X} (to a minimum of 0).',
  },
  'suppression': {
    name: 'Suppression({X})',
    description: 'Every hit from a weapon with this ability counts as {X} hits when determining Suppressive Fire.',
  },
  'unwieldy': {
    name: 'Unwieldy',
    description: 'The model does not gain an additional attack for having a pistol in close combat.',
  }
}

export const CODEX_WEAPON_ABILITIES: Record<string, RuleEntry> = {
  // ── Codex weapon abilities ────────────────────────────────────────────────
  // These are NOT in Custom40k Core Rules.txt — each is defined in its own faction's .ods
  // (Index / "Weapon abilities" section): the text of an Index one is read from factionIndexRules.ts, the others are verbatim below. They were
  // rendering as bare unexplained words on 150+ weapon profiles until 2026-07-19.
  // Keys are lowercased by normaliseKey, so one entry covers every capitalisation in the data.

  // Eldar 1.01.ods + Harlequins.ods (same wording in both)
  'shuriken': {
    name: 'Shuriken',
    description: '', // on the Index
  },
  // Eldar 1.01.ods
  'ghostlight': {
    name: 'Ghostlight',
    description: 'If a unit scores two or more hits with weapons with this ability, you may resolve the hits normally or inflict a single combined attack. When combining attacks, choose one Ghostlight hit to be the primary hit. Resolve only the primary hit; for each other Ghostlight hit, the primary hit gains +1 Strength, -1 AP, +1 Damage, and AT(1), to a maximum of 10 Strength, -6 AP, 4 Damage, and AT(4).',
  },
  'distortion': {
    name: 'Distortion',
    description: 'The weapon has a -1 penalty for armor penetration and wound rolls.',
  },
  // Escalation.ods (the Lynx's Sonic lance is a Lord of War)
  'soundquake': {
    name: 'Soundquake',
    description: 'To wound rolls of 3+ against creatures always succeed. If this weapon targets a vehicle, it suffers one automatic hit at Strength 1 that rolls 3D6 for armor penetration.',
  },
  // Necrons ENG.ods + Adeptus Mechanicus ENG.ods (Tesla appears in both, identical wording)
  'gauss': {
    name: 'Gauss',
    description: '', // on the Index
  },
  'tesla': {
    name: 'Tesla',
    description: '', // on the Index
  },
  // Adeptus Mechanicus ENG.ods
  'cognis': {
    name: 'Cognis',
    description: '', // on the Index
  },
  'luminagen': {
    name: 'Luminagen',
    description: '', // on the Index
  },
  // Tau Empire
  'markerlight': {
    name: 'Markerlight',
    description: '', // on the Index
  },
  // Harlequins.ods
  'neuro disruptor': {
    name: 'Neuro disruptor',
    description: 'Roll 3D6 after a successful hit and compare it with the Leadership value of the unit. If your roll is higher, the target suffers one Mortal Wound.',
  },
  'bio-explosion': {
    name: 'Bio-explosion',
    description: 'If a model is killed by the Shrieker cannon, it explodes! The remaining unit suffers 4 automatic hits with Strength: 6, AP: -1, Damage: 1; Seeking.',
  },
  // Orks 1.01.ods
  'grot-guided': {
    name: 'Grot-guided',
    description: 'This weapon is fired with a BS of 4+ and gains Seeking.',
  },
  'grot gunner': {
    name: 'Grot Gunner',
    description: 'A weapon with a Grot gunner is fired with a BS of 4+.',
  },
  'looted': {
    name: 'Looted',
    description: 'When a unit shoots with this weapon, before selecting a target roll a D6. On a result of 1-3, all deffguns in the unit must use the "Shooty" profile. On a result of 4-6, they must all use the "Beamy" profile.',
  },
  'lifta': {
    name: 'Lifta',
    description: 'When this weapon scores a hit on a vehicle, the Battlewagon\'s controlling player may move the target anywhere within D6" of its starting location that is not within 1" of another model. Then resolve the rest of the attack.',
  },
  'bubbles': {
    name: 'Bubbles',
    description: 'When a unit shoots with this weapon, before selecting a target roll a D6. On a result of 1-2, all bubblechukkas in the unit must use the "Weedy" profile. On a result of 3-4, they must all use the "Big" profile. On a result of 5-6, they must all use the "\'Uge" profile.',
  },
  'mek weapon': {
    name: 'Mek weapon',
    description: 'Cannot be combined with any equipment that explicitly changes the stats of a weapon. For example, "Precision Squig" can be combined, but "More Dakka" cannot.',
  },
  'shokk tunnel': {
    name: 'Shokk Tunnel',
    description: 'When an "Advance" command is given, instead of moving the model an additional 1D6", a model with this weapon is removed from the board and immediately repositioned according to the rules for Deep Strike. Then roll 1D6. On a 1 or 2, the model suffers a penetrating hit.',
  },
  'traktor': {
    name: 'Traktor',
    description: 'Attacks with this weapon against vehicles receive an additional +1 bonus on hit rolls.',
  },
  'tellyported': {
    name: 'Tellyported',
    description: 'Any To Wound roll of a 6 made with this weapon inflicts 1 Mortal Wound. If this weapon rolls a 6 for armour penetration, it causes a penetrating hit, regardless of whether the armour penetration result was higher than the target\'s armour value or not.',
  }
}

export const CORE_WEAPON_TYPES: Record<string, RuleEntry> = {
  // ── Weapon types ──────────────────────────────────────────────────────────
  // Source: Custom40k Core Rules.txt L1072-1128 ("Weapon types" — its own canonical
  // glossary category, distinct from Weapon/Model abilities). Order-compatibility
  // table collapsed into prose per type; sub-rule bullets (¹-⁴) appended verbatim.
  'assault': {
    name: 'Assault',
    description: 'May be used with Stand & Shoot, Move & Shoot, Advance and Charge orders. Cannot be used with a Fight order.',
  },
  'grenade': {
    name: 'Grenade',
    description: 'May be used with any order — Stand & Shoot, Move & Shoot, Advance, Charge and Fight. One model per unit may use a grenade instead of other eligible weapons. In melee, grenades can only target Vehicles or Monstrous Creatures. A model can\'t make more than one attack in melee when using a grenade.',
  },
  'heavy': {
    name: 'Heavy',
    description: 'May only be used with a Stand & Shoot order. Cannot be used with Move & Shoot, Advance, Charge or Fight orders.',
  },
  'melee': {
    name: 'Melee',
    description: 'May only be used with Charge or Fight orders — cannot be fired at range. If a model is equipped with at least one melee weapon and one pistol, it gains +1 Attack in melee combat. Some weapons feature both a melee and a pistol profile; these confer the bonus as well.',
  },
  'pistol': {
    name: 'Pistol',
    description: 'May be used with Stand & Shoot, Move & Shoot, Advance and Charge orders. Cannot be used with a Fight order. A model can either fire up to two pistols (from the datasheet or the armory) or other eligible weapons during its activation.',
  },
  'rapid fire': {
    name: 'Rapid Fire',
    description: 'May be used with Stand & Shoot and Move & Shoot orders only. If the target of this weapon is within half its range, it doubles its attacks. If the unit does not have the "Stand & Shoot" order, it can only fire the weapon at targets within half range.',
  }
}

export const CORE_MODEL_ABILITIES: Record<string, RuleEntry> = {
  // ── Model abilites (Special Rules) ───────────────────────────────────────────────────
  // Ordered to match Core Rules
  'acute senses': {
    name: 'Acute Senses',
    description: 'Infiltrators always have to stay more than 18" away during deployment, even if there is no direct Line of Sight to this unit. The model is able to use the Acute Senses Meta-Order.',
  },
  // Core Rules 1.35: "Advisor" is now a general ability (the per-unit "For every HQ selection..." sentence was removed from the sheets).
  'advisor': {
    name: 'Advisor',
    description: 'For each HQ selection, one copy of this unit may be taken without occupying an AOP slot.',
  },
  'aegis': {
    name: 'Aegis({X})',
    description: 'The model can dispel any psychic power directly targeting it on a roll of {X}. It can also prevent a Perils of the Warp attack on a roll of {X}. The best Aegis value from all models in the unit is used.',
  },
  'anti-grav': {
    name: 'Anti-Grav',
    description: 'The model ignores terrain, units, and vertical movement costs when moving.',
  },
  'berserk': {
    name: 'Berserk({X})',
    description: 'The model gains a {X} ward save, but it does not work against weapons with Strength 8 or higher. Limitations Cannot use the Escape command. Cannot use the Take Cover defensive reaction.',
  },
  // Core Rules 1.278 (October update): the Pariahs' "Psionic Abomination" became a general ability.
  'blank': {
    name: 'Blank',
    description: 'Any model with this rule can never be targeted by any psychic power. Additionally, the model cannot be targeted by anything outside of 18". Additionally, all psykers within 18" suffer a -1 penalty to manifest and deny psychic powers. Additionally, all units within 12" suffer a -1 penalty to their Leadership values.',
  },
  'blind rage': {
    name: 'Blind Rage',
    description: 'When not engaged in melee The unit moves 1D6" toward the nearest enemy unit instead of taking Leadership tests or receiving Battleshock tokens. This can result in the unit entering engagement range and starting melee combat as if using a Charge command. When engaged in melee If the unit fails a Leadership test, it loses 1D3 wounds instead of fleeing. Limitations Cannot use the Escape command. Cannot use the Take Cover defensive reaction.',
  },
  'bodyguard': {
    name: 'Bodyguard',
    description: 'Ranged Combat Wounds must first be assigned to the Bodyguard model before character models in the unit can be selected as targets. Close Combat Attacks must first target the Bodyguard model (if possible), before targeting characters. Bodyguards can pile in at the same time as character models in melee.',
  },
  'brotherhood of psykers': {
    name: 'Brotherhood of Psykers',
    description: 'If the unit has at least 2 models with this rule, it gains +1 to all psychic cast and deny rolls.',
  },
  'combat squads': {
    name: 'Combat Squads',
    description: 'If the unit has the maximum number of models, it may be split into two smaller units of equal size during deployment.',
  },
  'command squad': {
    name: 'Command Squad',
    description: 'Models with this ability can join A squad. A single character. A squad that already has a character attached.',
  },
  'counter-attack': {
    name: 'Counter-Attack',
    description: 'The model is able to use the Counter-Attack Meta-Order.',
  },
  'deep strike': {
    name: 'Deep Strike',
    description: 'Models arriving from reserve via Deep Strike can be placed anywhere on the battlefield. They are only allowed to receive the "Charge" or "Move & Shoot" order. Deployment Process: Place one model from the unit on the battlefield in the desired position. Roll a scatter die: If the result is a hit icon, the model remains in place. If the result is an arrow, move the model 2D6" in the indicated direction. Remaining models in the unit must be placed in a circle around the first model, touching it. If the first circle is full, begin a second circle, with each model touching one from the first circle. If the first model lands outside the playing field, on impassable terrain or another unit, the unit goes back into reserve and must take a dangerous terrain test. Models placed on terrain must take a dangerous terrain test, even if they normally ignore terrain. Placement Exceptions: If models cannot be placed due to space limitations, they count as destroyed. On terrain floors, models are only destroyed if there is no more available space. Empty spaces in the circle can be mentally skipped. The unit counts as having moved 6" and can\'t move any further with its regular Movement profile. The unit may still make its "Charge move". The unit may only perform a "Disorderly Charge".',
  },
  'deflect': {
    name: 'Deflect',
    description: 'Ranged attacks against the model suffer a -1 penalty to hit rolls.',
  },
  'daemon': {
    name: 'Daemon',
    description: 'The model has a 5+ ward save.',
  },
  'daemonic instability': {
    name: 'Daemonic Instability',
    description: 'The unit ignores the effects of a single Battleshock token. Upon gaining a second Battleshock token, the unit: Suffers 1D3+1 Mortal Wounds. Does not flee and can act normally. Close Combat Instead of fleeing after a lost combat, the unit suffers 1D3+2 Mortal Wounds and remains in place. Limitations The Mortal Wounds can\'t be triggered more than once per Battle round for each unit. Cannot use the Escape command. Cannot use the Take Cover defensive reaction. Rally phase The unit automatically rallys during each Rally phase.',
  },
  'fast': {
    name: 'Fast',
    description: 'Vehicles double their movement range (up to a maximum of 24"). The model may fire one additional weapon if it moves up to 12".',
  },
  'fearless': {
    name: 'Fearless',
    description: 'Automatically passes any Leadership test. Limitations Cannot use the Escape command. Cannot use the Take Cover defensive reaction.',
  },
  'favoured enemy': {
    name: 'Favoured Enemy',
    description: 'At the start of the first battle round, select a faction (e.g., Space Marines). The model reduces its total penalty to hit rolls against the chosen faction from Armory equipment, datasheet abilities and psychic powers by 1, down to a minimum of 0. Additionally, Leadership tests caused by this model against the chosen faction have to be resolved with a cumulative penalty of -1.',
  },
  'frenzy': {
    name: 'Frenzy({X})',
    description: 'The Infantry model gains {X}" increased movement for Charge movement.',
  },
  'furious charge': {
    name: 'Furious Charge',
    description: 'The model gains +1 Strength and +1 Initiative until the end of the current battle round, when making a charge move.',
  },
  'greater daemon': {
    name: 'Greater Daemon',
    description: 'The model has a 4+ ward save.',
  },
  'haste': {
    name: 'Haste({X})',
    description: 'The Infantry model gains {X}" increased movement for Advance movement.',
  },
  'hit & run': {
    name: 'Hit & Run',
    description: 'After all models in a melee combat have been activated (but before the Combat Result is determined), the unit may move 3D6" away from the enemy in a straight line. The unit may not get into engagement range with another enemy unit with this move. The unit cannot consolidate after making this move. Enemy units cannot pursue and must make a 3" consolidation move if able.',
  },
  'hunter': {
    name: 'Hunter',
    description: "The unit does not scatter when being set up via Deep Strike. Additionally, it doesn't have to make a Disorderly Charge (therefore gaining Charge benefits as normal).",
  },
  'infiltrator': {
    name: 'Infiltrator',
    description: 'During deployment, a unit with this ability can be declared as an Infiltrator. After all normal deployment is complete, Infiltrators can be deployed anywhere on the battlefield, maintaining: 18" distance from enemy units if in direct line of sight. 12" distance if out of line of sight. Units deployed this way cannot make a Vanguard move. Simultaneous Units: If both players have Infiltrator units, alternate deploying them, starting with the player who deployed first.',
  },
  'massive': {
    name: 'Massive({X})',
    description: 'The model occupies {X} additional spaces in transport vehicles.',
  },
  'mindless': {
    name: 'Mindless',
    description: 'The unit automatically passes every Leadership test. It can contest mission objectives, but never hold them.',
  },
  'move through cover': {
    name: 'Move Through Cover',
    description: 'The model does not suffer movement penalties for moving through terrain.',
  },
  'narthecium': {
    name: 'Narthecium',
    description: 'Once per battle round, the damage of a wound against the model or attached unit can be reduced by 1 (to a minimum of 0). Limitations: Can be declared after armor and ward saves. Does not work against weapons with Strength 8 or higher. Does not work against Mortal Wounds.',
  },
  'objective secured': {
    name: 'Objective Secured!',
    description: 'If an objective is captured or controlled by a unit with this rule, the objective remains under the controlling player\'s possession even if no friendly units remain in range. Control is only lost if the opposing player conquers or contests the objective with one of their own units at the end of a battle round. Transport vehicles also benefit from this rule if an embarked unit has it. Automatically granted to every Troop selection; units gain or lose it when switching battlefield role through Archetypes.',
  },
  'open': {
    name: 'Open',
    description: 'The vehicle has fire hatches equal to its passenger capacity. Passengers Can be targeted for ranged attacks. Count as physically present on the battlefield (e.g., Psykers can manifest powers). Measure ranges from the transport hull. Benefit from cover if the transport does. Cannot participate in melee combat while inside the vehicle. Can always make a 6" Charge move after disembarking, if the vehicle moved up to 12".',
  },
  'outflank': {
    name: 'Outflank',
    description: 'When arriving from reserves, the unit may also be deployed along the side edges of the battlefield. Limitations Units may not be deployed in the opponent\'s deployment zone. Units may not be deployed on the side edges on turn 1.',
  },
  'parry': {
    name: 'Parry',
    description: 'Melee attacks against the model suffer a -1 penalty to hit rolls.',
  },
  'regeneration': {
    name: 'Regeneration({X})',
    description: 'The model regains {X} wounds at the start of each Reinforcement phase.',
  },
  'retribution': {
    name: 'Retribution({X})',
    description: 'When the model is hit by a melee attack, it inflicts 1 automatic hit with Strength: U AP: 0 D: 1 against the attacking unit, to a maximum of {X} automatic hits per Battle round. If a unit contains multiple models with this rule, pool all instances of Retribution({X}) together.',
  },
  'squadron': {
    name: 'Squadron',
    description: 'Each model in the selection becomes an independent unit during deployment and remains an independent unit for the rest of the game.',
  },
  'stealth': {
    name: 'Stealth',
    description: 'The model always counts as being in Heavy cover except when targeted by a Charge.',
  },
  'swarm': {
    name: 'Swarm',
    description: "All attacks that target this unit have their Damage reduced to 1 if it was higher. Attacks with the \"Blast(x)\" ability use the unit's remaining Wounds (instead of the number of models) to determine the amount of hits they can generate.",
  },
  'tank hunter': {
    name: 'Tank Hunter',
    description: 'A single armor penetration roll against a vehicle or wound roll against a Monstrous creature can be re-rolled. If multiple models in a unit have the same weapon with this rule, the corresponding hit rolls can be made together. In this case, one roll per model may be re-rolled.',
  },
  'terrifying': {
    name: 'Terrifying({X})',
    description: 'Enemy units within 6" suffer {X} Leadership.',
  },
  'use cover': {
    name: 'Use Cover',
    description: 'Models benefiting from cover impose an additional -1 penalty to hit rolls for ranged attacks.',
  },
  'unique': {
    name: 'Unique',
    description: 'The weapon or wargear may only be included once per army.',
  },
  'unyielding': {
    name: 'Unyielding',
    description: 'Ranged Combat Shoot Heavy weapons with a Move & Shoot order. Can always fire Rapid Fire weapons up to full range. Fire all weapon types at a -1 hit penalty when executing a Charge order. Limitations Cannot receive the Advance order. Cannot pursue fleeing units in close combat.',
  },
  'vanguard': {
    name: 'Vanguard',
    description: 'At the start of the first battle round, the unit can: Move 6" if deployed on the battlefield. Move 12" if deployed in a dedicated transport vehicle. Simultaneous Units: If both players have Vanguard units, alternate activating them, starting with the player who deployed first.',
  },
  // New in the sheets (Unwise, 2026-10): the ward save as an ability with a value, replacing the sentences "The model gains a 5+ ward save".
  'ward': {
    name: 'Ward({X})',
    description: 'The model has a {X} ward save.',
  },
  'warded': {
    name: 'Warded',
    description: 'The model gains a 6+ ward save, or improves an existing ward save by +1 (to a maximum of 4+). Cumulative with itself.',
  },
}

export const ADDITIONAL_CORE_SPECIAL_RULES: Record<string, RuleEntry> = {
  // Core Rules 1.278, "Disorderly Charge": a term other rules refer to (a unit arriving from Deep Strike may only perform one).
  'disorderly charge': {
    name: 'Disorderly Charge',
    description: 'Some rules refer to a unit only being able to perform a "Disorderly Charge". In this case, the unit may only select a single target for its Charge order and does not gain any Charge bonus or other benefit for charging.',
  },
  // Vehicle
  'fire hatches': {
    name: 'Fire Hatches({X})',
    description: 'The vehicle has {X} fire hatches. Each fire hatch allows one passenger to fire their weapon when the unit activates.',
  },
  // Core Rules L714-718 ("Jump Pack Infantry" type) + designer confirmation (2026-06-12):
  // the "Jump pack" ability referenced standalone at L551 and L1331 is the package granted
  // by the "Jump Pack Infantry" unit type.
  'jump pack': {
    name: 'Jump Pack',
    description: 'The model ignores terrain and vertical movement costs, and gains the "Deep Strike" special rule (the package granted by the "Jump Pack Infantry" unit type).',
  }
} 

/**
 * Codex rules explained on hover or tap, by name. Their text is the one the codex prints on its Index tab (factionIndexRules.ts), filled in below.
 * It used to be a second, shortened version written here by hand, and it had gone stale: the Mark of Tzeentch still made every Character model a
 * psyker, when the sheet had long said "from the HQ slot" (found 2026-12-26).
 */
export const FACTION_SIGNATURE_RULES: Record<string, RuleEntry> = Object.fromEntries([
  'Shield Host', 'Canticles of the Omnissiah', 'Choir Master', 'Monotask', 'Acts of Faith', 'Shield of Faith', 'Mark of Khorne',
  'Mark of Nurgle', 'Mark of Slaanesh', 'Mark of Tzeentch', 'Combat Drugs', 'Power Through Pain', 'Battle Focus', 'Ambush',
  'Shrouding', 'True Grit', 'Eye of the Ancestors', 'Steady Advance', 'Void Armor', 'Reanimation Protocols', 'Dakka Dakka Dakka',
  'Mob', 'Ramshackle', 'Waaagh!', 'They Shall Know No Fear', 'Supporting Fire', 'Instinctive Behaviour', 'Synapse',
].map(name => [name.toLowerCase(), { name, description: '' }]));

export const ESCALATION_RULES: Record<string, RuleEntry> = {
  // ── Escalation supplement (Gargantuan Creatures & Super-heavy Vehicles) ──────
  'strength d': {
    name: 'Strength "D"',
    description: 'Instead of the regular tables for wounding creatures and vehicles: a to wound roll of 2+ is always successful; an armor penetration roll of 2+ is always a penetrating hit (Core Rules 1.50: Strength D no longer automatically penetrates vehicles with AV 10 or less). If the armor penetration roll was high enough to actually cause a penetrating hit (treat Strength: D as Strength: 10), you cause an automatic Critical Hit in addition to your actual rolls.',
  },
  'gargantuan creature': {
    name: 'Gargantuan Creature',
    description: '', // on the Escalation Index
  },
  'super-heavy vehicle': {
    name: 'Super-heavy Vehicle',
    description: '', // on the Escalation Index
  }
}

/**
 * The Core Rules' own glossary text (src/data/coreRules.generated.json, made from the rulebook by scripts/gen_core_rules.cjs)
 * replaces the hand-written description of every Core rule it covers, so a new Core Rules version only needs the script run.
 * A rule the rulebook has and this file lacks is added. What stays hand-written: the names, the codex rules a datasheet prints
 * (CODEX_WEAPON_ABILITIES) and everything else below, which overrides these in RULES — Core Rules FAQ 5: "Specific rules from the
 * Codex override general rules from the Core Rules".
 * The rulebook writes the parameter as "x+", "+x", "-x" or "X+"; here it is {X}, which carries the sign and the plus itself.
 * No lookbehind in the pattern: Safari before 16.4 fails to parse the whole bundle on one (see equipMods.ts).
 */
function applyGeneratedCoreRules(target: Record<string, RuleEntry>, generated: Record<string, string>) {
  for (const [docName, text] of Object.entries(generated)) {
    const base = docName.replace(/\s*\(.*$/, '').replace(/!$/, '').trim();
    const key = base.toLowerCase().replace(/\s+/g, ' ');
    const own = docName.includes('(') ? new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\([+-]?[xX]\\+?\\)', 'g') : null;
    let description = own ? text.replace(own, base + '({X})') : text;
    // "roll x amount of dice" / "used x amount of times": the rulebook's wording, which reads badly with a number in it ("2 amount of times").
    description = description.replace(/(^|[^A-Za-z(])[+-]?[xX]\+?(?![A-Za-z])/g, '$1{X}').replace(/\{X\} amount of /g, '{X} ');
    if (target[key]) target[key] = { ...target[key], description };
    else target[key] = { name: docName.includes('(') ? base + '({X})' : docName, description };
  }
}
applyGeneratedCoreRules(CORE_WEAPON_ABILITIES, CORE_GEN.weaponAbilities);
applyGeneratedCoreRules(CORE_MODEL_ABILITIES, CORE_GEN.modelAbilities);

/** Rules told in the words of a codex's Index: rule key -> its rows. Translated row by row, like every other sheet text (abilityTexts.<lang>.json). */
const INDEX_WORDED: Record<string, string[]> = {};
for (const r of Object.values(FACTION_INDEX_RULES).flat()) {
  const key = r.name.trim().toLowerCase();
  const entry = CODEX_WEAPON_ABILITIES[key] ?? FACTION_SIGNATURE_RULES[key] ?? ESCALATION_RULES[key];
  if (!entry || INDEX_WORDED[key]) continue;
  INDEX_WORDED[key] = [r.text.trim(), ...(r.more ?? [])];
  entry.description = INDEX_WORDED[key].join('\n');
}

export const RULES: Record<string, RuleEntry> = {
  ...CORE_WEAPON_ABILITIES,
  ...CODEX_WEAPON_ABILITIES,
  ...CORE_WEAPON_TYPES,
  ...CORE_MODEL_ABILITIES,
  ...ADDITIONAL_CORE_SPECIAL_RULES,
  ...FACTION_SIGNATURE_RULES,
  ...ESCALATION_RULES
};

/**
 * Command Phase Orders + Meta Orders — Custom40k Core Rules §3 ("3. Command Phase" → "Types of
 * Orders" / "Meta Orders"), verbatim. Universal to every faction (the Order system, not a
 * per-unit ability), so it never surfaces through the RULES glossary above — that only scans
 * text that actually appears in a unit's own abilities/weapon text, and no datasheet restates
 * "Advance: ..." in its own abilities. Added as its own Print View reference card 2026-08-29
 * (player-survey request, phrased as "imperial guard officer orders" — the Orders system itself
 * is faction-agnostic; an IG Officer/Colonel only grants EXTRA order tokens of these same 6
 * types, it doesn't add new named orders of its own).
 */
export interface OrderEntry {
  name: string;
  prerequisite: string | null;
  effect: string[];
}

export const COMMAND_ORDERS: OrderEntry[] = [
  {
    name: 'Advance',
    prerequisite: 'The unit is not engaged in melee combat.',
    effect: [
      'It may move up to its Movement value.',
      'It may make a further, up to 1D6" Advance move.',
      'It may declare any number of enemy units it can see as targets for ranged attacks.',
      'Ranged targets may make use of the "Take Cover" meta order.',
      'It may fire Assault, Pistol, or Grenade weapons with a –1 to hit penalty after moving.',
      'It may cast basic psychic powers and similar effects (incantations, prayers, …) at any point during the activation.',
    ],
  },
  {
    name: 'Charge',
    prerequisite: 'The unit is not engaged in melee combat.',
    effect: [
      'It may move up to its Movement value (but max 12").',
      'It may declare any number of enemy units it can see as targets for ranged attacks.',
      'Ranged targets may make use of the "Take Cover" meta order.',
      'It may fire Assault, Pistol, and Grenade weapons with a –1 to hit penalty after moving.',
      'It may declare any number of enemy units it can see as targets for a Charge move.',
      'Charge targets may make use of "Defensive Fire" or "Hold your Ground" meta orders.',
      'It may make a further, up to 6" Charge move in a straight line, if it can get into direct base contact with any of these enemy units.',
      'It must select either +1 Attack or +1 Initiative for all models as a Charge bonus.',
      'It resolves the Fight order.',
      'It may cast basic psychic powers and similar effects (incantations, prayers, …) at any point during the activation.',
    ],
  },
  {
    name: 'Escape',
    prerequisite: 'The unit is already engaged in melee combat.',
    effect: [
      'It receives 1 automatic hit from each enemy model in attack range.',
      'It gains two Battleshock tokens and flees.',
      'Instead of being allowed to pursue as normal, enemy units have to remain in melee combat if there are other units of yours remaining in base contact with them and resolve the melee as if all units involved had the Fight order.',
      'If there are no friendly units anymore, enemy units lose their order, count as activated and may only consolidate.',
    ],
  },
  {
    name: 'Fight',
    prerequisite: 'The unit is already engaged in melee combat.',
    effect: [
      'The melee is resolved (see Melee combat) as if all units involved had the Fight order.',
      'It may cast basic psychic powers and similar effects (incantations, prayers, …) during its initiative step.',
      'It removes all orders from units participating in this melee.',
    ],
  },
  {
    name: 'Move & Shoot',
    prerequisite: 'The unit is not engaged in melee combat.',
    effect: [
      'It may move up to its Movement value.',
      'It may declare any number of enemy units it can see as targets for ranged attacks.',
      'Ranged targets may make use of the "Take Cover" meta order.',
      'It may fire any ranged weapon except Heavy types after moving.',
      'It may cast basic and normal psychic powers and similar effects (incantations, prayers, …) at any point during the activation.',
    ],
  },
  {
    name: 'Stand & Shoot',
    prerequisite: 'The unit is not engaged in melee combat.',
    effect: [
      'It may not move.',
      'It may declare any number of enemy units it can see as targets for ranged attacks.',
      'Ranged targets may make use of the "Take Cover" meta order.',
      'It may fire any ranged weapon, including Heavy types.',
      'It reduces the total hit penalty for ranged attacks by 1.',
      'It may cast all types of psychic powers and similar effects (incantations, prayers, …) at any point during the activation.',
    ],
  },
];

export const META_ORDERS: OrderEntry[] = [
  {
    name: 'Acute Senses',
    prerequisite: 'The unit has the Acute Senses ability and an enemy unit is deployed from reserves within 12" of it.',
    effect: [
      'It may immediately fire at the enemy unit as if it had received a Stand & Shoot order.',
      'The attack resolves after the enemy unit has been deployed and before it takes another action.',
    ],
  },
  {
    name: 'Counter-Attack',
    prerequisite: 'The unit has the Counter-Attack ability, is declared as a target for a charge move and after the charging unit has declared all charge targets.',
    effect: [
      'It is treated as having successfully executed a Charge order.',
      'It must choose a Charge bonus before the attacker does so and additionally gains effects from equipment or special rules triggered by a Charge.',
    ],
  },
  {
    name: 'Defensive Fire',
    prerequisite: 'The unit is declared as a target for a charge move or Tank Shock and after the charging unit has declared all charge targets OR an enemy Flyer has been placed on the battlefield.',
    effect: [
      'It may fire ranged weapons at the attacking unit with a –1 to hit penalty.',
      'It may cast basic and normal psychic powers and similar effects (incantations, prayers, …) at the attacking unit or itself.',
      'The attacker automatically passes any Leadership test during Defensive Fire.',
    ],
  },
  {
    name: 'Disorderly Charge',
    prerequisite: 'Some rules refer to a unit only being able to perform a "Disorderly Charge".',
    effect: [
      'In this case, the unit may only select a single target for its Charge order and does not gain any Charge bonus or other benefit for charging.',
    ],
  },
  {
    name: 'Hold Your Ground',
    prerequisite: 'The unit is declared as a target for a charge move and after the charging unit has declared all charge targets.',
    effect: [
      'It negates the attacker\'s Charge bonus.',
      'If multiple units are charged at the same time, at least 50% of them have to use Hold Your Ground in order to negate the attacker\'s Charge bonus.',
    ],
  },
  {
    name: 'Take Cover',
    prerequisite: 'The unit is selected as a target for a ranged attack, psychic power or similar effect (incantations, prayers, …).',
    effect: [
      'It gains a +1 bonus to Saving throws against ranged attacks until the enemy\'s activation ends.',
      'Ranged attacks against it reduce their AT by 1 (to a minimum of 0) until the enemy\'s activation ends.',
    ],
  },
];

/**
 * Normalise an ability token for glossary lookup — exported so the structured query layer
 * (engine/specialRules.ts) reuses the exact same "Name(param)" extraction (e.g.
 * "Rending(4+)" -> { key: 'rending', param: '4+' }) instead of re-implementing it.
 */
/**
 * Shorthand the codices use consistently for a Core Rules ability. These are house style, not
 * typos — the .ods writes them this way on many sheets — so they are resolved here rather than
 * rewritten in the data, which keeps future imports working and leaves the printed text alone.
 */
const RULE_ALIASES: Record<string, string> = {
  'overheat': 'overheating',      // Core Rules L1413 "Overheating"; every codex writes "Overheat"
  'indirect fire': 'indirect',    // Core Rules L1402 "Indirect"
  'armor piercing': 'piercing',   // The authors renamed Armor piercing(x+) to Piercing(x+) in every sheet (2026-10). Both names are kept: sheets and saved data move at different times.
  'objective secured!': 'objective secured', // Can be written either way
  'deepstrike': 'deep strike',    // Duplicated rule
  'favored enemy': 'favoured enemy', // Americans...
  'armourbane': 'armorbane',      // Americans...
  'lance': 'armorbane',           // Old name of Armorbane({X}) (Core Rules 1.279 merged them)
  'infiltrate': 'infiltrator',
  'hit and run': 'hit & run',       // Custodes, Swiftsilver Talon
  'combat squad': 'combat squads'    // Tyranids, Swarming Masses
};
const resolveAlias = (k: string) => RULE_ALIASES[k] ?? k;

/** Split "Rending(4+)" into key + param. No restriction-sentence handling — see normaliseKey. */
function splitToken(t: string): { key: string; param: string | null } {
  const m = t.trim().match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  return m
    ? { key: m[1].trim().toLowerCase(), param: m[2].trim() }
    : { key: t.trim().toLowerCase(), param: null };
}

/**
 * Turn one raw ability token into a glossary key + parameter.
 *
 * Ability tokens are comma-separated, but the codices routinely append a restriction sentence to
 * one of them rather than putting it elsewhere — "Armorbane. Only for Warpsmiths",
 * "Poison(4+). Painboy only.", "Soul Burn(5+) Forge World Ryza only.", or just a stray trailing
 * period ("Unwieldy."). Matching only the whole token silently dropped the ability on 26 weapons
 * across 10 factions: no glossary link, and invisible to every engine query. So try, in order:
 * the whole token, the part before the first period, then a leading "Name(param)" prefix.
 */
export function normaliseKey(raw: string): { key: string; param: string | null } {
  const trimmed = raw.trim();

  const direct = splitToken(trimmed);
  const directKey = resolveAlias(direct.key);
  if (Object.prototype.hasOwnProperty.call(RULES, directKey)) {
    return { key: directKey, param: direct.param };
  }

  const head = trimmed.split('.')[0].trim();
  if (head && head !== trimmed) {
    const h = splitToken(head);
    const hk = resolveAlias(h.key);
    if (Object.prototype.hasOwnProperty.call(RULES, hk)) return { key: hk, param: h.param };
  }

  // "Soul Burn(5+) Forge World Ryza only." — restriction appended with no separating period.
  const lead = trimmed.match(/^([A-Za-z][A-Za-z '-]*?)\s*\(([^)]+)\)/);
  if (lead) {
    const lk = resolveAlias(lead[1].trim().toLowerCase());
    if (Object.prototype.hasOwnProperty.call(RULES, lk)) return { key: lk, param: lead[2].trim() };
  }

  return { key: directKey, param: direct.param };
}

// ── Translating the glossary ──────────────────────────────────────────────────
// The rules glossary is the text players actually read — it is what a weapon's abilities and the
// Core Rules screen show. It lives here rather than in the i18n tables because this is its source
// of truth, so translations are layered on top instead: one key per field, edited from the admin
// Translations tab like any other string. This module deliberately imports nothing (the wiki
// compiles it too), so i18n pushes the language and the overrides in rather than being read out.

/** Translation key for a glossary field, e.g. "rule.melta.name" / "rule.melta.desc". */
export const ruleKey = (key: string, field: 'name' | 'desc') => `rule.${key}.${field}`;

/** Every glossary string, keyed for the translation editor. */
export function ruleStrings(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(RULES)) {
    out[ruleKey(key, 'name')] = entry.name;
    // An Index text is translated with the sheet texts, not a second time here.
    if (!INDEX_WORDED[key]) out[ruleKey(key, 'desc')] = entry.description;
  }
  return out;
}

let RULE_LANG = 'en';
let RULE_OVERRIDES: Partial<Record<string, Record<string, string>>> = {};
/** Set by i18n whenever the reader's language changes. */
export function setRuleLanguage(language: string) { RULE_LANG = language; }
export function getRuleLanguage(): string { return RULE_LANG; }
/** Set by i18n when the admin-edited translations arrive from the DB. */
export function setRuleOverrides(o: Partial<Record<string, Record<string, string>>> | null | undefined) {
  RULE_OVERRIDES = o ?? {};
}

/** Glossary descriptions that ship with the app for the languages that have no admin-edited copy
 *  in the database. Rule NAMES stay English (they are the keywords printed on every datasheet). */
const BUILTIN_DESC: Record<string, Record<string, string>> = { es: ES_DESC, ru: RU_DESC, ja: JA_DESC };
/** Datasheet ability texts, keyed by `abilityKey(englishText)`; the admin-edited overrides win over these. */
const BUILTIN_AB: Record<string, Record<string, string>> = { de: AB_DE, es: AB_ES, ru: AB_RU, ja: AB_JA };

/** The built-in translation of a glossary string ("rule.<key>.desc"), if the app ships one. */
export function builtinRuleString(language: string, fullKey: string): string | undefined {
  if (fullKey.startsWith('ab.')) return BUILTIN_AB[language]?.[fullKey];
  const m = fullKey.match(/^rule\.(.+)\.desc$/);
  return m ? BUILTIN_DESC[language]?.[m[1]] : undefined;
}

/** The translated text of a rule told in its codex's words (see INDEX_WORDED), or null when the rule is not one of them. */
export function indexWorded(key: string): string | null {
  return INDEX_WORDED[key]?.map(localiseAbility).join('\n') ?? null;
}

/** The translated text for a glossary field, or the English original when there is none. */
function localised(key: string, field: 'name' | 'desc', fallback: string): string {
  if (field === 'desc' && INDEX_WORDED[key]) return indexWorded(key)!;
  const found = RULE_OVERRIDES[RULE_LANG]?.[ruleKey(key, field)]
    || (field === 'desc' ? BUILTIN_DESC[RULE_LANG]?.[key] : undefined);
  if (!found) return fallback;
  // Japanese: the names inside the translated prose go into katakana too (src/utils/jaProse.ts).
  return RULE_LANG === 'ja' && field === 'desc' ? jaProse(found) : found;
}

/**
 * Translation key for a datasheet ability, derived from the English text itself (FNV-1a, base36).
 *
 * Keying by content rather than by unit and position is what makes this survive the codex: the same
 * sentence written on forty datasheets is translated once, reordering a unit's abilities changes
 * nothing, and when the creator EDITS the English the key changes — so the stale translation simply
 * stops applying and the reader sees the new English instead of the old text in their language.
 * Getting the fresh original is the safe failure; showing a confidently wrong translation is not.
 */
export function abilityKey(text: string): string {
  let h = 0x811c9dc5;
  const s = text.trim();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `ab.${(h >>> 0).toString(36)}`;
}

/** The sentences of a line of rules text. The space after each one is what is cut, so putting them back together gives the same line. */
const sentences = (line: string): string[] => line.replace(/([.!?]["”)]?)\s+(?=["A-Z])/g, '$1\u0000').split('\u0000');
/** Only names ("Flayed Ones", "Boss, Mek, Painboy", "Plague Surgeon:"): the same in every language. */
const onlyNames = (text: string): boolean => /^[A-Z]/.test(text) && !/[.!?]|(^|[\s(])[a-z]{3,}/.test(text);

/**
 * A rules text in the active language, or null when some part of it has no translation. A text is looked up whole; then "Name: sentence" by its sentence
 * (a named item, Trait, Mark or archetype printed with its sheet's words); then line by line and sentence by sentence. So a sentence is translated ONCE
 * wherever a sheet repeats it, and an author who edits one line of an archetype does not send the whole archetype back to English.
 */
function translated(text: string): string | null {
  const has = (s: string) => { const k = abilityKey(s); return RULE_OVERRIDES[RULE_LANG]?.[k] || BUILTIN_AB[RULE_LANG]?.[k]; };
  const whole = has(text) || has(`- ${text}`)?.replace(/^\s*-\s*/, '') || (/[.!?:"]$/.test(text) ? undefined : has(`${text}.`)?.replace(/[.。]$/, ''));
  if (whole) return whole;
  // A row of a table tab: "Name (When: ...; Cost: ...): effect" (Acts of Faith, Blood Tithe). The words between the brackets are translated one by one.
  const [, title, facts, effect] = /^([^:(\n]{1,70}) \(([A-Z][\w ]*: [^()\n]+)\): ([\s\S]+)$/.exec(text) ?? [];
  const does = effect ? translated(effect) : null;
  if (does) return `${title} (${facts.split('; ').map(x => x.split(': ').map(p => translated(p) ?? p).join(': ')).join('; ')}): ${does}`;
  if (/\n|^\s*-\s/.test(text)) {
    const out = text.split('\n').map(line => { const rest = line.replace(/^\s*-\s+/, '').trim(), t = rest ? translated(rest) : ''; return t === null ? null : (/^\s*-\s/.test(line) ? '- ' : '') + t; });
    return out.includes(null) ? null : out.join('\n');
  }
  if (onlyNames(text)) return text;
  const [, name, said] = /^([^:.\n]{1,70}): (.+)$/.exec(text) ?? [];
  const own = said ? translated(said) : null;
  if (own) return `${name}: ${own}`;
  const parts = sentences(text);
  if (parts.length < 2) return null;
  const out = parts.map(translated);
  return out.includes(null) ? null : out.join(RULE_LANG === 'ja' ? '' : ' ');
}

/** The translated datasheet ability, or the English original when there is none. */
export function localiseAbility(raw: string): string {
  // Data fields are optional at runtime (an Armory item with no desc): hand them back untouched
  // rather than crash the modal that renders them (GH#199).
  if (typeof raw !== 'string') return raw;
  const found = translated(raw);
  if (!found || found === raw) return raw;
  return RULE_LANG === 'ja' ? jaProse(found) : found;
}

/**
 * Returns the generic (non-parameterized) form of a rule — for reference glossaries
 * where "Terrifying(-1)" and "Terrifying(-2)" should collapse into one "Terrifying(X)" entry.
 */
export function lookupRuleGeneric(token: string): { displayName: string; description: string } | null {
  const { key } = normaliseKey(token);
  const entry = RULES[key];
  if (!entry) return null;
  const clean = (s: string) => s.replace(/\{X\}/g, 'X');
  return {
    displayName: clean(localised(key, 'name', entry.name)),
    description: clean(localised(key, 'desc', entry.description)),
  };
}

/**
 * Look up a weapon profile's `type` string against the "Weapon types" glossary
 * (Assault, Grenade, Heavy, Melee, Pistol, Rapid Fire). Unlike ability tokens
 * ("Ammo(2)"), weapon types carry a trailing shot count with no parentheses
 * ("Rapid Fire 1", "Assault 2", "Heavy 1") — strip it before matching the key.
 */
export function lookupWeaponType(raw: string): { displayName: string; description: string } | null {
  const { key } = normaliseKey(raw.trim().toLowerCase().replace(/\s+\d+$/, ''));
  const entry = RULES[key];
  if (!entry) return null;
  return {
    displayName: localised(key, 'name', entry.name),
    description: localised(key, 'desc', entry.description),
  };
}

/** Returns legacy defaults for rules updated with {X} params */
const LEGACY_PARAMS: Record<string, string> = {
  // A bare "Armorbane" is the pre-1.279 fixed +3; datasheets are moved to Armorbane(3) by the unit update.
  'armorbane': '3'
};
const getLegacyParam = (k: string) => LEGACY_PARAMS[k] ?? null;

/** Look up a single ability token. Returns null if not in the glossary. */
export function lookupRule(token: string): { displayName: string; description: string } | null {
  const { key, param } = normaliseKey(token);
  const entry = RULES[key];
  if (!entry) return null;

  const effective = param || getLegacyParam(key);
  // The sheets write Lance(+2); a template that already says "+{X}" must not print "++2".
  const sub = (s: string) => effective ? s.replace(/\+\{X\}/g, '+' + effective.replace(/^\+/, '')).replace(/\{X\}/g, effective) : s;
  return {
    displayName: sub(localised(key, 'name', entry.name)),
    description: sub(localised(key, 'desc', entry.description)),
  };
}

/** Other spellings of a rule's name in the sheets -> the Core Rules name. Only names the Core Rules leave no doubt about. */
const ABILITY_SPELLINGS: Record<string, string> = {
  'ammunition': 'Ammo',
  'armor piercing': 'Piercing',
  'armour piercing': 'Piercing',
  'armor pierching': 'Piercing',
  'extra attacks': 'Extra Attack',
};
/** Is the WHOLE text one rule of the glossary ("Limit(4)", "Blood Drinker")? Unlike normaliseKey, nothing may be left over. */
function isOneRule(t: string): boolean {
  const { key } = splitToken(t);
  return Object.prototype.hasOwnProperty.call(RULES, resolveAlias(key)) || key in ABILITY_SPELLINGS;
}
/** "Limit(4) Sunder(1)" -> ["Limit(4)", "Sunder(1)"]: only when every piece is a rule, so a sentence or a restriction is left alone. */
function splitRun(t: string): string[] | null {
  if (isOneRule(t)) return [t];
  for (const m of t.matchAll(/\s+(?![^(]*\))/g)) {
    const left = t.slice(0, m.index);
    if (!isOneRule(left)) continue;
    const right = splitRun(t.slice(m.index! + m[0].length));
    if (right) return [left, ...right];
  }
  return null;
}
/**
 * A weapon's ability list as the rules mean it, whatever way the sheet typed it: a missing comma ("Limit(4) Sunder(1)", which hid the
 * second ability), a space before the value ("Ammo (1)") or another spelling of the name ("Armour piercing(5+)", "Extra Attacks(2)").
 * A text with nothing to correct comes back unchanged.
 */
export function normaliseAbilityList(text: string): string {
  let changed = false;
  const out = text.split(/,(?![^(]*\))/).flatMap(raw => {
    const t = raw.trim();
    const run = splitRun(t);
    if (!run) return [t];
    if (run.length > 1) changed = true;
    return run.map(r => {
      const m = r.match(/^(.+?)(\s*)(\([^)]*\))?$/)!;
      const name = ABILITY_SPELLINGS[m[1].trim().toLowerCase()] ?? m[1].trim();
      // only a value closes up to the name: "(see Troupe)" is a reference and keeps its space
      const gap = m[3] && !/^\([+-]?\d+\+?["”]?\)$/.test(m[3]) ? m[2] : '';
      if (name !== m[1] || gap !== m[2]) changed = true;
      return name + gap + (m[3] ?? '');
    });
  });
  return changed ? out.filter(Boolean).join(', ') : text;
}

/**
 * Parse an ability string into renderable parts.
 *
 * Two formats exist in the data:
 *  1. "Name: description text" — custom rule with its own description
 *  2. "Rule1, Rule2(x), Rule3" — comma-separated list of core rule references
 */
export interface AbilityPart {
  displayName: string;
  description: string | null;
  isCustom: boolean;
}

export function parseAbility(raw: string): AbilityPart[] {
  const trimmed = localiseAbility(raw).trim();

  // Detect "Name: Description" format: colon-space before a long description
  // Heuristic: colon occurs in the first 60 chars and there's substantial text after it
  const colonIdx = trimmed.indexOf(': ');
  if (colonIdx > 0 && colonIdx < 70 && trimmed.length - colonIdx > 10) {
    const name = trimmed.slice(0, colonIdx).trim();
    const desc = trimmed.slice(colonIdx + 2).trim();
    return [{ displayName: name, description: desc, isCustom: true }];
  }

  // Otherwise: comma-separated rule tokens
  return normaliseAbilityList(trimmed).split(',').map(token => {
    const t = token.trim();
    if (!t) return null;
    const found = lookupRule(t);
    if (found) {
      // normaliseKey now resolves a token that carries a restriction sentence
      // ("Armorbane. Only for Warpsmiths"). Keep the WHOLE token as the label so the
      // restriction stays on screen — only the description comes from the glossary.
      const carriesRestriction = /\.\s*\S/.test(t) || /\)\s+\S/.test(t);
      return {
        displayName: carriesRestriction ? t.replace(/\s+$/, '') : found.displayName,
        description: found.description,
        isCustom: false,
      };
    }
    return { displayName: t, description: null, isCustom: false };
  }).filter(Boolean) as AbilityPart[];
}

/**
 * A rule that comes as a name and its text (an Army Trait, or a rule the Trait gives). A datasheet's own line is translated whole, "Name: text";
 * a Trait's sentence by itself.
 */
export function parseNamedAbility(name: string, desc: string | undefined): AbilityPart[] {
  if (!desc) return parseAbility(name);
  const line = `${name}: ${desc}`;
  return localiseAbility(line) !== line ? parseAbility(line) : [{ displayName: name, description: localiseAbility(desc), isCustom: true }];
}
