/**
 * Guard against a class of bug TypeScript structurally cannot catch here.
 *
 * `loaders.ts` assembles every faction's data and returns it `as unknown as FactionData`. That cast
 * is load-bearing (the data is stitched together from ~20 dynamic JSON imports) but it means a
 * field can arrive at runtime with the WRONG SHAPE and the compiler will still call it valid.
 *
 * That is exactly how GH#113 happened: a faction with no `pacts.json` got `pacts: {}` while the
 * type promised `Power[]`, so `data.pacts.find(...)` threw "find is not a function" and took down
 * the entire Print View for any unit with a psychic power selected — in 18 of 21 factions, for
 * three weeks, silently.
 *
 * This walks every faction through the real loader and asserts the shapes the types promise.
 * Run it after touching loaders.ts, any psychic/ or armory/ data file, or the FactionData type:
 *
 *   npx jiti scripts/check_faction_shapes.ts
 *
 * Exits non-zero on the first problem, so it is safe to wire into a pre-push check.
 */
import { FACTION_LOADERS } from '../src/data/loaders';

const problems: string[] = [];
const expectArray = (faction: string, label: string, v: unknown) => {
  if (v !== undefined && !Array.isArray(v)) {
    problems.push(`${faction}: ${label} is ${v === null ? 'null' : typeof v}, expected an array`);
  }
};

(async () => {
  const keys = Object.keys(FACTION_LOADERS);
  for (const faction of keys) {
    let data: Record<string, never>;
    try {
      data = await FACTION_LOADERS[faction]() as unknown as Record<string, never>;
    } catch (e) {
      problems.push(`${faction}: loader threw ${e}`);
      continue;
    }

    // Power[] fields — the ones psychicFormat.ts and ttsExport.ts call .find() on.
    expectArray(faction, 'prayers', data.prayers);
    expectArray(faction, 'pacts', data.pacts);

    // Record<string, Power[]> — every value must be a list.
    const disciplines = data.disciplines as unknown;
    if (disciplines !== undefined && (typeof disciplines !== 'object' || Array.isArray(disciplines))) {
      problems.push(`${faction}: disciplines is ${Array.isArray(disciplines) ? 'an array' : typeof disciplines}, expected a Record`);
    } else {
      for (const [name, powers] of Object.entries(disciplines ?? {})) {
        expectArray(faction, `disciplines[${name}]`, powers);
      }
    }

    // Armory sections — findArmoryItem() calls .find() on each of these.
    const armories: [string, unknown][] = [
      ['armory_general', data.armory_general],
      ...Object.entries(data.armory_marks ?? {}).map(([k, v]) => [`armory_marks[${k}]`, v] as [string, unknown]),
      ...Object.entries(data.armory_legions ?? {}).map(([k, v]) => [`armory_legions[${k}]`, v] as [string, unknown]),
    ];
    for (const [label, arm] of armories) {
      if (!arm || typeof arm !== 'object') continue;
      for (const section of ['weapons', 'equipment', 'daemon_weapons']) {
        expectArray(faction, `${label}.${section}`, (arm as Record<string, unknown>)[section]);
      }
    }
  }

  if (problems.length) {
    console.error(`FAIL — ${problems.length} shape problem(s):`);
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }
  console.log(`OK — ${keys.length} factions, every declared array really is an array.`);
})();
