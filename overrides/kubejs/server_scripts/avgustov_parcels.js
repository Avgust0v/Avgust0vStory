// AvgustovStory 1.4.0 (03.12.2026, user: "Наши фичи на KubeJS"; the analysis of the guild's play: it plays from
// adventures, and the economy had nothing to spend on): «Посылка Предтеч» — a supply cache for trips.
// While somebody plays, about every 2 hours of online time a parcel is announced 600-1500 blocks from a random player in
// the overworld (inside the world border), with a map waypoint for everyone online (and for those who log in later).
// Nothing is generated in advance: the blocks are placed only when a player comes within 48 blocks and the chunk is
// already loaded, so the parcel never forces chunk generation on the main thread. The cache is a barrel with the loot
// table avgustov:parcel/mid (coins, brass-era materials, sometimes a guardian token) next to a signal fire whose smoke
// column is visible from afar. A parcel nobody reaches within 72 hours is withdrawn, and the next one is announced.
// State: server persistentData avpc_* (one parcel at a time).
// 03.12 (idea from FTB Skies 2: Aero and Raft Tuah — cargo that only a ship reaches): every third parcel hangs in the sky
// at Y 190-240 on a 3x3 platform, with richer loot (avgustov:parcel/high); it counts as found only within 12 blocks of
// its height.
const AVPC_EVERY_MS = 2 * 3600 * 1000, AVPC_EXPIRE_MS = 72 * 3600 * 1000, AVPC_MIN = 600, AVPC_MAX = 1500;
const AVPC_HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
const AVPC_POS = Java.loadClass('net.minecraft.core.BlockPos');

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
// announce a new parcel near a random overworld player; returns 'x z' or null
function avpcCreate(s) {
  var lvl = s.overworld(), ps = [];
  s.players.forEach(function (p) { if (!p.isSpectator() && String(p.level.dimension) === 'minecraft:overworld') ps.push(p); });
  if (!ps.length) return null;
  var p = ps[Math.floor(Math.random() * ps.length)], half = lvl.getWorldBorder().getSize() / 2 - 200;
  var cx = lvl.getWorldBorder().getCenterX(), cz = lvl.getWorldBorder().getCenterZ();
  for (var i = 0; i < 12; i++) {
    var a = Math.random() * Math.PI * 2, r = AVPC_MIN + Math.random() * (AVPC_MAX - AVPC_MIN);
    var x = Math.round(p.x + Math.cos(a) * r), z = Math.round(p.z + Math.sin(a) * r);
    if (Math.abs(x - cx) > half || Math.abs(z - cz) > half) continue;
    var near = false;
    s.players.forEach(function (q) { if (Math.pow(q.x - x, 2) + Math.pow(q.z - z, 2) < 300 * 300) near = true; });
    if (near) continue;
    var pd = s.persistentData, n = pd.contains('avpc_n') ? pd.getInt('avpc_n') : 0;
    var y = n % 3 === 2 ? 190 + Math.floor(Math.random() * 51) : 0;
    pd.putInt('avpc_n', n + 1); pd.putInt('avpc_y', y);
    pd.putString('avpc_at', x + ' ' + z); pd.putLong('avpc_since', Date.now()); pd.putBoolean('avpc_placed', false); pd.putString('avpc_wp', '');
    s.players.forEach(function (q) { avpcWaypoint(s, q, x, z, y); avpcTell(s, q, x, z, true, y); });
    console.info('[parcels] announced at ' + x + ' ' + z + (y ? ' in the sky at Y ' + y : '') + ' (near ' + p.username + ')');
    return x + ' ' + z;
  }
  return null;
}
// place the cache once a player is close and the chunk is loaded; returns true when placed
function avpcPlace(s, x, z, sky) {
  var lvl = s.overworld();
  if (!lvl.isLoaded(new AVPC_POS(x, 64, z)) || !lvl.isLoaded(new AVPC_POS(x + 1, 64, z))) return false;
  var y = sky || lvl.getHeight(AVPC_HM.MOTION_BLOCKING_NO_LEAVES, x, z), keep = sky ? ' keep' : '';
  // review 03.12: Tectonic and Terralith peaks reach 200-280, so a sky parcel at a blind height could end up inside a
  // mountain or a building. It is lifted 30 blocks above the highest block under its 3x3 platform, and placed with 'keep'.
  if (sky) {
    var ground = 0;
    for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) ground = Math.max(ground, lvl.getHeight(AVPC_HM.MOTION_BLOCKING, x + dx, z + dz));
    if (ground > sky - 20) { y = Math.min(ground + 30, lvl.getMaxBuildHeight() - 3); s.persistentData.putInt('avpc_y', y); }
  }
  if (sky) s.runCommandSilent('execute in minecraft:overworld run fill ' + (x - 1) + ' ' + (y - 1) + ' ' + (z - 1) + ' ' + (x + 1) + ' ' + (y - 1) + ' ' + (z + 1) + ' minecraft:spruce_planks keep');
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + x + ' ' + y + ' ' + z + ' minecraft:barrel[facing=up]{LootTable:"avgustov:parcel/' + (sky ? 'high' : 'mid') + '"}' + keep);
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + (x + 1) + ' ' + y + ' ' + z + ' minecraft:hay_block' + keep);
  s.runCommandSilent('execute in minecraft:overworld run setblock ' + (x + 1) + ' ' + (y + 1) + ' ' + z + ' minecraft:campfire[signal_fire=true,lit=true]' + keep);
  console.info('[parcels] placed at ' + x + ' ' + y + ' ' + z);
  return true;
}

ServerEvents.tick(function (e) {
  var s = e.server;
  // placement and finding are checked every second (review 03.12: a player who opened the barrel and flew off within the
  // old 30 s step was never counted); announcing and expiry every 30 s
  if (s.tickCount % 20 !== 0 || s.players.size() === 0) return;
  var slow = s.tickCount % 600 === 0;
  try {
    var pd = s.persistentData, now = Date.now();
    if (!pd.contains('avpc_next')) pd.putLong('avpc_next', now + AVPC_EVERY_MS);
    if (!pd.contains('avpc_at') || String(pd.getString('avpc_at')) === '') {
      if (!slow) return;
      // only online time counts: if nobody was on, the timer is pushed forward by the gap
      var last = pd.contains('avpc_seen') ? pd.getLong('avpc_seen') : now;
      if (now - last > 120000) pd.putLong('avpc_next', pd.getLong('avpc_next') + (now - last));
      pd.putLong('avpc_seen', now);
      if (now >= pd.getLong('avpc_next')) avpcCreate(s);
      return;
    }
    if (slow) pd.putLong('avpc_seen', now);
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
      // found: the next parcel comes in two hours of play
      s.players.forEach(function (q) { s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '✉ ', color: 'gold' }, { text: close.username + ' нашёл посылку Предтеч.', color: 'gold' }])); });
      console.info('[parcels] found by ' + close.username);
      pd.putString('avpc_at', ''); pd.putLong('avpc_next', now + AVPC_EVERY_MS);
      return;
    }
    if (slow && now - pd.getLong('avpc_since') > AVPC_EXPIRE_MS) {
      console.info('[parcels] withdrawn after 72 h at ' + x + ' ' + z);
      pd.putString('avpc_at', ''); pd.putLong('avpc_next', now + AVPC_EVERY_MS);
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
