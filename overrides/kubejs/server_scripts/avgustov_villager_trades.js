// AvgustovStory 1.4.0 (02.12.2026 audit + user: "Убрать алмазную броню"): villagers no longer sell diamond armour and
// diamond tools/weapons from era 0 — by BALANCE_PLAN diamond armour (T3) belongs to the end of the brass era and needs a
// precision mechanism per piece (avgustov_tier_recipes.js), while a master armorer sold it for emeralds, which the
// mandatory quest "Торговый склад" opens right after 16 emeralds. Such offers now give the iron piece with the same
// enchantments, at half the emeralds. Mending books stay, but cost twice the emeralds (max 64): the Shop and the Ratibor
// economy are meant to be the main way to them.
// Offers are converted when a player right-clicks a villager (before the trade screen opens), so both the offers saved in
// the world and the ones a villager gains on levelling up are covered. A Mending book that was already made dearer carries
// custom_data {avvt:1} so it is not doubled again. (Wrapping the listings in NeoForge's VillagerTradesEvent does not work
// from KubeJS: Rhino wraps the Int2ObjectMap of trades as a JS map with wrong type parameters, every access threw, and a
// Java exception there aborted server start on boottest, 02.12 03:13–03:19.)
const AVVT_Offer = Java.loadClass('net.minecraft.world.item.trading.MerchantOffer');
const AVVT_Cost = Java.loadClass('net.minecraft.world.item.trading.ItemCost');
const AVVT_Items = Java.loadClass('net.minecraft.world.item.Items');
const AVVT_Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
const AVVT_DC = Java.loadClass('net.minecraft.core.component.DataComponents');
const AVVT_CD = Java.loadClass('net.minecraft.world.item.component.CustomData');
const AVVT_Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
const AVVT_IRON = {};
['helmet', 'chestplate', 'leggings', 'boots', 'sword', 'axe', 'pickaxe', 'shovel', 'hoe'].forEach(function (t) {
  AVVT_IRON['minecraft:diamond_' + t] = AVVT_Items[('iron_' + t).toUpperCase()];
});

function avvtId(stack) { return String(AVVT_Reg.ITEM.getKey(stack.getItem())); }
function avvtCost(cost, mult) {
  var n = Math.max(1, Math.min(64, Math.round(cost.count() * mult)));
  return n === cost.count() ? cost : new AVVT_Cost(cost.item(), n, cost.components(), cost.itemStack().copyWithCount(n));
}
// a converted copy of the offer, or null when it stays as it is
function avvtConvert(offer) {
  if (offer == null) return null;
  var res = offer.getResult(), id = avvtId(res);
  var iron = AVVT_IRON[id], mending = false;
  if (!iron && id === 'minecraft:enchanted_book') {
    var stored = res.get(AVVT_DC.STORED_ENCHANTMENTS);
    var mark = res.get(AVVT_DC.CUSTOM_DATA);
    mending = stored != null && String(stored).indexOf('minecraft:mending') >= 0 && !(mark != null && String(mark).indexOf('avvt') >= 0);
  }
  if (!iron && !mending) return null;
  var out = iron ? res.transmuteCopy(iron, res.getCount()) : res.copy();
  if (mending) { var tag = new AVVT_Tag(); tag.putBoolean('avvt', true); out.set(AVVT_DC.CUSTOM_DATA, AVVT_CD.of(tag)); }
  var a = avvtCost(offer.getItemCostA(), iron ? 0.5 : 2), b = offer.getItemCostB();
  var o = new AVVT_Offer(a, b, out, offer.getUses(), offer.getMaxUses(), offer.getXp(), offer.getPriceMultiplier(), offer.getDemand());
  return o;
}
function avvtFixVillager(v) {
  var offers = v.getOffers(), n = 0;
  for (var i = 0; i < offers.size(); i++) { var o = avvtConvert(offers.get(i)); if (o != null) { offers.set(i, o); n++; } }
  return n;
}

ItemEvents.entityInteracted(function (e) {
  var t = e.target;
  if (t == null || String(t.type) !== 'minecraft:villager') return;
  try {
    var n = avvtFixVillager(t);
    if (n > 0) console.info('[villager-trades] ' + n + ' offer(s) of a villager at ' + Math.round(t.x) + ' ' + Math.round(t.y) + ' ' + Math.round(t.z) + ' converted');
  } catch (err) { console.error('[villager-trades] villager offers: ' + err); }
});

// 1.4.0 review (03.12): Trade Cycling rerolls an unused villager's offers inside the open trade screen, without a new
// right-click — a librarian could be rolled to Mending and sold at the vanilla price. Every 10 ticks an open trade screen
// is checked; if it holds an offer to convert, the offers are fixed and the screen closed (reopening shows the new prices).
const AVVT_Menu = Java.loadClass('net.minecraft.world.inventory.MerchantMenu');
PlayerEvents.tick(function (e) {
  var p = e.player;
  if (p.tickCount % 10 !== 0) return;
  var menu = p.containerMenu;
  if (!(menu instanceof AVVT_Menu)) return;
  var n = 0;
  try {
    var offers = menu.getOffers();
    for (var i = 0; i < offers.size(); i++) { var o = avvtConvert(offers.get(i)); if (o != null) { offers.set(i, o); n++; } }
  } catch (err) { console.error('[villager-trades] open screen: ' + err); return; }
  if (n === 0) return;
  // closeContainer is not reachable from scripts on the live server (21.12: TypeError twice); try the known names, never fail
  try { p.closeContainer(); } catch (e1) { try { p.doCloseContainer(); } catch (e2) { try { p.closeMenu(); } catch (e3) {} } }
  p.server.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify({ text: 'Сделки жителя пересчитаны — откройте торговлю снова.', color: 'gray', italic: true }));
});
