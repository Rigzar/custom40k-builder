/**
 * Army-wide special rules per faction, in the words of the "Special rules" block of each codex sheet: the same generated table the app prints
 * (src/data/factionIndexRules.ts), with the tables a rule carries. This file holds only the TAG a rule is shown with and the order; it used to
 * hold a copy of every text, which went stale (Rigzar, 2026-11-13 and 2026-12-26).
 */
import { ARCHETYPE_TABLES, archetypeTablesOf, FACTION_INDEX_RULES, type ArchetypeTable } from '../vendor/src/data/factionIndexRules';

export type RuleTag = 'signature' | 'ally' | 'deployment' | 'weapon' | 'universal';

export interface ArmyRule {
  name: string;
  /** The paragraphs of the rule, each one translated by itself. */
  lines: string[];
  tag: RuleTag;
}

/** Rules without a tag here are shown as 'universal', after the others. */
const TAGS: Record<string, Record<string, RuleTag>> = {
  chaos_space_marines: { "Animosity of the Gods": 'signature', "Favored Units": 'signature', "Summoning": 'ally' },
  chaos_daemons: { "Animosity of the Gods": 'signature', "Favored Units": 'signature' },
  imperial_guard: { "Orders": 'signature' },
  grey_knights: { "Nemesis Warding Stave": 'weapon', "Teleport Strike": 'deployment' },
  adeptus_mechanicus: { "Canticles of the Omnissiah": 'signature', "Cognis": 'weapon', "Luminagen": 'weapon', "Tesla": 'weapon' },
  adeptus_sororitas: { "Acts of Faith": 'signature' },
  adeptus_custodes: { "Shield Host": 'signature', "Lightning Strike": 'deployment' },
  inquisition: { "Legendary Retinue": 'signature', "Authority of the Inquisition": 'signature' },
  imperial_navy: { "Legendary Retinue": 'signature', "Warrant of Trade": 'signature' },
  knight_households: { "Allegiance": 'signature', "The Peasant's Duty": 'signature' },
  assassins: { "Execution Force": 'ally', "Cults Abominatioe": 'ally' },
  eldar: { "Battle Focus": 'signature', "Shuriken": 'weapon', "Visitors of the Black Library": 'ally', "Webway Strike": 'deployment' },
  dark_eldar: { "Combat Drugs": 'signature', "Power through Pain": 'signature', "Visitors of the Black Library": 'ally', "Webway Raid": 'deployment' },
  harlequins: { "Shuriken": 'weapon', "Webway Strike": 'deployment' },
  tau_empire: { "Markerlight": 'signature' },
  necrons: { "Gauss": 'weapon', "Tesla": 'weapon', "Reanimation Protocols": 'signature' },
  orks: { "Mob": 'signature', "Tellyporta": 'deployment', "Waaagh!": 'signature' },
  tyranids: { "Synapse": 'signature' },
  genestealer_cults: { "Ambush": 'deployment' },
  leagues_of_votann: { "Eye of the Ancestors": 'signature' },
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const ORDER: RuleTag[] = ['signature', 'universal', 'weapon', 'deployment', 'ally'];

/** The tables the sheet prints for an archetype (Daemonkin: Blood Tithe, Dark Pledge...), the same ones the app shows in its army panel. */
export function archetypeTablesFor(factionKey: string, archetype: string): ArchetypeTable[] {
  const name = Object.keys(ARCHETYPE_TABLES).find(n => norm(n) === norm(factionKey));
  return name ? archetypeTablesOf(name, archetype) : [];
}

export function armyRulesOf(factionKey: string): ArmyRule[] {
  const sheet = Object.entries(FACTION_INDEX_RULES).find(([name]) => norm(name) === norm(factionKey))?.[1] ?? [];
  const tags = TAGS[factionKey] ?? {};
  return sheet
    .map(r => ({ name: r.name, lines: [r.text, ...(r.more ?? [])], tag: tags[r.name] ?? 'universal' as RuleTag }))
    .sort((a, b) => ORDER.indexOf(a.tag) - ORDER.indexOf(b.tag));
}
