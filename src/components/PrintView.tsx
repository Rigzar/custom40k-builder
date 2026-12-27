import { isAlliedEntry } from '../types/army';
import type { RosterEntry } from '../types/army';
import { useState, useRef, useLayoutEffect, Fragment } from 'react';
import { createPortal } from 'react-dom';
import type { FactionData } from '../types/data';
import { useLanguage, t as tFn, tpl } from '../i18n';
import { usePaperSize, PaperSizeCss, PaperSizeToggle } from './PaperSize';
import { useArmyStore } from '../store/army';
import { abilityOfGain } from '../engine/abilityMerge';
import { resolveUnit } from '../engine/points';
import { cleanArchetypeName, getArchetypeRule } from '../engine/archetypes';
import { marksOf } from '../engine/marks';
import { detachmentsOf, type Detachment } from '../engine/detachment';
import { armoryDataFor } from '../engine/armorySource';
import { SLOT_ORDER } from '../engine/engagements';
import { collectPowerBook, powerBookIsEmpty, armyHasGeneralDisciplines } from '../utils/powerBook';
import { downloadTtsExport } from '../utils/ttsExport';
import { lookupRuleGeneric, lookupWeaponType, localiseAbility, parseNamedAbility } from '../data/coreRules';
import { archetypeTablesOf, indexRulesOf } from '../data/factionIndexRules';
import { armyResource } from '../engine/indexEffects';
import { experimentalRulesFor } from '../data/experimentalRules';
import { lookupUnitType } from '../data/unitTypeRules';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { IG_INFANTRY_ORDERS, IG_VEHICLE_ORDERS, IG_LEGACY_ORDERS } from '../engine/codex_imperial_guard/officerOrders';
import type { OfficerOrderEntry } from '../engine/codex_imperial_guard/officerOrders';
import { isWeaponTrait, extractWeaponGains } from '../engine/equipMods';
import { resolveUnitProfile } from '../engine/resolver';
import { paginate } from '../utils/printPagination';
import { nm } from '../utils/localName';
import { hhDisciplineLabel } from '../utils/hhDisciplineLabel';
import type { ChaosMark } from '../types/keywords';
import { getCardSymbol, getThemeColor, NON_RULE_TOKENS, findArmoryItem, HDR_BG, PARCHMENT, CONDUIT } from './printTheme';
import { quotedNames } from '../engine/grantText';
import { ownAbilityLines } from '../lib/battleProfile';
import { UnitPrintCard, SimpleUnitCard } from './PrintCards';
import { SummaryPage, CoverPage, SlotDivider, DetachmentHeader, RulesBox, CompactList } from './PrintPages';


// ── Print View root ───────────────────────────────────────────────────────────
export function PrintView({ onClose }: { onClose: () => void }) {
  const { data, army, archetype, legacy, legacy2, pointLimit, engagement, hqMark, armyName,
          alliedFaction, alliedData, supplementData, traitPool, experimental } = useArmyStore();
  const { language: rootLang } = useLanguage();
  const [mode, setMode] = useState<'cards' | 'simple' | 'list'>('cards');
  const [paperSize, setPaperSize] = usePaperSize();
  // These two live ABOVE the early return on purpose. They used to sit ~140 lines further down,
  // below `if (!data) return null` -- the same shape that white-screened the whole app from
  // AlliedDetachmentPanel on 2026-09-21. Hooks must run in the same order on every render, so a
  // component that returns before reaching one calls a different number of them the moment the
  // condition flips. Latent here (the print view only opens once data is loaded) and fixed
  // anyway, because latent is a bug waiting for a new caller.
  const printableRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (data && printableRef.current) paginate(printableRef.current, paperSize);
  });
  if (!data) return null;

  // The FULL FactionData (WITH armory) an item's armory items should be looked up in. `data.allied`
  // only carries stripped unit data, so allied/supplement items need the real allied/supplement
  // FactionData or their descriptions never print.
  const armoryOf = (item: RosterEntry): FactionData => armoryDataFor(item, data, alliedFaction, alliedData, supplementData) ?? data;
  // True allied-detachment unit (not an integrated supplement like Assassins/Horus Heresy) — these
  // print in their own "Allied Detachment" section.
  const isAlliedDetachmentItem = (i: RosterEntry) =>
    !!(alliedFaction && isAlliedEntry(i, alliedFaction));
  const alliedFactionName = alliedData?.faction ?? alliedFaction ?? 'Allied Detachment';

  // The printed rules come once for each detachment that has units: the ally's archetype, Traits and codex rules are as much needed at the table.
  const detachments = detachmentsOf(useArmyStore.getState(), data).filter(d => !d.ally || d.state.army.length > 0);
  /** How many tokens, markers or points a rule gives this detachment, with what its Traits add. */
  const resourceOf = (d: (typeof detachments)[number], text: string) => armyResource(text, d.state.pointLimit,
    d.state.traitPool.map(n => d.codex.traits.find(tr => tr.name === n)?.desc ?? ''), d.state.engagement);
  const ally = detachments.find(d => d.ally);
  const boxTitle = (key: Parameters<typeof tFn>[1], d: Detachment) => tFn(rootLang, key) + (d.ally ? ` — ${nm(d.codex.faction)}` : '');

  const rule         = getArchetypeRule(archetype);
  const forcedMark   = rule?.forcedMark ? rule.forcedMark as ChaosMark : null;
  const dominantMark = forcedMark ?? (hqMark !== 'Undivided' ? hqMark : null);
  const primaryColor = getThemeColor(data.faction, dominantMark);
  const symbolUrl    = getCardSymbol(data.faction, archetype, legacy, legacy2);

  const storeState = useArmyStore.getState();
  const totalPts = army.reduce((s, item) => {
    const u = resolveUnit(item, data);
    return s + (u ? resolveUnitProfile(item, u, storeState, data).pts : 0);
  }, 0);

  // Effective slot per item (archetype troopsRemap/demote — e.g. Windhost makes Windriders Troops).
  // The builder categorises units by resolveUnitProfile's effectiveSlot; the printout must match it
  // or a remapped unit still prints under its base slot (Windriders → Fast Attack) and the
  // composition counts disagree with the builder. Reported for Windhost/Windriders.
  const slotMap = new Map<string, string>();
  for (const item of army) {
    const u = resolveUnit(item, data);
    slotMap.set(item.id, u ? resolveUnitProfile(item, u, storeState, data).effectiveSlot : item.slot);
  }
  const slotOf = (i: RosterEntry) => slotMap.get(i.id) ?? i.slot;

  const allSpecialRules = new Map<string, string | null>();
  const addRule = (name: string, desc: string | null) => {
    if (!allSpecialRules.has(name)) allSpecialRules.set(name, desc);
  };

  const parseGeneric = (raw: string) => {
    const trimmed  = localiseAbility(raw).trim();
    const colonIdx = trimmed.indexOf(': ');
    if (colonIdx > 0 && colonIdx < 70 && trimmed.length - colonIdx > 10) {
      addRule(nm(trimmed.slice(0, colonIdx).trim()), trimmed.slice(colonIdx + 2).trim());
      return;
    }
    for (const token of trimmed.split(',')) {
      const t = token.trim();
      if (!t) continue;
      if (NON_RULE_TOKENS.has(t.toLowerCase())) continue;
      const found = lookupRuleGeneric(t);
      if (found) addRule(nm(found.displayName), found.description);
      else addRule(nm(t), null);
    }
  };

  for (const item of army) {
    const u = resolveUnit(item, data);
    if (!u) continue;

    const rpForRules = resolveUnitProfile(item, u, storeState, data);
    for (const ab of ownAbilityLines(u, item, rpForRules)) parseGeneric(ab);
    // The unit type's own rules ("Monstrous Infantry: cannot be joined by a Character, +2 on Armor penetration in melee..."), the reminder the card shows on hover.
    for (const part of String(u.unit_type ?? '').split(',')) {
      const ut = lookupUnitType(part);
      if (ut) addRule(nm(ut.name), ut.description);
    }

    const optWpnNames = new Set<string>();
    for (const g of u.option_groups)
      for (const c of g.choices)
        if (u.weapons.some(w => w.name === c.name)) optWpnNames.add(c.name);
    const selWpnNames = new Set<string>();
    for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
      const g = u.option_groups[Number(gi)];
      if (!g) continue;
      for (const [ci, qty] of Object.entries(ch)) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (choice && optWpnNames.has(choice.name)) selWpnNames.add(choice.name);
      }
    }
    // Abilities shown by NAME on the cards (marks, Deep strike, psyker, granted/option abilities)
    // get their full text collected here so the end-of-sheet Special Rules section explains them.
    for (const ab of rpForRules.injectedAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    for (const ab of rpForRules.optionAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    for (const ab of rpForRules.equipMods.grantedAbilities) if (!/^\d+$/.test(ab.trim())) parseGeneric(ab);
    // Abilities a TRAIT hands out (Dark Eldar Torturous Efficiency: Rending(5+) on every weapon; Necron Awakened by Murder: Frenzy) are on the
    // cards but were never collected, so the Special Rules section did not explain them (Discord, 2026-10-24).
    for (const ta of rpForRules.traitAbilities ?? []) {
      if (ta.desc) for (const p of parseNamedAbility(ta.name, ta.desc)) addRule(nm(p.displayName), p.description);
      else parseGeneric(ta.name);
    }
    for (const ta of rpForRules.traitWeaponAbilities ?? []) parseGeneric(ta.name);
    for (const m of [rpForRules.weaponTraitMap, rpForRules.championWeaponTraitMap])
      for (const list of (m ? [...m.values()] : [])) for (const ab of list) parseGeneric(abilityOfGain(ab));
    // Veteran abilities / traits are printed on the card by NAME; their rule text belongs in the
    // Special Rules section too (Discord: "descriptions of Veteran abilities do not show in Print").
    const traitSource = armoryOf(item);
    for (const tr of item.traits) {
      const def = traitSource.traits.find(d => d.name === tr.name) ?? data.traits.find(d => d.name === tr.name);
      if (def?.desc) addRule(tr.name, def.desc);
    }
    const shownWeapons = rpForRules.weapons
      .filter(w => !optWpnNames.has(w.name) || selWpnNames.has(w.name));
    for (const w of shownWeapons) {
      if (w.abilities && w.abilities !== '-') parseGeneric(w.abilities);
      if (w.type) {
        const wt = lookupWeaponType(w.type);
        if (wt) addRule(nm(wt.displayName), wt.description);
      }
    }

    for (const sel of item.armory) {
      const arm = findArmoryItem(armoryOf(item), sel.itemName, data);
      if (!arm) continue;
      // A rule the item gives only at a moment ("treated as having "Stealth"") is not an ability of the unit, but its text still has to be explained.
      for (const n of quotedNames(arm.desc)) if (lookupRuleGeneric(n)) parseGeneric(n);
      if (sel.section === 'daemon_weapons') {
        if (isWeaponTrait(arm.desc)) {
          for (const gain of extractWeaponGains(arm.desc)) parseGeneric(gain);
        } else {
          if (arm.desc) addRule(sel.itemName, arm.desc);
        }
        continue;
      }
      if (sel.section === 'equipment') {
        if (arm.desc) addRule(sel.itemName, arm.desc);
        continue;
      }
      if (arm.profiles && arm.profiles.length > 0) {
        for (const p of arm.profiles) {
          if (p.abilities && p.abilities !== '-') parseGeneric(p.abilities);
        }
      } else if (arm.range) {
        if (arm.abilities && arm.abilities !== '-') parseGeneric(arm.abilities);
      } else {
        if (arm.desc) addRule(sel.itemName, arm.desc);
      }
    }
  }

  // Render into a portal at <body> (outside #root) so printing can simply hide #root and leave only
  // this sheet. Printing the overlay in-place made a position:fixed ancestor repeat on every page
  // (the "same page over and over" bug) and left blank pages from the app shell behind it.
  // overflow-x-hidden on #pv-root: the toolbar below used to be a single non-wrapping row, so on a
  // phone it made this overlay wider than the viewport. The printable area is fluid and stayed at
  // viewport width, which is why the card looked "cut off on the right" with the SV/invuln columns
  // unreachable (Discord 2026-07-18, Firefox/Android) — scrolling right only revealed empty
  // background. The toolbar now wraps, and this guards against any future wide child.
  // A rule that GRANTS other rules from a list ("Power Through Pain: ... Aegis(4+), Berserk(5+), Furious Charge, +1 Initiative ...") lists them without saying what
  // they do; the printout now carries the ones that are rules of the book too (Discord, Ed, 2026-11-13: "it would be really good if they populated as well").
  for (const [ruleName, ruleDesc] of [...allSpecialRules.entries()]) {
    if (!ruleDesc || !/^power through pain$/i.test(ruleName)) continue;
    for (const piece of ruleDesc.replace(/^[^:(]*[:(]/, '').split(/[,;]/)) {
      const token = piece.replace(/\)?\.?$/, '').replace(/\band\b/i, '').trim();
      if (!token || /^[+-]/.test(token)) continue;
      const found = lookupRuleGeneric(token);
      if (found && !allSpecialRules.has(nm(found.displayName))) allSpecialRules.set(nm(found.displayName), found.description);
    }
  }

  /** The Index rules of each detachment, printed whole in their own box, so the glossary below does not repeat them. */
  const armyRules = detachments.map(d => ({ d, rules: indexRulesOf(d.codex, getArchetypeRule(d.state.archetype)?.alliedFaction, d.state.army.flatMap(e => e.factionSource ?? [])) })).filter(x => x.rules.length);
  for (const { rules } of armyRules) for (const r of rules) allSpecialRules.delete(nm(r.name));

  // Explicit pagination. Every card already carries `break-inside: avoid`, which Blink honours
  // and WebKit ignores, so iPhone printouts split a datasheet down the middle (Discord report,
  // and still broken after a `display: table` workaround). Rather than send another hint the
  // engine may drop, measure the blocks and write a real `page-break-after` where a page fills
  // up -- a CSS2 property every engine has honoured for decades, and one this file already uses
  // for the cover page. Re-runs whenever the content or the paper size changes.
  return createPortal((
    <div id="pv-root" className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden" style={{ background: '#18171a' }}>
      {/* Toolbar — wraps on narrow screens so it can never force horizontal overflow */}
      <div className="print:hidden sticky top-0 z-10 bg-zinc-900 border-b border-zinc-700 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span className="text-amber-400 font-bold text-xs sm:text-sm uppercase tracking-widest">{nm(data.faction)}</span>
          <span className="text-zinc-400 text-xs sm:text-sm whitespace-nowrap">{totalPts} / {pointLimit} pts</span>
          {archetype && <span className="text-zinc-500 text-xs hidden sm:inline">{archetype}</span>}
          {legacy && <span className="text-zinc-500 text-xs hidden sm:inline">{legacy}{legacy2 ? ` · ${legacy2}` : ''}</span>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 ml-auto min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-1 sm:mr-1">
            {(['cards', 'simple', 'list'] as const).map(m => (
              <button key={m} onClick={() => setMode(m)}
                className={`px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs uppercase tracking-wide border transition-colors ${mode === m ? 'bg-amber-800 border-amber-600 text-white' : 'bg-zinc-700 border-zinc-600 text-zinc-300 hover:bg-zinc-600'}`}>
                {m === 'cards' ? tFn(rootLang, 'prModeCards') : m === 'simple' ? tFn(rootLang, 'prModeSimple') : tFn(rootLang, 'prModeList')}
              </button>
            ))}
          </div>
          <PaperSizeToggle size={paperSize} onChange={setPaperSize} />
          {/* Tabletop Simulator: downloads the army fully RESOLVED (final stats, weapons, rules)
              so the TTS mod stays a dumb renderer and never needs a copy of the codex. */}
          <button onClick={() => downloadTtsExport(storeState, data)}
            title={tFn(rootLang, 'ttsButtonTitle')}
            className="px-3 sm:px-4 py-1.5 bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-zinc-200 text-xs sm:text-sm uppercase tracking-wide transition-colors">
            TTS
          </button>
          <button onClick={() => window.print()}
            className="px-3 sm:px-4 py-1.5 bg-amber-800 hover:bg-amber-700 border border-amber-600 text-white text-xs sm:text-sm uppercase tracking-wide transition-colors">
            {tFn(rootLang, 'print')}
          </button>
          <button onClick={onClose}
            className="px-3 sm:px-4 py-1.5 bg-zinc-700 hover:bg-zinc-600 border border-zinc-600 text-zinc-200 text-xs sm:text-sm uppercase tracking-wide transition-colors">
            {tFn(rootLang, 'back')}
          </button>
        </div>
      </div>

      <PaperSizeCss size={paperSize} />

      {/* Printable area */}
      <div id="pv-printable" ref={printableRef} className="max-w-3xl mx-auto px-4 py-6"
        style={{ background: '#fff', minHeight: '100vh' }}>

        {army.length > 0 && (
          <CoverPage army={army} color={primaryColor} factionName={data.faction}
            armyName={armyName} engagement={engagement} archetype={archetype}
            legacy={legacy} legacy2={legacy2} traits={traitPool} totalPts={totalPts} pointLimit={pointLimit}
            symbolUrl={symbolUrl} slotMap={slotMap} ally={ally && { faction: ally.codex.faction, archetype: ally.state.archetype, legacy: ally.state.legacy, legacy2: ally.state.legacy2, traits: ally.state.traitPool }} />
        )}

        {army.length > 0 && (
          <SummaryPage army={army} data={data} color={primaryColor} factionName={data.faction} symbolUrl={symbolUrl} slotMap={slotMap} />
        )}

        {mode === 'list' && army.length > 0 && (
          <CompactList army={army} data={data} color={primaryColor} />
        )}

        {(mode === 'cards' || mode === 'simple') && (() => {
          const bySlot = (a: RosterEntry, b: RosterEntry) => {
            const ai = SLOT_ORDER.indexOf(slotOf(a) as typeof SLOT_ORDER[number]);
            const bi = SLOT_ORDER.indexOf(slotOf(b) as typeof SLOT_ORDER[number]);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
          };
          // Split into the primary army and a separate Allied Detachment section.
          const primaryUnits = army.filter(i => !isAlliedDetachmentItem(i));
          const alliedUnits  = army.filter(isAlliedDetachmentItem);
          const renderGroup = (units: RosterEntry[]) => {
            let lastSlot = '';
            return [...units].sort(bySlot).map(item => {
              const eff = slotOf(item);
              const showDivider = eff !== lastSlot;
              lastSlot = eff;
              return (
                <Fragment key={item.id}>
                  {showDivider && <SlotDivider slot={eff} color={primaryColor} />}
                  {mode === 'cards'
                    ? <UnitPrintCard item={item} data={data} armoryData={armoryOf(item)} />
                    : <SimpleUnitCard item={item} data={data} armoryData={armoryOf(item)} />}
                </Fragment>
              );
            });
          };
          return (
            <>
              {renderGroup(primaryUnits)}
              {alliedUnits.length > 0 && (
                <>
                  <DetachmentHeader label={`${tFn(rootLang, 'alliedDetachmentPanelTitle')} — ${nm(alliedFactionName)}`} color={primaryColor} />
                  {renderGroup(alliedUnits)}
                </>
              )}
            </>
          );
        })()}

        {/* What the archetype says on the sheet, and the table it plays with (Daemonkin: the one of the army's god). The cover page prints its name only. */}
        {detachments.map(d => {
          const desc = d.codex.archetypes?.find(a => a.name === d.state.archetype)?.desc;
          if (!desc) return null;
          const gods = new Set<string>(d.state.army.flatMap(e => marksOf(e, resolveUnit(e, d.codex), getArchetypeRule(d.state.archetype)?.forcedMark)));
          const line = { fontSize: '.82em', color: '#111', lineHeight: 1.45, marginBottom: 3, whiteSpace: 'pre-line' } as const;
          return (
            <RulesBox key={String(d.ally)} title={boxTitle('prArchetypeRules', d)} color={primaryColor} body={{ padding: '8px 14px', background: PARCHMENT }}>
              <div style={{ ...line, fontWeight: 700 }}>{nm(cleanArchetypeName(d.state.archetype!))}</div>
              <div style={line}>{localiseAbility(desc)}</div>
              {archetypeTablesOf(d.codex.faction, d.state.archetype).filter(tb => gods.has(tb.mark)).map(tb => (
                <div key={tb.name} style={{ marginTop: 6 }}>
                  <div style={{ ...line, fontWeight: 700 }}>{nm(tb.name)}</div>
                  {tb.lines.map(l => <div key={l} style={line}>{localiseAbility(l)}</div>)}
                </div>
              ))}
            </RulesBox>
          );
        })}

        {/* Imperial Guard's own "Officer Orders" mechanic — the player-survey request this was
            actually about ("having a cheat sheet for all the imperial guard officer orders you
            have access to"). This is a DIFFERENT thing from the Command Phase Orders card below:
            those are the universal order-TOKENS every faction assigns (Advance/Charge/etc); IG's
            Officers additionally issue named ORDERS from this list (Rigzar: "el se refiere a la
            habilidad de IG de ordenes, ellos tienen una" — correcting an initial build of only
            the universal card). Verbatim from the canonical .ods's own "Orders" sheet
            (`node scripts/_tmp_ods_dump.cjs "Codex/Imperial Guard 1.04.ods" "Orders"`), structured
            in `codex_imperial_guard/officerOrders.ts`. The 9 Infantry + 3 Vehicle orders are
            always available to any IG army; only 1 of the 6 Legacy Orders is ever actually
            unlocked (whichever Legacy the army took), so — same lesson as the Cryptek fix earlier
            this session — only THAT one is shown, not all 6. */}
        {detachments.filter(d => d.codex.faction === 'Imperial Guard').map(d => {
          const activeLegacyOrders = IG_LEGACY_ORDERS.filter(o => o.legacyGrant === d.state.legacy || o.legacyGrant === d.state.legacy2);
          return (
            <RulesBox key={String(d.ally)} title={boxTitle('prOfficerOrders', d)} color={primaryColor} body={{ padding: '6px 14px', background: PARCHMENT, columnCount: 2, columnGap: 20 }}>
                {([
                  [tFn(rootLang, 'prOrdersInfantry'), IG_INFANTRY_ORDERS],
                  [tFn(rootLang, 'prOrdersVehicles'), IG_VEHICLE_ORDERS],
                  [tFn(rootLang, 'prOrdersLegacy'), activeLegacyOrders],
                ] as [string, OfficerOrderEntry[]][]).filter(([, list]) => list.length > 0).flatMap(([label, list]) => [
                  // The sheet files the orders under "Infantry (Creatures)" and "Vehicles"; the printout ran
                  // them together, so a reader could not tell which orders a vehicle may be given
                  // (Dominic: "some orders are creature / vehicle only").
                  <div key={'hdr-' + label} style={{
                    breakInside: 'avoid', breakAfter: 'avoid', fontFamily: CONDUIT, fontWeight: 800,
                    textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.72em',
                    color: primaryColor, borderBottom: `1px solid ${primaryColor}66`, margin: '4px 0 6px',
                  }}>{label}</div>,
                  ...list.map((o: OfficerOrderEntry) => (
                  <div key={o.name} style={{
                    breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.3,
                    color: '#222', marginBottom: 7,
                    paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55`,
                  }}>
                    <div style={{ fontWeight: 700 }}>
                      {nm(o.name)}
                      {o.legacyGrant && <span style={{ fontWeight: 400, color: '#777' }}> ({o.legacyGrant})</span>}
                    </div>
                    <div style={{ color: '#777', fontStyle: 'italic', marginBottom: 1 }}>{localiseAbility(o.when)}</div>
                    <div style={{ color: '#555' }}>{localiseAbility(o.effect)}</div>
                  </div>
                  )),
                ])}
            </RulesBox>
          );
        })}

        {/* Note: the universal Command Phase Orders (Advance/Charge/etc) deliberately do NOT get
            their own section here — Rigzar: "las command phase orders solo deben aparecer en la
            cheat sheet" (only in the Field Manual's combined Quick Rules document, not repeated
            per-army in this export). Imperial Guard's own named Officer Orders above are
            army-specific (gated by faction + Legacy) and stay here; the universal token system is
            Core Rules reference material that belongs in the standalone Field Manual instead. */}

        {/* The army-wide rules of the codex (its Index "Special rules": Tyranids' Shadow in the Warp, Orks' Waaagh!...). They are not on any unit card, so a printed list never showed them. */}
        {armyRules.map(({ d, rules }) => (
          <RulesBox key={String(d.ally)} title={boxTitle('prArmyRules', d)} color={primaryColor} body={{ padding: '6px 14px', background: PARCHMENT, columnCount: 2, columnGap: 20 }}>
              {rules.map(r => (
                <div key={r.name} style={{ breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.3, color: '#222', marginBottom: 7, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                  <div style={{ fontWeight: 700 }}>{nm(r.name)}{resourceOf(d, r.text) !== null && ` (${tpl(tFn(rootLang, 'ruleCountAtSize'), { n: resourceOf(d, r.text)!, pts: d.state.pointLimit })})`}</div>
                  <div style={{ color: '#555' }}>{localiseAbility(r.text)}</div>
                  {r.more?.map(line => <div key={line} style={{ color: '#555', whiteSpace: 'pre-line' }}>{localiseAbility(line)}</div>)}
                </div>
              ))}
          </RulesBox>
        ))}

        {/* The codex's experimental rules, only for an army labelled Experimental (the player's preference was on). They are optional and still being playtested. */}
        {experimental && detachments.filter(d => experimentalRulesFor(d.codex.faction).length > 0).map(d => (
          <div key={String(d.ally)} style={{ marginBottom: 20, pageBreakInside: 'avoid', breakInside: 'avoid', border: '1px dashed #a21caf', overflow: 'hidden' }}>
            <div style={{ background: '#701a75', color: '#fff', padding: '6px 14px', fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.85em' }}>
              {boxTitle('experimentalRulesHeading', d)}
            </div>
            <div style={{ padding: '6px 14px', background: PARCHMENT }}>
              {experimentalRulesFor(d.codex.faction).map(r => (
                <div key={r.name} style={{ fontSize: '.77em', lineHeight: 1.3, color: '#222', marginBottom: 7 }}>
                  <div style={{ fontWeight: 700 }}>{nm(r.name)}</div>
                  <div style={{ color: '#555' }}>{localiseAbility(r.text)}</div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {/* The General psychic disciplines: hard to find in the builder, and a printed list had no trace of them (Discord, Dave, 2026-11-13). Shown whenever the army has a psyker. */}
        {armyHasGeneralDisciplines(army, data, storeState) && (
          <RulesBox title={tFn(rootLang, 'prGeneralPsychic')} color={primaryColor} splits body={{ padding: '6px 14px', background: PARCHMENT, columnCount: 2, columnGap: 20 }}>
              {Object.entries(GENERAL_DISCIPLINES).flatMap(([disc, powers]) => [
                <div key={'gd-' + disc} style={{
                  breakInside: 'avoid', breakAfter: 'avoid', fontFamily: CONDUIT, fontWeight: 800,
                  textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.72em',
                  color: primaryColor, borderBottom: `1px solid ${primaryColor}66`, margin: '4px 0 6px',
                }}>{nm(disc)}</div>,
                ...powers.map(pw => (
                  <div key={disc + pw.name} style={{ breakInside: 'avoid', fontSize: '.74em', lineHeight: 1.3, color: '#222', marginBottom: 6, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                    <div style={{ fontWeight: 700 }}>{nm(pw.name)} <span style={{ fontWeight: 400, color: '#777' }}>({[pw.type, pw.range, pw.cast_value ? 'C' + pw.cast_value : '', pw.complexity].filter(Boolean).join(', ')})</span></div>
                    <div style={{ color: '#555' }}>{pw.effect}</div>
                  </div>
                )),
              ])}
          </RulesBox>
        )}

        {/* Special rules reference */}
        {allSpecialRules.size > 0 && (
          <RulesBox title={tFn(rootLang, 'specialRules')} color={primaryColor} body={{
              padding: '6px 14px', background: PARCHMENT,
              // Multi-column (not grid): items flow and pack to their own height, so a short rule
              // next to a tall one isn't stretched to match row height (which left big uneven gaps).
              columnCount: 2, columnGap: 20,
            }}>
              {[...allSpecialRules.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([name, desc]) => (
                  <div key={name} style={{
                    breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.28,
                    color: '#222', marginBottom: 5,
                    paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55`,
                  }}>
                    {desc
                      ? <><span style={{ fontWeight: 700 }}>{name}:</span>{' '}<span style={{ color: '#555', whiteSpace: 'pre-line' }}>{desc}</span></>
                      : <span style={{ fontWeight: 700 }}>{name}</span>
                    }
                  </div>
                ))
              }
          </RulesBox>
        )}

        {/* Psychic powers, prayers and pacts: the full text, once each */}
        {(() => {
          const book = collectPowerBook(army, data, useArmyStore.getState());
          if (powerBookIsEmpty(book)) return null;
          const block = (title: string, entries: Array<{ name: string; meta: string; effect: string }>) => (
            <div key={title} style={{ marginBottom: 8 }}>
              <div style={{ fontFamily: CONDUIT, fontSize: '.7em', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', color: primaryColor, borderBottom: `1px solid ${primaryColor}55`, marginBottom: 3 }}>{title}</div>
              <div style={{ columnCount: 2, columnGap: 20 }}>
                {entries.map(e => (
                  <div key={e.name} style={{ breakInside: 'avoid', fontSize: '.77em', lineHeight: 1.28, color: '#222', marginBottom: 5, paddingLeft: 6, borderLeft: `2px solid ${primaryColor}55` }}>
                    <span style={{ fontWeight: 700 }}>{nm(e.name)}</span>
                    {e.meta && <span style={{ color: '#777' }}> · {e.meta}</span>}
                    {e.effect && <div style={{ color: '#555', whiteSpace: 'pre-line' }}>{localiseAbility(e.effect)}</div>}
                  </div>
                ))}
              </div>
            </div>
          );
          return (
            <div style={{ marginBottom: 20, border: `1px solid ${primaryColor}55`, overflow: 'hidden', ['--ac' as string]: primaryColor }}>
              <div style={{ background: HDR_BG, color: '#fff', padding: '6px 14px', borderTop: `3px solid ${primaryColor}`, fontFamily: CONDUIT, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.08em', fontSize: '.85em' }}>
                {[book.powers.length ? tFn(rootLang, 'prPsychicPowers') : '', book.prayers.length ? tFn(rootLang, 'prPrayers') : '', book.pacts.length ? tFn(rootLang, 'infernalPactsLabel') : ''].filter(Boolean).join(' · ')}
              </div>
              <div style={{ padding: '6px 14px', background: PARCHMENT }}>
                {book.powers.map(g => block(nm(hhDisciplineLabel(g.discipline)), g.entries))}
                {book.prayers.length > 0 && block(tFn(rootLang, 'prPrayers'), book.prayers)}
                {book.pacts.length > 0 && block(tFn(rootLang, 'infernalPactsLabel'), book.pacts)}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  ), document.body);
}
