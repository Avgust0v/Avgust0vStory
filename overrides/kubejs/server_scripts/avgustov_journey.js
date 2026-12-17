// AvgustovStory 1.4.0 (03.12.2026; user: "бать идеи из других сборок"; idea from FTB Skies 2: Aero and Create: Aloft,
// audit-2026-12-02/R2_packs.md): «Судовой журнал» — the guild plays from travel, so distance travelled is worth something.
// Once a second each player's horizontal movement is measured. It counts when the player moves faster than on foot and
// rides something (a train or contraption seat, a cart, a boat, a horse: isPassenger) faster than 6 blocks/s, or stands on
// a Sable ship (a sub-level under the feet) faster than 8 blocks/s — so walking a parked deck does not count. Jumps over
// 120 blocks in a second are teleports and are skipped.
// - av_km (hall of fame board, km travelled) and persistentData avj_m (metres);
// - every full km: 1 sprocket (Numismatics), at most 6 an hour per player, so the economy is not flooded (counted in 30 s
//   windows that must really get somewhere, see below);
// - 10, 50 and 200 km: advancements avgustov:journey/km10|km50|km200 (hidden, granted here) for the explore quests.
// 1.4.1 (03.12.2026, user: «не зашло, что звёздочки падают за полёт, засоряют инвентарь, когда ты этого не ждёшь»; quiz:
// «На счёт в банке»): the sprockets go to the player's Numismatics bank account (the one the bank terminal and the card
// use: Numismatics.BANK.getOrCreateAccount(uuid, PLAYER)), nothing drops into the inventory. If the bank API is missing,
// they stay owed (avj_owe) and are paid on the next km.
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
// review 03.12: a seat on a spinning contraption (carousel) or a boat circling on blue ice moved 15-30 blocks/s without going
// anywhere. Travel is therefore collected in 30 s windows (avj_pend) and counts only when the straight displacement from
// the window start (avj_ax/avj_az) is at least half of it; a circle of radius r never moves more than 2r. Sprockets that do
// not fit into a full inventory are owed (avj_owe) and paid when there is room.
var AVJ_BANK = null;
function avjBank() {
  if (AVJ_BANK === null) {
    try {
      AVJ_BANK = { N: Java.loadClass('dev.ithundxr.createnumismatics.Numismatics'), T: Java.loadClass('dev.ithundxr.createnumismatics.content.backend.BankAccount$Type'),
        C: Java.loadClass('dev.ithundxr.createnumismatics.content.backend.Coin') };
    } catch (err) { AVJ_BANK = false; console.error('[journey] Numismatics bank unavailable, sprockets stay owed: ' + err); }
  }
  return AVJ_BANK || null;
}
// deposits n sprockets on the bank account of the player with this uuid; true when done
function avjDeposit(uuid, n) {
  var b = avjBank(); if (!b || n <= 0) return false;
  var acc = b.N.BANK.getOrCreateAccount(uuid, b.T.PLAYER);
  acc.deposit(b.C.SPROCKET, n);
  b.N.BANK.markBankDirty();
  return true;
}
function avjPay(p, pd) {
  var owe = pd.getInt('avj_owe');
  if (owe <= 0) return;
  try { if (avjDeposit(p.uuid, owe)) pd.putInt('avj_owe', 0); }
  catch (err) { if (AVJ_ERR++ < 5) console.error('[journey] bank deposit for ' + p.username + ': ' + err); }
}
function avjCommit(p, pd, add) {
  var m0 = pd.contains('avj_m') ? pd.getDouble('avj_m') : 0, m = m0 + add;
  pd.putDouble('avj_m', m);
  var k0 = Math.floor(m0 / 1000), k = Math.floor(m / 1000);
  if (k === k0) return;
  var s = p.server, name = p.username;
  s.runCommandSilent('scoreboard players set ' + name + ' av_km ' + k);
  // pay: 1 sprocket per km, at most AVJ_CAP an hour
  var hour = Math.floor(Date.now() / 3600000), paid = pd.getInt('avj_hp');
  if (pd.getLong('avj_h') !== hour) { pd.putLong('avj_h', hour); paid = 0; }
  var dbl = typeof avweMul === 'function' ? avweMul('road') : 1; // weekend «Дальняя дорога»: double pay and cap
  if (typeof avweAdd === 'function') avweAdd(s, p, 'road', k - k0);
  var coins = Math.max(0, Math.min((k - k0) * dbl, AVJ_CAP * dbl - paid));
  if (coins > 0) { pd.putInt('avj_hp', paid + coins); pd.putInt('avj_owe', pd.getInt('avj_owe') + coins); }
  s.runCommandSilent('title ' + name + ' actionbar ' + JSON.stringify([{ text: '⚓ Судовой журнал: ', color: 'gold' }, { text: k + ' км', color: 'yellow' },
    { text: coins > 0 ? ' (+' + coins + ' звёздочк' + (coins === 1 ? 'а' : 'и') + ' на счёт в банке)' : '', color: 'gray' }]));
  AVJ_MILES.forEach(function (n) {
    if (k0 < n && k >= n) {
      s.runCommandSilent('advancement grant ' + name + ' only avgustov:journey/km' + n);
      s.runCommandSilent('tellraw @a ' + JSON.stringify([{ text: '⚓ ', color: 'gold' }, { text: name + ' прошёл ' + n + ' км по судовому журналу.', color: 'gold' }]));
      console.info('[journey] ' + name + ' reached ' + n + ' km');
    }
  });
}
PlayerEvents.tick(function (e) {
  var p = e.player;
  if (p.tickCount % 20 !== 0 || p.isSpectator()) return;
  try {
    var pd = p.persistentData, dim = String(p.level.dimension);
    var lx = pd.contains('avj_x') ? pd.getDouble('avj_x') : p.x, lz = pd.contains('avj_z') ? pd.getDouble('avj_z') : p.z;
    var ld = pd.contains('avj_d') ? String(pd.getString('avj_d')) : dim;
    pd.putDouble('avj_x', p.x); pd.putDouble('avj_z', p.z); pd.putString('avj_d', dim);
    var d = Math.sqrt(Math.pow(p.x - lx, 2) + Math.pow(p.z - lz, 2));
    var reset = function () { pd.putDouble('avj_ax', p.x); pd.putDouble('avj_az', p.z); pd.putDouble('avj_pend', 0); };
    if (ld !== dim || d > AVJ_MAX || !pd.contains('avj_ax')) { reset(); return; }
    if (d >= AVJ_RIDE && (p.isPassenger() || (d >= AVJ_SHIP && avjOnShip(p)))) pd.putDouble('avj_pend', pd.getDouble('avj_pend') + d);
    if (p.tickCount % 600 !== 0) return;
    var pend = pd.getDouble('avj_pend');
    var disp = Math.sqrt(Math.pow(p.x - pd.getDouble('avj_ax'), 2) + Math.pow(p.z - pd.getDouble('avj_az'), 2));
    reset();
    if (pend > 0 && disp >= pend / 2) avjCommit(p, pd, pend);
    avjPay(p, pd);
  } catch (err) {
    if (AVJ_ERR++ % 600 === 0) console.error('[journey] ' + err);
  }
});
