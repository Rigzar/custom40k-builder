import { useEffect, useMemo, useState } from 'react';
import type { ArmoryItem, FactionData, OptionGroup, Power, Unit } from '../types/data';
import { FACTION_LOADERS } from '../data/loaders';
import { visibleCategories } from '../data/factionCatalog';

/**
 * Codex reader (admin / alpha testers only): a faction's codex as an app, not a sheet. Index on the left, one section at a
 * time on the right, a search over everything, and print. It reads the SAME data the builder uses, so what a datasheet shows
 * here is what the army builder works with. Read-only on purpose (phase 1): editing and writing back to the sheets come later.
 * Labels are English on purpose: it mirrors the English sheets and is not shown to players.
 */

type Section =
  | { k: 'cover' }
  | { k: 'rules'; part: 'archetypes' | 'legacies' | 'traits' }
  | { k: 'unit'; name: string }
  | { k: 'armory'; name: string }
  | { k: 'powers'; name: string };

const same = (a: Section, b: Section) => JSON.stringify(a) === JSON.stringify(b);
const SLOT_ORDER = ['HQ', 'Troops', 'Elites', 'Fast Attack', 'Heavy Support', 'Flyers', 'Dedicated Transport', 'Fortification', 'Lord of War'];
const STAT_ORDER =['M', 'WS', 'BS', 'S', 'T', 'W', 'I', 'A', 'LD', 'SV', 'FRONT', 'SIDE', 'REAR', 'HP'] as const;

function splitAbility(a: string): { label: string; body: string } {
  const i = a.indexOf(':');
  if (i > 0 && i <= 60 && !/[.!?]\s/.test(a.slice(0, i))) return { label: a.slice(0, i).trim(), body: a.slice(i + 1).trim() };
  return { label: '', body: a.trim() };
}

function pts(a: ArmoryItem): string {
  const p = [a.p_unit != null ? `${a.p_unit}` : '-', a.p_char != null ? `${a.p_char}` : '-'];
  if (a.p_veh != null) p.push(`${a.p_veh}`);
  return p.join(' / ');
}

function WeaponTable({ rows }: { rows: { name: string; range?: string; type?: string; s?: string; ap?: string; d?: string; abilities?: string; extra?: string }[] }) {
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr className="bg-zinc-800 text-zinc-400 uppercase text-[9px] tracking-wide">
            <th className="text-left px-2 py-1">Weapon</th><th className="px-2">Range</th><th className="px-2">Type</th>
            <th className="px-2">S</th><th className="px-2">AP</th><th className="px-2">D</th><th className="text-left px-2">Abilities</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((w, i) => (
            <tr key={i} className={i % 2 ? 'bg-zinc-900/60' : ''}>
              <td className="px-2 py-1 text-zinc-200">{w.name}{w.extra ? <span className="text-zinc-500"> {w.extra}</span> : null}</td>
              <td className="text-center px-2">{w.range ?? ''}</td><td className="text-center px-2">{w.type ?? ''}</td>
              <td className="text-center px-2">{w.s ?? ''}</td><td className="text-center px-2">{w.ap ?? ''}</td><td className="text-center px-2">{w.d ?? ''}</td>
              <td className="px-2 text-zinc-400">{w.abilities ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OptionBlock({ g }: { g: OptionGroup }) {
  const c: any = g.constraint ?? {};
  const choices = g.choices ?? [];
  return (
    <div className="mb-2">
      <div className="text-[11px] text-zinc-300">
        • {g.header}
        {g.inline_pts != null && choices.length === 0 ? <span className="text-amber-500"> (+{g.inline_pts} pts{g.per_model ? ' per model' : ''})</span> : null}
        {c.required ? <span className="ml-1 text-[9px] uppercase text-red-400">required</span> : null}
        {g.requires_legacy ? <span className="ml-1 text-[9px] uppercase text-sky-400">requires {g.requires_legacy}</span> : null}
      </div>
      {(g as any).replaces?.length ? <div className="ml-4 text-[10px] text-zinc-500">replaces: {(g as any).replaces.join(', ')}</div> : null}
      {choices.length > 0 && (
        <ul className="ml-4 mt-0.5 space-y-0.5">
          {choices.map((ch, i) => (
            <li key={i} className="text-[11px] text-zinc-400">
              - {ch.name} <span className="text-amber-500">{ch.points ? `+${ch.points} pts${ch.per_model ? ' / model' : ''}` : '+0'}</span>
              {ch.unique_per_army ? <span className="ml-1 text-[9px] uppercase text-violet-400">unique{ch.unique_across_units ? ' (army)' : ''}</span> : null}
              {ch.requires_legacy ? <span className="ml-1 text-[9px] uppercase text-sky-400">requires {ch.requires_legacy}</span> : null}
              {ch.requires_archetype ? <span className="ml-1 text-[9px] uppercase text-sky-400">archetype {ch.requires_archetype}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Datasheet({ u }: { u: Unit }) {
  const models = [...(u.models ?? []), ...(u.variant_models ?? []).map(m => ({ ...m, name: `${m.name} (variant)` }))];
  const cols = STAT_ORDER.filter(k => models.some(m => (m.stats as any)?.[k] != null && (m.stats as any)[k] !== ''));
  const wRows = (u.weapons ?? []).map(w => {
    const [base, ...rest] = w.name.split(' - ');
    return { ...w, name: rest.length ? `${base} (${rest.join(' - ')})` : w.name };
  });
  return (
    <article>
      <header className="mb-3 border-b border-amber-800/60 pb-2">
        <h2 className="text-xl text-amber-400 font-semibold">{u.name}</h2>
        <div className="text-[11px] text-zinc-500">
          {u.slot}{u.unit_type ? ` · ${u.unit_type}` : ''}{u.requires_legacy ? ` · requires ${u.requires_legacy}` : ''}{u.requires_archetype ? ` · archetype ${u.requires_archetype}` : ''}
        </div>
      </header>
      <div className="overflow-x-auto mb-3">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-zinc-800 text-zinc-400 uppercase text-[9px] tracking-wide">
              <th className="text-left px-2 py-1">Model</th><th className="px-2">No.</th>
              {cols.map(k => <th key={k} className="px-2">{k}</th>)}<th className="px-2">Pts</th>
            </tr>
          </thead>
          <tbody>
            {models.map((m, i) => (
              <tr key={i} className={i % 2 ? 'bg-zinc-900/60' : ''}>
                <td className="px-2 py-1 text-zinc-200">{m.name}</td>
                <td className="text-center px-2">{m.min === m.max ? m.min : `${m.min}-${m.max}`}</td>
                {cols.map(k => <td key={k} className="text-center px-2">{(m.stats as any)?.[k] ?? ''}</td>)}
                <td className="text-center px-2 text-amber-400">{m.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {u.equipped_with ? <p className="text-[11px] text-zinc-400 mb-3"><span className="text-zinc-500">Equipped with: </span>{u.equipped_with.replace(/^Every model is equipped with:\s*/i, '')}</p> : null}
      <WeaponTable rows={wRows} />
      {u.option_groups?.length ? (
        <section className="mt-4">
          <h3 className="text-[10px] uppercase tracking-widest text-amber-600 mb-1">Options</h3>
          {u.option_groups.map((g, i) => <OptionBlock key={i} g={g} />)}
        </section>
      ) : null}
      {u.abilities?.length ? (
        <section className="mt-4">
          <h3 className="text-[10px] uppercase tracking-widest text-amber-600 mb-1">Abilities</h3>
          <div className="space-y-1.5">
            {u.abilities.filter(a => a.trim() && a.trim() !== '-').map((a, i) => {
              const { label, body } = splitAbility(a);
              return (
                <div key={i} className="text-[11px] leading-relaxed">
                  {label ? <span className="text-zinc-200 font-medium">{label}: </span> : null}
                  <span className="text-zinc-400 whitespace-pre-line">{body}</span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      {u.keywords?.length ? <p className="mt-4 text-[10px] text-zinc-500"><span className="uppercase tracking-widest">Keywords: </span>{u.keywords.join(', ')}</p> : null}
      <p className="mt-2 text-[10px] text-zinc-600">
        {[u.is_character && 'Character', u.is_psyker && 'Psyker', u.is_vehicle && 'Vehicle', u.is_monster && 'Monster', u.has_armory_access && 'Armory access', u.has_veteran_abilities && `Veteran abilities (max ${u.veteran_max ?? 2})`].filter(Boolean).join(' · ')}
      </p>
    </article>
  );
}

function ArmoryView({ name, a }: { name: string; a: FactionData['armory_general'] }) {
  const weaponRows = (a.weapons ?? []).flatMap(w =>
    w.profiles?.length
      ? w.profiles.map((p, i) => ({ ...p, name: i === 0 ? w.name : `- ${p.name}`, extra: i === 0 ? pts(w) : '' }))
      : [{ name: w.name, range: w.range, type: w.type, s: w.s, ap: w.ap, d: w.d, abilities: w.abilities, extra: pts(w) }],
  );
  return (
    <article>
      <h2 className="text-xl text-amber-400 font-semibold mb-1">{name}</h2>
      <p className="text-[10px] text-zinc-500 mb-3">Prices are shown as units / characters (/ vehicles). "-" means not available in that column.</p>
      {weaponRows.length > 0 && <><h3 className="text-[10px] uppercase tracking-widest text-amber-600 mb-1">Weapons</h3><WeaponTable rows={weaponRows} /></>}
      {(a.equipment ?? []).length > 0 && (
        <section className="mt-4">
          <h3 className="text-[10px] uppercase tracking-widest text-amber-600 mb-1">Equipment</h3>
          <div className="space-y-1.5">
            {a.equipment.map((e, i) => (
              <div key={i} className="text-[11px] leading-relaxed">
                <span className="text-zinc-200 font-medium">{e.name}</span> <span className="text-amber-500">{pts(e)}</span>
                {e.desc ? <span className="text-zinc-400"> — {e.desc}</span> : null}
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

function PowersView({ name, powers }: { name: string; powers: Power[] }) {
  return (
    <article>
      <h2 className="text-xl text-amber-400 font-semibold mb-3">{name}</h2>
      <div className="space-y-3">
        {powers.map((p, i) => (
          <div key={i} className="border border-zinc-800 p-2">
            <div className="text-[12px] text-zinc-200 font-medium">{p.name}</div>
            <div className="text-[10px] text-zinc-500">
              {[p.type, p.range && `Range ${p.range}`, p.target && `Target ${p.target}`, p.cast_value && `Cast ${p.cast_value}`, p.duration, p.complexity].filter(Boolean).join(' · ')}
            </div>
            {p.effect ? <div className="text-[11px] text-zinc-400 mt-1 leading-relaxed whitespace-pre-line">{p.effect}</div> : null}
          </div>
        ))}
      </div>
    </article>
  );
}

interface Props { onClose: () => void; canSeeAlpha: boolean; initialFaction?: string }

export function CodexReader({ onClose, canSeeAlpha, initialFaction }: Props) {
  const factions = useMemo(() => visibleCategories(canSeeAlpha).flatMap(c => c.factions).filter(f => !!FACTION_LOADERS[f.key]), [canSeeAlpha]);
  const [key, setKey] = useState(initialFaction && factions.some(f => f.key === initialFaction) ? initialFaction : 'horus_heresy_mechanicum');
  const [data, setData] = useState<FactionData | null>(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState<Section>({ k: 'cover' });
  const [query, setQuery] = useState('');
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null); setError(''); setSection({ k: 'cover' }); setQuery('');
    FACTION_LOADERS[key]?.().then(d => { if (live) setData(d); }).catch(e => { if (live) setError(String(e?.message ?? e)); });
    return () => { live = false; };
  }, [key]);

  const armories = useMemo(() => {
    if (!data) return [] as { name: string; a: FactionData['armory_general'] }[];
    const list = [{ name: 'Armory', a: data.armory_general }];
    for (const [n, a] of Object.entries(data.armory_legions ?? {})) list.push({ name: a?.name || n, a });
    for (const [n, a] of Object.entries(data.armory_marks ?? {})) list.push({ name: a?.name || n, a });
    return list.filter(x => x.a && ((x.a.weapons?.length ?? 0) + (x.a.equipment?.length ?? 0) > 0));
  }, [data]);

  // slots in the order a codex prints them (the data files list them in whatever order the sheet tabs came in)
  const slots = useMemo(() => {
    if (!data) return [] as [string, string[]][];
    const rank = (s: string) => { const i = SLOT_ORDER.findIndex(x => x.toLowerCase() === s.toLowerCase()); return i < 0 ? SLOT_ORDER.length : i; };
    return Object.entries(data.slot_to_units ?? {}).filter(([, names]) => names.length).sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [data]);

  // everything searchable, built once per faction
  const index = useMemo(() => {
    if (!data) return [] as { s: Section; title: string; kind: string; text: string }[];
    const out: { s: Section; title: string; kind: string; text: string }[] = [];
    for (const [slot, names] of Object.entries(data.slot_to_units ?? {})) for (const n of names) {
      const u = data.units[n]; if (!u) continue;
      out.push({ s: { k: 'unit', name: n }, title: n, kind: slot, text: [u.equipped_with, ...(u.weapons ?? []).map(w => `${w.name} ${w.abilities}`), ...(u.abilities ?? []), ...(u.option_groups ?? []).flatMap(g => [g.header, ...(g.choices ?? []).map(c => c.name)]), ...(u.keywords ?? [])].join(' ') });
    }
    for (const t of data.traits ?? []) out.push({ s: { k: 'rules', part: 'traits' }, title: t.name, kind: 'Army Trait', text: t.desc });
    for (const l of data.legacies ?? []) out.push({ s: { k: 'rules', part: 'legacies' }, title: l.name, kind: 'Legacy', text: l.desc });
    for (const a of data.archetypes ?? []) out.push({ s: { k: 'rules', part: 'archetypes' }, title: a.name, kind: 'Archetype', text: a.desc });
    for (const ar of armories) {
      for (const w of ar.a.weapons ?? []) out.push({ s: { k: 'armory', name: ar.name }, title: w.name, kind: ar.name, text: `${w.abilities ?? ''}` });
      for (const e of ar.a.equipment ?? []) out.push({ s: { k: 'armory', name: ar.name }, title: e.name, kind: ar.name, text: e.desc ?? '' });
    }
    for (const [d, ps] of Object.entries(data.disciplines ?? {})) for (const p of ps) out.push({ s: { k: 'powers', name: d }, title: p.name, kind: d, text: p.effect ?? '' });
    return out;
  }, [data, armories]);

  const q = query.trim().toLowerCase();
  const results = q.length >= 2 ? index.filter(r => r.title.toLowerCase().includes(q) || r.text.toLowerCase().includes(q)).slice(0, 80) : [];

  const go = (s: Section) => { setSection(s); setQuery(''); setNavOpen(false); document.getElementById('codex-main')?.scrollTo({ top: 0 }); };
  const item = (s: Section, label: string, indent = false) => (
    <button key={label + JSON.stringify(s)} onClick={() => go(s)}
      className={`block w-full text-left px-3 py-1 text-[11px] ${indent ? 'pl-6' : ''} ${same(section, s) ? 'bg-amber-900/40 text-amber-300' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60'}`}>{label}</button>
  );
  const head = (label: string) => <div className="px-3 pt-3 pb-1 text-[9px] uppercase tracking-widest text-amber-700">{label}</div>;

  let body: React.ReactNode = null;
  if (error) body = <p className="text-red-400 text-sm">Could not load this codex: {error}</p>;
  else if (!data) body = <p className="text-zinc-500 text-sm">Loading…</p>;
  else if (q.length >= 2) {
    body = (
      <div>
        <h2 className="text-lg text-amber-400 mb-2">{results.length ? `${results.length}${results.length === 80 ? '+' : ''} results for “${query.trim()}”` : `Nothing found for “${query.trim()}”`}</h2>
        <ul className="space-y-1">
          {results.map((r, i) => (
            <li key={i}><button onClick={() => go(r.s)} className="text-left text-[12px] text-zinc-300 hover:text-amber-300"><span className="text-zinc-100">{r.title}</span> <span className="text-zinc-500 text-[10px]">· {r.kind}</span></button></li>
          ))}
        </ul>
      </div>
    );
  } else if (section.k === 'cover') {
    const n = (data.slot_to_units ? Object.values(data.slot_to_units).reduce((s, l) => s + l.length, 0) : 0);
    body = (
      <div>
        <h1 className="text-3xl text-amber-400 font-semibold">{factions.find(f => f.key === key)?.name ?? data.faction}</h1>
        <p className="text-[12px] text-zinc-500 mt-1">{n} datasheets · {data.archetypes?.length ?? 0} archetypes · {data.legacies?.length ?? 0} legacies · {data.traits?.length ?? 0} army traits · {armories.length} armories · {Object.keys(data.disciplines ?? {}).length} power lists</p>
        <h2 className="text-[10px] uppercase tracking-widest text-amber-600 mt-6 mb-2">Index</h2>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <div>
            {data.archetypes?.length ? <button onClick={() => go({ k: 'rules', part: 'archetypes' })} className="block text-[12px] text-zinc-300 hover:text-amber-300">Archetypes ({data.archetypes.length})</button> : null}
            {data.legacies?.length ? <button onClick={() => go({ k: 'rules', part: 'legacies' })} className="block text-[12px] text-zinc-300 hover:text-amber-300">Legacies ({data.legacies.length})</button> : null}
            {data.traits?.length ? <button onClick={() => go({ k: 'rules', part: 'traits' })} className="block text-[12px] text-zinc-300 hover:text-amber-300">Army Traits ({data.traits.length})</button> : null}
            {armories.map(a => <button key={a.name} onClick={() => go({ k: 'armory', name: a.name })} className="block text-[12px] text-zinc-300 hover:text-amber-300">{a.name}</button>)}
            {Object.keys(data.disciplines ?? {}).map(d => <button key={d} onClick={() => go({ k: 'powers', name: d })} className="block text-[12px] text-zinc-300 hover:text-amber-300">{d}</button>)}
          </div>
          <div>
            {slots.map(([slot, names]) => (
              <div key={slot} className="mb-3">
                <div className="text-[10px] uppercase tracking-widest text-amber-700">{slot}</div>
                {names.map(nm => <button key={nm} onClick={() => go({ k: 'unit', name: nm })} className="block text-[12px] text-zinc-300 hover:text-amber-300">{nm}</button>)}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  } else if (section.k === 'rules') {
    const list = section.part === 'archetypes' ? data.archetypes : section.part === 'legacies' ? data.legacies : data.traits;
    body = (
      <article>
        <h2 className="text-xl text-amber-400 font-semibold mb-3">{section.part === 'archetypes' ? 'Archetypes' : section.part === 'legacies' ? 'Legacies' : 'Army Traits'}</h2>
        <div className="space-y-3">
          {(list as any[]).map((r, i) => (
            <div key={i} className="border-b border-zinc-800 pb-2">
              <div className="text-[13px] text-zinc-100 font-medium">{r.name}
                {r.requires_legacy ? <span className="ml-2 text-[9px] uppercase text-sky-400">requires {r.requires_legacy}</span> : null}
                {r.requires_archetype ? <span className="ml-2 text-[9px] uppercase text-sky-400">archetype {r.requires_archetype}</span> : null}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed whitespace-pre-line">{r.desc}</div>
              {section.part === 'traits' ? <div className="text-[10px] text-zinc-500 mt-0.5">Points — units {r.pts_unit ?? '-'} · characters {r.pts_char ?? '-'} · monsters {r.pts_monster ?? '-'} · vehicles {r.pts_veh ?? '-'}</div> : null}
            </div>
          ))}
        </div>
      </article>
    );
  } else if (section.k === 'unit') {
    const u = data.units[section.name];
    body = u ? <Datasheet u={u} /> : <p className="text-zinc-500 text-sm">Unit not found.</p>;
  } else if (section.k === 'armory') {
    const a = armories.find(x => x.name === section.name);
    body = a ? <ArmoryView name={a.name} a={a.a} /> : null;
  } else if (section.k === 'powers') {
    body = <PowersView name={section.name} powers={data.disciplines?.[section.name] ?? []} />;
  }

  return (
    <div className="fixed inset-0 z-[70] bg-zinc-950 text-zinc-100 flex flex-col print:static print:block print:bg-white print:text-black">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-800 print:hidden" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <button onClick={() => setNavOpen(o => !o)} className="sm:hidden text-zinc-400 px-2" aria-label="Index">☰</button>
        <span className="text-amber-400 text-sm font-semibold hidden sm:inline">📖 Codex</span>
        <select value={key} onChange={e => setKey(e.target.value)} className="bg-zinc-900 border border-zinc-700 text-[12px] px-2 py-1 max-w-[46vw]">
          {factions.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search the codex…" className="flex-1 min-w-0 bg-zinc-900 border border-zinc-700 text-[12px] px-2 py-1" />
        <button onClick={() => window.print()} className="text-[11px] text-zinc-400 hover:text-amber-300 px-2">Print</button>
        <button onClick={onClose} className="text-[11px] text-zinc-300 hover:text-white border border-zinc-700 px-2 py-1">Close</button>
      </div>
      <div className="flex flex-1 min-h-0">
        <nav className={`${navOpen ? 'block' : 'hidden'} sm:block w-64 shrink-0 overflow-y-auto border-r border-zinc-800 bg-zinc-950 pb-8 print:hidden absolute sm:static inset-y-0 left-0 z-10 mt-[44px] sm:mt-0`}>
          {data ? (
            <>
              {item({ k: 'cover' }, 'Cover & index')}
              {(data.archetypes?.length || data.legacies?.length || data.traits?.length) ? head('Army rules') : null}
              {data.archetypes?.length ? item({ k: 'rules', part: 'archetypes' }, 'Archetypes') : null}
              {data.legacies?.length ? item({ k: 'rules', part: 'legacies' }, 'Legacies') : null}
              {data.traits?.length ? item({ k: 'rules', part: 'traits' }, 'Army Traits') : null}
              {slots.map(([slot, names]) => (
                <div key={slot}>{head(slot)}{names.map(nm => item({ k: 'unit', name: nm }, nm, true))}</div>
              ))}
              {armories.length ? head('Armory') : null}
              {armories.map(a => item({ k: 'armory', name: a.name }, a.name, true))}
              {Object.keys(data.disciplines ?? {}).length ? head('Powers') : null}
              {Object.keys(data.disciplines ?? {}).map(d => item({ k: 'powers', name: d }, d, true))}
            </>
          ) : null}
        </nav>
        <main id="codex-main" className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
          <div className="max-w-4xl mx-auto">{body}</div>
        </main>
      </div>
    </div>
  );
}
