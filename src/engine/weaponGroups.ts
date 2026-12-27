/**
 * The weapon table of a unit: one row per weapon, with how many models carry it and what changes its profile.
 * Split out of resolver.ts without changing a line of logic.
 */
import { profileRows, strengthOf } from '../lib/modelStats';
import { numberOf } from '../utils/numberWords';
import type { Unit, Weapon } from '../types/data';
import type { RosterEntry } from '../types/army';
import { getActiveVariant, getPromotedModel } from './points';
import { mergeWeaponAbilities } from './abilityMerge';
import { weaponBaseName, weaponKey, traitsFor } from '../utils/weaponName';
import { championHasArmoryAccess } from '../data/armoryAccess';
import type { WeaponGroup, ResolvedProfile } from './resolvedProfile';
import { NOTHING, rowsForOption, sharePurchases, squadAndLeader, startsWith } from './weaponLedger';
import { getBuiltInChampion } from './loadout';
import { loadoutByModel, loadoutNames, weaponsInLoadout } from './loadoutText';
import { applyWeaponBoosts, applyDaBoomaBoost, applyStrengthSevenAT, applyFlamingVengeance, applyTraitRangeBoost, applyBiomorphRangeBoosts, applyChosenWeaponStatBoosts, applyExarchAllWeaponsRangeBoost } from './weaponBoosts';


/** The abilities string a weapon would render with, after merging in a trait map's extra
 * abilities for it — used to compare whether two model-groups' copies of a weapon are
 * actually identical or have diverged (e.g. a Character-only daemon weapon trait). */
function renderedAbilities(w: Weapon, traitMap: Map<string, string[]>): string {
  const extra = traitsFor(traitMap, w.name);
  if (extra.length === 0) return (w.abilities && w.abilities !== '-') ? w.abilities : '-';
  const base = (w.abilities && w.abilities !== '-') ? w.abilities : '';
  return mergeWeaponAbilities(base, extra).merged;
}

/**
 * Split weaponsToShow into per-model-group tables.
 *   - Units whose `equipped_with` has more than one "Every X is equipped with: ..." clause
 *     (e.g. Traitor Guard: Traitor Guardsman vs Chaos Ogryn) get one group per clause, each
 *     tagged with the model count for an "[N]x" prefix. Weapons not claimed by any clause
 *     (e.g. selected special/heavy-weapon options) join the first group.
 *   - Units with a single equipped_with clause but a built-in Champion/Sergeant (squad model
 *     + a min:1/max:1 model) get one group per model, each with an "[N]x" prefix (squad count
 *     / 1). If the Champion's copy of every weapon renders identically to the squad's (the
 *     vast majority — no Character-only weapon trait bought), the two groups collapse back
 *     into a single one with the combined count. The Champion's Armory-bought weapons (if
 *     any) join their own group's table.
 *   - Everything else (units with no built-in Champion) returns a single unlabeled,
 *     uncounted group — unchanged from the previous flat weaponsToShow rendering.
 */
/** Abilities the chosen options take away (`effect.removes_abilities`), lower-cased. */
export function removedAbilityNames(unit: Unit, item: RosterEntry): string[] {
  const out: string[] = [];
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      for (const n of g.choices[parseInt(ci)]?.effect?.removes_abilities ?? []) out.push(n.toLowerCase());
    }
  }
  return out;
}

/** An ability line without the removed names: "Infiltrator, Move Through Cover" loses Infiltrator and keeps the rest; a line that is only a removed name disappears (returns ''). */
export function dropRemovedAbilities(line: string, removed: string[]): string {
  if (removed.length === 0) return line;
  const colon = line.indexOf(':');
  if (colon > 0 && colon < 60) return removed.includes(line.slice(0, colon).trim().toLowerCase()) ? '' : line;
  const kept = line.split(',').map(x => x.trim()).filter(x => x && !removed.includes(x.toLowerCase()));
  return kept.join(', ');
}

export function computeWeaponGroups(unit: Unit, item: RosterEntry, profile: ResolvedProfile, strength: number | null = strengthOf(profile, unit, profileRows(profile, unit)[0])): WeaponGroup[] {
  const baseName = (n: string) => n.split(' - ')[0];

  const builtInChampion = getBuiltInChampion(unit);
  const armoryGatedByVariant = unit.option_groups.some(g => g.variant_link && /armory/i.test(g.header));
  const championArmoryInOwnBlock = !!builtInChampion && championHasArmoryAccess(unit) && !armoryGatedByVariant;

  // A promoted variant (e.g. Traitor Sergeant) with its own variant_link-gated Armory access
  // gets its Armory-bought weapons (e.g. Boltgun) extracted into its own group too, same as a
  // built-in Champion. `profile.modelsToShow` places the promoted base model immediately
  // before the variant when both are shown (see resolveBase) — but only when the base group had
  // more than one model to split off (e.g. 9 Traitor Guardsmen keep their own row next to the
  // promoted Sergeant). When the base group had exactly one model, resolveUnitProfile REPLACES
  // its row with the variant instead of splitting it, so "the entry right before the variant" is
  // whatever OTHER model group happens to sit there — for the Sororitas Sisters Novitiate
  // (9 Sister Novitiate + 1 Sister Superior, promotable to Veteran Superior), that wrongly
  // resolved to "Sister Novitiate", and the block below folded the Veteran Superior's weapon
  // count into the Novitiates' row instead of the Superior's (10x Auto pistol for a 9-model
  // squad). `getPromotedModel` derives the true base from the option group's own header text —
  // the same helper points.ts already uses for pricing — so it can't be fooled by position.
  const variantIdx = profile.variantActive ? profile.modelsToShow.findIndex(m => m === profile.variant) : -1;
  const variantArmoryActive = variantIdx > 0 && armoryGatedByVariant;
  const activeVariantForPromotion = variantArmoryActive ? getActiveVariant(item, unit) : null;
  const promotedModelName = activeVariantForPromotion ? getPromotedModel(unit, activeVariantForPromotion).name : null;

  const grantedSet = new Set(profile.boughtWeapons.keys());
  // Only weapons the Armory purchase actually ADDED belong exclusively to the Champion. When the
  // bought weapon is also on the unit's own datasheet (Plague Marines' Plasma gun is both a squad
  // swap option and a Nurgle armoury item), the row is shared: moving it into the Champion's block
  // would delete the squad's purchased copies from their own weapon table.
  const datasheetNames = new Set(unit.weapons.map(w => w.name));
  const addedByArmory = (name: string) => grantedSet.has(name) && !datasheetNames.has(name);
  const extractGranted = championArmoryInOwnBlock || variantArmoryActive;
  const championExtraWeapons = extractGranted
    ? profile.weaponsToShow.filter(w => addedByArmory(w.name))
    : [];
  const remaining = extractGranted
    ? profile.weaponsToShow.filter(w => !addedByArmory(w.name))
    : profile.weaponsToShow;

  // What the options gave to the squad alone, and to the leader alone (by weaponKey): it keeps each off the other's row. A weapon the other one starts
  // with, or was given as well, is on both. The Tactical Squad's Plasma gun was printed on the Sergeant's row (Discord, 2026-09-10).
  const known = [...unit.weapons, ...profile.weaponsToShow];
  const leader = builtInChampion ?? (variantArmoryActive ? profile.variant : null);
  const { squad, leader: his } = leader
    ? squadAndLeader(unit, item, profile.modelsToShow.filter(m => m !== leader).map(m => m.name), leader.name, known)
    : { squad: NOTHING, leader: NOTHING };

  // The mirror image: a weapon the Champion bought from the Armory that the squad did NOT buy.
  // These are shared rows — the weapon is on the datasheet too (the Plague Marines' Plasma gun is
  // both a squad swap and a Nurgle armoury item), so they are not in `championExtraWeapons` and,
  // left alone, the Champion's purchase silently vanished into the squad's line and the Champion
  // got no row of its own at all.
  const buyerModel = leader;
  const championBought = buyerModel
    ? remaining.filter(w => grantedSet.has(w.name) && datasheetNames.has(w.name))
    : [];
  // Of those, the ones the squad never bought for itself belong to the Champion alone and must be
  // kept off the squad's row.
  // A weapon the whole squad already carries by default (the Intercessors' Heavy bolt pistol) or took itself is not the Champion's alone just because he
  // bought another copy: it stays on the squad's row too (Birdy 2026-11-05: "if I give a sgt a bolt pistol from the armory, the squad has none").
  const championOnlyWeapons = remaining.filter(w => { const key = weaponKey(w.name); return !squad.has.has(key) && (his.given.has(key) || championBought.includes(w)); });
  const squadWeapons = remaining.filter(w => !championOnlyWeapons.includes(w));
  // AND THE MIRROR OF THAT, which was missing: a weapon the SQUAD bought through one of its own
  // option groups belongs to the squad's row only. The Champion's row was built from the whole
  // `remaining` list, so a Tactical Squad where one marine swapped his Boltgun for a Plasma gun
  // printed that Plasma gun on the Sergeant's row too, and the player was told he had a weapon
  // he never bought (Discord, 2026-09-10). Anything the Champion genuinely bought for itself is
  // in `championBought` and stays.
  const squadOnlyWeapons = remaining.filter(w =>
    squad.given.has(weaponKey(w.name)) && !his.has.has(weaponKey(w.name)) && !championBought.includes(w));
  const championWeapons = remaining.filter(w => !squadOnlyWeapons.includes(w));

  // "Every Terminator is equipped with: …" AND "The Terminator Sergeant is equipped with: …" —
  // the article varies on the author's sheets, and matching only "Every" meant a squad whose
  // second clause opened with "The" was read as ONE loadout: the Terminator Squad showed 5x Power
  // fist AND 5x Power sword on five models instead of 4x and 1x (GitHub #77). Checked across all
  // 667 equipped_with strings in the game: this splits 5 units that were previously merged
  // (Terminator Squad, Rubric Marines, Dark Commune, Incubi, Dynasty Phaeron) and every clause
  // label in them resolves to a real model group, so no unit gains an orphan row.
  // Single-model vehicles/monsters routinely word this "A Ghostkeel Shas'vre IS A SINGLE MODEL
  // AND equipped with: …" (or "a single character model and", "a single model", "a character
  // model and", ...) instead of the plain "is equipped with:" — 69 datasheets use some form of
  // this aside. Tolerating it doesn't change anything for a unit with only ONE model row (the
  // fallback below already uses item.size correctly for those), but it lets a unit that ALSO
  // prints a real second clause for an attached companion (Y'vahra/R'varna Battlesuit: "Every
  // Missile Drone is equipped with: Missile pod.") actually reach 2 matched clauses instead of 1,
  // which is what routes it into the per-clause split below instead of the flattened fallback.
  const clauses = [...loadoutByModel(unit).matchAll(
    /(?:Every|Each|The|An?) ([^.]+?) is equipped with:(?!\s*-\s*$)\s*([^.]+)(?:\.|$)/g
  )];
  // Ghostkeel Battlesuits has no second clause at all (its 2 Stealth Drones carry no weapons of
  // their own) — it never reaches the >1 threshold above even with the tolerant regex. Its one
  // clause DOES name a real model row ("Ghostkeel Shas'vre") distinct from the unit's other row
  // ("Stealth Drone"), unlike the generic "Every model is equipped with: …" wording plenty of
  // ordinary multi-row squads use (Rough Riders: Rough Rider + Sergeant rows, deliberately meant
  // to cover BOTH). Routing every lone-but-model-named clause through the per-clause split — not
  // just ones that clear >1 — fixes exactly this shape without touching "Every model" units: the
  // literal word "model"/"models" is never itself a model row's name, so those still fall through
  // to the flattened fallback unchanged. Previously the flattened fallback multiplied the suit's
  // own weapons (2 Flamers) by the WHOLE unit's model count including its 2 non-weapon-bearing
  // Stealth Drones (1 + 2 = 3), showing "6x Flamer" instead of "2x" (Discord, Rigzar).
  const namedSingleClauseAmongMultipleRows = clauses.length === 1 && unit.models.length > 1 &&
    unit.models.some(m => m.name.toLowerCase() === clauses[0][1].trim().toLowerCase());

  let groups: WeaponGroup[];
  if (clauses.length > 1 || namedSingleClauseAmongMultipleRows) {
    groups = [];
    const used = new Set<string>();
    let variantGroup: WeaponGroup | null = null;
    let variantSplitFromFirstClause = false;
    for (const [ci, c] of clauses.entries()) {
      const label = c[1].trim();
      const gWeapons = weaponsInLoadout(remaining, c[2]);
      gWeapons.forEach(w => used.add(w.name));
      const modelCountOf = (i: number) => {
        const mm = profile.modelsToShow[i];
        // A squad with ONE sizeable model row is sized by `item.size`, not `modelSizes` (the stepper
        // writes `size`): without this the Lootas' "Every Loota" clause stayed at the minimum of 5
        // however many Lootas were taken, until a Spanna happened to fill `modelCounts`.
        const sized = unit.models.filter(x => x.max !== 0);
        const soleRow = sized.length === 1 && sized[0].max > sized[0].min;
        return profile.modelCounts[i] ?? (item.modelSizes?.[mm.name] ?? (soleRow && mm.min > 0 ? Math.max(mm.min, item.size) : (mm.min > 0 ? mm.min : mm.max)));
      };
      // Matched case-insensitively: the author's own sheets write "Every Sniper drone is equipped
      // with:" beside a model row named "Sniper Drone", and likewise for the Tech-Priest and the
      // Daemon Prince. A case-sensitive lookup attached those clauses to nothing. Checked first:
      // no datasheet has two model rows whose names differ only by case, so this cannot mis-match.
      const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
      // A clause can also be addressed to a PROMOTED model rather than a model row — "The Klaivex
      // is equipped with: Demiklaives", "Every Spanna is equipped with: Choppa; Slugga". There is
      // exactly one of it, and only while the promotion is taken: the Lootas showed a Spanna row
      // holding a Choppa with no Spanna in the squad, then showed it as "x0" once there was one.
      const isVariantLabel = (unit.variant_models ?? []).some(v => eq(v.name, label));
      const variantTaken = isVariantLabel && profile.variantActive && eq(profile.variant?.name ?? '', label);
      // How many were promoted — 1 everywhere except the two Ork squads that read "Up to three …
      // may be upgraded to Spannas" (author, 2026-08-16: "up to three per unit").
      const variantCount = variantTaken ? getActiveVariant(item, unit)?.count ?? 1 : 0;
      const idx = profile.modelsToShow.findIndex(m => eq(m.name, label));
      const m = idx >= 0 ? profile.modelsToShow[idx] : null;
      // A clause can cover TWO model rows at once — "Every Jakhal and Jakhal Pack Leader is
      // equipped with:", plus Voidscarred and Kroot Farstalkers. The label then matches no single
      // row, the group's count stayed null, and the swap arithmetic below worked off one model:
      // swapping a single Shuriken rifle emptied the whole squad's (GitHub #90, same shape).
      // Only counts parts that are real model rows, so a label naming something else is untouched.
      const parts = label.split(/\s*\band\b\s*/i).map(s => s.trim()).filter(Boolean);
      const partIdxs = parts.length > 1
        ? parts.map(p => profile.modelsToShow.findIndex(mm => eq(mm.name, p))).filter(i => i >= 0)
        : [];
      // A promotion is a single model, and `modelsToShow` carries it with no count of its own
      // (its min/max are 0), so asking the model list gave "x0" for a Spanna that is present.
      const count = variantTaken ? variantCount
        : m
        ? modelCountOf(idx)
        : (isVariantLabel ? 1
            : (partIdxs.length === parts.length && partIdxs.length > 1
                ? partIdxs.reduce((sum, i) => sum + modelCountOf(i), 0)
                : null));
      // A clause for an OPTIONAL model the player took none of gets no row. Its weapons are still
      // marked used above, so they are not treated as unattributed kit and dumped onto the first
      // row: an Armory purchase on an Indomitus Crusader Squad landed on a Neophyte line that only
      // existed because the clause did, even with zero Neophytes in the squad.
      // Looked up in unit.models, not modelsToShow — the latter has already dropped absent models,
      // so it can never tell us that this clause's model is one of them.
      const clauseModel = unit.models.find(x => eq(x.name, label));
      const optionalAndAbsent = !!item.modelSizes && !!clauseModel && clauseModel.min === 0 &&
        (item.modelSizes[clauseModel.name] ?? clauseModel.min) === 0;
      if (isVariantLabel && !variantTaken) {
        // Promotion not taken: no such model. Its weapons were marked used above so the unbought ones
        // stay off the card, but one the player BOUGHT (an Armory Abyssal lance on a Dynasty Scion)
        // belongs to nobody else and has to fall through to the first row instead of vanishing.
        for (const w of gWeapons) if (grantedSet.has(w.name) && !groups.some(g => g.weapons.includes(w))) used.delete(w.name);
        continue;
      }
      // The whole row was promoted away — a 1-model Tauros squadron upgraded to a Venator leaves no
      // plain Tauros. Its clause row is dropped ONLY when the promoted model has a loadout line of
      // its own: the Tauros Venator does ("A Tauros Venator is equipped with: Twin-linked heavy
      // stubber"), so the grenade launcher goes with the Tauros. A Sororitas Veteran Superior has
      // no line of her own and keeps the Sister Superior's Boltgun, so that row must stay.
      const promotedAway = !!clauseModel && !m &&
        !profile.modelsToShow.some(x => eq(x.name, label)) &&
        profile.variantActive && !!profile.variant &&
        clauses.some(c => eq(c[1].trim(), profile.variant!.name));
      if (promotedAway) continue;
      if (!optionalAndAbsent) {
        const spans = partIdxs.length === parts.length && partIdxs.length > 1
          ? partIdxs.map(i => profile.modelsToShow[i].name) : undefined;
        groups.push({ label, count, weapons: gWeapons, traitMap: profile.weaponTraitMap,
          ...(spans ? { models: spans } : {}) });
      }

      // The promoted variant (e.g. Traitor Sergeant) shares this clause's base loadout. If
      // Character-only Armory purchases (Boltgun, "all ranged weapons gain X", etc.) make its
      // copy render differently, give it its own table; otherwise fold its one model into
      // this clause's count (fixes the count also being off-by-one in the common case).
      if (variantArmoryActive && label === promotedModelName) {
        const champTraitMap = new Map(profile.weaponTraitMap);
        for (const [k, v] of profile.championWeaponTraitMap) {
          champTraitMap.set(k, [...(champTraitMap.get(k) ?? []), ...v]);
        }
        const identical = championExtraWeapons.length === 0 &&
          gWeapons.every(w => renderedAbilities(w, profile.weaponTraitMap) === renderedAbilities(w, champTraitMap));
        if (identical) {
          groups[groups.length - 1].count = (count ?? 0) + 1;
        } else {
          variantGroup = {
            label: profile.variant!.name,
            count: 1,
            weapons: [...gWeapons, ...championExtraWeapons],
            traitMap: champTraitMap,
          };
          variantSplitFromFirstClause = ci === 0;
          // The one Sister Superior IS the Veteran Superior now: his row takes the place of the clause's, which would read as the whole squad's.
          if (!m && clauseModel?.max === 1 && groups[groups.length - 1]?.label === label) groups.pop();
          groups.push(variantGroup);
        }
      }
    }
    // A weapon named in no loadout clause is normally squad-wide kit and belongs on the first group. One an option gave belongs to the row that
    // option is for: swapping a Guardian Defenders platform's Scatter laser for an Aeldari missile launcher printed the launcher on the Guardian
    // Defender row, so a ten-model squad read as ten missile launchers (GH#89).
    const shares = sharePurchases(unit, item, groups, leader?.name ?? null, known);
    // The row of the model who buys: the promoted one's when the datasheet gives him a sentence, else the leader's.
    const buyersRow = () => groups.find(g => profile.variantActive && g.label === profile.variant?.name) ?? groups.find(g => g.label === builtInChampion?.name);
    const unclaimed = remaining.filter(w => !used.has(w.name));
    if (unclaimed.length > 0 && groups.length > 0) {
      for (const w of unclaimed) {
        const givenTo = groups.filter((_, i) => shares[i].granted.has(weaponKey(w.name)));
        if (givenTo.length) { givenTo.forEach(g => g.weapons.push(w)); continue; }
        const target = championOnlyWeapons.includes(w) ? variantGroup ?? buyersRow() : undefined;
        if (target) { target.weapons.push(w); continue; }
        groups[0].weapons.push(w);
        if (variantGroup && variantSplitFromFirstClause) variantGroup.weapons.push(w);
      }
    }
    // The pass above can only place a weapon that NO clause claimed. A weapon given to one model row but carried as standard kit by ANOTHER is
    // claimed, so it never reached the row that paid for it: the Voidscarred's "Any Voidscarred may swap their Shuriken rifle -> Shuriken pistol and
    // Power sword" grants two weapons that the Shade Runner, Soul Weaver and Way Seeker all carry by default, and the buyer's row lost its rifles and
    // gained nothing (GH#157).
    groups.forEach((grp, i) => {
      const buys = grp === buyersRow();   // a Terminator Sergeant's Chain fist is his, though the squad's sentence or swap list names one too
      const missing = remaining.filter(w => (shares[i].granted.has(weaponKey(w.name)) || (buys && championBought.includes(w))) && !grp.weapons.includes(w));
      // Keep the row in the datasheet's own weapon order rather than "whatever was bought last".
      if (missing.length) grp.weapons = [...grp.weapons, ...missing].sort((a, b) => remaining.indexOf(a) - remaining.indexOf(b));
    });
    // …unless the promoted variant above already took them. On the two bike squads the Armory is
    // reached only by upgrading the Sergeant (`variant_link`), so the purchase belongs to the
    // *Veteran* Sergeant's row; appending the base Sergeant's row too printed the same weapon
    // twice. `variantGroup` is only ever set when that fold ran, so this can never swallow a
    // weapon that has nowhere else to render.
    if (championExtraWeapons.length > 0 && builtInChampion && !variantGroup) {
      // On his own row when the datasheet gives him one; without a count of its own the row read "5x", the whole squad's.
      const his = buyersRow();
      if (his) his.weapons = [...his.weapons, ...championExtraWeapons.filter(w => !his.weapons.includes(w))];
      else groups.push({ label: builtInChampion.name, count: 1, weapons: championExtraWeapons, traitMap: profile.weaponTraitMap });
    }
  } else if (builtInChampion && unit.models[0].max > 1) {
    const championCount = 1;
    const squadCount = Math.max(0, item.size - championCount);

    const champTraitMap = new Map(profile.weaponTraitMap);
    for (const [k, v] of profile.championWeaponTraitMap) {
      champTraitMap.set(k, [...(champTraitMap.get(k) ?? []), ...v]);
    }

    // Anything the Champion alone carries — an added Armory weapon, or a shared one only it bought
    // — means the two loadouts differ and each needs its own row.
    const identical = championExtraWeapons.length === 0 && championBought.length === 0 &&
      remaining.every(w => renderedAbilities(w, profile.weaponTraitMap) === renderedAbilities(w, champTraitMap));

    if (squadCount <= 0) {
      groups = [{ label: null, count: null, weapons: [...remaining, ...championExtraWeapons], traitMap: champTraitMap }];
    } else if (identical) {
      groups = [{ label: null, count: squadCount + championCount, weapons: remaining, traitMap: profile.weaponTraitMap }];
    } else {
      groups = [
        { label: unit.models[0].name, count: squadCount, weapons: squadWeapons, traitMap: profile.weaponTraitMap },
        { label: builtInChampion.name, count: championCount, weapons: [...championWeapons, ...championExtraWeapons], traitMap: champTraitMap },
      ];
    }
  } else {
    // What he bought is on his row below; the squad keeps what it has or took itself.
    groups = [{ label: null, count: null, weapons: championBought.length + championExtraWeapons.length > 0 ? squadWeapons : remaining, traitMap: profile.weaponTraitMap }];
    // The model that bought them: the datasheet's own champion, or the PROMOTED model of a one-row squad (Hernkyn Pioneers' Theyn: "gains access to
    // weapons and gear from the Armory") - his Plasma spear never reached a weapon table, in the builder or the print view (TeCrisis 2026-11-05).
    const his = championBought.length + championExtraWeapons.length > 0 ? [...new Set([...championBought, ...championOnlyWeapons, ...championExtraWeapons])] : [];
    if (his.length > 0 && buyerModel) {
      groups.push({ label: buyerModel.name, count: 1, weapons: his, traitMap: profile.weaponTraitMap });
    }
  }

  // How many of each weapon a row has, when it is not one per model (weaponLedger.ts). Read once the rows are final.
  const shares = sharePurchases(unit, item, groups, leader?.name ?? null, known);
  // What the Armory sold is in the hands of the model who buys; in a squad where anyone may, on the squad's row.
  const buyers = groups.find(g => profile.variantActive && g.label === profile.variant?.name) ?? groups.find(g => !!leader && g.label === leader.name) ?? groups[0];
  const holderOf = (w: Weapon) => (buyers?.weapons.includes(w) ? buyers : groups.find(g => g.weapons.includes(w)));
  for (const [gri, grp] of groups.entries()) {
    const granted = new Map(shares[gri].granted), traded = shares[gri].traded;
    const give = (key: string, n: number) => granted.set(key, (granted.get(key) ?? 0) + n);
    for (const [gi, g] of unit.option_groups.entries()) {
      const ch = item.optionQty?.[gi] ?? {};
      if ((g.choices ?? []).length || !ch['__inline']) continue;
      if (rowsForOption(unit, g, groups, leader?.name ?? null)[0] !== grp) continue;
      // "Can be equipped with an additional Storm bolter for +11 points" — an INLINE option with
      // no choices, so nothing was granting the weapon and only the points moved; the card kept
      // saying one Storm bolter (Discord, MtoTheDonk). 22 datasheets are worded this way and every
      // one of them names a weapon the unit already carries, so the header is a safe signal.
      {
        const header = g.header ?? '';
        // "additionally" counts too: "The Exarch can additionally be equipped with Powerblades" gave all five Warp Spiders Powerblades (Birdy).
        const isExtra = /\b(additional(?:ly)?|second|extra)\b/i.test(header);
        // "One Veteran may be equipped with: +10 points Heavy flamer." (Guard Command Squads, GitHub #284): the weapon is NOT in the
        // base loadout, so the option adds one and the card said "4x Heavy flamer" for the whole squad. Only a weapon the unit does not
        // already carry counts here, and the LONGEST name wins so "Heavy flamer" is not read as the "Flamer" inside it.
        const isEquippedWith = /\b(?:may|can) be equipped with\b/i.test(header) && !/\b(?:all|every|each)\b/i.test(header);   // \"All models ... +5 points each\" is the whole squad
        const carries = (name: string) => loadoutNames(unit.equipped_with, name);
        const extra = (isExtra || isEquippedWith) ? grp.weapons
          .filter(w => {
            const wb = weaponBaseName(w.name);
            return header.toLowerCase().includes(wb.toLowerCase()) && (isExtra || !carries(wb));
          })
          .sort((a, b) => b.name.length - a.name.length)[0] : undefined;
        // "Can be equipped with two Heavy bolters for +27 points" / "may take 2 Volkite calivers for +30 points": ONE tick buys the
        // PAIR, and the card said "1x" (Valkyrie x3, Stormraven x2, HH Krios: TeCrisis). Read the number word in front of the weapon name.
        const copiesIn = (name: string): number => {
          const wb = weaponBaseName(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          // "up to two ... +5 points EACH" is a per-copy count, not a pair.
          const m = [...header.matchAll(new RegExp(`\\b(up\\s+to\\s+)?(two|three|2|3)\\s+${wb}s?\\b`, 'gi'))].find(x => !x[1]);
          return m ? numberOf(m[2]) ?? 1 : 1;
        };
        if (extra) {
          give(weaponKey(extra.name), Number(ch['__inline']) * copiesIn(extra.name));
        } else {
          // "it may take 2 Volkite calivers": not an "equipped with"/"additional" header, so no `extra` above. Only a weapon the unit does
          // not already carry, and only when the header spells a number in front of it, so every other "may take" header is untouched.
          const pair = grp.weapons
            .filter(w => copiesIn(w.name) > 1 && !carries(weaponBaseName(w.name)))
            .sort((a, b) => b.name.length - a.name.length)[0];
          if (pair) {
            give(weaponKey(pair.name), Number(ch['__inline']) * copiesIn(pair.name));
          } else if (g.replaces?.length && /\b(?:swap|replace)\b/i.test(header)) {
            // "The Ordinator-Pilgrym may swap their Voltlock arquebus with a Power sword and Voltlock handgun for +10 points." (TeCrisis): a tick-box
            // swap for SEVERAL weapons. It added eight of each weapon and kept the arquebus, because a swap was only counted from a choice. The
            // weapons after "with" that the model does not already carry are granted, and what `replaces` names is taken away, one per tick.
            const n = Number(ch['__inline']);
            const clause = header.match(/\b(?:swap|replace)\b[\s\S]*?\bwith\b\s+([\s\S]+?)(?:\s+for\s+(?:\+|free)|\.|$)/i)?.[1] ?? '';
            const wanted = new Set(grp.weapons
              .map(w => weaponBaseName(w.name))
              .filter(wb => clause.toLowerCase().includes(wb.toLowerCase()) && !carries(wb)));
            if (wanted.size > 0) {
              for (const w of wanted) give(weaponKey(w), n);
              for (const k of new Set(g.replaces.map(weaponKey))) traded.set(k, (traded.get(k) ?? 0) + n);
            }
          }
        }
      }
    }
    const overrides = new Map<string, number>();
    // How many models this group covers. `grp.count` is null for the single unlabelled group that
    // covers a whole squad (the common shape — one model row, one loadout clause), and the
    // arithmetic below then subtracted the swaps from ONE model instead of from the squad: picking
    // a single Scatter laser on five Windriders left max(0, 1-1) = 0 Twin shuriken catapults and
    // the weapon vanished for everyone (GitHub #90). 93 datasheets could be emptied this way —
    // Ork Boyz lost every Choppa to one Big choppa. Labelled groups always carry a real count, so
    // the fallback is scoped to the unlabelled whole-squad one and cannot inflate a champion's row.
    const groupModels = grp.count ?? (grp.label === null ? Math.max(1, item.size ?? 1) : 1);
    // NOTE: a multi-profile weapon ("Knight melee weapon - Strike"/"- Sweep") keeps the SAME real
    // quantity on each of its mode rows here — the data stays truthful. Not repeating that number
    // visually is a rendering concern and is handled once in the weapon tables, which skip the
    // count on a row whose weapon matches the previous row.
    for (const w of grp.weapons) {
      const key = weaponKey(w.name), bought = grp === holderOf(w) ? profile.boughtWeapons.get(w.name) ?? 0 : 0;
      // The Armory spells it in its own way beside the datasheet's row ("Astartes chainsword" / "Astartes Chainsword"): this row is the bought copies.
      if (bought && !datasheetNames.has(w.name) && grp.weapons.some(x => x !== w && datasheetNames.has(x.name) && weaponKey(x.name) === key)) { overrides.set(w.name, bought); continue; }
      const starts = startsWith(unit, grp, w.name), given = granted.get(key) ?? 0, gone = traded.get(key) ?? 0;
      // What the row's models start with ("2 Dread klaws" is two each), plus what the options gave and the Armory sold, minus what was traded away. A
      // weapon that is there for another reason (a Trait, a Mark) has the number of its row; so does a swap's when nobody is known to start with it.
      if (starts === 0 && !given && !bought) { if (gone) overrides.set(w.name, Math.max(0, groupModels - gone)); continue; }
      if (starts > 1 || given || bought || gone) overrides.set(w.name, Math.max(0, groupModels * starts + given + bought - gone));
    }
    // One weapon, one quantity. A multi-profile weapon is stored as one entry per firing
    // mode, and only the mode whose name happened to match the option choice got an
    // override -- the rest fell through to the group's model count. Reported from a printed
    // Space Marines sheet: one marine buys a plasma gun and the card reads "1x Plasma gun
    // (Standard)" and "4x Plasma gun (Overheating)". Give every sibling profile the count
    // its weapon actually has.
    for (const w of grp.weapons) {
      if (overrides.has(w.name)) continue;
      const base = weaponBaseName(w.name);
      const sibling = grp.weapons.find(x => x.name !== w.name
        && weaponBaseName(x.name) === base && overrides.has(x.name));
      if (sibling) overrides.set(w.name, overrides.get(sibling.name)!);
    }
    if (overrides.size > 0) grp.countOverrides = overrides;
  }

  // Henchman Warband: a heterogeneous 0-N-of-17 specialist squad. Its equipped_with uses a
  // format the clause regex above doesn't recognise ("SpecialistA/SpecialistB: Weapon.", no
  // "is equipped with"), so every specialist's weapon landed in ONE undifferentiated group
  // regardless of whether that specialist was actually taken — a Warband with only an Acolyte
  // and an Exorcist still showed the Jokaero's digital weapons, the Ranger's long rifle, the
  // Arco-flagellant's flail, everything (Discord, rem/Dominic: "this section here should only
  // show the upgrade that was actually taken, if any"). Parsed here from the same equipped_with
  // string rather than hardcoded, so a future .ods update that adds/renames a specialist still
  // resolves correctly, instead of silently going stale.
  if (unit.name === 'Henchman Warband') {
    const presentSpecialists = new Set(
      unit.models.filter(m => (item.modelSizes?.[m.name] ?? 0) > 0).map(m => m.name));
    const weaponOwners = new Map<string, string[]>(); // baseName(weapon) -> specialist names
    for (const m of unit.equipped_with.matchAll(/([A-Za-z][A-Za-z '-]*(?:\/[A-Za-z][A-Za-z '-]*)*)\s*:\s*([^.]+)\./g)) {
      const owners = m[1].split('/').map(s => s.trim());
      for (const wName of m[2].split(',').map(s => s.trim())) {
        // Keyed lower-case: the sheet spells a weapon one way in equipped_with ("Jokaero digital weapons") and another in the
        // profile table ("Jokaero Digital Weapons - Beams"); a missed match counts the weapon for the whole warband.
        const ownerKey = wName.toLowerCase();
        weaponOwners.set(ownerKey, [...(weaponOwners.get(ownerKey) ?? []), ...owners]);
      }
    }
    // The Servitor's swap group grants "Shock charger" automatically alongside whichever of its
    // 3 heavy-weapon choices is bought ("swap their Paired shock chargers for a Shock charger
    // AND one of the following") — "Shock charger" itself isn't one of the group's `choices`, so
    // nothing tied it to the purchase and it showed even with the swap never taken (same "only
    // show what was actually taken" gap, one weapon over).
    const servitorSwapGi = unit.option_groups.findIndex(g => (g.header ?? '').includes('Shock charger'));
    const servitorSwapBought = servitorSwapGi >= 0 &&
      Object.values(item.optionQty?.[servitorSwapGi] ?? {}).some(q => Number(q) > 0);
    for (const grp of groups) {
      grp.weapons = grp.weapons.filter(w => {
        if (baseName(w.name) === 'Shock charger') return servitorSwapBought;
        const owners = weaponOwners.get(baseName(w.name).toLowerCase());
        // Not named in equipped_with at all: an option-group-bought weapon (the Servitor's Heavy
        // bolter/Multi-melta/Plasma cannon swap, the Missionary's Eviscerator) already gated by
        // its own purchase quantity — leave it alone.
        if (!owners) return true;
        return owners.some(o => presentSpecialists.has(o));
      });
      // How many models carry each weapon. The group's count is the whole warband (8 specialists read "8x Las pistol",
      // "8x Power sword"), but a weapon belongs to the specialists that start with it, and a weapon bought through an option
      // belongs to as many models as bought it (DemonGyro, Discord 2026-12-06: "Mixed unit for Henchmen shows full unit number
      // for weapons instead of expected number"). Counts the existing swap logic already set are left alone.
      const ov = grp.countOverrides ?? new Map<string, number>();
      const qtyOf = (gi: number) => Object.values(item.optionQty?.[gi] ?? {}).reduce((s: number, q) => s + Number(q ?? 0), 0);
      for (const w of grp.weapons) {
        const bn = baseName(w.name);
        // Swapped away: "Any Servitor may swap their Paired shock chargers ..." takes one pair off per swap.
        const swappedAway = unit.option_groups.reduce((s, g, gi) => s + ((g.replaces ?? []).some(r => r.toLowerCase() === bn.toLowerCase()) ? qtyOf(gi) : 0), 0);
        if (bn === 'Shock charger') { ov.set(w.name, servitorSwapGi >= 0 ? qtyOf(servitorSwapGi) : 0); continue; }
        const owners = weaponOwners.get(bn.toLowerCase());
        if (owners) { ov.set(w.name, Math.max(0, [...new Set(owners)].reduce((s, o) => s + (item.modelSizes?.[o] ?? 0), 0) - swappedAway)); continue; }
        let bought = 0;
        unit.option_groups.forEach((g, gi) => {
          const q = item.optionQty?.[gi] ?? {};
          g.choices.forEach((c, ci) => { if (weaponBaseName(c.name).toLowerCase() === weaponBaseName(w.name).toLowerCase()) bought += Number(q[ci] ?? 0); });
          if (!g.choices.length && new RegExp('\\b' + weaponBaseName(w.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(g.header)) bought += Number(q.__inline ?? 0);
        });
        if (bought > 0) ov.set(w.name, bought);
      }
      if (ov.size > 0) grp.countOverrides = ov;
    }
  }

  // Drop groups with nothing to show (e.g. Chaos Ogryn before any are bought) — a group that
  // exists in the data but has no weapons yet shouldn't force the others into labeled tables.
  const nonEmpty = groups.filter(g => g.weapons.length > 0);
  const only = nonEmpty[0];
  let rows: WeaponGroup[] = nonEmpty.length > 1 ? nonEmpty
    : [{ label: null, count: only?.count ?? null, weapons: only?.weapons ?? [], traitMap: only?.traitMap ?? profile.weaponTraitMap, countOverrides: only?.countOverrides }];
  // In this order: what is bought and chosen first, then the rule that reads the finished Strength, then the Legion of the Damned's own.
  rows = applyWeaponBoosts(profile.weaponBoosts, rows);
  rows = applyChosenWeaponStatBoosts(unit, item, profile, rows);
  rows = applyExarchAllWeaponsRangeBoost(unit, item, rows);
  rows = applyBiomorphRangeBoosts(unit, item, rows);
  rows = applyTraitRangeBoost(profile.traitRangeDelta, profile.traitRangeByName, rows);
  rows = applyDaBoomaBoost(unit, item, rows);
  rows = applyStrengthSevenAT(strength, rows);
  return applyFlamingVengeance(item, rows);
}
