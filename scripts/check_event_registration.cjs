/**
 * WHEN AN EVENT'S REGISTRATION IS OPEN, asserted through the real endpoints and the real schema on a real Postgres (PGlite, in memory): only the
 * database driver is replaced.
 *
 * Rigzar, 2026-12-27: registration closes at the start of the event, leagues included, and the organiser may open it again at any moment for as long as
 * they want. Joining, changing the entered list, editing that saved army and reading the rivals' lists have to agree about it (api/_lib/registration.js).
 *
 *   node scripts/check_event_registration.cjs
 */
const { registerHooks } = require('module');
const { pathToFileURL } = require('url');
const path = require('path');

process.env.SESSION_SECRET = 'only-for-this-check';
delete process.env.APP_DATABASE_URL;
registerHooks({
  resolve: (spec, ctx, next) => (spec === '@vercel/postgres' ? { url: 'stub:postgres', shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url === 'stub:postgres'
    ? { format: 'module', source: 'export const sql = (s, ...v) => globalThis.__sql(s, ...v);', shortCircuit: true } : next(url, ctx)),
});

let bad = 0, asked = 0;
const eq = (what, got, want) => { asked++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); } };

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  globalThis.__sql = async (strings, ...vals) => {
    const r = await db.query(strings.reduce((a, s, i) => a + (i ? '$' + i : '') + s, ''), vals);
    return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
  };
  const mod = p => import(pathToFileURL(path.join(__dirname, '..', p)).href);
  const events = (await mod('api/events/[action].js')).default, rosters = (await mod('api/rosters/[id].js')).default;
  const { ensureSchema } = await mod('api/_lib/db.js'), auth = await mod('api/_lib/auth.js');
  await ensureSchema();

  const cookieOf = id => auth.createSessionCookie(id).split(';')[0];
  const ask = async (handler, userId, method, query, body) => {
    const out = { status: 200 };
    const res = { status(c) { out.status = c; return res; }, json(j) { out.json = j; return res; }, setHeader() {} };
    await handler({ method, query, body, headers: { cookie: cookieOf(userId) } }, res);
    return out;
  };
  const post = (user, action, body) => ask(events, user, 'POST', { action }, body);
  const army = (user, id, method = 'GET', body) => ask(rosters, user, method, { id: String(id) }, body);
  const shown = async user => (await ask(events, user, 'GET', { action: 'get', id: '1' })).json;

  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await db.exec(`
    INSERT INTO users (username, password_hash, recovery_code_hash, is_admin) VALUES ('host','x','x',false),('early','x','x',false),('late','x','x',false),('rival','x','x',false),('admin','x','x',true);
    INSERT INTO rosters (user_id, name, data) VALUES (2,'Early army','{}'),(3,'Late army','{}');
    INSERT INTO events (name, organiser_user_id, is_league, published, starts_on, reg_closes_on) VALUES ('League', 1, true, true, '${day(-20)}', '${day(-21)}');
    INSERT INTO event_players (event_id, user_id, status, roster_id) VALUES (1, 2, 'approved', 1), (1, 4, 'approved', NULL);`);
  const [HOST, EARLY, LATE, RIVAL, ADMIN] = [1, 2, 3, 4, 5];

  /** What each player can do right now: join; swap and edit the entered army; read a rival's. */
  const state = async () => ({
    open: (await shown(LATE)).registrationOpen,
    join: (await post(LATE, 'register', { id: 1 })).status,
    swap: (await post(EARLY, 'assign-list', { id: 1, rosterId: 1 })).status,
    edit: (await army(EARLY, 1, 'PUT', { data: { totalPts: 100 } })).status,
    rival: (await army(RIVAL, 1)).status,
    referee: [(await army(HOST, 1)).status, (await army(ADMIN, 1)).status],
  });
  const leave = () => db.exec('DELETE FROM event_players WHERE user_id = 3');
  const CLOSED = { open: false, join: 400, swap: 400, edit: 403, rival: 200, referee: [200, 200] };
  const OPEN = { open: true, join: 200, swap: 200, edit: 200, rival: 404, referee: [200, 200] };

  eq('a league that has started: closed to everybody', await state(), CLOSED);
  const late = { id: 1, startsOn: day(-20), regClosesOn: day(5) };
  eq('its closing date cannot be moved past the start', (({ status, json }) => [status, json.key])(await post(HOST, 'update', late)), [400, 'evErrRegAfterStart']);

  eq('a player cannot open it', (await post(EARLY, 'reopen-registration', { id: 1, minutes: 60 })).status, 403);
  for (const minutes of [-1, 1.5, '60', null, undefined, 365 * 24 * 60 + 1]) eq(`${minutes} minutes`, (await post(HOST, 'reopen-registration', { id: 1, minutes })).json.key, 'evErrReopenTime');
  eq('and it is still closed', await state(), CLOSED);

  const r = await post(HOST, 'reopen-registration', { id: 1, minutes: 180 });
  eq('the organiser opens it', r.status, 200);
  eq('for the three hours asked', Math.round((new Date(r.json.event.reg_reopened_until) - Date.now()) / 60000), 180);
  eq('the dates of the league stay', [r.json.event.starts_on, r.json.event.reg_closes_on].map(d => new Date(d).toISOString().slice(0, 10)), [day(-20), day(-21)]);
  eq('open for everybody', await state(), OPEN);
  await leave();
  eq('editing the event leaves it open', [(await post(HOST, 'update', { ...late, regClosesOn: day(-21), name: 'League 2' })).status, (await shown(LATE)).registrationOpen], [200, true]);

  await db.exec("UPDATE events SET reg_reopened_until = now() - interval '1 second'");
  eq('the time is up: closed again by itself', await state(), CLOSED);

  await post(ADMIN, 'reopen-registration', { id: 1, minutes: 10 });
  eq('a site admin can open it too', (await shown(LATE)).registrationOpen, true);
  await post(HOST, 'reopen-registration', { id: 1, minutes: 0 });
  eq('closed by hand before its time', await state(), CLOSED);

  await db.exec(`UPDATE events SET starts_on = '${day(20)}', reg_opens_on = '${day(5)}', reg_closes_on = '${day(10)}'`);
  eq('before its first day nobody joins', (await post(LATE, 'register', { id: 1 })).status, 400);
  eq('and no rival reads a list', (await army(RIVAL, 1)).status, 404);
  await post(HOST, 'reopen-registration', { id: 1, minutes: 60 });
  eq('the organiser can open it early', (await post(LATE, 'register', { id: 1 })).status, 200);

  await db.exec('UPDATE events SET published = false, reg_reopened_until = NULL');
  eq('a closed league has to be opened first', (await post(HOST, 'reopen-registration', { id: 1, minutes: 60 })).json.key, 'evErrClosed');

  console.log(bad ? `\n${bad} FAILURE(S)` : `all ok (${asked} checks on the real endpoints)`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
