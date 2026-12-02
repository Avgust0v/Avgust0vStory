// AvgustovStory 1.4.0 (02.12.2026, user: "1 статичный на игрока"): Create Power Loader's ground (static) chunk loaders are
// on again (config/create_power_loader-server.toml enableStatic = true; the quest "Загрузчик чанков" and the server rules
// promised them while they were off), limited to ONE loader block standing in the world per player. Power Loader has no
// limit of its own, so it is counted here when a player places one: the player's list (server persistentData
// "avpl_<uuid>" = "dim x y z;...") is first cleaned of loaders that are no longer there (broken, or assembled into a train
// or contraption), and a placement over the limit is cancelled (the item stays in hand). Loaders riding trains and
// contraptions are not limited; loaders attached to stations stand in the world and count. Creative mode is not limited.
const AVPL_IDS = { 'create_power_loader:andesite_chunk_loader': 1, 'create_power_loader:brass_chunk_loader': 1,
  'create_power_loader:empty_andesite_chunk_loader': 1, 'create_power_loader:empty_brass_chunk_loader': 1 };
const AVPL_LIMIT = 1;

function avplList(pd, uuid) {
  var k = 'avpl_' + uuid;
  return pd.contains(k) ? String(pd.getString(k)).split(';').filter(function (x) { return x.length > 0; }) : [];
}
// 1.4.0 review: a loader in an unloaded chunk counts as standing (reading the block would load the chunk on the main thread)
const AVPL_POS = Java.loadClass('net.minecraft.core.BlockPos');
function avplStanding(server, entry) {
  var a = entry.split(' ');
  var level = null;
  server.getAllLevels().forEach(function (l) { if (String(l.dimension) === a[0]) level = l; });
  if (level == null) return false;
  if (!level.isLoaded(new AVPL_POS(Number(a[1]), Number(a[2]), Number(a[3])))) return true;
  return AVPL_IDS[String(level.getBlock(Number(a[1]), Number(a[2]), Number(a[3])).id)] === 1;
}

BlockEvents.placed(function (e) {
  var id = String(e.block.id);
  if (AVPL_IDS[id] !== 1) return;
  var p = e.player;
  // 1.4.0 review: e.cancel() works by throwing KubeJS's EventExit, which a JS catch swallows — so the decision is made in
  // the try and the cancel happens after it (as in avgustov_bird_density.js). Deployers (FakePlayer) cannot place loaders.
  if (p == null) return;
  if (p instanceof Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer')) { e.cancel(); return; }
  if (!p.isPlayer() || p.isCreative()) return;
  var deny = null;
  try {
    var s = p.server, pd = s.persistentData, uuid = String(p.uuid);
    var here = String(e.block.level.dimension) + ' ' + e.block.x + ' ' + e.block.y + ' ' + e.block.z;
    var list = avplList(pd, uuid).filter(function (x) { return x !== here && avplStanding(s, x); });
    if (list.length >= AVPL_LIMIT) {
      deny = list[0];
      var w = list[0].split(' ');
      s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([
        { text: 'Загрузчик чанков на земле — один на игрока. ', color: 'gold' },
        { text: 'Ваш уже стоит: ' + w[1] + ' ' + w[2] + ' ' + w[3] + ' (' + w[0].replace('minecraft:', '') + '). ', color: 'yellow' },
        { text: 'Сломайте его, чтобы поставить здесь. На поездах и машинах ограничения нет.', color: 'gray' }]));
    } else {
      list.push(here);
      pd.putString('avpl_' + uuid, list.join(';'));
    }
  } catch (err) { console.error('[chunk-loader-limit] ' + p.username + ' at ' + e.block.pos + ': ' + err); }
  if (deny != null) e.cancel();
});
