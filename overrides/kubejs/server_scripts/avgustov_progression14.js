// AvgustovStory 1.4.0 (02-03.12.2026): progression fixes from the 02.12 audit (audit-2026-12-02/C_progression.md).
// - C1: the Conduit Channeling recipe of Create Aquatic Ambitions turned an eye of ender into a heart of the sea (100%),
//   a farm again after 25.11 closed the coral one; the heart is a Leviathan altar offering and a Guild Shop purchase.
// - C2: Create Metalwork crushes ancient debris and netherite scrap into crushed scrap whose only use was the molten
//   netherite alloy that 1.1-dev.11j removed (netherite after steel) — a dead end that ate the debris. Removed.
// - C5: Create Ultimate Factory pressed 9 coal blocks with lava into a diamond (30%) on a lit burner — diamonds in the
//   brass era ("heated": a lit blaze burner). Now superheated (blaze cake), same odds and lava.
// - C6: Create New Age assembled enchanted golden apples from gold blocks, while the Guild Shop sells them for guardian
//   tokens "for the hardest fight". Removed.
ServerEvents.recipes(event => {
  event.remove({ id: 'create_aquatic_ambitions:channeling/heart_of_the_sea' })
  ;['createmetalwork:crushing/crushed_netherite_scrap_from_ancient_debris', 'createmetalwork:crushing/crushed_netherite_scrap_from_scrap',
    'createmetalwork:compacting/ore_doubling/crushed_netherite_scrap_heated', 'createmetalwork:compacting/ore_doubling/crushed_netherite_scrap_with_lava',
    // 1.7.0: Metalwork 3.2 renamed crushed netherite scrap to crushed ancient scrap
    'createmetalwork:crushing/crushed_ancient_scrap_from_ancient_debris', 'createmetalwork:crushing/crushed_ancient_scrap_from_netherite_scrap',
    'createmetalwork:compacting/ore_doubling/crushed_ancient_scrap_heated', 'createmetalwork:compacting/ore_doubling/crushed_ancient_scrap_with_lava'
  ].forEach(r => event.remove({ id: r }))
  event.remove({ id: 'create_ultimate_factory:compacting_coalblock' })
  // (.withChance() is gone in KubeJS for 1.21 and threw, stopping this event: written as Create 6 JSON instead)
  const coal = []; for (let i = 0; i < 9; i++) coal.push({ item: 'minecraft:coal_block' })
  event.custom({ type: 'create:compacting', heat_requirement: 'superheated',
    ingredients: coal.concat([{ type: 'neoforge:single', amount: 100, fluid: 'minecraft:lava' }]),
    results: [{ id: 'minecraft:diamond', chance: 0.3 }] }).id('avgustov:progression14/coal_block_diamond')
  event.remove({ id: 'create_new_age:sequenced_assembly/enchanted_golden_apple' })

  // 03.12 (era/wiki audit R2_wiki_eras_B.md, confirmed on the recipe dump): STEEL COULD NOT BE MADE FROM SCRATCH. Create
  // Metalwork 3.1.0 ships data/tfmg/recipe/industrial_blasting/steel*.json with a never-true condition, so the TFMG blast
  // furnace makes molten iron instead; the Metalwork bridge molten iron + coal -> steel in a mixer was removed on purpose
  // (avgustovmc_progression.js, steel in the brass era), and the remaining vat routes need an industrial mixer or
  // electrode holders, which are made of steel. TFMG's own blast furnace steel comes back under our ids (same JSON as
  // in the TFMG 1.3.3a jar; its iron-dust variant is left out: the tag is empty here and TFMG itself loads it only when filled); Metalwork's molten iron from the same inputs goes (molten iron still melts in a heated mixer).
  const IB = (name, input, time, air, steel, slag, gas) => event.custom({ type: 'tfmg:industrial_blasting', hot_air_usage: air,
    ingredients: [input, { tag: 'tfmg:flux' }], processing_time: time,
    results: [{ amount: steel, id: 'tfmg:molten_steel' }, { amount: slag, id: 'tfmg:molten_slag' }, { amount: gas, id: 'tfmg:furnace_gas' }] })
    .id('avgustov:tfmg/industrial_blasting/' + name)
  IB('steel', { item: 'create:crushed_raw_iron' }, 400, 20, 90, 80, 200)
  IB('steel_from_raw_iron', { tag: 'c:raw_materials/iron' }, 800, 40, 180, 160, 200)
  event.remove({ id: 'createmetalwork:tfmg/industrial_blasting/iron' })
  event.remove({ id: 'createmetalwork:tfmg/industrial_blasting/iron_from_raw' })
})
