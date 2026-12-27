/**
 * Which lines of the datasheet's abilities block belong to an upgrade, and whether this roster entry has it.
 *
 * A datasheet prints the rule of every upgrade it OFFERS in the same block as the rules the unit has. Five places decided for themselves
 * which of those lines count (the card, the two printed sheets, the battle view, the export and the ward save), each with its own list, and
 * they disagreed: a Shield-Captain had the 4+ ward save of an Allarus armour nobody had bought, and an Orkanaut its force field for free.
 * `upgradeLines` is now the only answer. A line belongs to an upgrade when:
 *  - its label is the name of a choice ("Weavefield crest: ..."), of one half of a bundle ("Navis heavy shotgun & Boarding shield"), or one of
 *    the two lines of a specialisation's label ("Datasmith" above "Cybertheurgy", GH#139);
 *  - it stands below a line that is only the name of a choice (Tyranid Norn: `Norn Emissary`, then its Psyker and Warp Barrier
 *    lines, GH#235), written with a colon or without (Foetid Virion: `Biologus Putrifier:`, then his three rules);
 *  - its label is what a tick-box option buys ("May take a Junka force field for +45 points.").
 * And a line leaves with the item a single model swapped away ("Can swap its Galatus shield...").
 */
interface Group { header?: string; choices?: Array<{ name: string }> }
interface Sheet { name?: string; abilities?: string[] | null; option_groups?: Group[] | null; models?: Array<{ max?: number | null }> | null }
interface Entry { optionQty?: Record<number, Record<number | string, number>> | null }

const norm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
/** The same item written in the singular or the plural. */
export const itemNorm = (x: string) => norm(x).replace(/s$/, '');
const labelOf = (line: string) => { const c = line.indexOf(':'); return c > 0 ? line.slice(0, c).trim() : ''; };

/** The things an option group's header says it swaps out: "Can swap its Galatus shield and Galatus warblade" -> [galatus shield, galatus warblade]. */
export function headerSwapped(header: string): string[] {
  const m = header.match(/\b(?:swap|replace)\s+(?:(?:its|their|his|her|the|each|every|one|a|an)\s+)*(.+)$/i);
  if (!m) return [];
  return m[1].split(/\s*(?:,|\band\b|\bor\b)\s*/i).map(p => itemNorm(p.replace(/\s+(?:for|with)\b.*$/i, ''))).filter(Boolean);
}

/** What a tick-box option buys, in the words of its header: "One Mek Boss per army may be equipped with | a Shokk attack gun for +107 points". */
function tickBuys(g: Group): string {
  if ((g.choices ?? []).length > 0) return '';
  const m = (g.header ?? '').match(/\b(?:upgraded (?:to|with)|equipped with|(?:replace|swap)\b.*?\b(?:with|for)|(?:may|can) (?:take|get|receive|have))\b(.*)$/is);
  return m ? ` ${norm(m[1])} ` : '';
}

/** The datasheet's own lines for what a tick-box option buys. */
export function tickLines(u: Sheet, g: Group): string[] {
  const buys = tickBuys(g);
  if (!buys) return [];
  return (u.abilities ?? []).filter(line => {
    const label = norm(labelOf(line));
    // The unit's own name is no upgrade of it ("Magos Prime: ..." on a Magos Prime that can become an Archmagos Prime).
    return label.length > 3 && label !== norm(u.name ?? '') && (buys.includes(` ${label} `) || buys.includes(` ${label}s `));
  });
}

export interface UpgradeLines {
  /** Lines this entry does not have: their choice is not taken, or the item was swapped away. */
  missing: string[];
  /** Lines of a tick-box upgrade that is not ticked: not a rule of the unit either, but the card explains what the box would give. */
  offered: string[];
}

export function upgradeLines(u: Sheet, item: Entry): UpgradeLines {
  const abilities = u.abilities ?? [], groups = u.option_groups ?? [];
  const qty = (gi: number, key: number | string) => Number(item.optionQty?.[gi]?.[key] ?? 0);
  const known = new Set<string>(), bought = new Set<string>(), names = new Set<string>();
  groups.forEach((g, gi) => (g.choices ?? []).forEach((c, ci) => {
    names.add(norm(c.name));
    for (const n of [c.name, ...c.name.split(/\s+&\s+/)]) { known.add(norm(n)); if (qty(gi, ci) > 0) bought.add(norm(n)); }
  }));
  // Tick boxes: a line two boxes name belongs to either.
  const ticks = new Map<string, boolean>();
  groups.forEach((g, gi) => { for (const line of tickLines(u, g)) ticks.set(line, (ticks.get(line) ?? false) || qty(gi, '__inline') > 0); });

  // "Can swap its Galatus shield and Galatus warblade": the shield's own line goes with it (Dave, 2026-12-02). Single models only: in a squad some keep the item.
  const gone = new Set<string>();
  if ((u.models ?? []).reduce((n, m) => n + (m.max ?? 0), 0) === 1) {
    groups.forEach((g, gi) => {
      const taken = (g.choices ?? []).filter((_, ci) => qty(gi, ci) > 0);
      if (taken.length === 0) return;
      // "Scatter shield and Suncannon" swaps the Scatter shield FOR itself plus a gun: what the chosen option still names stays.
      const kept = new Set(taken.flatMap(c => c.name.split(/\s+&\s+|\s+and\s+/i)).map(itemNorm));
      for (const n of headerSwapped(g.header ?? '')) if (!kept.has(n)) gone.add(n);
    });
  }

  const missing: string[] = [], offered: string[] = [];
  let under: { bought: boolean } | null = null;   // the bare-name header we are below
  for (const line of abilities) {
    if (/^[^:]*:?\s*$/.test(line) && names.has(norm(line))) { under = { bought: bought.has(norm(line)) }; missing.push(line); continue; }
    if (under && !under.bought) { missing.push(line); continue; }
    const label = labelOf(line);
    if (!label) continue;
    const labels = (/\r?\n/.test(label) ? [label, ...label.split(/\r?\n/)] : [label]).map(norm).filter(n => known.has(n));
    if ((labels.length && !labels.some(n => bought.has(n))) || gone.has(itemNorm(label))) missing.push(line);
    else if (!labels.length && ticks.get(line) === false) offered.push(line);
  }
  return { missing, offered };
}

/** The datasheet's lines without those of an upgrade this entry has not bought. */
export function boughtAbilityLines(u: Sheet, item: Entry): string[] {
  const { missing, offered } = upgradeLines(u, item), out = new Set([...missing, ...offered]);
  return (u.abilities ?? []).filter(line => !out.has(line));
}
