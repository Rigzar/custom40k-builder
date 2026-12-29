/** The three pieces the "My armies" tab needs for its folders: the bar on top, the head of a folder and the panel that moves one list. */
import { useState } from 'react';
import { useT } from '../i18n';
import { nm } from '../utils/localName';
import { ROSTER_SORTS, type RosterFilter } from '../utils/rosterList';

const selectCls = 'flex-1 min-w-[7rem] bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] px-2 py-1.5';
const smallBtn = 'text-[10px] px-2 py-1 border uppercase tracking-wide shrink-0 disabled:opacity-50';
const FOLDER_MAX = 40;   // the server cuts at the same length (api/_lib/rosterFolders.js)

export function RosterToolbar({ filter, factions, onChange }: { filter: RosterFilter; factions: string[]; onChange: (f: RosterFilter) => void }) {
  const t = useT();
  const SORT_LABEL = { newest: t('sortNewest'), name: t('sortName'), points: t('sortPoints'), faction: t('sortFaction') };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="search" value={filter.text} onChange={e => onChange({ ...filter, text: e.target.value })} placeholder={t('searchMyArmies')} aria-label={t('searchMyArmies')}
             className="flex-[2] min-w-[9rem] bg-zinc-900 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-[11px] px-2 py-1.5 outline-none" />
      {(factions.length > 1 || filter.faction) && (
        <select className={selectCls} value={filter.faction} onChange={e => onChange({ ...filter, faction: e.target.value })} aria-label={t('filterByFaction')}>
          <option value="">{t('filterByFaction')}</option>
          {factions.map(f => <option key={f} value={f}>{nm(f)}</option>)}
        </select>
      )}
      <select className={selectCls} value={filter.sort} onChange={e => onChange({ ...filter, sort: e.target.value as RosterFilter['sort'] })} aria-label={t('sortBy')}>
        {ROSTER_SORTS.map(s => <option key={s} value={s}>{t('sortBy')}: {SORT_LABEL[s]}</option>)}
      </select>
    </div>
  );
}

export function FolderHead({ folder, count, open, onToggle, onRename }: {
  /** null = the lists in no folder. */
  folder: string | null; count: number; open: boolean; onToggle: () => void; onRename: (to: string | null) => Promise<void>;
}) {
  const t = useT();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function rename(to: string | null) {
    setBusy(true);
    try { await onRename(to); setName(null); } finally { setBusy(false); }
  }
  return (
    <div className="border-b border-zinc-700 pb-1">
      <div className="flex items-center gap-2">
        <button onClick={onToggle} aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-2 text-left text-[12px] text-amber-500 hover:text-amber-300 py-1">
          <span className="w-3 shrink-0">{open ? '▾' : '▸'}</span>
          <span className="truncate">{folder === null ? t('noFolder') : `📁 ${folder}`}</span>
          <span className="text-zinc-500 shrink-0">({count})</span>
        </button>
        {folder !== null && (
          <button onClick={() => setName(name === null ? folder : null)} aria-label={t('renameFolder')} title={t('renameFolder')} className="shrink-0 text-zinc-500 hover:text-amber-400 text-sm px-2 py-1">✎</button>
        )}
      </div>
      {folder !== null && name !== null && (
        <form className="flex items-center gap-1.5 pb-1" onSubmit={e => { e.preventDefault(); if (name.trim()) void rename(name.trim()); }}>
          <input autoFocus value={name} maxLength={FOLDER_MAX} onChange={e => setName(e.target.value)} aria-label={t('folderName')}
                 className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-[11px] px-2 py-1 outline-none" />
          <button type="submit" disabled={busy || !name.trim()} className={`${smallBtn} bg-amber-900/40 border-amber-700 text-amber-400 hover:bg-amber-800/50`}>{t('save')}</button>
          <button type="button" disabled={busy} onClick={() => void rename(null)} title={t('dissolveFolderHint')} className={`${smallBtn} bg-zinc-800 border-red-800/60 text-red-400 hover:bg-red-900/30`}>{t('dissolveFolder')}</button>
        </form>
      )}
    </div>
  );
}

export function FolderPanel({ folder, folders, onMove }: { folder: string | null; folders: string[]; onMove: (to: string | null) => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  async function move(to: string | null) {
    setBusy(true);
    try { await onMove(to); } finally { setBusy(false); }
  }
  return (
    <div className="mt-2 pt-2 border-t border-zinc-700/60 space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {folders.filter(f => f !== folder).map(f => (
          <button key={f} disabled={busy} onClick={() => void move(f)} className={`${smallBtn} normal-case max-w-full truncate bg-zinc-900 border-zinc-600 text-zinc-300 hover:border-amber-600 hover:text-amber-400`}>📁 {f}</button>
        ))}
        {folder !== null && (
          <button disabled={busy} onClick={() => void move(null)} className={`${smallBtn} bg-zinc-800 border-red-800/60 text-red-400 hover:bg-red-900/30`}>{t('takeOutOfFolder')}</button>
        )}
      </div>
      <form className="flex items-center gap-1.5" onSubmit={e => { e.preventDefault(); if (name.trim()) void move(name.trim()); }}>
        <input value={name} maxLength={FOLDER_MAX} onChange={e => setName(e.target.value)} placeholder={t('newFolder')} aria-label={t('newFolder')}
               className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 focus:border-amber-700 text-zinc-200 text-[11px] px-2 py-1 outline-none" />
        <button type="submit" disabled={busy || !name.trim()} className={`${smallBtn} bg-amber-900/40 border-amber-700 text-amber-400 hover:bg-amber-800/50`}>{t('moveToFolder')}</button>
      </form>
    </div>
  );
}
