// ignored: true
// AvgustovStory 1.6.2 (16.12.2026; PLAN_2026-12-16_challenge.md, stage 1): «Свирепый и Древний лик» — two higher
// difficulties for the bosses of the ladder (AVBS in avgustov_bosses.js). The idea is Arcania's (each boss has a normal, a
// fierce and an ancient level with new attacks and phases) and Prominence II's (challenges that keep growing); before, a
// boss gave a guardian token once and there was no reason to fight it again.
// - Raising: a guardian token used within 32 blocks of a boss at 95%+ health opens an offer in chat; the buttons run
//   /lik 1 (Свирепый, 1 token; the player has beaten this boss before) or /lik 2 (Древний, 2 tokens; has beaten its Fierce
//   face).
// - The trial stone: a guardian token used on a lodestone lists the bosses the player has beaten; a button
//   (/otgolosok <n> <face>) calls the boss's echo to the stone for 1 token (normal), 2 (Fierce) or 3 (Ancient). Only bosses
//   that fight on land (AVFC_ECHO, checked on boottest). The echo stays within 40 blocks of its stone and fades when nobody
//   is there for a minute or after 15 minutes. At most 2 echoes at a time on the server.
// - A face: health x1.35 / x1.8, damage x1.2 / x1.4, a name, an aura of its element, two attacks of the element in turn,
//   every 13 s (Fierce) or 9 s and harder (Ancient). Every attack warns first (avgustov_danger.js).
// - Shards: at half health (Ancient: at 2/3 and 1/3) shards rise around the boss; while one stands the boss takes a
//   quarter of the damage. What still stands after 30 s heals it by 4% each.
// - Reward for every player within 64 blocks: avgustov:boss/fierce<1-6> or ancient<1-6> (tools/challenge_loot.js), on top of
//   the boss's own loot. The first time per boss: +2 tokens for a Fierce face, +4 and a named banner for an Ancient one;
//   scoreboard av_faces, advancements avgustov:boss/* (quests in «Охота на боссов»).
// State: player persistentData av_faces {<boss id>: 1 beaten, 2 fierce, 3 ancient}; boss persistentData avFace (1, 2),
// avFaceHit, avFacePhase, avEcho + avEchoPay / avEchoBy. Older victories are read from av_tokens and av_hearts.
// An echo found after a server restart is removed and its tokens go back to the player.
const AVFC_NAMES = ['', 'Свирепый лик', 'Древний лик'], AVFC_COLORS = ['gray', 'red', 'dark_purple'];
const AVFC_HP = [0, 0.35, 0.8], AVFC_OUT = [1, 1.2, 1.4], AVFC_EVERY = [0, 260, 180], AVFC_COST = [0, 1, 2], AVFC_FIRST = [0, 2, 4];
const AVFC_DMG = [0, 7, 10, 14, 18, 23, 28];           // an attack's damage before armour, by boss tier B1-B6
const AVFC_SHARD_HP = [0, 14, 22, 32, 44, 58, 74];
const AVFC_NO = { 'minecraft:ravager': 1, 'mutantmonsters:mutant_creeper': 1 };
const AVFC_THEMES = {
  fire: { key: 'fire', name: 'огонь', color: 'gold', part: 'minecraft:flame', inner: 'minecraft:lava', block: 'minecraft:magma_block', banner: 'red', powers: ['meteor', 'wave'] },
  frost: { key: 'frost', name: 'лёд', color: 'aqua', part: 'minecraft:snowflake', inner: 'minecraft:end_rod', block: 'minecraft:blue_ice', banner: 'light_blue', powers: ['wave', 'fissure'] },
  storm: { key: 'storm', name: 'гроза', color: 'blue', part: 'minecraft:electric_spark', inner: 'minecraft:end_rod', block: 'minecraft:copper_bulb', banner: 'blue', powers: ['bolts', 'pull'] },
  void: { key: 'void', name: 'пустота', color: 'light_purple', part: 'minecraft:reverse_portal', inner: 'minecraft:witch', block: 'minecraft:crying_obsidian', banner: 'purple', powers: ['pull', 'shade'] },
  sea: { key: 'sea', name: 'море', color: 'dark_aqua', part: 'minecraft:splash', inner: 'minecraft:bubble_pop', block: 'minecraft:sea_lantern', banner: 'cyan', powers: ['geyser', 'wave'] },
  earth: { key: 'earth', name: 'земля', color: 'yellow', part: 'minecraft:crit', inner: 'minecraft:ash', block: 'minecraft:amethyst_block', banner: 'brown', powers: ['fissure', 'wave'] },
  undead: { key: 'undead', name: 'смерть', color: 'dark_gray', part: 'minecraft:soul_fire_flame', inner: 'minecraft:soul', block: 'minecraft:soul_soil', banner: 'black', powers: ['shade', 'fissure'] },
  steel: { key: 'steel', name: 'сталь', color: 'gray', part: 'minecraft:smoke', inner: 'minecraft:flame', block: 'minecraft:redstone_block', banner: 'gray', powers: ['barrage', 'bolts'] }
};
const AVFC_OF = {};
[['fire', 'cataclysm:ignis cataclysm:netherite_monstrosity block_factorys_bosses:infernal_dragon block_factorys_bosses:underworld_knight legendary_monsters:lava_eater livingthings:ancient_blaze livingthings:nether_knight friendsandfoes:wildfire bosses_of_mass_destruction:gauntlet mowziesmobs:umvuthi'],
  ['frost', 'cataclysm:maledictus cataclysm:aptrgangr block_factorys_bosses:yeti legendary_monsters:frostbitten_golem mowziesmobs:frostmaw aquamirae:captain_cornelia bosses_of_mass_destruction:lich'],
  ['storm', 'cataclysm:scylla legendary_monsters:cloud_golem legendary_monsters:annihilation_pursuer mowziesmobs:naga'],
  ['void', 'cataclysm:ender_guardian cataclysm:ender_golem bosses_of_mass_destruction:obsidilith bosses_of_mass_destruction:void_blossom legendary_monsters:endersent legendary_monsters:shulker_mimic mutantmonsters:mutant_enderman unusualend:enderblob_queen unusualend:endstone_golem minecraft:ender_dragon deeperdarker:stalker'],
  ['sea', 'cataclysm:the_leviathan cataclysm:coralssus cataclysm:clawdian block_factorys_bosses:kraken block_factorys_bosses:pirate_captain minecraft:elder_guardian upgrade_aquatic:great_thrasher'],
  ['undead', 'minecraft:wither minecraft:warden legendary_monsters:withered_abomination legendary_monsters:beheaded_knight legendary_monsters:resurrected_knight legendary_monsters:posessed_paladin rottencreatures:dead_beard mutantmonsters:mutant_skeleton illagerinvasion:invoker'],
  ['steel', 'cataclysm:the_harbinger cataclysm:the_prowler mowziesmobs:ferrous_wroughtnaut legendary_monsters:the_obliterator']
].forEach(function (r) { r[1].split(' ').forEach(function (id) { AVFC_OF[id] = r[0]; }); }); // the rest: earth
// what the trial stone can call: bosses that fight on land
const AVFC_ECHO = {};
('mutantmonsters:mutant_zombie mutantmonsters:mutant_skeleton rottencreatures:dead_beard archaion:deepslate_sentinel block_factorys_bosses:pirate_captain mowziesmobs:umvuthi ' +
 'block_factorys_bosses:yeti legendary_monsters:dune_sentinel legendary_monsters:overgrown_colossus legendary_monsters:frostbitten_golem legendary_monsters:skeletosaurus ' +
 'legendary_monsters:beheaded_knight legendary_monsters:resurrected_knight mowziesmobs:frostmaw mowziesmobs:ferrous_wroughtnaut cataclysm:kobolediator cataclysm:wadjet cataclysm:coralssus ' +
 'cataclysm:the_prowler cataclysm:aptrgangr cataclysm:clawdian cataclysm:amethyst_crab aquamirae:captain_cornelia illagerinvasion:invoker block_factorys_bosses:underworld_knight bosses_of_mass_destruction:lich ' +
 'bosses_of_mass_destruction:gauntlet legendary_monsters:withered_abomination legendary_monsters:lava_eater legendary_monsters:cloud_golem cataclysm:ancient_remnant cataclysm:scylla legendary_monsters:posessed_paladin ' +
 'legendary_monsters:ancient_guardian cataclysm:netherite_monstrosity archaion:last_of_deepslate cataclysm:ender_golem bosses_of_mass_destruction:obsidilith legendary_monsters:endersent ' +
 'legendary_monsters:shulker_mimic mutantmonsters:mutant_enderman cataclysm:the_harbinger cataclysm:ignis cataclysm:maledictus cataclysm:ender_guardian legendary_monsters:the_obliterator legendary_monsters:annihilation_pursuer')
  .split(' ').forEach(function (id) { AVFC_ECHO[id] = 1; });
const AVFC_ECHO_MS = 15 * 60000, AVFC_AWAY_MS = 60000, AVFC_LEASH = 40, AVFC_MAX_ECHO = 2;
const AVFC_RUN = String(Date.now()); // this run of the server, written on every echo
const AVFC_Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
var AVFC_LIVE = {}, AVFC_ENDED = {}, AVFC_STONE = {}, AVFC_OWN = false; // ENDED: start time of a fight whose boss has just died

function avfcTier(id) { var b = AVBS[id]; return b ? Number(b.tier.substring(1)) : 1; }
function avfcTheme(id) { return AVFC_THEMES[AVFC_OF[id] || 'earth']; }
function avfcFace(m) { return m && m.persistentData ? m.persistentData.getInt('avFace') : 0; }
function avfcOut(m) { return (AVFC_OUT[avfcFace(m)] || 1) * (m && m.persistentData && m.persistentData.contains('avOut') ? m.persistentData.getFloat('avOut') : 1); } // avOut: a raid's avenger
function avfcKey(id) { return 'entity.' + id.replace(':', '.'); }
function avfcNameJson(id, color) { return { translate: avfcKey(id), fallback: id, color: color || 'yellow' }; }
function avfcIsBoss(id) { return !!AVBS[id] && !AVFC_NO[id]; }
// 0 never beaten, 1 beaten, 2 its Fierce face, 3 its Ancient face
function avfcBest(p, id) {
  var pd = p.persistentData, v = pd.contains('av_faces') ? pd.getCompound('av_faces').getInt(id) : 0;
  if (v) return v;
  if (pd.contains('av_tokens') && pd.getCompound('av_tokens').contains(id)) return 1;
  var root = p.server.persistentData, u = String(p.uuid);
  if (root.contains('av_hearts') && root.getCompound('av_hearts').contains(u) && root.getCompound('av_hearts').getCompound(u).getCompound('bosses').contains(id)) return 1;
  return 0;
}
function avfcRecord(p, id, v) {
  var pd = p.persistentData, best = avfcBest(p, id);
  if (!pd.contains('av_faces')) pd.put('av_faces', new AVFC_Tag());
  pd.getCompound('av_faces').putInt(id, Math.max(v, best));
}
// guardian tokens in the inventory: how many; with take: removes that many, or nothing and returns -1
function avfcTokens(p, take) {
  var inv = p.inventory, have = 0, i, st, size = inv.getContainerSize();
  for (i = 0; i < size; i++) { st = inv.getItem(i); if (String(st.id) === 'kubejs:guardian_token') have += st.count; }
  if (!take) return have;
  if (have < take) return -1;
  for (i = 0; i < size && take > 0; i++) {
    st = inv.getItem(i); if (String(st.id) !== 'kubejs:guardian_token') continue;
    var n = Math.min(take, st.count); st.shrink(n); take -= n;
  }
  return have;
}
function avfcWord(n) { return n === 1 ? '1 жетон' : n + (n > 1 && n < 5 ? ' жетона' : ' жетонов'); }
function avfcSay(s, p, text) { avdgTell(s, p, [{ text: '☠ ', color: 'dark_purple' }, { text: text, color: 'gray' }]); return 0; }
function avfcBossNear(p, r) {
  var best = null, bd = r * r;
  avdgLevel(p).getEntitiesOfClass(AVSQ_Mob, p.getBoundingBox().inflate(r)).forEach(function (m) {
    if (!m.isAlive() || !avfcIsBoss(avbsId(m)) || m.getTags().contains('avsq')) return;
    var d = m.distanceToSqr(p); if (d < bd) { bd = d; best = m; }
  });
  return best;
}
// why this player may not raise this boss to face lv; '' when they may
function avfcWhyNot(p, m, id, lv) {
  var best = avfcBest(p, id), have = avfcFace(m);
  if (have >= lv) return 'этот страж его уже показал.';
  if (best < 1) return 'сначала победите этого стража в обычном облике.';
  if (lv === 2 && best < 2) return 'откроется после победы над Свирепым ликом.';
  if (m.getHealth() < m.getMaxHealth() * 0.95) return 'бой уже идёт, лик меняют до первого удара.';
  return '';
}
function avfcOffer(s, p, m) {
  var id = avbsId(m), T = avfcTheme(id), any = false;
  var parts = [{ text: '☠ ', color: 'dark_purple' }, avfcNameJson(id, 'yellow'), { text: ' · стихия: ' + T.name, color: 'gray' }];
  [1, 2].forEach(function (lv) {
    var no = avfcWhyNot(p, m, id, lv);
    parts.push({ text: '\n' });
    if (no) { parts.push({ text: AVFC_NAMES[lv] + ': ' + no, color: 'dark_gray' }); return; }
    any = true;
    parts.push({ text: '[' + AVFC_NAMES[lv] + ' — ' + avfcWord(AVFC_COST[lv] - AVFC_COST[avfcFace(m)]) + ']', color: lv === 2 ? 'light_purple' : 'red', bold: true, clickEvent: { action: 'run_command', value: '/lik ' + lv },
      hoverEvent: { action: 'show_text', contents: 'Здоровье +' + Math.round(AVFC_HP[lv] * 100) + ' %, урон +' + Math.round((AVFC_OUT[lv] - 1) * 100) + ' %.\nНовые атаки: ' + T.powers.map(function (k) { return AVFC_POWER[k].name; }).join(', ') +
        '.\nПервая победа: +' + AVFC_FIRST[lv] + ' жетона' + (lv === 2 ? ' и знамя' : '') + ' каждому.' } });
  });
  if (any) parts.push({ text: '\nЖетонов стража у вас: ' + avfcTokens(p) + '. Лик меняют до первого удара.', color: 'dark_gray' });
  avdgTell(s, p, parts);
}
function avfcSetName(m, id, lv) {
  var t = Text.of(' · ' + AVFC_NAMES[lv]);
  m.setCustomName(Text.translate(avfcKey(id)).append(lv === 2 ? t.darkPurple() : t.red()));
}
function avfcTrack(s, m) { var L = { m: m, next: s.tickCount + 120, idx: 0, shards: [], until: 0, echo: null, t0: 0 }; AVFC_LIVE[String(m.uuid)] = L; return L; }
// turns a living boss into face lv
function avfcRaise(s, m, lv) {
  var id = avbsId(m), T = avfcTheme(id), lvl = avdgLevel(m), x = m.getX(), y = m.getY(), z = m.getZ(), pd = m.persistentData;
  pd.putInt('avFace', lv); pd.putInt('avFacePhase', 0);
  avsqMod(m, AVSQ_Attr.MAX_HEALTH, 'face_hp', AVFC_HP[lv], AVSQ_Op.ADD_MULTIPLIED_TOTAL);
  if (lv === 2) avsqMod(m, AVSQ_Attr.SCALE, 'face_scale', 0.15, AVSQ_Op.ADD_MULTIPLIED_BASE);
  avsqMod(m, AVSQ_Attr.FOLLOW_RANGE, 'face_follow', 16, AVSQ_Op.ADD_VALUE);
  m.setHealth(m.getMaxHealth());
  avfcSetName(m, id, lv);
  var L = AVFC_LIVE[String(m.uuid)] || avfcTrack(s, m);
  for (var i = 1; i <= 4; i++) avdgRing(lvl, T.part, x, y + i * 0.6, z, 4.5 - i * 0.8, 0.5);
  avdgPart(lvl, T.inner, x, y + m.getBbHeight() / 2, z, 1, m.getBbHeight() / 3, 1, 60, 0.1);
  avdgSound(s, lvl, lv === 2 ? 'minecraft:entity.wither.spawn' : 'minecraft:entity.ender_dragon.growl', x, y, z, 3, lv === 2 ? 0.7 : 0.8);
  avdgNear(lvl, x, y, z, 64).forEach(function (p) {
    s.runCommandSilent('title ' + p.username + ' times 10 60 20');
    s.runCommandSilent('title ' + p.username + ' subtitle ' + JSON.stringify(avfcNameJson(id, 'gray')));
    s.runCommandSilent('title ' + p.username + ' title ' + JSON.stringify({ text: AVFC_NAMES[lv].toUpperCase(), color: AVFC_COLORS[lv], bold: true }));
    avdgTell(s, p, [{ text: '☠ Чего ждать: ', color: 'dark_purple' }, { text: T.powers.map(function (k) { return AVFC_POWER[k].name + ' — ' + AVFC_POWER[k].how; }).join('; ') +
      '. На ' + (lv === 2 ? 'двух третях и трети' : 'половине') + ' здоровья поднимутся осколки: пока они целы, страж почти неуязвим.', color: 'gray' }]);
  });
  console.info('[faces] ' + id + ' raised to ' + lv + ' at ' + x.toFixed(0) + ' ' + y.toFixed(0) + ' ' + z.toFixed(0));
  return L;
}

// ---- attacks -------------------------------------------------------------------------------------------------------
// each: run(c) with c = {s, lvl, m, lv, foes, T, dmg, x, y, z, live}
function avfcHit(c, mul, push, extra) {
  return function (p) { avdgHurt(c.s, c.m, p, c.dmg * mul); if (push) avdgPush(p, c.m.getX(), c.m.getZ(), push, 0.35); if (extra) extra(p); };
}
function avfcElement(c) { // what the element adds to a blow
  var k = c.T.key;
  return function (p) {
    if (k === 'fire' || k === 'steel') p.setRemainingFireTicks(Math.max(p.getRemainingFireTicks(), 60));
    else if (k === 'frost') { avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 60, 1); p.setTicksFrozen(Math.min(240, p.getTicksFrozen() + 100)); }
    else if (k === 'undead') avsqEffect(p, AVSQ_Effects.WITHER, 60, 0);
    else if (k === 'earth' || k === 'sea') avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 40, 0);
  };
}
function avfcBlast(c, snd, pitch) {
  return function (x, y, z) {
    avdgPart(c.lvl, 'minecraft:explosion', x, y + 0.5, z, 0.8, 0.3, 0.8, 4, 0);
    avdgPart(c.lvl, c.T.part, x, y + 0.4, z, 1, 0.5, 1, 30, 0.12);
    avdgPart(c.lvl, c.T.inner, x, y + 0.3, z, 0.8, 0.3, 0.8, 10, 0.05);
    avdgSound(c.s, c.lvl, snd, x, y, z, 1.6, pitch);
  };
}
function avfcSpot(c, x, y, z, r, ticks, delay, boom, hit) {
  avdgMark(c.s, c.lvl, { x: x, y: y, z: z, r: r, ticks: ticks, delay: delay, part: c.T.part, inner: c.T.inner, boom: boom, hit: hit, live: c.live });
}
function avfcLater(c, ticks, where, fn) { c.s.scheduleInTicks(ticks, function () { try { if (c.live()) fn(); } catch (err) { avdgOops(where, err); } }); }
const AVFC_POWER = {
  meteor: { name: 'метеоры', how: 'выйдите из круга', warn: '☄ Метеоры! Выйдите из круга', run: function (c) {
    var boom = avfcBlast(c, 'minecraft:entity.generic.explode', 0.8), hit = avfcHit(c, 1, 0, avfcElement(c));
    var fall = function () { c.foes.forEach(function (p) { if (avdgFoe(p)) avfcSpot(c, p.getX(), p.getY(), p.getZ(), 2.8, 30, 1, boom, hit); }); };
    fall();
    for (var i = 1; i <= c.lv; i++) avfcLater(c, 22 * i, 'meteor', fall);
  } },
  wave: { name: 'волна', how: 'перепрыгните её', warn: '≋ Волна! Прыгайте', run: function (c) {
    var hit = avfcHit(c, 0.9, 0.7, avfcElement(c));
    avdgRing(c.lvl, c.T.inner, c.x, avdgFloor(c.lvl, c.x, c.y, c.z), c.z, 2.5, 0.4);
    for (var i = 0; i < c.lv; i++) avdgWave(c.s, c.lvl, { x: c.x, y: c.y, z: c.z, r: 16, speed: 0.85, delay: 24 + i * 26, part: c.T.part, hit: hit, live: c.live });
  } },
  bolts: { name: 'молнии', how: 'не стойте в кругах', warn: '⚡ Молнии! Не стойте в кругах', run: function (c) {
    var hit = avfcHit(c, 1.05), boom = function (x, y, z) {
      try { c.lvl.spawnLightning(x, y, z, true); } catch (err) { avdgOops('lightning', err); }
      avdgPart(c.lvl, 'minecraft:electric_spark', x, y + 0.5, z, 0.8, 0.5, 0.8, 24, 0.3);
    };
    c.foes.forEach(function (p) {
      avfcSpot(c, p.getX(), p.getY(), p.getZ(), 2.4, 28, 1, boom, hit);
      for (var i = 0; i < 1 + 2 * c.lv; i++) {
        var a = Math.random() * 6.28, r = 3 + Math.random() * 5;
        avfcSpot(c, p.getX() + Math.cos(a) * r, p.getY(), p.getZ() + Math.sin(a) * r, 2.0, 28, 4 + i * 5, boom, hit);
      }
    });
  } },
  pull: { name: 'воронка', how: 'бегите от стража', warn: '◎ Воронка! Бегите от стража', run: function (c) {
    var n = 8, force = c.lv === 2 ? -0.34 : -0.26;
    avdgSound(c.s, c.lvl, 'minecraft:block.portal.trigger', c.x, c.y, c.z, 1.5, 1.4);
    for (var i = 1; i <= n; i++) avfcLater(c, i * 4, 'pull', function () {
      avdgNear(c.lvl, c.m.getX(), c.m.getY(), c.m.getZ(), 20).forEach(function (p) {
        if (c.m.distanceToSqr(p) > 9) avdgPush(p, c.m.getX(), c.m.getZ(), force, p.onGround() ? 0.06 : Math.max(-0.5, p.getMotionY()));
      });
    });
    avfcLater(c, n * 4, 'pull end', function () {
      avfcSpot(c, c.m.getX(), c.m.getY(), c.m.getZ(), 6.5, 30, 1, avfcBlast(c, 'minecraft:entity.warden.sonic_boom', 1.1), avfcHit(c, 1.2, 1.1, avfcElement(c)));
    });
  } },
  shade: { name: 'тень', how: 'страж прыгнет к дальнему, отойдите от него', warn: '☾ Тень! Страж прыгнет к дальнему', run: function (c) {
    var far = c.foes.slice().sort(function (a, b) { return c.m.distanceToSqr(b) - c.m.distanceToSqr(a); })[0];
    c.foes.forEach(function (p) { avsqEffect(p, AVSQ_Effects.DARKNESS, 70, 0); });
    avdgSound(c.s, c.lvl, 'minecraft:entity.phantom.ambient', c.x, c.y, c.z, 2, 0.6);
    avfcLater(c, 24, 'shade', function () {
      if (!avdgFoe(far) || avdgLevel(far) !== c.lvl) return;
      var a = Math.random() * 6.28, x = far.getX() + Math.cos(a) * 3, z = far.getZ() + Math.sin(a) * 3, y = avdgFloor(c.lvl, x, far.getY() + 1, z), w = c.m.getBbWidth() / 2, h = c.m.getBbHeight();
      // big bosses and tight rooms: no jump into a wall, the blow then falls around the boss where it stands
      if (Math.abs(y - far.getY()) < 4 && c.lvl.noCollision(new AVSQ_AABB(x - w, y + 0.1, z - w, x + w, y + h, z + w))) {
        avdgPart(c.lvl, c.T.part, c.m.getX(), c.m.getY() + 1, c.m.getZ(), 0.8, 1, 0.8, 40, 0.05);
        c.m.teleportTo(x, y, z);
      }
      avfcSpot(c, c.m.getX(), c.m.getY(), c.m.getZ(), 4.5, 25, 1, avfcBlast(c, 'minecraft:entity.wither.shoot', 0.7), avfcHit(c, 1.15, 0.6, avfcElement(c)));
    });
  } },
  geyser: { name: 'гейзеры', how: 'выйдите из круга, иначе подбросит', warn: '♒ Гейзеры! Выйдите из круга', run: function (c) {
    var hit = avfcHit(c, 0.8, 0, function (p) { avdgPush(p, p.getX(), p.getZ(), 0, 1.0); }), boom = function (x, y, z) {
      for (var i = 0; i < 8; i++) avdgPart(c.lvl, 'minecraft:cloud', x, y + i * 0.7, z, 0.5, 0.2, 0.5, 6, 0.02);
      avdgPart(c.lvl, 'minecraft:splash', x, y + 1, z, 1, 1, 1, 60, 0.4);
      avdgSound(c.s, c.lvl, 'minecraft:entity.generic.splash', x, y, z, 2, 0.7);
    };
    c.foes.forEach(function (p) {
      avfcSpot(c, p.getX(), p.getY(), p.getZ(), 2.6, 28, 1, boom, hit);
      if (c.lv === 2) for (var i = 0; i < 3; i++) { var a = i * 2.1; avfcSpot(c, p.getX() + Math.cos(a) * 5, p.getY(), p.getZ() + Math.sin(a) * 5, 2.2, 28, 12, boom, hit); }
    });
  } },
  fissure: { name: 'трещина', how: 'шагните в сторону', warn: '⌇ Трещина! Шаг в сторону', run: function (c) {
    var hit = avfcHit(c, 0.95, 0.3, avfcElement(c)), boom = function (x, y, z) {
      avdgPart(c.lvl, c.T.part, x, y + 0.6, z, 0.5, 0.7, 0.5, 14, 0.1);
      avdgPart(c.lvl, 'minecraft:poof', x, y + 0.2, z, 0.5, 0.1, 0.5, 5, 0.03);
      avdgSound(c.s, c.lvl, 'minecraft:block.deepslate.break', x, y, z, 1.4, 0.6);
    };
    var done = {}; // one crack hits a player once
    var once = function (q) { var k = String(q.uuid); if (!done[k]) { done[k] = true; hit(q); } };
    c.foes.forEach(function (p) {
      var base = Math.atan2(p.getZ() - c.z, p.getX() - c.x);
      (c.lv === 2 ? [0, 0.45, -0.45] : [0]).forEach(function (da) {
        for (var i = 1; i <= 7; i++) avfcSpot(c, c.x + Math.cos(base + da) * (1 + i * 2.4), c.y, c.z + Math.sin(base + da) * (1 + i * 2.4), 1.5, 25, 1 + i * 3, boom, once);
      });
    });
  } },
  barrage: { name: 'обстрел', how: 'не стойте на месте', warn: '✹ Обстрел! Не стойте на месте', run: function (c) {
    var boom = avfcBlast(c, 'minecraft:entity.generic.explode', 1.2), hit = avfcHit(c, 0.8, 0.4, avfcElement(c));
    for (var i = 0; i < 4 + 2 * c.lv; i++) avfcLater(c, 1 + i * 9, 'barrage', function () {
      c.foes.forEach(function (p) {
        if (avdgFoe(p)) avfcSpot(c, p.getX() + (Math.random() - 0.5) * 3, p.getY(), p.getZ() + (Math.random() - 0.5) * 3, 2.1, 22, 1, boom, hit);
      });
    });
  } }
};

// ---- shards --------------------------------------------------------------------------------------------------------
function avfcDrop(e) { try { e.getPassengers().forEach(function (q) { q.discard(); }); e.discard(); } catch (err) { avdgOops('shard drop', err); } }
function avfcShards(s, L, foes) {
  var m = L.m, id = avbsId(m), T = avfcTheme(id), lvl = avdgLevel(m), n = Math.min(5, 2 + foes.length), x = m.getX(), y = m.getY(), z = m.getZ();
  var hp = Math.round(AVFC_SHARD_HP[avfcTier(id)] * (avfcFace(m) === 2 ? 1.3 : 1));
  AVFC_OWN = true;
  try {
    for (var i = 0; i < n; i++) {
      var a = i * 2 * Math.PI / n + Math.random() * 0.5, sx = 0, sz = 0, sy = y, ok = false;
      for (var r = 7; r >= 2.5 && !ok; r -= 1.5) {
        sx = x + Math.cos(a) * r; sz = z + Math.sin(a) * r; sy = avdgFloor(lvl, sx, y + 1.5, sz);
        ok = lvl.noCollision(new AVSQ_AABB(sx - 0.6, sy + 0.05, sz - 0.6, sx + 0.6, sy + 1.2, sz + 0.6));
      }
      if (!ok) continue;
      var tag = 'avfc_s' + (AVSQ_SEQ++ % 10000);
      avdgRun(s, lvl, 'summon minecraft:slime ' + sx.toFixed(2) + ' ' + sy.toFixed(2) + ' ' + sz.toFixed(2) + ' {Size:0,NoAI:1b,Silent:1b,PersistenceRequired:1b,Glowing:1b,Tags:["avfc_shard","' + tag + '"],DeathLootTable:"minecraft:empty",' +
        'CustomName:\'{"text":"Осколок","color":"' + T.color + '"}\',CustomNameVisible:1b,active_effects:[{id:"minecraft:invisibility",duration:-1,show_particles:0b}],' +
        'Passengers:[{id:"minecraft:block_display",Tags:["avfc_shard"],block_state:{Name:"' + T.block + '"},brightness:{sky:15,block:15},transformation:{left_rotation:[0.28f,0.36f,0.12f,0.88f],right_rotation:[0f,0f,0f,1f],translation:[-0.45f,-1.1f,-0.45f],scale:[0.9f,0.9f,0.9f]}}]}');
      lvl.getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(sx - 2, sy - 2, sz - 2, sx + 2, sy + 3, sz + 2)).forEach(function (q) {
        if (!q.getTags().contains(tag)) return;
        q.removeTag(tag);
        q.getAttribute(AVSQ_Attr.SCALE).setBaseValue(2.2); q.getAttribute(AVSQ_Attr.KNOCKBACK_RESISTANCE).setBaseValue(1);
        q.getAttribute(AVSQ_Attr.MAX_HEALTH).setBaseValue(hp); q.setHealth(hp);
        L.shards.push(q);
      });
      avdgPart(lvl, T.part, sx, sy + 0.6, sz, 0.4, 0.6, 0.4, 20, 0.08);
    }
  } finally { AVFC_OWN = false; }
  if (!L.shards.length) return;
  L.until = s.tickCount + 600;
  avdgSound(s, lvl, 'minecraft:block.amethyst_block.resonate', x, y, z, 3, 0.6); avdgSound(s, lvl, 'minecraft:block.beacon.power_select', x, y, z, 2, 0.6);
  foes.forEach(function (p) {
    if (p.distanceToSqr(m) < 25) avdgPush(p, x, z, 0.9, 0.35);
    avdgBar(s, p, '❖ Осколки держат щит! Разбейте их (' + L.shards.length + ')', T.color);
  });
}
function avfcShardStep(s, L, foes) {
  var m = L.m, T = avfcTheme(avbsId(m)), lvl = avdgLevel(m), left = L.shards.filter(function (q) { return q.isAlive() && !q.isRemoved(); });
  L.shards = left;
  if (!left.length) {
    avdgSound(s, lvl, 'minecraft:block.glass.break', m.getX(), m.getY(), m.getZ(), 3, 0.5);
    foes.forEach(function (p) { avdgBar(s, p, 'Щит пал! Бейте стража', 'green'); });
    L.next = s.tickCount + 100;
    return;
  }
  if (s.tickCount >= L.until) {
    m.heal(m.getMaxHealth() * 0.04 * left.length); left.forEach(avfcDrop); L.shards = []; L.next = s.tickCount + 60;
    foes.forEach(function (p) { avdgBar(s, p, 'Страж впитал осколки и залечил раны', 'dark_red'); });
    return;
  }
  var thread = T.inner === 'minecraft:lava' ? T.part : T.inner; // a thread of particles from each shard to the boss
  left.forEach(function (q) {
    var x = q.getX(), y = q.getY() + 0.7, z = q.getZ(), dx = m.getX() - x, dy = m.getY() + m.getBbHeight() / 2 - y, dz = m.getZ() - z;
    for (var i = 1; i < 10; i++) avdgPart(lvl, thread, x + dx * i / 10, y + dy * i / 10, z + dz * i / 10, 0, 0, 0, 1, 0);
  });
}

// ---- the fight -----------------------------------------------------------------------------------------------------
function avfcStep(s) {
  for (var id in AVFC_LIVE) {
    var L = AVFC_LIVE[id], m = L.m;
    if (!m.isAlive() || m.isRemoved()) { L.shards.forEach(avfcDrop); AVFC_ENDED[id] = L.t0; delete AVFC_LIVE[id]; continue; }
    var lvl = avdgLevel(m), x = m.getX(), y = m.getY(), z = m.getZ(), lv = avfcFace(m), foes = avdgNear(lvl, x, y, z, 40);
    if (L.echo && !avfcEchoStep(s, L)) continue;
    if (!lv || !foes.length) continue;
    var T = avfcTheme(avbsId(m)), w = m.getBbWidth() * 0.6;
    if (s.tickCount % 20 < 10) avdgRing(lvl, T.part, x, y, z, w + 0.8 + (lv === 2 ? 0.6 : 0), 1.2);
    if (lv === 2) avdgPart(lvl, T.part, x, y + m.getBbHeight() * 0.6, z, w, m.getBbHeight() * 0.3, w, 5, 0.01);
    if (L.shards.length) { avfcShardStep(s, L, foes); continue; }
    if (!m.persistentData.getBoolean('avFaceHit')) continue; // nobody has struck it yet
    var f = m.getHealth() / m.getMaxHealth(), ph = m.persistentData.getInt('avFacePhase'), cut = lv === 2 ? [0.667, 0.334] : [0.5];
    if (ph < cut.length && f <= cut[ph]) { m.persistentData.putInt('avFacePhase', ph + 1); avfcShards(s, L, foes); continue; }
    if (s.tickCount < L.next) continue;
    L.next = s.tickCount + AVFC_EVERY[lv] - Math.round(40 * (1 - f)); // a little faster as it weakens
    avfcPower(s, L, T.powers[L.idx++ % T.powers.length], foes);
  }
}
function avfcPower(s, L, key, foes) {
  var m = L.m, P = AVFC_POWER[key], id = avbsId(m), lv = avfcFace(m) || 1, lvl = avdgLevel(m), T = avfcTheme(id);
  var near = foes.filter(function (p) { return m.distanceToSqr(p) < 900; }).slice(0, 4);
  if (!near.length) return;
  near.forEach(function (p) { avdgBar(s, p, P.warn, T.color); });
  avdgSound(s, lvl, 'minecraft:block.note_block.bell', m.getX(), m.getY(), m.getZ(), 3, 0.6);
  P.run({ s: s, lvl: lvl, m: m, lv: lv, foes: near, T: T, dmg: L.dmg || AVFC_DMG[avfcTier(id)] * (lv === 2 ? 1.2 : 1), x: m.getX(), y: m.getY(), z: m.getZ(), live: function () { return m.isAlive() && !m.isRemoved(); } });
}
ServerEvents.tick(function (e) {
  if (e.server.tickCount % 10 !== 3) return;
  try { avfcStep(e.server); } catch (err) { avdgOops('face step', err); }
});

NativeEvents.onEvent(AVBS_Incoming, function (e) {
  try {
    var v = e.getEntity();
    if (v instanceof AVBS_Player) { var c = avbsCauser(e.getSource()); if (c) { var k = avfcOut(c); if (k !== 1) e.setAmount(e.getAmount() * k); } return; }
    var L = AVFC_LIVE[String(v.uuid)]; if (!L) return;
    var a = avbsCauser(e.getSource()); if (!(a instanceof AVBS_Player)) return;
    if (!v.persistentData.getBoolean('avFaceHit')) { v.persistentData.putBoolean('avFaceHit', true); L.next = a.server.tickCount + 80; }
    if (!L.t0) L.t0 = Date.now();
    if (L.shards.length) { e.setAmount(e.getAmount() * 0.25); avdgBar(a.server, a, '❖ Щит! Сначала разбейте осколки', 'gray'); }
  } catch (err) { avdgOops('face damage', err); }
});

// bosses with a face loaded with a chunk; lost shards and echoes of a stopped server
EntityEvents.spawned(function (e) {
  var m = e.entity; if (!m) return;
  try {
    var s = e.server;
    if (!AVFC_OWN && m.getTags().contains('avfc_shard')) { s.scheduleInTicks(1, function () { avfcDrop(m); }); return; }
    if (!m.isLiving() || m.isPlayer()) return;
    var pd = m.persistentData;
    if (pd.getBoolean('avEcho') && !AVFC_LIVE[String(m.uuid)]) {
      var who = 'avfc_owe_' + pd.getString('avEchoBy'), pay = pd.getInt('avEchoPay');
      // left behind in an unloaded chunk during this run = the players fled: no refund
      if (pay > 0 && String(pd.getString('avEchoRun')) !== AVFC_RUN) { s.persistentData.putInt(who, s.persistentData.getInt(who) + pay); s.scheduleInTicks(40, function () { avfcRefund(s); }); }
      console.info('[faces] stray echo ' + avbsId(m) + ' removed, paid ' + pay + ', run ' + pd.getString('avEchoRun') + ' now ' + AVFC_RUN);
      s.scheduleInTicks(1, function () { m.discard(); });
      return;
    }
    if (avfcFace(m) && !AVFC_LIVE[String(m.uuid)]) avfcTrack(s, m);
  } catch (err) { avdgOops('face join', err); }
});
function avfcRefund(s) {
  s.players.forEach(function (p) {
    var k = 'avfc_owe_' + p.uuid, n = s.persistentData.getInt(k); if (n <= 0) return;
    s.persistentData.putInt(k, 0);
    s.runCommandSilent('give ' + p.username + ' kubejs:guardian_token ' + n);
    avfcSay(s, p, 'Отголосок прервала остановка сервера. Возвращено жетонов: ' + n + '.');
  });
}
PlayerEvents.loggedIn(function (e) { var s = e.server; s.scheduleInTicks(60, function () { try { avfcRefund(s); } catch (err) { avdgOops('refund', err); } }); });

// ---- victory -------------------------------------------------------------------------------------------------------
function avfcBanner(name, id) { // a trophy to hang in the hall; its pattern also goes on a shield
  var T = avfcTheme(id), d = new Date(), two = function (n) { return ('0' + n).slice(-2); };
  return 'give ' + name + ' minecraft:' + T.banner + '_banner[banner_patterns=[{pattern:"minecraft:gradient_up",color:"black"},{pattern:"minecraft:skull",color:"white"},{pattern:"minecraft:curly_border",color:"yellow"}],hide_additional_tooltip={},' +
    'item_name=\'' + JSON.stringify(['', { text: 'Знамя: ', color: 'gold' }, avfcNameJson(id, 'gold')]) + '\',lore=[\'' + JSON.stringify({ text: 'Древний лик · стихия: ' + T.name, color: 'dark_purple', italic: false }) + '\',\'' +
    JSON.stringify({ text: 'В бою был ' + name + ', ' + two(d.getDate()) + '.' + two(d.getMonth() + 1) + '.' + d.getFullYear(), color: 'gray', italic: true }) + '\']] 1';
}
EntityEvents.death(function (e) {
  try {
    var m = e.entity; if (!m || m.isPlayer()) return;
    if (m.getTags().contains('avfc_shard')) { m.getPassengers().forEach(function (q) { q.discard(); }); return; }
    var id = avbsId(m); if (!avfcIsBoss(id) || m.getTags().contains('avsq')) return; // raiders are no victory over a guardian
    // some bosses (Umvuthi, those with a second life) fire this event before they really die, then once more: the victory
    // counts once, when the boss is still dead 3 ticks later
    var s = e.server, near = avdgNear(avdgLevel(m), m.getX(), m.getY(), m.getZ(), 64);
    s.scheduleInTicks(3, function () { try { if (!m.isAlive() && !m.persistentData.getBoolean('avFaceDone')) { m.persistentData.putBoolean('avFaceDone', true); avfcWon(s, m, id, near); } } catch (err) { avdgOops('face won', err); } });
  } catch (err) { avdgOops('face death', err); }
});
function avfcWon(s, m, id, near) {
  var lv = avfcFace(m), uid = String(m.uuid), L = AVFC_LIVE[uid], t0 = L ? L.t0 : AVFC_ENDED[uid] || 0, names = [], tier = avfcTier(id), echo = m.persistentData.getBoolean('avEcho');
  if (L) { L.shards.forEach(avfcDrop); delete AVFC_LIVE[uid]; }
  delete AVFC_ENDED[uid];
  m.persistentData.putInt('avEchoPay', 0); // its body may still lie there when the server stops: nothing to refund
  if (lv && !m.persistentData.getBoolean('avFaceHit')) return;
  near.forEach(function (p) {
    var n = p.username, pd = p.persistentData, fresh = !pd.contains('av_faces') || !pd.getCompound('av_faces').contains(id), best = avfcBest(p, id), first = lv > 0 && best < lv + 1, adv = [], run = function (c) { s.runCommandSilent(c); };
    avfcRecord(p, id, lv + 1);
    if (echo) adv.push('echo');
    if (!lv) {
      if (fresh) avfcSay(s, p, 'Этому стражу теперь можно бросить вызов посильнее: возьмите жетон стража в руку рядом с ним и нажмите ПКМ.');
    } else {
      names.push(n);
      for (var r = typeof avweMul === 'function' ? avweMul('guard') : 1; r > 0; r--) run('loot give ' + n + ' loot avgustov:boss/' + (lv === 2 ? 'ancient' : 'fierce') + tier); // twice on the weekend «Дни стражей»
      run('experience add ' + n + ' ' + (lv * 60 * tier) + ' points');
      adv.push(lv === 2 ? 'ancient' : 'fierce'); if (lv === 2 && tier === 6) adv.push('top');
      if (first) {
        run('give ' + n + ' kubejs:guardian_token ' + AVFC_FIRST[lv]);
        if (lv === 2) run(avfcBanner(n, id));
        run('scoreboard players add ' + n + ' av_faces 1');
        var fierce = 0, ancient = 0, f = p.persistentData.getCompound('av_faces');
        f.getAllKeys().forEach(function (k) { var v = f.getInt(k); if (v >= 2) fierce++; if (v >= 3) ancient++; });
        if (fierce >= 5) adv.push('fierce5'); if (fierce >= 15) adv.push('fierce15'); if (ancient >= 5) adv.push('ancient5');
        avdgTell(s, p, [{ text: '☠ ' + AVFC_NAMES[lv] + ' сорван впервые: ', color: lv === 2 ? 'light_purple' : 'red', bold: true }, { text: '+' + avfcWord(AVFC_FIRST[lv]) + (lv === 2 ? ' и знамя стража' : '') + '.', color: 'gold' }]);
      }
    }
    if (typeof avweAdd === 'function') avweAdd(s, p, 'guard', lv ? lv * tier : Math.ceil(tier / 2));
    adv.forEach(function (k) { run('advancement grant ' + n + ' only avgustov:boss/' + k); });
  });
  if (names.length) {
    var sec = t0 ? Math.round((Date.now() - t0) / 1000) : 0;
    s.runCommandSilent('tellraw @a ' + JSON.stringify(['', { text: '☠ ' + AVFC_NAMES[lv] + ' повержен: ', color: lv === 2 ? 'light_purple' : 'red', bold: true }, avfcNameJson(id, 'yellow'),
      { text: '. Бились: ' + names.join(', ') + (sec ? '. Бой шёл ' + Math.floor(sec / 60) + ' мин ' + (sec % 60) + ' с' : '') + '.', color: 'gray' }]));
    console.info('[faces] ' + id + ' face ' + lv + ' beaten by ' + names.join(', ') + ' in ' + sec + ' s');
  }
}
ServerEvents.loaded(function (e) { e.server.runCommandSilent('scoreboard objectives add av_faces dummy ' + JSON.stringify({ text: 'Сорвано ликов' })); });

// ---- the trial stone -----------------------------------------------------------------------------------------------
// 1.21.1 makes a lodestone from a netherite ingot, which comes only after steel here; newer versions of the game use iron
ServerEvents.recipes(function (e) {
  e.shaped('minecraft:lodestone', ['SSS', 'SIS', 'SSS'], { S: 'minecraft:chiseled_stone_bricks', I: '#c:ingots/iron' }).id('avgustov:lodestone_from_iron');
});
function avfcList(p) { // the bosses this player can call, weakest first
  return Object.keys(AVBS).filter(function (id) { return AVFC_ECHO[id] && avfcBest(p, id) > 0; });
}
function avfcStonePage(s, p, page) {
  var list = avfcList(p), per = 8, pages = Math.max(1, Math.ceil(list.length / per)); page = Math.max(1, Math.min(pages, page));
  if (!list.length) return avfcSay(s, p, 'Камень молчит: он помнит только стражей, которых вы победили. Водные и крылатые на зов не идут.');
  var parts = [{ text: '☠ Камень испытаний', color: 'dark_purple', bold: true }, { text: ' · кого вызвать? Жетонов стража у вас: ' + avfcTokens(p) + '. Число в скобках — цена.', color: 'gray' }];
  list.slice((page - 1) * per, page * per).forEach(function (id, i) {
    var n = (page - 1) * per + i + 1, best = avfcBest(p, id);
    parts.push({ text: '\n' + AVBS[id].tier + ' ', color: 'dark_gray' }, avfcNameJson(id, 'yellow'));
    [0, 1, 2].forEach(function (lv) {
      if (lv > best) { parts.push({ text: ' [закрыт]', color: 'dark_gray', hoverEvent: { action: 'show_text', contents: 'Древний лик откроется после победы над Свирепым.' } }); return; }
      parts.push({ text: ' [' + ['Обычный', 'Свирепый', 'Древний'][lv] + ' ' + (1 + lv) + ']', color: ['white', 'red', 'light_purple'][lv], clickEvent: { action: 'run_command', value: '/otgolosok ' + n + ' ' + lv },
        hoverEvent: { action: 'show_text', contents: 'Цена: ' + avfcWord(1 + lv) + '.\nСтраж встанет в 10 блоках от камня и не уйдёт дальше 40.\nЕсли минуту рядом никого нет, отголосок гаснет.' } });
    });
  });
  if (pages > 1) {
    parts.push({ text: '\n' });
    if (page > 1) parts.push({ text: '[← назад] ', color: 'aqua', clickEvent: { action: 'run_command', value: '/otgolosok ' + (page - 1) } });
    parts.push({ text: page + '/' + pages, color: 'dark_gray' });
    if (page < pages) parts.push({ text: ' [дальше →]', color: 'aqua', clickEvent: { action: 'run_command', value: '/otgolosok ' + (page + 1) } });
  }
  avdgTell(s, p, parts);
  return 1;
}
function avfcStoneOf(p) { // the stone the player used in the last 2 minutes, still there and within 12 blocks
  var A = AVFC_STONE[String(p.username)]; if (!A || Date.now() - A.at > 120000) return null;
  var lvl = avdgLevel(p); if (avdgDim(lvl) !== A.dim || avsqDist2(p, A.x, A.y, A.z) > 144) return null;
  return String(lvl.getBlock(A.x, A.y, A.z).id) === 'minecraft:lodestone' ? A : null;
}
function avfcCall(s, p, n, lv) {
  var A = avfcStoneOf(p); if (!A) return avfcSay(s, p, 'Сначала коснитесь жетоном стража камня испытаний — блока «Магнетит».');
  var id = avfcList(p)[n - 1]; if (!id || lv < 0 || lv > 2 || lv > avfcBest(p, id)) return avfcSay(s, p, 'Этого стража камень вам пока не отдаст.');
  var live = 0, busy = false, cost = 1 + lv;
  for (var k in AVFC_LIVE) { var E = AVFC_LIVE[k].echo; if (!E) continue; live++; if (E.dim === A.dim && Math.abs(E.x - A.x) + Math.abs(E.z - A.z) < 96) busy = true; }
  if (busy) return avfcSay(s, p, 'У этого камня уже идёт бой.');
  if (live >= AVFC_MAX_ECHO) return avfcSay(s, p, 'На сервере уже идут два испытания. Дождитесь конца одного из них.');
  if (avfcTokens(p) < cost) return avfcSay(s, p, 'Нужно ' + avfcWord(cost) + ', у вас ' + avfcTokens(p) + '.');
  var lvl = avdgLevel(p), spot = avfcArena(lvl, A, Math.atan2(A.z - p.getZ(), A.x - p.getX()));
  if (!spot) return avfcSay(s, p, 'Здесь тесно. Вокруг камня нужна ровная площадка: 10 блоков во все стороны и 5 вверх.');
  var m = avfcSummon(s, lvl, id, spot[0], spot[1], spot[2]);
  if (!m) return avfcSay(s, p, 'Камень дрогнул, но никто не пришёл. Жетоны целы.');
  avfcTokens(p, cost);
  avfcBind(s, m, A, cost, String(p.uuid));
  if (lv) avfcRaise(s, m, lv);
  for (var h = 0; h < 12; h++) avdgPart(lvl, 'minecraft:end_rod', A.x + 0.5, A.y + 1 + h * 0.5, A.z + 0.5, 0.1, 0.1, 0.1, 3, 0.01);
  avdgSound(s, lvl, 'minecraft:block.end_portal.spawn', A.x, A.y, A.z, 1.5, 1.2);
  console.info('[faces] echo ' + id + ' face ' + lv + ' called by ' + p.username);
  return 1;
}
function avfcArena(lvl, A, base) {
  for (var i = 0; i < 12; i++) {
    var a = base + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.5, x = A.x + 0.5 + Math.cos(a) * 10, z = A.z + 0.5 + Math.sin(a) * 10, y = avdgFloor(lvl, x, A.y + 4, z);
    if (Math.abs(y - A.y) <= 5 && lvl.noCollision(new AVSQ_AABB(x - 2, y + 0.1, z - 2, x + 2, y + 5, z + 2))) return [x, y, z];
  }
  return null;
}
function avfcSummon(s, lvl, id, x, y, z) {
  var tag = 'avfc_new' + (AVSQ_SEQ++ % 10000), m = null;
  avdgRun(s, lvl, 'execute positioned ' + x.toFixed(2) + ' ' + (y + 0.1).toFixed(2) + ' ' + z.toFixed(2) + ' summon ' + id + ' run tag @s add ' + tag);
  lvl.getEntitiesOfClass(AVSQ_Mob, new AVSQ_AABB(x - 6, y - 6, z - 6, x + 6, y + 12, z + 6)).forEach(function (q) { if (q.getTags().contains(tag)) m = q; });
  if (m) m.removeTag(tag);
  return m;
}
function avfcBind(s, m, A, cost, by) {
  var pd = m.persistentData; pd.putBoolean('avEcho', true); pd.putInt('avEchoPay', cost); pd.putString('avEchoBy', by); pd.putString('avEchoRun', AVFC_RUN);
  m.setPersistenceRequired();
  avfcTrack(s, m).echo = { dim: A.dim, x: A.x + 0.5, y: A.y, z: A.z + 0.5, until: Date.now() + AVFC_ECHO_MS, seen: Date.now() };
}
// keeps an echo at its stone; false when it has faded
function avfcEchoStep(s, L) {
  var E = L.echo, m = L.m, lvl = avdgLevel(m), now = Date.now(), around = avdgNear(lvl, E.x, E.y, E.z, 48);
  if (around.length) E.seen = now;
  if (now > E.until || now - E.seen > AVFC_AWAY_MS) {
    avdgPart(lvl, 'minecraft:poof', m.getX(), m.getY() + 1, m.getZ(), 1, 1.5, 1, 40, 0.05);
    L.shards.forEach(avfcDrop); delete AVFC_LIVE[String(m.uuid)]; m.discard();
    around.forEach(function (p) { avfcSay(s, p, 'Отголосок погас: время вышло.'); });
    return false;
  }
  if (avsqDist2(m, E.x, m.getY(), E.z) > AVFC_LEASH * AVFC_LEASH || Math.abs(m.getY() - E.y) > 24) m.teleportTo(E.x + 3, avdgFloor(lvl, E.x + 3, E.y + 4, E.z), E.z);
  return true;
}
BlockEvents.rightClicked(function (e) {
  try {
    if (String(e.block.id) !== 'minecraft:lodestone' || !e.player || String(e.hand) !== 'MAIN_HAND' || String(e.item.id) !== 'kubejs:guardian_token') return;
    var b = e.block, p = e.player;
    AVFC_STONE[String(p.username)] = { dim: avdgDim(avdgLevel(p)), x: b.x, y: b.y, z: b.z, at: Date.now() };
    avfcStonePage(p.server, p, 1);
  } catch (err) { avdgOops('stone', err); }
});
ItemEvents.rightClicked('kubejs:guardian_token', function (e) {
  try {
    var p = e.player; if (String(e.hand) !== 'MAIN_HAND') return;
    var A = AVFC_STONE[String(p.username)]; if (A && Date.now() - A.at < 400) return; // the same click touched the stone
    var m = avfcBossNear(p, 32);
    if (m) avfcOffer(p.server, p, m);
    else avdgBar(p.server, p, 'Жетон откликается рядом со стражем или на блоке «Магнетит»', 'gray');
  } catch (err) { avdgOops('token', err); }
});

ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments, I = function (ctx, k) { return Number(Arg.INTEGER.getResult(ctx, k)); }; // a Java Integer is never === a number
  e.register(C.literal('lik').then(C.argument('lv', Arg.INTEGER.create(e)).executes(function (ctx) {
    var p = ctx.source.getPlayerOrException(), s = p.server, lv = I(ctx, 'lv'), m = avfcBossNear(p, 32);
    if (lv < 1 || lv > 2) return 0;
    if (!m) return avfcSay(s, p, 'Рядом нет стража.');
    var no = avfcWhyNot(p, m, avbsId(m), lv), cost = AVFC_COST[lv] - AVFC_COST[avfcFace(m)];
    if (no) return avfcSay(s, p, AVFC_NAMES[lv] + ': ' + no);
    if (avfcTokens(p, cost) < 0) return avfcSay(s, p, 'Нужно ' + avfcWord(cost) + '.');
    avfcRaise(s, m, lv);
    return 1;
  })));
  e.register(C.literal('otgolosok').then(C.argument('n', Arg.INTEGER.create(e))
    .executes(function (ctx) { var p = ctx.source.getPlayerOrException(); return avfcStoneOf(p) ? avfcStonePage(p.server, p, I(ctx, 'n')) : avfcSay(p.server, p, 'Сначала коснитесь камня испытаний жетоном стража.'); })
    .then(C.argument('lv', Arg.INTEGER.create(e)).executes(function (ctx) { var p = ctx.source.getPlayerOrException(), n = I(ctx, 'n'), lv = I(ctx, 'lv'); return avdgLater(p.server, 'echo', function () { avfcCall(p.server, p, n, lv); }); }))));
  // op level 2: /avface raise <1|2> and /avface power <name>: the nearest boss; /avface open: every boss counts as beaten
  // (both faces open) for the player who runs it
  e.register(C.literal('avface').requires(function (src) { return src.hasPermission(2); })
    .then(C.literal('raise').then(C.argument('lv', Arg.INTEGER.create(e)).executes(function (ctx) {
      var p = ctx.source.getPlayerOrException(), m = avfcBossNear(p, 48); if (m) avfcRaise(p.server, m, Math.max(1, Math.min(2, I(ctx, 'lv')))); return m ? 1 : 0;
    })))
    .then(C.literal('power').then(C.argument('key', Arg.STRING.create(e)).executes(function (ctx) {
      var p = ctx.source.getPlayerOrException(), m = avfcBossNear(p, 48), k = String(Arg.STRING.getResult(ctx, 'key'));
      if (!m || !AVFC_POWER[k]) { ctx.source.sendSystemMessage(Text.of('Атаки: ' + Object.keys(AVFC_POWER).join(', '))); return 0; }
      avfcPower(p.server, AVFC_LIVE[String(m.uuid)] || avfcTrack(p.server, m), k, [p]);
      return 1;
    })))
    .then(C.literal('open').executes(function (ctx) {
      var p = ctx.source.getPlayerOrException(); Object.keys(AVBS).forEach(function (id) { if (avfcIsBoss(id)) avfcRecord(p, id, 2); });
      ctx.source.sendSystemMessage(Text.of('Открыты оба лика всех стражей.')); return 1;
    })));
});
