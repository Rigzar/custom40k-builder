import type { ArmyState } from '../types/army';
import { isAlliedEntry } from '../types/army';
import type { FactionData } from '../types/data';
import { getArchetypeRule } from './archetypes';
import { maxArmyTraits } from './engagements';
import { forcedTraits } from './forcedTraits';
import { secondTraitGate, applySecondTraitGate } from '../lib/legacyGatedChoices';

/**
 * An army has up to two detachments, the main army and the allied one, and each is a codex plus its own Army Customisation (Core Rules,
 * Allies: "Allies may select their own Army Customisation options"). Everything that depends on WHICH of the two a unit belongs to is
 * answered here, so the allied detachment is the main army's rules read with other values and never a second copy of them.
 */
type Entry = { factionSource?: string; nestedFaction?: string; ownArmy?: boolean };

/** The faction whose units this entry was BROUGHT from by its detachment's archetype, Legacy or codex; undefined for a unit of the detachment's own codex. */
export function broughtFrom(item: Entry, alliedFaction: string | null | undefined): string | undefined {
  return isAlliedEntry(item, alliedFaction) ? item.nestedFaction : item.factionSource;
}

const VIEWS = new WeakMap<object, { data: FactionData; view: FactionData }>();

/**
 * The codex of the entry's own detachment. For an allied unit that is the ally's, so its Armory, Traits, Drones, Canticles and disciplines
 * are found there first and never in the main army's (52 Armory names exist in several codices with different rules). `allied` still holds
 * every loaded faction, so units keep resolving. Before the ally has loaded there is only a slice of it, and the main data is the answer.
 */
export function codexFor(item: Entry, alliedFaction: string | null | undefined, data: FactionData): FactionData {
  if (!isAlliedEntry(item, alliedFaction)) return data;
  const ally = data.allied?.[alliedFaction!];
  if (!ally?.armory_general || !ally.traits) return data;
  const known = VIEWS.get(ally);
  if (known?.data === data) return known.view;
  const view = { ...ally, allied: { ...(ally.allied ?? {}), ...data.allied } } as FactionData;
  VIEWS.set(ally, { data, view });
  return view;
}

/** The codex the entry's DATASHEET was printed in: its detachment's, or the brought unit's own (a Legendary Retinue Commander's is Tau Empire). For what a unit has by itself, like Drones or powers. */
export function datasheetCodex(item: Entry, alliedFaction: string | null | undefined, data: FactionData): FactionData {
  const codex = codexFor(item, alliedFaction, data), brought = broughtFrom(item, alliedFaction);
  const own = brought ? codex.allied?.[brought] : codex;
  return own?.disciplines ? own as FactionData : codex;
}

/** The army state as the entry's own detachment sees it: for an allied unit the ally's archetype, Legacies, Traits and army Mark stand in the main army's places. */
export function stateFor(item: Entry, state: ArmyState, data: FactionData): ArmyState {
  if (!isAlliedEntry(item, state.alliedFaction)) return state;
  return {
    ...state,
    faction: data.allied?.[state.alliedFaction!]?.faction ?? state.faction,
    archetype: state.alliedArchetype ?? '', legacy: state.alliedLegacy ?? '', legacy2: state.alliedLegacy2 ?? '', legacy3: '',
    traitPool: state.alliedTraitPool ?? [], hqMark: state.alliedHqMark ?? 'Undivided', campaignTraitBonus: 0,
  };
}

export interface Detachment { ally: boolean; state: ArmyState; codex: FactionData }

/**
 * The army's detachments, each as an army of its own: only its units, as units of its own codex (what its archetype brought keeps the codex it
 * came from), with its own archetype, Legacies and Traits. A rule about one detachment is written for an army and asked once for each.
 * The ally is there once its codex has loaded. `merged`: the archetype already makes the chosen ally part of the main army, so there is only one.
 */
export function detachmentsOf(state: ArmyState, data: FactionData, merged = false): Detachment[] {
  const guest = { factionSource: state.alliedFaction };
  const codex = merged || !state.alliedFaction ? data : codexFor(guest, state.alliedFaction, data);
  if (merged || !state.alliedFaction) return [{ ally: false, state, codex: data }];
  const main: Detachment = { ally: false, state: { ...state, army: state.army.filter(e => !isAlliedEntry(e, state.alliedFaction)) }, codex: data };
  if (codex === data) return [main];
  const army = state.army.filter(e => isAlliedEntry(e, state.alliedFaction)).map(e => ({ ...e, factionSource: e.nestedFaction, nestedFaction: undefined }));
  return [main, { ally: true, state: { ...stateFor(guest, state, data), army, alliedFaction: undefined }, codex }];
}

export interface Customisation { archetype: string; legacy: string; traitPool: string[] }

/** How many Traits a detachment may hold. Asked by the picker, the store and the validator. */
export function traitSlots(codex: FactionData | null | undefined, c: Pick<Customisation, 'archetype' | 'legacy'>, engagement: string, campaignBonus = 0): number {
  return maxArmyTraits(engagement, codex?.legacies?.find(l => l.name === c.legacy)?.trait_slot_bonus ?? 0,
    getArchetypeRule(c.archetype)?.archetypeTraitBonus ?? 0, campaignBonus, codex?.faction);
}

/** Does this detachment take a second Legacy (Mixed Warband, Expanded Armory..., or an archetype with two)? */
export function takesSecondLegacy(codex: FactionData | null | undefined, archetype: string, traitPool: string[]): boolean {
  return !!getArchetypeRule(archetype)?.twoLegacies || traitPool.some(n => codex?.traits?.find(t => t.name === n)?.enables_second_legacy);
}

/**
 * What is left of a detachment's choices after one of them changes. What the old choice allowed must not outlive it: a Legacy or a Trait tied
 * to another archetype, a Trait borrowed from another codex, more Traits than there are slots, a second Trait its archetype does not open.
 * A Legacy that names its Traits sets them, and takes them away when it goes.
 */
export function settle(codex: FactionData | null | undefined, was: Customisation, next: Customisation, engagement: string, campaignBonus = 0): Customisation {
  const { archetype } = next;
  const tied = codex?.legacies?.find(l => l.name === next.legacy)?.requires_archetype;
  const legacy = tied && tied !== archetype ? '' : next.legacy;
  const named = forcedTraits(legacy);
  if (named) return { archetype, legacy, traitPool: named };
  if (legacy !== was.legacy && forcedTraits(was.legacy)) return { archetype, legacy, traitPool: [] };
  const borrows = !!getArchetypeRule(archetype)?.foreignTraitFaction;
  const open = next.traitPool.filter(n => {
    const t = codex?.traits?.find(x => x.name === n);
    return (!t?.requires_archetype || t.requires_archetype === archetype) && (!t?.foreign_faction || borrows);
  });
  const traitPool = applySecondTraitGate(open.slice(0, traitSlots(codex, { archetype, legacy }, engagement, campaignBonus)),
    secondTraitGate(codex?.archetypes?.find(x => x.name === archetype)));
  return { archetype, legacy, traitPool };
}
