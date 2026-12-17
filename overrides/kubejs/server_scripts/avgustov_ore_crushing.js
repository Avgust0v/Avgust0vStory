// AvgustovStory 1.4.0 (03.12.2026, user: "подумать о связках между модами"): ores of other mods that the crushing wheel did
// not take (found on the server's recipe dump). Same yields as Create's own ores: 1 crushed ore + 75 % another one +
// 75 % experience nugget + 12.5 % stone. The Enderitium ore of Legendary Monsters stays out on purpose: it is a late
// boss-tier material and doubling it would cut the boss loop.
ServerEvents.recipes(event => {
  const crush = (name, ore, out, stone, n) => event.custom({
    type: 'create:crushing',
    ingredients: [{ item: ore }],
    results: [{ id: out, count: n || 1 }, { id: out, chance: 0.75 }, { id: 'create:experience_nugget', chance: 0.75 }, { id: stone, chance: 0.125 }],
    processing_time: 250,
  }).id('avgustov:ore_crushing/' + name)
  crush('thorium_ore', 'create_new_age:thorium_ore', 'create_new_age:thorium', 'minecraft:cobblestone')
  crush('moon_nickel_ore', 'creatingspace:moon_nickel_ore', 'create:crushed_raw_nickel', 'creatingspace:moon_stone')
  crush('sulfur_ore', 'cgs:sulfur_ore', 'cgs:sulfur', 'minecraft:netherrack', 2)
  crush('lead_ore', 'cgs:lead_ore', 'create:crushed_raw_lead', 'minecraft:cobblestone')
  crush('deepslate_lead_ore', 'cgs:deepslate_lead_ore', 'create:crushed_raw_lead', 'minecraft:cobbled_deepslate')
  // 1.7.0 (16.12.2026): Create Propulsion 2.1 switches Create's platinum ore recipes off and Create Metalwork 3.2 switches
  // Propulsion's own off, so the ore could not be crushed at all.
  crush('platinum_ore', 'createpropulsion:platinum_ore', 'createpropulsion:crushed_raw_platinum', 'minecraft:cobblestone')
  crush('deepslate_platinum_ore', 'createpropulsion:deepslate_platinum_ore', 'createpropulsion:crushed_raw_platinum', 'minecraft:cobbled_deepslate')
  event.custom({
    type: 'create:crushing',
    ingredients: [{ item: 'createpropulsion:raw_platinum_block' }],
    results: [{ id: 'createpropulsion:crushed_raw_platinum', count: 9 }, { id: 'create:experience_nugget', count: 9, chance: 0.75 }],
    processing_time: 400,
  }).id('avgustov:ore_crushing/raw_platinum_block')
})
