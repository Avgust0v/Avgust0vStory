// ignored: true
// 1.7.0 (16.12.2026): заменён модом avgustov_threat (mark/Birds.java). Файл есть на живом сервере 1.6.1, поэтому остаётся в сборке выключенным: так он заменит старый.
// Вернуть скрипту работу: убрать первую строку, мод тогда сам отойдёт (core/Sys.java).
// AvgustovStory 1.3.0 (25.11.2026, user: «спавнится слишком много птиц» — a problem since earlier versions).
// Fowl Play birds come from their own mob categories and from world generation, and pile up along explored rivers.
// Besides the lower caps and flock sizes in config/fowlplay.json5: a natural / chunk-generation spawn of a Fowl Play
// bird is refused when AVB_LIMIT birds are already within AVB_RADIUS blocks. checkSpawn runs before the mob enters the
// world, so saved birds and spawn eggs are never touched (cancelling EntityEvents.spawned for entities loaded from disk
// left ghost entities in the lookup in the boottest, so that is not used).
var AVB_LIMIT = 8, AVB_RADIUS = 48;
EntityEvents.checkSpawn(function (e) {
  var ent = e.entity;
  if (String(ent.type).indexOf('fowlplay:') !== 0) return;
  var n = 0;
  try {
    var box = Java.loadClass('net.minecraft.world.phys.AABB').ofSize(ent.position(), AVB_RADIUS * 2, AVB_RADIUS * 2, AVB_RADIUS * 2);
    ent.level.getEntities(ent, box).forEach(function (o) { if (String(o.type).indexOf('fowlplay:') === 0) n++; });
  } catch (err) { console.warn('[birds] ' + err); return; }
  // e.cancel() works by throwing KubeJS's EventExit: keep it outside the try
  if (n >= AVB_LIMIT) e.cancel();
});

// 1.4.1 (03.12.2026, user: «птиц стало ещё больше, не возле базы, а когда отлетаешь»): Fowl Play also adds birds that
// never pass the spawn event above — at world generation (NaturalSpawnerMixin; 564k chunks were pregenerated on 03.12)
// and from its own sparrow / pigeon spawners near villages (they call finalizeSpawn directly; confirmed on the boottest:
// a pregenerated area held Fowl Play birds with zero spawn events). So every 30 s the birds around each player are
// thinned to AVB_KEEP within AVB_THIN blocks (the whole ring where mobs spawn, 24–128): the farthest go first, birds
// closer than AVB_NEAR to any player are never removed (nobody sees them vanish), named, leashed, riding and tamed birds
// are kept. Same day, live server: `execute if entity @e[type=#fowlplay:birds,distance=..128]` gave 288, mostly ducks
// on the bay next to the base.
var AVB_KEEP = 20, AVB_NEAR = 24, AVB_THIN = 128;
function avbThin(lv, center, players) {
  var AABB = Java.loadClass('net.minecraft.world.phys.AABB'), list = [];
  lv.getEntities(null, AABB.ofSize(center, AVB_THIN * 2, 384, AVB_THIN * 2)).forEach(function (o) {
    if (String(o.type).indexOf('fowlplay:') !== 0) return;
    if (o.position().distanceToSqr(center) > AVB_THIN * AVB_THIN) return;
    if (o.hasCustomName() || o.isPassenger() || o.isVehicle()) return;
    try { if (o.isLeashed()) return; } catch (x) {}
    try { if (o.isTame && o.isTame()) return; } catch (x) {}
    list.push(o);
  });
  if (list.length <= AVB_KEEP) return 0;
  var d = function (o) { return o.position().distanceToSqr(center); };
  list.sort(function (a, b) { return d(b) - d(a); });
  var gone = 0, extra = list.length - AVB_KEEP;
  for (var i = 0; i < list.length && gone < extra; i++) {
    var o = list[i], close = false;
    for (var k = 0; k < players.length; k++) if (players[k].position().distanceToSqr(o.position()) < AVB_NEAR * AVB_NEAR) close = true;
    if (close) continue;
    o.discard(); gone++;
  }
  return gone;
}
var AVB_OOPS = false;
ServerEvents.tick(function (e) {
  if (e.server.tickCount % 600 !== 37) return;
  try {
    var ps = e.server.players, byLevel = {};
    ps.forEach(function (p) { var k = String(p.level.dimension); (byLevel[k] = byLevel[k] || []).push(p); });
    Object.keys(byLevel).forEach(function (k) {
      var arr = byLevel[k];
      arr.forEach(function (p) { avbThin(p.level, p.position(), arr); });
    });
  } catch (err) { if (!AVB_OOPS) { AVB_OOPS = true; console.warn('[birds] thin: ' + err); } }
});
