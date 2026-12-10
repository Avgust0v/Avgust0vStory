// AvgustovStory 1.4.0 (03.12.2026, user: "уже установленные моды, где крафты меняли особенно"): crafting-table conflicts
// found by tools/recipe_health.js on the server's own recipe dump — the same grid gives two different items and the table
// silently picks one of them. One recipe of each pair gets a distinct grid; the metal blocks and nuggets are unified in
// avgustov_ore_unify.js instead.
// - Wooden heater shield (Epic Knights) = vanilla shield since 1.1-dev.11i put iron instead of steel into wooden EK
//   shields (avgustov_extra_recipes.js): it now also takes a leather strap in the middle.
// - Big cartridge sheet (Big Cannons, 4 brass sheets) = brass sheet metal (Create Deco): the decorative block moves to
//   the stonecutter, 1 brass sheet -> 1 block, as before.
// - Eye of Chorus (Legendary Monsters) = Wandering Pearl (Unusual End): the eye takes popped chorus fruit.
// - Cog crank / large cog crank (Dreams & Desires) = crank wheels (Create Connected): the cranks take an andesite alloy too.
// - A steel ingot alone made TFMG nuggets or Big Cannons steel scrap: the scrap recipe goes.
// - An item vault alone turned into a vault component (Create Stuff & Additions), a vertical vault (Vibrant Vaults) or an
//   item silo (Create Connected); a fluid tank alone into a small filling tank or a fluid vessel. The Stuff & Additions
//   parts take an iron sheet / a fluid pipe (a copper sheet clashed with Create Casing, review 03.12), the silo a shaft; the vertical vault and the vessel keep the one-item conversion.
ServerEvents.recipes(event => {
  const id = s => 'avgustov:conflicts/' + s
  event.remove({ id: 'magistuarmory:wood_heatershield' })
  event.shaped('magistuarmory:wood_heatershield', ['wmw', 'wlw', ' w '], { w: '#minecraft:planks', m: '#c:ingots/iron', l: '#c:leathers' }).id(id('wood_heatershield'))

  event.remove({ id: 'createdeco:brass_sheet_metal' })
  event.stonecutting('createdeco:brass_sheet_metal', '#c:plates/brass').id(id('brass_sheet_metal'))

  event.remove({ id: 'legendary_monsters:eye_of_chorus' })
  event.shaped('legendary_monsters:eye_of_chorus', [' # ', '#E#', ' # '], { '#': 'minecraft:popped_chorus_fruit', E: 'minecraft:ender_pearl' }).id(id('eye_of_chorus'))

  event.remove({ id: 'dndesires:crafting/cog_crank' })
  event.shapeless('dndesires:cog_crank', ['create:hand_crank', 'create:cogwheel', 'create:andesite_alloy']).id(id('cog_crank'))
  event.remove({ id: 'dndesires:crafting/large_cog_crank' })
  event.shapeless('dndesires:large_cog_crank', ['create:hand_crank', 'create:large_cogwheel', 'create:andesite_alloy']).id(id('large_cog_crank'))

  event.remove({ id: 'create_sa:vault_component_recipe' })
  event.shapeless('create_sa:vault_component', ['create:item_vault', '#c:plates/iron']).id(id('vault_component'))
  event.remove({ id: 'create_sa:small_filling_tank_recipe' })
  event.shapeless('create_sa:small_filling_tank', ['create:fluid_tank', 'create:fluid_pipe']).id(id('small_filling_tank'))
  // a steel ingot alone made 9 TFMG nuggets or 9 Big Cannons steel scrap; the scrap only ever turns back into steel, so its
  // recipe from an ingot goes (scrap found in the world still makes an ingot)
  event.remove({ id: 'createbigcannons:steel_scrap' })
  event.remove({ id: 'create_connected:crafting/kinetics/item_silo_from_conversion' })
  event.shapeless('create_connected:item_silo', ['create:item_vault', 'create:shaft']).id(id('item_silo'))
  // the last three (03.12): one grid, two blocks inside one mod — the second block keeps only the stonecutter
  event.remove({ id: 'unusualend:gloopslate_recipe' })
  event.stonecutting('unusualend:gloopslate', 'unusualend:gloopstone').id(id('gloopslate'))
  event.remove({ id: 'unusualend:gneiss_pillar_via_crafting' })
  event.remove({ id: 'create_connected:crafting/palettes/copycat_step_from_conversion' })
  // 1.6.1 (10.12, recipe_health): a beetroot alone gave red dye or Create: Food shredded beetroot - the shredded one keeps
  // the press (2 per beetroot) and the knife; six string gave Epic Knights woolen fabric (2) or Create Nuclear white cloth -
  // the cloth is now sewn from two woolen fabrics (the same six string)
  event.remove({ id: 'createfood:minecraft/crafting/shredded_beetroot_from_crafting' })
  event.remove({ id: 'createnuclear:crafting/crafting/white_cloth' })
  event.shapeless('createnuclear:white_cloth', ['magistuarmory:woolen_fabric', 'magistuarmory:woolen_fabric']).id(id('white_cloth'))
})
