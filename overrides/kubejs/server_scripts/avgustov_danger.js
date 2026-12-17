// ignored: true
// AvgustovStory 1.6.2 (16.12.2026, user: «проведи анализ сборки Аркания и подобных… какие механики и эффекты, сложность и
// разнообразие»): shared tools for telegraphed attacks, used by the marked mobs (avgustov_elites.js) and the boss faces
// (avgustov_faces.js). Rules of every attack built on them (PLAN_2026-12-16_challenge.md):
// - a warning of a second or more on the ground where the blow lands: whoever walks out takes nothing;
// - no block is ever broken or set alight; only players in survival or adventure are hit;
// - the blow has the mob as its source (a shield stops it, the death message names the mob). The bosses' own damage
//   multiplier (AVBS.out, AVFC) is divided out, so the numbers written in the attacks are the real ones before armour on
//   normal difficulty (hard adds half, as to every mob's blow).
// Everything works in any dimension: commands run through 'execute in <dimension>'.
var AVDG_OOPS = {};
function avdgOops(where, err) { if (!AVDG_OOPS[where]) { AVDG_OOPS[where] = true; console.error('[danger] ' + where + ' failed: ' + err); } }
// Entity.level is a property in KubeJS (see avgustov_bosses.js)
function avdgLevel(ent) { var l = ent.level; return typeof l === 'function' ? ent.level() : l; }
function avdgDim(lvl) { var d = lvl.dimension; return String(typeof d === 'function' ? lvl.dimension().location() : d); }
function avdgRun(s, lvl, cmd) { s.runCommandSilent('execute in ' + avdgDim(lvl) + ' run ' + cmd); }
// n particles around a point (dx dy dz = spread); sent to players within 32 blocks
function avdgPart(lvl, part, x, y, z, dx, dy, dz, n, speed) { try { lvl.spawnParticles(part, false, x, y, z, dx, dy, dz, n, speed || 0); } catch (err) { avdgOops('particle ' + part, err); } }
function avdgSound(s, lvl, snd, x, y, z, vol, pitch) { avdgRun(s, lvl, 'playsound ' + snd + ' hostile @a ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + z.toFixed(1) + ' ' + vol + ' ' + pitch); }
function avdgRing(lvl, part, x, y, z, r, step) {
  var n = Math.max(8, Math.round(r * 2 * Math.PI / (step || 0.7)));
  for (var i = 0; i < n; i++) { var a = i * 2 * Math.PI / n; avdgPart(lvl, part, x + Math.cos(a) * r, y + 0.15, z + Math.sin(a) * r, 0, 0, 0, 1, 0); }
}
// the floor under a point: down to 12 blocks below; the y itself when nothing is there (flying, deep water)
function avdgFloor(lvl, x, y, z) {
  try {
    var bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y + 0.2);
    for (var i = 0; i <= 12; i++) {
      var p = new AVSQ_POS(bx, by - i - 1, bz), st = lvl.getBlockState(p);
      if (!st.getCollisionShape(lvl, p).isEmpty()) return by - i;
    }
  } catch (err) { avdgOops('floor', err); }
  return y;
}
// 1.21 queues a command that runs inside another command until the outer one ends, so a command handler that summons and
// then looks for the mob does it a tick later
function avdgLater(s, where, fn) { s.scheduleInTicks(1, function () { try { fn(); } catch (err) { avdgOops(where, err); } }); return 1; }
function avdgFoe(p) { return p.isAlive() && !p.isSpectator() && !p.isCreative(); }
// players that can be hit within r of a point of this level
function avdgNear(lvl, x, y, z, r) {
  var out = [], pl = lvl.players; if (typeof pl === 'function') pl = lvl.players();
  pl.forEach(function (p) { if (avdgFoe(p) && avsqDist2(p, x, y, z) <= r * r) out.push(p); });
  return out;
}
// what the boss hooks multiply this mob's damage by
function avdgOut(m) {
  var f = 1;
  try { var b = AVBS[avbsId(m)]; if (b) f *= b.out; if (typeof avfcOut === 'function') f *= avfcOut(m); } catch (err) { avdgOops('out', err); }
  return f > 0 ? f : 1;
}
function avdgHurt(s, m, p, dmg, type) {
  if (!avdgFoe(p) || dmg <= 0) return;
  s.runCommandSilent('damage ' + String(p.uuid) + ' ' + (dmg / avdgOut(m)).toFixed(2) + ' ' + (type || 'minecraft:mob_attack') + ' by ' + String(m.uuid));
}
// a push away from (x, z), strength and lift in blocks per tick (negative strength pulls)
function avdgPush(p, x, z, strength, up) {
  var dx = p.getX() - x, dz = p.getZ() - z, d = Math.sqrt(dx * dx + dz * dz) || 1;
  try { p.setMotionX(dx / d * strength); p.setMotionY(up); p.setMotionZ(dz / d * strength); p.hurtMarked = true; } catch (err) { avdgOops('push', err); }
}
// A marked spot: a ring of radius r, an inner ring that closes in as the time runs out, then the blow on whoever still
// stands inside. o: x y z, r, ticks, part (ring), inner (closing ring), boom(x, y, z) (effects), hit(p), live() (optional:
// the blow is dropped when it returns false, e.g. the boss is dead), delay (ticks before the ring shows)
function avdgMark(s, lvl, o) {
  var y = avdgFloor(lvl, o.x, o.y, o.z), steps = Math.max(2, Math.round(o.ticks / 5));
  var draw = function (k) {
    s.scheduleInTicks(k === 0 ? (o.delay || 1) : 5, function () {
      try {
        if (o.live && !o.live()) return;
        if (k < steps) {
          avdgRing(lvl, o.part, o.x, y, o.z, o.r, 0.8);
          if (k > 0) avdgRing(lvl, o.inner || o.part, o.x, y, o.z, o.r * (1 - k / steps), 1.0);
          draw(k + 1);
          return;
        }
        if (o.boom) o.boom(o.x, y, o.z);
        avdgNear(lvl, o.x, y, o.z, o.r + 5).forEach(function (p) {
          var dx = p.getX() - o.x, dz = p.getZ() - o.z, dy = p.getY() - y;
          if (dx * dx + dz * dz <= o.r * o.r && dy > -1.5 && dy < 3.5) o.hit(p);
        });
      } catch (err) { avdgOops('mark', err); }
    });
  };
  draw(0);
}
// A wave on the ground running out from a point: hits whoever stands on the ground as it passes — jump over it.
// o: x y z, r (how far), speed (blocks per step of 2 ticks), part, hit(p), live(), delay
function avdgWave(s, lvl, o) {
  var y = avdgFloor(lvl, o.x, o.y, o.z), done = {}, v = o.speed || 0.9;
  var go = function (r) {
    s.scheduleInTicks(r === 0 ? (o.delay || 1) : 2, function () {
      try {
        if (r > o.r || (o.live && !o.live())) return;
        var at = r + v;
        avdgRing(lvl, o.part, o.x, y, o.z, at, 0.9);
        avdgNear(lvl, o.x, y, o.z, at + 4).forEach(function (p) {
          var id = String(p.uuid); if (done[id]) return;
          var d = Math.sqrt(Math.pow(p.getX() - o.x, 2) + Math.pow(p.getZ() - o.z, 2));
          if (Math.abs(d - at) > v * 0.75 || Math.abs(p.getY() - y) > 3) return;
          done[id] = true;
          if (p.onGround() || p.isInWater()) o.hit(p);
        });
        go(at);
      } catch (err) { avdgOops('wave', err); }
    });
  };
  go(0);
}
function avdgBar(s, p, text, color) { s.runCommandSilent('title ' + p.username + ' actionbar ' + JSON.stringify({ text: text, color: color || 'red', bold: true })); }
function avdgTell(s, p, parts) { s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([''].concat(parts))); }
