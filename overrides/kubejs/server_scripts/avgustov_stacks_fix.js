// AvgustovStory 1.6.2 (13.12.2026, user: «Почему одинаковая еда не стакается?»): Create: Garnished bowl food now stacks
// to 16 (startup_scripts/avgustov_stacks.js), but its finishUsingItem calls super.finishUsingItem twice: the first
// result is dropped, the second is returned. From a stack of 1 the second call never eats (the stack is already
// empty and the bowl is returned first); from a stack of 2+ it ate two portions at once: double food, double effects,
// two items gone, the kitchen diet counted twice.
// Fix: on the last tick of eating (LivingEntityUseItemEvent$Tick with 1 tick left; NeoForge completes the use in the
// same call right after the event) the stack in hand is cut to 1 and the rest kept aside. The mod then eats that one
// portion and returns a bowl; in LivingEntityUseItemEvent$Finish the rest goes back into the hand and the bowl into
// the inventory. If the use somehow does not finish, the kept portions are given back within two seconds.
// 1.7.0: our mod AvgustovStory Tweaks does this itself (fix "garnished_one_portion", config/avgustov_tweaks.properties). This script is
// the spare: it only works when the mod is missing or that fix is off or skipped, so the two never act together.
var AVSF_MOD = (function () { try { return Java.loadClass('avgustov.tweaks.Tweaks').active('garnished_one_portion') === true; } catch (err) { return false; } })();
console.info('[avgustov] Garnished portions: ' + (AVSF_MOD ? 'done by AvgustovStory Tweaks, the script is off' : 'done by the script'));
var AVSF_DOUBLE = {};
['cashew_sorbet_delight','chorus_bowl','cosmic_brew','desolate_stew','dusty_regale','ethereal_concoction',
 'explorers_concoction','farseer_brew','fishy_surprise','frosted_dessert','galvanic_haunting','ghandercken',
 'gloomy_gathering','grim_stew','iniquitous_brew','molten_stew','mud_pie','muesli','murky_macadamia_malice',
 'omniscient_stew','overgrown_brew','prickly_pear_stew','putrid_stew','shining_dish','soul_khana',
 'spirited_concoction','stew_of_the_damned','tophet_brew','vast_brew','vermilion_stew','void_mixture',
 'void_stroganoff','walnut_gorge_cream','warped_brew'
].forEach(function (n) { AVSF_DOUBLE['garnished:' + n] = true; });
var avsfKept = {};   // player uuid -> { player, rest (ItemStack), at (server tick) }

function avsfGive(player, stack) {
  if (!stack || stack.isEmpty()) return;
  if (!player.inventory.add(stack)) player.drop(stack, false);
}

if (!AVSF_MOD) NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Tick', function (e) {
  try {
    if (e.getDuration() != 1) return;
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide()) return;
    var st = e.getItem();
    if (!st || st.getCount() < 2) return;
    if (ent.isCreative()) return;
    if (AVSF_DOUBLE[String(st.getItem().builtInRegistryHolder().key().location())] !== true) return;
    var key = String(ent.uuid);
    if (avsfKept[key]) avsfGive(ent, avsfKept[key].rest);
    avsfKept[key] = { player: ent, rest: st.copyWithCount(st.getCount() - 1), at: ent.getServer().getTickCount() };
    st.setCount(1);
  } catch (x) { console.warn('[avgustov] stacks fix (tick): ' + x); }
});

if (!AVSF_MOD) NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide()) return;
    var key = String(ent.uuid);
    var k = avsfKept[key];
    if (!k) return;
    delete avsfKept[key];
    var bowl = e.getResultStack();
    var rest = k.rest;
    // the hand slot is empty now: fill it first, or the bowl could land there and be overwritten
    ent.setItemInHand(ent.getUsedItemHand(), rest);
    e.setResultStack(rest);
    if (bowl && !bowl.isEmpty() && bowl !== rest) avsfGive(ent, bowl.copy());
  } catch (x) { console.warn('[avgustov] stacks fix (finish): ' + x); }
});

if (!AVSF_MOD) ServerEvents.tick(function (e) {
  var s = e.server;
  if (s.getTickCount() % 20 != 0) return;
  for (var key in avsfKept) {
    var k = avsfKept[key];
    if (s.getTickCount() - k.at < 40) continue;
    delete avsfKept[key];
    try { avsfGive(k.player, k.rest); console.info('[avgustov] stacks fix: gave back ' + k.rest); }
    catch (x) { console.warn('[avgustov] stacks fix (give back): ' + x); }
  }
});
