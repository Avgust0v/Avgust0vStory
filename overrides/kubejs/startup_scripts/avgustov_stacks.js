// AvgustovStory 1.1.1: drinks and bowl food stack to 16 instead of 1.
// - minecraft:potion: the water bottle first of all (LSO purifies it in a furnace).
//   Vanilla 1.21 PotionItem puts the empty bottle into the inventory while the stack is not empty.
// - Food that returns its container through vanilla FoodProperties.usingConvertsTo (bowls, bottles):
//   vanilla Player.eat adds the container to the inventory the same way.
// - Legendary Survival Overhaul bottled drinks (BottledDrinkItem handles stacks itself).
// Only items whose stack is 1 now and that have no durability are changed (canteens keep 1).
// 1.6.2 (13.12.2026, user: «Почему одинаковая еда не стакается?»): bowl food that returns its bowl in its own code
// (not through usingConvertsTo) is listed by id in EXTRA_FOOD, after checking each class's finishUsingItem:
// - Create: Garnished bowls: all but two call super.finishUsingItem twice (the first result is dropped), so from a
//   stack of 2+ they ate two portions at once. server_scripts/avgustov_stacks_fix.js eats them one at a time.
// - Unusual End wandering stew and warped potion, Create: Bitterballen stamppot: one call, bowl/bottle added to the
//   inventory while the stack is not empty (Farmer's Delight style), safe as they are.
// Left at 1 on purpose: Artifacts' everlasting beef, eternal steak, onion ring (never used up) and Spawn's escargot
// (eaten in several bites, DurabilityFoodItem).
// Script runs on both sides: the client must have it too, or stacks desync.
ItemEvents.modification(function (e) {
  var R = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var DC = Java.loadClass('net.minecraft.core.component.DataComponents');
  var STACK = 16;
  var EXTRA = /^legendarysurvivaloverhaul:(purified_water_bottle|[a-z_]+_juice)$/;
  var EXTRA_FOOD = {};
  ['cashew_sorbet_delight','chorus_bowl','cosmic_brew','desolate_stew','dusty_regale','ethereal_concoction',
   'explorers_concoction','farseer_brew','fishy_surprise','frosted_dessert','galvanic_haunting','ghandercken',
   'gloomy_gathering','grim_stew','incendiary_stew','iniquitous_brew','molten_stew','mud_pie','muesli',
   'murky_macadamia_malice','nutty_melody','omniscient_stew','overgrown_brew','prickly_pear_stew','putrid_stew',
   'shining_dish','soul_khana','spirited_concoction','stew_of_the_damned','tophet_brew','vast_brew',
   'vermilion_stew','void_mixture','void_stroganoff','walnut_gorge_cream','warped_brew'
  ].forEach(function (n) { EXTRA_FOOD['garnished:' + n] = true; });
  ['unusualend:wandering_stew', 'unusualend:warped_potion', 'create_bic_bit:stamppot_bowl'
  ].forEach(function (id) { EXTRA_FOOD[id] = true; });
  var ids = [], items = [];
  var iter = R.ITEM.iterator();
  while (iter.hasNext()) {
    var item = iter.next();
    var id = String(R.ITEM.getKey(item));
    try {
      var c = item.components();
      if (c.getOrDefault(DC.MAX_STACK_SIZE, 64) != 1 || c.has(DC.MAX_DAMAGE)) continue;
      var take = id == 'minecraft:potion' || EXTRA.test(id) || EXTRA_FOOD[id] === true;
      if (!take) {
        var food = c.get(DC.FOOD);
        take = food != null && food.usingConvertsTo().isPresent();
      }
      if (take) { ids.push(id); items.push(item); }
    } catch (x) {
      console.warn('[avgustov] stacks: skip ' + id + ': ' + x);
    }
  }
  ids.forEach(function (id) {
    e.modify(id, function (m) { m.setMaxStackSize(STACK); });
  });
  var done = [];
  for (var i = 0; i < items.length; i++) {
    try {
      if (items[i].getDefaultMaxStackSize() == STACK) done.push(ids[i]);
      else console.warn('[avgustov] stacks: not applied to ' + ids[i]);
    } catch (x) {
      console.warn('[avgustov] stacks: check failed ' + ids[i] + ': ' + x);
    }
  }
  console.info('[avgustov] stacks ' + STACK + ': ' + done.length + ' of ' + ids.length + ' items: ' + done.join(' '));
});
