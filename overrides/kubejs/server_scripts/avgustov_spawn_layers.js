// ignored: true
// 1.7.0 (16.12.2026): заменён модом avgustov_threat (mark/SpawnRules.java, data/avgustov_threat/spawn_rules). На живом сервере 1.6.1 его нет, файл оставлен как запасной путь до выпуска.
// Вернуть скрипту работу: убрать первую строку, мод тогда сам отойдёт (core/Sys.java).
// AvgustovStory 1.6.2 (16.12.2026, user: «разнообразим мобов, которые спавнятся ночью и в пещерах»).
// A biome has one spawn list for the meadow and for the caves under it. tools/spawn_habitats.js puts bone spiders and cave spiders
// into the lists of ordinary surface biomes for the sake of their caves; this script keeps them below the ground there. Only natural
// spawns are asked about: spawners, structures, eggs and mobs already in the world are never touched.
// Burned and Dead Beard (Rotten Creatures) and the three "day" creepers of Creeper Overhaul (snowy, bamboo, mushroom) ignore the light of
// torches when they appear: they came into lit bases.
// Here they obey the same rule as every other monster: no block light at all (daylight does not matter).
// Bone spiders do walk about at night in the dark and dead forests, the wastelands and on the volcanoes.
const AVSL_DEPTH = 8;   // blocks under the surface (leaves do not count)
const AVSL_Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
const AVSL_OUTSIDE = {
  'earthmobsmod:bone_spider': ['minecraft:dark_forest', 'biomesoplenty:ominous_woods', 'biomesoplenty:dead_forest', 'biomesoplenty:old_growth_dead_forest',
    'biomesoplenty:wasteland', 'biomesoplenty:wasteland_steppe', 'biomesoplenty:volcano', 'biomesoplenty:volcanic_plains', 'terralith:volcanic_crater', 'terralith:volcanic_peaks'],
  'minecraft:cave_spider': []
};
const AVSL_LightLayer = Java.loadClass('net.minecraft.world.level.LightLayer');
const AVSL_NO_LIGHT = ['rottencreatures:burned', 'rottencreatures:dead_beard', 'creeperoverhaul:snowy_creeper', 'creeperoverhaul:bamboo_creeper', 'creeperoverhaul:mushroom_creeper'];
var AVSL_OOPS = false;
AVSL_NO_LIGHT.forEach(function (id) {
  EntityEvents.checkSpawn(id, function (e) {
    var lit = false;
    try {
      if (String(e.type) !== 'NATURAL') return;
      var lv = e.entity.level;
      lit = String(lv.dimension).indexOf('minecraft:overworld') >= 0 && Number(lv.getBrightness(AVSL_LightLayer.BLOCK, e.entity.blockPosition())) > 0;
    } catch (err) { if (!AVSL_OOPS) { AVSL_OOPS = true; console.error('[avgustov] spawn layers failed: ' + err); } return; }
    if (lit) e.cancel();
  });
});
Object.keys(AVSL_OUTSIDE).forEach(function (id) {
  EntityEvents.checkSpawn(id, function (e) {
    var out = false;
    try {
      if (String(e.type) !== 'NATURAL') return;
      var ent = e.entity, lv = ent.level, pos = ent.blockPosition();
      if (String(lv.dimension).indexOf('minecraft:overworld') < 0) return;
      if (lv.getHeight(AVSL_Height.MOTION_BLOCKING_NO_LEAVES, pos.getX(), pos.getZ()) - pos.getY() >= AVSL_DEPTH) return;
      out = AVSL_OUTSIDE[id].indexOf(String(lv.getBiome(pos).unwrapKey().get().location())) < 0;
    } catch (err) { if (!AVSL_OOPS) { AVSL_OOPS = true; console.error('[avgustov] spawn layers failed: ' + err); } return; }
    // e.cancel() works by throwing KubeJS's EventExit: keep it outside the try
    if (out) e.cancel();
  });
});
