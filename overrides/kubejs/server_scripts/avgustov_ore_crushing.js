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
})
