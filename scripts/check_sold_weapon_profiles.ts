/**
 * What an option sells is on the card once it is bought: every option that names a weapon of its codex's Armory, or a weapon row of its datasheet, is
 * bought alone and the weapon has to appear with a profile. The Missionaries' Eviscerator, the Guard's Close Combat Specialists and the T'au Piranha's
 * missile charged points and showed nothing until 2026-12-26 (src/data/soldWeaponProfiles.ts).
 * And the other way round: a firing mode the datasheet sells ("additional ammunition: Gas shells, +10 points") is not on the card before it is bought.
 */
const mem: any = {}; (globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
type Any = any;
(async () => {
  const { useArmyStore } = await import('../src/store/army'); const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { resolveUnitProfile } = await import('../src/engine/resolver'); const { soldWeaponKey, soldNames, soldInHeader } = await import('../src/data/soldWeaponProfiles');
  const { weaponBaseName, weaponMode } = await import('../src/utils/weaponName');
  const S = () => useArmyStore.getState() as Any; let bad = 0, tested = 0, modes = 0;
  for (const f of Object.keys(FACTION_LOADERS)) {
    const d: Any = await (FACTION_LOADERS as Any)[f](); const shelf = new Set<string>();
    for (const a of [d.armory_general, ...Object.values(d.armory_legions ?? {})] as Any[]) for (const w of a?.weapons ?? []) if (w.type) shelf.add(soldWeaponKey(w.name));
    for (const u of Object.values(d.units) as Any[]) {
      const own = new Set<string>(u.weapons.map((w: Any) => soldWeaponKey(w.name))), known = (k: string) => own.has(k) || shelf.has(k);
      u.option_groups.forEach((g: Any, gi: number) => g.choices.forEach((c: Any, ci: number) => {
        const rows = own.has(soldWeaponKey(c.name)) ? [] : u.weapons.filter((w: Any) => weaponMode(w.name)?.toLowerCase() === c.name.trim().toLowerCase()); if (!rows.length) return;
        S().clearArmy(); S().setData(d); S().setEngagement('epic'); S().addUnit(u.name, u.slot); const item = S().army[0]; if (!item) return;
        // with the gun itself bought, whichever option sells it
        const gun = weaponBaseName(rows[0].name).toLowerCase(), qty: Any = { ...item.optionQty };
        u.option_groups.forEach((x: Any, i: number) => { const k = i === gi ? -1 : x.choices.findIndex((y: Any) => y.name.toLowerCase().startsWith(gun)); if (k >= 0) qty[i] = { [k]: 1 }; });
        const has = (q: Any) => (resolveUnitProfile({ ...item, optionQty: q }, u, S(), d) as Any).weaponsToShow.some((w: Any) => w.name === rows[0].name);
        modes++;
        if (has(qty)) { bad++; console.log(`FAIL ${f} / ${u.name}: "${rows[0].name}" is on the card before "${c.name}" is bought`); }
        if (!has({ ...qty, [gi]: { ...(qty[gi] ?? {}), [ci]: 1 } })) { bad++; console.log(`FAIL ${f} / ${u.name}: "${rows[0].name}" is bought and not on the card`); }
      }));
      u.option_groups.forEach((g: Any, gi: number) => {
        const sold: Array<[string, string]> = g.choices.length ? g.choices.flatMap((c: Any, ci: number) => c.effect?.grants_weapons?.length ? [] : soldNames(c.name, known).map(n => [n, String(ci)] as [string, string]))
          : g.inline_pts != null ? soldInHeader(g.header).map(n => [n, '__inline'] as [string, string]) : [];
        for (const [name, ci] of sold) {
          const key = soldWeaponKey(name); if (!known(key)) continue;
          S().clearArmy(); S().setData(d); S().setEngagement('epic'); S().addUnit(u.name, u.slot); const item = S().army[0]; if (!item) continue;
          tested++;
          const state = { ...S(), traitPool: g.requires_trait ? [g.requires_trait] : [], archetype: g.requires_archetype ?? S().archetype, legacy: g.requires_legacy ?? S().legacy };
          // As the unit is added; and, for what only its leader or an optional model may take, with the leader promoted and one of each model.
          const promoted = Object.fromEntries(u.option_groups.flatMap((x: Any, i: number) => x.variant_link && x.inline_pts != null ? [[i, { __inline: 1 }]] : []));
          const oneOfEach = item.modelSizes ? Object.fromEntries(u.models.map((m: Any) => [m.name, Math.max(1, item.modelSizes[m.name] ?? 0)])) : undefined;
          const shows = (extra: Any, sizes: Any): boolean => {
            const p: Any = resolveUnitProfile({ ...item, ...(sizes ? { modelSizes: sizes } : {}), optionQty: { ...item.optionQty, ...extra, [gi]: { ...(extra[gi] ?? {}), [ci]: 1 } } }, u, state, d);
            return [...p.weaponsToShow, ...p.weaponGroups.flatMap((x: Any) => x.weapons ?? [])].some((w: Any) => soldWeaponKey(w.name) === key);
          };
          if (!shows({}, undefined) && !shows(promoted, oneOfEach)) { bad++; console.log(`FAIL ${f} / ${u.name}: "${name}" is bought (${g.header.slice(0, 90)}) and not on the card`); }
        }
      });
    }
  }
  if (tested < 1500 || modes < 5) { bad++; console.log(`FAIL only ${tested} options were tested`); }
  console.log(bad ? `FAIL ${bad} of ${tested}` : `all pass: ${tested} options, ${modes} paid firing modes`); process.exit(bad ? 1 : 0);
})();
