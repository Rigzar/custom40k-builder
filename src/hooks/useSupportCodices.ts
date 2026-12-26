import { useEffect } from 'react';
import { useArmyStore, type Side } from '../store/army';
import { FACTION_LOADERS } from '../data/loaders';
import { canSeeFaction } from '../data/factionCatalog';
import type { Armory, FactionData } from '../types/data';
import { getArchetypeRule } from '../engine/archetypes';
import { getAssassinAccessAlignment, chamberMilitantOrdo } from '../engine/keywords';
import { retinueFactionKeys } from '../engine/legendaryRetinue';
import { broughtFactionKeys } from '../engine/broughtUnits';
import { ironLordGuardKeys } from '../engine/ironLordGuard';
import { borrowsDaemonWeapon } from '../engine/borrowedDaemonWeapon';

const loaders = FACTION_LOADERS as Record<string, () => Promise<FactionData>>;

/** Every General and Legacy armoury of a codex, named "Codex — Armory", for the items that borrow one entry from another codex. */
function armouriesOf(codices: Array<FactionData | null>): Record<string, Armory> {
  const out: Record<string, Armory> = {};
  for (const c of codices) {
    if (!c?.armory_general) continue;
    out[`${c.faction} — General`] = c.armory_general;
    for (const [k, v] of Object.entries(c.armory_legions ?? {})) out[`${c.faction} — ${k}`] = v;
  }
  return out;
}

/**
 * Loads what one detachment's archetype, Legacy or codex opens from OTHER codices, and puts it into that detachment's own codex. The app
 * calls it once for the main army and once for the allied detachment, so nothing can be opened for one and forgotten for the other.
 */
export function useSupportCodices(side: Side, canSeeAlpha: boolean): void {
  const ally = side === 'ally';
  const faction = useArmyStore(s => (ally ? s.alliedData : s.data)?.faction);
  const archetype = useArmyStore(s => (ally ? s.alliedArchetype : s.archetype) ?? '');
  const legacy = useArmyStore(s => (ally ? s.alliedLegacy : s.legacy) ?? '');
  const legacy2 = useArmyStore(s => (ally ? s.alliedLegacy2 : s.legacy2) ?? '');

  // Units: the faction the archetype brings, the one a Legacy grants, and those the codex always has. The Legendary Retinue, the units another
  // unit brings and the Iron Lord's Imperial Guard vehicle are slots of the main army's own plan, so an ally does not load them.
  useEffect(() => {
    const store = useArmyStore.getState();
    const codex = ally ? store.alliedData : store.data;
    if (!codex) return;
    const rule = getArchetypeRule(archetype);
    const keys = new Set([
      rule?.alliedFaction,
      ...[legacy, legacy2].map(name => codex.legacies.find(l => l.name === name)?.grants_faction),
      ...(codex.intrinsic_allies ?? []),
      getAssassinAccessAlignment(codex.faction) || rule?.grantsAssassin ? 'assassins' : null,
      chamberMilitantOrdo(codex.faction, archetype) ? 'inquisition' : null,
      ...(ally ? [] : [...retinueFactionKeys(codex.faction, archetype), ...broughtFactionKeys(codex), ...ironLordGuardKeys(codex.faction, legacy, legacy2)]),
    ].filter((k): k is string => !!k && !!loaders[k] && !codex.allied?.[k]));
    let live = true;
    for (const key of keys) {
      loaders[key]()
        .then(m => { if (live) store.injectArchetypeFaction(key, m, rule?.alliedFaction === key ? rule.sharedSupplementArmory : undefined, side); })
        .catch(e => console.error(`Error loading ${key} for the ${side} detachment`, e));
    }
    return () => { live = false; };
  }, [ally, side, faction, archetype, legacy, legacy2]);

  // The Armory of another codex without its units (Traitor Guard and Dark Mechanicum -> Chaos Space Marines, Brood Brothers -> Genestealer Cults,
  // Gue'vesa -> Tau Empire), its Traits (Renegades -> Chaos Space Marines), or one of its Legacy armouries (Dark Eldar Ynnari -> Eldar).
  useEffect(() => {
    if (!faction) return;
    const store = useArmyStore.getState();
    const rule = getArchetypeRule(archetype);
    let live = true;
    const from = (key: string | undefined | null, put: (m: FactionData | null) => void) => {
      if (!key || !loaders[key]) { put(null); return; }
      loaders[key]().then(m => { if (live) put(m); }).catch(e => console.error(`Error loading ${key} for the ${side} detachment`, e));
    };
    from(rule?.armoryOnlyFaction, m => store.injectArchetypeArmory(m, !!rule?.grantsMarkPurchase, side));
    from(rule?.foreignTraitFaction, m => store.injectForeignTraits(m?.traits ?? null, m?.faction, side));
    const shared = rule?.sharedSupplementArmory;
    if (shared) from(rule?.sharedArmoryFrom, m => store.injectLegionArmory(shared, m?.armory_legions[shared], side));
    return () => { live = false; };
  }, [side, faction, archetype]);

  // The one item a Trait lends from the Chaos codex (Path of Damnation).
  const daemonWeapon = useArmyStore(s => {
    const codex = ally ? s.alliedData : s.data, pool = (ally ? s.alliedTraitPool : s.traitPool) ?? [];
    return !!codex && pool.some(n => borrowsDaemonWeapon(codex.traits.find(t => t.name === n)?.desc));
  });
  useEffect(() => {
    if (!faction) return;
    const store = useArmyStore.getState();
    if (!daemonWeapon) { store.injectDaemonWeapon(null, side); return; }
    let live = true;
    loaders.chaos_space_marines().then(m => { if (live) store.injectDaemonWeapon(m, side); }).catch(e => console.error(`Error loading chaos_space_marines for the ${side} detachment`, e));
    return () => { live = false; };
  }, [side, faction, daemonWeapon]);

  // Items that borrow ONE entry from another codex's Armory. Red Corsairs "Reaver Lord" (CSM, Legacy of the Tyrant): "Select a single item from
  // any Space Marine or Chaos Space Marine Armory for the stated cost." Blood Ravens "I.O.U" (SM, Legacy of Aurelia): "Select one weapon or
  // equipment item from the (Legacy) Armory of any other army". Fetched only while a Legacy that sells the item is chosen.
  const reaver = faction === 'Chaos Space Marines' && [legacy, legacy2].includes('Legacy of the Tyrant');
  const iou = faction === 'Space Marines' && [legacy, legacy2].includes('Legacy of Aurelia');
  useEffect(() => {
    const store = useArmyStore.getState();
    if (!faction) return;
    if (!reaver && !iou) { store.injectBorrowableArmories(null, side); return; }
    let live = true;
    const keys = reaver ? ['space_marines'] : Object.keys(loaders).filter(k => k !== 'space_marines' && canSeeFaction(k, canSeeAlpha));
    Promise.all(keys.map(k => loaders[k]().catch(() => null)))
      .then(all => { if (live) store.injectBorrowableArmories(armouriesOf(all), side); });
    return () => { live = false; };
  }, [side, faction, reaver, iou, canSeeAlpha]);
}
