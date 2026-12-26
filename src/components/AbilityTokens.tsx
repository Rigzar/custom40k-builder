import { Fragment, useEffect, useRef, useState } from 'react';
import { lookupRule, lookupWeaponType } from '../data/coreRules';
import { rl } from '../utils/localName';
import { lookupUnitType, lookupKeywordRule } from '../data/unitTypeRules';
import { seeTargetAfter, seeText, type SeeSources } from '../data/seeRefs';
import { unitTypeLabel } from '../utils/unitTypeLabel';
import type { Language } from '../i18n';

/**
 * One weapon ability with its rule text in a popover: shown on mouse hover, and on a tap for touch screens (a native `title`
 * tooltip never opens on a phone). The box is positioned from the token's rectangle with `position: fixed`, so a table with
 * overflow clipping cannot cut it off.
 */
export function AbilityTip({ label, name, description }: { label: string; name: string; description: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const pointer = useRef('mouse');

  const open = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(288, window.innerWidth - 16);
    setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), y: r.bottom + 4 });
  };

  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setPos(null); };
    document.addEventListener('pointerdown', close);
    window.addEventListener('scroll', () => setPos(null), { once: true, capture: true });
    return () => document.removeEventListener('pointerdown', close);
  }, [pos]);

  return (
    <span
      ref={ref}
      className="cursor-help underline decoration-dotted decoration-zinc-600 underline-offset-2"
      onPointerDown={e => { pointer.current = e.pointerType; }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') open(); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') setPos(null); }}
      onClick={e => { e.stopPropagation(); if (pointer.current === 'mouse') return; if (pos) setPos(null); else open(); }}
    >
      {label}
      {pos && (
        <span
          role="tooltip"
          style={{ position: 'fixed', left: pos.x, top: pos.y, width: Math.min(288, window.innerWidth - 16) }}
          className="z-[100] block bg-zinc-950 border border-amber-800 text-zinc-200 text-[11px] leading-snug p-2 shadow-lg normal-case font-normal no-underline whitespace-pre-line text-left"
        >
          <span className="block text-amber-400 font-semibold mb-0.5">{name}</span>
          {description}
        </span>
      )}
    </span>
  );
}

/** A weapon's "Abilities" cell with the rule text of each ability on hover or tap ("Rad", "AT(1)", "Piercing(5+)"...). */
export function AbilityTokens({ text }: { text: string }) {
  const tokens = text.split(/,\s*/).filter(Boolean);
  return (
    <>
      {tokens.map((tok, i) => {
        const clean = tok.replace(/\s*◆\s*$/, '').trim();
        const rule = lookupRule(clean);
        const label = rl(tok);
        return (
          <Fragment key={i}>
            {i > 0 && ', '}
            {rule ? <AbilityTip label={label} name={rule.displayName} description={rule.description} /> : label}
          </Fragment>
        );
      })}
    </>
  );
}

/** A weapon's "Type" cell ("Pistol 1", "Rapid Fire 2", "Melee"...) with the Core Rules text of that weapon type on hover or tap. */
export function WeaponTypeTip({ type }: { type: string }) {
  const rule = type ? lookupWeaponType(type) : null;
  return rule ? <AbilityTip label={rl(type)} name={rule.displayName} description={rule.description} /> : <>{rl(type)}</>;
}

/**
 * Rule names that stand out in a sentence without quotes or a value after them. A short list on purpose: most glossary words are
 * ordinary words too ("Charge", "Melee", "Heavy", "Fast", "Daemon") or sit inside a name ("Stealth Drone"), and linking them
 * would explain a word the sentence does not mean as a rule. A rule written with its value ("Ward(6+)", "Sunder(1)") needs no list.
 */
const BARE_RULES = ['Deep Strike', 'Tank Hunter', 'Reanimation Protocols', 'Acts of Faith', 'Shield of Faith', 'Extra Attack', 'Synapse', 'Infiltrator', 'Seeking', 'Shred', 'Deflagrate'];
const RULE_TOKEN = new RegExp(
  '(["“][^"”\\n]{2,40}["”])'                                                 // 1: a quoted rule name (ruleTokens drops one after a digit, an inch mark: +6" Movement)
  + "|((?:[A-Z][A-Za-z'’]*(?: [A-Z][A-Za-z'’]*){0,2})\\((?:[0-9Xx]{1,2}\\+?|\\+[0-9]+)\\))"  // 2: Name(value)
  + `|(${BARE_RULES.join('|')})(?![A-Za-z])`                                // 3: a listed bare name
  + "|((?:[A-Z][A-Za-z'’]+)(?: [A-Z][A-Za-z'’]+){0,2})(?= \\((?:see|See) [^)]+ (?:psychic )?discipline\\))",  // 4: an unquoted power named before "(see Tzeentch psychic discipline)"
  'g',
);

/** The matches of RULE_TOKEN, without a quote that is an inch mark or a bare name that is the end of a longer word. */
function ruleTokens(text: string): RegExpMatchArray[] {
  const found: RegExpMatchArray[] = [];
  const re = new RegExp(RULE_TOKEN);
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const before = text[m.index - 1] ?? '';
    if ((m[1] && /[0-9]/.test(before)) || (m[3] && /[A-Za-z]/.test(before))) re.lastIndex = m.index + 1;
    else found.push(m);
  }
  return found;
}

export type RuleSegment = { text: string; tip?: { label: string; name: string; description: string } };

/**
 * The pieces of a rule's description: plain text and the rules explained on hover or tap. Pure, so it is what the guard checks. Explained: a quoted
 * name (... gains the "Shunting" ability ...), a name with its value (Ward(6+), Sunder(1), Deflagrate(6+)), the few unmistakable bare names (Deep
 * Strike, Tank Hunter...) and, with `see`, a name followed by "(see Warp Spiders)" (src/data/seeRefs.ts). Only a match that is a Core Rules glossary entry
 * or that the place it points to writes becomes a tip; anything else stays plain text.
 */
export function ruleTextSegments(text: string, see?: SeeSources): RuleSegment[] {
  const out: RuleSegment[] = [];
  let last = 0;
  for (const m of ruleTokens(text)) {
    const at = m.index ?? 0;
    let lead = '';
    let label = m[0];
    let rule: { displayName: string; description: string } | null = null;
    if (m[1]) {
      const name = m[1].slice(1, -1).trim();
      // "gains the "Shunting" ability (see Warp Spiders)": what the place it points to writes under that name.
      const target = see ? seeTargetAfter(text.slice(at + m[0].length)) : null;
      const seen = target ? seeText(see, target, name) : null;
      rule = seen ? { displayName: `${name} (${target})`, description: seen } : lookupRule(name);
    } else if (m[4]) {
      const target = see ? seeTargetAfter(text.slice(at + m[0].length)) : null;
      const seen = target ? seeText(see, target, m[4]) : null;
      rule = seen ? { displayName: `${m[4]} (${target})`, description: seen } : null;
    } else if (m[2]) {
      // "The Sage Deflagrate(6+)": drop leading capitalised words until what is left is a rule.
      const words = m[2].split(' ');
      for (let i = 0; i < words.length && !rule; i++) {
        const cand = words.slice(i).join(' ');
        rule = lookupRule(cand);
        if (rule) { lead = words.slice(0, i).map(w => w + ' ').join(''); label = cand; }
      }
    } else rule = lookupRule(m[3]);
    if (!rule) continue;
    out.push({ text: text.slice(last, at) + lead });
    out.push({ text: label, tip: { label, name: rule.displayName, description: rule.description } });
    last = at + m[0].length;
  }
  out.push({ text: text.slice(last) });
  return out;
}

export function RuleText({ text, see }: { text: string; see?: SeeSources }) {
  return (
    <>
      {ruleTextSegments(text, see).map((s, i) => s.tip
        ? <AbilityTip key={i} label={s.tip.label} name={s.tip.name} description={s.tip.description} />
        : <Fragment key={i}>{s.text}</Fragment>)}
    </>
  );
}

/** A unit card's keyword line: each keyword the rules explain (Infantry, Vehicle, Psyker, Jump Pack...) shows its rule on hover or tap. */
export function KeywordTip({ keyword }: { keyword: string }) {
  const rule = lookupKeywordRule(keyword);
  return rule ? <AbilityTip label={keyword} name={rule.name} description={rule.description} /> : <>{keyword}</>;
}

/** A unit's type line ("Character model, Infantry") with the Core Rules text of each type on hover or tap. */
export function UnitTypeTip({ lang, raw }: { lang: Language; raw: string }) {
  return (
    <>
      {raw.split(/,\s*/).filter(Boolean).map((part, i) => {
        const rule = lookupUnitType(part);
        const label = unitTypeLabel(lang, part);
        return (
          <Fragment key={i}>
            {i > 0 && ', '}
            {rule ? <AbilityTip label={label} name={rule.name} description={rule.description} /> : label}
          </Fragment>
        );
      })}
    </>
  );
}
