import type { ArmoryItem } from '../vendor/src/types/data';
import { printedPrices, type PriceBuyer } from '../vendor/src/data/armoryColumns';
import { wp } from './loc';

const LABEL: Record<PriceBuyer, string> = {
  '': '', unit: '/model', character: '(char)', 'greater daemon': '(Greater Daemon)', cryptek: '(Cryptek)', lord: '(Lord)', psyker: '(Psyker)',
  autarch: '(Autarch)', hq: '(HQ)', 'basic bioform': '(basic bioform)', 'advanced bioform': '(advanced bioform)', 'monster/vehicle': '(monster / vehicle)',
};

/** "12 (Cryptek) · 24 (Lord)": an item's prices, each with the buyer its own sheet heads the column with. */
export function armoryPrice(item: ArmoryItem): string {
  const parts = printedPrices(item).filter(p => p.points != null)
    .map(p => { const l = LABEL[p.buyer]; return !l ? `${p.points}` : l.startsWith('/') ? `${p.points}${wp(l)}` : `${p.points} ${wp(l)}`; });
  return parts.length > 0 ? parts.join(' · ') : '—';
}
