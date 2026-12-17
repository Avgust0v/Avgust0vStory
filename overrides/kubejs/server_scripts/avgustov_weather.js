// AvgustovStory 1.6.2 (15.12.2026, user: «Можно ли дождь сделать ещё более сильным или например бывает лёгкий бывает
// с ветром и ураганом»; of the offered options chose «Гроза чаще» on the server side).
// Vanilla weather (ServerLevel.advanceWeatherCycle): the thunder flag waits 12000–180000 ticks (avg 96000) and stays
// on for 3600–15600; rain waits 12000–180000 and lasts 12000–24000. A storm is rain and thunder at the same time:
// about 1.4 % of the time, rain about 16 %.
// When the game rolls a new waiting time (the timer jumps up while its flag is off), this script shortens it once:
// thunder wait x0.5, rain wait x0.8. Result: rain about 19 % of the time, a storm about 3 %. Durations stay vanilla.
// /weather commands, sleeping through rain and the doWeatherCycle gamerule keep working as before.
// The look of rain (drizzle, rain, downpour, storm) is client side, in the effects mod; High Seas wind in
// config/create_high_seas-server.toml.
var AVWX_THUNDER_WAIT = 0.5;
var AVWX_RAIN_WAIT = 0.8;
var avwxLast = { thunder: -1, rain: -1 };

function avwxShorten(data, kind, now, flagOn, factor) {
  var last = avwxLast[kind];
  avwxLast[kind] = now;
  // the timer only counts down; a value above the last check is a fresh roll
  if (last < 0 || flagOn || now <= last) return;
  var t = Math.max(1, Math.floor(now * factor));
  if (kind === 'thunder') data.setThunderTime(t);
  else data.setRainTime(t);
  avwxLast[kind] = t;
}

ServerEvents.tick(function (e) {
  var server = e.server;
  if (server.getTickCount() % 20 !== 0) return;
  var data = server.overworld().getLevelData();
  if (data.getClearWeatherTime() > 0) {
    avwxLast.thunder = -1;
    avwxLast.rain = -1;
    return;
  }
  avwxShorten(data, 'thunder', Number(data.getThunderTime()), !!data.isThundering(), AVWX_THUNDER_WAIT);
  avwxShorten(data, 'rain', Number(data.getRainTime()), !!data.isRaining(), AVWX_RAIN_WAIT);
});
