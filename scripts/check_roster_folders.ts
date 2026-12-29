/**
 * Folders, filter and sorting of the saved armies (asked for on Discord by MeMegaCreeper, Birdy and Unwise, 2026-12-29: "44 lists and counting").
 * The server half runs against a REAL Postgres (PGlite, in memory). Needs the dev-only package:  npm i --no-save @electric-sql/pglite
 *   npx tsx scripts/check_roster_folders.ts
 */
import { cleanFolder, moveToFolder, renameFolder, FOLDER_MAX } from '../api/_lib/rosterFolders.js';
import { groupRosters, rosterFactions, rosterFolders } from '../src/utils/rosterList.ts';

let bad = 0, good = 0;
const same = (got, want, what) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) good++; else { bad++; console.log(`FAIL ${what}: ${a} instead of ${b}`); } };

// What is shown.
const R = [
  { id: 1, name: 'Waaagh 10', updated_at: '2026-12-01', total_pts: 1500, faction_label: 'Orks', folder: 'League' },
  { id: 2, name: 'waaagh 9', updated_at: '2026-12-20', total_pts: 2000, faction_label: 'orks', folder: null },
  { id: 3, name: 'Hive', updated_at: '2026-12-10', total_pts: 1000, faction_label: 'Tyranids', folder: 'League' },
  { id: 4, name: 'Cult', updated_at: '2026-12-28', total_pts: null, faction_label: 'genestealer_cults', folder: 'Älteres' },
];
const show = f => groupRosters(R, { text: '', faction: '', sort: 'newest', ...f }).map(g => [g.folder, ...g.rosters.map(r => r.id)]);
same(show({}), [['Älteres', 4], ['League', 3, 1], [null, 2]], 'folders by name, newest first inside, the rest at the end');
same(show({ sort: 'name' }), [['Älteres', 4], ['League', 3, 1], [null, 2]], 'by name');
same(show({ sort: 'points' }), [['Älteres', 4], ['League', 1, 3], [null, 2]], 'by points');
same(show({ faction: 'Orks' }), [['League', 1], [null, 2]], 'one faction, however the row spells it; the empty folder goes');
same(show({ text: 'league hive' }), [['League', 3]], 'text looks in name, faction and folder');
same(show({ text: 'nothing' }), [], 'nothing found');
same(groupRosters(R.map(r => ({ ...r, folder: null })), { text: '', faction: '', sort: 'name' }).map(g => g.rosters.map(r => r.id)), [[4, 3, 2, 1]], 'without folders one plain list, 9 before 10');
same(rosterFactions(R), ['Genestealer Cults', 'Orks', 'Tyranids'], 'factions offered');
same(rosterFolders(R), ['Älteres', 'League'], 'folders offered');

// What is stored.
same([cleanFolder('  My   lists '), cleanFolder('   '), cleanFolder(null), cleanFolder(7), cleanFolder(undefined), cleanFolder('x'.repeat(99)).length], ['My lists', null, null, null, null, FOLDER_MAX].map((v, i) => i === 3 || i === 4 ? undefined : v), 'names cleaned');
let PGlite;
try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { console.log('SKIPPED the database half: @electric-sql/pglite is not installed'); }
if (PGlite) {
  const db = new PGlite();
  const sql = (s, ...v) => db.query(s.reduce((a, x, i) => a + (i ? '$' + i : '') + x, ''), v);
  await db.exec(`CREATE TABLE rosters (id SERIAL PRIMARY KEY, user_id INTEGER, name TEXT, updated_at TIMESTAMPTZ DEFAULT '2020-01-01', folder TEXT);
    INSERT INTO rosters (user_id, name) VALUES (1, 'a'), (1, 'b'), (1, 'c'), (2, 'theirs');`);
  const state = async () => (await db.query('SELECT folder FROM rosters ORDER BY id')).rows.map(r => r.folder);
  await moveToFolder(sql, 1, 1, 'League');
  same(await moveToFolder(sql, 1, 2, 'LEAGUE'), 'League', 'same folder in other capitals');
  await moveToFolder(sql, 1, 4, 'Mine now');
  same(await state(), ['League', 'League', null, null], "moved, and another player's list untouched");
  await moveToFolder(sql, 2, 4, 'League');
  same(await renameFolder(sql, 1, 'League', 'league 2'), { folder: 'league 2', moved: 2 }, 'renamed');
  same(await state(), ['league 2', 'league 2', null, 'League'], "renamed only one's own");
  same((await renameFolder(sql, 1, 'league 2', 'League 2')).folder, 'League 2', 'new capitals for the same folder');
  await moveToFolder(sql, 1, 3, 'Old');
  same((await renameFolder(sql, 1, 'Old', 'league 2')).folder, 'League 2', 'renaming onto another folder joins them');
  await renameFolder(sql, 1, 'League 2', null);
  same(await state(), [null, null, null, 'League'], 'folder removed, lists kept');
  same((await db.query(`SELECT count(*)::int AS n FROM rosters WHERE updated_at <> '2020-01-01'`)).rows[0].n, 0, 'moving a list keeps its date');
}
console.log(bad ? `${bad} problems, ${good} right` : `OK: saved armies are sorted, filtered and kept in folders (${good} checks)`);
process.exit(bad ? 1 : 0);
