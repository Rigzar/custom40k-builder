/**
 * WHEN AN EVENT'S REGISTRATION IS OPEN: the one answer for joining, for changing the entered army list, for editing that saved army, and for reading
 * the rivals' lists. Three places used to work it out from the dates on their own.
 *
 * The dates are the default, and registration may not outlast the start of the event (`datesRefusal` in events/[action].js; Rigzar, 2026-12-27, leagues
 * included). On top of them the organiser can open it at any moment for as long as they choose: `reg_reopened_until` wins over the dates until it passes,
 * then the dates count again with nobody having to remember to close it.
 */

/** The longest reopening, in minutes: a year. A season is shorter, and a typing slip ("99999 days") should not become a date nobody can read. */
export const MAX_REOPEN_MINUTES = 365 * 24 * 60;

const day = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);

/** Has the organiser opened registration by hand, and is that time still running? */
export function reopened(ev, now = new Date()) {
  return !!ev.reg_reopened_until && new Date(ev.reg_reopened_until) > now;
}

/** Is registration open right now? NULL dates mean "no limit on that side". */
export function regOpen(ev, now = new Date()) {
  const today = day(now);
  return reopened(ev, now) || !((ev.reg_opens_on && today < day(ev.reg_opens_on)) || (ev.reg_closes_on && today > day(ev.reg_closes_on)));
}

/** Is registration OVER? Not the same as "not open": before its first day nothing is locked and no rival's list may be read. */
export function regEnded(ev, now = new Date()) {
  return !reopened(ev, now) && !!ev.reg_closes_on && day(now) > day(ev.reg_closes_on);
}
