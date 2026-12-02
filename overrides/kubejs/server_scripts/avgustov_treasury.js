// AvgustovStory 1.4.0 (03.12.2026; user: "брать идеи из других сборок, форумов"; the mid-game analysis W3_midgame.md:
// 0 hand-ins to Ratibor because orders are handed in by hand from the inventory, and Create packages delivered nothing;
// idea "Казённый заказ" from Brassworks Missions, R_mods.md §5.1 and R2_community.md 1.4): «Казна гильдии».
// A single chest or a barrel named «Казна» (anvil) placed by a guild member becomes the guild's treasury (one per guild, the
// last one placed). Every 5 s, while somebody of the guild is online and its chunk is loaded, the treasury takes the goods
// of this week's open Ratibor orders (board of avgustov_ratibor.js) out of the container and adds them to the order's own
// FTB Quests item tasks — the same progress the quest book shows and a hand-in from the inventory adds to, so the two never
// disagree and FTB completes the order itself. Create packages, belts and funnels can fill Ratibor's orders that way (a
// package must be unpacked by a packager attached to the treasury). What is not complete by Monday is reset with the week.
// Review 03.12 (audit-2026-12-02/review_treasury.md): one counter (FTB task progress), no work in the minutes between the
// week change and Ratibor's new board, no double chests (only the named half would count), only items really removed
// count, chat only at 25/50/75 % and on completion, one guild per treasury spot.
// State: server persistentData avtr_<team> = "dim|x|y|z". Uses rtbTeam / rtbWeek / rtbQuest / RTB_SQF / RTB_TEAMS of
// avgustov_ratibor.js and RATIBOR_ORDERS of avgustov_ratibor_orders.js (loaded earlier, same script scope).
var AVTR_NAME = 'казна', AVTR_EVERY = 100;
var AVTR_BR = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
var AVTR_CONTAINER = Java.loadClass('net.minecraft.world.Container');
var AVTR_POS = Java.loadClass('net.minecraft.core.BlockPos');
var AVTR_CHEST = Java.loadClass('net.minecraft.world.level.block.ChestBlock');
var AVTR_ITEMTASK = Java.loadClass('dev.ftb.mods.ftbquests.quest.task.ItemTask');
var AVTR_ERR = 0;

function avtrNamed(be) {
  try { var n = be.getCustomName(); return n != null && String(n.getString()).trim().toLowerCase() === AVTR_NAME; }
  catch (err) { return false; }
}
function avtrIsTreasury(be) { return be != null && be instanceof AVTR_CONTAINER && avtrNamed(be); }
// a chest next to another chest merges into a double chest; only the named half would be read
function avtrSingle(lvl, pos) {
  var st = lvl.getBlockState(pos);
  if (!(st.getBlock() instanceof AVTR_CHEST)) return true;
  return String(st.getValue(AVTR_CHEST.TYPE).getSerializedName()) === 'single';
}
function avtrLevel(s, dim) {
  var found = null;
  s.getAllLevels().forEach(function (l) { if (String(l.dimension) === dim) found = l; });
  return found;
}
function avtrTell(s, team, parts) {
  s.players.forEach(function (q) { if (rtbTeam(q) === team) s.runCommandSilent('tellraw ' + q.username + ' ' + JSON.stringify([{ text: '⚖ Казна: ', color: 'gold' }].concat(parts))); });
}
// takes up to max items of one id out of the container; returns how many were really removed
function avtrTake(be, id, max) {
  var took = 0;
  for (var i = 0; i < be.getContainerSize() && took < max; i++) {
    var st = be.getItem(i);
    if (st.isEmpty() || String(AVTR_BR.ITEM.getKey(st.getItem())) !== id) continue;
    took += be.removeItem(i, Math.min(st.getCount(), max - took)).getCount();
  }
  if (took > 0) be.setChanged();
  return took;
}
// one pass over the guild's open orders of the week
function avtrServe(s, p, team, be) {
  var pd = s.persistentData, w = rtbWeek();
  // Monday 00:00: the week number changes before avgustov_ratibor.js resets the orders and hands out the new board
  // (within a minute, or 3 s after the first login); goods taken in between would be wiped by that reset
  if (!pd.contains('rtb_' + team) || pd.getInt('rtb_' + team) !== w) return;
  var bk = 'rtb_board_' + team;
  if (!pd.contains(bk)) return;
  var keys = String(pd.getString(bk)).split(',');
  var tm = RTB_TEAMS.api().getManager().getTeamForPlayer(p);
  if (!tm.isPresent()) return;
  var td = RTB_SQF.INSTANCE.getOrCreateTeamData(tm.get().getId());
  RATIBOR_ORDERS.forEach(function (o) {
    if (keys.indexOf(o.key) < 0) return;
    var q = rtbQuest(o.id);
    if (q == null || td.isCompleted(q) || !td.canStartTasks(q)) return;
    var max = 0, before = 0, after = 0;
    q.getTasksAsList().forEach(function (t) {
      if (!(t instanceof AVTR_ITEMTASK)) return;
      var m = Number(t.getMaxProgress()), have = Number(td.getProgress(t));
      max += m; before += Math.min(have, m);
      if (have < m) {
        var took = avtrTake(be, String(AVTR_BR.ITEM.getKey(t.getItemStack().getItem())), m - have);
        if (took > 0) { td.addProgress(t, took); have += took; }
      }
      after += Math.min(have, m);
    });
    if (max === 0 || after === before) return;
    if (td.isCompleted(q)) {
      avtrTell(s, team, [{ text: 'заказ «' + o.ru + '» собран и сдан Ратибору. Награда — в книге квестов.', color: 'yellow' }]);
      console.info('[treasury] order ' + o.key + ' completed for team ' + team);
      return;
    }
    [0.25, 0.5, 0.75].forEach(function (thr) {
      if (before / max < thr && after / max >= thr)
        avtrTell(s, team, [{ text: 'заказ «' + o.ru + '» собран на ' + Math.round(thr * 100) + ' %.', color: 'gray' }]);
    });
  });
}

BlockEvents.placed(function (e) {
  var p = e.player;
  if (p == null || !p.isPlayer()) return;
  var lvl = e.level, x = e.block.x, y = e.block.y, z = e.block.z, s = lvl.getServer();
  // the name from the item reaches the block entity during placement; read it a tick later (this also skips a
  // placement cancelled by a claim)
  s.scheduleInTicks(1, function () {
    try {
      var pos = new AVTR_POS(x, y, z), be = lvl.getBlockEntity(pos);
      if (be == null || !avtrNamed(be)) return;
      var team = rtbTeam(p), name = p.username;
      if (!(be instanceof AVTR_CONTAINER)) {
        s.runCommandSilent('tellraw ' + name + ' ' + JSON.stringify([{ text: '⚖ Казна: ', color: 'gold' }, { text: 'этот блок не может быть казной — нужен обычный сундук или бочка.', color: 'gray' }]));
        return;
      }
      if (!avtrSingle(lvl, pos)) {
        s.runCommandSilent('tellraw ' + name + ' ' + JSON.stringify([{ text: '⚖ Казна: ', color: 'gold' }, { text: 'двойной сундук не годится — поставьте одинарный (с Shift) или бочку.', color: 'gray' }]));
        return;
      }
      var pd = s.persistentData, here = String(lvl.dimension) + '|' + x + '|' + y + '|' + z;
      var prev = pd.contains('avtr_' + team) ? String(pd.getString('avtr_' + team)) : null;
      // one guild per treasury spot: a record of another guild at the same place goes
      var stale = [];
      pd.getAllKeys().forEach(function (k) { k = String(k); if (k.indexOf('avtr_') === 0 && k !== 'avtr_' + team && String(pd.getString(k)) === here) stale.push(k); });
      stale.forEach(function (k) { pd.remove(k); });
      pd.putString('avtr_' + team, here);
      var note = prev && prev !== here ? ' Прежняя казна (' + prev.split('|').slice(1).join(' ') + ') больше не работает.' : '';
      avtrTell(s, team, [{ text: 'гильдия открыла казну на ' + x + ' ' + y + ' ' + z + '. Товары заказов Ратибора можно привозить сюда — лентами, воронками, посылками через упаковщик.' + note, color: 'yellow' }]);
      console.info('[treasury] team ' + team + ' treasury at ' + here);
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
      if (!avtrIsTreasury(be) || !avtrSingle(lvl, pos)) {
        pd.remove('avtr_' + team);
        avtrTell(s, team, [{ text: 'казна гильдии разобрана, переименована или стала двойным сундуком. Поставьте новую — одинарный сундук или бочку с именем «Казна».', color: 'gray' }]);
        return;
      }
      avtrServe(s, p, team, be);
    } catch (err) {
      if (AVTR_ERR++ % 100 === 0) console.error('[treasury] ' + (team || '?') + ': ' + err);
    }
  });
});
