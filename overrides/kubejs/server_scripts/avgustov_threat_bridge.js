// requires: avgustov_threat
// AvgustovStory 1.7.0 (16.12.2026, PLAN_2026-12-16_raids.md): the bridge between our own mod «Набеги и события»
// (tools/avgustov-threat) and the scripts that still live. The names are the ones those scripts already call; behind them
// works the mod, or the same small helper that stood in avgustov_danger.js and avgustov_raids.js before they were switched
// off. The line above keeps this file out when the mod is missing.
// Going back to the scripts: all of them together and with the bridge of tools/avgustov-threat/fallback (see its README).
const AVT = Java.loadClass('avgustov.threat.api.ThreatApi');
const AVT_CLANS = Java.loadClass('avgustov.threat.core.Clans');

// weekend events (mod: event/Weekend.java); called by avgustov_journey.js
function avweMul(key) { return AVT.weekendMul(String(key)); }
function avweAdd(s, p, key, n, once) { AVT.weekendAdd(p, String(key), Math.round(n), once == null ? null : String(once)); }

// helpers of avgustov_village_life.js
var AVDG_OOPS = {};
function avdgOops(where, err) { if (!AVDG_OOPS[where]) { AVDG_OOPS[where] = true; console.error('[bridge] ' + where + ' failed: ' + err); } }
function avdgLevel(ent) { var l = ent.level; return typeof l === 'function' ? ent.level() : l; }
function avdgDim(lvl) { var d = lvl.dimension; return String(typeof d === 'function' ? lvl.dimension().location() : d); }
function avdgRun(s, lvl, cmd) { s.runCommandSilent('execute in ' + avdgDim(lvl) + ' run ' + cmd); }
function avdgPart(lvl, part, x, y, z, dx, dy, dz, n, speed) { try { lvl.spawnParticles(part, false, x, y, z, dx, dy, dz, n, speed || 0); } catch (err) { avdgOops('particle ' + part, err); } }
// a command run inside another command waits for the outer one, so what must look at its result does it a tick later
function avdgLater(s, where, fn) { s.scheduleInTicks(1, function () { try { fn(); } catch (err) { avdgOops(where, err); } }); return 1; }
// the renown of a clan is still in the server's records as avrd_renown_<clan>
function avrdPd(s) { return s.persistentData; }
function avrdTeamId(p) { return String(AVT_CLANS.of(p)); }
// who is a boss, by the mod's own list (data/avgustov_threat/…/ladder.json): avgustov_fun.js asks AVBS for its death messages
var AVBS = {};
function avtBosses() { try { Java.loadClass('avgustov.threat.boss.Ladder').list().forEach(function (b) { AVBS[String(b.id())] = true; }); } catch (err) { avdgOops('bosses', err); } }
avtBosses();
ServerEvents.loaded(function (e) { avtBosses(); });
