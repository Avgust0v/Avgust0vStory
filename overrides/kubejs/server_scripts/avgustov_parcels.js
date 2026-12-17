// ignored: true
// AvgustovStory 1.4.0 (03.12.2026, user: "Наши фичи на KubeJS"; the analysis of the guild's play: it plays from
// adventures, and the economy had nothing to spend on): «Посылка Предтеч» — a supply cache for trips.
// A parcel is announced 600-1500 blocks from a random player in the overworld (inside the world border), with a map
// waypoint for everyone online (and for those who log in later).
// Nothing is generated in advance: the blocks are placed only when a player comes within 48 blocks and the chunk is
// already loaded, so the parcel never forces chunk generation on the main thread. The cache is a barrel next to a signal
// fire whose smoke column is visible from afar. State: server persistentData avpc_* (one parcel at a time).
// 03.12 (idea from FTB Skies 2: Aero and Raft Tuah — cargo that only a ship reaches): every third parcel hangs in the sky
// at Y 190-240 on a 3x3 platform, with richer loot; it counts as found only within 12 blocks of its height.
// 1.4.1 (03.12.2026 night, user: «аирдроп пореже… лут поинтереснее… может спустя время пропадать? странно, когда он
// парит над водой»; quiz: «Раз в 4 часа онлайна», «Материалы следующей эпохи», «Убирать + только суша»):
// - a new parcel every 4 hours of online time (only time with somebody on counts); an unfound one is withdrawn then;
// - loot avgustov:parcel/era<t>[_sky] (tools/parcel_loot.js): materials of the guild's NEXT era, t = the first era quest
//   of the ladder below that the guild of the chosen player has not done (FTB team data, as Ratibor does);
// - only on land: the biome is computed from the generator without loading the chunk (getUncachedNoiseBiome); oceans,
//   rivers and beaches are skipped, and a ground parcel whose spot turns out to be water moves to dry land nearby;
// - 10 minutes after it is found the parcel disappears (what was left in the barrel drops), a withdrawn one at once; the
//   removal waits until the chunk is loaded and only removes our own blocks (avpc_rm queue).
// 1.6.2: 800-4000 blocks (was 600-1500; user: «Надо сделать так что бы хотелось за ним полететь, пусть даже спавнит до 4к
// блоков»): the farther, the more crates (avpcCrates)
const AVPC_EVERY_MS = 4 * 3600 * 1000, AVPC_GONE_MS = 10 * 60 * 1000, AVPC_MIN = 800, AVPC_MAX = 4000;
const AVPC_SEAL_MS = 20 * 60 * 1000; // a parcel found this long ago is unsealed and removed even if a guard is still alive
const AVPC_HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
const AVPC_POS = Java.loadClass('net.minecraft.core.BlockPos');
const AVPC_WET = { 'minecraft:is_ocean': 1, 'minecraft:is_deep_ocean': 1, 'minecraft:is_river': 1, 'minecraft:is_beach': 1 };
// era ladder (andesite, brass, factory, rails, steel, war, space): quest ids of a_start, b_brass, f_start, r_start,
// s_start, w_start, sp_start — printed by tools/parcel_loot.js
const AVPC_ERA_Q = ['6ECC7C838BBEE14E', '2C8F1AF81F0DCA24', '5EB3BA9F3F56F287', '49C8E1C2CB9DF78F', '6596D173AF641EF6', '130148D3B8439F46', '1C133A562A6AA6C2'];
// 1.6.2 (12.12.2026, user: «аир дропы… сделаны не качественно, это просто ящик и костёр, я бы сделал им оформление,
// например в воздухе на воздушном шаре»; then «Перепроверь их дизайн а так же добавь и для наземных дропов. Можно добавить
// им охрану ещё»): every parcel is a hot-air balloon (designs checked on isometric renders, tools/balloon_preview.js).
// Common: a bamboo basket (5x5, rim one block high, so it can be climbed into), the signal campfire on a hay bale in the
// middle is the burner, the barrel stands next to it, lanterns on the rim.
// - Sky (avpcSkyDesign): ropes from the basket corners hold an envelope of Aeronautics envelope blocks shaped as an
//   inverted teardrop (narrow mouth, widest at two thirds, round crown; about 10 wide and 13 high, hollow, a vent on top:
//   the smoke column goes up through it) in 8 gores of two colours, centred on the sides and the corners, so each stripe
//   narrows towards the crown and the mouth like real gores. Ballast bags hang on the rim, a rope with a lantern under it.
// - Ground (avpcGroundDesign): a balloon that came down — the basket on the ground, the half-deflated envelope lying on its
//   side along one of 4 directions (gores run from its mouth to the crown), ropes from the basket to its mouth, ballast
//   bags thrown out around. Its blocks follow the terrain (entries with 'f': dy counts from the first free block of that
//   column), the spot is chosen flat and open (avpcGroundSite).
// Offsets are from the hay bale (basket level). Everything is placed only into air or plants (terrain, trees and builds
// stay); the removal takes back only blocks that are still ours (lanterns first, so they do not drop), and the decoration
// gives no drops while the parcel exists (BlockEvents.broken below): no free iron, wool or envelopes from a balloon.
const AVPC_COLORS = [['red', 'white'], ['blue', 'yellow'], ['orange', 'white'], ['purple', 'yellow'], ['green', 'white'], ['cyan', 'light_gray'],
  ['yellow', 'orange'], ['blue', 'orange'], ['gray', 'red'], ['purple', 'magenta'], ['red', 'black']];
// 1.6.2 (12.12.2026, user: «Давай ещё улучшим аир дропы, добавим разнообразности, больше защиты больше лута»): six cargo
// types, each with its balloon colours, its guard and its loot pool (tools/parcel_loot.js: avgustov:parcel/<type>/era<t>).
// fac: who guards it on the ground (a function of the tier for mixed ones); in the sky it is always shooters in the basket.
const AVPC_TYPES = {
  supply: { name: 'Обоз снабжения', minT: 0, w: 30, cols: [0, 1, 2, 3, 4, 5], hint: 'припасы, еда и аптечки', fac: function (t) { return t >= 2 && Math.random() < 0.35 ? 'tribe' : 'marauders'; } },
  treasury: { name: 'Казна Предтеч', minT: 0, w: 15, cols: [6], hint: 'монеты, изумруды и золото', fac: function (t) { return 'marauders'; } },
  engineer: { name: 'Инженерный груз', minT: 0, w: 20, cols: [7, 5], hint: 'детали следующей эпохи', fac: function (t) { return t >= 2 && Math.random() < 0.5 ? 'tribe' : 'marauders'; } },
  arsenal: { name: 'Арсенал', minT: 1, w: 15, cols: [8], hint: 'зачарованное оружие и броня', fac: function (t) { return 'marauders'; } },
  arcane: { name: 'Груз алхимиков', minT: 2, w: 12, cols: [9], hint: 'зачарованные книги, опыт и зелья', fac: function (t) { return 'coven'; } },
  nether: { name: 'Груз из Незера', minT: 3, w: 12, cols: [10], hint: 'стержни ифрита, кварц, золото и незерит', fac: function (t) { return 'bastion'; } }
};
const AVPC_FAC_NAMES = { marauders: 'мародёры', tribe: 'воины Солнечного племени', coven: 'заклинатели ковена', bastion: 'изгнанники бастиона' };
function avpcPickType(t, last) {
  var pool = [], sum = 0;
  for (var k in AVPC_TYPES) if (AVPC_TYPES[k].minT <= t && k !== last) { pool.push(k); sum += AVPC_TYPES[k].w; }
  var r = Math.random() * sum;
  for (var i = 0; i < pool.length; i++) { r -= AVPC_TYPES[pool[i]].w; if (r < 0) return pool[i]; }
  return 'supply';
}
// distance band from the player it was announced near: 0 under 1800 blocks, 1 under 3000, 2 beyond
function avpcBand(d) { return d >= 3000 ? 2 : d >= 1800 ? 1 : 0; }
// crates in the basket: 1 barrel near, 2 far or in the sky, 3 barrels and the «сундук Предтеч» (code 4) beyond that
function avpcCrates(band, sky) { var r = band + (sky ? 1 : 0); return r >= 2 ? 4 : r + 1; }
function avpcType(pd) { var k = pd.contains('avpc_type') ? String(pd.getString('avpc_type')) : ''; return AVPC_TYPES[k] ? k : 'supply'; }
function avpcSetCargo(pd, type, crates, t) {
  pd.putString('avpc_type', type); pd.putInt('avpc_crates', crates); pd.putString('avpc_fac', AVPC_TYPES[type].fac(t));
}
function avpcCratesText(c) { return c >= 4 ? 'В корзине три бочки и сундук Предтеч.' : c === 3 ? 'В корзине три бочки.' : c === 2 ? 'В корзине две бочки.' : 'В корзине одна бочка.'; }
const AVPC_PROFILE = [2.9, 3.5, 4.0, 4.4, 4.7, 4.9, 5.0, 4.9, 4.6, 4.1, 3.3, 2.2]; // envelope radius per layer above the mouth
const AVPC_LYING = [2.2, 2.9, 3.5, 4.0, 4.4, 4.6, 4.7, 4.6, 4.3, 3.8, 3.0, 1.9];  // lying envelope radius, mouth to crown
const AVPC_ROPE = 'farmersdelight:rope';
function avpcBasket(add, crates) {
  var dx, dz, c = crates || 1;
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) add(dx, -1, dz, 'minecraft:bamboo_mosaic');
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) add(dx, 0, dz, 'minecraft:bamboo_mosaic');
  add(0, 0, 0, 'minecraft:hay_block'); add(0, 1, 0, 'minecraft:campfire[signal_fire=true,lit=true]');
  // crates on the inner edge cells (the corners are kept for the sky shooters)
  [[1, 0], [-1, 0], [0, 1]].forEach(function (q, i) { if (i < Math.min(3, c)) add(q[0], 0, q[1], '#barrel'); });
  if (c >= 4) add(0, 0, -1, '#chest');
  [[0, 2], [0, -2], [2, 0], [-2, 0]].forEach(function (q) { add(q[0], 1, q[1], 'minecraft:lantern[hanging=false]'); });
}
function avpcSkyDesign(col, crates) {
  var b = [], c = AVPC_COLORS[col] || AVPC_COLORS[0], env = function (i) { return 'aeronautics:' + c[i] + '_envelope'; };
  var add = function (dx, dy, dz, st) { b.push([dx, dy, dz, st]); };
  var dx, dz, h, L = AVPC_PROFILE.length;
  avpcBasket(add, crates);
  [[0, 3], [0, -3], [3, 0], [-3, 0]].forEach(function (q) { add(q[0], 0, q[1], 'farmersdelight:rice_bag'); });
  [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(function (q) { for (var y = 1; y <= 4; y++) add(q[0], y, q[1], AVPC_ROPE); });
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) add(dx, 5, dz, env(0));
  for (h = 0; h < L; h++) {
    var r = AVPC_PROFILE[h], cap = h === L - 1, R = Math.ceil(r);
    for (dx = -R; dx <= R; dx++) for (dz = -R; dz <= R; dz++) {
      var d = Math.sqrt(dx * dx + dz * dz);
      if (d > r + 0.01 || (cap ? d === 0 : d <= r - 1.1)) continue;
      add(dx, 6 + h, dz, env(cap ? 0 : ((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 2));
    }
  }
  for (var y = -2; y >= -6; y--) add(2, y, 2, AVPC_ROPE);
  add(2, -7, 2, 'minecraft:lantern[hanging=true]');
  return b;
}
function avpcGroundDesign(col, dir, crates) {
  var b = [], c = AVPC_COLORS[col] || AVPC_COLORS[0], env = function (i) { return 'aeronautics:' + c[i] + '_envelope'; };
  var add = function (dx, dy, dz, st, f) { b.push(f ? [dx, dy, dz, st, 'f'] : [dx, dy, dz, st]); };
  var uv = function (u, v, dy, st) { var p = avpcRot(u, v, dir); add(p[0], dy, p[1], st, true); };
  avpcBasket(add, crates);
  [-2, 2].forEach(function (v) { for (var u = 3; u <= 4; u++) uv(u, v, 0, AVPC_ROPE); });
  var L = AVPC_LYING.length, top = {}, i, v;
  for (i = 0; i < L; i++) for (v = -5; v <= 5; v++) {
    var r = AVPC_LYING[i]; if (Math.abs(v) > r) continue;
    top[i + ',' + v] = Math.max(1, Math.round(0.65 * Math.sqrt(r * r - v * v) + 0.3));
  }
  for (i = 0; i < L; i++) for (v = -5; v <= 5; v++) {
    var t = top[i + ',' + v]; if (!t) continue;
    for (var y = 0; y < t; y++) {
      // a hollow shell: only blocks that show (the top of the column or a side next to a lower column)
      var shows = y === t - 1 || [[i + 1, v], [i - 1, v], [i, v + 1], [i, v - 1]].some(function (q) { return (top[q[0] + ',' + q[1]] || 0) <= y; });
      if (!shows) continue;
      var k = (i === 0 || i === L - 1) ? 0 : ((Math.round(Math.atan2(y + 0.5, v) / (Math.PI / 6)) % 2) + 2) % 2;
      uv(5 + i, v, y, env(k));
    }
  }
  [[-3, -1], [-3, 1], [-1, -3], [1, 3]].forEach(function (q) { uv(q[0], q[1], 0, 'farmersdelight:rice_bag'); });
  return b;
}
// local (u along the envelope, v across) -> world offsets for direction 0..3
function avpcRot(u, v, dir) { return [[u, v], [-v, u], [-u, -v], [v, -u]][dir & 3]; }
// the 1.6.2 test build (v2 in the removal queue): an upright balloon for both kinds, chains instead of ropes
function avpcDesignV2(sky) {
  var b = [], add = function (dx, dy, dz, st) { b.push([dx, dy, dz, st]); }, dx, dz, h, P = [3.2, 4.0, 4.5, 4.7, 4.7, 4.5, 4.0, 3.2, 2.2, 1.2];
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) add(dx, -1, dz, 'minecraft:bamboo_mosaic');
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) add(dx, 0, dz, 'minecraft:bamboo_mosaic');
  add(0, 0, 0, 'minecraft:hay_block'); add(1, 0, 0, '#barrel'); add(0, 1, 0, 'minecraft:campfire');
  [[0, 2], [0, -2], [2, 0], [-2, 0]].forEach(function (q) { add(q[0], 1, q[1], 'minecraft:lantern'); });
  [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(function (q) { for (var y = 1; y <= 4; y++) add(q[0], y, q[1], 'minecraft:chain'); });
  for (dx = -2; dx <= 2; dx++) for (dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) add(dx, 5, dz, '#envelope');
  for (h = 0; h < P.length; h++) for (dx = -5; dx <= 5; dx++) for (dz = -5; dz <= 5; dz++) {
    var d = Math.sqrt(dx * dx + dz * dz), cap = h === P.length - 1;
    if (d > P[h] + 0.01 || (cap ? d === 0 : d <= P[h] - 1.1)) continue;
    add(dx, 6 + h, dz, '#envelope');
  }
  if (sky) { for (var y = -2; y >= -6; y--) add(2, y, 2, 'minecraft:chain'); add(2, -7, 2, 'minecraft:lantern'); }
  return b;
}

// once per player and parcel (server persistentData avpc_wp = the uuids that already have it); the dimension comes from
// 'execute in' (review 03.12: FTB Chunks 2101.1.24 takes no trailing dimension argument)
function avpcWaypoint(s, p, x, z, y) {
  var pd = s.persistentData, got = pd.contains('avpc_wp') ? String(pd.getString('avpc_wp')) : '', id = String(p.uuid);
  if (got.indexOf(id) >= 0) return;
  s.runCommandSilent('execute in minecraft:overworld as ' + p.username + ' run ftbchunks waypoint add "Посылка Предтеч" ' + x + ' ' + (y || 80) + ' ' + z);
  pd.putString('avpc_wp', got + id + ';');
}
function avpcTell(s, p, x, z, fresh, y) {
  var d = Math.round(Math.sqrt(Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2))), pd = s.persistentData, ty = AVPC_TYPES[avpcType(pd)];
  var crates = pd.contains('avpc_crates') ? pd.getInt('avpc_crates') : 1, fac = pd.contains('avpc_fac') ? String(pd.getString('avpc_fac')) : 'marauders';
  s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' },
    { text: fresh ? (y ? 'Воздушный шар Предтеч с посылкой висит в небе: ' : 'Воздушный шар Предтеч с посылкой упал на землю: ') : 'Посылка Предтеч всё ещё ждёт: ', color: 'gold' },
    { text: x + (y ? ' ' + y + ' ' : ' ~ ') + z, color: 'yellow' },
    { text: ' (≈' + d + ' блоков от вас, метка на карте).\n', color: 'gray' },
    { text: '  Груз: ', color: 'gray' }, { text: ty.name, color: 'gold' }, { text: ' — ' + ty.hint + '. ', color: 'gray' },
    { text: avpcCratesText(crates), color: crates >= 4 ? 'light_purple' : 'yellow' },
    { text: '\n  ' + (y ? 'Без корабля или шара не достать. В корзине засели стрелки с командиром.' : 'Стерегут ' + AVPC_FAC_NAMES[fac] + ' с капитаном.') + ' Пока охрана жива, груз заперт.', color: 'gray' }]));
}
// the guild's next era for the parcel loot: index of the first ladder quest its team has not done (1 when unknown)
function avpcTier(p) {
  try {
    if (typeof RTB_TEAMS === 'undefined' || typeof rtbQuest !== 'function') return 1;
    var team = RTB_TEAMS.api().getManager().getTeamForPlayer(p);
    if (!team.isPresent()) return 1;
    var td = RTB_SQF.INSTANCE.getOrCreateTeamData(team.get().getId());
    for (var i = 0; i < AVPC_ERA_Q.length; i++) { var q = rtbQuest(AVPC_ERA_Q[i]); if (q != null && !td.isCompleted(q)) return i; }
    return AVPC_ERA_Q.length;
  } catch (err) { console.warn('[parcels] era of ' + p.username + ': ' + err); return 1; }
}
// land only: the generator's biome at the spot, without loading or generating the chunk. Its tags are read as a list:
// Holder.is(TagKey) cannot be called from KubeJS (boottest 03.12: it converts the TagKey to an id and the error escapes
// try/catch, aborting the whole tick handler).
function avpcLand(lvl, x, z) {
  try {
    var tags = lvl.getUncachedNoiseBiome(x >> 2, 16, z >> 2).tags().toList(), wet = false;
    tags.forEach(function (t) { if (AVPC_WET[String(t.location())]) wet = true; });
    return !wet;
  } catch (err) { console.warn('[parcels] biome check: ' + err); return true; }
}
// removal queue: entries 'due|x|y|z|sky|v[|col|dir|pid|crates|type|found|waited]' separated by ';'. v 1: the old 3x3 cache, 2: the 1.6.2 test
// balloon, 3: avpcSkyDesign / avpcGroundDesign with the colours, the direction and the id of its guard (squad owner 'p<pid>')
function avpcQueueRemove(pd, due, x, y, z, sky, v, extra) {
  var q = pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '';
  pd.putString('avpc_rm', q + due + '|' + x + '|' + y + '|' + z + '|' + (sky ? 1 : 0) + '|' + (v || 1) + (extra ? '|' + extra : '') + ';');
}
function avpcExtra(pd) {
  return pd.contains('avpc_v') && pd.getInt('avpc_v') >= 3 ? pd.getInt('avpc_col') + '|' + pd.getInt('avpc_dir') + '|' + String(pd.getString('avpc_pid')) + '|' + (pd.contains('avpc_crates') ? pd.getInt('avpc_crates') : 1) + '|' + avpcType(pd) : '';
}
// Lootr turns a barrel with a loot table into its own lootr:lootr_barrel (loot per player) within a tick of placing it
function avpcIsOurs(want, id) {
  if (want.indexOf('envelope') >= 0) return /^aeronautics:[a-z_]+_envelope$/.test(id);
  return id === want || (want === 'minecraft:barrel' && id === 'lootr:lootr_barrel') || (want === 'minecraft:chest' && id === 'lootr:lootr_chest');
}
// take back the blocks of a design that are still ours; terrain-following entries are looked for in their column
function avpcTakeBack(s, lvl, x, y, z, des) {
  var first = [], rest = [], done = {};
  des.forEach(function (e) { (e[3].indexOf('lantern') >= 0 ? first : rest).push(e); });
  first.concat(rest).forEach(function (e) {
    var want = e[3] === '#barrel' ? 'minecraft:barrel' : e[3] === '#chest' ? 'minecraft:chest' : e[3].split('[')[0], px = x + e[0], pz = z + e[2], ys = [];
    if (e[4] === 'f') {
      var key = px + ',' + pz + ',' + want; if (done[key]) return; done[key] = true;
      for (var yy = y - 10; yy <= y + 10; yy++) ys.push(yy);
    } else ys.push(y + e[1]);
    ys.forEach(function (py) {
      var id = String(lvl.getBlock(px, py, pz).id);
      // a plain barrel drops what is left in it; a Lootr barrel keeps loot per player, nothing is left in the block
      if (avpcIsOurs(want, id)) s.runCommandSilent('execute in minecraft:overworld run setblock ' + px + ' ' + py + ' ' + pz + ' minecraft:air' + (id === 'minecraft:barrel' || id === 'minecraft:chest' ? ' destroy' : ''));
    });
  });
}
function avpcRemoveDue(s, now) {
  var pd = s.persistentData; if (!pd.contains('avpc_rm')) return;
  var q = String(pd.getString('avpc_rm')); if (q === '') return;
  var lvl = s.overworld(), left = '';
  q.split(';').forEach(function (it) {
    if (it === '') return;
    var a = it.split('|'), due = Number(a[0]), x = Number(a[1]), y = Number(a[2]), z = Number(a[3]), sky = a[4] === '1', v = Number(a[5] || 1);
    var r = v >= 3 && !sky ? 17 : v >= 2 ? 5 : 1, loaded = true;
    [[-r, -r], [-r, r], [r, -r], [r, r]].forEach(function (c) { if (!lvl.isLoaded(new AVPC_POS(x + c[0], y, z + c[1]))) loaded = false; });
    if (now < due || !loaded) { left += it + ';'; return; }
    var at = function (dx, dy, dz) { return String(lvl.getBlock(x + dx, y + dy, z + dz).id); };
    var run = function (c) { s.runCommandSilent('execute in minecraft:overworld run ' + c); };
    if (v >= 3) {
      var col = Number(a[6] || 0), dir = Number(a[7] || 0), pid = a[8] || '', crates = Number(a[9] || 1);
      // a found parcel waits while its guard is alive (the crates are sealed), at most AVPC_SEAL_MS after it was found
      // (a[11]); once the guard is dead it stays 5 more minutes (a[12] 'w': it has waited for the fight)
      var found = Number(a[11] || 0);
      while (a.length < 13) a.push('');
      var force = now === Infinity; // /avparcel clear and withdrawals remove at once
      if (!force && pid && found && now < found + AVPC_SEAL_MS && avpcGuardsLeft(s, pid, x, y, z) > 0) { a[0] = String(now + 30000); a[12] = 'w'; left += a.join('|') + ';'; return; }
      if (!force && a[12] === 'w') { a[0] = String(now + 5 * 60000); a[12] = ''; left += a.join('|') + ';'; return; }
      avpcTakeBack(s, lvl, x, y, z, sky ? avpcSkyDesign(col, crates) : avpcGroundDesign(col, dir, crates));
      var gone = pid && typeof avsqDiscard === 'function' ? avsqDiscard(s, 'p' + pid, x, y, z, 64) : 0;
      console.info('[parcels] balloon removed at ' + x + ' ' + y + ' ' + z + (gone ? ', guards left: ' + gone : ''));
      return;
    }
    if (v === 2) { avpcTakeBack(s, lvl, x, y, z, avpcDesignV2(sky)); console.info('[parcels] test balloon removed at ' + x + ' ' + y + ' ' + z); return; }
    // the barrel is destroyed with drops, so whatever was left in it falls out; the rest just goes
    if (at(0, 0, 0) === 'minecraft:barrel') run('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air destroy');
    else if (at(0, 0, 0) === 'lootr:lootr_barrel') run('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air');
    if (at(1, 1, 0) === 'minecraft:campfire') run('setblock ' + (x + 1) + ' ' + (y + 1) + ' ' + z + ' minecraft:air');
    if (at(1, 0, 0) === 'minecraft:hay_block') run('setblock ' + (x + 1) + ' ' + y + ' ' + z + ' minecraft:air');
    if (sky) run('fill ' + (x - 1) + ' ' + (y - 1) + ' ' + (z - 1) + ' ' + (x + 1) + ' ' + (y - 1) + ' ' + (z + 1) + ' minecraft:air replace minecraft:spruce_planks');
    console.info('[parcels] removed at ' + x + ' ' + y + ' ' + z);
  });
  pd.putString('avpc_rm', left);
}
// squad owners still in play (avgustov_squads.js discards guards whose parcel is gone): the placed parcel and the queue
function avpcLiveOwners(s) {
  var pd = s.persistentData, out = [];
  if (pd.contains('avpc_at') && String(pd.getString('avpc_at')) !== '' && pd.getBoolean('avpc_placed') && pd.contains('avpc_pid')) out.push('p' + pd.getString('avpc_pid'));
  (pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '').split(';').forEach(function (it) { var a = it.split('|'); if (a.length >= 9 && a[8]) out.push('p' + a[8]); });
  return out;
}
// is x y z within the reach of a placed or queued balloon (for the no-drop rule)
function avpcNearParcel(s, x, y, z) {
  var pd = s.persistentData, hit = false;
  var test = function (px, py, pz) { if (Math.abs(x - px) <= 18 && Math.abs(z - pz) <= 18 && y >= py - 10 && y <= py + 20) hit = true; };
  if (pd.contains('avpc_at') && String(pd.getString('avpc_at')) !== '' && pd.getBoolean('avpc_placed') && pd.contains('avpc_py')) {
    var c = String(pd.getString('avpc_at')).split(' '); test(Number(c[0]), pd.getInt('avpc_py'), Number(c[1]));
  }
  (pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '').split(';').forEach(function (it) { var a = it.split('|'); if (a.length >= 6 && Number(a[5]) >= 2) test(Number(a[1]), Number(a[2]), Number(a[3])); });
  return hit;
}
// guards of parcel pid still alive near its basket
function avpcGuardsLeft(s, pid, x, y, z) { return typeof avsqOwned === 'function' ? avsqOwned(s, 'p' + pid, x, y, z, 40).length : 0; }
// the balloon whose basket holds x y z (placed or queued, v3): {x, y, z, pid, found, sky, type}; null when none
function avpcBasketAt(s, x, y, z) {
  var pd = s.persistentData, hit = null;
  var test = function (px, py, pz, pid, found, sky, type) { if (!hit && pid && Math.abs(x - px) <= 2 && Math.abs(z - pz) <= 2 && y >= py - 1 && y <= py + 1) hit = { x: px, y: py, z: pz, pid: pid, found: found, sky: sky, type: type }; };
  if (pd.contains('avpc_at') && String(pd.getString('avpc_at')) !== '' && pd.getBoolean('avpc_placed') && pd.contains('avpc_py') && pd.contains('avpc_pid')) {
    var c = String(pd.getString('avpc_at')).split(' ');
    test(Number(c[0]), pd.getInt('avpc_py'), Number(c[1]), String(pd.getString('avpc_pid')), 0, pd.contains('avpc_y') && pd.getInt('avpc_y') > 0, avpcType(pd));
  }
  (pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '').split(';').forEach(function (it) { var a = it.split('|'); if (a.length >= 9 && a[8]) test(Number(a[1]), Number(a[2]), Number(a[3]), a[8], Number(a[11] || 0), a[4] === '1', a[10] || ''); });
  return hit;
}
// quest advancements (quest_generator/gen/parcels.js) for the players within 96 blocks of x z
function avpcGrant(s, x, z, adv) {
  s.players.forEach(function (p) { if (String(p.level.dimension) === 'minecraft:overworld' && Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2) < 96 * 96) s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:parcel/' + adv); });
}
// sealed: the guard is alive (a found parcel unseals AVPC_SEAL_MS after it was found, whatever happens)
function avpcSealed(s, b) { return b != null && !(b.found && Date.now() > b.found + AVPC_SEAL_MS) && avpcGuardsLeft(s, b.pid, b.x, b.y, b.z) > 0; }
// called by avgustov_squads.js when a parcel guard dies: tell the players nearby when it was the last one
function avpcOnGuardDeath(s, m) {
  var owner = String(m.persistentData.getString('avsqOwner')); if (owner.charAt(0) !== 'p') return;
  var pid = owner.substring(1), pd = s.persistentData, at = null;
  if (pd.contains('avpc_pid') && String(pd.getString('avpc_pid')) === pid && pd.contains('avpc_py')) at = [String(pd.getString('avpc_at')).split(' ')[0], pd.getInt('avpc_py'), String(pd.getString('avpc_at')).split(' ')[1]];
  (pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '').split(';').forEach(function (it) { var a = it.split('|'); if (a.length >= 9 && a[8] === pid) at = [a[1], a[2], a[3]]; });
  if (at == null || at[0] === undefined || at[0] === '') return;
  var x = Number(at[0]), y = Number(at[1]), z = Number(at[2]), left = avpcGuardsLeft(s, pid, x, y, z);
  var role = String(m.persistentData.getString('avsqRole')), msg = null;
  if (role === 'captain') avpcGrant(s, x, z, 'captain');
  if (left === 0) { avpcGrant(s, x, z, 'cleared'); console.info('[parcels] guard of ' + pid + ' is dead'); }
  if (left === 0) msg = [{ text: '✉ ', color: 'gold' }, { text: 'Охрана посылки перебита — груз открыт!', color: 'green' }];
  else if (role === 'captain') msg = [{ text: '✉ ', color: 'gold' }, { text: (m.getCustomName() ? m.getCustomName().getString() : 'Капитан') + ' пал. Осталось охраны: ' + left + '.', color: 'yellow' }];
  if (!msg) return;
  s.players.forEach(function (p) { if (String(p.level.dimension) === 'minecraft:overworld' && Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2) < 96 * 96) s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(msg)); });
}
// withdraw the current parcel (if any): a placed one is removed at once
function avpcWithdraw(s, why) {
  var pd = s.persistentData;
  if (!pd.contains('avpc_at') || String(pd.getString('avpc_at')) === '') return;
  var at = String(pd.getString('avpc_at')).split(' ');
  if (pd.getBoolean('avpc_placed') && pd.contains('avpc_py'))
    avpcQueueRemove(pd, 0, Number(at[0]), pd.getInt('avpc_py'), Number(at[1]), pd.contains('avpc_y') && pd.getInt('avpc_y') > 0, pd.contains('avpc_v') ? pd.getInt('avpc_v') : 1, avpcExtra(pd));
  pd.putString('avpc_at', '');
  console.info('[parcels] withdrawn (' + why + ') at ' + at.join(' '));
}
// announce a new parcel near a random overworld player; returns 'x z' or null
function avpcCreate(s) {
  var lvl = s.overworld(), ps = [];
  s.players.forEach(function (p) { if (!p.isSpectator() && String(p.level.dimension) === 'minecraft:overworld') ps.push(p); });
  if (!ps.length) return null;
  var p = ps[Math.floor(Math.random() * ps.length)], half = lvl.getWorldBorder().getSize() / 2 - 200;
  var cx = lvl.getWorldBorder().getCenterX(), cz = lvl.getWorldBorder().getCenterZ();
  for (var i = 0; i < 40; i++) {
    var a = Math.random() * Math.PI * 2, r = AVPC_MIN + Math.random() * (AVPC_MAX - AVPC_MIN);
    var x = Math.round(p.x + Math.cos(a) * r), z = Math.round(p.z + Math.sin(a) * r);
    if (Math.abs(x - cx) > half || Math.abs(z - cz) > half) continue;
    var near = false;
    s.players.forEach(function (q) { if (Math.pow(q.x - x, 2) + Math.pow(q.z - z, 2) < 300 * 300) near = true; });
    if (near || !avpcLand(lvl, x, z)) continue;
    var pd = s.persistentData, n = pd.contains('avpc_n') ? pd.getInt('avpc_n') : 0;
    var y = n % 3 === 2 ? 190 + Math.floor(Math.random() * 51) : 0, t = avpcTier(p);
    var old = pd.contains('avpc_at') && String(pd.getString('avpc_at')) !== '';
    if (old) avpcWithdraw(s, 'replaced by a new one');
    pd.putInt('avpc_n', n + 1); pd.putInt('avpc_y', y); pd.putInt('avpc_t', t);
    avpcSetCargo(pd, avpcPickType(t, pd.contains('avpc_type') ? String(pd.getString('avpc_type')) : ''), avpcCrates(avpcBand(r), y > 0), t);
    pd.putString('avpc_at', x + ' ' + z); pd.putLong('avpc_since', Date.now()); pd.putBoolean('avpc_placed', false); pd.putString('avpc_wp', '');
    s.players.forEach(function (q) {
      if (old) s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' }, { text: 'Прежнюю посылку Предтеч так никто и не забрал — она исчезла.', color: 'gray' }]));
      avpcWaypoint(s, q, x, z, y); avpcTell(s, q, x, z, true, y);
    });
    console.info('[parcels] announced at ' + x + ' ' + z + (y ? ' in the sky at Y ' + y : '') + ', era tier ' + t + ', ' + avpcType(pd) + ', crates ' + pd.getInt('avpc_crates') + ', ' + Math.round(r) + ' blocks (near ' + p.username + ')');
    return x + ' ' + z;
  }
  return null;
}
// a ground parcel must not stand on water: the nearest dry column within 24 blocks, or null
function avpcDry(lvl, x, z) {
  for (var r = 0; r <= 24; r += 2) for (var dx = -r; dx <= r; dx += 2) for (var dz = -r; dz <= r; dz += 2) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    var px = x + dx, pz = z + dz;
    if (!lvl.isLoaded(new AVPC_POS(px, 64, pz)) || !lvl.isLoaded(new AVPC_POS(px + 1, 64, pz))) continue;
    var h = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, px, pz), h2 = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, px + 1, pz);
    if (lvl.getFluidState(new AVPC_POS(px, h - 1, pz)).isEmpty() && lvl.getFluidState(new AVPC_POS(px + 1, h2 - 1, pz)).isEmpty()) return [px, pz];
  }
  return null;
}
// the first free block of a column for a terrain-following entry, null over water or lava
function avpcFree(lvl, x, z) {
  if (!lvl.isLoaded(new AVPC_POS(x, 64, z))) return null;
  var h = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, x, z);
  return lvl.getFluidState(new AVPC_POS(x, h - 1, z)).isEmpty() ? h : null;
}
// footprint of the lying balloon per direction (cells on the ground), cached
var AVPC_FOOT = [];
function avpcFoot(dir) {
  if (!AVPC_FOOT[dir]) { var seen = {}; AVPC_FOOT[dir] = []; avpcGroundDesign(0, dir).forEach(function (e) { var k = e[0] + ',' + e[2]; if (e[4] === 'f' && !seen[k]) { seen[k] = 1; AVPC_FOOT[dir].push([e[0], e[2]]); } }); }
  return AVPC_FOOT[dir];
}
// a basket spot: the 5x5 under it loaded, dry, open to the sky (no leaves above) and flat within 1 block; its free block
function avpcBasketSpot(lvl, x, z) {
  var lo = 1e9, hi = -1e9;
  for (var dx = -2; dx <= 2; dx++) for (var dz = -2; dz <= 2; dz++) {
    var px = x + dx, pz = z + dz;
    if (!lvl.isLoaded(new AVPC_POS(px, 64, pz))) return null;
    var h = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, px, pz);
    if (lvl.getHeight(AVPC_HM.MOTION_BLOCKING, px, pz) > h || !lvl.getFluidState(new AVPC_POS(px, h - 1, pz)).isEmpty()) return null;
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  return hi - lo > 1 ? null : lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, x, z);
}
// how bad the lying envelope fits in direction dir (water, steep ground, leaves overhead); -1 when a chunk is missing
function avpcFootBad(lvl, x, z, y, dir) {
  var bad = 0, miss = false;
  avpcFoot(dir).forEach(function (c) {
    if (miss) return;
    var px = x + c[0], pz = z + c[1];
    if (!lvl.isLoaded(new AVPC_POS(px, 64, pz))) { miss = true; return; }
    var h = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, px, pz);
    if (!lvl.getFluidState(new AVPC_POS(px, h - 1, pz)).isEmpty()) bad += 3;
    if (Math.abs(h - y) > 3) bad += 2;
    if (lvl.getHeight(AVPC_HM.MOTION_BLOCKING, px, pz) > h) bad += 1;
  });
  return miss ? -1 : bad;
}
// the nearest open flat spot within 24 blocks (step 3) with the best direction for the envelope: {x, z, dir} or null.
// At most 12 basket spots get the direction check (about 1200 height lookups each), so the search stays a few ms.
function avpcGroundSite(lvl, x, z) {
  var checked = 0, best = null;
  for (var r = 0; r <= 24 && checked < 12; r += 3) for (var dx = -r; dx <= r && checked < 12; dx += 3) for (var dz = -r; dz <= r && checked < 12; dz += 3) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    var px = x + dx, pz = z + dz, y = avpcBasketSpot(lvl, px, pz);
    if (y == null) continue;
    checked++;
    for (var d = 0; d < 4; d++) {
      var bad = avpcFootBad(lvl, px, pz, y, d);
      if (bad >= 0 && (best == null || bad < best.bad)) best = { x: px, z: pz, dir: d, bad: bad };
    }
    if (best && best.bad <= 6) return best;
  }
  return best && best.bad <= 40 ? best : null;
}
// the guard of a ground parcel: marauders who found the balloon first; by era tier and the players around
// the ground guard of a faction for tier t and n players nearby: [unit, count] (avgustov_squads.js AVSQ_UNITS), the
// captain first. More than the 1.6.2 first version (user: «больше защиты»): 4-6 guards at the start, up to ~17 late with
// a full party.
const AVPC_GUARDS = {
  // 13.12 (user: «Продумай ещё более разнообразные юниты в одной группе»): every guard mixes several kinds, with the
  // raid units (war dogs, savanna beasts, witches and ghosts, piglin crossbowmen and fire mercenaries)
  marauders: function (t, n) {
    var L = [['pillager', 1], ['vindicator', 1], ['dire_wolf', 1]];
    if (t >= 1) L.push(['hunter', 1]);
    if (t >= 2) L.push(['marauder', 1]);
    if (t >= 3) L.push(['basher', 1], ['dire_wolf', 1]);
    if (t >= 4) L.push(['provoker', 1]);
    if (t >= 5) L.push(['inquisitor', 1]);
    if (n > 1) L.push(['pillager', n - 1]);
    if (n > 1 && t >= 2) L.push(['dire_wolf', n - 1]);
    return L;
  },
  tribe: function (t, n) {
    var L = [['umvuthana', 2], ['crane', 1], ['boar', 1]]; // the captain (raptor) brings 5 followers of his own
    if (t >= 3) L.push(['lion', 1]);
    if (t >= 4) L.push(['rhino', 1]);
    if (t >= 5) L.push(['crane', 1]);
    if (n > 1) L.push(['umvuthana', n - 1]);
    return L;
  },
  coven: function (t, n) {
    var L = [['vindicator', 1], ['surrendered', 1], ['archivist', 1], ['alchemist', 1]];
    if (t >= 3) L.push(['iceologer', 1], ['viler_witch', 1]);
    if (t >= 4) L.push(['illusioner', 1], ['necromancer', 1]);
    if (t >= 5) L.push(['wither_witch', 1]);
    if (n > 1) L.push(['vindicator', n - 1]);
    return L;
  },
  bastion: function (t, n) {
    var L = [['brute', 1], ['piglin', 1], ['hoglin', 1]];
    if (t >= 4) L.push(['piglin_hunter', 1]);
    if (t >= 5) L.push(['berserker', 1]);
    if (n > 1) L.push(['brute', n - 1]);
    return L;
  }
};
const AVPC_CAPTAINS = {
  marauders: function (t) { return { unit: t <= 2 ? 'vindicator' : t <= 4 ? 'marauder' : 'inquisitor', name: 'Капитан мародёров' }; },
  tribe: function (t) { return { unit: 'raptor', name: 'Вожак отряда' }; },
  coven: function (t) { return { unit: 'evoker', name: 'Хранитель груза' }; },
  bastion: function (t) { return { unit: 'brute', name: 'Вожак изгнанников', mainhand: t >= 5 ? 'minecraft:netherite_axe' : 'minecraft:golden_axe' }; }
};
const AVPC_CAPTAIN_HP = [60, 70, 90, 120, 160, 210, 270, 340];
// spots around the landed basket, away from the envelope (local u, v as in avpcGroundDesign): the hand-placed inner ring,
// then an outer ring (the ballast bags and the envelope side are left free)
const AVPC_GUARD_SPOTS = (function () {
  var L = [[-5, 0], [-4, 3], [-4, -3], [-1, 5], [-1, -5], [2, 5], [2, -5], [-6, 2], [-6, -2], [-3, 6], [-3, -6], [-7, 0], [1, 6], [1, -6], [-8, 2], [-8, -2]], seen = {};
  L.forEach(function (q) { seen[q.join(',')] = 1; });
  for (var r = 7; r <= 9; r++) for (var a = 0; a < 16; a++) {
    var u = Math.round(Math.cos(a * Math.PI / 8 + r) * r), v = Math.round(Math.sin(a * Math.PI / 8 + r) * r);
    if (u > 2 || seen[u + ',' + v]) continue;
    seen[u + ',' + v] = 1; L.push([u, v]);
  }
  return L;
})();
// spawn the guard (avgustov_squads.js); a sky parcel gets 2-4 shooters standing still in the basket. Returns the count.
function avpcGuards(s, x, y, z, sky, t, dir, owner, fac0) {
  if (typeof avsqSpawn !== 'function') return 0;
  var lvl = s.overworld(), n = 0, near = 0;
  s.players.forEach(function (p) { if (String(p.level.dimension) === 'minecraft:overworld' && Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2) < 96 * 96) near++; });
  near = Math.max(1, near);
  var o = { owner: owner, role: 'guard', t: t, hp: 1 + 0.12 * t, armor: t, follow: 10 };
  var chp = Math.round(AVPC_CAPTAIN_HP[Math.min(7, t)] * (1 + 0.3 * (near - 1)));
  var co = { owner: owner, role: 'captain', t: t, hpAbs: chp, armor: 2 + t, follow: 12, kb: 0.4, scale: sky ? 0 : 1.25 }; // a ground captain stands a head taller (13.12)
  if (sky) {
    // four shooters in the basket corners, one of them the commander (the crates take the edge cells)
    var cells = [[-1, -1], [1, 1], [-1, 1], [1, -1]];
    o.immobile = true; co.immobile = true; co.hpAbs = Math.round(chp * 0.7); co.name = 'Командир корзины';
    for (var i = 0; i < 4; i++) n += avsqSpawn(s, i % 2 === 0 && t >= 1 ? 'hunter' : 'pillager', x + cells[i][0] + 0.5, y, z + cells[i][1] + 0.5, i === 0 ? co : o).length;
    return n;
  }
  o.home = [x, y, z]; co.home = [x, y, z];
  var fac = AVPC_GUARDS[fac0] ? fac0 : 'marauders', cap = AVPC_CAPTAINS[fac](t), units = [cap.unit], si = 0;
  co.name = cap.name; if (cap.mainhand) co.mainhand = cap.mainhand;
  AVPC_GUARDS[fac](t, near).forEach(function (e) { for (var k = 0; k < e[1]; k++) units.push(e[0]); });
  units.forEach(function (u, ui) {
    while (si < AVPC_GUARD_SPOTS.length) {
      var q = avpcRot(AVPC_GUARD_SPOTS[si][0], AVPC_GUARD_SPOTS[si][1], dir), px = x + q[0], pz = z + q[1], py = avpcFree(lvl, px, pz);
      si++;
      if (py == null || Math.abs(py - y) > 4) continue;
      n += avsqSpawn(s, u, px + 0.5, py, pz + 0.5, ui === 0 ? co : o).length;
      return;
    }
  });
  return n;
}
// place the balloon once a player is close and the chunks are loaded; returns true when placed
function avpcPlace(s, x, z, sky) {
  var lvl = s.overworld(), pd = s.persistentData, loaded = true;
  [[-5, -5], [-5, 5], [5, -5], [5, 5]].forEach(function (q) { if (!lvl.isLoaded(new AVPC_POS(x + q[0], 64, z + q[1]))) loaded = false; });
  if (!loaded) return false;
  var ty = avpcType(pd), tcols = AVPC_TYPES[ty].cols, crates = pd.contains('avpc_crates') ? pd.getInt('avpc_crates') : 1;
  var t0 = Date.now(), y, dir = 0, col = tcols[Math.floor(Math.random() * tcols.length)], des;
  if (!sky) {
    // an open flat spot nearby (no trees through the envelope, no water under it); else the nearest dry column as before
    var site = avpcGroundSite(lvl, x, z);
    if (site == null) {
      var dry = avpcDry(lvl, x, z);
      site = { x: dry ? dry[0] : x, z: dry ? dry[1] : z, dir: Math.floor(Math.random() * 4) };
      console.info('[parcels] no open flat spot near ' + x + ' ' + z);
    }
    if (site.x !== x || site.z !== z) { x = site.x; z = site.z; pd.putString('avpc_at', x + ' ' + z); console.info('[parcels] moved to ' + x + ' ' + z); }
    dir = site.dir;
    // the basket floor lies on the ground (first free block), so nothing of the terrain is replaced
    y = lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, x, z) + 1;
    des = avpcGroundDesign(col, dir, crates);
  } else {
    // review 03.12: Tectonic and Terralith peaks reach 200-280, so a sky parcel at a blind height could end up inside a
    // mountain or a building. It is lifted 30 blocks above the highest block under the balloon (its 11x11 footprint), and
    // the envelope top (18 above the basket) stays under the build limit.
    var ground = 0;
    for (var dx = -5; dx <= 5; dx++) for (var dz = -5; dz <= 5; dz++) ground = Math.max(ground, lvl.getHeight(AVPC_HM.MOTION_BLOCKING, x + dx, z + dz));
    y = sky; if (ground > sky - 20) y = ground + 30;
    y = Math.min(y, lvl.getMaxBuildHeight() - 20);
    if (y !== sky) pd.putInt('avpc_y', y);
    des = avpcSkyDesign(col, crates);
  }
  var t = pd.contains('avpc_t') ? pd.getInt('avpc_t') : 1, placed = 0, barrels = 0, suf = 'era' + t + (sky ? '_sky' : '');
  des.forEach(function (e) {
    var px = x + e[0], pz = z + e[2], py;
    if (e[4] === 'f') { var h = avpcFree(lvl, px, pz); if (h == null) return; py = h + e[1]; } else py = y + e[1];
    // only into air or plants (grass, flowers, snow layers): terrain, trees and builds stay
    var bs = lvl.getBlockState(new AVPC_POS(px, py, pz));
    if (!bs.isAir() && !(bs.canBeReplaced() && bs.getFluidState().isEmpty())) return;
    // the first barrel carries the cargo type, the others the era supplies, the chest the far-flight bonus
    var st = e[3] === '#barrel' ? 'minecraft:barrel[facing=up]{LootTable:"avgustov:parcel/' + (barrels++ === 0 ? ty + '/' : '') + suf + '"}'
      : e[3] === '#chest' ? 'minecraft:chest[facing=' + ['west', 'north', 'east', 'south'][dir & 3] + ']{LootTable:"avgustov:parcel/bonus' + t + '"}' : e[3];
    s.runCommandSilent('execute in minecraft:overworld run setblock ' + px + ' ' + py + ' ' + pz + ' ' + st + ' replace');
    placed++;
  });
  var pid = String(Date.now());
  pd.putInt('avpc_py', y); pd.putInt('avpc_v', 3); pd.putInt('avpc_col', col); pd.putInt('avpc_dir', dir); pd.putString('avpc_pid', pid); pd.putInt('avpc_crates', crates);
  var guards = avpcGuards(s, x, y, z, sky > 0, t, dir, 'p' + pid, pd.contains('avpc_fac') ? String(pd.getString('avpc_fac')) : 'marauders');
  console.info('[parcels] balloon placed at ' + x + ' ' + y + ' ' + z + ' (' + ty + '/' + suf + ', crates ' + crates + ', ' + AVPC_COLORS[col].join('/') + (sky ? '' : ', dir ' + dir) +
    ', ' + placed + '/' + des.length + ' blocks, guard ' + guards + ', ' + (Date.now() - t0) + ' ms)');
  return true;
}

ServerEvents.tick(function (e) {
  var s = e.server;
  // placement and finding are checked every second (review 03.12: a player who opened the barrel and flew off within the
  // old 30 s step was never counted); announcing and removal every 30 s
  if (s.tickCount % 20 !== 0 || s.players.size() === 0) return;
  var slow = s.tickCount % 600 === 0;
  try {
    var pd = s.persistentData, now = Date.now();
    if (!pd.contains('avpc_next')) pd.putLong('avpc_next', now + AVPC_EVERY_MS);
    if (slow) {
      // only online time counts: if nobody was on, the timer is pushed forward by the gap
      var last = pd.contains('avpc_seen') ? pd.getLong('avpc_seen') : now;
      if (now - last > 120000) pd.putLong('avpc_next', pd.getLong('avpc_next') + (now - last));
      pd.putLong('avpc_seen', now);
      avpcRemoveDue(s, now);
      if (now >= pd.getLong('avpc_next')) {
        // the next one is due 4 online hours after this announcement, found or not
        if (avpcCreate(s) != null) pd.putLong('avpc_next', now + AVPC_EVERY_MS / (typeof avweMul === 'function' ? avweMul('caravan') : 1)); // weekend «Небесный караван»: every 2 hours
        return;
      }
    }
    if (!pd.contains('avpc_at') || String(pd.getString('avpc_at')) === '') return;
    var at = String(pd.getString('avpc_at')).split(' '), x = Number(at[0]), z = Number(at[1]);
    var sky = pd.contains('avpc_y') ? pd.getInt('avpc_y') : 0;
    var close = null;
    s.players.forEach(function (p) {
      if (String(p.level.dimension) !== 'minecraft:overworld') return;
      var d2 = Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2);
      if (!pd.getBoolean('avpc_placed') && d2 < 48 * 48) close = p;
      if (pd.getBoolean('avpc_placed') && d2 < 8 * 8 && (!sky || Math.abs(p.y - sky) < 12)) close = p;
    });
    if (!pd.getBoolean('avpc_placed')) {
      if (close != null && avpcPlace(s, x, z, sky)) pd.putBoolean('avpc_placed', true);
    } else if (close != null) {
      s.players.forEach(function (q) { s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' }, { text: close.username + ' нашёл посылку Предтеч.', color: 'gold' }, { text: ' Пока жива охрана, груз заперт. Посылка исчезнет через 10 минут, но не раньше чем через 5 минут после боя.', color: 'gray' }])); });
      console.info('[parcels] found by ' + close.username);
      var ex = avpcExtra(pd);
      avpcQueueRemove(pd, now + AVPC_GONE_MS, x, pd.contains('avpc_py') ? pd.getInt('avpc_py') : (sky || 64), z, sky > 0, pd.contains('avpc_v') ? pd.getInt('avpc_v') : 1, ex ? ex + '|' + now : '');
      pd.putString('avpc_at', '');
    }
  } catch (err) { console.error('[parcels] ' + err); }
});

PlayerEvents.loggedIn(function (e) {
  var p = e.player, s = p.server, pd = s.persistentData;
  if (!pd.contains('avpc_at') || String(pd.getString('avpc_at')) === '') return;
  s.scheduleInTicks(100, function () {
    try {
      if (p.isRemoved()) return;
      var at = String(pd.getString('avpc_at')).split(' ');
      if (at.length < 2) return;
      var y = pd.contains('avpc_y') ? pd.getInt('avpc_y') : 0;
      avpcWaypoint(s, p, Number(at[0]), Number(at[1]), y);
      avpcTell(s, p, Number(at[0]), Number(at[1]), false, y);
    } catch (err) { console.error('[parcels] login: ' + err); }
  });
});

// 1.6.2: /avparcel ground|sky [type [crates 1-4]] | clear (op level 2), for checking the balloon in game. ground/sky: the current parcel is
// withdrawn and a test one is announced 14 blocks east of the player (sky: 25 blocks above them); the normal logic places
// it within a second and counts it as found when someone comes close. clear: withdraws the current parcel and removes
// every queued one at once (so a new test balloon in the same spot is not taken away later by an old removal).
function avpcClearAll(s) { avpcWithdraw(s, 'cleared by command'); avpcRemoveDue(s, Infinity); }
ServerEvents.commandRegistry(function (e) {
  var Commands = e.commands;
  var Arg = e.arguments;
  var make = function (sky, withType, withCrates) {
    return function (ctx) {
      var p = ctx.source.getPlayerOrException(), s = p.server, pd = s.persistentData;
      if (String(p.level.dimension) !== 'minecraft:overworld') { p.tell(Text.of('Только в верхнем мире.').red()); return 0; }
      avpcClearAll(s);
      var x = Math.round(p.x) + 14, z = Math.round(p.z), y = sky ? Math.round(p.y) + 25 : 0;
      var t = avpcTier(p), type = withType ? String(Arg.STRING.getResult(ctx, 'type')) : avpcPickType(t, '');
      if (!AVPC_TYPES[type]) { p.tell(Text.of('Типы: ' + Object.keys(AVPC_TYPES).join(', ')).red()); return 0; }
      pd.putInt('avpc_y', y); pd.putInt('avpc_t', t); pd.putString('avpc_at', x + ' ' + z);
      avpcSetCargo(pd, type, withCrates ? Arg.INTEGER.getResult(ctx, 'crates') : (sky ? 2 : 1), t);
      pd.putLong('avpc_since', Date.now()); pd.putBoolean('avpc_placed', false); pd.putString('avpc_wp', '');
      avpcTell(s, p, x, z, true, y);
      return 1;
    };
  };
  e.register(Commands.literal('avparcel').requires(function (src) { return src.hasPermission(2); })
    .then(Commands.literal('ground').executes(make(false))
      .then(Commands.argument('type', Arg.STRING.create(e)).executes(make(false, true))
        .then(Commands.argument('crates', Arg.INTEGER.create(e)).executes(make(false, true, true)))))
    .then(Commands.literal('sky').executes(make(true))
      .then(Commands.argument('type', Arg.STRING.create(e)).executes(make(true, true))
        .then(Commands.argument('crates', Arg.INTEGER.create(e)).executes(make(true, true, true)))))
    .then(Commands.literal('clear').executes(function (ctx) { avpcClearAll(ctx.source.getServer()); return 1; })));
});

// 1.6.2: the balloon's decoration gives nothing when broken while its parcel exists (placed or waiting for removal):
// otherwise every balloon was a free stack of envelopes, ropes, lanterns and hay. The barrel drops as usual. A lantern
// standing on the broken block or hanging under it goes too, so it does not pop off as an item.
const AVPC_DECOR = /^(aeronautics:[a-z_]+_envelope|farmersdelight:(rope|rice_bag)|minecraft:(bamboo_mosaic|hay_block|campfire|lantern|chain))$/;
BlockEvents.broken(function (e) {
  try {
    var b = e.block, id = String(b.id);
    if (!AVPC_DECOR.test(id) || String(b.level.dimension) !== 'minecraft:overworld') return;
    var s = e.player.server, x = b.x, y = b.y, z = b.z;
    if (!avpcNearParcel(s, x, y, z)) return;
    var run = function (c) { s.runCommandSilent('execute in minecraft:overworld run ' + c); };
    [1, -1].forEach(function (d) { if (String(b.level.getBlock(x, y + d, z).id) === 'minecraft:lantern') run('setblock ' + x + ' ' + (y + d) + ' ' + z + ' minecraft:air'); });
    run('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air');
  } catch (err) { console.warn('[parcels] decor break: ' + err); return; }
  e.cancel();
});

// 1.6.2: the crates are sealed while the guard lives (user: «больше защиты»): opening and breaking them is refused with a
// hint on the action bar. Lootr turns them into lootr_barrel / lootr_chest within a tick.
const AVPC_CRATE = /^(minecraft:barrel|minecraft:chest|lootr:lootr_barrel|lootr:lootr_chest)$/;
function avpcSealHit(e, opening) {
  var b = e.block;
  if (!AVPC_CRATE.test(String(b.id)) || String(b.level.dimension) !== 'minecraft:overworld' || !e.player) return false;
  var s = e.player.server, bk = avpcBasketAt(s, b.x, b.y, b.z);
  if (bk == null) return false;
  if (!avpcSealed(s, bk)) {
    // an open crate of a parcel: the quest advancements of whoever opens it
    if (opening && String(e.hand) === 'MAIN_HAND') {
      var who = e.player.username, g = function (a) { s.runCommandSilent('advancement grant ' + who + ' only avgustov:parcel/' + a); };
      if (AVPC_TYPES[bk.type]) g('type_' + bk.type);
      if (bk.sky) g('sky');
      if (/chest$/.test(String(b.id))) g('far');
      if (typeof avweAdd === 'function') avweAdd(s, e.player, 'caravan', 1, bk.pid);
    }
    return false;
  }
  e.player.displayClientMessage(Text.of('Груз заперт: сначала разберитесь с охраной (осталось ' + avpcGuardsLeft(s, bk.pid, bk.x, bk.y, bk.z) + ').').red(), true);
  return true;
}
BlockEvents.rightClicked(function (e) {
  var stop = false;
  try { stop = avpcSealHit(e, true); } catch (err) { console.error('[parcels] seal: ' + err); }
  if (stop) e.cancel();
});
BlockEvents.broken(function (e) {
  var stop = false;
  try { stop = avpcSealHit(e, false); } catch (err) { console.error('[parcels] seal break: ' + err); }
  if (stop) e.cancel();
});
