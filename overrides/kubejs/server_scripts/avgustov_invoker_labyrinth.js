// ignored: true
// AvgustovStory 1.4.0 (02.12.2026, user: "Скрипт: в Лабиринте"): the Invoker waits at the top of every Labyrinth tower.
// Illager Invasion v21.1.6 puts its Invoker only in Woodland Mansion stair rooms (data marker "invoker" in
// woodland_mansion/1x2_c_stairs / 1x2_d_stairs), and the pack's Sparse Structures makes mansions four times rarer: on the
// live world the nearest one was 17 400 blocks away, while the quests ("Заклинатель", the Chronicle guard) and the
// Explorer's Compass hint point to the Labyrinth. Now the first time a player stands inside any piece of a Labyrinth
// (the underground halls or the tower), one Invoker is summoned on the top floor of that Labyrinth's tower, where the
// mod's own evoker and guards stand (tower.nbt: 16x62x21, mob floors at y 45 / 49 / 53 of the template).
// Once per Labyrinth (server persistentData "avinv_<chunkX>_<chunkZ>" of the structure start); mansions keep theirs.
const AVINV_RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
const AVINV_REG = Java.loadClass('net.minecraft.core.registries.Registries');
const AVINV_POS = Java.loadClass('net.minecraft.core.BlockPos');
var avinvStruct = null;

function avinvStructure(level) {
  if (avinvStruct == null) avinvStruct = level.registryAccess().registryOrThrow(AVINV_REG.STRUCTURE).get(AVINV_RL.parse('illagerinvasion:labyrinth'));
  return avinvStruct;
}
function avinvAir(level, x, y, z) { return /(^|:)(cave_|void_)?air$/.test(String(level.getBlock(x, y, z).id)); }

// 'none' (not in a Labyrinth) | 'done' (this one already has had its Invoker) | 'unloaded' (tower not loaded, try later)
// | 'spawned x y z'
function avinvCheck(level, pos) {
  var struct = avinvStructure(level);
  if (struct == null) return 'none';
  // getStructureWithPieceAt is overloaded (Structure / HolderSet / TagKey / Predicate) and KubeJS finds the call ambiguous,
  // so the (BlockPos, Structure) overload is picked by its signature
  var start = level.structureManager()['getStructureWithPieceAt(net.minecraft.core.BlockPos,net.minecraft.world.level.levelgen.structure.Structure)'](pos, struct);
  if (start == null || !start.isValid()) return 'none';
  var cp = start.getChunkPos(), key = 'avinv_' + cp.x + '_' + cp.z, pd = level.server.persistentData;
  if (pd.getBoolean(key)) return 'done';
  var bb = start.getPieces().get(0).getBoundingBox();
  var cx = Math.floor((bb.minX() + bb.maxX()) / 2), cz = Math.floor((bb.minZ() + bb.maxZ()) / 2), top = bb.minY() + 54;
  if (!level.isLoaded(new AVINV_POS(cx, top, cz))) return 'unloaded';
  // a standing spot on the top floor near the middle: two air blocks over a solid one
  var spot = null;
  for (var r = 0; r <= 4 && spot == null; r++) for (var dx = -r; dx <= r && spot == null; dx++) for (var dz = -r; dz <= r && spot == null; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (var dy = -2; dy <= 2; dy++) {
      var x = cx + dx, y = top + dy, z = cz + dz;
      if (avinvAir(level, x, y, z) && avinvAir(level, x, y + 1, z) && !avinvAir(level, x, y - 1, z)) { spot = [x, y, z]; break; }
    }
  }
  if (spot == null) spot = [cx, top, cz];
  level.server.runCommandSilent('execute in ' + String(level.dimension) + ' run summon illagerinvasion:invoker ' +
    (spot[0] + 0.5) + ' ' + spot[1] + ' ' + (spot[2] + 0.5) + ' {PersistenceRequired:1b}');
  pd.putBoolean(key, true);
  console.info('[invoker] Labyrinth at chunk ' + cp.x + ' ' + cp.z + ': Invoker summoned at ' + spot.join(' '));
  return 'spawned ' + spot.join(' ');
}

PlayerEvents.tick(function (e) {
  var p = e.player;
  if (p.tickCount % 100 !== 0 || p.isSpectator() || String(p.level.dimension) !== 'minecraft:overworld') return;
  var r;
  try { r = avinvCheck(p.level, p.blockPosition()); } catch (err) { console.error('[invoker] check for ' + p.username + ': ' + err); return; }
  if (r.indexOf('spawned') !== 0) return;
  var msg = JSON.stringify([{ text: 'Наверху башни Лабиринта ', color: 'dark_purple' },
    { text: 'проснулся Заклинатель', color: 'light_purple', bold: true }, { text: ' — вождь иллагеров ждёт гостей.', color: 'dark_purple' }]);
  p.server.players.forEach(function (q) { if (q.level == p.level && q.distanceToSqr(p) < 160 * 160) p.server.runCommandSilent('tellraw ' + q.username + ' ' + msg); });
});
