// 1.7.0 (17.12.2026): the datapack Pool and Billiards gave way to the mod Pool Table. What the datapack left in an old world goes here:
// - its table is a crowd of invisible entities with tags swPool_*: they are refused when their chunk loads (trapdoors, chest and other blocks of the old
//   table are plain blocks, players take them down by hand);
// - its ~120 scoreboard objectives;
// - an old table (a chest with custom data) or cue (an unbreakable bow) in a player's inventory becomes the new item.
// The file may go once nobody has a world older than 1.7.0.
(function () {
  ['minecraft:item_display', 'minecraft:marker', 'minecraft:area_effect_cloud', 'minecraft:item_frame', 'minecraft:armor_stand'].forEach(function (type) {
    EntityEvents.spawned(type, function (e) {
      var it = e.entity.tags.iterator();
      while (it.hasNext()) if (String(it.next()).indexOf('swPool_') === 0) { e.cancel(); return; }
    });
  });

  ServerEvents.loaded(function (e) {
    try {
      var sb = e.server.scoreboard, old = [];
      sb.getObjectives().forEach(function (o) { var n = String(o.getName()); if (n.indexOf('swPool_') === 0 || n.indexOf('swMath') === 0) old.push(o); });
      old.forEach(function (o) { sb.removeObjective(o); });
      if (old.length) console.info('AvgustovStory: ' + old.length + ' scoreboard objectives of the old billiards removed');
    } catch (x) { console.error('old billiards, objectives: ' + x); }
  });

  var WOOD = { 2: 'oak_', 3: 'spruce_', 4: 'birch_', 7: 'dark_oak_', 8: 'cherry_' };
  var fresh = function (stack) {
    var id = String(stack.id); if (id !== 'minecraft:chest' && id !== 'minecraft:bow') return null;
    var d = stack.customData; if (!d) return null;
    if (id === 'minecraft:chest' && d.contains('swPool_table_core')) return Item.of('pooltable:' + (WOOD[d.getInt('swPool_rim_type')] || '') + 'pool_table', stack.count);
    return id === 'minecraft:bow' && d.contains('swPool_cuestick') ? Item.of('pooltable:cue') : null;
  };
  PlayerEvents.loggedIn(function (e) {
    try {
      var inv = e.player.inventory, n = 0;
      for (var i = 0; i < inv.containerSize; i++) { var f = fresh(inv.getItem(i)); if (f) { inv.setItem(i, f); n++; } }
      if (n) console.info('AvgustovStory: ' + n + ' old billiard items of ' + e.player.username + ' replaced');
    } catch (x) { console.error('old billiards, items: ' + x); }
  });
})();
