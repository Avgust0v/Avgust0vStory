// AvgustovStory 1.3.0 (25.11.2026): guard against the Sable "teleport into the plot area" bug.
// What happened here on 23.11 (VERSIONS.md, server log): after ships were assembled and taken apart near a player
// (Grapple <-> Sable in the log), Amatearasu was moved to -20 480 884 / -20 478 920 — the service area where Sable keeps
// ship blocks — fell into the void, and the server froze generating terrain out there. Upstream: Sable 2.0.5-2.0.6
// (ours, latest) do not convert some teleports/ray hits from ship space to world space (ryanhcode/sable#1640, #1667),
// no fix released yet. The workaround from #1640: no player has any business beyond 1 000 000 blocks from the centre, so
// if one appears there, put them back on their last safe spot (on the ground, normal coordinates) at once — before the
// fall and before the chunk generation that hangs the server. Checked every tick and at login/respawn.
// The rescued player gets a line in chat, the server log gets a [sable-guard] warning, and the fun advancement
// avgustov:fun/one_way_ticket (avgustov_fun.js) marks the trip.
//
// 1.3.2 (29.11.2026): the first real trip (server log 29.11 00:06:47) found the rescue broken: KubeJS cannot see
// Entity.setDeltaMovement(x, y, z) ("Can't find method"), the script threw on that line before the teleport, the player
// stayed out there and the server hung generating terrain. Now the teleport goes first and every extra step is wrapped,
// so nothing optional can stop it again; motion is reset through KubeJS's own setMotionX/Y/Z. The far check runs every
// tick (two comparisons), so the player leaves before the chunks around them are asked for.
// 1.7.0: our mod AvgustovStory Tweaks does this itself (fix "sable_teleport", config/avgustov_tweaks.properties). This script is
// the spare: it only works when the mod is missing or that fix is off or skipped, so the two never act together.
var AVSG_MOD = (function () { try { return Java.loadClass('avgustov.tweaks.Tweaks').active('sable_teleport') === true; } catch (err) { return false; } })();
console.info('[avgustov] Sable teleport guard: ' + (AVSG_MOD ? 'done by AvgustovStory Tweaks, the script is off' : 'done by the script'));
var AVSG_LIMIT = 1000000;

function avsgFar(p) { return Math.abs(p.x) > AVSG_LIMIT || Math.abs(p.z) > AVSG_LIMIT; }

// a world block at the feet (slab, carpet) or right under them; KubeJS's own block access, no vanilla calls
function avsgOnWorldBlock(p) {
  try {
    var b = p.block, isAir = function (x) { return /(^|:)(cave_|void_)?air$/.test(String(x.id)); };
    return !isAir(b) || !isAir(b.down);
  } catch (err) { return false; }
}

function avsgTry(what, fn) {
  try { fn(); } catch (err) { console.error('[sable-guard] ' + what + ' failed: ' + err); }
}

function avsgRescue(p, why) {
  var s = p.server, n = p.username, from = '?';
  var dim = null, x = 0, y = 0, z = 0;
  avsgTry('read position', function () {
    from = Math.round(p.x) + ' ' + Math.round(p.y) + ' ' + Math.round(p.z) + ' in ' + String(p.level.dimension);
  });
  avsgTry('read safe spot', function () {
    var pd = p.persistentData;
    if (pd.contains('avsg_dim')) {
      dim = String(pd.getString('avsg_dim'));
      x = Number(pd.getDouble('avsg_x')); y = Number(pd.getDouble('avsg_y')); z = Number(pd.getDouble('avsg_z'));
    }
  });
  if (dim === null) avsgTry('read world spawn', function () {
    var sp = s.overworld().getSharedSpawnPos();
    dim = 'minecraft:overworld'; x = Number(sp.x) + 0.5; y = Number(sp.y) + 1; z = Number(sp.z) + 0.5;
  });
  // the one step that matters: out of the plot area, now
  if (dim !== null) s.runCommandSilent('execute in ' + dim + ' run tp ' + n + ' ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + z.toFixed(2));
  else s.runCommandSilent('execute in minecraft:overworld positioned 0 0 0 positioned over motion_blocking_no_leaves run tp ' + n + ' ~ ~1 ~');
  avsgTry('reset fall', function () { p.fallDistance = 0; });
  avsgTry('reset motion', function () { p.setMotionX(0); p.setMotionY(0); p.setMotionZ(0); });
  // the remembered spot may be high up (older saves, or a ship deck before 29.11): land softly wherever it is
  avsgTry('slow falling', function () { s.runCommandSilent('effect give ' + n + ' minecraft:slow_falling 20 0 true'); });
  console.warn('[sable-guard] ' + n + ' found at ' + from + ' (' + why + '), returned to ' +
    (dim === null ? 'overworld 0 ~ 0' : dim + ' ' + Math.round(x) + ' ' + Math.round(y) + ' ' + Math.round(z)));
  avsgTry('chat line', function () {
    s.runCommandSilent('tellraw ' + n + ' ' + JSON.stringify([
      { text: 'Вас занесло на край мира. Летописец поймал вас за шиворот и вернул обратно. ', color: 'gold' },
      { text: 'Корабли иногда забывают, где у них верх, а где Земля.', color: 'gray', italic: true }]));
  });
  avsgTry('advancement', function () { s.runCommandSilent('advancement grant ' + n + ' only avgustov:fun/one_way_ticket'); });
}

if (!AVSG_MOD) PlayerEvents.tick(function (e) {
  var p = e.player;
  if (p.isSpectator()) return;
  if (avsgFar(p)) { avsgRescue(p, 'tick'); return; }
  // remember a safe spot about every 2 s: standing on the ground, not riding, not in the void.
  // 29.11: and on real world blocks — on a Sable ship the deck counts as ground, but the world under the player is air
  // (ship blocks live in the plot area), so a deck spot would drop the player from the sky once the ship has flown off.
  if (p.tickCount % 40 === 0 && p.onGround() && !p.isPassenger() && p.y > p.level.getMinBuildHeight() + 2 && avsgOnWorldBlock(p)) {
    var pd = p.persistentData;
    pd.putString('avsg_dim', String(p.level.dimension));
    pd.putDouble('avsg_x', p.x); pd.putDouble('avsg_y', p.y); pd.putDouble('avsg_z', p.z);
  }
});

if (!AVSG_MOD) PlayerEvents.loggedIn(function (e) { if (avsgFar(e.player)) avsgRescue(e.player, 'login'); });
if (!AVSG_MOD) PlayerEvents.respawned(function (e) { if (avsgFar(e.player)) avsgRescue(e.player, 'respawn'); });
