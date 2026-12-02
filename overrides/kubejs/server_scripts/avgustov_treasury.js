// AvgustovStory 1.4.0 (03.12.2026; user: "брать идеи из других сборок, форумов"; the mid-game analysis W3_midgame.md:
// 0 hand-ins to Ratibor because orders are handed in by hand from the inventory, and Create packages delivered nothing;
// idea "Казённый заказ" from Brassworks Missions, R_mods.md §5.1 and R2_community.md 1.4): «Казна гильдии».
// A single chest or barrel named «Казна» (anvil) placed by a guild member becomes the guild's treasury (one per guild, the
// last one placed). Every 5 s, while somebody of the guild is online and its chunk is loaded, the treasury takes the goods
// of this week's open Ratibor orders (avgustov_ratibor.js board, items from avgustov_ratibor_orders.js) out of the
// container, counts them per order and completes the order quest when everything is in — so Create packages, belts and
// funnels can fill Ratibor's orders. What is not complete by Monday burns with the week, like a normal order.
// State: server persistentData avtr_<team> = "dim|x|y|z", avtr_d_<team>_<order> = {"w": week, "got": {item: count}}.
// Uses rtbTeam / rtbWeek / rtbQuest / RTB_SQF / RTB_TEAMS of avgustov_ratibor.js (loaded earlier, same script scope).
var AVTR_NAME = 'казна', AVTR_EVERY = 100;
var AVTR_BR = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
var AVTR_CONTAINER = Java.loadClass('net.minecraft.world.Container');
var AVTR_POS = Java.loadClass('net.minecraft.core.BlockPos');
var AVTR_ERR = 0, AVTR_TOLD = {};

function avtrIsTreasury(be) {
  if (be == null || !(be instanceof AVTR_CONTAINER)) return false;
  try { var n = be.getCustomName(); return n != null && String(n.getString()).trim().toLowerCase() === AVTR_NAME; }
  catch (err) { return false; }
}
function avtrLevel(s, dim) {
  var found = null;
  s.getAllLevels().forEach(function (l) { if (String(l.dimension) === dim) found = l; });
  return found;
}
function avtrTell(s, team, parts) {
  s.players.forEach(function (q) { if (rtbTeam(q) === team) s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '⚖ Казна: ', color: 'gold' }].concat(parts))); });
}
// takes up to max items of one id out of the container; returns how many were taken
function avtrTake(be, id, max) {
  var took = 0;
  for (var i = 0; i < be.getContainerSize() && took < max; i++) {
    var st = be.getItem(i);
    if (st.isEmpty() || String(AVTR_BR.ITEM.getKey(st.getItem())) !== id) continue;
    var k = Math.min(st.getCount(), max - took);
    be.removeItem(i, k);
    took += k;
  }
  if (took > 0) be.setChanged();
  return took;
}
// one pass over the guild's open orders of the week
function avtrServe(s, p, team, be) {
  var pd = s.persistentData, w = rtbWeek(), bk = 'rtb_board_' + team;
  if (!pd.contains(bk)) return;
  var keys = String(pd.getString(bk)).split(',');
  var tm = RTB_TEAMS.api().getManager().getTeamForPlayer(p);
  if (!tm.isPresent()) return;
  var td = RTB_SQF.INSTANCE.getOrCreateTeamData(tm.get().getId());
  RATIBOR_ORDERS.forEach(function (o) {
    if (keys.indexOf(o.key) < 0 || !o.items) return;
    var q = rtbQuest(o.id);
    if (q == null || td.isCompleted(q) || !td.canStartTasks(q)) return;
    var dk = 'avtr_d_' + team + '_' + o.key, rec = null;
    try { rec = pd.contains(dk) ? JSON.parse(String(pd.getString(dk))) : null; } catch (err) { rec = null; }
    if (rec == null || rec.w !== w) rec = { w: w, got: {} };
    var changed = false, complete = true, line = [];
    o.items.forEach(function (spec) {
      var id = spec.split('*')[0], n = Number(spec.split('*')[1] || 1), have = rec.got[id] || 0;
      if (have < n) { var took = avtrTake(be, id, n - have); if (took > 0) { have += took; rec.got[id] = have; changed = true; } }
      if (have < n) complete = false;
      if (line.length) line.push({ text: ', ', color: 'gray' });
      line.push({ text: have + '/' + n + ' ', color: 'yellow' }, { translate: Item.of(id).getItem().getDescriptionId(), color: 'yellow' });
    });
    if (complete) {
      s.runCommandSilent('ftbquests change_progress ' + p.username + ' complete ' + o.id);
      pd.remove(dk);
      avtrTell(s, team, [{ text: 'заказ «' + o.ru + '» собран и сдан Ратибору. Награда — в книге квестов.', color: 'yellow' }]);
      console.info('[treasury] order ' + o.key + ' completed for team ' + team);
      return;
    }
    if (!changed) return;
    pd.putString(dk, JSON.stringify(rec));
    var now = Date.now();
    if (!AVTR_TOLD[dk] || now - AVTR_TOLD[dk] > 60000) {
      AVTR_TOLD[dk] = now;
      avtrTell(s, team, [{ text: 'принято по заказу «' + o.ru + '»: ', color: 'gray' }].concat(line));
    }
  });
}

BlockEvents.placed(function (e) {
  var p = e.player;
  if (p == null || !p.isPlayer()) return;
  var lvl = e.level, x = e.block.x, y = e.block.y, z = e.block.z, s = lvl.getServer();
  // the name from the item reaches the block entity during placement; read it a tick later to be safe
  s.scheduleInTicks(1, function () {
    try {
      var be = lvl.getBlockEntity(new AVTR_POS(x, y, z));
      if (!avtrIsTreasury(be)) return;
      var team = rtbTeam(p), dim = String(lvl.dimension);
      s.persistentData.putString('avtr_' + team, dim + '|' + x + '|' + y + '|' + z);
      avtrTell(s, team, [{ text: 'гильдия открыла казну на ' + x + ' ' + y + ' ' + z + '. Товары для заказов Ратибора можно привозить сюда — посылками, лентами, воронками.', color: 'yellow' }]);
      console.info('[treasury] team ' + team + ' treasury at ' + dim + ' ' + x + ' ' + y + ' ' + z);
    } catch (err) { console.error('[treasury] place: ' + err); }
  });
});

ServerEvents.tick(function (e) {
  var s = e.server;
  if (s.tickCount % AVTR_EVERY !== 0 || s.players.size() === 0) return;
  var seen = {};
  s.players.forEach(function (p) {
    var team = null;
    try {
      team = rtbTeam(p);
      if (seen[team]) return;
      seen[team] = true;
      var pd = s.persistentData;
      if (!pd.contains('avtr_' + team)) return;
      var at = String(pd.getString('avtr_' + team)).split('|');
      var lvl = avtrLevel(s, at[0]);
      if (lvl == null) return;
      var pos = new AVTR_POS(Number(at[1]), Number(at[2]), Number(at[3]));
      if (!lvl.isLoaded(pos)) return;
      var be = lvl.getBlockEntity(pos);
      if (!avtrIsTreasury(be)) {
        pd.remove('avtr_' + team);
        avtrTell(s, team, [{ text: 'казна гильдии разобрана или переименована. Поставьте новую — сундук или бочку с именем «Казна».', color: 'gray' }]);
        return;
      }
      avtrServe(s, p, team, be);
    } catch (err) {
      if (AVTR_ERR++ % 100 === 0) console.error('[treasury] ' + (team || '?') + ': ' + err);
    }
  });
});
