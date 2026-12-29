/**
 * The invitation to a private event. A private event is in nobody's list, so without a link its players had no way to reach it (The Blimp That Stomps,
 * 2026-12-29: "I created a private event, but my friends can't seem to see it"). The link opens the event's card; asking to join still waits for the organiser.
 */
import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { tpl, useT } from '../i18n';

const btnPrimary = 'text-[11px] px-3 py-1 border border-amber-800 text-amber-300 hover:bg-amber-950/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

/** For the organiser. */
export function InviteLink({ code }: { code: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/?event=${code}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* refused by the browser: the field can still be selected by hand */ }
  }
  return (
    <div className="border border-zinc-800 px-3 py-2 space-y-1.5">
      <div className="text-[10px] uppercase tracking-widest text-amber-600">{t('evInviteLink')}</div>
      <p className="text-zinc-400 text-[11px]">{t('evInviteLinkHint')}</p>
      <div className="flex items-center gap-1.5">
        <input readOnly value={url} aria-label={t('evInviteLink')} onClick={e => (e.target as HTMLInputElement).select()}
               className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-2 py-1 outline-none font-mono" />
        <button className={`${btnPrimary} shrink-0`} onClick={() => void copy()}>{copied ? t('copiedLabel') : t('copyToClipboardButton')}</button>
      </div>
    </div>
  );
}

/** For whoever opens the link. Somebody already in the event goes straight to it. */
export function InviteCard({ code, onOpen, onError }: { code: string; onOpen: (eventId: number) => void; onError: (m: string) => void }) {
  const t = useT();
  const [invite, setInvite] = useState<api.EventInvite | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let left = false;
    api.getEventInvite(code)
      .then(r => { if (left) return; if (r.invite.inside) onOpen(r.invite.id); else setInvite(r.invite); })
      .catch(err => { if (!left) onError((err as Error).message); });
    return () => { left = true; };
  }, [code, onOpen, onError]);
  if (!invite) return null;

  async function ask(id: number) {
    setBusy(true); onError('');
    try { await api.registerForEvent(id, code); onOpen(id); }
    catch (err) { onError((err as Error).message); setBusy(false); }
  }
  return (
    <div className="border border-amber-800 bg-amber-950/10 p-3 space-y-2">
      <div className="text-[10px] uppercase tracking-widest text-amber-600">{t('evInvited')}</div>
      <div>
        <h3 className="text-amber-400 text-[15px]">{invite.name}</h3>
        <p className="text-[10px] text-zinc-500 font-mono">
          {tpl(t('evOrganisedBy'), { name: invite.organiser })}
          {invite.starts_on && ` · ${invite.starts_on.slice(0, 10)}${invite.ends_on ? ` → ${invite.ends_on.slice(0, 10)}` : ''}`}
        </p>
      </div>
      {invite.description && <p className="text-zinc-300 text-[12px] whitespace-pre-wrap">{invite.description}</p>}
      {invite.open
        ? <button className={btnPrimary} disabled={busy} onClick={() => void ask(invite.id)}>{invite.visibility === 'public' ? t('evRegister') : t('evRequestJoin')}</button>
        : <p className="text-zinc-400 text-[11px] italic">{t('evInviteNotOpen')}</p>}
    </div>
  );
}
