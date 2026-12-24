import { readFileSync } from 'node:fs';
/** The big screens are split over several files; a guard that reads their source has to read all of them, or it passes by looking at nothing. */
const PARTS: Record<string, string[]> = {
  'src/engine/resolver.ts': ['src/engine/loadout.ts', 'src/engine/weaponGroups.ts', 'src/engine/weaponBoosts.ts', 'src/engine/resolvedProfile.ts'],
  'src/components/UnitCard.tsx': ['src/components/UnitCardTables.tsx', 'src/components/unitCardIcons.ts'],
  'src/components/ArmoryModal.tsx': ['src/components/ArmoryRows.tsx', 'src/components/armoryPrices.ts'],
  'src/components/PrintView.tsx': ['src/components/PrintCards.tsx', 'src/components/PrintPages.tsx', 'src/components/printTheme.ts'],
};
export const source = (file: string): string => [file, ...(PARTS[file] ?? [])].map(f => readFileSync(f, 'utf8')).join('\n');
