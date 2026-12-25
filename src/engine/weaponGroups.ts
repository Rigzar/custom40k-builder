/**
 * The weapon table of a unit: one row per weapon, with how many models carry it and what changes its profile.
 * Split out of resolver.ts without changing a line of logic.
 */
import type { Unit, Weapon } from '../types/data';
import type { RosterEntry } from '../types/army';
import { getActiveVariant, getPromotedModel } from './points';
import { weaponCopiesPerModel } from './equipMods';
import { mergeWeaponAbilities } from './abilityMerge';
import { weaponBaseName, traitsFor } from '../utils/weaponName';
import { championHasArmoryAccess } from '../data/armoryAccess';
import type { WeaponGroup, ResolvedProfile } from './resolvedProfile';
import { ownerModels } from './swapPool';
import { loadoutNames } from './loadoutText';
import { getBuiltInChampion, splitLoadoutClause, resolveClauseItems, loadoutClauseFor } from './loadout';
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

export function computeWeaponGroups(unit: Unit, item: RosterEntry, profile: ResolvedProfile): WeaponGroup[] {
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

  const grantedSet = new Set(profile.armoryGrantedWeapons);
  // "The entire squad may receive one of the following upgrades PER MODEL" (Penal Legion Squad, GH#336): a single pick that every model of
  // the unit carries. It is not an Armory purchase and not one copy: the squad's row printed "1x" and the champion's "2x" (his own copy
  // plus the "bought" one). The weapons such a pick grants are on every model, once each.
  const squadWideGrants = new Set<string>();
  for (const [gi, g] of unit.option_groups.entries()) {
    if (!g.per_model || g.constraint?.type !== 'one' || g.replaces?.length || g.applies_to_model) continue;
    for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
      if (ci === '__inline' || !qty) continue;
      for (const gw of [...(g.effect?.grants_weapons ?? []), ...(g.choices[parseInt(ci)]?.effect?.grants_weapons ?? [])]) squadWideGrants.add(weaponBaseName(gw).toLowerCase());
    }
  }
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

  // Weapons the SQUAD bought through its own option groups ("two Plague Marines may swap their
  // Bolters") — never the Champion's. Computed before the groups are built because it decides both
  // what the Champion's row may show and, mirrored just below, what the squad's row may show.
  const squadOnlyGrantedNames = new Set<string>();
  if (builtInChampion) {
    // The Champion's own name ("Veteran Sergeant" -> "sergeant"): a group that does not name him and is not for one named model is the squad's, whether it
    // swaps a weapon or ADDS one ("Up to three Veterans may be equipped with a Special weapon" - his row printed the squad's Flamers, Birdy 2026-11-05).
    const champWord = (builtInChampion.name ?? '').toLowerCase().split(/s+/).pop() ?? '';
    for (const [gi, g] of unit.option_groups.entries()) {
      if (ownerModels(unit, g)) continue;
      if (!g.replaces?.length && (!champWord || String(g.header).toLowerCase().includes(champWord))) continue;
      for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean);
        for (const part of (parts.length > 1 ? parts : [choice.name])) {
          // …unless the group HANDS THAT WEAPON BACK, in which case it is not something the squad
          // bought at all — it is kit both rows already carry. The Terminator Squad's "swap their
          // Storm bolters -> Storm bolter and Cyclone missile launcher" marked the Storm bolter
          // squad-only, and the Sergeant's row lost the one his own loadout clause gives him: he
          // rendered holding a Power sword and nothing else (GH#143).
          if ((g.replaces ?? []).some(r => r.toLowerCase() === part.trim().toLowerCase())) continue;
          squadOnlyGrantedNames.add(part);
        }
      }
    }
  }

  // The mirror image: a weapon the Champion bought from the Armory that the squad did NOT buy.
  // These are shared rows — the weapon is on the datasheet too (the Plague Marines' Plasma gun is
  // both a squad swap and a Nurgle armoury item), so they are not in `championExtraWeapons` and,
  // left alone, the Champion's purchase silently vanished into the squad's line and the Champion
  // got no row of its own at all.
  const championBought = builtInChampion
    ? remaining.filter(w => grantedSet.has(w.name) && datasheetNames.has(w.name))
    : [];
  // Of those, the ones the squad never bought for itself belong to the Champion alone and must be
  // kept off the squad's row.
  // A weapon the whole squad already carries by default (the Intercessors' Heavy bolt pistol) is not the Champion's alone just because he bought another copy:
  // it stays on the squad's row too (Birdy 2026-11-05: "if I give a sgt a bolt pistol from the armory, the squad has none").
  const inDefaultLoadout = (name: string) => weaponCopiesPerModel(unit.equipped_with ?? '', weaponBaseName(name)) > 0;
  const championOnlyWeapons = championBought.filter(w => !squadOnlyGrantedNames.has(weaponBaseName(w.name)) && !inDefaultLoadout(w.name));
  const squadWeapons = remaining.filter(w => !championOnlyWeapons.includes(w));
  // AND THE MIRROR OF THAT, which was missing: a weapon the SQUAD bought through one of its own
  // option groups belongs to the squad's row only. The Champion's row was built from the whole
  // `remaining` list, so a Tactical Squad where one marine swapped his Boltgun for a Plasma gun
  // printed that Plasma gun on the Sergeant's row too, and the player was told he had a weapon
  // he never bought (Discord, 2026-09-10). Anything the Champion genuinely bought for itself is
  // in `championBought` and stays.
  const squadOnlyWeapons = remaining.filter(w =>
    squadOnlyGrantedNames.has(weaponBaseName(w.name)) && !championBought.includes(w));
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
  // T'au Drone Swarm (sheet 1.11) writes its loadouts in the plural: "Gun Drones are equipped with: Twin pulse carbine." and
  // "Shield Drones, Stealth Drones and Warscaper Drones are equipped with: -.". Read as "Every Gun Drone is equipped with:" when
  // each subject is a model row of the unit; clauses that equip nothing ("-") are dropped.
  const equippedForClauses = unit.equipped_with.replace(
    /([A-Z][^.:]*?) are equipped with:\s*([^.]+)\./g,
    (whole: string, subj: string, items: string) => {
      if (items.trim() === '-') return '';
      const rows = subj.split(/,\s*|\s+and\s+/).map(x => x.trim().replace(/s$/i, ''));
      // Only for drones: the other plural sheets (Kroot Carnivores, Farstalkers, Custodes) have always been read as one loadout.
      const named = rows.filter(r => / Drone$/i.test(r) && unit.models.some(m => m.name.toLowerCase() === r.toLowerCase()));
      return named.length === rows.length ? named.map(r => `Every ${r} is equipped with: ${items}.`).join(' ') : whole;
    });
  const clauses = [...equippedForClauses.matchAll(
    /(?:Every|Each|The|An?) ([^.]+?) is (?:a single character model and |a single model and |a single model |a single character and |a character model and |a character and |)equipped with:(?!\s*-\s*$)\s*([^.]+)(?:\.|$)/g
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
      const names = resolveClauseItems(c[2], unit.weapons).map(baseName);
      // Also matched against the PARENTHESISED spelling: production writes multi-profile rows as
      // "Demiklaives (dual blades)" while the clause names the parent ("Demiklaives"), so on a
      // multi-clause datasheet the group came out empty and was dropped — the Dark Eldar Klaivex's
      // only weapon never appeared at all.
      const bareWeaponName = (n: string) => baseName(n).replace(/\s*\([^)]*\)\s*$/, '').trim();
      const gWeapons = remaining.filter(w =>
        names.includes(baseName(w.name)) || names.includes(bareWeaponName(w.name)));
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
      // A model row can be named after an option CHOICE with no `variant_link` behind it: since the
      // 2026-10-03 unit update every Cryptek specialisation has its own row in `variant_models`, but
      // only the Dynasty Scion links to it. `profile.variantActive` is then false for the other seven,
      // so their loadout clause ("A Chronomancer is equipped with: Aeonstave.") was read as a
      // promotion not taken and the weapon went with it — a Cryptek showed NO weapon at all, bought
      // specialisation or not (GH#204). A choice the player actually took counts as taking it.
      const chosenChoice = unit.option_groups.some((g, gi) => g.choices.some((c, ci) =>
        (item.optionQty?.[gi]?.[ci] ?? 0) > 0 && eq(c.name, label)));
      const variantByLink = profile.variantActive && eq(profile.variant?.name ?? '', label);
      const variantTaken = isVariantLabel && (variantByLink || chosenChoice);
      // How many were promoted — 1 everywhere except the two Ork squads that read "Up to three …
      // may be upgraded to Spannas" (author, 2026-08-16: "up to three per unit").
      const variantCount = variantTaken ? (variantByLink ? (getActiveVariant(item, unit)?.count ?? 1) : 1) : 0;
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
          groups.push(variantGroup);
        }
      }
    }
    // A weapon named in no loadout clause is normally squad-wide kit and belongs on the first
    // group. But one that can ONLY arrive through an option group scoped with `applies_to_model`
    // belongs to THAT model's group: swapping a Guardian Defenders platform's Scatter laser for an
    // Aeldari missile launcher printed the launcher on the Guardian Defender row, so a ten-model
    // squad read as ten missile launchers (GH#89).
    // Multi-profile weapons come in two spellings — "Missile launcher - Krak" and "Bolt rifle
    // (Bolt ammo)" — and the choice that grants them may name one mode or none. Strip both suffixes.
    const bareWeapon = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const ownerOfWeapon = new Map<string, string>();
    for (const g of unit.option_groups) {
      const owner = ownerModels(unit, g)?.[0];
      if (!owner) continue;
      for (const c of g.choices ?? []) {
        for (const part of c.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean)) {
          ownerOfWeapon.set(bareWeapon(part), owner);
        }
      }
    }
    const unclaimed = remaining.filter(w => !used.has(w.name));
    if (unclaimed.length > 0 && groups.length > 0) {
      for (const w of unclaimed) {
        const owner = ownerOfWeapon.get(bareWeapon(w.name));
        const target = owner ? groups.find(g => g.label === owner) : undefined;
        if (target) { target.weapons.push(w); continue; }
        groups[0].weapons.push(w);
        if (variantGroup && variantSplitFromFirstClause) variantGroup.weapons.push(w);
      }
    }
    // The pass above can only place a weapon that NO clause claimed. A weapon bought by one model
    // row but carried as standard kit by ANOTHER is claimed, so it never reached the row that
    // actually paid for it: the Voidscarred's "Any Voidscarred may swap their Shuriken rifle ->
    // Shuriken pistol and Power sword" grants two weapons that the Shade Runner, Soul Weaver and
    // Way Seeker all carry by default, and the buyer's row lost its rifles and gained nothing
    // (GH#157 — "the Shuriken Rifle is removed, but the additional weapons are not added").
    // Scoped to groups that say who they apply to, so a squad-wide swap is untouched, and matched
    // against the row's model SPAN as well as its label, because the clause covering the
    // Voidscarred is written "Every Voidscarred and Felarch is equipped with:".
    for (const [gi, g] of unit.option_groups.entries()) {
      const targets = ownerModels(unit, g);
      if (!targets) continue;
      const target = groups.find(gr => gr.models
        ? gr.models.some(mn => targets.includes(mn))
        : targets.includes(gr.label as string));
      if (!target) continue;
      for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean);
        for (const part of (parts.length > 1 ? [choice.name, ...parts] : [choice.name])) {
          // "2 Avenger shuriken catapults" names the weapon behind a count word and a plural: the Dire Avenger Exarch's
          // swap handed its row nothing for that choice, only the plain "Avenger shuriken catapult" one worked.
          const bareChoice = part.toLowerCase().replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/, '').replace(/s$/, '');
          // every firing mode of it: a Dark Reaper Exarch's Aeldari missile launcher has Sunburst AND Starshot
          for (const w of remaining.filter(x => bareWeapon(x.name) === bareWeapon(part) || bareWeapon(x.name).replace(/s$/, '') === bareChoice)) {
            if (!target.weapons.some(x => x.name === w.name)) target.weapons.push(w);
          }
        }
      }
      // Keep the row in the datasheet's own weapon order rather than "whatever was bought last".
      target.weapons.sort((a, b) => remaining.indexOf(a) - remaining.indexOf(b));
    }
    // …unless the promoted variant above already took them. On the two bike squads the Armory is
    // reached only by upgrading the Sergeant (`variant_link`), so the purchase belongs to the
    // *Veteran* Sergeant's row; appending the base Sergeant's row too printed the same weapon
    // twice. `variantGroup` is only ever set when that fold ran, so this can never swallow a
    // weapon that has nowhere else to render.
    if (championExtraWeapons.length > 0 && builtInChampion && !variantGroup) {
      groups.push({ label: builtInChampion.name, count: null, weapons: championExtraWeapons, traitMap: profile.weaponTraitMap });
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
    groups = [{ label: null, count: null, weapons: remaining, traitMap: profile.weaponTraitMap }];
    // The model that bought them: the datasheet's own champion, or the PROMOTED model of a one-row squad (Hernkyn Pioneers' Theyn: "gains access to
    // weapons and gear from the Armory") - his Plasma spear never reached a weapon table, in the builder or the print view (TeCrisis 2026-11-05).
    // A unit with no champion row (Chosen) where ONE model buys a bike: the Combi-bolter it brings belongs to that model, not to
    // all five (GH#269). Each purchase is one copy for one model, so the weapon's count is the number of purchases - unless the
    // item is priced for every model of the unit (`scaling`), which does give it to all of them.
    if (!builtInChampion && !variantArmoryActive && (item.size ?? 1) > 1) {
      const everyModel = new Set<string>();
      if (item.armory.some(sel => sel.scaling)) groups[0].weapons.forEach(w => everyModel.add(w.name));   // priced for every model: they all carry it
      const ov = new Map<string, number>();
      for (const w of groups[0].weapons) {
        if (everyModel.has(w.name) || (unit.equipped_with ?? '').toLowerCase().includes(weaponBaseName(w.name).toLowerCase())) continue;
        const bought = profile.armoryGrantedWeapons.filter(n => n === w.name).length;
        if (bought > 0) ov.set(w.name, Math.min(bought, item.size));
      }
      if (ov.size > 0) groups[0].countOverrides = ov;
    }
    const buyer = builtInChampion ?? (variantArmoryActive ? profile.variant : null);
    if (championExtraWeapons.length > 0 && buyer) {
      groups.push({ label: buyer.name, count: builtInChampion ? null : 1, weapons: championExtraWeapons, traitMap: profile.weaponTraitMap });
    }
  }

  // The Champion's own copy of a default weapon plus the ones he bought: "2x Heavy bolt pistol" on his row, the squad's row untouched.
  if (builtInChampion) {
    const cg = groups.find(g => g.label === builtInChampion.name);
    if (cg) for (const w of championBought.filter(x => inDefaultLoadout(x.name) && !squadWideGrants.has(weaponBaseName(x.name).toLowerCase()))) {
      const bought = profile.armoryGrantedWeapons.filter(n => n === w.name).length || 1;
      if (!cg.countOverrides) cg.countOverrides = new Map();
      cg.countOverrides.set(w.name, weaponCopiesPerModel(unit.equipped_with ?? '', weaponBaseName(w.name)) + bought);
    }
  }

  // Per-weapon count overrides: when independent option groups let only a SUBSET of a group's
  // models take a swap (e.g. Traitor Guard's "every model's Lasgun -> Chainsword & Laspistol"
  // and its separate "per 10 models, one Lasgun -> Flamer/Melter/Plasma gun"), the group's flat
  // `count` is wrong for both the base weapon (should shrink) and the swapped-in weapon (should
  // be its own qty, not the whole group). Sum qty per replaced weapon across ALL groups that
  // target it (each model decides independently, so qtys from different groups add up), and
  // give each swapped-in choice's weapon(s) their own qty.
  // Swapped-in weapons from a group with no explicit `applies_to_model` belong to the squad's
  // base model(s) only — e.g. "two Plague Marines may swap their Bolters" never means the Plague
  // Champion. When the Champion gets its own display row (its Armory gear differs from the
  // squad's), that row must not show the squad-only swapped weapon at all (it didn't buy it),
  // and the override below must not apply to it either (or the purchased qty shows doubled —
  // once correctly on the squad row, once spuriously on the Champion's).
  if (builtInChampion) {
    if (squadOnlyGrantedNames.size > 0) {
      for (const grp of groups) {
        if (grp.label === builtInChampion.name) {
          grp.weapons = grp.weapons.filter(w => !squadOnlyGrantedNames.has(baseName(w.name)) || grantedSet.has(w.name));
        }
      }
    }
  }

  for (const grp of groups) {
    // NOTE: do not require `grp.label` here — the common case where the squad's built-in
    // Champion has identical gear to the rest (no Armory purchases yet) merges everyone into
    // ONE group with `label: null` (see the `identical` branch above). That merged group's
    // `count` is still a real number (squad + Champion), so per-weapon swap quantities must
    // still be computed for it — skipping on `!grp.label` silently dropped every partial-squad
    // weapon swap's count override whenever the Champion's gear happened to match the squad's.
    // A null count means "single model" (most vehicles/characters). Those still need per-weapon
    // counts in two cases: the datasheet hands the model MORE THAN ONE copy of a weapon ("equipped
    // with: 2 Power scourges"), or the player bought the same option weapon twice through separate
    // groups (Defiler: Reaper autocannon in BOTH "replace one Power scourge" and "replace the other
    // Power scourge" — that is 2 Reaper autocannons and must read "2x").
    // Both tests deliberately look at the UNIT's declared loadout and the player's selections, not
    // at `grp.weapons`: once both scourges are swapped away the multi-copy weapon is gone from the
    // filtered list, and testing that list skipped the whole block and dropped every count.
    const unitHasMultiCopyWeapon = unit.weapons
      .some(w => weaponCopiesPerModel(unit.equipped_with, baseName(w.name)) > 1);
    const hasAnyOptionSelection = Object.keys(item.optionQty ?? {}).length > 0;
    // An Armory-only weapon (no squad option-group swap behind it, e.g. Chosen buying a plain
    // Boltgun) never sets hasAnyOptionSelection — its quantity comes from item.armory, not
    // item.optionQty. Skipping the loop here skipped the armory-purchase-count branch below too,
    // so buying the SAME weapon for 2+ different models silently rendered as an unprefixed single
    // row no matter how many were bought (Discord, Rigzar: "no puedo elegir el mismo item para
    // cada miembro... en los Chosen"). Scoped narrowly to groups that actually contain such a
    // weapon so untouched groups keep taking the fast path.
    const hasArmoryGrantedWeapon = grp.weapons.some(w => grantedSet.has(w.name) && !datasheetNames.has(w.name));
    if (grp.count == null && !unitHasMultiCopyWeapon && !hasAnyOptionSelection && !hasArmoryGrantedWeapon) continue;
    const replacedQty = new Map<string, number>();
    const grantedQty  = new Map<string, number>();
    // Copies a swap HANDS BACK: "swap their Storm bolters -> Storm bolter and Cyclone missile
    // launcher" takes one and returns one, so the model's Storm bolter count is unchanged and the
    // squad's four must not read three (GH#143). Kept separate from `replacedQty` because a
    // multi-copy swap can take two and return one ("swap BOTH Penitent flails -> Penitent
    // buzz-blade and Penitent flail" is a net loss of one), which a plain "skip it" cannot express.
    const returnedQty = new Map<string, number>();
    for (const [gi, g] of unit.option_groups.entries()) {
      // Process BOTH swap groups (`replaces`) and add-only weapon-grant groups. Add-only groups
      // (e.g. IG "Another Guardsman may be equipped with a Special weapon: Flamer") were skipped,
      // so the granted weapon fell back to the squad's model count and printed "10x Flamer"
      // instead of the quantity actually bought.
      const owners = ownerModels(unit, g);
      // The Exarch's swap bought before the Exarch: there is no row for it, so the purchase stays on the squad's row as one copy.
      const ownerMissing = !!owners && !g.applies_to_model && !groups.some(x => owners.includes(x.label as string));
      const targets = ownerMissing ? null : owners;
      if (targets) {
        // `grp.models` is only set for a clause spanning several model rows (3 datasheets), so
        // every other group keeps matching on the label exactly as before.
        const covers = grp.models
          ? targets.some(t => grp.models!.includes(t))
          : targets.includes(grp.label as string);
        if (!covers) continue;
      } else if (builtInChampion && grp.label === builtInChampion.name) {
        continue;
      } else {
        // A swap that belongs to a PROMOTED model and says so only in its header ("The Klaivex
        // replaces its Klaive with Demiklaives") must not be subtracted from the base squad's row:
        // promoting one Incubus left the other four showing three Klaives instead of four. Scoped
        // here rather than by setting `applies_to_model` in the data, because that field also
        // drives which weapons are VISIBLE and using it hid the squad's Klaives entirely.
        const header = (g.header ?? '').toLowerCase();
        const headerVariant = (unit.variant_models ?? [])
          .find(v => header.includes(v.name.toLowerCase()));
        if (headerVariant && (grp.label ?? '').toLowerCase() !== headerVariant.name.toLowerCase()) continue;
        // Same reasoning one level down: a swap whose header names a MODEL ROW ("For every 5
        // models, two Terminators may swap their Storm bolters") must not be subtracted from the
        // OTHER rows. The Terminator Sergeant carries a Storm bolter too, so buying the squad's
        // Cyclone launcher took his away and his row rendered with a Power sword and nothing else
        // (GH#143). Only applies once the loadout clauses have actually split the unit into
        // labelled rows — a single merged row is the whole unit and must keep subtracting.
        // The LONGEST matching row name wins, so "Terminators" cannot be read as the Sergeant's
        // row and vice versa; plurals are matched because the sheets write "two Terminators".
        else if (grp.label) {
          const named = unit.models
            .map(mm => mm.name)
            .filter(n => new RegExp('(^|[^a-z])' + n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?([^a-z]|$)').test(header))
            .sort((a, b) => b.length - a.length)[0];
          // Only when that model actually HAS a row of its own to be counted on. An Engineseer's
          // "Up to 2 Servitors may be equipped with: Power fist" has no Servitor row when the
          // player bought no Servitors, and the purchase then has nowhere else to land — skipping
          // it there just dropped the count and printed a bare "Power fist".
          const namedHasRow = !!named && groups.some(x => (x.label ?? '').toLowerCase() === named.toLowerCase()
            || (x.models ?? []).some(mn => mn.toLowerCase() === named.toLowerCase()));
          if (named && namedHasRow && named.toLowerCase() !== grp.label.toLowerCase()
              && !(grp.models ?? []).some(mn => mn.toLowerCase() === named.toLowerCase())) continue;
        }
      }
      const ch = item.optionQty?.[gi] ?? {};
      let groupQty = 0;
      for (const [ci, qty] of Object.entries(ch)) {
        if (ci === '__inline' || !qty) continue;
        const n = Number(qty);
        groupQty += n;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        // "with" too: "Redemptor fist with Storm bolter" grants both weapons; a Redemptor taking it on both arms counted one fist (Unwise).
        const parts = choice.name.split(/\s*(?:&|\band\b|\bwith\b)\s*/i).filter(Boolean);
        // The FULL choice name must also be a candidate, same as the optionalWeapons visibility
        // pass above (see its own comment) — a weapon whose OWN name contains "and" ("Lash whip
        // and bonesword", "Shardnet and impaler") gets wrongly split into two non-existent halves
        // ("Lash whip", "bonesword"), neither of which matches any real weapon row, so this loop
        // never recorded a granted quantity for it at all. The weapon still SHOWED (the visibility
        // pass already tries the full name), it just never got counted — a Hive Tyrant swapping
        // BOTH Monstrous scything talons for Lash whip and bonesword showed the weapon once with
        // no "2x", as if only one swap had happened (GitHub #107). A genuine combo choice
        // ("Chainsword & Laspistol") has no single weapon row matching its own full name, so
        // adding it as an extra candidate here is a harmless no-op for that case.
        for (const part of (parts.length > 1 ? [choice.name, ...parts] : [choice.name])) {
          // The other half of the net-keep above: a bundle choice that hands back a weapon its own
          // group replaces ("Storm bolter and Cyclone missile launcher" vs `replaces: [Storm
          // bolter]`) leaves the model's count UNCHANGED. Counting it as granted made the squad's
          // four Storm bolters read "1x" instead (GH#143). Skipped on both sides so the weapon
          // falls through with no override at all and keeps the row's own model count.
          // Normalised the same way `returnedQty` above normalises, so "2 Shield breaker missiles"
          // is recognised as the group's own "Shield breaker missile" coming back. Comparing the
          // raw strings let the Knight Castellan's swap count its returned missiles twice — once
          // as returned and once as granted — and its four became seven.
          if (parts.length > 1) {
            const pb = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').replace(/s$/, '').trim().toLowerCase();
            if ((g.replaces ?? []).some(r => r.replace(/s$/, '').toLowerCase() === pb)) continue;
          }
          // A choice can print its OWN multiplier in the name ("2 Heavy flamers", "4 Heavy
          // bolters", "2 Lascannons and 2 Twin heavy bolter" split into two parts above) when one
          // purchase grants several copies at once — the common "sponson"/multi-gun-bank shape
          // across ~40 datasheets in nearly every faction (GitHub #105: a Predator's "2 Heavy
          // flamers" sponson option showed only "1x Heavy flamer"). Strip that leading count the
          // same way visibility-matching already does elsewhere in this file (`wkey`), so the
          // weapon itself was never hidden — but nothing re-applied the count as a multiplier on
          // the granted quantity, so it always landed at the group's plain model count (1, for a
          // single-model vehicle) instead of model count × the choice's own multiplier.
          const countMatch = part.match(/^(?:(\d+)|(two|three|four|five|six))\s+/i);
          const wordCounts: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
          const partCopies = countMatch ? (countMatch[1] ? parseInt(countMatch[1], 10) : wordCounts[countMatch[2].toLowerCase()]) : 1;
          const partBare = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').replace(/s$/, '').trim().toLowerCase();
          // The choice can carry the profile mode in its name ("Scorpion claw - Melee"); the weapon is then listed as "Scorpion claw - Melee"
          // and "Scorpion claw - Shooting", whose base name is the same. Without this the grant matched nothing and the Exarch's claw counted for the whole squad.
          // Only for a weapon the unit does NOT already carry: when it does (the Shining Spears' Exarch swaps his sabre for a Laser lance,
          // and every Spear has one) the squad's own count already includes it and adding the grant would count it twice.
          const partBase0 = baseName(partBare).toLowerCase();
          const partBase = (unit.equipped_with ?? '').toLowerCase().includes(partBase0) ? partBare : partBase0;
          // Match the choice against the weapon with BOTH multi-profile spellings stripped —
          // " - Krak" and "(Bolt ammo)". Comparing only the former meant an ammo-profile weapon
          // never registered a granted quantity and fell back to the model count (GH#89).
          const matched = grp.weapons.find(w => {
            const wb = baseName(w.name);
            const wbStripped = wb.replace(/\s*\([^)]*\)\s*$/, '').trim();
            // `partBare` has its plural stripped, so a weapon the sheet writes IN the plural ("Hellstrike missiles", "Tactical bombs")
            // has to lose its own "s" too, or "two Hellstrike missiles" granted nothing and the row printed a single missile (Vulture).
            const wl = wb.toLowerCase().replace(/s$/, ''), wsl = wbStripped.toLowerCase().replace(/s$/, '');
            return wb === part || wbStripped === part
              || wb.toLowerCase() === partBare || wbStripped.toLowerCase() === partBare || wl === partBare || wsl === partBare
              || (partBase !== partBare && (wb.toLowerCase() === partBase || wl === partBase));
          });
          if (matched && !(ownerMissing && loadoutNames(unit.equipped_with, baseName(matched.name)))) {
            const key = baseName(matched.name);
            grantedQty.set(key, (grantedQty.get(key) ?? 0) + n * partCopies);
          }
        }
      }
      // "Can be equipped with an additional Storm bolter for +11 points" — an INLINE option with
      // no choices, so nothing was granting the weapon and only the points moved; the card kept
      // saying one Storm bolter (Discord, MtoTheDonk). 22 datasheets are worded this way and every
      // one of them names a weapon the unit already carries, so the header is a safe signal.
      if ((g.choices ?? []).length === 0 && ch['__inline']) {
        const header = g.header ?? '';
        // "additionally" counts too: "The Exarch can additionally be equipped with Powerblades" gave all five Warp Spiders Powerblades (Birdy).
        const isExtra = /\b(additional(?:ly)?|second|extra)\b/i.test(header);
        // "One Veteran may be equipped with: +10 points Heavy flamer." (Guard Command Squads, GitHub #284): the weapon is NOT in the
        // base loadout, so the option adds one and the card said "4x Heavy flamer" for the whole squad. Only a weapon the unit does not
        // already carry counts here, and the LONGEST name wins so "Heavy flamer" is not read as the "Flamer" inside it.
        const isEquippedWith = /\b(?:may|can) be equipped with\b/i.test(header) && !/\b(?:all|every|each)\b/i.test(header);   // \"All models ... +5 points each\" is the whole squad
        const carries = (name: string) => (unit.equipped_with ?? '').toLowerCase().includes(name.toLowerCase());
        const extra = (isExtra || isEquippedWith) ? grp.weapons
          .filter(w => {
            const wb = baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim();
            return header.toLowerCase().includes(wb.toLowerCase()) && (isExtra || !carries(wb));
          })
          .sort((a, b) => b.name.length - a.name.length)[0] : undefined;
        // "Can be equipped with two Heavy bolters for +27 points" / "may take 2 Volkite calivers for +30 points": ONE tick buys the
        // PAIR, and the card said "1x" (Valkyrie x3, Stormraven x2, HH Krios: TeCrisis). Read the number word in front of the weapon name.
        const copiesIn = (name: string): number => {
          const wb = baseName(name).replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          // "up to two ... +5 points EACH" is a per-copy count, not a pair, hence the lookbehind.
          const m = header.match(new RegExp(`(?<!\\bup\\s+to\\s+)\\b(two|three|2|3)\\s+${wb}s?\\b`, 'i'));
          return m ? ({ two: 2, three: 3, '2': 2, '3': 3 } as Record<string, number>)[m[1].toLowerCase()] : 1;
        };
        if (extra) {
          const k = baseName(extra.name);
          grantedQty.set(k, (grantedQty.get(k) ?? 0) + Number(ch['__inline']) * copiesIn(extra.name));
        } else {
          // "it may take 2 Volkite calivers": not an "equipped with"/"additional" header, so no `extra` above. Only a weapon the unit does
          // not already carry, and only when the header spells a number in front of it, so every other "may take" header is untouched.
          const pair = grp.weapons
            .filter(w => copiesIn(w.name) > 1 && !carries(baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim()))
            .sort((a, b) => b.name.length - a.name.length)[0];
          if (pair) {
            const k = baseName(pair.name);
            grantedQty.set(k, (grantedQty.get(k) ?? 0) + Number(ch['__inline']) * copiesIn(pair.name));
          } else if (g.replaces?.length && /\b(?:swap|replace)\b/i.test(header)) {
            // "The Ordinator-Pilgrym may swap their Voltlock arquebus with a Power sword and Voltlock handgun for +10 points." (TeCrisis): a tick-box
            // swap for SEVERAL weapons. It added eight of each weapon and kept the arquebus, because a swap was only counted from a choice. The
            // weapons after "with" that the model does not already carry are granted, and what `replaces` names is taken away, one per tick.
            const n = Number(ch['__inline']);
            const clause = header.match(/\b(?:swap|replace)\b[\s\S]*?\bwith\b\s+([\s\S]+?)(?:\s+for\s+(?:\+|free)|\.|$)/i)?.[1] ?? '';
            const wanted = new Set(grp.weapons
              .map(w => baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim())
              .filter(wb => clause.toLowerCase().includes(wb.toLowerCase()) && !carries(wb)));
            if (wanted.size > 0) {
              for (const k of wanted) grantedQty.set(k, (grantedQty.get(k) ?? 0) + n);
              for (const r of g.replaces) replacedQty.set(r, (replacedQty.get(r) ?? 0) + n);
            }
          }
        }
      }
      if (groupQty === 0) continue;
      for (const replaced of (g.replaces ?? [])) {
        // A choice that hands the weapon straight back is a net keep, not a loss: the Terminator
        // Squad's "swap their Storm bolters -> Storm bolter and Cyclone missile launcher" costs
        // the model nothing but gains it the launcher, and subtracting the swap turned four Storm
        // bolters into three (GH#143). The visibility pass already treats these as kept
        // (`keptByChoice` above); the count arithmetic did not, so the row disagreed with itself.
        // Counted per CHOICE, because the same group's other choices (Heavy flamer, Assault
        // cannon, Plasma cannon) really do take the bolter away.
        replacedQty.set(replaced, (replacedQty.get(replaced) ?? 0) + groupQty);
        for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
          if (ci === '__inline' || !qty) continue;
          const choice = g.choices[parseInt(ci)];
          if (!choice) continue;
          const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim());
          if (parts.length < 2) continue;
          for (const p of parts) {
            const mult = p.match(/^(?:(\d+)|(two|three|four))\s+/i);
            const bare = p.replace(/^(?:a pair of|a|an|two|three|four|\d+)\s+/i, '').replace(/s$/, '').trim();
            if (bare.toLowerCase() !== replaced.toLowerCase().replace(/s$/, '')) continue;
            const copiesBack = mult ? (mult[1] ? parseInt(mult[1], 10) : { two: 2, three: 3, four: 4 }[mult[2].toLowerCase()]!) : 1;
            returnedQty.set(replaced, (returnedQty.get(replaced) ?? 0) + copiesBack * Number(qty));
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
      const bn = baseName(w.name);
      // A second spelling for multi-profile weapons: production writes ammo variants with
      // parentheses ("Bolt rifle (Bolt ammo)") rather than " - ", and `baseName` only strips the
      // latter, so an Indomitus Crusader Squad's bought Bolt rifle never matched the choice that
      // granted it and printed the whole Initiate count instead of the one bought (GH#89).
      // Looked up as a FALLBACK rather than normalised into the keys: `replaces` lists sometimes
      // name profiles individually ("Kroot rifle - Melee", "Kroot rifle - Ranged"), and collapsing
      // those into one key would double their quantity.
      const bareN = bn.replace(/\s*\([^)]*\)\s*$/, '').trim();
      // The EXACT name comes first: on 9 datasheets `replaces` names multi-profile rows one by one
      // ("Kroot rifle - Melee", "Kroot rifle - Ranged"), so asking only for the base name found
      // nothing and the swap was never subtracted — a Kroot Farstalker squad kept all five rifles
      // however many it traded away. Each profile row keeps its own quantity, which is why these
      // are not collapsed into one key (that would double them). Verified: every profile-named
      // `replaces` in the game matches a real weapon row, so this can never key on a phantom.
      // The reverse mismatch too: the row is written "Bolt rifle - Bolt ammo" but `replaces` names it "Bolt rifle (Bolt ammo)" (Intercessor Squad,
      // mattrubin 2026-12-11): the swapped-in Heavy bolter counted 1x while the Bolt rifle kept the whole squad. That one row is looked up by its
      // parenthesis spelling as well, still per profile, so nothing is collapsed.
      const parenName = w.name.replace(/^(.*?) - (.+)$/, '$1 ($2)');
      const rKey = replacedQty.has(w.name) ? w.name
        : (replacedQty.has(parenName) ? parenName : (replacedQty.has(bn) ? bn : (replacedQty.has(bareN) ? bareN : bn)));
      const gKey = grantedQty.has(w.name) ? w.name
        : (grantedQty.has(parenName) ? parenName : (grantedQty.has(bn) ? bn : (grantedQty.has(bareN) ? bareN : bn)));
      if (!replacedQty.has(rKey) && !grantedQty.has(gKey)) {
        // Multi-copy base loadout: the datasheet says "…is equipped with: 2 Power scourges" but
        // nothing has swapped them, so no override was ever set and the profile printed a single
        // row with no count — the live profile must mirror the basic loadout ("x2"). Only kicks in
        // for weapons the equipped_with text really gives more than one copy of.
        const baseCopies = weaponCopiesPerModel(unit.equipped_with, bn);
        // grp.count is null for single-model groups (most vehicles) — treat that as one model.
        if (baseCopies > 1) { overrides.set(w.name, groupModels * baseCopies); continue; }
        // Armory-granted weapon with no squad option-group swap behind it (e.g. a Kill Team
        // Veteran's individually-bought Plasma pistol/Thunder hammer) — each entry in
        // item.armory is ONE model's purchase, not the whole squad's. Without this it fell
        // back to groupModels and a single Plasma pistol bought for one of five models showed
        // "5x Plasma pistol" (Discord, rem: "i only put 1 gravis selection, 1 plasma pistol,
        // 1 thunder hammer... here it says there's x5 of everything"). Scoped to weapons not on
        // the datasheet at all — one that's ALSO a squad swap option is handled by the branches
        // below instead, off the option group's own quantity.
        if (grantedSet.has(w.name) && !datasheetNames.has(w.name)) {
          const purchases = item.armory.filter(sel => sel.section === 'weapons' &&
            (sel.itemName === w.name || baseName(sel.itemName).replace(/\s*\([^)]*\)\s*$/, '').trim() === bareN)
          ).length;
          if (purchases > 0) overrides.set(w.name, purchases);
        }
        continue;
      }
      if (replacedQty.has(rKey)) {
        // Same N-copies-per-model adjustment as computeWeaponsToShow's threshold — grp.count is
        // a MODEL count, but the base weapon's true starting quantity is copies × model count.
        // Only safe when the datasheet actually splits the swap into >=N independent per-copy
        // groups (see computeWeaponsToShow's replaceGroupCountByName comment) — otherwise a
        // single bulk-swap group (e.g. Fellblade's "2 Laser destroyers" -> "2 Quad lascannons"
        // in one choice) would never reach the inflated count and show a bogus negative-derived
        // leftover (ki-replaces-swap-manual-review-01 regression, found 2026-06-27).
        const copies = weaponCopiesPerModel(unit.equipped_with, bn);
        const replaceGroups = unit.option_groups.filter(g => g.replaces?.includes(bn));
        // A group whose header explicitly swaps a SINGLE copy ("May replace one Siege claw…",
        // "May replace the other Power scourge") only ever removes one of the N copies, so the
        // base quantity must stay copies×models — unlike a bulk swap that trades all N at once
        // ("may swap their 2 Laser destroyers" -> one "2 Quad lascannons" choice), which is why
        // this is keyed on the header wording instead of assuming one shape for both.
        // The base quantity is ALWAYS copies × models — "Every model is equipped with: 2 Power
        // fists" on six Kastelan Robots really is twelve fists. What varies is how much one
        // selection takes away, and the datasheet says which:
        //   "Any model may swap their TWO Power fists", "may swap BOTH Penitent flails" → the
        //      selection trades every copy that model carries, so it removes `copies`.
        //   "May replace ONE Siege claw", "the OTHER Power scourge" → it removes a single copy.
        // Scaling the BASE by that distinction instead of the cost of a swap is what made four
        // Penitent Engines read 3 flails after one swap instead of 6, and six Kastelan Robots
        // read 5 Power fists instead of 10.
        const swapsAllCopies = copies > 1 &&
          // Counts above two were missing: the Knight Castellan's "May swap FOUR Shield breaker
          // missiles…" carries four copies and traded all four, and reading it as a single-copy
          // swap left five of its four missiles on the card (GH#152 follow-on).
          replaceGroups.some(g => /\b(both|their two|two|three|four|five|six|all)\b/i.test(g.header ?? ''));
        const perSwap = swapsAllCopies ? copies : 1;
        // …plus anything a DIFFERENT group bought of the same weapon. The replaced branch used to
        // win outright and ignore `grantedQty`, so a Leman Russ that swapped its hull Heavy bolter
        // away and then bought the two Heavy bolter sponsons read "0x Heavy bolter" (GH#152).
        // A weapon the model owns ONLY because another group granted it has no base count of its
        // own: a Dreadnought's `equipped_with` is "-" and both its Storm bolters come from the arm
        // list, so `groupModels * copies` invents one the model never had. Swapping both then left
        // "1x Storm bolter" on the card. When the loadout line does not mention the weapon, what
        // was granted IS the base.
        // Asked of the TEXT, not of weaponCopiesPerModel: that helper answers "how many copies
        // does one model carry" and defaults to 1 for a weapon the line never mentions, which is
        // exactly the case being distinguished here.
        const fromLoadout = (unit.equipped_with ?? '').toLowerCase().includes(bn.toLowerCase());
        const base = fromLoadout
          ? groupModels * copies + (grantedQty.get(gKey) ?? 0)
          : (grantedQty.get(gKey) ?? groupModels * copies);
        overrides.set(w.name, Math.max(0, base - replacedQty.get(rKey)! * perSwap
          + (returnedQty.get(rKey) ?? 0)));
      } else if (grantedQty.has(gKey)) {
        // A granted weapon the model ALREADY carries adds to what it has rather than replacing it.
        // Discord (Liquid Citrus): a Tyranid Prime is equipped with Scything talons AND Spinefists,
        // and may swap the Spinefists for a second pair of Scything talons — it ends with two, and
        // the card said one. Only counted when this group's own default loadout names the weapon:
        // an Eldar Exarch trading its Diresword for an Avenger shuriken catapult gets ONE, because
        // the squad's catapults belong to the Avengers' row, not to the Exarch's.
        // The ITEM LIST, not the whole sentence: an unlabelled group covers the single clause, so
        // take what follows "is equipped with:" — splitting the raw sentence left the first item
        // glued to that prefix and it matched nothing.
        const groupClause = grp.label
          ? unit.equipped_with.match(loadoutClauseFor(grp.label))?.[1]
          // Not "is equipped with" — the Rhino reads "A Rhino is a single model AND equipped
          // with: Storm bolter", and anchoring on "is" missed it entirely.
          : unit.equipped_with.match(/equipped with:\s*([^.]+)\./i)?.[1];
        const inOwnDefault = !!groupClause &&
          splitLoadoutClause(groupClause).some(x => baseName(x).toLowerCase().replace(/s$/, '')
            === bn.toLowerCase().replace(/s$/, ''));
        // Deliberately narrow: only for a single-row unit that has NO promotion mechanic at all.
        // Champions, Exarchs and Sergeants are taken OUT of the squad's count, so adding the
        // squad's copies to one they bought for themselves double-counts; and on a unit whose
        // models have separate loadout lines the granted weapon can land on a row that already
        // carries one of its own (a Voidscarred Shade Runner's Shuriken pistol). Between them
        // those shapes reach 25 datasheets in 8 factions, none of them reported. The Tyranid Prime
        // and Tyranid Warrior Brood — the reported case — have one row and no promotion.
        // Widening this means reading those 25 one at a time first.
        const hasPromotion = (unit.variant_models ?? []).length > 0;
        // And the swap must genuinely trade away something the model HAS. The Custodes Sisters of
        // Silence are "equipped with: Boltgun; Psyk-out grenades" yet the option offers to swap a
        // Flamer they never had — counting that as an addition put 11 Boltguns on 10 models.
        // Flagged for the author; until then this stays out.
        const tradesSomethingReal = (g2 => g2 === undefined ? true : g2)(
          (() => {
            const src = unit.option_groups.filter(x => (x.choices ?? []).some(c =>
              baseName(c.name).toLowerCase() === bn.toLowerCase()));
            if (!src.length) return true;                     // inline grant, nothing traded away
            return src.some(x => (x.replaces ?? []).every(r =>
              (unit.equipped_with ?? '').toLowerCase().includes(baseName(r).toLowerCase())));
          })());
        // …but a promotion only takes the model out of the squad's count when it HAS a row of its
        // own. The Warp Spiders render as one row: promoting the Exarch and buying it a second
        // Death spinner made the whole card read "1x Death spinner" for a five-model squad,
        // because the squad's own five were not counted at all (GH#138). When the promoted model
        // shares this row, `groupModels` already includes it, so the grant is simply added.
        const promotedHasOwnRow = hasPromotion && groups.some(x => x !== grp && x.label != null);
        const alreadyHas = inOwnDefault && !promotedHasOwnRow && grp.label === null && tradesSomethingReal
          ? groupModels * weaponCopiesPerModel(unit.equipped_with, bn)
          : 0;
        overrides.set(w.name, alreadyHas + (squadWideGrants.has(bareN.toLowerCase()) ? groupModels : grantedQty.get(gKey)!));
      }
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
  rows = applyStrengthSevenAT(unit, profile, rows);
  return applyFlamingVengeance(item, rows);
}
