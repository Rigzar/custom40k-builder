import { nm } from '../utils/localName';
import { useEffect, useRef, useState } from 'react';
import * as api from '../lib/api';
import type { PublicArmySummary, FriendRow, UserSearchResult, FriendRequestRow, RosterShareUser, SharedArmySummary, EventSummary } from '../lib/api';
import { useT } from '../i18n';
import { useArmyStore } from '../store/army';
import { resolveUnit, computeUnitPoints, effectiveArchetypeFor, effectiveLegacyFor, factionForEntry } from '../engine/points';
import { usePrefs, type AutosaveInterval } from '../hooks/usePrefs';
import { Avatar } from './Avatar';
import type { EngagementType } from '../types/army';
import { factionLabel } from '../utils/factionLabel';
import { groupRosters, loadRosterView, rosterFactions, rosterFolders, saveRosterView, type RosterFilter } from '../utils/rosterList';
import { FolderHead, FolderPanel, RosterToolbar } from './RosterFolders';

interface Props {
  username: string;
  avatar?: string | null;
  socialLinks?: Record<string, string>;
  socialPublic?: boolean;
  onClose: () => void;
  onLogout: () => void;
  activeRosterId: number | null;
  onActiveRosterIdChange: (id: number | null) => void;
  onOpenAdmin?: () => void;
  /** Close this modal and open the Campaign modal, expanded straight to this campaign. */
  onOpenCampaign?: (campaignId: number) => void;
  onProfileUpdate?: (patch: { avatar?: string | null; socialLinks?: Record<string, string>; socialPublic?: boolean }) => void;
  onLoadCommunityArmy?: (data: Record<string, unknown>, from?: { name: string; author: string }) => void;
  onLoadCloudRoster?: (data: Record<string, unknown>, rosterId: number) => void;
  defaultTab?: Tab;
}

type Tab = 'armies' | 'community' | 'friends' | 'preferences' | 'account';

// TAB_LABELS computed inside CloudSavesModal with t()

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── Armies tab ───────────────────────────────────────────────────────────────

function ArmiesTab({ onClose, activeRosterId, onActiveRosterIdChange, onLoadCloudRoster }: {
  onClose: () => void;
  activeRosterId: number | null;
  onActiveRosterIdChange: (id: number | null) => void;
  onLoadCloudRoster?: (data: Record<string, unknown>, rosterId: number) => void;
}) {
  const {
    army, engagement, hqMark, archetype, legacy, legacy2, legacy3, traitPool, traitSubChoices, campaignTraitBonus,
    faction, pointLimit, armyName,
    alliedFaction, alliedArchetype, alliedLegacy, alliedLegacy2, alliedLegacy3, alliedTraitPool, alliedHqMark,
  } = useArmyStore();

  const t = useT();
  const [rosters, setRosters] = useState<api.RosterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [saving, setSaving]   = useState(false);
  const [newName, setNewName] = useState('');
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [openShareId, setOpenShareId] = useState<number | null>(null);
  const [openLinkId, setOpenLinkId] = useState<number | null>(null);
  const [openFolderId, setOpenFolderId] = useState<number | null>(null);
  const [view, setView] = useState(loadRosterView);
  const [search, setSearch] = useState({ text: '', faction: '' });
  const filter: RosterFilter = { ...search, sort: view.sort };
  const folders = rosterFolders(rosters);
  function changeView(patch: Partial<typeof view>) { const next = { ...view, ...patch }; setView(next); saveRosterView(next); }

  const store = useArmyStore();
  const totalPts = store.data
    ? army.reduce((sum, e) => {
        const u = resolveUnit(e, store.data!);
        return sum + (u ? computeUnitPoints(e, u, effectiveArchetypeFor(e, store), factionForEntry(e, store.data), store.pointLimit, effectiveLegacyFor(e, store)) : 0);
      }, 0)
    : 0;

  // Normalised on the way OUT, so a store that somehow holds the loader key cannot write another
  // row whose faction reads `chaos_space_marines`. The display side already survives either,
  // but a row saved right is a row nothing downstream has to repair.
  const stateSnapshot = {
    armyName, faction: factionLabel(faction) || faction, engagement, pointLimit, hqMark,
    archetype, legacy, legacy2, legacy3, traitPool, traitSubChoices, campaignTraitBonus, army,
    alliedFaction, alliedArchetype, alliedLegacy, alliedLegacy2, alliedLegacy3, alliedTraitPool, alliedHqMark, totalPts,
  };

  async function refresh() {
    setLoading(true);
    try { const res = await api.listRosters(); setRosters(res.rosters); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }

  useEffect(() => { refresh(); }, []);
  useEffect(() => { api.listFriends().then(r => setFriends(r.friends)).catch(() => {}); }, []);

  async function handleSaveNew() {
    const name = newName.trim() || armyName.trim() || faction || 'Army';
    setSaving(true); setError('');
    try {
      const res = await api.saveRoster(name, stateSnapshot);
      onActiveRosterIdChange(res.roster.id);
      setNewName('');
      await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  }

  async function handleOverwrite(id: number) {
    setSaving(true); setError('');
    try {
      const name = armyName.trim() || faction || 'Army';
      await api.updateRoster(id, { name, data: stateSnapshot });
      onActiveRosterIdChange(id);
      await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  }

  async function handleLoad(id: number) {
    setError('');
    try {
      const res = await api.loadRoster(id);
      if (onLoadCloudRoster) {
        onLoadCloudRoster(res.roster.data as Record<string, unknown>, id);
      } else {
        onActiveRosterIdChange(id);
        onClose();
      }
    } catch (err) { setError((err as Error).message); }
  }

  async function handleDelete(id: number) {
    if (!confirm(t('deleteArmyConfirm'))) return;
    setError('');
    try { await api.deleteRoster(id); await refresh(); }
    catch (err) { setError((err as Error).message); }
  }

  async function handleMove(id: number, to: string | null) {
    setError('');
    try {
      const { folder } = await api.moveRosterToFolder(id, to);
      setRosters(prev => prev.map(r => r.id === id ? { ...r, folder } : r));
      setOpenFolderId(null);
      if (folder) changeView({ closed: view.closed.filter(f => f !== folder) });
    } catch (err) { setError((err as Error).message); }
  }

  async function handleRenameFolder(from: string, to: string | null) {
    setError('');
    try {
      const { folder } = await api.renameRosterFolder(from, to);
      setRosters(prev => prev.map(r => r.folder === from ? { ...r, folder } : r));
    } catch (err) { setError((err as Error).message); }
  }

  async function handleTogglePublic(id: number, cur: boolean) {
    try { await api.toggleRosterPublic(id, !cur); await refresh(); }
    catch (err) { setError((err as Error).message); }
  }

  const groups = groupRosters(rosters, filter);
  const row = (r: api.RosterSummary) => (
      <div key={r.id} className={`bg-zinc-800 border border-zinc-700 border-l-4 p-3 flex flex-col sm:flex-row sm:items-center gap-3 ${
        r.id === activeRosterId ? 'border-l-amber-500' : r.is_public ? 'border-l-emerald-600' : 'border-l-zinc-600'
      }`}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-zinc-100 truncate">
              {r.name}
              {r.id === activeRosterId && <span className="ml-2 text-[10px] text-amber-500 normal-case">{t('openBadge')}</span>}
            </span>
            {r.source_username && (
              <span className="text-[10px] text-zinc-600 shrink-0">{t('copyOfPrefix')} {r.source_username}</span>
            )}
          </div>
          {/* Through factionLabel(): a row whose stored faction is the loader key would
              otherwise print `chaos_space_marines` here, underscores and all. */}
          <div className="flex flex-wrap items-baseline gap-x-2 mt-0.5">
            {r.faction_label && <span className="text-[10px] text-amber-700 uppercase tracking-wide">{factionLabel(r.faction_label)}</span>}
            <span className="text-[11px] text-zinc-500">{r.total_pts != null ? `${r.total_pts} pts · ` : ''}{formatDate(r.updated_at)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
            <button
              onClick={() => handleTogglePublic(r.id, r.is_public ?? false)}
              className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                r.is_public
                  ? 'border-emerald-700/60 text-emerald-500 hover:text-red-400 hover:border-red-700/50'
                  : 'border-zinc-700 text-zinc-600 hover:text-zinc-300'
              }`}
              title={r.is_public ? t('makePrivateHint') : t('makePublicHint')}
            >
              {r.is_public ? t('publicLabel') : t('privateLabel')}
            </button>
            <button
              onClick={() => setOpenShareId(cur => cur === r.id ? null : r.id)}
              className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                openShareId === r.id
                  ? 'border-amber-600 bg-amber-900/30 text-amber-400'
                  : 'border-amber-800/60 text-amber-600 hover:text-amber-400 hover:border-amber-600'
              }`}
            >
              👥 {t('shareButton')}
            </button>
            <button
              onClick={() => setOpenLinkId(cur => cur === r.id ? null : r.id)}
              className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                openLinkId === r.id
                  ? 'border-sky-600 bg-sky-900/30 text-sky-400'
                  : 'border-sky-800/60 text-sky-600 hover:text-sky-400 hover:border-sky-600'
              }`}
            >
              🔗 {t('linkButton')}
            </button>
            <button
              onClick={() => setOpenFolderId(cur => cur === r.id ? null : r.id)}
              aria-expanded={openFolderId === r.id}
              className={`text-[10px] px-1.5 py-0.5 border uppercase tracking-wide transition-colors ${
                openFolderId === r.id
                  ? 'border-zinc-400 bg-zinc-700 text-zinc-100'
                  : 'border-zinc-600 text-zinc-400 hover:text-zinc-200 hover:border-zinc-400'
              }`}
            >
              📁 {t('folderButton')}
            </button>
          </div>
          {openFolderId === r.id && <FolderPanel folder={r.folder ?? null} folders={folders} onMove={to => handleMove(r.id, to)} />}
          {openShareId === r.id && <ShareRosterPanel rosterId={r.id} friends={friends} />}
          {openLinkId === r.id && (
            <ShareLinkPanel rosterId={r.id} initialToken={r.share_token ?? null}
              onTokenChange={token => setRosters(prev => prev.map(x => x.id === r.id ? { ...x, share_token: token } : x))} />
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:shrink-0">
          <button onClick={() => handleLoad(r.id)} className="text-[11px] px-2.5 py-1.5 bg-amber-900/40 border border-amber-700 text-amber-400 hover:bg-amber-800/50 uppercase tracking-wide">{t('loadButton')}</button>
          <button disabled={saving} onClick={() => handleOverwrite(r.id)} className="text-[11px] px-2.5 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-300 hover:bg-zinc-600 disabled:opacity-50 uppercase tracking-wide">{t('save')}</button>
          <button onClick={() => handleDelete(r.id)} className="text-zinc-600 hover:text-red-400 text-xl leading-none">×</button>
        </div>
      </div>
  );

  return (
    <div className="p-4 space-y-4">
      <div className="flex gap-2">
        <input
          value={newName}
          onChange={e => setNewName(e.target.value)}
          placeholder={armyName.trim() || t('saveNamePlaceholder')}
          className="flex-1 bg-zinc-800 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-sm px-3 py-2 outline-none"
        />
        <button
          disabled={saving}
          onClick={handleSaveNew}
          className="text-[11px] px-3 py-2 bg-amber-800 border border-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 uppercase tracking-wide"
        >
          {t('save')}
        </button>
      </div>
      {error && <p className="text-red-400 text-xs">{error}</p>}
      {loading ? (
        <p className="text-zinc-500 text-sm text-center py-6">{t('loadingEllipsis')}</p>
      ) : rosters.length === 0 ? (
        <p className="text-zinc-500 italic text-sm text-center py-8">{t('noCloudSaves')}</p>
      ) : (
        <div className="space-y-2">
          <RosterToolbar filter={filter} factions={rosterFactions(rosters)} onChange={next => {
            setSearch({ text: next.text, faction: next.faction });
            if (next.sort !== view.sort) changeView({ sort: next.sort });
          }} />
          {groups.length === 0 && <p className="text-zinc-500 italic text-sm text-center py-8">{t('noArmyMatches')}</p>}
          {groups.map(({ folder, rosters: inFolder }) => {
            const id = folder ?? '';
            // Whatever is being looked for has to be seen, so a search opens every folder.
            const open = !!search.text.trim() || !!search.faction || !view.closed.includes(id);
            return (
              <section key={id} className="space-y-2">
                {folders.length > 0 && (
                  <FolderHead folder={folder} count={inFolder.length} open={open} onRename={to => handleRenameFolder(id, to)}
                              onToggle={() => changeView({ closed: view.closed.includes(id) ? view.closed.filter(f => f !== id) : [...view.closed, id] })} />
                )}
                {open && inFolder.map(row)}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Inline expandable panel on a roster row — share with a specific user (typed or picked from
 * the friends datalist) and manage who it's currently shared with. Sharing doesn't require the
 * roster to be public, and doesn't require friendship either (same trust level as making it
 * public — the owner is explicitly choosing the recipient). */
function ShareRosterPanel({ rosterId, friends }: { rosterId: number; friends: FriendRow[] }) {
  const t = useT();
  const [shared, setShared] = useState<RosterShareUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try { const r = await api.getRosterShares(rosterId); setShared(r.sharedWith); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [rosterId]);

  async function handleShare() {
    if (!input.trim() || busy) return;
    setBusy(true); setError('');
    try { await api.shareRoster(rosterId, input.trim()); setInput(''); await load(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function handleUnshare(username: string) {
    setBusy(true); setError('');
    try { await api.unshareRoster(rosterId, username); await load(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const listId = `share-friends-${rosterId}`;

  return (
    <div className="mt-2 pt-2 border-t border-zinc-700/60 space-y-2" onClick={e => e.stopPropagation()}>
      <div className="flex gap-1.5">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleShare(); }}
          list={listId}
          placeholder={t('shareWithUsernamePlaceholder')}
          className="flex-1 bg-zinc-900 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-[11px] px-2 py-1 outline-none"
        />
        <datalist id={listId}>
          {friends.map(f => <option key={f.username} value={f.username} />)}
        </datalist>
        <button
          disabled={busy || !input.trim()}
          onClick={handleShare}
          className="text-[10px] px-2 py-1 bg-amber-900/40 border border-amber-700 text-amber-400 hover:bg-amber-800/50 disabled:opacity-50 uppercase tracking-wide shrink-0"
        >
          {t('shareButton')}
        </button>
      </div>
      {error && <p className="text-red-400 text-[10px]">{error}</p>}
      {loading ? (
        <p className="text-zinc-600 text-[10px]">{t('loadingEllipsis')}</p>
      ) : (
        <div>
          <div className="text-[10px] text-zinc-600 uppercase tracking-wide mb-1">{t('sharedWithHeader')}</div>
          {shared.length === 0 ? (
            <p className="text-zinc-600 text-[10px] italic">{t('notSharedYet')}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {shared.map(u => (
                <span key={u.username} className="flex items-center gap-1 text-[10px] bg-zinc-900 border border-zinc-700 text-zinc-300 px-1.5 py-0.5">
                  {u.username}
                  <button disabled={busy} onClick={() => handleUnshare(u.username)} className="text-zinc-600 hover:text-red-400 disabled:opacity-50">×</button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Inline expandable panel — view-only link, no account needed. Separate concept from
 * ShareRosterPanel above (a specific recipient) and the Public/Private toggle (the Community
 * feed): this is a capability URL, only reachable by whoever holds it, never listed anywhere. */
function ShareLinkPanel({ rosterId, initialToken, onTokenChange }: {
  rosterId: number; initialToken: string | null; onTokenChange: (token: string | null) => void;
}) {
  const t = useT();
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const url = token ? `${window.location.origin}/?share=${token}` : '';

  async function handleGenerate() {
    setBusy(true); setError('');
    try {
      const res = await api.generateShareLink(rosterId);
      setToken(res.shareToken);
      onTokenChange(res.shareToken);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function handleRevoke() {
    if (!confirm(t('revokeLinkConfirm'))) return;
    setBusy(true); setError('');
    try {
      await api.revokeShareLink(rosterId);
      setToken(null);
      onTokenChange(null);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard denied — the field below can still be selected manually */ }
  }

  return (
    <div className="mt-2 pt-2 border-t border-zinc-700/60 space-y-2" onClick={e => e.stopPropagation()}>
      {error && <p className="text-red-400 text-[10px]">{error}</p>}
      {!token ? (
        <div className="flex items-center gap-2">
          <p className="text-zinc-500 text-[10px] flex-1">{t('shareLinkHint')}</p>
          <button
            disabled={busy}
            onClick={handleGenerate}
            className="text-[10px] px-2 py-1 bg-sky-900/40 border border-sky-700 text-sky-400 hover:bg-sky-800/50 disabled:opacity-50 uppercase tracking-wide shrink-0"
          >
            {busy ? t('loadingEllipsis') : t('generateLinkButton')}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <input
            readOnly
            value={url}
            onClick={e => (e.target as HTMLInputElement).select()}
            className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-2 py-1 outline-none font-mono"
          />
          <button
            onClick={handleCopy}
            className={`text-[10px] px-2 py-1 border uppercase tracking-wide shrink-0 transition-colors ${
              copied ? 'bg-green-900/30 border-green-700 text-green-400' : 'bg-zinc-800 border-zinc-600 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {copied ? t('copiedLabel') : t('copyToClipboardButton')}
          </button>
          <button
            disabled={busy}
            onClick={handleRevoke}
            className="text-[10px] px-2 py-1 bg-zinc-800 border border-red-800/60 text-red-400 hover:bg-red-900/30 disabled:opacity-50 uppercase tracking-wide shrink-0"
          >
            {t('revokeLinkButton')}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Community tab ────────────────────────────────────────────────────────────

function CommunityTab({ loggedIn, onClose, onLoadCommunityArmy }: {
  loggedIn: boolean;
  onClose: () => void;
  onLoadCommunityArmy?: (data: Record<string, unknown>, from?: { name: string; author: string }) => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState<'all' | 'friends' | 'shared'>('all');
  /** 0 = every list. Otherwise only the lists registered for that event. */
  const [eventId, setEventId] = useState(0);
  // Faction / Archetype / Battle type. Applied in the browser: unlike the event filter these are
  // plain columns that now travel with every row, so a round trip would buy nothing.
  const [fFaction, setFFaction] = useState('');
  const [fArchetype, setFArchetype] = useState('');
  const [fEngagement, setFEngagement] = useState('');
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [armies, setArmies] = useState<(PublicArmySummary & { shared?: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copying, setCopying] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [votingId, setVotingId] = useState<number | null>(null);

  function toCard(s: SharedArmySummary): PublicArmySummary & { shared: boolean } {
    return { ...s, upvotes: 0, downvotes: 0, user_vote: null, shared: true };
  }

  async function load(type: 'all' | 'friends' | 'shared', ev = 0) {
    setLoading(true); setError('');
    try {
      if (type === 'shared') {
        // "Shared with me" is a different feed with no event filter behind it.
        const res = await api.getSharedWithMe();
        setArmies(res.armies.map(toCard));
      } else {
        const res = await api.getPublicArmies(type, ev || undefined);
        setArmies(res.armies);
      }
    }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }

  // `/api/events/list` already returns only what this viewer may see, so a private league never
  // shows up in the picker for someone who could not open it anyway.
  useEffect(() => {
    if (!loggedIn) return;
    api.listEvents().then(r => setEvents(r.events)).catch(() => { /* picker just stays empty */ });
  }, [loggedIn]);

  useEffect(() => { load(filter, eventId); }, [filter, eventId]);

  async function handleCopy(army: PublicArmySummary) {
    if (!loggedIn) return;
    setCopying(army.id); setError('');
    try {
      await api.copyPublicArmy(army.id);
      setCopied(army.id);
      setTimeout(() => setCopied(null), 2000);
    } catch (err) { setError((err as Error).message); }
    finally { setCopying(null); }
  }

  async function handleVote(army: PublicArmySummary, vote: 1 | -1) {
    if (!loggedIn || votingId === army.id) return;
    const prev = armies.find(a => a.id === army.id);
    if (!prev) return;
    const wasVote = prev.user_vote;
    const removing = wasVote === vote;
    // Optimistic update
    setArmies(cur => cur.map(a => {
      if (a.id !== army.id) return a;
      const newUserVote = removing ? null : vote;
      const upvotes = a.upvotes
        + (newUserVote === 1 ? 1 : 0)
        - (wasVote === 1 ? 1 : 0);
      const downvotes = a.downvotes
        + (newUserVote === -1 ? 1 : 0)
        - (wasVote === -1 ? 1 : 0);
      return { ...a, upvotes, downvotes, user_vote: newUserVote };
    }));
    setVotingId(army.id);
    try {
      const res = await api.voteArmy(army.id, vote);
      setArmies(cur => cur.map(a =>
        a.id === army.id ? { ...a, user_vote: res.user_vote } : a
      ));
    } catch {
      // Revert on error
      setArmies(cur => cur.map(a =>
        a.id === army.id ? { ...a, upvotes: prev.upvotes, downvotes: prev.downvotes, user_vote: wasVote } : a
      ));
    } finally { setVotingId(null); }
  }

  async function handleLoad(army: PublicArmySummary) {
    try {
      const res = await api.loadRoster(army.id);
      if (onLoadCommunityArmy) {
        // name the author so the builder can say whose list this is a copy of
        onLoadCommunityArmy(res.roster.data as Record<string, unknown>,
          { name: army.name, author: army.username });
      } else {
        onClose();
      }
    } catch (err) { setError((err as Error).message); }
  }

  /** Options built from the list itself, so a dropdown never offers a choice that finds nothing. */
  const optionsOf = (pick: (a: api.PublicArmySummary) => string | null | undefined) =>
    [...new Set(armies.map(pick).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
  const factionOptions = optionsOf(a => a.faction_label);
  const archetypeOptions = optionsOf(a => a.archetype);
  const engagementOptions = optionsOf(a => a.engagement);

  const shown = armies.filter(a =>
    (!fFaction || a.faction_label === fFaction)
    && (!fArchetype || a.archetype === fArchetype)
    && (!fEngagement || a.engagement === fEngagement));

  const selectCls = 'flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-2 py-1';

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-[11px] text-zinc-500">{t('communityHeader')}</div>
        {loggedIn && (
          <div className="flex gap-1">
            {(['all', 'friends', 'shared'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`text-[10px] px-2.5 py-1 uppercase tracking-wide border transition-colors ${
                  filter === f ? 'bg-amber-900/40 border-amber-700 text-amber-400' : 'border-zinc-700 text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {f === 'all' ? t('filterAll') : f === 'friends' ? t('tabFriends') : t('filterShared')}
              </button>
            ))}
          </div>
        )}
      </div>
      {loggedIn && filter !== 'shared' && events.length > 0 && (
        <div className="flex items-center gap-2">
          <label htmlFor="community-event" className="text-[10px] uppercase tracking-wide text-zinc-500 shrink-0">
            {t('filterByEvent')}
          </label>
          <select
            id="community-event"
            value={eventId}
            onChange={e => setEventId(Number(e.target.value))}
            className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-2 py-1"
          >
            <option value={0}>{t('filterAnyEvent')}</option>
            {events.map(ev => (
              <option key={ev.id} value={ev.id}>{ev.name}</option>
            ))}
          </select>
          {eventId !== 0 && (
            <button
              onClick={() => setEventId(0)}
              className="shrink-0 text-[10px] uppercase tracking-wide px-2 py-1 border border-zinc-700 text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              {t('filterClear')}
            </button>
          )}
        </div>
      )}
      {(factionOptions.length > 1 || archetypeOptions.length > 1 || engagementOptions.length > 1) && (
        <div className="flex items-center gap-2">
          {factionOptions.length > 1 && (
            <select className={selectCls} value={fFaction} onChange={e => setFFaction(e.target.value)}
                    aria-label={t('filterByFaction')}>
              <option value="">{t('filterByFaction')}</option>
              {factionOptions.map(v => <option key={v} value={v}>{factionLabel(v)}</option>)}
            </select>
          )}
          {archetypeOptions.length > 1 && (
            <select className={selectCls} value={fArchetype} onChange={e => setFArchetype(e.target.value)}
                    aria-label={t('filterByArchetype')}>
              <option value="">{t('filterByArchetype')}</option>
              {archetypeOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
          {engagementOptions.length > 1 && (
            <select className={selectCls} value={fEngagement} onChange={e => setFEngagement(e.target.value)}
                    aria-label={t('filterByEngagement')}>
              <option value="">{t('filterByEngagement')}</option>
              {engagementOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
          {(fFaction || fArchetype || fEngagement) && (
            <button
              onClick={() => { setFFaction(''); setFArchetype(''); setFEngagement(''); }}
              className="shrink-0 text-[10px] uppercase tracking-wide px-2 py-1 border border-zinc-700 text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              {t('filterClear')}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-red-400 text-xs">{error}</p>}
      {loading ? (
        <p className="text-zinc-500 text-sm text-center py-6">{t('loadingEllipsis')}</p>
      ) : shown.length === 0 ? (
        <p className="text-zinc-500 italic text-sm text-center py-8">
          {eventId !== 0
            ? t('noEventArmies')
            : filter === 'friends' ? t('noFriendArmies') : filter === 'shared' ? t('noSharedArmies') : t('noPublicArmies')}
        </p>
      ) : (
        <div className="space-y-2">
          {shown.map(a => (
            <div key={a.id} className="bg-zinc-800 border border-zinc-700 border-l-4 border-l-zinc-600 p-3 flex items-center gap-3">
              <Avatar username={a.username} avatar={a.avatar} size={30} />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-zinc-100 font-semibold truncate">{a.name}</div>
                <div className="text-[10px] text-zinc-500">
                  <span className="text-amber-700">{a.username}</span>
                  {a.faction_label ? ` · ${factionLabel(a.faction_label)}` : ''}
                  {a.total_pts != null ? ` · ${a.total_pts} pts` : ''}
                  <span className="ml-1">· {formatDate(a.updated_at)}</span>
                  {a.shared && <span className="ml-1.5 text-[9px] text-amber-600 uppercase tracking-wide">👥 {t('sharedWithYouBadge')}</span>}
                </div>
                {/* Requirement 4 of the events doc: a list registered for an event has to be
                    identifiable in the public feed, not just inside the event page. */}
                {a.event_names && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.event_names.split(', ').map(ev => (
                      <span key={ev} className="text-[9px] px-1.5 py-0.5 border border-emerald-900 text-emerald-500 tracking-wide">
                        ⚔ {ev}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {loggedIn && !a.shared && (
                  <>
                    <button
                      onClick={() => handleVote(a, 1)}
                      disabled={votingId === a.id}
                      title={t('voteUp')}
                      className={`flex items-center gap-0.5 text-[11px] px-1.5 py-1 border transition-colors disabled:opacity-50 ${
                        a.user_vote === 1
                          ? 'bg-green-900/40 border-green-700 text-green-400'
                          : 'border-zinc-700 text-zinc-500 hover:text-green-400 hover:border-green-700'
                      }`}
                    >
                      👍 <span>{a.upvotes ?? 0}</span>
                    </button>
                    <button
                      onClick={() => handleVote(a, -1)}
                      disabled={votingId === a.id}
                      title={t('voteDown')}
                      className={`flex items-center gap-0.5 text-[11px] px-1.5 py-1 border transition-colors disabled:opacity-50 ${
                        a.user_vote === -1
                          ? 'bg-red-900/40 border-red-700 text-red-400'
                          : 'border-zinc-700 text-zinc-500 hover:text-red-400 hover:border-red-700'
                      }`}
                    >
                      👎 <span>{a.downvotes ?? 0}</span>
                    </button>
                  </>
                )}
                {!loggedIn && (a.upvotes > 0 || a.downvotes > 0) && (
                  <span className="text-[10px] text-zinc-600">👍{a.upvotes} 👎{a.downvotes}</span>
                )}
                <button
                  onClick={() => handleLoad(a)}
                  className="text-[11px] px-2 py-1 border border-zinc-600 text-zinc-400 hover:text-zinc-200 uppercase tracking-wide"
                  title={t('viewOnlyHint')}
                >
                  {t('viewButton')}
                </button>
                {loggedIn && (
                  <button
                    onClick={() => handleCopy(a)}
                    disabled={copying === a.id}
                    className="text-[11px] px-2 py-1 bg-amber-900/30 border border-amber-800 text-amber-400 hover:bg-amber-800/40 disabled:opacity-50 uppercase tracking-wide"
                  >
                    {copied === a.id ? t('copiedLabel') : copying === a.id ? '…' : t('copyButton')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {!loggedIn && (
        <p className="text-[11px] text-zinc-600 text-center mt-2">{t('loginToCopyHint')}</p>
      )}
    </div>
  );
}

// ── Friends tab ──────────────────────────────────────────────────────────────

function FriendsTab() {
  const t = useT();
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [requests, setRequests] = useState<FriendRequestRow[]>([]);
  const [search, setSearch]   = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [busy, setBusy]       = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function loadFriends() {
    setLoading(true);
    try {
      const [fr, rq] = await Promise.all([api.listFriends(), api.getFriendRequests()]);
      setFriends(fr.friends); setRequests(rq.requests);
    }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadFriends(); }, []);

  function onSearchChange(v: string) {
    setSearch(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (v.trim().length < 2) { setResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try { const r = await api.searchUsers(v.trim()); setResults(r.users); }
      catch { setResults([]); }
      finally { setSearching(false); }
    }, 400);
  }

  async function handleAdd(username: string) {
    setBusy(username); setError('');
    try {
      const res = await api.addFriend(username);
      await loadFriends();
      setResults(r => r.map(u => u.username === username
        ? { ...u, isFriend: res.status === 'accepted', requestPending: res.status === 'pending', theyRequestedMe: false }
        : u));
    }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(''); }
  }

  async function handleRemove(username: string) {
    setBusy(username); setError('');
    try {
      await api.removeFriend(username);
      await loadFriends();
      setResults(r => r.map(u => u.username === username ? { ...u, isFriend: false, requestPending: false } : u));
    }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(''); }
  }

  async function handleRespond(username: string, accept: boolean) {
    setBusy(username); setError('');
    try {
      await api.respondToFriendRequest(username, accept);
      await loadFriends();
      setResults(r => r.map(u => u.username === username
        ? { ...u, isFriend: accept, theyRequestedMe: false }
        : u));
    }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(''); }
  }

  return (
    <div className="p-4 space-y-4">
      {/* Search */}
      <div>
        <input
          value={search}
          onChange={e => onSearchChange(e.target.value)}
          placeholder={t('searchPlayersPlaceholder')}
          className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-sm px-3 py-2 outline-none"
        />
        {searching && <p className="text-zinc-500 text-xs mt-1">{t('searchingLabel')}</p>}
        {results.length > 0 && (
          <div className="mt-2 space-y-1.5">
            {results.map(u => (
              <div key={u.username} className="flex items-center gap-3 bg-zinc-800 border border-zinc-700 px-3 py-2">
                <Avatar username={u.username} avatar={u.avatar} size={28} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-zinc-200">{u.username}</div>
                  {u.publicArmyCount > 0 && (
                    <div className="text-[10px] text-zinc-500">{u.publicArmyCount} {u.publicArmyCount === 1 ? t('publicArmySingular') : t('publicArmyPlural')}</div>
                  )}
                </div>
                {u.isFriend ? (
                  <button
                    disabled={busy === u.username}
                    onClick={() => handleRemove(u.username)}
                    className="text-[11px] px-2.5 py-1 border border-red-900/50 text-red-600 hover:text-red-400 hover:border-red-700 uppercase tracking-wide disabled:opacity-50 transition-colors"
                  >
                    {t('removeLabel')}
                  </button>
                ) : u.theyRequestedMe ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={busy === u.username}
                      onClick={() => handleRespond(u.username, true)}
                      className="text-[11px] px-2 py-1 border border-emerald-700 text-emerald-500 hover:text-emerald-400 hover:bg-emerald-900/20 uppercase tracking-wide disabled:opacity-50"
                    >
                      {t('acceptFriendButton')}
                    </button>
                    <button
                      disabled={busy === u.username}
                      onClick={() => handleRespond(u.username, false)}
                      className="text-[11px] px-2 py-1 border border-red-900/50 text-red-600 hover:text-red-400 uppercase tracking-wide disabled:opacity-50"
                    >
                      {t('declineFriendButton')}
                    </button>
                  </div>
                ) : u.requestPending ? (
                  <button
                    disabled={busy === u.username}
                    onClick={() => handleRemove(u.username)}
                    title={t('cancelRequestHint')}
                    className="text-[11px] px-2.5 py-1 border border-zinc-700 text-zinc-500 hover:text-red-400 hover:border-red-700 uppercase tracking-wide disabled:opacity-50 transition-colors"
                  >
                    {t('requestPendingLabel')}
                  </button>
                ) : (
                  <button
                    disabled={busy === u.username}
                    onClick={() => handleAdd(u.username)}
                    className="text-[11px] px-2.5 py-1 border border-amber-800 text-amber-600 hover:text-amber-400 hover:border-amber-600 uppercase tracking-wide disabled:opacity-50 transition-colors"
                  >
                    {t('addFriendButton')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-red-400 text-xs">{error}</p>}

      {/* Incoming requests */}
      {requests.length > 0 && (
        <div>
          <div className="text-[11px] uppercase tracking-widest text-amber-500 mb-2">{t('incomingRequestsHeader')}</div>
          <div className="space-y-1.5">
            {requests.map(r => (
              <div key={r.username} className="flex items-center gap-3 bg-amber-950/20 border border-amber-800/50 px-3 py-2">
                <Avatar username={r.username} avatar={r.avatar} size={28} />
                <div className="flex-1 min-w-0 text-sm text-zinc-200">{r.username}</div>
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={busy === r.username}
                    onClick={() => handleRespond(r.username, true)}
                    className="text-[11px] px-2 py-1 border border-emerald-700 text-emerald-500 hover:text-emerald-400 hover:bg-emerald-900/20 uppercase tracking-wide disabled:opacity-50"
                  >
                    {t('acceptFriendButton')}
                  </button>
                  <button
                    disabled={busy === r.username}
                    onClick={() => handleRespond(r.username, false)}
                    className="text-[11px] px-2 py-1 border border-red-900/50 text-red-600 hover:text-red-400 uppercase tracking-wide disabled:opacity-50"
                  >
                    {t('declineFriendButton')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends list */}
      <div>
        <div className="text-[11px] uppercase tracking-widest text-zinc-600 mb-2">
          {loading ? t('loadingEllipsis') : friends.length === 0 ? t('noFriendsYet') : `${friends.length} ${friends.length === 1 ? t('friendSingular') : t('friendPlural')}`}
        </div>
        <div className="space-y-1.5">
          {friends.map(f => (
            <div key={f.username} className="flex items-center gap-3 bg-zinc-800/50 border border-zinc-700 px-3 py-2">
              <Avatar username={f.username} avatar={f.avatar} size={28} />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-zinc-200">{f.username}</div>
                {f.publicArmyCount > 0 && (
                  <div className="text-[10px] text-zinc-500">{f.publicArmyCount} {f.publicArmyCount === 1 ? t('publicArmySingular') : t('publicArmyPlural')}</div>
                )}
              </div>
              <button
                disabled={busy === f.username}
                onClick={() => handleRemove(f.username)}
                className="text-zinc-600 hover:text-red-400 text-sm disabled:opacity-50"
                title={t('removeFriend')}
              >×</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Preferences tab ──────────────────────────────────────────────────────────

function PrefsTab() {
  const t = useT();
  const { prefs, setPrefs } = usePrefs();

  const AUTOSAVE_OPTIONS: { value: AutosaveInterval; label: string; desc: string }[] = [
    { value: 'off',        label: t('autosaveOff'),     desc: t('autosaveOffDesc') },
    { value: 'close-only', label: t('autosaveOnClose'), desc: t('autosaveOnCloseDesc') },
    { value: '30s',        label: t('autosave30s'),     desc: t('autosave30sDesc') },
    { value: '5min',       label: t('autosave5min'),    desc: t('autosave5minDesc') },
  ];
  const ENGAGEMENT_OPTIONS: { value: EngagementType | ''; label: string }[] = [
    { value: '',         label: t('noDefault') },
    { value: 'skirmish', label: t('skirmish') },
    { value: 'pitched',  label: t('pitched') },
    { value: 'epic',     label: t('epic') },
  ];
  const DEFAULT_POINTS_OPTIONS: { value: number | ''; label: string }[] = [
    { value: '' as const, label: t('noDefault') },
    { value: 500,  label: '500 pts' }, { value: 750,  label: '750 pts' },
    { value: 1000, label: '1 000 pts' }, { value: 1500, label: '1 500 pts' },
    { value: 2000, label: '2 000 pts' }, { value: 2500, label: '2 500 pts' },
    { value: 3000, label: '3 000 pts' },
  ];

  return (
    <div className="p-5 space-y-5">
      <section>
        <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('cloudAutosave')}</div>
        <p className="text-[11px] text-zinc-500 mb-3">{t('autosaveDesc')}</p>
        <div className="space-y-2">
          {AUTOSAVE_OPTIONS.map(opt => (
            <label key={opt.value} className="flex items-start gap-3 cursor-pointer group">
              <input type="radio" name="autosave" value={opt.value} checked={prefs.autosaveInterval === opt.value}
                onChange={() => setPrefs({ autosaveInterval: opt.value })} className="mt-0.5 accent-amber-500" />
              <div>
                <div className="text-sm text-zinc-200 group-hover:text-amber-300 transition-colors">{opt.label}</div>
                <div className="text-[11px] text-zinc-500">{opt.desc}</div>
              </div>
            </label>
          ))}
        </div>
      </section>
      <div className="border-t border-zinc-800" />
      <section>
        <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('defaultEngagement')}</div>
        <div className="space-y-2">
          {ENGAGEMENT_OPTIONS.map(opt => (
            <label key={opt.value} className="flex items-center gap-3 cursor-pointer group">
              <input type="radio" name="engagement" value={opt.value} checked={prefs.defaultEngagement === opt.value}
                onChange={() => setPrefs({ defaultEngagement: opt.value as EngagementType | '' })} className="accent-amber-500" />
              <span className="text-sm text-zinc-200 group-hover:text-amber-300 transition-colors">{opt.label}</span>
            </label>
          ))}
        </div>
      </section>
      <div className="border-t border-zinc-800" />
      <section>
        <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('defaultPointsLimit')}</div>
        <div className="grid grid-cols-2 gap-1.5">
          {DEFAULT_POINTS_OPTIONS.map(opt => (
            <label key={String(opt.value)} className="flex items-center gap-2 cursor-pointer group">
              <input type="radio" name="points" value={String(opt.value)} checked={prefs.defaultPoints === opt.value}
                onChange={() => setPrefs({ defaultPoints: opt.value as number | '' })} className="accent-amber-500" />
              <span className="text-sm text-zinc-200 group-hover:text-amber-300 transition-colors">{opt.label}</span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}

// ── Account tab ──────────────────────────────────────────────────────────────

const AVATAR_GROUPS: { label: string; items: { key: string; label: string }[] }[] = [
  { label: 'Space Marines', items: [
    { key: 'faction-symbols/space-marines',   label: 'Space Marines' },
    { key: 'legion-symbols/blood-angels',     label: 'Blood Angels' },
    { key: 'legion-symbols/dark-angels',      label: 'Dark Angels' },
    { key: 'legion-symbols/imperial-fists',   label: 'Imperial Fists' },
    { key: 'legion-symbols/black-templars',   label: 'Black Templars' },
    { key: 'legion-symbols/white-scars',      label: 'White Scars' },
    { key: 'legion-symbols/space-wolves',     label: 'Space Wolves' },
    { key: 'legion-symbols/blood-ravens',     label: 'Blood Ravens' },
    { key: 'legion-symbols/deathwatch',       label: 'Deathwatch' },
  ]},
  { label: 'Chaos Space Marines', items: [
    { key: 'faction-symbols/chaos-space-marines', label: 'Chaos SM' },
    { key: 'legion-symbols/black-legion',     label: 'Black Legion' },
    { key: 'legion-symbols/alpha-legion',     label: 'Alpha Legion' },
    { key: 'legion-symbols/iron-warriors',    label: 'Iron Warriors' },
    { key: 'legion-symbols/night-lords',      label: 'Night Lords' },
    { key: 'legion-symbols/word-bearers',     label: 'Word Bearers' },
    { key: 'legion-symbols/world-eaters',     label: 'World Eaters' },
    { key: 'legion-symbols/death-guard',      label: 'Death Guard' },
    { key: 'legion-symbols/thousand-sons',    label: 'Thousand Sons' },
    { key: 'legion-symbols/emperors-children',label: "Emperor's Children" },
  ]},
  { label: 'Chaos Daemons', items: [
    { key: 'faction-symbols/chaos-daemons',   label: 'Chaos Daemons' },
    { key: 'legion-symbols/khorne-god',       label: 'Khorne' },
    { key: 'legion-symbols/nurgle-god',       label: 'Nurgle' },
    { key: 'legion-symbols/slaanesh-god',     label: 'Slaanesh' },
    { key: 'legion-symbols/tzeentch-god',     label: 'Tzeentch' },
  ]},
  { label: 'Imperial Guard', items: [
    { key: 'faction-symbols/imperial-guard',        label: 'Imperial Guard' },
    { key: 'legion-symbols/ig-catachan',            label: 'Catachan' },
    { key: 'legion-symbols/ig-brood-brothers',      label: 'Brood Brothers' },
    { key: 'legion-symbols/ig-lost-and-damned',     label: 'Lost & Damned' },
    { key: 'legion-symbols/ig-gueVesa',             label: "Gue'vesa" },
    { key: 'legion-symbols/renegade-and-heretics',  label: 'Renegades' },
  ]},
  { label: 'Adeptus Mechanicus', items: [
    { key: 'faction-symbols/adeptus-mechanicus',      label: 'AdMech' },
    { key: 'legion-symbols/admech-mars',              label: 'Mars' },
    { key: 'legion-symbols/admech-lucius',            label: 'Lucius' },
    { key: 'legion-symbols/admech-ryza',              label: 'Ryza' },
    { key: 'legion-symbols/admech-metalica',          label: 'Metalica' },
    { key: 'legion-symbols/admech-graia',             label: 'Graia' },
    { key: 'legion-symbols/admech-agripinaa',         label: 'Agripinaa' },
    { key: 'legion-symbols/admech-stygies-viii',      label: 'Stygies VIII' },
    { key: 'legion-symbols/admech-cybernetica',       label: 'Cybernetica' },
    { key: 'legion-symbols/admech-dark-mechanicum',   label: 'Dark Mech' },
    { key: 'legion-symbols/admech-collegia-titanica', label: 'Titanica' },
  ]},
  { label: 'Adeptus Sororitas', items: [
    { key: 'faction-symbols/adeptus-sororitas',           label: 'Sororitas' },
    { key: 'legion-symbols/sororitas-sacred-rose',        label: 'Sacred Rose' },
    { key: 'legion-symbols/sororitas-valorous-heart',     label: 'Valorous Heart' },
    { key: 'legion-symbols/sororitas-ebon-chalice',       label: 'Ebon Chalice' },
    { key: 'legion-symbols/sororitas-argent-shroud',      label: 'Argent Shroud' },
    { key: 'legion-symbols/sororitas-our-martyred-lady',  label: 'Martyred Lady' },
    { key: 'legion-symbols/sororitas-bloody-rose',        label: 'Bloody Rose' },
  ]},
  { label: 'Eldar', items: [
    { key: 'faction-symbols/eldar',           label: 'Eldar' },
    { key: 'legion-symbols/eldar-iyanden',    label: 'Iyanden' },
    { key: 'legion-symbols/eldar-saim-hann',  label: 'Saim-Hann' },
    { key: 'legion-symbols/eldar-biel-tan',   label: 'Biel-Tan' },
    { key: 'legion-symbols/eldar-alaitoc',    label: 'Alaitoc' },
    { key: 'legion-symbols/eldar-altansar',   label: 'Altansar' },
    { key: 'legion-symbols/ynnari',           label: 'Ynnari' },
  ]},
  { label: 'Harlequins',       items: [{ key: 'faction-symbols/harlequins',       label: 'Harlequins' }] },
  { label: 'Dark Eldar',       items: [{ key: 'faction-symbols/dark-eldar',        label: 'Dark Eldar' }] },
  { label: 'Tau Empire', items: [
    { key: 'faction-symbols/tau-empire',      label: 'Tau Empire' },
    { key: 'legion-symbols/tau-farsight',     label: 'Farsight' },
    { key: 'legion-symbols/tau-kroot',        label: 'Kroot' },
  ]},
  { label: 'Orks', items: [
    { key: 'faction-symbols/orks',            label: 'Orks' },
    { key: 'legion-symbols/orks-goffs',       label: 'Goffs' },
    { key: 'legion-symbols/orks-bad-moons',   label: 'Bad Moons' },
    { key: 'legion-symbols/orks-snakebites',  label: 'Snakebites' },
    { key: 'legion-symbols/orks-evil-sunz',   label: 'Evil Sunz' },
    { key: 'legion-symbols/orks-blood-axes',  label: 'Blood Axes' },
    { key: 'legion-symbols/orks-deathskulls', label: 'Deathskulls' },
  ]},
  { label: 'Necrons',           items: [
    { key: 'faction-symbols/necrons',         label: 'Necrons' },
    { key: 'legion-symbols/necrons-ctan',     label: "C'tan" },
  ]},
  { label: 'Tyranids',          items: [{ key: 'faction-symbols/tyranids',          label: 'Tyranids' }] },
  { label: 'Genestealer Cults', items: [{ key: 'faction-symbols/genestealer-cults', label: 'GSC' }] },
  { label: 'Grey Knights',      items: [{ key: 'faction-symbols/grey-knights',      label: 'Grey Knights' }] },
  { label: 'Adeptus Custodes',  items: [{ key: 'faction-symbols/adeptus-custodes',  label: 'Custodes' }] },
  { label: 'Inquisition',       items: [{ key: 'faction-symbols/inquisition',       label: 'Inquisition' }] },
  { label: 'Imperial Navy',     items: [{ key: 'faction-symbols/imperial-navy',     label: 'Imperial Navy' }] },
  { label: 'Assassins',         items: [{ key: 'faction-symbols/assassins',         label: 'Assassins' }] },
  { label: 'Leagues of Votann', items: [{ key: 'faction-symbols/leagues-of-votann', label: 'Votann' }] },
  { label: 'Supplements', items: [
    { key: 'faction-symbols/horus-heresy',    label: 'Horus Heresy' },
    { key: 'faction-symbols/escalation',      label: 'Escalation' },
    { key: 'legion-symbols/skull-01',         label: 'Skull' },
  ]},
];

const AVATAR_PALETTE = [
  { labelKey: 'colWhite' as const, hex: '#ffffff' },
  { labelKey: 'colGold' as const, hex: '#d4af37' },
  { labelKey: 'colRed' as const, hex: '#ef4444' },
  { labelKey: 'colBlue' as const, hex: '#3b82f6' },
  { labelKey: 'colGreen' as const, hex: '#22c55e' },
  { labelKey: 'colPurple' as const, hex: '#a855f7' },
  { labelKey: 'colOrange' as const, hex: '#f97316' },
  { labelKey: 'colCyan' as const, hex: '#06b6d4' },
  { labelKey: 'colPink' as const, hex: '#f43f5e' },
  { labelKey: 'colBone' as const, hex: '#e8dcc8' },
];

const SOCIAL_PLATFORMS: { key: string; label: string; placeholder: string }[] = [
  { key: 'discord',   label: 'Discord',   placeholder: 'username' },
  { key: 'twitter',   label: 'X / Twitter', placeholder: '@handle' },
  { key: 'instagram', label: 'Instagram', placeholder: '@handle' },
  { key: 'twitch',    label: 'Twitch',    placeholder: 'handle' },
  { key: 'youtube',   label: 'YouTube',   placeholder: 'channel' },
  { key: 'reddit',    label: 'Reddit',    placeholder: 'u/handle' },
  { key: 'github',    label: 'GitHub',    placeholder: 'username' },
];

function AccountTab({ username, avatar: initAvatar, socialLinks: initLinks, socialPublic: initPublic, onLogout, onClose, onProfileUpdate, onOpenCampaign }: {
  username: string;
  avatar?: string | null;
  socialLinks?: Record<string, string>;
  socialPublic?: boolean;
  onLogout: () => void;
  onClose: () => void;
  onProfileUpdate?: (patch: { avatar?: string | null; socialLinks?: Record<string, string>; socialPublic?: boolean }) => void;
  onOpenCampaign?: (campaignId: number) => void;
}) {
  // Avatar state: faction key + tint color, OR custom image, OR null (initials)
  const initParsed = (() => {
    const av = initAvatar;
    if (!av) return { key: null as string|null, color: '#d4af37', custom: null as string|null };
    if (av.startsWith('data:')) return { key: null as string|null, color: '#d4af37', custom: av };
    const hi = av.indexOf('#');
    if (hi >= 0) return { key: av.slice(0, hi), color: av.slice(hi), custom: null as string|null };
    return { key: av, color: '#ffffff', custom: null as string|null };
  })();
  const [selKey,    setSelKey]    = useState<string|null>(initParsed.key);
  const [selColor,  setSelColor]  = useState(initParsed.color);
  const [selCustom, setSelCustom] = useState<string|null>(initParsed.custom);
  const curAvatar = selCustom ?? (selKey ? `${selKey}${selColor}` : null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initGroup = AVATAR_GROUPS.find(g => g.items.some(i => i.key === selKey))?.label;
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set(initGroup ? [initGroup] : []));
  function toggleGroup(label: string) {
    setExpandedGroups(prev => {
      const n = new Set(prev);
      if (n.has(label)) n.delete(label); else n.add(label);
      return n;
    });
  }

  const [links, setLinks]           = useState<Record<string, string>>(initLinks ?? {});
  const [linksPublic, setLinksPublic] = useState(initPublic ?? false);
  const t = useT();
  const [saving, setSaving]         = useState(false);
  const [msg, setMsg]               = useState('');

  // My Campaigns — quick-open list, so a Planetary Assault campaign doesn't require remembering
  // "hit the Campaign button on the home screen" every time.
  const [campaigns, setCampaigns]   = useState<api.CampaignSummary[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  useEffect(() => {
    api.listCampaigns().then(r => setCampaigns(r.campaigns)).catch(() => {}).finally(() => setCampaignsLoading(false));
  }, []);

  // Security
  const [showSecurity, setShowSecurity]   = useState(false);
  const [recoveryCode, setRecoveryCode]   = useState<string | null>(null);
  const [codeRevealed, setCodeRevealed]   = useState(false);
  const [codeLoading, setCodeLoading]     = useState(false);
  const [secQuestion, setSecQuestion]     = useState<string | null>(null);
  const [editQuestion, setEditQuestion]   = useState('');
  const [editAnswer, setEditAnswer]       = useState('');
  const [secBusy, setSecBusy]             = useState(false);
  const [secError, setSecError]           = useState('');
  const [secMsg, setSecMsg]               = useState('');
  const [pwOpen, setPwOpen]               = useState(false);
  const [pwCurrent, setPwCurrent]         = useState('');
  const [pwNew, setPwNew]                 = useState('');
  const [pwMsg, setPwMsg]                 = useState('');
  const [unOpen, setUnOpen]               = useState(false);
  const [unNew, setUnNew]                 = useState('');
  const [unPw, setUnPw]                   = useState('');
  const [unMsg, setUnMsg]                 = useState('');

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d')!;
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, 128, 128);
        const dataURL = canvas.toDataURL('image/jpeg', 0.75);
        if (dataURL.length > 180000) { setMsg(t('imageTooLarge')); return; }
        setSelCustom(dataURL); setSelKey(null);
      };
      img.src = ev.target!.result as string;
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProfile() {
    setSaving(true); setMsg('');
    try {
      const res = await api.updateProfile({ avatar: curAvatar, socialLinks: links, socialPublic: linksPublic });
      onProfileUpdate?.({ avatar: res.avatar, socialLinks: res.socialLinks, socialPublic: res.socialPublic });
      setMsg(t('savedMsg'));
      setTimeout(() => setMsg(''), 2000);
    } catch (err) { setMsg((err as Error).message); }
    finally { setSaving(false); }
  }

  async function loadSecurity() {
    setCodeLoading(true);
    try {
      const codeRes = await api.getRecoveryCode();
      setRecoveryCode(codeRes.hasCode ? codeRes.code : null);
      const qRes = await api.getSecretQuestion(username);
      setSecQuestion(qRes.hasSecretQuestion ? qRes.question : null);
    } catch (err) { setSecError((err as Error).message); }
    finally { setCodeLoading(false); }
  }

  async function handleChangePassword() {
    setSecBusy(true); setSecError(''); setPwMsg('');
    try {
      await api.changePassword(pwCurrent, pwNew);
      setPwCurrent(''); setPwNew(''); setPwOpen(false);
      setPwMsg(t('passwordChangedMsg'));
      setTimeout(() => setPwMsg(''), 3000);
    } catch (err) { setSecError((err as Error).message); }
    finally { setSecBusy(false); }
  }

  async function handleChangeUsername() {
    setSecBusy(true); setSecError(''); setUnMsg('');
    try {
      await api.changeUsername(unNew.trim(), unPw);
      setUnPw(''); setUnNew(''); setUnOpen(false);
      setUnMsg(t('usernameChangedMsg'));
      // the name is shown all over the app (header, friends, leagues): reload so every place reads the new one
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) { setSecError((err as Error).message); }
    finally { setSecBusy(false); }
  }

  function toggleSecurity() {
    const next = !showSecurity;
    setShowSecurity(next);
    if (next && recoveryCode === null && secQuestion === null) loadSecurity();
  }

  async function handleSaveSecretQuestion() {
    setSecBusy(true); setSecError(''); setSecMsg('');
    try {
      if (!editQuestion.trim()) {
        await api.setSecretQuestion(null);
        setSecQuestion(null);
      } else {
        if (!editAnswer.trim()) { setSecError('Answer is required.'); return; }
        await api.setSecretQuestion(editQuestion.trim(), editAnswer.trim());
        setSecQuestion(editQuestion.trim());
      }
      setEditQuestion(''); setEditAnswer('');
      setSecMsg('Saved!');
      setTimeout(() => setSecMsg(''), 2000);
    } catch (err) { setSecError((err as Error).message); }
    finally { setSecBusy(false); }
  }

  return (
    <div className="p-4 space-y-5">
      {/* Avatar */}
      <section>
        <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-2">{t('avatarLabel')}</div>
        <div className="flex items-center gap-3 mb-3">
          <Avatar username={username} avatar={curAvatar} size={44} />
          <div className="text-sm text-zinc-200 font-semibold">{username}</div>
          {selCustom && (
            <button onClick={() => setSelCustom(null)} className="text-[10px] text-zinc-500 hover:text-red-400 underline underline-offset-2 ml-auto">{t('removeImageButton')}</button>
          )}
        </div>

        {/* Color palette — shown when a faction symbol is selected */}
        {selKey && !selCustom && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wide shrink-0">{t('colorLabel')}</span>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_PALETTE.map(c => (
                <button key={c.hex} onClick={() => setSelColor(c.hex)} title={t(c.labelKey)}
                  className={`w-5 h-5 rounded-full border-2 transition-transform ${selColor === c.hex ? 'border-amber-400 scale-110' : 'border-transparent hover:border-zinc-400'}`}
                  style={{ background: c.hex }} />
              ))}
            </div>
          </div>
        )}

        {/* Faction symbol picker — grouped, collapsible */}
        <div className="border border-zinc-800 mb-3">
          {/* "None" row */}
          <button
            onClick={() => { setSelKey(null); setSelCustom(null); }}
            className={`w-full flex items-center gap-2 px-2 py-1.5 text-[11px] text-left transition-colors ${
              !selKey && !selCustom ? 'bg-amber-900/30 text-amber-400' : 'text-zinc-400 hover:bg-zinc-800'
            }`}
          >
            <Avatar username={username} avatar={null} size={20} />
            <span>{t('noneInitials')}</span>
          </button>
          <div className="border-t border-zinc-800" />
          {AVATAR_GROUPS.map(group => {
            const open = expandedGroups.has(group.label);
            const groupHasSel = group.items.some(i => i.key === selKey) && !selCustom;
            return (
              <div key={group.label} className="border-t border-zinc-800 first:border-t-0">
                <button
                  onClick={() => toggleGroup(group.label)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-[11px] uppercase tracking-wide transition-colors ${
                    groupHasSel ? 'text-amber-400 bg-amber-900/20' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50'
                  }`}
                >
                  <span>{nm(group.label)}</span>
                  <span className="text-zinc-600">{open ? '▾' : '▸'}</span>
                </button>
                {open && (
                  <div className="grid grid-cols-7 gap-1 p-2 bg-zinc-900/40">
                    {group.items.map(item => (
                      <button
                        key={item.key}
                        onClick={() => { setSelKey(item.key); setSelCustom(null); }}
                        title={nm(item.label)}
                        className={`aspect-square flex items-center justify-center rounded border ${
                          selKey === item.key && !selCustom
                            ? 'border-amber-500 bg-amber-900/30'
                            : 'border-zinc-700 bg-zinc-800 hover:border-zinc-500'
                        }`}
                      >
                        <div style={{
                          width: 20, height: 20,
                          backgroundColor: selColor,
                          WebkitMaskImage: `url(/${item.key}.svg)`,
                          maskImage:        `url(/${item.key}.svg)`,
                          WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
                          WebkitMaskSize:   'contain',   maskSize:   'contain',
                          WebkitMaskPosition: 'center',  maskPosition: 'center',
                        }} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Custom image upload */}
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
        <button
          onClick={() => fileInputRef.current?.click()}
          className="text-[11px] px-3 py-1.5 border border-zinc-700 bg-zinc-800 hover:border-zinc-500 text-zinc-300 uppercase tracking-wide"
        >
          {selCustom ? t('replaceImageButton') : t('uploadImageButton')}
        </button>
        <span className="text-[10px] text-zinc-600 ml-2">{t('imageUploadHint')}</span>
      </section>

      {/* My Campaigns — only shown once there's something to jump to, keeps the tab lean for the
          majority of accounts that never touch Campaign mode. */}
      {!campaignsLoading && campaigns.length > 0 && (
        <>
          <div className="border-t border-zinc-800" />
          <section>
            <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-2">{t('myCampaignsLabel')}</div>
            <div className="space-y-1.5">
              {campaigns.map(c => (
                <div key={c.id} className="flex items-center gap-3 bg-zinc-800/50 border border-zinc-700 px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-zinc-200 truncate">{c.name}</div>
                    <div className="text-[10px] text-zinc-500">
                      {c.role === 'gm' ? t('campaignRoleGm') : (c.faction ?? t('campaignRolePlayer'))}
                      {c.status === 'finished' && <span className="text-amber-600 ml-1">· {t('campaignFinishedBadge')}</span>}
                    </div>
                  </div>
                  <button
                    onClick={() => onOpenCampaign?.(c.id)}
                    className="text-[11px] px-2.5 py-1 border border-emerald-800 text-emerald-500 hover:text-emerald-400 hover:border-emerald-600 uppercase tracking-wide"
                  >
                    {t('openButton')}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <div className="border-t border-zinc-800" />

      {/* Social links */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <div className="text-[11px] uppercase tracking-widest text-amber-600">{t('socialLinksLabel')}</div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={linksPublic} onChange={e => setLinksPublic(e.target.checked)} className="accent-amber-500" />
            <span className="text-[11px] text-zinc-400">{t('visibleToOthers')}</span>
          </label>
        </div>
        <div className="space-y-2">
          {SOCIAL_PLATFORMS.map(p => (
            <div key={p.key} className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-500 w-20 shrink-0">{p.label}</span>
              <input
                value={links[p.key] ?? ''}
                onChange={e => setLinks(prev => ({ ...prev, [p.key]: e.target.value }))}
                placeholder={p.placeholder}
                className="flex-1 bg-zinc-800 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-sm px-2 py-1.5 outline-none"
              />
            </div>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          disabled={saving}
          onClick={handleSaveProfile}
          className="text-[11px] px-4 py-1.5 bg-amber-800 border border-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 uppercase tracking-wide"
        >
          {msg || t('saveProfile')}
        </button>
      </div>

      <div className="border-t border-zinc-800" />

      {/* Security */}
      <div className="border border-zinc-800 bg-zinc-900/40">
        <button onClick={toggleSecurity} className="w-full flex items-center justify-between px-4 py-3 text-[11px] text-zinc-400 hover:text-amber-400 uppercase tracking-wide transition-colors">
          <span>{t('accountSecurity')}</span>
          <span className="text-zinc-600">{showSecurity ? '▾' : '▸'}</span>
        </button>
        {showSecurity && (
          <div className="px-4 pb-4 space-y-4 border-t border-zinc-800">
            {secError && <p className="text-red-400 text-xs pt-3">{secError}</p>}
            <div className="pt-3">
              <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('recoveryCodeLabel')}</div>
              {codeLoading ? <p className="text-zinc-500 text-xs">{t('loadingEllipsis')}</p> : recoveryCode ? (
                <div className="flex items-center gap-2">
                  <div className={`bg-zinc-950 border border-amber-700 text-amber-400 font-mono text-sm px-3 py-2 tracking-widest flex-1 select-all ${codeRevealed ? '' : 'blur-sm'}`}>{recoveryCode}</div>
                  <button onClick={() => setCodeRevealed(v => !v)} className="text-lg px-2 text-zinc-400 hover:text-amber-400">{codeRevealed ? '🙈' : '👁'}</button>
                </div>
              ) : (
                <p className="text-zinc-500 text-xs italic">{t('noRecoveryCode')}</p>
              )}
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('changeUsernameLabel')}</div>
              <p className="text-zinc-500 text-[11px] mb-1">{username}</p>
              {unMsg && <p className="text-emerald-400 text-xs mb-1">{unMsg}</p>}
              {!unOpen ? (
                <button onClick={() => setUnOpen(true)} className="text-[11px] text-zinc-500 hover:text-amber-400 underline underline-offset-2">{t('changeButton')}</button>
              ) : (
                <div className="space-y-2">
                  <input type="text" autoComplete="off" maxLength={24} value={unNew} onChange={e => setUnNew(e.target.value)} placeholder={t('newUsernamePlaceholder')} className="w-full bg-zinc-800 border border-zinc-600 text-zinc-100 text-xs px-2 py-1.5 outline-none focus:border-amber-600" />
                  <input type="password" autoComplete="current-password" value={unPw} onChange={e => setUnPw(e.target.value)} placeholder={t('currentPasswordPlaceholder')} className="w-full bg-zinc-800 border border-zinc-600 text-zinc-100 text-xs px-2 py-1.5 outline-none focus:border-amber-600" />
                  <div className="flex gap-2">
                    <button disabled={secBusy || !unPw || !/^[a-zA-Z0-9_-]{3,24}$/.test(unNew.trim()) || unNew.trim() === username} onClick={handleChangeUsername} className="text-[11px] px-3 py-1.5 bg-amber-800 border border-amber-600 text-white hover:bg-amber-700 disabled:opacity-50">{t('changeButton')}</button>
                    <button onClick={() => { setUnOpen(false); setUnNew(''); setUnPw(''); }} className="text-[11px] px-3 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-300 hover:bg-zinc-600">✕</button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('changePasswordLabel')}</div>
              {pwMsg && <p className="text-emerald-400 text-xs mb-1">{pwMsg}</p>}
              {!pwOpen ? (
                <button onClick={() => setPwOpen(true)} className="text-[11px] text-zinc-500 hover:text-amber-400 underline underline-offset-2">{t('changeButton')}</button>
              ) : (
                <div className="space-y-2">
                  <input type="password" autoComplete="current-password" value={pwCurrent} onChange={e => setPwCurrent(e.target.value)} placeholder={t('currentPasswordPlaceholder')} className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-600 outline-none text-sm text-zinc-200 px-3 py-2" />
                  <input type="password" autoComplete="new-password" value={pwNew} onChange={e => setPwNew(e.target.value)} placeholder={t('newPasswordPlaceholder')} className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-600 outline-none text-sm text-zinc-200 px-3 py-2" />
                  <div className="flex gap-2">
                    <button disabled={secBusy || !pwCurrent || pwNew.length < 8} onClick={handleChangePassword} className="text-[11px] px-3 py-1.5 bg-amber-800 border border-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 uppercase tracking-wide">{t('save')}</button>
                    <button onClick={() => { setPwOpen(false); setPwCurrent(''); setPwNew(''); }} className="text-[11px] px-3 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-300 hover:bg-zinc-600 uppercase tracking-wide">{t('cancel')}</button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-widest text-amber-600 mb-1">{t('secretQuestionSectionLabel')}</div>
              {secQuestion && !editQuestion && (
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-zinc-300 text-sm">{secQuestion}</span>
                  <button onClick={() => setEditQuestion(secQuestion)} className="text-[11px] text-zinc-500 hover:text-amber-400 underline underline-offset-2 shrink-0">{t('changeButton')}</button>
                </div>
              )}
              {(!secQuestion || editQuestion) && (
                <div className="space-y-2">
                  {!secQuestion && <p className="text-zinc-500 text-[11px] italic">{t('secretQuestionOptionalHint')}</p>}
                  <input value={editQuestion} onChange={e => setEditQuestion(e.target.value)} placeholder={t('secretQuestionExample')} className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-sm px-3 py-2 outline-none" />
                  {editQuestion.trim() && <input value={editAnswer} onChange={e => setEditAnswer(e.target.value)} placeholder={t('answerPlaceholder')} className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-sm px-3 py-2 outline-none" />}
                  <div className="flex gap-2">
                    <button disabled={secBusy} onClick={handleSaveSecretQuestion} className="text-[11px] px-3 py-1.5 bg-amber-800 border border-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 uppercase tracking-wide">{secMsg || t('save')}</button>
                    {secQuestion && <button onClick={() => { setEditQuestion(''); setEditAnswer(''); }} className="text-[11px] px-3 py-1.5 bg-zinc-700 border border-zinc-600 text-zinc-300 hover:bg-zinc-600 uppercase tracking-wide">{t('cancel')}</button>}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <button
        onClick={async () => { await onLogout(); onClose(); }}
        className="w-full text-center text-[11px] text-red-500/70 hover:text-red-400 uppercase tracking-wide py-2 border border-red-900/40 hover:border-red-700/60 transition-colors"
      >
        {t('logoutButton')}
      </button>
    </div>
  );
}

// ── Main modal ───────────────────────────────────────────────────────────────

export function CloudSavesModal({
  username, avatar, socialLinks, socialPublic,
  onClose, onLogout, activeRosterId, onActiveRosterIdChange, onOpenAdmin, onOpenCampaign, onProfileUpdate,
  onLoadCommunityArmy, onLoadCloudRoster, defaultTab,
}: Props) {
  const t = useT();
  const [tab, setTab] = useState<Tab>(defaultTab ?? 'armies');
  const TAB_LABELS = [
    { key: 'armies' as Tab,       label: t('tabMyArmies') },
    { key: 'community' as Tab,    label: t('tabCommunity') },
    { key: 'friends' as Tab,      label: t('tabFriends') },
    { key: 'preferences' as Tab,  label: t('tabPrefs') },
    { key: 'account' as Tab,      label: t('tabAccount') },
  ];

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-start justify-center z-50 p-4 overflow-y-auto"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-zinc-900 border-2 border-amber-800 w-full max-w-xl my-4">
        {/* Header */}
        <div className="flex justify-between items-center px-4 py-3 bg-zinc-800 border-b border-amber-800">
          <div className="flex items-center gap-2.5">
            <Avatar username={username} avatar={avatar} size={28} />
            <h3 className="text-amber-400 uppercase tracking-widest text-sm">{username}</h3>
            {onOpenAdmin && (
              <button
                onClick={() => { onClose(); onOpenAdmin(); }}
                className="flex items-center gap-1.5 text-[10px] px-2 py-0.5 border border-amber-700 text-amber-400 hover:bg-amber-900/30 uppercase tracking-widest transition-colors"
                title="Panel Inquisidor"
              >
                <span
                  style={{
                    display: 'inline-block', width: 14, height: 14, flexShrink: 0,
                    backgroundColor: 'currentColor',
                    maskImage: 'url(/faction-symbols/inquisition.svg)',
                    WebkitMaskImage: 'url(/faction-symbols/inquisition.svg)',
                    maskSize: 'contain', maskRepeat: 'no-repeat', maskPosition: 'center',
                    WebkitMaskSize: 'contain', WebkitMaskRepeat: 'no-repeat', WebkitMaskPosition: 'center',
                  }}
                  aria-hidden="true"
                />
                {t('inquisitorPanel')}
              </button>
            )}
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-700">
          {TAB_LABELS.map(tab_ => (
            <button
              key={tab_.key}
              onClick={() => setTab(tab_.key)}
              className={`flex-1 py-2.5 text-[10px] uppercase tracking-widest transition-colors ${
                tab === tab_.key
                  ? 'text-amber-400 border-b-2 border-amber-500 bg-zinc-800/50'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {tab_.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="max-h-[70vh] overflow-y-auto">
          {tab === 'armies' && (
            <ArmiesTab onClose={onClose} activeRosterId={activeRosterId} onActiveRosterIdChange={onActiveRosterIdChange} onLoadCloudRoster={onLoadCloudRoster} />
          )}
          {tab === 'community' && <CommunityTab loggedIn={true} onClose={onClose} onLoadCommunityArmy={onLoadCommunityArmy} />}
          {tab === 'friends' && <FriendsTab />}
          {tab === 'preferences' && <PrefsTab />}
          {tab === 'account' && (
            <AccountTab
              username={username} avatar={avatar} socialLinks={socialLinks} socialPublic={socialPublic}
              onLogout={onLogout} onClose={onClose} onProfileUpdate={onProfileUpdate} onOpenCampaign={onOpenCampaign}
            />
          )}
        </div>
      </div>
    </div>
  );
}
