// ignored: true
// AvgustovStory 1.6.2 (16.12.2026, user: «включим защиту… но можно ли её включать только для территории привата?»):
// bosses and raiders break no blocks in claimed chunks. FTB Chunks itself stops only explosions and the mobs of its tag
// ftbchunks:entity_mob_griefing_blacklist (the enderman; raiders added by us): in a test 47 bosses broke 160 blocks of a
// claim, with this script almost none. Outside claims nothing changes.
// How: some boss mods ask EntityMobGriefingEvent (answered per mob below), the others read the game rule mobGriefing, which
// is one for the whole server, and a few ask LivingDestroyBlockEvent for each block. Entities tick one after another, so the rule is switched off just for the tick of a boss that
// stands in (or within 10 blocks of) a claim and back on before the next entity: creepers, villagers and bosses elsewhere
// never see it. The rule is set without a server, so nothing is sent, logged or saved.
// Cataclysm: ignore_mobgriefing is false in its config, otherwise eight of its bosses would ask neither.
const AVGD_RULE = Java.loadClass('net.minecraft.world.level.GameRules').RULE_MOBGRIEFING;
const AVGD_CDP = Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos');
const AVGD_API = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI');
const AVGD_SINGLE = Platform.isClientEnvironment(); // singleplayer: the client ticks its own copies of the entities on another thread
var AVGD_ALL = {}, AVGD_ON = {}, AVGD_N = 0, AVGD_VAL = null, AVGD_HELD = false, AVGD_EARS = false, AVGD_OOPS = {};
function avgdOops(where, err) { if (!AVGD_OOPS[where]) { AVGD_OOPS[where] = true; console.error('[claim-guard] ' + where + ' failed: ' + err); } }
function avgdRelease() { AVGD_HELD = false; AVGD_VAL.set(true, null); }
// is a claimed chunk within 10 blocks of the mob?
function avgdClaimed(m) {
  var lvl = avbsLevel(m), man = AVGD_API.api().getManager(), key = lvl.dimension, x = m.getX(), z = m.getZ(), seen = {};
  if (typeof key === 'function') key = lvl.dimension();
  for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
    var cx = Math.floor((x + i * 10) / 16), cz = Math.floor((z + j * 10) / 16), k = cx + ',' + cz;
    if (seen[k]) continue; seen[k] = true;
    if (man.getChunk(new AVGD_CDP(key, cx, cz)) != null) return true;
  }
  return false;
}
// persistent data avgd_rule = the rule as the owner has it. A crash in the middle of a boss's tick would save it switched off
// for good (farmers stop working then), so it is put back at the next start.
function avgdScan(s) {
  var pd = s.persistentData, rule = AVGD_VAL.get();
  if (!pd.contains('avgd_rule') || pd.getBoolean('avgd_rule') !== rule) pd.putBoolean('avgd_rule', rule);
  var on = {}, n = 0;
  for (var u in AVGD_ALL) {
    var m = AVGD_ALL[u];
    if (m.isRemoved()) { delete AVGD_ALL[u]; continue; } // a dying one still swings (the Withered Abomination)
    if (avgdClaimed(m)) { on[m.getId()] = true; n++; }
  }
  AVGD_ON = on; AVGD_N = n; avgdListen(n > 0);
}
ServerEvents.loaded(function (e) {
  try {
    var pd = e.server.persistentData; AVGD_VAL = e.server.getGameRules().getRule(AVGD_RULE);
    if (pd.getBoolean('avgd_rule') && !AVGD_VAL.get()) { AVGD_VAL.set(true, null); console.warn('[claim-guard] mobGriefing was left off by a crash: on again'); }
  } catch (err) { avgdOops('load', err); }
});
EntityEvents.spawned(function (e) {
  try { var m = e.entity; if (!m || !m.isLiving() || m.isPlayer() || !AVBS[avbsId(m)]) return;
    AVGD_ALL[String(m.uuid)] = m; if (avgdClaimed(m)) { AVGD_ON[m.getId()] = true; AVGD_N++; avgdListen(true); } } catch (err) { avgdOops('spawn', err); }
});
ServerEvents.tick(function (e) {
  if (AVGD_HELD) avgdRelease();
  if (e.server.tickCount % 10 !== 7) return;
  try { if (AVGD_VAL == null) AVGD_VAL = e.server.getGameRules().getRule(AVGD_RULE); avgdScan(e.server); } catch (err) { AVGD_N = 0; avgdOops('scan', err); }
});
// Runs before every entity's tick, about 3 microseconds each, so it is on the bus only while a boss stands in a claim
// (avgdListen). AVGD_BOX keeps the one of the last load, which /reload would leave behind; a server script may not assign to
// `global` itself, so the box comes from startup_scripts/avgustov_shared.js.
const AVGD_BUS = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS, AVGD_PRE = Java.loadClass('net.neoforged.neoforge.event.tick.EntityTickEvent$Pre');
const AVGD_NORMAL = Java.loadClass('net.neoforged.bus.api.EventPriority').NORMAL;
const AVGD_BOX = global.avgd || { ear: null };
const AVGD_EAR = Java.cast(Java.loadClass('java.util.function.Consumer'), function (e) {
  try {
    var m = e.getEntity();
    if (AVGD_SINGLE && avbsLevel(m).isClientSide()) return;
    if (AVGD_HELD) avgdRelease();
    if (AVGD_ON[m.getId()] && AVGD_VAL.get()) { AVGD_HELD = true; AVGD_VAL.set(false, null); }
  } catch (err) { avgdOops('tick', err); }
});
function avgdListen(on) {
  if (on === AVGD_EARS) return;
  AVGD_EARS = on;
  if (on) { AVGD_BOX.ear = AVGD_EAR; AVGD_BUS.addListener(AVGD_NORMAL, false, AVGD_PRE, AVGD_EAR); } else { AVGD_BOX.ear = null; AVGD_BUS.unregister(AVGD_EAR); }
}
if (AVGD_BOX.ear) { AVGD_BUS.unregister(AVGD_BOX.ear); AVGD_BOX.ear = null; }
NativeEvents.onEvent('net.neoforged.neoforge.event.tick.LevelTickEvent$Post', function (e) {
  if (AVGD_HELD && !(AVGD_SINGLE && e.getLevel().isClientSide())) avgdRelease();
});
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.EntityMobGriefingEvent', function (e) {
  try {
    var m = e.getEntity(); if (!m || avbsLevel(m).isClientSide()) return;
    if (AVGD_N > 0 && AVGD_ON[m.getId()]) { e.setCanGrief(false); return; }
    if (m.getTags().contains('avsq') && avgdClaimed(m)) e.setCanGrief(false); // raiders and parcel guards of every kind
  } catch (err) { avgdOops('griefing', err); }
});
// Legendary Monsters also smash blocks while they are being hurt (a player's tick, not theirs), but ask this event first
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingDestroyBlockEvent', function (e) {
  if (AVGD_N === 0) return;
  try { var m = e.getEntity(); if (m && AVGD_ON[m.getId()]) e.setCanceled(true); } catch (err) { avgdOops('destroy', err); }
});
