import { useState } from 'react';
import { tpl, useLanguage, useT } from '../i18n';
import type { EventSummary } from '../lib/api';
import { isReopened } from '../utils/registrationWindow';

/** How many minutes each unit of the picker is worth. */
const UNITS = { evMinutes: 1, evHours: 60, evDays: 24 * 60 } as const;

/**
 * Registration opened BY HAND, on top of the event's dates (Rigzar, 2026-12-27): it closes at the start of the event, leagues included, but the organiser
 * may open it at any moment for as long as they want. Everybody reads until when; only the organiser has the controls.
 */
export function RegistrationWindow({ ev, canManage, isOpen, busy, onOpen }: {
  ev: EventSummary;
  canManage: boolean;
  /** Can people join right now, whichever way it was opened? */
  isOpen: boolean;
  busy: boolean;
  /** Opens it for this many minutes from now; 0 closes it. */
  onOpen: (minutes: number) => void;
}) {
  const t = useT();
  const language = useLanguage(s => s.language);
  const [amount, setAmount] = useState('24');
  const [unit, setUnit] = useState<keyof typeof UNITS>('evHours');
  const reopened = isReopened(ev);
  const minutes = Math.round(Number(amount) * UNITS[unit]);

  const until = reopened && (
    <p className="text-emerald-500/80 text-[11px]">
      {tpl(t('evRegReopenedUntil'), { date: new Date(ev.reg_reopened_until!).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) })}
    </p>
  );
  if (!canManage || (isOpen && !reopened)) return until || null;

  const box = 'bg-zinc-950 border border-zinc-800 px-2 py-1 text-[12px] text-zinc-200';
  return (
    <div className="border border-zinc-800 p-3 space-y-2">
      <div className="text-[10px] uppercase tracking-widest text-amber-600">{t('evRegReopenTitle')}</div>
      {until}
      <p className="text-zinc-500 text-[11px] leading-snug">{t('evRegReopenHint')}</p>
      <div className="flex gap-2 flex-wrap items-center">
        <input type="number" min={1} className={`${box} w-20`} value={amount} aria-label={t('evRegReopenTitle')}
               onChange={e => setAmount(e.target.value)} />
        <select className={box} value={unit} aria-label={t(unit)} onChange={e => setUnit(e.target.value as keyof typeof UNITS)}>
          {(Object.keys(UNITS) as (keyof typeof UNITS)[]).map(u => <option key={u} value={u}>{t(u)}</option>)}
        </select>
        <button className="text-[11px] px-3 py-1 border border-amber-700 text-amber-300 hover:bg-amber-900/30 disabled:opacity-40"
                disabled={busy || !(minutes > 0)} onClick={() => onOpen(minutes)}>
          {t('evRegReopenButton')}
        </button>
        {reopened && (
          <button className="text-[11px] px-3 py-1 border border-zinc-700 text-zinc-300 hover:bg-zinc-900/60 disabled:opacity-40"
                  disabled={busy} onClick={() => onOpen(0)}>
            {t('evRegCloseNow')}
          </button>
        )}
      </div>
    </div>
  );
}
