/**
 * WHO EACH PRICE COLUMN OF AN ARMOURY IS FOR, as its own sheet heads it.
 *
 * Every armoury row carries at most two prices, `p_unit` (first column) and `p_char` (second). The sheets head those columns in eight different
 * ways and the app read them all as "unit / Character model", with an exception for each codex somebody had reported. So a Cryptek could buy
 * nothing from its Dynasty (one column, "POINTS CHARACTER"), a Kroot Shaper nothing from its Sept, and a Character model was sold, at the
 * squad's price, what the sheet closes to it with a "-" ("Items with a cost of "-" can not be selected").
 *
 * The heading is written here once and travels with each item (`ArmoryItem.columns`); `itemPrice` is the only reader of the two prices.
 * `scripts/check_armory_columns.ts` compares this table with the sheets. The wiki copies this file (types are its only import): keep it that way.
 */
import type { ArmoryItem, ArmoryColumns, FactionData } from '../types/data';

/** The 16 named Ork "Kustom Job" armory items (Armory.html, unit-gated by prose — "Vehicle only" /
 *  "Mek only" / "Walker only" / "Spanna only" / "Warbuggy only" — not by a structural data field, so
 *  there's no other way to identify them than this canonical name list). The "Waaagh! Coast
 *  Kustoms" Army Trait lets each be taken one additional time — see isOrkKustomJob's only caller. */
const ORK_KUSTOM_JOB_NAMES = new Set([
  'Bionik Oiler', 'Da Booma', 'Eavy armour cabin', 'Enhanced Runt-Sucker', 'Extra-Kustom Weapon',
  'Fortress on Wheels', 'Gyroscopic Whirlygig', 'More Dakka', 'Nitro Squigs', 'Press the Button',
  'Shokka Hull', 'Smoky Gubbinz', 'Souped-up Speshul', 'Squig-hide Tyres', 'Stompamatic Pistons',
  'Zzapkrumpaz',
]);

export function isOrkKustomJob(name: string): boolean {
  return ORK_KUSTOM_JOB_NAMES.has(name);
}

const LEGACY_CHARACTER = { legions: 'character' } as const;
type Table = { general?: ArmoryColumns; /** The Mark armouries. */ marks?: ArmoryColumns; /** Every Legacy armoury, or one by one. */ legions?: ArmoryColumns | Record<string, ArmoryColumns>;
  /** The veteran abilities, when not headed "POINTS / POINTS MONSTROUS CREATURES & VEHICLES". */ veterans?: ArmoryColumns };

/** Only the armouries that are NOT headed "POINTS / POINTS CHARACTER MODELS". */
export const ARMORY_COLUMNS: Record<string, Table> = {
  adeptus_custodes: { general: 'anyone', legions: 'anyone' },
  adeptus_mechanicus: LEGACY_CHARACTER,
  adeptus_sororitas: LEGACY_CHARACTER,
  chaos_daemons: { general: 'unit/greater daemon', marks: 'unit/greater daemon' },
  dark_eldar: LEGACY_CHARACTER,
  eldar: { general: 'psyker/autarch', legions: { Craftworld: 'character', Ynnari: 'psyker/autarch' } },
  imperial_navy: { veterans: 'unit/character' },
  inquisition: { veterans: 'unit/character' },
  leagues_of_votann: LEGACY_CHARACTER,
  necrons: { general: 'cryptek/lord', legions: 'character' },
  orks: LEGACY_CHARACTER,
  tau_empire: { general: 'unit/hq', legions: 'character' },
  tyranids: { general: 'basic/advanced bioform', legions: 'anyone' },
};

/** Writes each armoury's heading on its items. Vehicle equipment has one price column of its own (p_unit). */
export function applyArmoryColumns(data: Pick<FactionData, 'armory_general' | 'armory_marks' | 'armory_legions'>, key: string): void {
  const mark = (arm: Record<string, unknown> | undefined | null, columns: ArmoryColumns | undefined) => {
    for (const s of ['weapons', 'equipment', 'daemon_weapons']) {
      const list = arm?.[s];
      if (!Array.isArray(list)) continue;
      for (const a of list as ArmoryItem[]) {
        // Two tables inside a general armoury have one column of their own: "DAEMON WEAPONS: POINTS" and the Orks' "KUSTOM JOBS: POINTS".
        const c = s === 'daemon_weapons' || (key === 'orks' && isOrkKustomJob(a.name)) ? 'anyone' : a.category === 'veteran' ? ARMORY_COLUMNS[key]?.veterans : columns;
        if (c) a.columns = c;
      }
    }
  };
  const t = ARMORY_COLUMNS[key] ?? {};
  mark(data.armory_general as never, t.general);
  for (const a of Object.values(data.armory_marks ?? {})) mark(a as never, t.marks);
  for (const [name, a] of Object.entries(data.armory_legions ?? {})) mark(a as never, typeof t.legions === 'object' ? t.legions[name] : t.legions);
}

/** Whose price it is, as the sheet's heading names them. '' = one price for whoever may buy it. */
export type PriceBuyer = '' | 'unit' | 'character' | 'greater daemon' | 'cryptek' | 'lord' | 'psyker' | 'autarch' | 'hq' | 'basic bioform' | 'advanced bioform' | 'monster/vehicle';

/** Every price of an item with the buyer it is for, for a page that prints the armoury (the Codex reader, the wiki). A closed column ("-") is null. */
export function printedPrices(a: ArmoryItem): { buyer: PriceBuyer; points: number | null }[] {
  const first = a.p_unit ?? null, second = a.p_char ?? null, single = first ?? second;
  if (a.flat_price || a.category === 'vehicle' || a.columns === 'anyone') return [{ buyer: '', points: single }];
  if (a.columns === 'character') return [{ buyer: 'character', points: single }];
  if (a.category === 'veteran' && !a.columns) return [{ buyer: 'unit', points: first }, { buyer: 'monster/vehicle', points: a.p_veh ?? null }];
  const [one, two] = a.columns === 'basic/advanced bioform' ? ['basic bioform', 'advanced bioform'] : (a.columns ?? 'unit/character').split('/');
  return [{ buyer: one as PriceBuyer, points: first }, { buyer: two as PriceBuyer, points: second }];
}
