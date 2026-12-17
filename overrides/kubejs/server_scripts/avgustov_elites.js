// ignored: true
// 1.7.0 (16.12.2026): заменён модом avgustov_threat (mark/Marks.java, mark/Trait.java). На живом сервере 1.6.1 его нет, файл оставлен как запасной путь до выпуска.
// Вернуть скрипту работу: убрать первую строку, мод тогда сам отойдёт (core/Sys.java). avgustov_elites.js и avgustov_mob_zones.js возвращайте только вместе.
// AvgustovStory 1.6.2 (16.12.2026; PLAN_2026-12-16_challenge.md, stage 1): «Меченые».
// The elites of the mob zones (avgustov_mob_zones.js: 2-10% of monsters by zone, x2 health, Speed I) get a name, a look and
// one or two traits, so a fight with one is a different fight, not a longer one. The idea of random traits is common to
// RPG packs (Prominence II's mythic affixes, Apotheosis and Champions elites); here it is a server script, no client mod.
// - Traits (AVEL): level = from which zone level it may appear; a mob of level 3 has two with 30%, of level 4 with 60%.
// - Name: «<mob> «Гроза»», shown when a player aims at the mob (and by Jade); the mob's particles show the trait from afar.
// - First meeting with a trait (12 blocks): one line in chat on how to fight it, once per player.
// - Reward: experience and spurs as before (x1.5 with two traits) and, with 45% per trait, avgustov:elite/<trait>
//   (tools/challenge_loot.js); advancement avgustov:elite/<trait> for every player within 32 blocks (quests in «События
//   мира»), scoreboard av_marked.
// - Cost: only marked mobs are kept in AVEL_LIVE and only those near a player do anything, once a second.
// State: persistentData avElite (mob zones), avTraits ("storm,giant").
const AVEL = {
  flame:  { level: 1, name: 'Пламя', color: 'gold', part: 'minecraft:flame', hint: 'бьёт — и вы горите. Сам в огне не горит. Держите рядом воду.' },
  frost:  { level: 1, name: 'Стужа', color: 'aqua', part: 'minecraft:snowflake', hint: 'каждый удар морозит и сковывает шаг. Бейте издали.' },
  thorns: { level: 1, name: 'Шипы', color: 'dark_green', part: 'minecraft:crit', hint: 'удары вблизи отдаются вам самим. Стрелы и пули безопасны.' },
  plague: { level: 1, name: 'Чума', color: 'green', part: 'minecraft:item_slime', hint: 'отравляет, а после смерти оставляет ядовитое облако. Не стойте над телом.' },
  giant:  { level: 1, name: 'Исполин', color: 'yellow', part: null, hint: 'велик, крепок и медлителен. От него легко уйти.' },
  powder: { level: 2, name: 'Порох', color: 'red', part: 'minecraft:smoke', hint: 'после смерти взрывается. Отбегите, когда зашипит. Блоки целы.' },
  blood:  { level: 2, name: 'Кровопийца', color: 'dark_red', part: 'minecraft:damage_indicator', hint: 'лечится каждым ударом по вам. Не давайте себя бить.' },
  blink:  { level: 2, name: 'Морок', color: 'light_purple', part: 'minecraft:portal', hint: 'получив удар, оказывается у вас за спиной.' },
  swarm:  { level: 2, name: 'Рой', color: 'dark_aqua', part: 'minecraft:witch', hint: 'после смерти распадается на трёх малых.' },
  shell:  { level: 2, name: 'Панцирь', color: 'gray', part: 'minecraft:end_rod', hint: 'щит нарастает снова, если его не бить восемь секунд.' },
  storm:  { level: 3, name: 'Гроза', color: 'blue', part: 'minecraft:electric_spark', hint: 'метит землю под вами — выйдите из круга, пока не ударила молния.' },
  alpha:  { level: 3, name: 'Вожак', color: 'white', part: 'minecraft:angry_villager', hint: 'рядом с ним все враги быстрее и сильнее. Убейте его первым.' }
};
const AVEL_KEYS = Object.keys(AVEL);
// mobs some traits make no sense for (they blow up, split or have no body)
const AVEL_SKIP = { 'minecraft:slime': 1, 'minecraft:magma_cube': 1, 'minecraft:silverfish': 1, 'minecraft:endermite': 1, 'minecraft:vex': 1, 'minecraft:ghast': 1, 'minecraft:shulker': 1, 'minecraft:phantom': 1 };
const AVEL_ONLY = { 'minecraft:creeper': ['shell', 'alpha', 'giant', 'blink'] };
var AVEL_LIVE = {};
var AVEL_FAKE = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');

function avelTraits(m) { var t = m && m.persistentData ? String(m.persistentData.getString('avTraits')) : ''; return t ? t.split(',') : []; }
function avelHas(m, k) { return avelTraits(m).indexOf(k) >= 0; }
function avelEntId(m) { return avbsId(m); }
function avelPick(id, lvl) {
  var pool = (AVEL_ONLY[id] || AVEL_KEYS).filter(function (k) { return AVEL[k].level <= lvl; }), out = [];
  var n = lvl >= 4 && Math.random() < 0.6 || lvl === 3 && Math.random() < 0.3 ? 2 : 1;
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}
// called by the mob zones (and /avmark) for a fresh elite, before it joins the world
function avelMark(m, lvl, forced) {
  var id = avelEntId(m); if (AVEL_SKIP[id]) return;
  var list = forced || avelPick(id, lvl); if (!list.length) return;
  m.persistentData.putString('avTraits', list.join(','));
  var name = Text.translate('entity.' + id.replace(':', '.')), c = AVEL[list[0]].color;
  var tag = Text.of(' «' + list.map(function (k) { return AVEL[k].name; }).join(' · ') + '»');
  var paint = c.replace(/_([a-z])/g, function (a, b) { return b.toUpperCase(); });
  m.setCustomName(name.append(typeof tag[paint] === 'function' ? tag[paint]() : tag.gold()));
  m.setCustomNameVisible(false);
  var big = list.indexOf('giant') >= 0;
  avsqMod(m, AVSQ_Attr.SCALE, 'mark_scale', big ? 0.5 : 0.1, AVSQ_Op.ADD_MULTIPLIED_BASE);
  if (big) {
    avsqMod(m, AVSQ_Attr.MAX_HEALTH, 'mark_hp', 0.6, AVSQ_Op.ADD_MULTIPLIED_BASE);
    avsqMod(m, AVSQ_Attr.MOVEMENT_SPEED, 'mark_speed', -0.3, AVSQ_Op.ADD_MULTIPLIED_BASE);
    avsqMod(m, AVSQ_Attr.KNOCKBACK_RESISTANCE, 'mark_kb', 0.7, AVSQ_Op.ADD_VALUE);
  }
  if (list.indexOf('flame') >= 0) avsqEffect(m, AVSQ_Effects.FIRE_RESISTANCE, -1, 0);
  if (list.indexOf('shell') >= 0) avelShield(m);
}
function avelShield(m) { avsqEffect(m, AVSQ_Effects.ABSORPTION, 1200, Math.max(1, Math.min(9, Math.round(m.getMaxHealth() * 0.3 / 4)))); m.persistentData.putLong('avShellAt', 0); }

// marked mobs enter the list when they join the world: fresh ones and those loaded with a chunk
EntityEvents.spawned(function (e) {
  var m = e.entity; if (!m || !m.isLiving() || m.isPlayer()) return;
  try { if (String(m.persistentData.getString('avTraits'))) AVEL_LIVE[String(m.uuid)] = m; } catch (err) { avdgOops('elite join', err); }
});

function avelHint(s, p, m, list) {
  var pd = p.persistentData, seen = String(pd.getString('av_marks_seen')).split(',');
  list.forEach(function (k) {
    if (seen.indexOf(k) >= 0) return;
    seen.push(k); pd.putString('av_marks_seen', seen.filter(function (v) { return v; }).join(','));
    avdgTell(s, p, [{ text: '✦ Меченый «' + AVEL[k].name + '»: ', color: AVEL[k].color, bold: true }, { text: AVEL[k].hint, color: 'gray' }]);
  });
}
function avelStorm(s, lvl, m, p) {
  avdgSound(s, lvl, 'minecraft:block.beacon.ambient', p.getX(), p.getY(), p.getZ(), 1.5, 2);
  var dmg = 3 + 1.5 * Math.max(1, m.persistentData.getInt('avZone'));
  avdgMark(s, lvl, { x: p.getX(), y: p.getY(), z: p.getZ(), r: 2.2, ticks: 25, part: 'minecraft:electric_spark', inner: 'minecraft:end_rod', live: function () { return m.isAlive(); },
    boom: function (x, y, z) {
      for (var i = 0; i < 10; i++) avdgPart(lvl, 'minecraft:electric_spark', x, y + i * 0.8, z, 0.15, 0.4, 0.15, 6, 0.2);
      avdgPart(lvl, 'minecraft:flash', x, y + 1, z, 0, 0, 0, 1, 0);
      avdgSound(s, lvl, 'minecraft:entity.lightning_bolt.impact', x, y, z, 1.2, 1.3);
    },
    hit: function (q) { avdgHurt(s, m, q, dmg, 'minecraft:lightning_bolt'); } });
}
// once a second: marked mobs with a player within 24 blocks
function avelStep(s) {
  var now = s.tickCount;
  for (var id in AVEL_LIVE) {
    var m = AVEL_LIVE[id];
    if (!m.isAlive() || m.isRemoved()) { delete AVEL_LIVE[id]; continue; }
    var lvl = avdgLevel(m), x = m.getX(), y = m.getY(), z = m.getZ(), near = avdgNear(lvl, x, y, z, 24);
    if (!near.length) continue;
    var list = avelTraits(m), h = m.getBbHeight(), w = m.getBbWidth() * 0.5;
    list.forEach(function (k) { if (AVEL[k].part) avdgPart(lvl, AVEL[k].part, x, y + h * 0.6, z, w, h * 0.35, w, 4, 0.01); });
    near.forEach(function (p) { if (avsqDist2(p, x, y, z) < 144) avelHint(s, p, m, list); });
    if (list.indexOf('storm') >= 0 && now - (m.persistentData.getLong('avStormAt') || 0) > 120) {
      var t = near.filter(function (p) { return avsqDist2(p, x, y, z) < 256 && m.hasLineOfSight(p); })[0];
      if (t) { m.persistentData.putLong('avStormAt', now); avelStorm(s, lvl, m, t); }
    }
    if (list.indexOf('alpha') >= 0 && now % 80 < 20) {
      lvl.getEntitiesOfClass(AVSQ_Mob, m.getBoundingBox().inflate(10)).forEach(function (o) {
        if (o !== m && o instanceof AVMZ_Enemy && !o.persistentData.getBoolean('avBoss')) { avsqEffect(o, AVSQ_Effects.MOVEMENT_SPEED, 100, 0); avsqEffect(o, AVSQ_Effects.DAMAGE_BOOST, 100, 0); }
      });
    }
    if (list.indexOf('shell') >= 0 && m.getAbsorptionAmount() <= 0) {
      var at = m.persistentData.getLong('avShellAt');
      if (at <= 0) { m.persistentData.putLong('avShellAt', now); avdgSound(s, lvl, 'minecraft:item.shield.break', x, y, z, 1, 0.8); }
      else if (now - at > 160 || now < at) { avelShield(m); avdgPart(lvl, 'minecraft:end_rod', x, y + h / 2, z, w, h / 2, w, 16, 0.05); avdgSound(s, lvl, 'minecraft:block.beacon.activate', x, y, z, 1, 1.6); }
    }
  }
}
ServerEvents.tick(function (e) {
  if (e.server.tickCount % 20 !== 7) return;
  try { avelStep(e.server); } catch (err) { avdgOops('elite step', err); }
});

// the traits that answer to a blow. e.damage = the damage that got through
EntityEvents.afterHurt(function (e) {
  try {
    var v = e.entity, src = e.source, dmg = Number(e.damage); if (!(dmg > 0)) return;
    var a = avbsCauser(src);
    if (v.isPlayer()) { // a marked mob hit a player (its arrows count)
      if (!a || a.isPlayer() || !a.persistentData) return;
      var t = avelTraits(a); if (!t.length) return;
      var lv = Math.max(1, a.persistentData.getInt('avZone'));
      if (t.indexOf('flame') >= 0 && !v.isInWater()) v.setRemainingFireTicks(Math.max(v.getRemainingFireTicks(), 60 + 10 * lv));
      if (t.indexOf('frost') >= 0) { avsqEffect(v, AVSQ_Effects.MOVEMENT_SLOWDOWN, 50, 1); v.setTicksFrozen(Math.min(200, v.getTicksFrozen() + 60)); }
      if (t.indexOf('plague') >= 0) avsqEffect(v, AVSQ_Effects.POISON, 80, 0);
      if (t.indexOf('blood') >= 0 && a.isAlive()) { a.heal(dmg * 1.5); avdgPart(avdgLevel(a), 'minecraft:heart', a.getX(), a.getY() + a.getBbHeight(), a.getZ(), 0.3, 0.2, 0.3, 3, 0); }
      return;
    }
    if (!a || !a.isPlayer() || a instanceof AVEL_FAKE) return; // a player hit a marked mob
    var own = avelTraits(v); if (!own.length || !v.isAlive()) return;
    if (own.indexOf('shell') >= 0) v.persistentData.putLong('avShellAt', a.server.tickCount);
    var melee = !(avbsDirect(src) instanceof AVBS_Projectile) && v.distanceToSqr(a) < 36;
    if (own.indexOf('thorns') >= 0 && melee) avdgHurt(a.server, v, a, Math.min(4, dmg * 0.25), 'minecraft:thorns');
    if (own.indexOf('blink') >= 0 && a.server.tickCount - v.persistentData.getLong('avBlinkAt') > 80 && Math.random() < 0.4) avelBlink(a.server, v, a);
  } catch (err) { avdgOops('elite hurt', err); }
});
function avelBlink(s, m, p) {
  var lvl = avdgLevel(m), yaw = p.getYRot() * Math.PI / 180, x = p.getX() + Math.sin(yaw) * 2, z = p.getZ() - Math.cos(yaw) * 2, y = avdgFloor(lvl, x, p.getY() + 1, z);
  if (Math.abs(y - p.getY()) > 3) return;
  var pos = new AVSQ_POS(Math.floor(x), Math.floor(y), Math.floor(z)), up = pos.above();
  if (!lvl.getBlockState(pos).getCollisionShape(lvl, pos).isEmpty() || !lvl.getBlockState(up).getCollisionShape(lvl, up).isEmpty()) return;
  m.persistentData.putLong('avBlinkAt', s.tickCount);
  avdgPart(lvl, 'minecraft:portal', m.getX(), m.getY() + 1, m.getZ(), 0.4, 0.8, 0.4, 30, 0.3);
  m.teleportTo(x, y, z);
  avdgPart(lvl, 'minecraft:reverse_portal', x, y + 1, z, 0.4, 0.8, 0.4, 30, 0.05);
  avdgSound(s, lvl, 'minecraft:entity.enderman.teleport', x, y, z, 1, 1.2);
}

// death: the traits that act after it, then the reward (moved here from avgustov_mob_zones.js)
EntityEvents.death(function (e) {
  try {
    var m = e.entity; if (!m || m.isPlayer() || !m.persistentData || !m.persistentData.getBoolean('avElite')) return;
    var s = e.server, lvl = avdgLevel(m), x = m.getX(), y = m.getY(), z = m.getZ(), list = avelTraits(m), lv = Math.max(1, Math.min(4, m.persistentData.getInt('avZone')));
    delete AVEL_LIVE[String(m.uuid)];
    if (list.indexOf('plague') >= 0) avdgRun(s, lvl, 'summon minecraft:area_effect_cloud ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + z.toFixed(2) +
      ' {Radius:2.6f,RadiusPerTick:-0.012f,Duration:140,WaitTime:10,potion_contents:{custom_color:5149489,custom_effects:[{id:"minecraft:poison",amplifier:0,duration:100}]}}');
    if (list.indexOf('powder') >= 0) {
      avdgSound(s, lvl, 'minecraft:entity.creeper.primed', x, y, z, 1.5, 0.8);
      avdgMark(s, lvl, { x: x, y: y, z: z, r: 3.5, ticks: 30, part: 'minecraft:flame', inner: 'minecraft:smoke',
        boom: function (bx, by, bz) { avdgPart(lvl, 'minecraft:explosion_emitter', bx, by + 0.5, bz, 0, 0, 0, 1, 0); avdgSound(s, lvl, 'minecraft:entity.generic.explode', bx, by, bz, 2, 1); },
        hit: function (p) { avdgHurt(s, m, p, 5 + 2.5 * lv, 'minecraft:explosion'); avdgPush(p, x, z, 0.8, 0.45); } });
    }
    if (list.indexOf('swarm') >= 0) avelSplit(s, lvl, m, x, y, z);
    var killer = null; try { killer = e.source.getPlayer(); } catch (x2) {}
    // 1.4.0 (audit A11): a Create deployer is a FakePlayer and farmed elite rewards with no player around
    if (!killer || killer instanceof AVEL_FAKE) return;
    var at = x.toFixed(2) + ' ' + (y + 0.5).toFixed(2) + ' ' + z.toFixed(2), f = list.length > 1 ? 1.5 : 1, hunt = typeof avweMul === 'function' ? avweMul('hunt') : 1;
    avdgRun(s, lvl, 'summon minecraft:experience_orb ' + at + ' {Value:' + Math.round(8 * lv * f) + '}');
    if (Math.random() < 0.25 + 0.1 * lv) avdgRun(s, lvl, 'summon minecraft:item ' + at + ' {Item:{id:"numismatics:spur",count:' + Math.round(2 * lv * f * hunt) + '}}');
    list.forEach(function (k) { if (Math.random() < 0.45) avdgRun(s, lvl, 'loot spawn ' + at + ' loot avgustov:elite/' + k); });
    if (!list.length) return;
    avdgNear(lvl, x, y, z, 32).forEach(function (p) {
      list.forEach(function (k) { s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:elite/' + k); });
      s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:elite/any');
      s.runCommandSilent('scoreboard players add ' + p.username + ' av_marked 1');
      s.runCommandSilent('execute if score ' + p.username + ' av_marked matches 50.. run advancement grant ' + p.username + ' only avgustov:elite/hunter');
      if (typeof avweAdd === 'function') avweAdd(s, p, 'hunt', 1);
    });
  } catch (err) { avdgOops('elite death', err); }
});
// three small copies without a trait, an elite flag or loot
function avelSplit(s, lvl, m, x, y, z) {
  var id = avelEntId(m), hp = Math.max(6, m.getAttribute(AVSQ_Attr.MAX_HEALTH).getBaseValue() * 0.4);
  for (var i = 0; i < 3; i++) {
    var a = i * 2.1, tag = 'avel_new' + (AVSQ_SEQ++ % 10000);
    avdgRun(s, lvl, 'execute positioned ' + (x + Math.cos(a) * 0.6).toFixed(2) + ' ' + (y + 0.1).toFixed(2) + ' ' + (z + Math.sin(a) * 0.6).toFixed(2) + ' summon ' + id + ' run tag @s add ' + tag);
    lvl.getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(x - 3, y - 3, z - 3, x + 3, y + 4, z + 3)).forEach(function (c) {
      if (!c.getTags().contains(tag)) return;
      c.removeTag(tag);
      avsqMod(c, AVSQ_Attr.SCALE, 'mark_scale', -0.45, AVSQ_Op.ADD_MULTIPLIED_BASE);
      c.getAttribute(AVSQ_Attr.MAX_HEALTH).setBaseValue(hp); c.setHealth(hp);
      s.runCommandSilent('data merge entity ' + String(c.uuid) + ' {DeathLootTable:"minecraft:empty"}');
    });
  }
  avdgPart(lvl, 'minecraft:poof', x, y + 0.5, z, 0.6, 0.4, 0.6, 20, 0.05);
}

ServerEvents.loaded(function (e) { e.server.runCommandSilent('scoreboard objectives add av_marked dummy ' + JSON.stringify({ text: 'Охотники на меченых' })); });

// /avmark <entity> [trait[,trait]] (op level 2): a marked mob 4 blocks in front, zone level 3 — for checks in the game
ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments;
  var make = function (ctx, traits) {
    var src = ctx.source, s = src.getServer(), lvl = src.getLevel(), at = src.getPosition(), id = String(Arg.STRING.getResult(ctx, 'mob')), tag = 'avel_new' + (AVSQ_SEQ++ % 10000);
    if (id.indexOf(':') < 0) id = 'minecraft:' + id;
    var list = traits ? traits.split('+').filter(function (k) { return AVEL[k]; }) : null;
    if (traits && !list.length) { src.sendSystemMessage(Text.of('Свойства: ' + AVEL_KEYS.join(', '))); return 0; }
    avdgRun(s, lvl, 'execute positioned ' + (at.x() + 4).toFixed(2) + ' ' + at.y().toFixed(2) + ' ' + at.z().toFixed(2) + ' summon ' + id + ' run tag @s add ' + tag);
    return avdgLater(s, 'avmark', function () { lvl.getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(at.x() - 8, at.y() - 8, at.z() - 8, at.x() + 8, at.y() + 8, at.z() + 8)).forEach(function (m) {
      if (!m.getTags().contains(tag)) return;
      m.removeTag(tag); m.persistentData.putBoolean('avElite', true); m.persistentData.putInt('avZone', 3);
      avsqMod(m, AVSQ_Attr.MAX_HEALTH, 'zone_elite', 1.0, AVSQ_Op.ADD_MULTIPLIED_BASE);
      avelMark(m, 3, list); m.setHealth(m.getMaxHealth()); AVEL_LIVE[String(m.uuid)] = m;
      src.sendSystemMessage(Text.of('Меченый: ' + id + ' — ' + avelTraits(m).join(', ') + ', здоровье ' + m.getMaxHealth().toFixed(0)));
    }); });
  };
  e.register(C.literal('avmark').requires(function (src) { return src.hasPermission(2); })
    .then(C.argument('mob', Arg.STRING.create(e)).executes(function (ctx) { return make(ctx, null); })
      .then(C.argument('traits', Arg.STRING.create(e)).executes(function (ctx) { return make(ctx, String(Arg.STRING.getResult(ctx, 'traits'))); }))));
});
