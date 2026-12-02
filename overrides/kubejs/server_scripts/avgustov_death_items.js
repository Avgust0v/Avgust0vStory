// AvgustovStory 1.3.2 (25.11.2026, user: «разбил свой гроб, амулеты не влезли и выпали, меня убил босс ещё раз, за 5 минут
// не успел вернуться — вещи пропали… можно ли увеличить время до 10 минут вещей на полу?»).
// Items lying near the place where a player died or broke a grave (Gravestone mod: break_pickup puts things back into the
// inventory and drops whatever does not fit) stay on the ground 10 minutes instead of vanilla 5. Only there: farms and
// mob drops elsewhere keep the vanilla time, so the world does not fill up with item entities.
// Accessories (Curios) no longer reach the grave at all: config/curios-server.toml keepCurios = "ON".
var AVDI_RADIUS = 16, AVDI_KEEP_MS = 30 * 60 * 1000, AVDI_LIFESPAN = 12000; // 12000 ticks = 10 minutes
var avdiSpots = []; // {dim, x, y, z, t}

function avdiMark(level, x, y, z) {
  var now = Date.now();
  avdiSpots = avdiSpots.filter(function (s) { return now - s.t < AVDI_KEEP_MS; });
  avdiSpots.push({ dim: String(level.dimension), x: x, y: y, z: z, t: now });
}

EntityEvents.death(function (e) {
  var ent = e.entity;
  if (!ent.isPlayer()) return;
  avdiMark(ent.level, ent.x, ent.y, ent.z);
});

BlockEvents.broken(function (e) {
  if (String(e.block.id).indexOf('gravestone:') !== 0) return;
  avdiMark(e.level, e.block.x + 0.5, e.block.y + 0.5, e.block.z + 0.5);
});

EntityEvents.spawned('minecraft:item', function (e) {
  if (!avdiSpots.length) return;
  var it = e.entity, dim = String(it.level.dimension), now = Date.now(), r2 = AVDI_RADIUS * AVDI_RADIUS;
  for (var i = 0; i < avdiSpots.length; i++) {
    var s = avdiSpots[i];
    if (s.dim !== dim || now - s.t > AVDI_KEEP_MS) continue;
    var dx = it.x - s.x, dy = it.y - s.y, dz = it.z - s.z;
    if (dx * dx + dy * dy + dz * dz <= r2) {
      try { if (it.lifespan < AVDI_LIFESPAN) it.lifespan = AVDI_LIFESPAN; } catch (err) { console.warn('[death items] ' + err); }
      return;
    }
  }
});
