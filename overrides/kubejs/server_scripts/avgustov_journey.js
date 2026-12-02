// AvgustovStory 1.4.0 (03.12.2026; user: "бать идеи из других сборок"; idea from FTB Skies 2: Aero and Create: Aloft,
// audit-2026-12-02/R2_packs.md): «Судовой журнал» — the guild plays from travel, so distance travelled is worth something.
// Once a second each player's horizontal movement is measured. It counts when the player moves faster than on foot and
// rides something (a train or contraption seat, a cart, a boat, a horse: isPassenger) faster than 6 blocks/s, or stands on
// a Sable ship (a sub-level under the feet) faster than 8 blocks/s — so walking a parked deck does not count. Jumps over
// 120 blocks in a second are teleports and are skipped.
// - av_km (hall of fame board, km travelled) and persistentData avj_m (metres);
// - every full km: 1 sprocket (Numismatics), at most 6 an hour per player, so the economy is not flooded;
// - 10, 50 and 200 km: advancements avgustov:journey/km10|km50|km200 (hidden, granted here) for the explore quests.
var AVJ_MAX = 120, AVJ_RIDE = 6, AVJ_SHIP = 8, AVJ_CAP = 6, AVJ_MILES = [10, 50, 200];
var AVJ_API = null;
function avjApi() {
  if (AVJ_API === null) {
    try { AVJ_API = { sable: Java.loadClass('dev.ryanhcode.sable.Sable').HELPER, Box: Java.loadClass('dev.ryanhcode.sable.companion.math.BoundingBox3d') }; }
    catch (err) { AVJ_API = false; console.error('[journey] Sable API unavailable, ships are not counted: ' + err); }
  }
  return AVJ_API;
}
function avjOnShip(p) {
  var api = avjApi();
  if (!api) return false;
  var x = p.x, y = p.y, z = p.z;
  return api.sable.getAllIntersecting(p.level, new api.Box(x - 1.5, y - 2, z - 1.5, x + 1.5, y + 0.5, z + 1.5)).iterator().hasNext();
}

ServerEvents.loaded(function (e) {
  e.server.runCommandSilent('scoreboard objectives add av_km dummy ' + JSON.stringify({ text: 'Судовой журнал, км' }));
});

var AVJ_ERR = 0;
PlayerEvents.tick(function (e) {
  var p = e.player;
  if (p.tickCount % 20 !== 0 || p.isSpectator()) return;
  try {
    var pd = p.persistentData, dim = String(p.level.dimension);
    var lx = pd.contains('avj_x') ? pd.getDouble('avj_x') : p.x, lz = pd.contains('avj_z') ? pd.getDouble('avj_z') : p.z;
    var ld = pd.contains('avj_d') ? String(pd.getString('avj_d')) : dim;
    pd.putDouble('avj_x', p.x); pd.putDouble('avj_z', p.z); pd.putString('avj_d', dim);
    if (ld !== dim) return;
    var d = Math.sqrt(Math.pow(p.x - lx, 2) + Math.pow(p.z - lz, 2));
    if (d < AVJ_RIDE || d > AVJ_MAX) return;
    if (!(p.isPassenger() || (d >= AVJ_SHIP && avjOnShip(p)))) return;
    var m0 = pd.contains('avj_m') ? pd.getDouble('avj_m') : 0, m = m0 + d;
    pd.putDouble('avj_m', m);
    var k0 = Math.floor(m0 / 1000), k = Math.floor(m / 1000);
    if (k === k0) return;
    var s = p.server, name = p.username;
    s.runCommandSilent('scoreboard players set ' + name + ' av_km ' + k);
    // pay: 1 sprocket per km, at most AVJ_CAP an hour
    var hour = Math.floor(Date.now() / 3600000), paid = pd.getInt('avj_hp');
    if (pd.getLong('avj_h') !== hour) { pd.putLong('avj_h', hour); paid = 0; }
    var coin = paid < AVJ_CAP;
    if (coin) { p.give('numismatics:sprocket'); pd.putInt('avj_hp', paid + 1); }
    s.runCommandSilent('title ' + name + ' actionbar ' + JSON.stringify([{ text: '⚓ Судовой журнал: ', color: 'gold' }, { text: k + ' км', color: 'yellow' },
      { text: coin ? ' (+1 шестерёнка)' : '', color: 'gray' }]));
    AVJ_MILES.forEach(function (n) {
      if (k0 < n && k >= n) {
        s.runCommandSilent('advancement grant ' + name + ' only avgustov:journey/km' + n);
        s.runCommandSilent('tellraw @a ' + JSON.stringify([{ text: '⚓ ', color: 'gold' }, { text: name + ' прошёл ' + n + ' км по судовому журналу.', color: 'gold' }]));
        console.info('[journey] ' + name + ' reached ' + n + ' km');
      }
    });
  } catch (err) {
    if (AVJ_ERR++ % 600 === 0) console.error('[journey] ' + err);
  }
});
