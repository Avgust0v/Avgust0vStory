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
    'createmetalwork:compacting/ore_doubling/crushed_netherite_scrap_heated', 'createmetalwork:compacting/ore_doubling/crushed_netherite_scrap_with_lava'
  ].forEach(r => event.remove({ id: r }))
  event.remove({ id: 'create_ultimate_factory:compacting_coalblock' })
  // (.withChance() is gone in KubeJS for 1.21 and threw, stopping this event: written as Create 6 JSON instead)
  const coal = []; for (let i = 0; i < 9; i++) coal.push({ item: 'minecraft:coal_block' })
  event.custom({ type: 'create:compacting', heat_requirement: 'superheated',
    ingredients: coal.concat([{ type: 'neoforge:single', amount: 100, fluid: 'minecraft:lava' }]),
    results: [{ id: 'minecraft:diamond', chance: 0.3 }] }).id('avgustov:progression14/coal_block_diamond')
  event.remove({ id: 'create_new_age:sequenced_assembly/enchanted_golden_apple' })
})
