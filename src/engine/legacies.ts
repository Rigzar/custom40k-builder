import type { StructuredNote } from './archetypes/base';
import type { FactionData, Power } from '../types/data';
import { CSM_LEGACY_NOTES } from './codex_csm/legacies';

const FACTION_LEGACY_NOTES: Record<string, Record<string, StructuredNote[]>> = {
  chaos_space_marines: CSM_LEGACY_NOTES,
};

export function getLegacyStructuredNotes(
  faction: string,
  legacyName: string,
): StructuredNote[] | undefined {
  return FACTION_LEGACY_NOTES[faction]?.[legacyName];
}

const GRANTS_POWER = /All Psykers know the "([^"]+)" psychic power in addition/i;

/**
 * A group of the psychic sheet that only lists what the Legacies give, one power each (Grey Knights "Legacy", Genestealer Cults "Legacy Psychic
 * Powers"): no psyker chooses it as its discipline.
 */
export function isLegacyPowerList(codex: Pick<FactionData, 'legacies' | 'disciplines'>, discipline: string): boolean {
  const given = new Set((codex.legacies ?? []).map(l => GRANTS_POWER.exec(l.desc ?? '')?.[1]));
  const powers = codex.disciplines?.[discipline] ?? [];
  return powers.length > 0 && powers.every(p => given.has(p.name));
}

/**
 * The powers every psyker of the detachment knows because of its Legacies, read from the Legacy's own sentence: "All Psykers know the "Aegis Eternal"
 * psychic power in addition." (Grey Knights, Genestealer Cults). The power itself is the one the codex prints in its disciplines. Both Legacies count
 * when the army has two (Genestealer Cults "Splinter Cult").
 */
export function legacyPowers(codex: Pick<FactionData, 'legacies' | 'disciplines'>, legacies: ReadonlyArray<string | undefined>): Array<{ discipline: string; power: Power }> {
  return legacies.flatMap(name => {
    const known = GRANTS_POWER.exec(codex.legacies?.find(l => l.name === name)?.desc ?? '')?.[1];
    if (!known) return [];
    for (const [discipline, list] of Object.entries(codex.disciplines ?? {})) {
      const power = list.find(p => p.name === known);
      if (power) return [{ discipline, power }];
    }
    return [];
  });
}
