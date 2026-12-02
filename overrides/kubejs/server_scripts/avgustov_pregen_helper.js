// AvgustovStory 1.4.0 (02.12.2026, user: "просто надо карту прогрузить через чанки", "утром уже запущу чанки"):
// pre-generation with Chunky must not lag the evening play. The owner starts it by hand in the console
// (`chunky world minecraft:overworld`, `chunky center 0 0`, `chunky radius <r>`, `chunky start`); this helper only
// pauses a RUNNING Chunky task when the first player logs in and resumes it once the server is empty again (checked
// every 30 s). It touches only tasks it paused itself (server persistentData "avpregen_paused"), so a task the owner
// paused or cancelled stays as it is. Chunky API 1.4: ChunkyProvider.get().getApi() — isRunning / pauseTask / continueTask.
const AVPG_WORLDS = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
var avpgApi = null;
function avpgChunky() {
  if (avpgApi == null) avpgApi = Java.loadClass('org.popcraft.chunky.ChunkyProvider').get().getApi();
  return avpgApi;
}
function avpgPaused(pd) { return pd.contains('avpregen_paused') ? String(pd.getString('avpregen_paused')).split(';').filter(function (x) { return x; }) : []; }

PlayerEvents.loggedIn(function (e) {
  try {
    var s = e.server, pd = s.persistentData, api = avpgChunky(), paused = avpgPaused(pd);
    AVPG_WORLDS.forEach(function (w) {
      if (api.isRunning(w) && api.pauseTask(w)) { if (paused.indexOf(w) < 0) paused.push(w); console.info('[pregen] ' + e.player.username + ' joined: Chunky paused in ' + w); }
    });
    pd.putString('avpregen_paused', paused.join(';'));
  } catch (err) { console.error('[pregen] login: ' + err); }
});

ServerEvents.tick(function (e) {
  var s = e.server;
  if (s.tickCount % 600 !== 0 || s.players.size() > 0) return;
  try {
    var pd = s.persistentData, paused = avpgPaused(pd);
    if (!paused.length) return;
    var api = avpgChunky();
    paused.forEach(function (w) { if (api.continueTask(w)) console.info('[pregen] server empty: Chunky continues in ' + w); });
    pd.putString('avpregen_paused', '');
  } catch (err) { console.error('[pregen] resume: ' + err); }
});
