/**
 * The Allied Matrix of the Core Rules ("Allies"), row by row. Read by the army builder (alliedMatrix.ts) and by the wiki's Core Rules page, and
 * compared with the rulebook by scripts/check_core_rules_sections.cjs. Harlequins read the Eldar row and Knight Households the Imperial Guard one
 * (see FACTION_TO_CODE). No imports here: the wiki copies this file.
 */
export type Relationship = 'G' | 'Y' | 'R';

export const MATRIX: Record<string, Record<string, Relationship>> = {
  AdC: { AdC:'G', AdM:'G', AdS:'G', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'G', IN:'G', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  AdM: { AdC:'G', AdM:'G', AdS:'G', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'G', IN:'G', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  AdS: { AdC:'G', AdM:'G', AdS:'G', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'G', IN:'G', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  CD: { AdC:'R', AdM:'R', AdS:'R', CD:'G', CSM:'G', DaE:'R', Eld:'R', GK:'R', GSC:'R', IG:'R', IN:'Y', Inq:'Y', LoV:'R', Nec:'R', Ork:'R', SM:'R', Tau:'R', Tyr:'R' },
  CSM: { AdC:'R', AdM:'R', AdS:'R', CD:'G', CSM:'G', DaE:'R', Eld:'R', GK:'R', GSC:'Y', IG:'R', IN:'Y', Inq:'Y', LoV:'R', Nec:'R', Ork:'Y', SM:'R', Tau:'R', Tyr:'R' },
  DaE: { AdC:'R', AdM:'R', AdS:'R', CD:'R', CSM:'R', DaE:'Y', Eld:'Y', GK:'R', GSC:'R', IG:'R', IN:'Y', Inq:'Y', LoV:'R', Nec:'R', Ork:'Y', SM:'R', Tau:'R', Tyr:'R' },
  Eld: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'R', DaE:'Y', Eld:'G', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'R', Ork:'Y', SM:'Y', Tau:'Y', Tyr:'R' },
  GK: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'Y', Tau:'Y', Tyr:'R' },
  GSC: { AdC:'R', AdM:'R', AdS:'R', CD:'R', CSM:'Y', DaE:'R', Eld:'R', GK:'R', GSC:'G', IG:'R', IN:'Y', Inq:'Y', LoV:'R', Nec:'R', Ork:'R', SM:'R', Tau:'R', Tyr:'Y' },
  IG: { AdC:'G', AdM:'G', AdS:'G', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'G', IN:'G', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  IN: { AdC:'G', AdM:'G', AdS:'G', CD:'Y', CSM:'Y', DaE:'Y', Eld:'Y', GK:'Y', GSC:'Y', IG:'G', IN:'Y', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  Inq: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'Y', CSM:'Y', DaE:'Y', Eld:'Y', GK:'Y', GSC:'Y', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'Y', Tau:'Y', Tyr:'Y' },
  LoV: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'G', Nec:'Y', Ork:'Y', SM:'Y', Tau:'Y', Tyr:'R' },
  Nec: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'R', DaE:'R', Eld:'R', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'G', Ork:'Y', SM:'Y', Tau:'Y', Tyr:'R' },
  Ork: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'Y', DaE:'Y', Eld:'Y', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'G', SM:'Y', Tau:'Y', Tyr:'R' },
  SM: { AdC:'G', AdM:'G', AdS:'G', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'G', IN:'G', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'G', Tau:'Y', Tyr:'R' },
  Tau: { AdC:'Y', AdM:'Y', AdS:'Y', CD:'R', CSM:'R', DaE:'R', Eld:'Y', GK:'Y', GSC:'R', IG:'Y', IN:'Y', Inq:'Y', LoV:'Y', Nec:'Y', Ork:'Y', SM:'Y', Tau:'G', Tyr:'R' },
  Tyr: { AdC:'R', AdM:'R', AdS:'R', CD:'R', CSM:'R', DaE:'R', Eld:'R', GK:'R', GSC:'Y', IG:'R', IN:'R', Inq:'Y', LoV:'R', Nec:'R', Ork:'R', SM:'R', Tau:'R', Tyr:'G' },
};

/** The faction each code stands for. */
export const FACTION_LABELS: Record<string, string> = {
  AdC: 'Adeptus Custodes', AdM: 'Adeptus Mechanicus', AdS: 'Adeptus Sororitas', CD: 'Chaos Daemons', CSM: 'Chaos Space Marines', DaE: 'Dark Eldar',
  Eld: 'Eldar', GK: 'Grey Knights', GSC: 'Genestealer Cults', IG: 'Imperial Guard', IN: 'Imperial Navy', Inq: 'Inquisition', LoV: 'Leagues of Votann',
  Nec: 'Necrons', Ork: 'Orks', SM: 'Space Marines', Tau: 'Tau Empire', Tyr: 'Tyranids',
};
