// ignored: true
// AvgustovStory 1.6.2 (12.12.2026). Squads: the guard of the Predecessors' parcels (avgustov_parcels.js, user: «Можно
// добавить им охрану ещё») and the clan raids (avgustov_raids.js, user: «редкое событие как красная луна… рейды на базы
// кланов… не мобов что спавняться ночью, что-то особенное, разные волны с разными предводителями»).
// - Spawn: 'execute summon' (a plain 'summon' with NBT skips finalizeSpawn: the pillager gets no crossbow, the Umvuthana
//   raptor no followers; boottest 12.12: every unit below comes armed this way), the new mob is found by a temporary tag
//   and set up here. Mob zones (avgustov_mob_zones.js) leave COMMAND spawns alone, so this scaling is the only one.
// - Every squad mob has the tag 'avsq', persistentData avsqOwner ('p<id>' a parcel, 'r<id>' a raid), avsqRole
//   ('guard', 'captain', 'raid', 'leader') and avsqT (era tier). It never despawns; once its owner is gone (the parcel removed, the
//   raid over) it is discarded without drops: every 5 s the squad mobs within 96 blocks of each overworld player are
//   checked against avpcLiveOwners() and avrdLiveOwners().
// - A guard with a home that strays more than 16 blocks with nobody to fight walks back.
// - Killed by a player (not a deployer), a guard drops 1-2 spurs with a 40% chance, a raider 1-3 with 50% (spur = the
//   smallest coin, as for the elites of the mob zones); the raid script counts the kill.
const AVSQ_Mob = Java.loadClass('net.minecraft.world.entity.Mob');
const AVSQ_AABB = Java.loadClass('net.minecraft.world.phys.AABB');
const AVSQ_Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
const AVSQ_Mod = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
const AVSQ_Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
const AVSQ_RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
const AVSQ_Effect = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
const AVSQ_Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
const AVSQ_POS = Java.loadClass('net.minecraft.core.BlockPos');
const AVSQ_HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
const AVSQ_Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
const AVSQ_Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
const AVSQ_Type = Java.loadClass('net.minecraft.world.entity.EntityType');

// unit -> entity, base health multiplier (Umvuthana have 8-12 hp), extra NBT, followers spawned by the unit itself
var AVSQ_UNITS = {
  pillager: { id: 'minecraft:pillager' },
  hunter: { id: 'hunters_return:hunter' },
  marauder: { id: 'illagerinvasion:marauder' },
  vindicator: { id: 'minecraft:vindicator' },
  basher: { id: 'illagerinvasion:basher' },
  inquisitor: { id: 'illagerinvasion:inquisitor' },
  provoker: { id: 'illagerinvasion:provoker' },
  alchemist: { id: 'illagerinvasion:alchemist' },
  archivist: { id: 'illagerinvasion:archivist' },
  iceologer: { id: 'friendsandfoes:iceologer' },
  illusioner: { id: 'friendsandfoes:illusioner' },
  evoker: { id: 'minecraft:evoker' },
  umvuthana: { id: 'mowziesmobs:umvuthana', hp: 3 },
  crane: { id: 'mowziesmobs:umvuthana_crane', hp: 3 },
  raptor: { id: 'mowziesmobs:umvuthana_raptor', hp: 3, followers: ['mowziesmobs:umvuthana_follower_raptor'] },
  brute: { id: 'minecraft:piglin_brute', nbt: '{IsImmuneToZombification:1b}' },
  hoglin: { id: 'minecraft:hoglin', nbt: '{IsImmuneToZombification:1b,CannotBeHunted:1b}' },
  // 13.12 (user: «Продумай ещё более разнообразные юниты в одной группе»; boottest: each one fights a target, none sets
  // blocks alight or burns at noon, and the units of one faction leave each other alone)
  dire_wolf: { id: 'enderzoology:dire_wolf' },
  ravager: { id: 'minecraft:ravager' },
  lion: { id: 'naturalist:lion' },
  boar: { id: 'naturalist:boar' },
  rhino: { id: 'naturalist:rhino' },
  necromancer: { id: 'illagerinvasion:necromancer' },
  surrendered: { id: 'illagerinvasion:surrendered' },
  wither_witch: { id: 'enderzoology:wither_witch' },
  viler_witch: { id: 'earthmobsmod:viler_witch' },
  aptrgangr: { id: 'cataclysm:aptrgangr' },
  piglin: { id: 'minecraft:piglin', nbt: '{IsImmuneToZombification:1b}' },
  piglin_hunter: { id: 'eternalnether:piglin_hunter', nbt: '{IsImmuneToZombification:1b}' },
  berserker: { id: 'cataclysm:ignited_berserker' },
  revenant: { id: 'cataclysm:ignited_revenant' }
};
var AVSQ_SEQ = 0;
const avsqId = function (s) { return AVSQ_RL.fromNamespaceAndPath('avgustov', s); };
// A speed for moveTo/WalkTarget that brings a fast mob down to an illager's pace (0.35). Mowzie's umvuthana keep the default
// base speed 0.7, so driving them with 1.0 made them about four times faster than a sprinting player (raid test 13.12).
function avsqPace(m, speed) {
  var base = 0.35;
  try { base = m.getAttributeBaseValue(AVSQ_Attr.MOVEMENT_SPEED); } catch (x) {}
  return base > 0.35 ? speed * 0.35 / base : speed;
}
function avsqMod(m, attr, key, amount, op) {
  var a = m.getAttribute(attr); if (!a || !amount) return;
  a.addOrReplacePermanentModifier(new AVSQ_Mod(avsqId(key), amount, op));
}
function avsqEffect(m, eff, ticks, amp) { try { m.addEffect(new AVSQ_Effect(eff, ticks, amp || 0)); } catch (err) {} }
function avsqDist2(m, x, y, z) { return Math.pow(m.getX() - x, 2) + Math.pow(m.getY() - y, 2) + Math.pow(m.getZ() - z, 2); }

// the first free block of a column, or null when the chunk is not loaded or the top block is a fluid (water, lava)
function avsqSurface(lvl, x, z) {
  var p = new AVSQ_POS(x, 64, z);
  if (!lvl.isLoaded(p)) return null;
  var y = lvl.getHeight(AVSQ_HM.MOTION_BLOCKING_NO_LEAVES, x, z);
  if (y <= lvl.getMinBuildHeight() + 1) return null;
  if (!lvl.getFluidState(new AVSQ_POS(x, y - 1, z)).isEmpty()) return null;
  return y;
}

// o: owner, role, t (tier), hp (extra multiplier), hpAbs (max health), armor, atk, follow, kb, immobile, name, color,
//    glow (ticks), home [x, y, z], mainhand (item id)
function avsqSetup(s, m, u, o) {
  var pd = m.persistentData;
  m.addTag('avsq');
  pd.putString('avsqOwner', o.owner); pd.putString('avsqRole', o.role || 'guard'); pd.putInt('avsqT', o.t || 0);
  if (o.home) { pd.putInt('avsqHx', o.home[0]); pd.putInt('avsqHy', o.home[1]); pd.putInt('avsqHz', o.home[2]); }
  m.setPersistenceRequired();
  if (AVBS[avbsId(m)]) pd.putInt('avParty', 4); // a boss in a squad has the squad's health: no party scaling on top (avgustov_bosses.js)
  if (u.nbt) s.runCommandSilent('data merge entity ' + String(m.uuid) + ' ' + u.nbt);
  if (o.mainhand) {
    s.runCommandSilent('item replace entity ' + String(m.uuid) + ' weapon.mainhand with ' + o.mainhand);
    m.setDropChance(AVSQ_Slot.MAINHAND, 0);
  }
  if (o.hpAbs) avsqMod(m, AVSQ_Attr.MAX_HEALTH, 'squad_hp', o.hpAbs - m.getAttribute(AVSQ_Attr.MAX_HEALTH).getBaseValue(), AVSQ_Op.ADD_VALUE);
  else avsqMod(m, AVSQ_Attr.MAX_HEALTH, 'squad_hp', (u.hp || 1) * (o.hp || 1) - 1, AVSQ_Op.ADD_MULTIPLIED_BASE);
  avsqMod(m, AVSQ_Attr.ARMOR, 'squad_armor', o.armor || 0, AVSQ_Op.ADD_VALUE);
  avsqMod(m, AVSQ_Attr.ATTACK_DAMAGE, 'squad_atk', o.atk || 0, AVSQ_Op.ADD_VALUE);
  avsqMod(m, AVSQ_Attr.FOLLOW_RANGE, 'squad_follow', o.follow || 0, AVSQ_Op.ADD_VALUE);
  avsqMod(m, AVSQ_Attr.KNOCKBACK_RESISTANCE, 'squad_kb', o.kb || 0, AVSQ_Op.ADD_VALUE);
  if (o.scale) avsqMod(m, AVSQ_Attr.SCALE, 'squad_scale', o.scale - 1, AVSQ_Op.ADD_MULTIPLIED_BASE);
  if (o.immobile) {
    avsqMod(m, AVSQ_Attr.MOVEMENT_SPEED, 'squad_still', -1, AVSQ_Op.ADD_MULTIPLIED_TOTAL);
    avsqMod(m, AVSQ_Attr.JUMP_STRENGTH, 'squad_still', -1, AVSQ_Op.ADD_MULTIPLIED_TOTAL);
    m.persistentData.putBoolean('avsqStill', true); // not pd: a data merge (u.nbt) gives the mob a new one
  }
  if (o.name) {
    var t = Text.of(o.name); t = typeof t[o.color || 'gold'] === 'function' ? t[o.color || 'gold']() : t.gold();
    m.setCustomName(t); m.setCustomNameVisible(true);
  }
  if (o.glow) avsqEffect(m, AVSQ_Effects.GLOWING, o.glow, 0);
  m.setHealth(m.getMaxHealth());
}

// spawn one unit at x y z (block centre recommended); returns [mob, ...followers] (empty when it failed)
function avsqSpawn(s, key, x, y, z, o) {
  var u = AVSQ_UNITS[key]; if (!u) { console.warn('[squads] unknown unit ' + key); return []; }
  var lvl = s.overworld(), tag = 'avsq_new' + (AVSQ_SEQ++ % 10000), out = [];
  s.runCommandSilent('execute in minecraft:overworld positioned ' + x + ' ' + y + ' ' + z + ' summon ' + u.id + ' run tag @s add ' + tag);
  var box = new AVSQ_AABB(x - 3, y - 3, z - 3, x + 3, y + 4, z + 3);
  lvl.getEntitiesOfClass(AVSQ_Mob, box).forEach(function (m) { if (!out.length && m.getTags().contains(tag)) out.push(m); });
  if (!out.length) return out;
  var lead = out[0]; lead.removeTag(tag);
  try { avsqSetup(s, lead, u, o); } catch (err) { console.error('[squads] setup ' + key + ': ' + err); }
  if (u.followers) {
    var fo = {}; for (var k in o) fo[k] = o[k];
    fo.role = o.role === 'leader' ? 'raid' : o.role === 'captain' ? 'guard' : o.role; fo.name = null; fo.hpAbs = 0; fo.mainhand = null; fo.glow = o.glow ? 100 : 0;
    lvl.getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(x - 8, y - 4, z - 8, x + 8, y + 6, z + 8)).forEach(function (m) {
      if (m.getTags().contains('avsq') || u.followers.indexOf(String(AVSQ_Type.getKey(m.getType()))) < 0) return;
      try { avsqSetup(s, m, { hp: u.hp }, fo); out.push(m); } catch (err) { console.error('[squads] follower: ' + err); }
    });
  }
  return out;
}
// positions around a centre: ring k = 0, 1, 2 ... with 6k spots each, the i-th unit takes the i-th free spot
function avsqSpot(cx, cz, i) {
  if (i === 0) return [cx, cz];
  var ring = 1, n = i - 1; while (n >= 6 * ring) { n -= 6 * ring; ring++; }
  var a = n / (6 * ring) * Math.PI * 2 + ring * 0.7, r = ring * 2;
  return [Math.round(cx + Math.cos(a) * r), Math.round(cz + Math.sin(a) * r)];
}
// spawn a list [[unit, count], ...] around cx cz on the surface; returns the mobs (followers included)
function avsqSpawnGroup(s, list, cx, cz, o) {
  var lvl = s.overworld(), mobs = [], i = 0, tries = 0;
  list.forEach(function (e) {
    for (var k = 0; k < e[1]; k++) {
      var y = null, p;
      while (y == null && tries < 80) { p = avsqSpot(cx, cz, i++); y = avsqSurface(lvl, p[0], p[1]); tries++; }
      if (y == null) return;
      avsqSpawn(s, e[0], p[0] + 0.5, y, p[1] + 0.5, o).forEach(function (m) { mobs.push(m); });
    }
  });
  return mobs;
}
// the squad mobs of an owner within r of x y z
function avsqOwned(s, owner, x, y, z, r) {
  var out = [];
  s.overworld().getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(x - r, y - r, z - r, x + r, y + r, z + r)).forEach(function (m) {
    if (m.isAlive() && m.getTags().contains('avsq') && String(m.persistentData.getString('avsqOwner')) === owner) out.push(m);
  });
  return out;
}
function avsqDiscard(s, owner, x, y, z, r) {
  var n = 0; avsqOwned(s, owner, x, y, z, r).forEach(function (m) { m.discard(); n++; });
  return n;
}
// era tier of a team: index of the first era start quest it has not done (as the parcels do for a player's team)
function avsqTeamTier(teamId) {
  try {
    if (typeof RTB_SQF === 'undefined' || typeof rtbQuest !== 'function' || typeof AVPC_ERA_Q === 'undefined') return 1;
    var td = RTB_SQF.INSTANCE.getOrCreateTeamData(teamId);
    for (var i = 0; i < AVPC_ERA_Q.length; i++) { var q = rtbQuest(AVPC_ERA_Q[i]); if (q != null && !td.isCompleted(q)) return i; }
    return AVPC_ERA_Q.length;
  } catch (err) { console.warn('[squads] team tier: ' + err); return 1; }
}

ServerEvents.tick(function (e) {
  var s = e.server;
  if (s.tickCount % 100 !== 37 || s.players.size() === 0) return;
  try {
    var live = {};
    if (typeof avpcLiveOwners === 'function') avpcLiveOwners(s).forEach(function (o) { live[o] = true; });
    if (typeof avrdLiveOwners === 'function') avrdLiveOwners(s).forEach(function (o) { live[o] = true; });
    var lvl = s.overworld(), seen = {};
    s.players.forEach(function (p) {
      if (String(p.level.dimension) !== 'minecraft:overworld') return;
      lvl.getEntitiesOfClass(AVSQ_Mob, p.boundingBox.inflate(96)).forEach(function (m) {
        if (!m.getTags().contains('avsq')) return;
        var id = String(m.uuid); if (seen[id]) return; seen[id] = true;
        var pd = m.persistentData;
        if (!live[String(pd.getString('avsqOwner'))]) { m.discard(); return; }
        var rl = String(pd.getString('avsqRole'));
        if ((rl !== 'guard' && rl !== 'captain') || !pd.contains('avsqHx') || pd.getBoolean('avsqStill')) return;
        var t = m.getTarget();
        if (t != null && t.isAlive()) return;
        var hx = pd.getInt('avsqHx') + 0.5, hy = pd.getInt('avsqHy'), hz = pd.getInt('avsqHz') + 0.5;
        if (avsqDist2(m, hx, hy, hz) > 16 * 16) m.getNavigation().moveTo(hx, hy, hz, avsqPace(m, 1.0));
      });
    });
  } catch (err) { console.error('[squads] tick: ' + err); }
});

// members of one squad do not hurt each other: a boss among raiders strikes wide, and they would turn on it
NativeEvents.onEvent(AVBS_Incoming, function (e) {
  try {
    var v = e.getEntity(); if (v instanceof AVBS_Player || !v.getTags().contains('avsq')) return;
    var a = avbsCauser(e.getSource()); if (!a || a === v || !a.getTags().contains('avsq')) return;
    if (String(a.persistentData.getString('avsqOwner')) === String(v.persistentData.getString('avsqOwner'))) e.setCanceled(true);
  } catch (err) { avbsOops('squad fire', err); }
});

EntityEvents.death(function (e) {
  try {
    var m = e.entity;
    if (!m || !m.getTags || !m.getTags().contains('avsq')) return;
    var killer = null; try { killer = e.source.getPlayer(); } catch (x) {}
    if (killer instanceof AVSQ_Fake) killer = null;
    var role = String(m.persistentData.getString('avsqRole'));
    if (typeof avrdOnDeath === 'function') avrdOnDeath(e.server, m, killer);
    var pos = m.getX().toFixed(2) + ' ' + (m.getY() + 0.5).toFixed(2) + ' ' + m.getZ().toFixed(2);
    // 1.6.2: the parcel guard captain drops avgustov:parcel/captain<t> (tools/parcel_loot.js)
    if (killer && role === 'captain') e.server.runCommandSilent('execute in minecraft:overworld run loot spawn ' + pos + ' loot avgustov:parcel/captain' + Math.min(7, m.persistentData.getInt('avsqT')));
    if (typeof avpcOnGuardDeath === 'function') { try { avpcOnGuardDeath(e.server, m); } catch (err2) { console.error('[squads] parcel guard: ' + err2); } }
    if (!killer || role === 'leader') return;
    var raid = role === 'raid';
    if (Math.random() < (raid ? 0.5 : 0.4)) {
      var n = raid ? 1 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      e.server.runCommandSilent('execute in minecraft:overworld run summon minecraft:item ' + pos + ' {Item:{id:"numismatics:spur",count:' + n + '}}');
    }
  } catch (err) { console.error('[squads] death: ' + err); }
});
