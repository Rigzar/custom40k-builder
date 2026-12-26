import type { EventSummary } from '../lib/api';

/** Has the organiser opened registration by hand, and is that time still running? The server decides who may join; this only chooses what the page says. */
export const isReopened = (ev: EventSummary): boolean => !!ev.reg_reopened_until && new Date(ev.reg_reopened_until) > new Date();
