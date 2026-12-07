
/**
 * Check that armory access is effectivelt unchanged after moving from flags to `armory` key
 *   npx tsx scripts/check_armory_access_change.ts
 */
import { championHasArmoryAccess, unitHasArmoryAccess } from '../src/data/armoryAccess';
import { FACTION_LOADERS } from '../src/data/loaders';
import { FactionData } from '../src/types/data';

let failures = 0;
let failuresInfo: string[] = [];
const fail = (m: string) => { 
  failures++; 
  failuresInfo.push(m);
  console.log('  WRONG ' + m); 
};

(async () => {
  for (const faction of Object.keys(FACTION_LOADERS)) {
    const data: FactionData = await (FACTION_LOADERS)[faction]();
    console.log(`Checking faction ${faction} access`);
    for (const [k,v] of Object.entries(data.units)) {
        if (v.has_armory_access && !unitHasArmoryAccess(v)) {
            fail(`${k} -- Expected armory access, found none`)
        } else if (!v.has_armory_access && unitHasArmoryAccess(v)) {
            fail(`${k} -- Expected no armory access, found access`)
        } else if (v.champion_has_armory && !championHasArmoryAccess(v)) {
            fail(`${k} -- Expected champion access, found none`)
        } else if (!v.champion_has_armory && championHasArmoryAccess(v)) {
            fail(`${k} -- Expected no champion access, found access`)
        }
    }
  }
})();