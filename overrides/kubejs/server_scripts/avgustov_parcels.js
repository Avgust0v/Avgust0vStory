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
const AVPC_EVERY_MS = 4 * 3600 * 1000, AVPC_GONE_MS = 10 * 60 * 1000, AVPC_MIN = 600, AVPC_MAX = 1500;
const AVPC_HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
const AVPC_POS = Java.loadClass('net.minecraft.core.BlockPos');
const AVPC_WET = { 'minecraft:is_ocean': 1, 'minecraft:is_deep_ocean': 1, 'minecraft:is_river': 1, 'minecraft:is_beach': 1 };
// era ladder (andesite, brass, factory, rails, steel, war, space): quest ids of a_start, b_brass, f_start, r_start,
// s_start, w_start, sp_start — printed by tools/parcel_loot.js
const AVPC_ERA_Q = ['6ECC7C838BBEE14E', '2C8F1AF81F0DCA24', '5EB3BA9F3F56F287', '49C8E1C2CB9DF78F', '6596D173AF641EF6', '130148D3B8439F46', '1C133A562A6AA6C2'];

// once per player and parcel (server persistentData avpc_wp = the uuids that already have it); the dimension comes from
// 'execute in' (review 03.12: FTB Chunks 2101.1.24 takes no trailing dimension argument)
function avpcWaypoint(s, p, x, z, y) {
  var pd = s.persistentData, got = pd.contains('avpc_wp') ? String(pd.getString('avpc_wp')) : '', id = String(p.uuid);
  if (got.indexOf(id) >= 0) return;
  s.runCommandSilent('execute in minecraft:overworld as ' + p.username + ' run ftbchunks waypoint add "Посылка Предтеч" ' + x + ' ' + (y || 80) + ' ' + z);
  pd.putString('avpc_wp', got + id + ';');
}
function avpcTell(s, p, x, z, fresh, y) {
  var d = Math.round(Math.sqrt(Math.pow(p.x - x, 2) + Math.pow(p.z - z, 2)));
  s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' },
    { text: fresh ? (y ? 'Предтечи подвесили посылку в небе: ' : 'Предтечи оставили посылку: ') : 'Посылка Предтеч ещё ждёт: ', color: 'gold' },
    { text: x + (y ? ' ' + y + ' ' : ' ~ ') + z, color: 'yellow' },
    { text: ' (≈' + d + ' блоков от вас, метка на карте). ' + (y ? 'Без корабля или шара не достать — зато внутри богаче.' : 'Ищите столб дыма.'), color: 'gray' }]));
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
// removal queue: entries 'due|x|y|z|sky' separated by ';'
function avpcQueueRemove(pd, due, x, y, z, sky) {
  var q = pd.contains('avpc_rm') ? String(pd.getString('avpc_rm')) : '';
  pd.putString('avpc_rm', q + due + '|' + x + '|' + y + '|' + z + '|' + (sky ? 1 : 0) + ';');
}
function avpcRemoveDue(s, now) {
  var pd = s.persistentData; if (!pd.contains('avpc_rm')) return;
  var q = String(pd.getString('avpc_rm')); if (q === '') return;
  var lvl = s.overworld(), left = '';
  q.split(';').forEach(function (it) {
    if (it === '') return;
    var a = it.split('|'), due = Number(a[0]), x = Number(a[1]), y = Number(a[2]), z = Number(a[3]), sky = a[4] === '1';
    if (now < due || !lvl.isLoaded(new AVPC_POS(x, y, z)) || !lvl.isLoaded(new AVPC_POS(x + 1, y, z))) { left += it + ';'; return; }
    var at = function (dx, dy, dz) { return String(lvl.getBlock(x + dx, y + dy, z + dz).id); };
    var run = function (c) { s.runCommandSilent('execute in minecraft:overworld run ' + c); };
    // the barrel is destroyed with drops, so whatever was left in it falls out; the rest just goes
    if (at(0, 0, 0) === 'minecraft:barrel') run('setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air destroy');
    if (at(1, 1, 0) === 'minecraft:campfire') run('setblock ' + (x + 1) + ' ' + (y + 1) + ' ' + z + ' minecraft:air');
    if (at(1, 0, 0) === 'minecraft:hay_block') run('setblock ' + (x + 1) + ' ' + y + ' ' + z + ' minecraft:air');
    if (sky) run('fill ' + (x - 1) + ' ' + (y - 1) + ' ' + (z - 1) + ' ' + (x + 1) + ' ' + (y - 1) + ' ' + (z + 1) + ' minecraft:air replace minecraft:spruce_planks');
    console.info('[parcels] removed at ' + x + ' ' + y + ' ' + z);
  });
  pd.putString('avpc_rm', left);
}
// withdraw the current parcel (if any): a placed one is removed at once
function avpcWithdraw(s, why) {
  var pd = s.persistentData;
  if (!pd.contains('avpc_at') || String(pd.getString('avpc_at')) === '') return;
  var at = String(pd.getString('avpc_at')).split(' ');
  if (pd.getBoolean('avpc_placed') && pd.contains('avpc_py'))
    avpcQueueRemove(pd, 0, Number(at[0]), pd.getInt('avpc_py'), Number(at[1]), pd.contains('avpc_y') && pd.getInt('avpc_y') > 0);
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
    pd.putString('avpc_at', x + ' ' + z); pd.putLong('avpc_since', Date.now()); pd.putBoolean('avpc_placed', false); pd.putString('avpc_wp', '');
    s.players.forEach(function (q) {
      if (old) s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' }, { text: 'Прежнюю посылку Предтеч так никто и не забрал — она исчезла.', color: 'gray' }]));
      avpcWaypoint(s, q, x, z, y); avpcTell(s, q, x, z, true, y);
    });
    console.info('[parcels] announced at ' + x + ' ' + z + (y ? ' in the sky at Y ' + y : '') + ', era tier ' + t + ' (near ' + p.username + ')');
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
// place the cache once a player is close and the chunk is loaded; returns true when placed
function avpcPlace(s, x, z, sky) {
  var lvl = s.overworld(), pd = s.persistentData;
  if (!lvl.isLoaded(new AVPC_POS(x, 64, z)) || !lvl.isLoaded(new AVPC_POS(x + 1, 64, z))) return false;
  if (!sky) {
    var dry = avpcDry(lvl, x, z);
    if (dry && (dry[0] !== x || dry[1] !== z)) { x = dry[0]; z = dry[1]; pd.putString('avpc_at', x + ' ' + z); console.info('[parcels] moved to dry land at ' + x + ' ' + z); }
  }
  var y = sky || lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, x, z), keep = sky ? ' keep' : '';
  // review 03.12: Tectonic and Terralith peaks reach 200-280, so a sky parcel at a blind height could end up inside a
  // mountain or a building. It is lifted 30 blocks above the highest block under its 3x3 platform, and placed with 'keep'.
  if (sky) {
    var ground = 0;
    for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) ground = Math.max(ground, lvl.getHeight(AVPC_HM.MOTION_BLOCKING, x + dx, z + dz));
    if (ground > sky - 20) { y = Math.min(ground + 30, lvl.getMaxBuildHeight() - 3); pd.putInt('avpc_y', y); }
  }
  var t = pd.contains('avpc_t') ? pd.getInt('avpc_t') : 1;
  if (sky) s.runCommandSilent('execute in minecraft:overworld run fill ' + (x - 1) + ' ' + (y - 1) + ' ' + (z - 1) + ' ' + (x + 1) + ' ' + (y - 1) + ' ' + (z + 1) + ' minecraft:spruce_planks keep');
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + x + ' ' + y + ' ' + z + ' minecraft:barrel[facing=up]{LootTable:"avgustov:parcel/era' + t + (sky ? '_sky' : '') + '"}' + keep);
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + (x + 1) + ' ' + y + ' ' + z + ' minecraft:hay_block' + keep);
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + (x + 1) + ' ' + (y + 1) + ' ' + z + ' minecraft:campfire[signal_fire=true,lit=true]' + keep);
  pd.putInt('avpc_py', y);
  console.info('[parcels] placed at ' + x + ' ' + y + ' ' + z + ' (era' + t + (sky ? '_sky' : '') + ')');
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
        if (avpcCreate(s) != null) pd.putLong('avpc_next', now + AVPC_EVERY_MS);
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
      s.players.forEach(function (q) { s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' }, { text: close.username + ' нашёл посылку Предтеч.', color: 'gold' }, { text: ' Через 10 минут она исчезнет — заберите всё.', color: 'gray' }])); });
      console.info('[parcels] found by ' + close.username);
      avpcQueueRemove(pd, now + AVPC_GONE_MS, x, pd.contains('avpc_py') ? pd.getInt('avpc_py') : (sky || 64), z, sky > 0);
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
