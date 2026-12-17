// ignored: true
// AvgustovStory 1.6.2 (12.12.2026, user: «Так же редкое событие как красная луна я бы добавил ещё рейды на базы кланов»;
// «Для рейдов было бы прикольно использовать не мобов что спавняться ночью, что-то особенное разные волны с разными
// предводителями, подумай в общем»; «У тебя времени много делай всё качественно и продуманно»).
// 13.12.2026 (user: «Проработай набеги на базу лучше и интереснее»): plans, elites, two leader tricks, the alarm bell,
// the clan's renown and the threat level, a rating with rewards to match, and a cost for a raid nobody repelled.
// 15.12.2026 (user: «можно сделать что бы он прилетал в чат и можно было либо согласиться либо отказаться, а так же какая
// награда»): a due raid is an offer first. The clan's online members get a chat message (who, plan, threat, reward) with
// two buttons, /nabeg da and /nabeg net; plain /nabeg shows it again. The first yes starts the raid (someone must be
// within 128 blocks of the base centre); it is declined once every online member said no, or after 5 minutes. Declining or
// not answering costs nothing (renown stays, a revenge stays due); the next offer comes 2-3 online hours later.
// A raid on a clan base: a rare event, three waves of a faction and its leader in the last one.
// - Base: the largest cluster (8-neighbour) of the team's FTB Chunks claims in the overworld, at least 4 chunks; its
//   centre is the mean of the chunk centres. Claims keep explosions off (FTB Chunks default) and, by the tag
//   ftbchunks:entity_mob_griefing_blacklist (data/ftbchunks, the mod itself lists only the enderman), raiders too; no
//   unit sets fire to blocks (the Illager Invasion sorcerer and firecaller are left out; the tribe's sun burst only sets
//   players alight): a raid is a fight, never damage to the base.
// - When: every 6-9 hours of the team's online time (only time with a member on counts; the first one 1.5-3 hours after
//   1.6.2), once a member is at home (within 64 blocks of the centre, in the overworld), the team has reached the
//   andesite era, no blood moon is up and no other raid runs. A due raid waits for someone to come home, then is offered.
// - Plan (AVRD_PLANS, never the same twice in a row for a team):
//   assault — three waves from one side; siege — the warband pitches a camp with a war banner outside the claims (only
//     into air, taken back at the end): its bearer and two guards hold it, and while the banner stands two more raiders
//     come from the camp every 40 s; the raid is not over until the banner is down; thieves — the waves come from one
//     side while 2-3 thieves sneak in from the flank to the base centre: a thief that reaches it grabs the loot (a barrel
//     on its head, glowing) and runs; killed on the way out it drops the loot back (avgustov:raid/recovered<t>), gone
//     beyond the camp line or after 90 s it is lost.
// - Course: a warning (60 s, a siege 75 s: who, from where, the plan and the threat; horn, boss bar), wave 1; the next
//   wave comes when a quarter of the current one is left or after 4 minutes. Wave 2 brings the faction's elite (siege: the
//   banner bearer is there from the start) with an aura for the raiders near it; killed, it rallies the defenders
//   (Strength for 30 s). Wave 3 brings the leader (title card, name, glowing) with two tricks, at 2/3 and 1/3 of its
//   health; when it dies the rest lose heart. From threat ★4 wave 2 brings allies from another faction. When 3 or fewer
//   are left in the last wave they glow. Raiders walk to the base centre and attack the nearest player within 40 blocks.
// - The alarm bell: a bell rung within 128 blocks of the centre during a raid makes every raider within 80 blocks glow
//   for 15 s (cooldown 20 s); the vanilla bell only shows illagers.
// - The avenger: a boss the clan has beaten comes with wave 2 for revenge (see avrdSpawnAvenger).
// - Renown (avrd_renown_<team>): +1 per repelled raid, -1 per one nobody repelled. Threat ★ = 1 + renown/2 (up to 5):
//   +15% raiders and leader health per star, more bonus loot.
// - End: every raider dead (siege: and the banner down) = repelled. Rating ★★★ minus one for any defender death, for any
//   loot carried off, for a banner still up when the leader came, for over 12 minutes (at least ★). Each player within
//   128 blocks gets avgustov:raid/era<t> plus avgustov:raid/bonus<t> for each of (rating - 1) + (threat ≥ 3) + (threat 5),
//   advancements avgustov:raid/* (quest chapter «Набеги»); the leader drops its trophy. Nobody of the defenders within 128
//   blocks for 2 minutes, or 20 minutes past = the raiders leave: no reward, renown -1, and the same faction comes back
//   for revenge 2-3 online hours later.
// - Scaling: tier = the team's era (avsqTeamTier); unit counts x(1 + 0.5 per extra defender) x(1 + 0.15 per threat star
//   above 1), raider health x(1 + 0.12t) and armour +t, the leader's health from AVRD_LEADER_HP x(1 + 0.4 per extra
//   defender) x(1 + 0.15 per star), the elite 45% of that.
// - A server restart during a raid ends it without a reward or renown change; the team gets the next one 20 online
//   minutes later; the camp is taken back once its chunk is loaded.
// State: server persistentData avrd_* (one raid at a time); squads (avgustov_squads.js) with owner 'r<id>'; raider
// persistentData avrdThief / avrdLoot / avrdCamp / avrdElite.
// Op commands (level 2): /avraid status | offer [faction [plan]] | start [faction [plan]] | here <faction> [tier [plan]] | debug <faction> <tier>
// <x> <z> [plan [renown]] | avenger <any|no|boss id> (for the next raid) | stop | next <minutes> | renown <n>.
const AVRD_TEAMS = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
const AVRD_CHUNKS = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI');
const AVRD_UUID = Java.loadClass('java.util.UUID');
const AVRD_Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
// hoglins and piglin brutes run on a Brain: they take their target and their walk from memories, not from setTarget/navigation
const AVRD_MEM = Java.loadClass('net.minecraft.world.entity.ai.memory.MemoryModuleType');
const AVRD_Walk = Java.loadClass('net.minecraft.world.entity.ai.memory.WalkTarget');
const AVRD_H = 3600 * 1000;
const AVRD_EVERY = [6 * AVRD_H, 9 * AVRD_H], AVRD_FIRST = [1.5 * AVRD_H, 3 * AVRD_H], AVRD_REVENGE = [2 * AVRD_H, 3 * AVRD_H];
const AVRD_WARN_MS = 60000, AVRD_WAVE_MS = 4 * 60000, AVRD_MAX_MS = 20 * 60000, AVRD_AWAY_MS = 2 * 60000, AVRD_SLOW_MS = 12 * 60000;
const AVRD_OFFER_MS = 5 * 60000, AVRD_LATER = [2 * AVRD_H, 3 * AVRD_H];
const AVRD_REINF_MS = 40000, AVRD_THIEF_MS = 90000;
const AVRD_HOME = 64, AVRD_FIGHT = 128, AVRD_SPAWN_R = 40, AVRD_MIN_CHUNKS = 4;
// waves come from just outside the claims (base radius + 12), kept within 32..72 blocks of the centre: a defender at home
// (within 64) has entities ticking about 96 blocks around (simulation distance 6)
function avrdSpawnR(s) { var r = avrdPd(s).getInt('avrd_rad'); return r > 0 ? Math.max(32, Math.min(72, r + 12)) : AVRD_SPAWN_R; }
const AVRD_LEADER_HP = [120, 140, 180, 240, 320, 420, 540, 680];
const AVRD_BAR = 'avgustov:raid';
const AVRD_SIDES = ['с востока', 'с юго-востока', 'с юга', 'с юго-запада', 'с запада', 'с северо-запада', 'с севера', 'с северо-востока'];
const AVRD_TO = ['на восток', 'на юго-восток', 'на юг', 'на юго-запад', 'на запад', 'на северо-запад', 'на север', 'на северо-восток'];
const AVRD_WAVE_NAMES = ['', 'первая волна', 'вторая волна', 'последняя волна'];
// waves(t, v) -> three waves [[unit, count], ...] (counts for one defender), v = the raid's variant (0-2, picked at start;
// a variant a faction lacks at that tier falls back to 0). Every wave mixes three or four kinds (13.12, user: «Продумай ещё
// более разнообразные юниты в одной группе, а то одних и тех же бить не интересно»). brute: the leader, a big mob with a
// fight of its own (user: «главного сделай не просто плюс хп а интересный моб громила по сути, для каждой группы свой
// конечно»), see avrdSpawnBrute; intro: what the defenders are told when it comes. trick1 / trick2 at 2/3 and 1/3 of
// the leader's health; elite: wave 2 (siege: the bearer).
const AVRD_FACTIONS = {
  marauders: {
    minT: 1, name: 'Мародёры Пустошей', color: 'gold', horn: 'raid', banner: 'gray',
    warn: 'Мародёры Пустошей грабят обозы и брошенные склады. Теперь пришли за вашими — с боевыми псами и разорителем.',
    waves: function (t, v) {
      if (v === 1) return [ // the hunt: dogs and bows first
        [['dire_wolf', 2 + Math.floor(t / 3)], ['hunter', 1 + (t >> 1)], ['pillager', 1]],
        [['vindicator', 1 + (t >> 2)], ['pillager', 2], ['provoker', t >= 3 ? 1 : 0], [t >= 2 ? 'marauder' : 'dire_wolf', 1]],
        [['marauder', 1], ['dire_wolf', 2], ['hunter', 1]]];
      if (v === 2 && t >= 3) return [ // the shield wall
        [['basher', 1 + (t >> 2)], ['pillager', 2], ['dire_wolf', 1]],
        [['vindicator', 2], ['hunter', 1], ['provoker', 1], ['inquisitor', t >= 5 ? 1 : 0]],
        [['basher', 2], ['hunter', 1], ['pillager', 1]]];
      return [ // the raid
        [['pillager', 2 + (t >> 1)], ['dire_wolf', 1 + Math.floor(t / 4)], ['hunter', 1]],
        [['vindicator', 1 + Math.floor(t / 3)], ['basher', t >= 2 ? 1 : 0], ['marauder', t >= 3 ? 1 : 0], ['pillager', 1], ['dire_wolf', 1]],
        [['vindicator', 1], [t >= 3 ? 'basher' : 'dire_wolf', 1], ['hunter', 1], ['inquisitor', t >= 5 ? 1 : 0]]];
    },
    brute: 'ravager', title: 'АТАМАН НА РАЗОРИТЕЛЕ', trick1: 'horn', trick2: 'smoke', thief: 'pillager',
    intro: 'Атаман въезжает верхом на боевом разорителе. Зверь бросается тараном — уходите с его пути. Свалите разорителя, и атаман спешится.',
    elite: { unit: 'vindicator', name: 'Сержант мародёров', bearer: 'Знаменосец мародёров', aura: 'resist', what: 'держит строй: враги рядом с ним крепче' }
  },
  tribe: {
    minT: 2, name: 'Солнечное племя', color: 'yellow', horn: 'goat', banner: 'yellow',
    warn: 'Воины Солнечного племени в масках идут за Великим вождём, с ними звери саванны. Они не берут пленных.',
    waves: function (t, v) {
      if (v === 1) return [ // the war line
        [['umvuthana', 3 + (t >> 1)], ['boar', 2], ['lion', 1]],
        [[t >= 3 ? 'rhino' : 'lion', 1], ['umvuthana', 2 + (t >> 2)], ['crane', 1 + Math.floor(t / 4)], ['boar', 1]],
        [['crane', 1], ['lion', 1], ['umvuthana', 2]]];
      if (v === 2 && t >= 4) return [ // the stampede
        [['rhino', 1], ['umvuthana', 2 + Math.floor(t / 3)], ['boar', 2]],
        [['umvuthana', 2 + Math.floor(t / 3)], ['crane', 1], ['rhino', t >= 6 ? 2 : 1], ['lion', 1]],
        [['lion', 2], ['crane', 1], ['umvuthana', 1]]];
      return [ // the pride's hunt
        [['lion', 1 + Math.floor(t / 3)], ['umvuthana', 2 + (t >> 1)], ['boar', 1]],
        [['umvuthana', 2 + Math.floor(t / 3)], ['crane', 1], ['boar', 1], ['rhino', t >= 4 ? 1 : 0]],
        [['umvuthana', 2], ['lion', 1], ['crane', 1]]];
    },
    brute: 'chief', title: 'ВЕЛИКИЙ ВОЖДЬ', trick1: 'warcry', trick2: 'sunburst', thief: 'umvuthana',
    intro: 'Великий вождь ростом с два человека зовёт солнце: под ногами вспыхивает светлый круг, через миг в него бьёт огонь — отходите. Спереди он закрывается щитом.',
    elite: { unit: 'crane', name: 'Шаман племени', bearer: 'Шаман-знаменосец', aura: 'regen', what: 'лечит воинов вокруг себя' }
  },
  coven: {
    minT: 3, name: 'Ковен заклинателей', color: 'light_purple', horn: 'raid', banner: 'purple',
    warn: 'Ковен заклинателей ищет чужие знания. С ними ведьмы, некроманты, призраки и поднятый из могилы исполин. Берегитесь левитации, ледяных глыб и двойников.',
    waves: function (t, v) {
      if (v === 1) return [ // the scholars
        [['pillager', 2], ['archivist', 1], ['alchemist', 1 + Math.floor(t / 5)]],
        [['provoker', 1], ['necromancer', 1], ['vindicator', 1], ['illusioner', t >= 5 ? 1 : 0], ['surrendered', 1]],
        [['wither_witch', 1], ['archivist', 1], ['vindicator', 1]]];
      if (v === 2 && t >= 4) return [ // the dead legion
        [['surrendered', 3 + Math.floor(t / 3)], ['necromancer', 1], ['vindicator', 1]],
        [['vindicator', 2], ['wither_witch', 1], ['iceologer', 1], ['alchemist', 1]],
        [['necromancer', 1], ['viler_witch', 1], ['surrendered', 2]]];
      return [ // the sabbath
        [['viler_witch', 1 + Math.floor(t / 4)], ['surrendered', 2], ['vindicator', 1]],
        [['alchemist', 1], ['necromancer', 1], ['wither_witch', 1], ['iceologer', t >= 4 ? 1 : 0], ['provoker', 1]],
        [['vindicator', 1], ['surrendered', 2], ['viler_witch', 1]]];
    },
    brute: 'giant', title: 'ПОДНЯТЫЙ ИСПОЛИН', trick1: 'quake', trick2: 'grave', thief: 'alchemist',
    intro: 'Исполина держат чары Верховного заклинателя: пока тот жив, исполин почти не чувствует ударов. Ловите заклинателя — он ускользает от тех, кто подходит близко.',
    elite: { unit: 'provoker', name: 'Старший провокатор', bearer: 'Хранитель знамени', aura: 'speed', what: 'подгоняет ковен: враги рядом с ним быстрее' }
  },
  bastion: {
    minT: 4, name: 'Изгнанники бастиона', color: 'red', horn: 'goat', banner: 'red',
    warn: 'Изгнанники из Незера: громилы и стрелки бастиона, огненные наёмники и хоглины. Ведёт их Матёрый хоглин размером с дом. Золото их не задобрит.',
    waves: function (t, v) {
      if (v === 1) return [ // the fire wedge
        [['piglin', 2], ['piglin_hunter', 1], ['hoglin', 1]],
        [[t >= 5 ? 'berserker' : 'brute', 1], ['brute', 1], ['hoglin', 1 + (t >> 2)], ['piglin', 1]],
        [[t >= 6 ? 'revenant' : 'brute', 1], ['piglin', 1], ['piglin_hunter', 1]]];
      if (v === 2 && t >= 5) return [ // the herd
        [['hoglin', 2 + Math.floor(t / 3)], ['piglin_hunter', 1], ['piglin', 1]],
        [['brute', 2], ['berserker', 1], ['piglin', 2]],
        [['hoglin', 2], [t >= 6 ? 'revenant' : 'berserker', 1], ['brute', 1]]];
      return [ // the war party
        [['hoglin', 1 + Math.floor(t / 3)], ['piglin', 2], ['piglin_hunter', 1]],
        [['brute', 1 + Math.floor(t / 4)], ['piglin', 1], ['hoglin', 1], ['piglin_hunter', 1]],
        [['brute', 1], ['hoglin', 1], ['piglin', 1]]];
    },
    brute: 'hoglin', title: 'МАТЁРЫЙ ХОГЛИН', trick1: 'stampede', trick2: 'rage', thief: 'brute',
    intro: 'Матёрый хоглин топчет землю — всех рядом подбрасывает и замедляет — и бросается с разбега на дальнего. Не стойте кучей.',
    elite: { unit: 'brute', name: 'Сотник бастиона', bearer: 'Сотник-знаменосец', aura: 'strength', what: 'ярит своих: враги рядом с ним бьют сильнее', mainhand: 'minecraft:golden_axe' }
  }
};
const AVRD_AURA = { resist: 'DAMAGE_RESISTANCE', regen: 'REGENERATION', speed: 'MOVEMENT_SPEED', strength: 'DAMAGE_BOOST' };
const AVRD_PLANS = {
  assault: { w: 4, name: 'штурм' },
  siege: { w: 3, name: 'осада' },
  thieves: { w: 3, name: 'грабёж' }
};
var AVRD_KILLS = {}, AVRD_BASES = {}, AVRD_DEBUG = false;
// the offer waiting for an answer, or null. Only in memory: the raid stays due until it is answered, so after a restart the
// clan is simply asked again
var AVRD_OFFER = null;

const avrdPd = function (s) { return s.persistentData; };
function avrdTeamName(team) { try { return String(team.getName().getString()); } catch (err) { try { return String(team.getShortName()); } catch (x) { return ''; } } }
function avrdActive(s) { var pd = avrdPd(s); return pd.contains('avrd_id') && String(pd.getString('avrd_id')) !== ''; }
function avrdLiveOwners(s) { return avrdActive(s) ? ['r' + avrdPd(s).getString('avrd_id')] : []; }
function avrdRand(r) { return Math.round(r[0] + Math.random() * (r[1] - r[0])); }
function avrdTell(s, names, parts) { names.forEach(function (n) { s.runCommandSilent('tellraw ' + n + ' ' + JSON.stringify([''].concat(parts))); }); }
function avrdBar1(s, names, parts) { names.forEach(function (n) { s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify(parts)); }); }
function avrdCenter(s) { var pd = avrdPd(s); return [pd.getInt('avrd_cx'), pd.getInt('avrd_cy'), pd.getInt('avrd_cz')]; }
function avrdOwner(s) { return 'r' + avrdPd(s).getString('avrd_id'); }
function avrdFac(s) { return AVRD_FACTIONS[String(avrdPd(s).getString('avrd_fac'))]; }
function avrdPlan(s) { return String(avrdPd(s).getString('avrd_plan')); }
function avrdStars(renown) { return Math.min(5, 1 + Math.floor(Math.max(0, renown) / 2)); }
function avrdStarText(n) { return '★★★★★'.substring(0, n) + '☆☆☆☆☆'.substring(0, 5 - n); }
function avrdRateText(n) { return '★★★'.substring(0, n) + '☆☆☆'.substring(0, 3 - n); }
function avrdRealTeam(team) { return team !== '' && team !== 'debug' && team !== 'none'; }
function avrdColorFn(c) { return c === 'light_purple' ? 'lightPurple' : c; }

// online players of a team (by FTB team id string)
function avrdMembers(s, teamId) {
  var out = [];
  s.players.forEach(function (p) {
    try { var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p); if (t.isPresent() && String(t.get().getId()) === teamId) out.push(p); } catch (err) {}
  });
  return out;
}
// claimed overworld chunks of every team, 'cx,cz' -> team id
function avrdClaims() {
  var set = {};
  try {
    AVRD_CHUNKS.api().getManager().getAllClaimedChunks().forEach(function (ch) {
      try {
        var pos = ch.getPos();
        if (String(pos.dimension().location()) !== 'minecraft:overworld') return;
        var cp = pos.chunkPos(); set[cp.x + ',' + cp.z] = String(ch.getTeamData().getTeam().getId());
      } catch (err) {}
    });
  } catch (err) { console.warn('[raids] claims: ' + err); }
  return set;
}
// the base of a team: {x, z, chunks, rad} or null (cached 5 minutes)
function avrdBase(teamId) {
  var c = AVRD_BASES[teamId];
  if (c && Date.now() - c.at < 300000) return c.base;
  var base = null;
  try {
    var all = avrdClaims(), set = {}, keys = [];
    for (var k0 in all) if (all[k0] === teamId) { var xy0 = k0.split(','); set[k0] = [Number(xy0[0]), Number(xy0[1])]; keys.push(k0); }
    var seen = {}, bestList = null;
    keys.forEach(function (k) {
      if (seen[k]) return;
      var list = [], stack = [k]; seen[k] = true;
      while (stack.length) {
        var cur = stack.pop(), xy = set[cur]; list.push(xy);
        for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) {
          var nk = (xy[0] + dx) + ',' + (xy[1] + dz);
          if (set[nk] && !seen[nk]) { seen[nk] = true; stack.push(nk); }
        }
      }
      if (!bestList || list.length > bestList.length) bestList = list;
    });
    if (bestList && bestList.length >= AVRD_MIN_CHUNKS) {
      var sx = 0, sz = 0;
      bestList.forEach(function (xy) { sx += xy[0] * 16 + 8; sz += xy[1] * 16 + 8; });
      var bx = Math.round(sx / bestList.length), bz = Math.round(sz / bestList.length), rad = 0;
      bestList.forEach(function (xy) { rad = Math.max(rad, Math.sqrt(Math.pow(xy[0] * 16 + 8 - bx, 2) + Math.pow(xy[1] * 16 + 8 - bz, 2)) + 8); });
      base = { x: bx, z: bz, chunks: bestList.length, rad: Math.round(rad) };
    }
  } catch (err) { console.warn('[raids] base of ' + teamId + ': ' + err); }
  AVRD_BASES[teamId] = { at: Date.now(), base: base };
  return base;
}
function avrdBloodMoon(s) {
  try { return typeof lunEventId === 'function' && /blood_moon$/.test(lunEventId(s.overworld())); } catch (err) { return false; }
}
// defenders: players in the overworld within AVRD_FIGHT of the centre
function avrdDefenders(s) {
  var c = avrdCenter(s), out = [];
  s.players.forEach(function (p) {
    if (String(p.level.dimension) === 'minecraft:overworld' && !p.isSpectator() && Math.pow(p.x - c[0], 2) + Math.pow(p.z - c[2], 2) < AVRD_FIGHT * AVRD_FIGHT) out.push(p);
  });
  return out;
}
function avrdBar(s, defs, name, color, value, max) {
  var run = function (c) { s.runCommandSilent(c); };
  run('bossbar add ' + AVRD_BAR + ' ""');
  run('bossbar set ' + AVRD_BAR + ' name ' + JSON.stringify(name));
  run('bossbar set ' + AVRD_BAR + ' color ' + color);
  run('bossbar set ' + AVRD_BAR + ' style notched_10');
  run('bossbar set ' + AVRD_BAR + ' max ' + Math.max(1, max));
  run('bossbar set ' + AVRD_BAR + ' value ' + Math.max(0, Math.min(max, value)));
  var names = {}; defs.forEach(function (p) { names[p.username] = true; });
  s.players.forEach(function (p) { if (names[p.username]) p.addTag('avrd_def'); else p.removeTag('avrd_def'); });
  run('bossbar set ' + AVRD_BAR + ' players @a[tag=avrd_def]');
}
function avrdBarOff(s) {
  s.runCommandSilent('bossbar remove ' + AVRD_BAR);
  s.players.forEach(function (p) { p.removeTag('avrd_def'); });
}
function avrdSound(s, names, kind) {
  var snd = kind === 'goat' ? 'minecraft:item.goat_horn.sound.5' : kind === 'bell' ? 'minecraft:block.bell.resonate' : 'minecraft:event.raid.horn';
  names.forEach(function (n) { s.runCommandSilent('execute as ' + n + ' at @s run playsound ' + snd + ' hostile @s ~ ~ ~ 4 1'); });
}
function avrdNames(list) { return list.map(function (p) { return p.username; }); }
function avrdSide(a) { return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8; }
function avrdNearest(m, list, r) {
  var best = null, bd = r * r;
  list.forEach(function (p) { var d = m.distanceToSqr(p); if (d < bd) { bd = d; best = p; } });
  return best;
}
// Brain.setMemory ignores memories a mob's brain does not have, so these are safe for goal-based mobs too
function avrdAttack(m, p) { m.setTarget(p); try { m.getBrain().setMemory(AVRD_MEM.ATTACK_TARGET, p); } catch (x) {} }
function avrdWalk(m, at, speed) {
  var v = avsqPace(m, speed || 1.0);
  m.getNavigation().moveTo(at[0] + 0.5, at[1], at[2] + 0.5, v);
  try { m.getBrain().setMemory(AVRD_MEM.WALK_TARGET, new AVRD_Walk(new AVSQ_POS(at[0], at[1], at[2]), v, 3)); } catch (x) {}
}

// a spawn spot for a wave: R out from the centre on the angle, dry, entity-ticking; [x, z] or null
function avrdSpawnSpot(s, ang) {
  var lvl = s.overworld(), c = avrdCenter(s), R = avrdSpawnR(s);
  var tries = [[0, R], [0.35, R], [-0.35, R], [0, R - 8], [0.7, R], [-0.7, R], [0, R + 8], [1.1, R - 8], [-1.1, R - 8], [0, 24]];
  for (var i = 0; i < tries.length; i++) {
    var a = ang + tries[i][0], x = Math.round(c[0] + Math.cos(a) * tries[i][1]), z = Math.round(c[2] + Math.sin(a) * tries[i][1]);
    var y = avsqSurface(lvl, x, z);
    if (y == null || !lvl.isPositionEntityTicking(new AVSQ_POS(x, y, z))) continue;
    return [x, z];
  }
  // fallback: next to the defender nearest to the centre, on the raid's side
  var defs = avrdDefenders(s); if (!defs.length) return null;
  var p = defs[0], x2 = Math.round(p.x + Math.cos(ang) * 20), z2 = Math.round(p.z + Math.sin(ang) * 20);
  return avsqSurface(lvl, x2, z2) != null ? [x2, z2] : null;
}
function avrdUnitOpts(s, role) {
  var pd = avrdPd(s), t = pd.getInt('avrd_t');
  return { owner: avrdOwner(s), role: role, t: t, hp: 1 + 0.12 * t, armor: t, follow: 16 };
}
function avrdStarF(s) { return 1 + 0.15 * (Math.max(1, avrdPd(s).getInt('avrd_stars')) - 1); }
function avrdScale(s, list, n) {
  var f = (1 + 0.5 * Math.max(0, n - 1)) * avrdStarF(s);
  return list.map(function (e) { return [e[0], e[1] > 0 ? Math.max(1, Math.round(e[1] * f)) : 0]; }).filter(function (e) { return e[1] > 0; });
}
function avrdLeaderHp(s) {
  var pd = avrdPd(s), n = Math.max(1, pd.getInt('avrd_n'));
  return Math.round(AVRD_LEADER_HP[Math.min(7, pd.getInt('avrd_t'))] * (1 + 0.4 * (n - 1)) * avrdStarF(s));
}

// ---- the siege camp: a war banner on a pole, a signal fire, supplies; placed only into air, taken back at the end ----
function avrdCampDesign(F, rot) {
  return [[0, 0, 0, 'minecraft:dark_oak_fence'], [0, 1, 0, 'minecraft:dark_oak_fence'], [0, 2, 0, 'minecraft:dark_oak_fence'],
    [0, 3, 0, 'minecraft:' + F.banner + '_banner[rotation=' + rot + ']'],
    [2, 0, 1, 'minecraft:hay_block'], [2, 1, 1, 'minecraft:campfire[signal_fire=true,lit=true]'],
    [-2, 0, 1, 'minecraft:barrel[facing=up]'], [-2, 0, -1, 'minecraft:hay_block'], [-1, 0, 2, 'minecraft:' + F.banner + '_carpet']];
}
function avrdFreeAt(lvl, x, y, z) { var bs = lvl.getBlockState(new AVSQ_POS(x, y, z)); return bs.isAir() || (bs.canBeReplaced() && bs.getFluidState().isEmpty()); }
// a camp site near the angle: outside every claim, the pole and the banner in free blocks; {x, y, z} or null
function avrdCampSite(s, ang) {
  var lvl = s.overworld(), claims = avrdClaims(), c = avrdCenter(s), R = avrdSpawnR(s);
  var tries = [[0, R], [0.3, R], [-0.3, R], [0, R + 8], [0.6, R], [-0.6, R], [0.3, R + 8], [-0.3, R + 8], [0.9, R], [-0.9, R]];
  for (var i = 0; i < tries.length; i++) {
    var a = ang + tries[i][0], x = Math.round(c[0] + Math.cos(a) * tries[i][1]), z = Math.round(c[2] + Math.sin(a) * tries[i][1]);
    if (claims[(x >> 4) + ',' + (z >> 4)]) continue;
    var y = avsqSurface(lvl, x, z);
    if (y == null || !lvl.isPositionEntityTicking(new AVSQ_POS(x, y, z))) continue;
    var ok = true; for (var dy = 0; dy <= 3; dy++) if (!avrdFreeAt(lvl, x, y + dy, z)) ok = false;
    if (ok) return { x: x, y: y, z: z };
  }
  return null;
}
function avrdBuildCamp(s, site, ang) {
  var lvl = s.overworld(), F = avrdFac(s), pd = avrdPd(s), placed = [];
  // the banner faces the base (rotation 0 = facing south, 4 = west, 8 = north, 12 = east)
  var c = avrdCenter(s), dx = c[0] - site.x, dz = c[2] - site.z, rot = ((Math.round(Math.atan2(-dx, dz) / (Math.PI * 2) * 16) % 16) + 16) % 16;
  var cols = {};
  avrdCampDesign(F, rot).forEach(function (e) {
    var x = site.x + e[0], z = site.z + e[2], key = x + ',' + z;
    if (!(key in cols)) cols[key] = (e[0] === 0 && e[2] === 0) ? site.y : avsqSurface(lvl, x, z);
    var base = cols[key]; if (base == null) return;
    var y = base + e[1];
    if (!avrdFreeAt(lvl, x, y, z)) return;
    s.runCommandSilent('execute in minecraft:overworld run setblock ' + x + ' ' + y + ' ' + z + ' ' + e[3] + ' replace');
    placed.push(x + ',' + y + ',' + z + ',' + e[3].split('[')[0]);
  });
  pd.putString('avrd_camp', site.x + ' ' + (site.y + 3) + ' ' + site.z);
  pd.putString('avrd_campb', placed.join(';'));
  console.info('[raids] camp at ' + site.x + ' ' + site.y + ' ' + site.z + ' (' + placed.length + ' blocks)');
}
function avrdCamp(s) { var v = String(avrdPd(s).getString('avrd_camp')); if (!v) return null; var a = v.split(' '); return [Number(a[0]), Number(a[1]), Number(a[2])]; }
function avrdBannerStands(s, camp) { // in an unloaded chunk it stands: nobody is there to take it down
  if (!s.overworld().isLoaded(new AVSQ_POS(camp[0], camp[1], camp[2]))) return true;
  return /_banner$/.test(String(s.overworld().getBlock(camp[0], camp[1], camp[2]).id)); }
// take camp blocks back (only those still ours); what is in unloaded chunks waits in avrd_camprm
function avrdCampTakeBack(s, list) {
  var lvl = s.overworld(), left = [];
  // the banner first, so it does not pop off its pole
  list.sort(function (a, b) { return (/banner/.test(b) ? 1 : 0) - (/banner/.test(a) ? 1 : 0); });
  list.forEach(function (it) {
    if (!it) return;
    var a = it.split(','), x = Number(a[0]), y = Number(a[1]), z = Number(a[2]);
    if (!lvl.isLoaded(new AVSQ_POS(x, y, z))) { left.push(it); return; }
    if (String(lvl.getBlock(x, y, z).id) === a[3]) s.runCommandSilent('execute in minecraft:overworld run setblock ' + x + ' ' + y + ' ' + z + ' minecraft:air');
  });
  return left;
}
function avrdCampRemove(s) {
  var pd = avrdPd(s), list = String(pd.getString('avrd_campb')).split(';').filter(function (x) { return x; });
  var left = avrdCampTakeBack(s, list).concat(String(pd.getString('avrd_camprm')).split(';').filter(function (x) { return x; }));
  pd.putString('avrd_camprm', left.join(';')); pd.putString('avrd_campb', ''); pd.putString('avrd_camp', '');
}
function avrdCampCleanup(s) {
  var pd = avrdPd(s), q = String(pd.getString('avrd_camprm')).split(';').filter(function (x) { return x; });
  if (q.length) pd.putString('avrd_camprm', avrdCampTakeBack(s, q).join(';'));
}
function avrdIsCampBlock(s, x, y, z) {
  var key = x + ',' + y + ',' + z + ',', hit = null;
  String(avrdPd(s).getString('avrd_campb')).split(';').forEach(function (it) { if (it.indexOf(key) === 0) hit = it; });
  return hit;
}
function avrdBannerDown(s, by) {
  var pd = avrdPd(s); if (pd.getBoolean('avrd_bdown')) return;
  pd.putBoolean('avrd_bdown', true);
  if (pd.getInt('avrd_wave') >= 3) pd.putBoolean('avrd_blate', true);
  var F = avrdFac(s), c = avrdCenter(s), defs = avrdDefenders(s), names = avrdNames(defs);
  avsqOwned(s, avrdOwner(s), c[0], c[1], c[2], 192).forEach(function (r) { avsqEffect(r, AVSQ_Effects.WEAKNESS, 1200, 0); });
  defs.forEach(function (p) { s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/banner'); });
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: 'Знамя «' + F.name + '» пало' + (by ? ' — его сорвал ' + by : '') + '!', color: 'green' },
    { text: ' Подмога из лагеря больше не придёт, отряд ослаб.', color: 'gray' }]);
  avrdSound(s, names, 'bell');
  console.info('[raids] banner down' + (by ? ' by ' + by : ''));
}

// ---- spawning ----
function avrdCampGuards(s, camp) {
  var pd = avrdPd(s), F = avrdFac(s);
  var guards = avrdSpawnElite(s, camp[0] + 1, camp[2] + 1, true) || [];
  guards = guards.concat(avsqSpawnGroup(s, avrdScale(s, [[F.waves(pd.getInt('avrd_t'), pd.getInt('avrd_var'))[0][0][0], 2]], 1), camp[0] - 2, camp[2] + 2, avrdUnitOpts(s, 'raid')));
  guards.forEach(function (m) { m.persistentData.putBoolean('avrdCamp', true); });
  console.info('[raids] camp guards ' + guards.length);
}
function avrdSpawnElite(s, x, z, bearer) {
  var pd = avrdPd(s), F = avrdFac(s), E = F.elite, t = pd.getInt('avrd_t'), y = avsqSurface(s.overworld(), x, z);
  if (y == null) return null;
  var o = avrdUnitOpts(s, 'raid');
  o.hpAbs = Math.round(avrdLeaderHp(s) * 0.45); o.armor = 2 + t; o.kb = 0.3; o.name = bearer ? E.bearer : E.name; o.color = avrdColorFn(F.color);
  if (E.mainhand) o.mainhand = E.mainhand;
  var got = avsqSpawn(s, E.unit, x + 0.5, y, z + 0.5, o);
  if (!got.length) return null;
  got[0].persistentData.putBoolean('avrdElite', true);
  pd.putString('avrd_eid', String(got[0].uuid));
  return got;
}
function avrdSpawnThieves(s, n) {
  var pd = avrdPd(s), ang = pd.getInt('avrd_fang') / 1000, spot = avrdSpawnSpot(s, ang), F = avrdFac(s), lvl = s.overworld(), out = [];
  if (spot == null) return out;
  var k = 2 + (n >= 3 ? 1 : 0);
  for (var i = 0; i < k; i++) {
    var p = avsqSpot(spot[0], spot[1], i), y = avsqSurface(lvl, p[0], p[1]); if (y == null) continue;
    var o = avrdUnitOpts(s, 'raid'); o.name = 'Грабитель'; o.color = 'gray';
    var got = avsqSpawn(s, F.thief, p[0] + 0.5, y, p[1] + 0.5, o);
    if (!got.length) continue;
    var m = got[0], mp = m.persistentData;
    mp.putBoolean('avrdThief', true); mp.putInt('avrdAng', Math.round(ang * 1000));
    avsqEffect(m, AVSQ_Effects.MOVEMENT_SPEED, 12000, 0);
    got.forEach(function (g) { out.push(g); });
  }
  return out;
}
// ---- the avenger (16.12.2026, user: «в рейды можно ли добавить мини-боссов как капитанов, тех что ты уже побеждал, это как
// бы месть») ----
// A boss some online member of the clan has already beaten (avfcBest, avgustov_faces.js) comes with wave 2 as a captain, in
// place of the faction's elite (in a siege beside it: the bearer holds the camp). The offer names it beforehand.
// - Who: the land bosses of AVFC_ECHO without AVRD_AV_NO, of the raid's tier or below; one that has not come yet is three
//   times as likely, never the same twice in a row. Not in the clan's first raid; then the first one is certain, later
//   ones by AVRD_AV_CHANCE (by threat).
// - Strength: 90% of the leader's health, the armour and blows of the raid's tier (a B1 boss of old grows with the clan),
//   blows x0.8 because it is not alone; every 14 s an attack of its element (AVFC_POWER: marked on the ground).
// - It hunts the one who beat it. Left behind (over 20 blocks from them for 20 s) it steps out of smoke 11 blocks away.
// - Killed: a guardian token and one bonus<t> for each defender, Strength for 30 s. It drops nothing of its own and is no
//   victory over the guardian: no face record, no token of the first win.
// tested 16.12: these sleep, stand still or fly off even with a defender 11 blocks away; the other 36 walk up and fight
const AVRD_AV_NO = {
  'legendary_monsters:dune_sentinel': 1, 'mowziesmobs:ferrous_wroughtnaut': 1, 'mowziesmobs:umvuthi': 1, 'cataclysm:wadjet': 1, 'cataclysm:ancient_remnant': 1, 'cataclysm:the_harbinger': 1,
  'illagerinvasion:invoker': 1, 'archaion:last_of_deepslate': 1, 'bosses_of_mass_destruction:lich': 1, 'bosses_of_mass_destruction:gauntlet': 1, 'bosses_of_mass_destruction:obsidilith': 1
};
const AVRD_AV_CHANCE = [0, 0.5, 0.6, 0.7, 0.8, 0.9];
var AVRD_AV = null, AVRD_AV_NEXT = ''; // AV: the living one {m, next, idx, far, dmg}; NEXT: set by /avraid avenger
function avrdAvTier(t) { return Math.max(1, Math.min(6, t)); }
function avrdAvPick(s, team, t) {
  var pd = avrdPd(s), T = avrdAvTier(t), force = AVRD_AV_NEXT, met = String(pd.getString('avrd_avs_' + team)), last = String(pd.getString('avrd_avlast_' + team));
  AVRD_AV_NEXT = '';
  if (force === 'no') return '';
  if (force && force !== 'any') return force;
  if (!force && !String(pd.getString('avrd_seen_' + team))) return '';
  var mem = avrdMembers(s, team), ids = Object.keys(AVFC_ECHO).filter(function (id) {
    return !AVRD_AV_NO[id] && avfcTier(id) <= T && (force === 'any' || mem.some(function (p) { return avfcBest(p, id) > 0; }));
  });
  if (ids.length > 1) ids = ids.filter(function (id) { return id !== last; });
  if (!ids.length) return '';
  if (!force && met && Math.random() > AVRD_AV_CHANCE[avrdStars(pd.getInt('avrd_renown_' + team))]) return '';
  var pool = [];
  ids.forEach(function (id) { for (var w = (met.indexOf(id + ';') >= 0 ? 1 : 3) * Math.max(1, 3 - (T - avfcTier(id))); w > 0; w--) pool.push(id); });
  return pool[Math.floor(Math.random() * pool.length)];
}
function avrdQuarry(m, id, defs) {
  var foes = defs.filter(avdgFoe), old = foes.filter(function (p) { return avfcBest(p, id) > 0; });
  return avrdNearest(m, old.length ? old : foes, 128);
}
function avrdSpawnAvenger(s, spot) {
  var pd = avrdPd(s), id = String(pd.getString('avrd_av')), lvl = s.overworld(); if (!id || !AVBS[id]) return null;
  var T = avrdAvTier(pd.getInt('avrd_t')), b = avfcTier(id), x = spot[0] + 2, z = spot[1] + 2, y = avsqSurface(lvl, x, z);
  if (y == null) { x = spot[0]; z = spot[1]; y = avsqSurface(lvl, x, z); }
  if (y == null) return null;
  var o = avrdUnitOpts(s, 'raid');
  o.hpAbs = Math.round(avrdLeaderHp(s) * 0.9); o.armor = Math.max(0, 2 * (T - b)); o.glow = 300;
  AVSQ_UNITS.avenger = { id: id };
  var got = avsqSpawn(s, 'avenger', x + 0.5, y, z + 0.5, o);
  if (!got.length) { console.warn('[raids] avenger ' + id + ' did not appear'); return null; }
  var m = got[0];
  s.runCommandSilent('data merge entity ' + String(m.uuid) + ' {DeathLootTable:"minecraft:empty"}');
  var mp = m.persistentData; // only now: the merge reads the mob anew, with a new persistentData
  mp.putBoolean('avrdAvenger', true); mp.putFloat('avOut', 0.8 * Math.min(2.2, Math.max(1, AVFC_DMG[T] / AVFC_DMG[b])));
  m.setCustomName(Text.translate(avfcKey(id)).append(Text.of(' · мститель').red())); m.setCustomNameVisible(true);
  pd.putString('avrd_avid', String(m.uuid)); pd.putString('avrd_avlast_' + String(pd.getString('avrd_team')), id);
  AVRD_AV = { m: m, next: s.tickCount + 200, idx: 0, far: 0, dmg: AVFC_DMG[T] * 0.8 };
  avdgSound(s, lvl, 'minecraft:entity.wither.spawn', m.getX(), m.getY(), m.getZ(), 3, 1.2);
  console.info('[raids] avenger ' + id + ': health ' + m.getMaxHealth() + ', armour ' + m.getArmorValue() + ', blows x' + mp.getFloat('avOut').toFixed(2));
  return m;
}
function avrdAvengerStep(s, mobs, defs) {
  var avid = String(avrdPd(s).getString('avrd_avid')), A = AVRD_AV; if (!avid || !A) return;
  // the Mutant Zombie only falls down, with no death event, and rises 7 s later: here its fall is the end of it
  if (!A.m.isRemoved() && A.m.getHealth() <= 0 && !A.m.persistentData.getBoolean('avrdPaid')) {
    var by = A.m.getLastHurtByMob(), pd0 = avrdPd(s);
    avrdAvengerDown(s, A.m, by instanceof AVRD_Player ? by : null, defs, pd0.getInt('avrd_t'), String(pd0.getString('avrd_team')));
  } else if (A.m.isAlive() && A.m.persistentData.getBoolean('avrdPaid')) {
    avdgPart(avdgLevel(A.m), 'minecraft:poof', A.m.getX(), A.m.getY() + 1, A.m.getZ(), 1, 1, 1, 40, 0.05); A.m.discard(); AVRD_AV = null; return;
  }
  var m = null; mobs.forEach(function (q) { if (String(q.uuid) === avid) m = q; });
  if (m == null) return;
  A.m = m;
  var id = avbsId(m), T = avfcTheme(id), lvl = avdgLevel(m), x = m.getX(), y = m.getY(), z = m.getZ(), w = m.getBbWidth(), h = m.getBbHeight(), q = avrdQuarry(m, id, defs);
  avdgRing(lvl, T.part, x, y, z, w * 0.6 + 1, 1.1);
  if (q == null) return;
  avrdAttack(m, q);
  var near = avdgNear(lvl, x, y, z, 26);
  if (near.length && s.tickCount >= A.next) { A.next = s.tickCount + 280; avfcPower(s, A, T.powers[A.idx++ % T.powers.length], near); }
  A.far = m.distanceToSqr(q) > 400 ? A.far + 1 : 0;
  if (A.far < 10) return;
  A.far = 5; // no room now: tried again in 10 s
  var a0 = Math.atan2(z - q.getZ(), x - q.getX());
  for (var i = 0; i < 9; i++) {
    var a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.7, nx = Math.round(q.getX() + Math.cos(a) * 11) + 0.5, nz = Math.round(q.getZ() + Math.sin(a) * 11) + 0.5, ny = avsqSurface(lvl, Math.floor(nx), Math.floor(nz));
    if (ny == null || Math.abs(ny - q.getY()) > 8 || !lvl.noCollision(new AVSQ_AABB(nx - w / 2, ny + 0.1, nz - w / 2, nx + w / 2, ny + h, nz + w / 2))) continue;
    avdgPart(lvl, 'minecraft:large_smoke', x, y + h / 2, z, w / 2, h / 3, w / 2, 40, 0.03);
    m.teleportTo(nx, ny, nz); A.far = 0;
    avdgPart(lvl, 'minecraft:large_smoke', nx, ny + h / 2, nz, w / 2, h / 3, w / 2, 60, 0.03); avdgPart(lvl, T.part, nx, ny + 1, nz, 1, 1, 1, 30, 0.08);
    avdgSound(s, lvl, 'minecraft:entity.wither.ambient', nx, ny, nz, 2, 0.8);
    avdgBar(s, q, '☠ Мститель нашёл вас!', 'red');
    console.info('[raids] avenger steps out near ' + q.username);
    return;
  }
}
// called 3 ticks after its death event: some bosses fire it, then live on (Umvuthi)
function avrdAvengerDown(s, m, killer, defs, t, team) {
  if (m.isAlive() || m.persistentData.getBoolean('avrdPaid')) return;
  m.persistentData.putBoolean('avrdPaid', true);
  var pd = avrdPd(s), id = avbsId(m), met = String(pd.getString('avrd_avs_' + team));
  pd.putInt('avrd_kills', pd.getInt('avrd_kills') + 1);
  if (killer) AVRD_KILLS[killer.username] = (AVRD_KILLS[killer.username] || 0) + 1;
  if (met.indexOf(id + ';') < 0) pd.putString('avrd_avs_' + team, met + id + ';');
  defs.forEach(function (p) {
    s.runCommandSilent('give ' + p.username + ' kubejs:guardian_token 1');
    s.runCommandSilent('loot give ' + p.username + ' loot avgustov:raid/bonus' + Math.min(7, t));
    s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/avenger');
    if (m.distanceToSqr(p) < 48 * 48) { avsqEffect(p, AVSQ_Effects.DAMAGE_BOOST, 600, 0); avsqEffect(p, AVSQ_Effects.REGENERATION, 100, 0); }
  });
  avrdTell(s, avrdNames(defs), [{ text: '☠ Мститель повержен снова: ', color: 'dark_red', bold: true }, avfcNameJson(id, 'yellow'), { text: (killer ? ' — от руки ' + killer.username : '') + '. ', color: 'gray' },
    { text: 'Каждому защитнику — жетон стража и ценности, сила на 30 секунд!', color: 'green' }]);
  console.info('[raids] avenger down: ' + id + ', rewarded ' + defs.length);
}
function avrdSpawnWave(s, w) {
  var pd = avrdPd(s), F = avrdFac(s), fac = String(pd.getString('avrd_fac')), t = pd.getInt('avrd_t'), n = Math.max(1, pd.getInt('avrd_n'));
  var plan = avrdPlan(s), camp = avrdCamp(s), ang = pd.getInt('avrd_ang') / 1000 + (w - 1) * (Math.random() - 0.5) * 0.8, spot;
  if (plan === 'siege' && camp) {
    // waves gather at the camp, a little towards the base
    var ca = Math.atan2(pd.getInt('avrd_cz') - camp[2], pd.getInt('avrd_cx') - camp[0]);
    spot = [Math.round(camp[0] + Math.cos(ca) * 5), Math.round(camp[2] + Math.sin(ca) * 5)];
    if (avsqSurface(s.overworld(), spot[0], spot[1]) == null) spot = [camp[0] + 2, camp[2] + 2];
    ang = pd.getInt('avrd_ang') / 1000;
  } else spot = avrdSpawnSpot(s, ang);
  pd.putInt('avrd_wave', w); pd.putLong('avrd_at', Date.now());
  if (spot == null) { console.warn('[raids] no spawn spot for wave ' + w); pd.putInt('avrd_wtot', 0); return; }
  var mobs = avsqSpawnGroup(s, avrdScale(s, F.waves(t, pd.getInt('avrd_var'))[w - 1], n), spot[0], spot[1], avrdUnitOpts(s, 'raid'));
  var defs = avrdDefenders(s), names = avrdNames(defs), extra = [];
  var av = w === 2 ? avrdSpawnAvenger(s, spot) : null;
  if (av) {
    var aid = avbsId(av), prey = avrdQuarry(av, aid, defs);
    mobs.push(av);
    extra.push({ text: '\n☠ С ними мститель: ', color: 'dark_red', bold: true }, avfcNameJson(aid, 'yellow'),
      { text: '. ' + (prey && avfcBest(prey, aid) > 0 ? prey.username + ' уже побеждал его, и теперь он идёт за ним. ' : '') + 'Стихия: ' + avfcTheme(aid).name + ' — ' +
        avfcTheme(aid).powers.map(function (k) { return AVFC_POWER[k].name + ' (' + AVFC_POWER[k].how + ')'; }).join(', ') + '.', color: 'gray' });
    names.forEach(function (nm) {
      s.runCommandSilent('title ' + nm + ' times 10 60 20');
      s.runCommandSilent('title ' + nm + ' subtitle ' + JSON.stringify({ text: 'Вы его победили. Он вернулся мстить', color: 'gray', italic: true }));
      s.runCommandSilent('title ' + nm + ' title ' + JSON.stringify(avfcNameJson(aid, 'dark_red')));
    });
  }
  if (w === 2 && plan !== 'siege' && !av) {
    var el = avrdSpawnElite(s, spot[0] + 1, spot[1] - 1, false);
    if (el) { el.forEach(function (m) { mobs.push(m); }); extra.push({ text: ' С ними ' + F.elite.name + ': ' + F.elite.what + '.', color: 'gray' }); }
  }
  if (w === 2 && pd.getInt('avrd_stars') >= 4) {
    // allies from another faction of the tier
    var pool = []; for (var k in AVRD_FACTIONS) if (k !== fac && AVRD_FACTIONS[k].minT <= Math.max(t, 1)) pool.push(k);
    if (pool.length) {
      var A = AVRD_FACTIONS[pool[Math.floor(Math.random() * pool.length)]], first = A.waves(t, 0)[0][0];
      var allies = avsqSpawnGroup(s, [[first[0], Math.max(2, Math.round(first[1] * 0.6 * avrdStarF(s)))]], spot[0] - 3, spot[1] + 3, avrdUnitOpts(s, 'raid'));
      allies.forEach(function (m) { mobs.push(m); });
      if (allies.length) extra.push({ text: ' С ними пришли союзники — ' + A.name + ' (' + allies.length + ')!', color: A.color });
    }
  }
  if (plan === 'thieves' && w <= 2) {
    var th = avrdSpawnThieves(s, n);
    th.forEach(function (m) { mobs.push(m); });
    if (th.length) extra.push({ text: ' А ' + AVRD_SIDES[avrdSide(pd.getInt('avrd_fang') / 1000)] + ' крадутся грабители (' + th.length + ').', color: 'yellow' });
  }
  if (w === 3) {
    var got = avrdSpawnBrute(s, spot);
    if (got.length) {
      got.forEach(function (m) { mobs.push(m); });
      extra.push({ text: ' ' + F.intro, color: 'gray' });
      names.forEach(function (nm) {
        s.runCommandSilent('title ' + nm + ' times 10 60 20');
        s.runCommandSilent('title ' + nm + ' subtitle ' + JSON.stringify({ text: 'ведёт ' + AVRD_WAVE_NAMES[3] + ' — ' + F.name, color: 'gray' }));
        s.runCommandSilent('title ' + nm + ' title ' + JSON.stringify({ text: F.title, color: F.color, bold: true }));
      });
    }
    if (plan === 'siege' && !pd.getBoolean('avrd_bdown')) extra.push({ text: ' Знамя всё ещё стоит — без него набег не кончится.', color: 'yellow' });
  }
  pd.putInt('avrd_wtot', mobs.length);
  avrdSound(s, names, F.horn);
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: F.name + ': ' + AVRD_WAVE_NAMES[w] + ' (' + mobs.length + ') ' + (plan === 'siege' ? 'выходит из лагеря.' : AVRD_SIDES[avrdSide(ang)] + '.'), color: F.color }].concat(extra));
  console.info('[raids] wave ' + w + ' of ' + fac + ' (' + plan + '): ' + mobs.length + ' at ' + spot[0] + ' ' + spot[1]);
}

// start a raid. o: team, tname, center [x, z], rad, t, fac (optional), plan (optional), renown (debug), debug
// the faction (a due revenge first, then one the team has not seen more often) and the plan (never the same twice in a row)
function avrdPickFac(s, team, t) {
  var pd = avrdPd(s), rv = String(pd.getString('avrd_rev_' + team));
  if (rv && AVRD_FACTIONS[rv] && AVRD_FACTIONS[rv].minT <= t) return { fac: rv, revenge: true };
  var seen = String(pd.getString('avrd_seen_' + team)), pool = [];
  for (var k in AVRD_FACTIONS) if (AVRD_FACTIONS[k].minT <= t) for (var w = seen.indexOf(k + ';') >= 0 ? 1 : 3; w > 0; w--) pool.push(k);
  return { fac: pool.length ? pool[Math.floor(Math.random() * pool.length)] : 'marauders', revenge: false };
}
function avrdPickPlan(s, team) {
  var last = String(avrdPd(s).getString('avrd_lastplan_' + team)), sum = 0, opts = [];
  for (var pk in AVRD_PLANS) if (pk !== last) { opts.push(pk); sum += AVRD_PLANS[pk].w; }
  var r = Math.random() * sum;
  for (var i = 0; i < opts.length; i++) { r -= AVRD_PLANS[opts[i]].w; if (r < 0) return opts[i]; }
  return opts[0];
}
function avrdTeamId(p) {
  try { var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p); return t.isPresent() ? String(t.get().getId()) : ''; } catch (err) { return ''; }
}
// --- the offer ---
// what the raid pays, read from the loot tables themselves so the message never drifts from them
function avrdTable(name) { return JSON.parse(String(JsonIO.readString('kubejs/data/avgustov/loot_table/raid/' + name + '.json'))); }
function avrdItemName(id) { return { translate: String(Item.of(id).getDescriptionId()), color: 'white' }; }
function avrdRange(c) { return c == null ? '1' : typeof c === 'object' ? (c.min === c.max ? '' + c.min : c.min + '–' + c.max) : '' + c; }
function avrdCount(entry) {
  var c = null; (entry.functions || []).forEach(function (f) { if (f.function === 'minecraft:set_count') c = f.count; });
  return avrdRange(c);
}
function avrdRewardParts(t, fac, stars, plan) {
  var g = 'gray', out = [];
  try {
    var tier = Math.min(7, t), era = avrdTable('era' + tier).pools, bon = avrdTable('bonus' + tier).pools, tro = avrdTable('trophy_' + fac).pools, top = avrdTable('top').pools;
    var extra = 2 + (stars >= 3 ? 1 : 0) + (stars >= 5 ? 1 : 0), trophy = '';
    out.push({ text: '\n◆ Каждому защитнику у базы: ', color: 'green' }, avrdItemName(era[0].entries[0].name), { text: ' ×' + avrdCount(era[0].entries[0]) + ', ценности: ' + avrdRange(era[1].rolls) + ' по 1–2 шт. (', color: g });
    era[1].entries.forEach(function (en, i) { if (i) out.push({ text: ', ', color: g }); out.push(avrdItemName(en.name)); });
    out.push({ text: '), с шансом ' + Math.round(era[2].conditions[0].chance * 100) + ' % ', color: g }, avrdItemName(era[2].entries[0].name), { text: '.', color: g });
    out.push({ text: '\n◆ За хороший бой ещё до ' + extra + ' наград', color: 'green' }, { text: ', в каждой ', color: g }, avrdItemName(bon[0].entries[0].name),
      { text: ' ×' + avrdCount(bon[0].entries[0]) + ', ценности: ' + avrdRange(bon[1].rolls) + ' по 1–2 шт. Условия: никто не погиб, бой короче 12 минут' +
        (plan === 'siege' ? ', знамя сорвано до прихода предводителя' : plan === 'thieves' ? ', добыча не унесена' : '') + '.', color: g });
    out.push({ text: '\n◆ За оценку ★★★ наверняка: ', color: 'green' }, avrdItemName(top[0].entries[0].name), { text: '.', color: g });
    (tro[1].entries[0].functions || []).forEach(function (f) { if (f.function === 'minecraft:set_name') trophy = String(f.name.text); });
    if (trophy) out.push({ text: '\n◆ С предводителя: ', color: 'green' }, { text: '«' + trophy + '»', color: 'gold' }, { text: ' — один на всех.', color: g });
  } catch (err) {
    console.warn('[raids] reward text: ' + err);
    out = [{ text: '\n◆ Награда: монеты и ценности вашей эпохи каждому защитнику, с предводителя — трофей.', color: 'green' }];
  }
  return out;
}
function avrdOfferButtons() {
  return [{ text: '\n' },
    { text: '[⚔ Принять бой]', color: 'green', bold: true, clickEvent: { action: 'run_command', value: '/nabeg da' },
      hoverEvent: { action: 'show_text', contents: 'Отряд будет у базы через минуту.\nНе удержите базу — слава клана упадёт, и отряд вернётся за реваншем.' } },
    { text: '   ' },
    { text: '[✖ Отказаться]', color: 'red', bold: true, clickEvent: { action: 'run_command', value: '/nabeg net' },
      hoverEvent: { action: 'show_text', contents: 'Отряд уйдёт, слава клана не изменится.\nСледующий вызов — через 2–3 часа игры клана.' } }];
}
function avrdOfferTell(s, names) {
  var O = AVRD_OFFER, F = AVRD_FACTIONS[O.fac], left = Math.max(1, Math.ceil((O.until - Date.now()) / 60000));
  avrdTell(s, names, [{ text: '⚔ Вызов на бой! ', color: 'dark_red', bold: true },
    { text: O.revenge ? 'Отряд «' + F.name + '» хочет реванша' : 'К базе' + (O.tname ? ' клана «' + O.tname + '»' : '') + ' подходит отряд «' + F.name + '»', color: F.color },
    { text: '. Бой будет, только если вы его примете.', color: 'gray' },
    { text: '\nЗамысел: ', color: 'gray' }, { text: AVRD_PLANS[O.plan].name, color: 'yellow' }, { text: ' · Угроза: ', color: 'gray' }, { text: avrdStarText(O.stars), color: 'gold' }]
    .concat(O.av ? [{ text: '\n☠ С отрядом идёт мститель: ', color: 'dark_red', bold: true }, avfcNameJson(O.av, 'yellow'), { text: ' — клан его уже побеждал.', color: 'gray' }] : [])
    .concat(avrdRewardParts(O.t, O.fac, O.stars, O.plan))
    .concat(O.av ? [{ text: '\n◆ За мстителя каждому: ', color: 'green' }, { text: 'жетон стража', color: 'white' }, { text: ' и ещё одна награда.', color: 'gray' }] : []).concat(avrdOfferButtons())
    .concat([{ text: '\nОтвета ждут ' + left + ' мин. Хватит согласия одного. Отказ ничего не стоит.', color: 'dark_gray' }]));
}
function avrdOffer(s, o) {
  var pf = o.fac ? { fac: o.fac, revenge: false } : avrdPickFac(s, o.team, o.t);
  AVRD_OFFER = { team: o.team, tname: o.tname || '', x: o.center[0], z: o.center[1], rad: o.rad || 0, t: o.t, fac: pf.fac, revenge: pf.revenge,
    plan: o.plan || avrdPickPlan(s, o.team), av: avrdAvPick(s, o.team, o.t), stars: avrdStars(avrdPd(s).getInt('avrd_renown_' + o.team)), until: Date.now() + AVRD_OFFER_MS, no: {}, reminded: false, go: false };
  var names = avrdNames(avrdMembers(s, o.team));
  avrdOfferTell(s, names);
  avrdSound(s, names, AVRD_FACTIONS[pf.fac].horn);
  console.info('[raids] offer ' + pf.fac + ' (' + AVRD_OFFER.plan + (pf.revenge ? ', revenge' : '') + ') tier ' + o.t + ' threat ' + AVRD_OFFER.stars + ' to ' + (o.tname || o.team) + ': ' + names.join(', '));
}
// nobody wants to fight now: no cost, the next offer in 2-3 online hours
function avrdOfferDrop(s, names, text) {
  var O = AVRD_OFFER, pd = avrdPd(s); AVRD_OFFER = null;
  pd.putLong('avrd_acc_' + O.team, 0); pd.putLong('avrd_need_' + O.team, avrdRand(AVRD_LATER));
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: text + ' Отряд «' + AVRD_FACTIONS[O.fac].name + '» ушёл, слава клана не изменилась.', color: 'gray' }]);
  console.info('[raids] offer dropped: ' + text);
}
function avrdOfferHome(s, O) {
  return avrdMembers(s, O.team).filter(function (p) { return String(p.level.dimension) === 'minecraft:overworld' && Math.pow(p.x - O.x, 2) + Math.pow(p.z - O.z, 2) < AVRD_FIGHT * AVRD_FIGHT; });
}
function avrdOfferStep(s) {
  var O = AVRD_OFFER, names = avrdNames(avrdMembers(s, O.team)), now = Date.now();
  if (O.go) { // accepted: started here, not inside the command, so the camp and the sounds run as in a scheduled raid
    AVRD_OFFER = null;
    var pd = avrdPd(s); pd.putLong('avrd_acc_' + O.team, 0); pd.putLong('avrd_need_' + O.team, avrdRand(AVRD_EVERY));
    avrdStart(s, { team: O.team, tname: O.tname, center: [O.x, O.z], rad: O.rad, t: O.t, fac: O.fac, revenge: O.revenge, plan: O.plan, av: O.av });
    return;
  }
  if (!names.length) { AVRD_OFFER = null; console.info('[raids] offer withdrawn: nobody online'); return; } // still due: asked again later
  if (names.every(function (n) { return O.no[n]; })) { avrdOfferDrop(s, names, 'Клан отказался от боя.'); return; }
  if (now >= O.until) { avrdOfferDrop(s, names, 'Вызов остался без ответа.'); return; }
  if (!O.reminded && O.until - now <= 60000) {
    O.reminded = true;
    avrdTell(s, names.filter(function (n) { return !O.no[n]; }), [{ text: '⚔ ', color: 'dark_red' }, { text: 'Отряд «' + AVRD_FACTIONS[O.fac].name + '» ждёт ответа ещё минуту.', color: 'yellow' }].concat(avrdOfferButtons()));
  }
}
// /nabeg da | net | (nothing): show the offer again
function avrdAnswer(s, p, what) {
  var O = AVRD_OFFER, me = String(p.username), say = function (t) { avrdTell(s, [me], [{ text: '⚔ ', color: 'dark_red' }, { text: t, color: 'gray' }]); return 0; };
  if (avrdActive(s)) return say('Набег уже идёт.');
  if (!O || avrdTeamId(p) !== O.team) return say('Сейчас вашему клану никто не бросает вызов.');
  if (O.go) return say('Бой уже принят, отряд вот-вот выступит.');
  if (what === 'show') { avrdOfferTell(s, [me]); return 1; }
  var names = avrdNames(avrdMembers(s, O.team));
  if (what === 'net') {
    if (O.no[me]) return say('Вы уже отказались. Передумаете — нажмите «Принять бой».');
    O.no[me] = true;
    var rest = names.filter(function (n) { return !O.no[n]; });
    if (rest.length) avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: me + ' против боя. Ещё не ответили: ' + rest.join(', ') + '.', color: 'gray' }]);
    else avrdOfferDrop(s, names, 'Клан отказался от боя.');
    return 1;
  }
  if (avrdBloodMoon(s)) { AVRD_OFFER = null; return say('Взошла кровавая луна. Отряд переждёт её и бросит вызов снова.'); }
  if (!avrdOfferHome(s, O).length) return say('У базы никого нет, отряду не с кем биться. Вернитесь к ' + O.x + ' ' + O.z + ' и примите бой там.');
  O.go = true;
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: me + ' принимает бой!', color: 'green', bold: true }]);
  console.info('[raids] offer accepted by ' + me);
  return 1;
}

function avrdStart(s, o) {
  var pd = avrdPd(s), lvl = s.overworld();
  // 16.12.2026: never ask for an unloaded chunk here. A script that waits for a chunk on the main thread keeps the KubeJS
  // script lock, the generating thread waits for that lock in a FinalizeSpawnEvent listener, and the server hangs for good
  var cy = avsqSurface(lvl, o.center[0], o.center[1]);
  if (cy == null && lvl.isLoaded(new AVSQ_POS(o.center[0], 64, o.center[1]))) cy = lvl.getHeight(AVSQ_HM.MOTION_BLOCKING_NO_LEAVES, o.center[0], o.center[1]);
  if (cy == null) { // the base centre is out of sight: the height of the nearest player
    var cd = 1e12; cy = 64;
    s.players.forEach(function (p) { if (avdgDim(avdgLevel(p)) !== 'minecraft:overworld') return; var d = Math.pow(p.x - o.center[0], 2) + Math.pow(p.z - o.center[1], 2); if (d < cd) { cd = d; cy = Math.round(p.y); } });
  }
  var fac = o.fac, revenge = !!o.revenge;
  if (!fac) { var pf = avrdPickFac(s, o.team, o.t); fac = pf.fac; revenge = pf.revenge; }
  pd.putString('avrd_rev_' + o.team, '');
  AVRD_OFFER = null; // a raid started by an op: an open offer stays due and is asked again later
  var F = AVRD_FACTIONS[fac], id = String(Date.now()), ang = Math.random() * Math.PI * 2;
  var renown = avrdRealTeam(o.team) ? pd.getInt('avrd_renown_' + o.team) : (o.renown || 0), stars = avrdStars(renown);
  pd.putString('avrd_id', id); pd.putString('avrd_team', o.team); pd.putString('avrd_tname', o.tname || ''); pd.putString('avrd_fac', fac);
  pd.putInt('avrd_t', o.t); pd.putInt('avrd_rad', o.rad || 0); pd.putInt('avrd_cx', o.center[0]); pd.putInt('avrd_cy', cy); pd.putInt('avrd_cz', o.center[1]);
  pd.putInt('avrd_ang', Math.round(ang * 1000)); pd.putString('avrd_phase', 'warn'); pd.putInt('avrd_wave', 0);
  pd.putLong('avrd_at', Date.now()); pd.putLong('avrd_start', Date.now()); pd.putBoolean('avrd_trick1', false); pd.putBoolean('avrd_trick2', false); pd.putBoolean('avrd_ldead', false);
  pd.putString('avrd_lid', ''); pd.putString('avrd_eid', ''); pd.putString('avrd_mid', ''); pd.putString('avrd_bid', ''); pd.putBoolean('avrd_dism', false); pd.putLong('avrd_away', 0); pd.putInt('avrd_losses', 0); pd.putInt('avrd_kills', 0); pd.putInt('avrd_stolen', 0);
  pd.putInt('avrd_wtot', 0); pd.putLong('avrd_glow', 0); pd.putLong('avrd_bell', 0); pd.putLong('avrd_reinf', 0); pd.putInt('avrd_stars', stars); pd.putInt('avrd_var', Math.floor(Math.random() * 3));
  pd.putBoolean('avrd_bdown', false); pd.putBoolean('avrd_blate', false); pd.putString('avrd_camp', ''); pd.putString('avrd_campb', '');
  AVRD_KILLS = {}; AVRD_DEBUG = !!o.debug; AVRD_AV = null;
  var av = o.av !== undefined ? o.av : avrdAvPick(s, o.team, o.t); pd.putString('avrd_av', av); pd.putString('avrd_avid', '');
  var defs = avrdDefenders(s), n = Math.max(1, defs.length); pd.putInt('avrd_n', n);
  // the plan: never the same twice in a row; a siege needs a camp site outside the claims
  var plan = o.plan && AVRD_PLANS[o.plan] ? o.plan : avrdPickPlan(s, o.team), site = null;
  pd.putString('avrd_plan', plan);
  if (plan === 'siege') { site = avrdCampSite(s, ang); if (site == null) { plan = 'assault'; pd.putString('avrd_plan', plan); console.info('[raids] no camp site: assault instead'); } }
  pd.putString('avrd_lastplan_' + o.team, plan);
  var fang = ang + (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() - 0.5) * 0.6);
  pd.putInt('avrd_fang', Math.round(fang * 1000));
  var names = avrdNames(defs);
  avrdMembers(s, o.team).forEach(function (p) { if (names.indexOf(p.username) < 0) names.push(p.username); });
  var side = AVRD_SIDES[avrdSide(ang)], planText;
  if (plan === 'siege') {
    // the camp guards come with the first step: a summon run inside a command (/avraid here, start, debug) is only done
    // when that command ends, so avsqSpawn would not find its mob here
    avrdBuildCamp(s, site, ang); pd.putBoolean('avrd_cguards', false);
    planText = 'Замысел: осада. Отряд разбил лагерь ' + side + ' (' + site.x + ' ' + site.z + ') и поднял знамя. Пока знамя стоит, из лагеря каждые 40 секунд идёт подмога, и набег не кончится. Сорвите знамя!';
  } else if (plan === 'thieves') {
    planText = 'Замысел: грабёж. Отряд идёт ' + side + ', а ' + AVRD_SIDES[avrdSide(fang)] + ' к центру базы крадутся грабители. Не дайте им унести добычу!';
  } else planText = 'Замысел: штурм. Три волны ' + side + ', в последней — предводитель.';
  var head = revenge ? 'вернулся за реваншем отряд «' + F.name + '»' : 'идёт отряд «' + F.name + '»';
  avrdTell(s, names, [{ text: '⚔ Дозорные: ', color: 'dark_red', bold: true },
    { text: 'к базе' + (o.tname ? ' клана «' + o.tname + '»' : '') + ' ' + head + '. Будут здесь через ' + (plan === 'siege' ? 'полторы минуты' : 'минуту') + '. ', color: F.color },
    { text: 'Угроза ' + avrdStarText(stars) + '. ', color: 'gold' },
    { text: planText + ' ', color: 'yellow' }, av ? { text: 'Со второй волной придёт мститель: ', color: 'red' } : { text: '' }, av ? avfcNameJson(av, 'yellow') : { text: '' }, { text: av ? '. ' : '' },
    { text: F.warn + ' Набатный колокол на базе подсветит врагов.', color: 'gray' }]);
  avrdSound(s, avrdNames(defs), F.horn);
  console.info('[raids] start ' + fac + ' (' + plan + (revenge ? ', revenge' : '') + ') tier ' + o.t + ' threat ' + stars + ' on ' + (o.tname || o.team) + ' at ' + o.center[0] + ' ' + o.center[1] + ', defenders ' + defs.length + (o.debug ? ' (debug)' : ''));
}
// end of a raid. counts: false for an op stop or a state error (no renown change, no revenge)
function avrdEnd(s, won, why, counts) {
  var pd = avrdPd(s); if (!avrdActive(s)) return;
  var F = avrdFac(s), fac = String(pd.getString('avrd_fac')), t = pd.getInt('avrd_t'), c = avrdCenter(s), defs = avrdDefenders(s), names = avrdNames(defs);
  var team = String(pd.getString('avrd_team')), real = avrdRealTeam(team) && !AVRD_DEBUG && counts !== false, plan = avrdPlan(s);
  var dur = Date.now() - pd.getLong('avrd_start'), stars = Math.max(1, pd.getInt('avrd_stars'));
  var losses = pd.getInt('avrd_losses'), stolen = pd.getInt('avrd_stolen'), kills = pd.getInt('avrd_kills');
  if (won) {
    var rating = 3;
    if (losses > 0) rating--;
    if (stolen > 0) rating--;
    if (pd.getBoolean('avrd_blate')) rating--;
    if (dur > AVRD_SLOW_MS) rating--;
    rating = Math.max(1, rating);
    var bonus = (rating - 1) + (stars >= 3 ? 1 : 0) + (stars >= 5 ? 1 : 0);
    var best = null; for (var k in AVRD_KILLS) if (!best || AVRD_KILLS[k] > AVRD_KILLS[best]) best = k;
    var mm = Math.floor(dur / 60000), ss = Math.floor(dur / 1000) % 60;
    var line = 'за ' + mm + ':' + (ss < 10 ? '0' : '') + ss + ' · сражено ' + kills + ' · потерь ' + losses + (plan === 'thieves' ? ' · унесено ' + stolen : '') +
      (pd.getBoolean('avrd_blate') ? ' · знамя сорвали поздно' : '') + (dur > AVRD_SLOW_MS ? ' · дольше 12 минут' : '');
    avrdTell(s, names, [{ text: '⚔ Набег отбит! ', color: 'green', bold: true }, { text: '«' + F.name + '»: ' + line + '. ', color: 'green' },
      { text: 'Оценка ' + avrdRateText(rating), color: 'gold' }, { text: bonus ? ' — к трофеям ' + bonus + ' доп. ' + (bonus === 1 ? 'награда' : 'награды') + (rating === 3 ? ' и жетон стража' : '') + '.' : '.', color: 'gray' },
      best ? { text: ' Больше всех сразил ' + best + ' (' + AVRD_KILLS[best] + ').', color: 'gray' } : { text: '' },
      real ? { text: ' Слава клана растёт: следующие отряды будут сильнее и богаче.', color: 'gray' } : { text: '' }]);
    defs.forEach(function (p) {
      s.runCommandSilent('loot give ' + p.username + ' loot avgustov:raid/era' + Math.min(7, t));
      for (var b = 0; b < bonus; b++) s.runCommandSilent('loot give ' + p.username + ' loot avgustov:raid/bonus' + Math.min(7, t));
      s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/repelled');
      if (losses === 0) s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/flawless');
      if (rating === 3) s.runCommandSilent('loot give ' + p.username + ' loot avgustov:raid/top');
      if (rating === 3) s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/rating3');
      if (stars >= 5) s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/threat5');
      s.runCommandSilent('title ' + p.username + ' times 10 60 20');
      s.runCommandSilent('title ' + p.username + ' subtitle ' + JSON.stringify({ text: F.name + ' · оценка ' + avrdRateText(rating), color: 'gold' }));
      s.runCommandSilent('title ' + p.username + ' title ' + JSON.stringify({ text: 'НАБЕГ ОТБИТ', color: 'green', bold: true }));
    });
    var seen = String(pd.getString('avrd_seen_' + team));
    if (seen.indexOf(fac + ';') < 0) pd.putString('avrd_seen_' + team, seen + fac + ';');
    if (real) pd.putInt('avrd_renown_' + team, pd.getInt('avrd_renown_' + team) + 1);
    console.info('[raids] rating ' + rating + ', bonus ' + bonus + ', ' + Math.round(dur / 1000) + ' s, kills ' + kills + ', losses ' + losses + ', stolen ' + stolen);
  } else {
    var cost = '';
    if (real) {
      pd.putInt('avrd_renown_' + team, Math.max(0, pd.getInt('avrd_renown_' + team) - 1));
      pd.putString('avrd_rev_' + team, fac);
      pd.putLong('avrd_acc_' + team, 0); pd.putLong('avrd_need_' + team, avrdRand(AVRD_REVENGE));
      cost = ' Слава клана упала, а «' + F.name + '» вернутся за реваншем раньше обычного.';
    }
    avrdTell(s, names.length ? names : avrdNames(avrdMembers(s, team)), [{ text: '⚔ ', color: 'dark_red' }, { text: '«' + F.name + '» ушли. ' + why + cost, color: 'gray' }]);
  }
  var gone = avsqDiscard(s, avrdOwner(s), c[0], c[1], c[2], 192);
  avrdCampRemove(s);
  console.info('[raids] end: ' + (won ? 'repelled' : 'not repelled (' + why + ')') + ', ' + gone + ' raiders discarded');
  avrdBarOff(s);
  pd.putString('avrd_id', ''); AVRD_DEBUG = false;
}

// raid deaths (called by avgustov_squads.js) and defender deaths
function avrdOnDeath(s, m, killer) {
  if (!avrdActive(s) || String(m.persistentData.getString('avsqOwner')) !== avrdOwner(s)) return;
  var pd = avrdPd(s), mp = m.persistentData, F = avrdFac(s), fac = String(pd.getString('avrd_fac')), t = pd.getInt('avrd_t');
  var pos = m.getX().toFixed(2) + ' ' + (m.getY() + 0.5).toFixed(2) + ' ' + m.getZ().toFixed(2);
  var c = avrdCenter(s), defs = avrdDefenders(s), names = avrdNames(defs);
  if (mp.getBoolean('avrdAvenger')) {
    var team = String(pd.getString('avrd_team'));
    s.scheduleInTicks(3, function () { try { avrdAvengerDown(s, m, killer, defs, t, team); } catch (err) { avdgOops('avenger down', err); } });
    return;
  }
  pd.putInt('avrd_kills', pd.getInt('avrd_kills') + 1);
  if (killer) AVRD_KILLS[killer.username] = (AVRD_KILLS[killer.username] || 0) + 1;
  if (mp.getBoolean('avrdThief') && mp.getBoolean('avrdLoot')) {
    pd.putInt('avrd_stolen', Math.max(0, pd.getInt('avrd_stolen') - 1));
    s.runCommandSilent('execute in minecraft:overworld run loot spawn ' + pos + ' loot avgustov:raid/recovered' + Math.min(7, t));
    defs.forEach(function (p) { s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/recovered'); });
    avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: 'Добыча отбита' + (killer ? ' — грабителя догнал ' + killer.username : '') + '! Она лежит там, где он упал.', color: 'green' }]);
    console.info('[raids] loot recovered');
    return;
  }
  if (mp.getBoolean('avrdElite')) {
    pd.putString('avrd_eid', '');
    defs.forEach(function (p) { if (m.distanceToSqr(p) < 48 * 48) { avsqEffect(p, AVSQ_Effects.DAMAGE_BOOST, 600, 0); avsqEffect(p, AVSQ_Effects.REGENERATION, 100, 0); } });
    avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: m.getCustomName() ? m.getCustomName().getString() : F.elite.name, color: F.color },
      { text: ' пал' + (killer ? ' от руки ' + killer.username : '') + '. Защитники воодушевлены: сила на 30 секунд!', color: 'gray' }]);
    console.info('[raids] elite down');
    return;
  }
  if (String(m.uuid) !== String(pd.getString('avrd_lid'))) return;
  pd.putBoolean('avrd_ldead', true);
  s.runCommandSilent('execute in minecraft:overworld run loot spawn ' + pos + ' loot avgustov:raid/trophy_' + fac);
  defs.forEach(function (p) { s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:raid/leader_' + fac); });
  avsqOwned(s, avrdOwner(s), c[0], c[1], c[2], 192).forEach(function (r) {
    if (r === m || r.persistentData.getBoolean('avrdCamp')) return;
    avsqEffect(r, AVSQ_Effects.WEAKNESS, 1200, 0); avsqEffect(r, AVSQ_Effects.MOVEMENT_SLOWDOWN, 1200, 0); avsqEffect(r, AVSQ_Effects.GLOWING, 1200, 0);
  });
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: m.getCustomName() ? m.getCustomName().getString() : 'Предводитель', color: F.color },
    { text: ' пал' + (killer ? ' от руки ' + killer.username : '') + '. Остальные дрогнули — добейте их!', color: 'gray' },
    avrdPlan(s) === 'siege' && !pd.getBoolean('avrd_bdown') ? { text: ' Знамя в лагере ещё стоит.', color: 'yellow' } : { text: '' }]);
}
EntityEvents.death(function (e) {
  try {
    var p = e.entity;
    if (!(p instanceof AVRD_Player) || !avrdActive(e.server)) return;
    var c = avrdCenter(e.server), pd = avrdPd(e.server);
    if (Math.pow(p.x - c[0], 2) + Math.pow(p.z - c[2], 2) < AVRD_FIGHT * AVRD_FIGHT) pd.putInt('avrd_losses', pd.getInt('avrd_losses') + 1);
  } catch (err) {}
});

// the leader's tricks: the first at 2/3 of its health, the second at 1/3
// ---- the leaders (13.12): a big mob with a fight of its own for each faction ----
// ravager (marauders): the ataman (50% of the leader's health) rides a war ravager (70%, 1.15x); every 10 s the ravager
//   rams the nearest defender 5-18 blocks off; once it falls the ataman jumps down in a rage (Strength) and, if he has
//   not yet, blows his horn. The ataman is the leader.
// chief (tribe): the Great Chief, a 1.7x Umvuthana raptor (it blocks blows from the front) with his retinue; every 8 s
//   Mowzie's sun strikes fall on the defenders near him (a glowing circle, then fire a second later).
// giant (coven): a raised giant (Cataclysm's aptrgangr, 110%, 1.1x, throws axe blades) bound by the High Conjurer (an
//   evoker, 30%): while the conjurer lives the giant has Resistance IV (80% less damage) and a line of souls joins them;
//   the conjurer keeps near the giant and slips away (teleport) from anyone who comes within 5 blocks, every 9 s.
//   When it dies the spell breaks: the giant loses the resistance and gets Strength. The giant is the leader.
// hoglin (bastion): the Old Hoglin, a 1.7x hoglin: stamps every 9 s (defenders within 7 blocks thrown up, hurt and
//   slowed), charges the farthest defender 5-22 blocks off every 13 s.
function avrdSpawnBrute(s, spot) {
  var pd = avrdPd(s), F = avrdFac(s), t = pd.getInt('avrd_t'), lvl = s.overworld(), hp = avrdLeaderHp(s);
  var y = avsqSurface(lvl, spot[0], spot[1]) || 64, x = spot[0] + 0.5, z = spot[1] + 0.5, col = avrdColorFn(F.color);
  var lo = function (frac, name, role) {
    var o = avrdUnitOpts(s, role || 'leader');
    o.hpAbs = Math.round(hp * frac); o.armor = 4 + t; o.kb = 0.6; o.name = name; o.color = col; o.glow = 300; return o;
  };
  var out = [], lead = null, first = function (list) { return list.length ? list[0] : null; };
  pd.putString('avrd_mid', ''); pd.putString('avrd_bid', ''); pd.putBoolean('avrd_dism', false); pd.putFloat('avrd_ghp', 0);
  pd.putLong('avrd_ab1', Date.now()); pd.putLong('avrd_ab2', Date.now());
  if (F.brute === 'ravager') {
    var mo = lo(0.7, 'Боевой разоритель', 'raid'); mo.kb = 0.8; mo.scale = 1.15; mo.armor = 6 + t;
    var mount = first(avsqSpawn(s, 'ravager', x, y, z, mo));
    lead = first(avsqSpawn(s, t <= 3 ? 'marauder' : 'inquisitor', x, y, z, lo(0.5, t <= 3 ? 'Атаман мародёров' : 'Атаман-инквизитор')));
    if (mount) { out.push(mount); pd.putString('avrd_mid', String(mount.uuid)); }
    if (lead && mount) s.runCommandSilent('ride ' + String(lead.uuid) + ' mount ' + String(mount.uuid));
  } else if (F.brute === 'chief') {
    var co = lo(1, 'Великий вождь'); co.scale = 1.7; co.kb = 0.8;
    var got = avsqSpawn(s, 'raptor', x, y, z, co);
    lead = first(got); got.slice(1).forEach(function (m) { out.push(m); });
  } else if (F.brute === 'giant') {
    var go = lo(1.1, 'Поднятый исполин'); go.scale = 1.1; go.kb = 1.0;
    lead = first(avsqSpawn(s, 'aptrgangr', x, y, z, go));
    var c = avrdCenter(s), a = Math.atan2(z - c[2], x - c[0]), bx = Math.round(x + Math.cos(a) * 5), bz = Math.round(z + Math.sin(a) * 5), by = avsqSurface(lvl, bx, bz);
    if (by == null) { bx = spot[0]; bz = spot[1]; by = y; }
    var bo = lo(0.3, 'Верховный заклинатель', 'raid'); bo.kb = 0.3;
    var b = first(avsqSpawn(s, 'evoker', bx + 0.5, by, bz + 0.5, bo));
    if (b) { out.push(b); pd.putString('avrd_bid', String(b.uuid)); }
  } else {
    var ho = lo(1, 'Матёрый хоглин'); ho.scale = 1.7; ho.kb = 1.0;
    lead = first(avsqSpawn(s, 'hoglin', x, y, z, ho));
  }
  if (lead) { out.unshift(lead); pd.putString('avrd_lid', String(lead.uuid)); }
  // a big brute steps over a whole block (the default 0.6 stopped the hoglin's charge at the first slope in the test)
  out.forEach(function (m) { try { var sc = m.getAttributeValue(AVSQ_Attr.SCALE); if (sc > 1.05) avsqMod(m, AVSQ_Attr.STEP_HEIGHT, 'brute_step', 1.1 - m.getAttributeBaseValue(AVSQ_Attr.STEP_HEIGHT), AVSQ_Op.ADD_VALUE); } catch (x) {} });
  return out;
}
function avrdSnd(s, snd, m, vol, pitch) {
  s.runCommandSilent('execute in minecraft:overworld run playsound ' + snd + ' hostile @a ' + m.getX().toFixed(1) + ' ' + m.getY().toFixed(1) + ' ' + m.getZ().toFixed(1) + ' ' + vol + ' ' + pitch);
}
function avrdPart(s, part, x, y, z, dx, dy, dz, sp, n) {
  s.runCommandSilent('execute in minecraft:overworld run particle ' + part + ' ' + x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + z.toFixed(2) + ' ' + dx + ' ' + dy + ' ' + dz + ' ' + sp + ' ' + n);
}
// a blow from a brute: damage with the brute as the attacker, then a push away from it (and up). Rhino cannot call
// Entity.setDeltaMovement(x, y, z) ("Can't find method", see avgustov_sable_guard.js), so KubeJS's setMotionX/Y/Z;
// hurtMarked sends the new motion to a player's client
function avrdHit(s, m, p, dmg, push, up) {
  s.runCommandSilent('damage ' + String(p.uuid) + ' ' + dmg + ' minecraft:mob_attack by ' + String(m.uuid));
  var dx = p.getX() - m.getX(), dz = p.getZ() - m.getZ(), d = Math.sqrt(dx * dx + dz * dz) || 1;
  try { p.setMotionX(dx / d * push); p.setMotionY(up); p.setMotionZ(dz / d * push); p.hurtMarked = true; } catch (x) {}
}
// a charge: the brute is driven along a line for a few ticks; each defender it touches on the way is hit once
function avrdCharge(s, m, defs, minR, maxR, farthest, dmg, text) {
  var c = defs.filter(function (p) { var d = m.distanceToSqr(p); return d > minR * minR && d < maxR * maxR; });
  if (!c.length) return false;
  c.sort(function (a, b) { return m.distanceToSqr(a) - m.distanceToSqr(b); });
  var p = farthest ? c[c.length - 1] : c[0], dx = p.getX() - m.getX(), dz = p.getZ() - m.getZ(), d = Math.sqrt(dx * dx + dz * dz) || 1;
  var dir = [dx / d, dz / d], ticks = Math.min(16, Math.round(d / 0.8) + 2), hit = {}, reach = 1.6 + m.getBbWidth() / 2;
  avrdSnd(s, 'minecraft:entity.ravager.roar', m, 3, 0.8);
  avrdBar1(s, avrdNames(defs), [{ text: text, color: 'red' }]);
  var step = function (k) {
    s.scheduleInTicks(1, function () {
      try {
        if (!m.isAlive() || k >= ticks) return;
        m.setMotionX(dir[0] * 0.85); m.setMotionZ(dir[1] * 0.85);
        try { if (m.horizontalCollision && m.onGround()) m.setMotionY(0.5); } catch (x) {} // hop a ledge
        if (k % 3 === 0) avrdPart(s, 'minecraft:cloud', m.getX(), m.getY() + 0.3, m.getZ(), 0.6, 0.1, 0.6, 0.02, 6);
        defs.forEach(function (q) {
          var id = String(q.uuid);
          if (hit[id] || !q.isAlive() || m.distanceToSqr(q) > reach * reach) return;
          hit[id] = true; avrdHit(s, m, q, dmg, 1.1, 0.5);
        });
        step(k + 1);
      } catch (err) {}
    });
  };
  step(0);
  return true;
}
// a stamp: everyone within r is hurt, thrown up and slowed
function avrdStamp(s, m, defs, r, dmg) {
  var near = defs.filter(function (p) { return m.distanceToSqr(p) < r * r; });
  if (!near.length) return false;
  avrdSnd(s, 'minecraft:entity.hoglin.attack', m, 3, 0.5); avrdSnd(s, 'minecraft:block.anvil.land', m, 2, 0.5);
  for (var i = 0; i < 12; i++) {
    var a = i * Math.PI / 6;
    avrdPart(s, 'minecraft:campfire_cosy_smoke', m.getX() + Math.cos(a) * 3, m.getY() + 0.2, m.getZ() + Math.sin(a) * 3, 0.3, 0.1, 0.3, 0.01, 2);
  }
  avrdPart(s, 'minecraft:explosion', m.getX(), m.getY() + 0.5, m.getZ(), 1.5, 0.2, 1.5, 0, 4);
  near.forEach(function (p) { avrdHit(s, m, p, dmg, 0.9, 0.7); avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 50, 1); });
  return true;
}
// the brute's step (every 2 s in the last wave)
function avrdBruteStep(s, mobs, defs) {
  var pd = avrdPd(s), F = avrdFac(s), t = pd.getInt('avrd_t'), now = Date.now(), byId = {};
  mobs.forEach(function (m) { byId[String(m.uuid)] = m; });
  var lead = byId[String(pd.getString('avrd_lid'))] || null, names = avrdNames(defs);
  var ready = function (k, ms) { if (now - pd.getLong(k) < ms) return false; pd.putLong(k, now); return true; };
  var tell = function (txt, color) { avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: txt, color: color || F.color }]); };
  if (F.brute === 'ravager') {
    var mount = byId[String(pd.getString('avrd_mid'))] || null;
    if (mount && lead && !lead.isPassenger() && lead.distanceToSqr(mount) < 9) s.runCommandSilent('ride ' + String(lead.uuid) + ' mount ' + String(mount.uuid));
    if (!mount && lead && !pd.getBoolean('avrd_dism') && String(pd.getString('avrd_mid')) !== '') {
      pd.putBoolean('avrd_dism', true);
      avsqEffect(lead, AVSQ_Effects.DAMAGE_BOOST, 12000, 0);
      tell('Боевой разоритель пал — атаман спешился и рвётся в бой!');
      if (!pd.getBoolean('avrd_trick1')) { pd.putBoolean('avrd_trick1', true); avrdTrick(s, lead, 1); }
    }
    if (mount && ready('avrd_ab1', 10000)) avrdCharge(s, mount, defs, 5, 18, false, 5 + t, '⚠ Боевой разоритель бросается тараном!');
  } else if (F.brute === 'chief') {
    if (lead && ready('avrd_ab1', 8000)) {
      var tg = defs.filter(function (p) { return lead.distanceToSqr(p) < 28 * 28; });
      tg.sort(function (a, b) { return lead.distanceToSqr(a) - lead.distanceToSqr(b); });
      tg = tg.slice(0, 1 + Math.floor(defs.length / 2));
      tg.forEach(function (p) {
        var sx = p.getX(), sy = p.getY(), sz = p.getZ();
        s.runCommandSilent('execute in minecraft:overworld run summon mowziesmobs:sunstrike ' + sx.toFixed(2) + ' ' + sy.toFixed(2) + ' ' + sz.toFixed(2));
        // Mowzie's strike lands 35 ticks after the glow; without a caster it only singes (4 and fire), so whoever is still
        // in the circle then takes the chief's blow on top (armour does not help)
        s.scheduleInTicks(36, function () {
          try {
            if (!lead.isAlive()) return;
            avrdDefenders(s).forEach(function (q) { if (Math.pow(q.getX() - sx, 2) + Math.pow(q.getZ() - sz, 2) < 2.6 && Math.abs(q.getY() - sy) < 2.5) s.runCommandSilent('damage ' + String(q.uuid) + ' ' + (3 + Math.floor(t / 2)) + ' minecraft:magic by ' + String(lead.uuid)); });
          } catch (err) {}
        });
      });
      if (tg.length) { avrdSnd(s, 'minecraft:entity.blaze.shoot', lead, 2, 0.6); avrdBar1(s, names, [{ text: '☀ Великий вождь зовёт солнце — уходите из светлого круга!', color: 'gold' }]); }
    }
  } else if (F.brute === 'giant') {
    var bid = String(pd.getString('avrd_bid')), b = byId[bid] || null;
    if (lead) {
      // the raised dead do not heal: Cataclysm's nature heal gave the giant back a sixth of its health in 3 s (test 13.12)
      var gh = pd.getFloat('avrd_ghp'), hp = lead.getHealth();
      if (gh > 0 && hp > gh + 0.5) lead.setHealth(gh); else pd.putFloat('avrd_ghp', hp);
    }
    if (lead && b) {
      avsqEffect(lead, AVSQ_Effects.DAMAGE_RESISTANCE, 60, 3);
      var lx = lead.getX(), ly = lead.getY() + 1.6, lz = lead.getZ(), bx = b.getX(), by = b.getY() + 1.2, bz = b.getZ();
      for (var i = 1; i < 10; i++) avrdPart(s, 'minecraft:soul_fire_flame', bx + (lx - bx) * i / 10, by + (ly - by) * i / 10, bz + (lz - bz) * i / 10, 0.05, 0.05, 0.05, 0, 1);
      var close = defs.filter(function (p) { return b.distanceToSqr(p) < 25; });
      if (close.length && ready('avrd_ab2', 9000)) {
        var lvl = s.overworld(), away = Math.atan2(lz - close[0].getZ(), lx - close[0].getX());
        for (var k = 0; k < 8; k++) {
          var a = away + (Math.random() - 0.5) * 1.6, r = 7 + Math.random() * 4, nx = Math.round(lx + Math.cos(a) * r), nz = Math.round(lz + Math.sin(a) * r), ny = avsqSurface(lvl, nx, nz);
          if (ny == null) continue;
          avrdPart(s, 'minecraft:reverse_portal', bx, by, bz, 0.4, 0.8, 0.4, 0.05, 30);
          b.teleportTo(nx + 0.5, ny, nz + 0.5); avsqEffect(b, AVSQ_Effects.DAMAGE_RESISTANCE, 60, 1);
          avrdBar1(s, names, [{ text: '✦ Верховный заклинатель ускользает — догоните его!', color: 'light_purple' }]);
          break;
        }
      } else if (b.distanceToSqr(lead) > 12 * 12) avrdWalk(b, [Math.floor(lx), Math.floor(lead.getY()), Math.floor(lz)], 1.1);
      var bt = avrdNearest(b, defs, 24); if (bt != null) avrdAttack(b, bt);
    } else if (lead && !b && bid !== '' && !pd.getBoolean('avrd_dism')) {
      pd.putBoolean('avrd_dism', true);
      lead.removeEffect(AVSQ_Effects.DAMAGE_RESISTANCE); avsqEffect(lead, AVSQ_Effects.DAMAGE_BOOST, 12000, 0);
      avrdPart(s, 'minecraft:sculk_soul', lead.getX(), lead.getY() + 1.5, lead.getZ(), 1, 1, 1, 0.05, 40);
      tell('Верховный заклинатель пал — чары рассеялись, исполин уязвим! Но в ярости бьёт сильнее.');
    }
  } else if (F.brute === 'hoglin' && lead) {
    if (ready('avrd_ab1', 9000)) avrdStamp(s, lead, defs, 7, 3 + Math.floor(t / 2));
    if (ready('avrd_ab2', 13000)) avrdCharge(s, lead, defs, 5, 22, true, 5 + t, '⚠ Матёрый хоглин берёт разбег!');
  }
}

function avrdTrick(s, leader, which) {
  var F = avrdFac(s), defs = avrdDefenders(s), names = avrdNames(defs), k = which === 2 ? F.trick2 : F.trick1;
  var lx = Math.round(leader.getX()), lz = Math.round(leader.getZ()), say = '';
  var near = function (r) { return avsqOwned(s, avrdOwner(s), leader.getX(), leader.getY(), leader.getZ(), r); };
  var close = function (r) { return defs.filter(function (p) { return leader.distanceToSqr(p) < r * r; }); };
  var fx = function (part, n, spread) { s.runCommandSilent('execute in minecraft:overworld run particle ' + part + ' ' + leader.getX().toFixed(1) + ' ' + (leader.getY() + 1).toFixed(1) + ' ' + leader.getZ().toFixed(1) + ' ' + spread + ' 1 ' + spread + ' 0.05 ' + n + ' force'); };
  if (k === 'horn') {
    avsqSpawnGroup(s, [['pillager', 2], ['vindicator', 1]], lx + 3, lz + 3, avrdUnitOpts(s, 'raid'));
    avrdSound(s, names, 'raid'); say = ' трубит в рог — к нему идёт подмога!';
  } else if (k === 'smoke') {
    close(10).forEach(function (p) { avsqEffect(p, AVSQ_Effects.BLINDNESS, 80, 0); avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 60, 1); });
    avsqEffect(leader, AVSQ_Effects.MOVEMENT_SPEED, 100, 1);
    near(16).forEach(function (r) { avsqEffect(r, AVSQ_Effects.REGENERATION, 100, 0); });
    fx('minecraft:campfire_cosy_smoke', 60, 3); say = ' бросает дымовую шашку!';
  } else if (k === 'warcry') {
    near(32).forEach(function (r) { avsqEffect(r, AVSQ_Effects.DAMAGE_BOOST, 400, 0); avsqEffect(r, AVSQ_Effects.DAMAGE_RESISTANCE, 200, 0); }); // no speed: umvuthana are fast already
    avsqEffect(leader, AVSQ_Effects.REGENERATION, 100, 1);
    avrdSound(s, names, 'goat'); say = ' издаёт боевой клич: племя сильнее и крепче!';
  } else if (k === 'sunburst') {
    near(16).forEach(function (r) { avsqEffect(r, AVSQ_Effects.HEAL, 1, 1); avsqEffect(r, AVSQ_Effects.REGENERATION, 160, 0); });
    close(6).forEach(function (p) { p.setRemainingFireTicks(80); });
    avsqSpawnGroup(s, [['crane', 2]], lx + 2, lz + 2, avrdUnitOpts(s, 'raid'));
    fx('minecraft:flame', 80, 4); say = ' вскидывает солнечный посох: вспышка лечит племя, жжёт врагов рядом, и на зов приходят шаманы!';
  } else if (k === 'quake') {
    // the giant strikes the ground: evoker fangs around each defender within 24 blocks (no owner: they bite whoever
    // stands there, blocks are not hurt)
    close(24).forEach(function (p) {
      for (var j = 0; j < 6; j++) {
        var fa = j * Math.PI / 3, fx2 = (p.x + Math.cos(fa) * 1.6).toFixed(2), fz2 = (p.z + Math.sin(fa) * 1.6).toFixed(2);
        s.runCommandSilent('execute in minecraft:overworld run summon minecraft:evoker_fangs ' + fx2 + ' ' + p.y.toFixed(2) + ' ' + fz2 + ' {Warmup:' + (6 + j * 2) + '}');
      }
      avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 40, 1);
    });
    fx('minecraft:soul', 50, 3); say = ' бьёт оземь — из-под земли рвутся клыки, не стойте на месте!';
  } else if (k === 'grave') {
    var gn = 2 + Math.max(1, defs.length);
    avsqSpawnGroup(s, [['surrendered', gn]], lx + 2, lz - 2, avrdUnitOpts(s, 'raid'));
    close(12).forEach(function (p) { avsqEffect(p, AVSQ_Effects.MOVEMENT_SLOWDOWN, 120, 1); avsqEffect(p, AVSQ_Effects.WEAKNESS, 120, 0); });
    fx('minecraft:sculk_soul', 60, 4); say = ' зовёт павших: из земли встают призраки, и могильный холод сковывает тех, кто рядом!';
  } else if (k === 'rage') {
    avsqEffect(leader, AVSQ_Effects.DAMAGE_BOOST, 400, 1); avsqEffect(leader, AVSQ_Effects.DAMAGE_RESISTANCE, 400, 0);
    near(24).forEach(function (r) { if (r !== leader) avsqEffect(r, AVSQ_Effects.DAMAGE_BOOST, 300, 0); });
    avrdSound(s, names, 'goat'); say = ' впадает в ярость: бьёт вдвое сильнее и крепче держит удар!';
  } else if (k === 'stampede') {
    avsqSpawnGroup(s, [['hoglin', 2]], lx + 3, lz - 3, avrdUnitOpts(s, 'raid'));
    near(32).forEach(function (r) { if (r !== leader && String(r.getType().toString()).indexOf('hoglin') >= 0) avsqEffect(r, AVSQ_Effects.DAMAGE_BOOST, 300, 0); });
    avrdSound(s, names, 'goat'); say = ' зовёт стадо: хоглины несутся в атаку!';
  }
  avrdTell(s, names, [{ text: '⚔ ', color: 'dark_red' }, { text: leader.getCustomName() ? leader.getCustomName().getString() : 'Предводитель', color: F.color }, { text: say, color: 'gray' }]);
  console.info('[raids] leader trick ' + which + ': ' + k);
}

// a thief: walks to the centre, grabs the loot and runs back the way it came; it never stops to pick a fight (its own
// goals may still swing at a player in its way)
function avrdThief(s, m, c, R) {
  var mp = m.persistentData, pd = avrdPd(s), now = Date.now(), ang = mp.getInt('avrdAng') / 1000;
  try { m.setTarget(null); m.getBrain().eraseMemory(AVRD_MEM.ATTACK_TARGET); } catch (x) {}
  if (!mp.getBoolean('avrdLoot')) {
    if (avsqDist2(m, c[0] + 0.5, c[1], c[2] + 0.5) > 5 * 5) { avrdWalk(m, c, 1.15); return; }
    mp.putBoolean('avrdLoot', true); mp.putLong('avrdLootAt', now);
    pd.putInt('avrd_stolen', pd.getInt('avrd_stolen') + 1);
    s.runCommandSilent('item replace entity ' + String(m.uuid) + ' armor.head with minecraft:barrel');
    try { m.setDropChance(AVSQ_Slot.HEAD, 0); } catch (x) {}
    avsqEffect(m, AVSQ_Effects.GLOWING, 2400, 0); avsqEffect(m, AVSQ_Effects.MOVEMENT_SPEED, 2400, 1);
    avrdTell(s, avrdNames(avrdDefenders(s)), [{ text: '⚔ ', color: 'dark_red' }, { text: 'Грабитель утащил добычу из центра базы!', color: 'yellow' },
      { text: ' Он бежит ' + AVRD_TO[avrdSide(ang)] + ' — догоните, пока не скрылся (90 с).', color: 'gray' }]);
    console.info('[raids] a thief grabbed the loot');
    return;
  }
  var d2 = Math.pow(m.getX() - c[0], 2) + Math.pow(m.getZ() - c[2], 2);
  if (d2 > Math.pow(R + 28, 2) || now - mp.getLong('avrdLootAt') > AVRD_THIEF_MS) {
    m.discard();
    avrdTell(s, avrdNames(avrdDefenders(s)), [{ text: '⚔ ', color: 'dark_red' }, { text: 'Грабитель скрылся с добычей. Оценка за набег будет ниже.', color: 'gray' }]);
    console.info('[raids] a thief got away');
    return;
  }
  var ax = Math.round(c[0] + Math.cos(ang) * (R + 40)), az = Math.round(c[2] + Math.sin(ang) * (R + 40));
  avrdWalk(m, [ax, avsqSurface(s.overworld(), ax, az) || c[1], az], 1.2);
}
// raiders: march on the centre and go for the nearest player within 40 blocks; camp guards hold the camp; thieves steal
function avrdDirect(s, mobs, defs, c, camp) {
  var R = avrdSpawnR(s), bid = String(avrdPd(s).getString('avrd_bid')), avid = String(avrdPd(s).getString('avrd_avid'));
  mobs.forEach(function (m) {
    try {
      var mp = m.persistentData;
      if (bid && String(m.uuid) === bid) return;
      if (avid && String(m.uuid) === avid && avrdQuarry(m, avbsId(m), defs) != null) return; // avrdAvengerStep drives it
      if (mp.getBoolean('avrdThief')) { avrdThief(s, m, c, R); return; }
      var tg = m.getTarget(), best;
      if (mp.getBoolean('avrdCamp') && camp) {
        if (tg != null && tg.isAlive() && avsqDist2(tg, camp[0] + 0.5, camp[1], camp[2] + 0.5) < 32 * 32) return;
        best = avrdNearest(m, defs, 28);
        if (best != null && avsqDist2(best, camp[0] + 0.5, camp[1], camp[2] + 0.5) < 28 * 28) { avrdAttack(m, best); return; }
        if (avsqDist2(m, camp[0] + 0.5, camp[1] - 3, camp[2] + 0.5) > 6 * 6) avrdWalk(m, [camp[0], camp[1] - 3, camp[2]]);
        return;
      }
      if (tg != null && tg.isAlive()) return;
      best = avrdNearest(m, defs, 40);
      if (best != null) { avrdAttack(m, best); return; }
      if (avsqDist2(m, c[0] + 0.5, c[1], c[2] + 0.5) > 10 * 10) avrdWalk(m, c);
    } catch (err) {}
  });
}
// the elite's aura (every 4 s): an effect for the raiders within 8 blocks of it, with a puff of particles
function avrdAura(s, mobs) {
  var pd = avrdPd(s), eid = String(pd.getString('avrd_eid')); if (!eid || Math.floor(s.tickCount / 40) % 2 !== 0) return;
  var el = null; mobs.forEach(function (m) { if (String(m.uuid) === eid) el = m; });
  if (el == null) return;
  var F = avrdFac(s), eff = AVSQ_Effects[AVRD_AURA[F.elite.aura]];
  mobs.forEach(function (r) { if (r !== el && r.distanceToSqr(el) < 64) avsqEffect(r, eff, 100, 0); });
  s.runCommandSilent('execute in minecraft:overworld run particle minecraft:enchanted_hit ' + el.getX().toFixed(1) + ' ' + (el.getY() + 1).toFixed(1) + ' ' + el.getZ().toFixed(1) + ' 3 0.5 3 0 25');
}

// one step of a running raid (every 2 s)
function avrdStep(s) {
  var pd = avrdPd(s), now = Date.now(), phase = String(pd.getString('avrd_phase')), c = avrdCenter(s);
  var F = avrdFac(s), plan = avrdPlan(s);
  if (!F) { avrdEnd(s, false, 'ошибка состояния', false); return; }
  var defs = avrdDefenders(s), warnMs = AVRD_DEBUG ? 4000 : (plan === 'siege' ? AVRD_WARN_MS + 15000 : AVRD_WARN_MS), waveMs = AVRD_DEBUG ? 10000 : AVRD_WAVE_MS;
  if (!AVRD_DEBUG) {
    if (defs.length === 0) {
      if (pd.getLong('avrd_away') === 0) pd.putLong('avrd_away', now);
      else if (now - pd.getLong('avrd_away') > AVRD_AWAY_MS) { avrdEnd(s, false, 'Оборону никто не держал.'); return; }
    } else pd.putLong('avrd_away', 0);
    if (now - pd.getLong('avrd_start') > AVRD_MAX_MS) { avrdEnd(s, false, 'Набег затянулся, отряд отступил с наступлением сумерек.'); return; }
  }
  var stars = avrdStarText(Math.max(1, pd.getInt('avrd_stars'))), camp = avrdCamp(s), banner = plan === 'siege' && camp != null && !pd.getBoolean('avrd_bdown');
  if (banner && !avrdBannerStands(s, camp)) { avrdBannerDown(s, null); banner = false; }
  if (banner && !pd.getBoolean('avrd_cguards')) { pd.putBoolean('avrd_cguards', true); avrdCampGuards(s, camp); }
  var mobs = avsqOwned(s, avrdOwner(s), c[0], c[1], c[2], 192), alive = mobs.length;
  avrdDirect(s, mobs, defs, c, camp);
  avrdAura(s, mobs);
  try { avrdAvengerStep(s, mobs, defs); } catch (err) { avdgOops('avenger', err); }
  var tail = (plan === 'siege' ? (banner ? ' · знамя стоит' : ' · знамя пало') : '') + (plan === 'thieves' ? ' · унесено ' + pd.getInt('avrd_stolen') : '');
  if (phase === 'warn') {
    var left = Math.max(0, Math.ceil((warnMs - (now - pd.getLong('avrd_at'))) / 1000));
    avrdBar(s, defs, { text: 'Набег ' + stars + ': ' + F.name + ' — через ' + left + ' с' + tail, color: F.color }, 'yellow', left, Math.round(warnMs / 1000));
    if (left <= 0) { pd.putString('avrd_phase', 'wave'); avrdSpawnWave(s, 1); }
    return;
  }
  var w = pd.getInt('avrd_wave'), tot = Math.max(1, pd.getInt('avrd_wtot'));
  if (w === 3) { try { avrdBruteStep(s, mobs, defs); } catch (err) { console.warn('[raids] brute: ' + err); } }
  // the leader's tricks
  var lid = String(pd.getString('avrd_lid'));
  if (w === 3 && lid) mobs.forEach(function (m) {
    if (String(m.uuid) !== lid) return;
    var f = m.getHealth() / m.getMaxHealth();
    try {
      if (!pd.getBoolean('avrd_trick1') && f <= 2 / 3) { pd.putBoolean('avrd_trick1', true); avrdTrick(s, m, 1); }
      else if (pd.getBoolean('avrd_trick1') && !pd.getBoolean('avrd_trick2') && f <= 1 / 3) { pd.putBoolean('avrd_trick2', true); avrdTrick(s, m, 2); }
    } catch (err) { console.warn('[raids] trick: ' + err); }
  });
  // the siege camp sends two raiders every 40 s while its banner stands (capped)
  if (banner && now - pd.getLong('avrd_reinf') > (AVRD_DEBUG ? 8000 : AVRD_REINF_MS)) {
    pd.putLong('avrd_reinf', now);
    var cap = 8 + 4 * (Math.max(1, pd.getInt('avrd_n')) - 1) + 2 * (Math.max(1, pd.getInt('avrd_stars')) - 1);
    if (alive < cap) {
      var unit = F.waves(pd.getInt('avrd_t'), pd.getInt('avrd_var'))[0][0][0], ra = Math.atan2(c[2] - camp[2], c[0] - camp[0]);
      var got = avsqSpawnGroup(s, [[unit, 2]], Math.round(camp[0] + Math.cos(ra) * 4), Math.round(camp[2] + Math.sin(ra) * 4), avrdUnitOpts(s, 'raid'));
      if (got.length) { alive += got.length; avrdBar1(s, avrdNames(defs), [{ text: '⚔ Из лагеря подошла подмога (' + got.length + '). Сорвите знамя!', color: 'yellow' }]); console.info('[raids] camp reinforcement ' + got.length); }
    }
  }
  if (w === 3 && alive > 0 && alive <= 3 && now - pd.getLong('avrd_glow') > 10000) {
    pd.putLong('avrd_glow', now); mobs.forEach(function (m) { avsqEffect(m, AVSQ_Effects.GLOWING, 240, 0); });
  }
  avrdBar(s, defs, { text: 'Набег ' + stars + ': ' + F.name + ' — ' + AVRD_WAVE_NAMES[w] + ' (осталось ' + alive + ')' + tail, color: F.color }, w === 3 ? 'red' : 'yellow', alive, Math.max(tot, alive));
  if (w < 3 && (alive <= Math.max(1, Math.floor(tot / 4)) || now - pd.getLong('avrd_at') > waveMs)) { avrdSpawnWave(s, w + 1); return; }
  if (w === 3 && alive === 0 && !banner && now - pd.getLong('avrd_at') > 3000) avrdEnd(s, true, '');
}

// schedule: every 30 s, per team with a member online
function avrdSchedule(s) {
  var pd = avrdPd(s), teams = {};
  avrdCampCleanup(s);
  s.players.forEach(function (p) {
    try {
      var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p);
      if (!t.isPresent()) return;
      var id = String(t.get().getId()); if (!teams[id]) teams[id] = { team: t.get(), on: [] };
      teams[id].on.push(p);
    } catch (err) {}
  });
  for (var id in teams) {
    var accK = 'avrd_acc_' + id, needK = 'avrd_need_' + id;
    if (!pd.contains(needK)) { pd.putLong(needK, avrdRand(AVRD_FIRST)); pd.putLong(accK, 0); }
    if (!avrdActive(s)) pd.putLong(accK, pd.getLong(accK) + 30000);
    if (avrdActive(s) || AVRD_OFFER || pd.getLong(accK) < pd.getLong(needK)) continue;
    var base = avrdBase(id); if (base == null) continue;
    var t = avsqTeamTier(AVRD_UUID.fromString(id)); if (t < 1) continue;
    if (avrdBloodMoon(s)) continue;
    var home = teams[id].on.filter(function (p) { return String(p.level.dimension) === 'minecraft:overworld' && Math.pow(p.x - base.x, 2) + Math.pow(p.z - base.z, 2) < AVRD_HOME * AVRD_HOME; });
    if (!home.length) continue;
    avrdOffer(s, { team: id, tname: avrdTeamName(teams[id].team), center: [base.x, base.z], rad: base.rad, t: t });
    return;
  }
}

ServerEvents.loaded(function (e) {
  try {
    var s = e.server, pd = avrdPd(s);
    if (avrdActive(s)) {
      var team = String(pd.getString('avrd_team')), needK = 'avrd_need_' + team;
      console.info('[raids] a raid was running at shutdown: ended without reward, next one in 20 online minutes');
      if (pd.contains(needK)) pd.putLong('avrd_acc_' + team, Math.max(0, pd.getLong(needK) - 20 * 60000));
      // its camp is taken back once the chunk is loaded
      var cb = String(pd.getString('avrd_campb')), q = String(pd.getString('avrd_camprm'));
      if (cb) pd.putString('avrd_camprm', q ? q + ';' + cb : cb);
      pd.putString('avrd_campb', ''); pd.putString('avrd_camp', '');
      pd.putString('avrd_id', '');
    }
    s.runCommandSilent('bossbar remove ' + AVRD_BAR);
  } catch (err) { console.error('[raids] load: ' + err); }
});
ServerEvents.tick(function (e) {
  var s = e.server;
  if (s.tickCount % 40 !== 13) return;
  try {
    if (avrdActive(s)) { avrdStep(s); return; }
    if (AVRD_OFFER) avrdOfferStep(s);
    if (s.tickCount % 600 === 253 && s.players.size() > 0) avrdSchedule(s);
  } catch (err) { console.error('[raids] tick: ' + err); }
});

// the alarm bell: every raider within 80 blocks glows for 15 s (cooldown 20 s)
BlockEvents.rightClicked(function (e) {
  try {
    if (String(e.block.id) !== 'minecraft:bell' || !e.player || String(e.hand) !== 'MAIN_HAND') return;
    var s = e.player.server; if (!avrdActive(s)) return;
    var pd = avrdPd(s), c = avrdCenter(s), b = e.block;
    if (String(b.level.dimension) !== 'minecraft:overworld' || Math.pow(b.x - c[0], 2) + Math.pow(b.z - c[2], 2) > AVRD_FIGHT * AVRD_FIGHT) return;
    if (Date.now() - pd.getLong('avrd_bell') < 20000) return;
    pd.putLong('avrd_bell', Date.now());
    var n = 0; avsqOwned(s, avrdOwner(s), b.x, b.y, b.z, 80).forEach(function (m) { avsqEffect(m, AVSQ_Effects.GLOWING, 300, 0); n++; });
    avrdTell(s, avrdNames(avrdDefenders(s)), [{ text: '🔔 Набат! ', color: 'gold', bold: true }, { text: e.player.username + ' бьёт в колокол: враги в округе (' + n + ') видны сквозь стены 15 секунд.', color: 'gray' }]);
  } catch (err) { console.warn('[raids] bell: ' + err); }
});
// the camp: breaking the banner (or its pole) brings it down; camp blocks give no drops
BlockEvents.broken(function (e) {
  var stop = false;
  try {
    var b = e.block; if (!e.player || String(b.level.dimension) !== 'minecraft:overworld') return;
    var s = e.player.server; if (!avrdActive(s) || avrdPlan(s) !== 'siege') return;
    var hit = avrdIsCampBlock(s, b.x, b.y, b.z); if (!hit) return;
    var camp = avrdCamp(s), run = function (c) { s.runCommandSilent('execute in minecraft:overworld run ' + c); };
    if (camp && b.x === camp[0] && b.z === camp[2] && b.y <= camp[1] && b.y >= camp[1] - 3) {
      if (avrdBannerStands(s, camp)) run('setblock ' + camp[0] + ' ' + camp[1] + ' ' + camp[2] + ' minecraft:air');
      avrdBannerDown(s, e.player.username);
    }
    run('setblock ' + b.x + ' ' + b.y + ' ' + b.z + ' minecraft:air');
    stop = true;
  } catch (err) { console.warn('[raids] camp break: ' + err); }
  if (stop) e.cancel();
});

function avrdDebugStart(s, f, tier, x, z, plan, renown) {
  if (avrdActive(s) || !AVRD_FACTIONS[f]) return 0;
  avrdStart(s, { team: 'debug', tname: 'debug', center: [x, z], t: tier, fac: f, plan: plan, renown: renown, debug: true });
  return 1;
}
function avrdHere(ctx, fac, tier, plan) {
  var p = ctx.source.getPlayerOrException(), s = p.server;
  if (avrdActive(s) || !AVRD_FACTIONS[fac]) { ctx.source.sendSystemMessage(Text.of(avrdActive(s) ? 'Набег уже идёт.' : 'Фракции: ' + Object.keys(AVRD_FACTIONS).join(', '))); return 0; }
  if (plan && !AVRD_PLANS[plan]) { ctx.source.sendSystemMessage(Text.of('Замыслы: ' + Object.keys(AVRD_PLANS).join(', '))); return 0; }
  var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p), id = t.isPresent() ? String(t.get().getId()) : 'none';
  avrdStart(s, { team: id, tname: t.isPresent() ? avrdTeamName(t.get()) : '', center: [Math.round(p.x), Math.round(p.z)], t: tier >= 0 ? tier : Math.max(1, t.isPresent() ? avsqTeamTier(t.get().getId()) : 1), fac: fac, plan: plan });
  return 1;
}
ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments;
  var teamOf = function (p) { var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p); return t.isPresent() ? t.get() : null; };
  var reply = function (ctx, msg) { ctx.source.sendSystemMessage(Text.of(msg)); };
  var S = function (ctx, k) { return String(Arg.STRING.getResult(ctx, k)); };
  var I = function (ctx, k) { return Arg.INTEGER.getResult(ctx, k); };
  var startFor = function (ctx, fac, plan, offer) {
    var p = ctx.source.getPlayerOrException(), s = p.server, team = teamOf(p);
    if (avrdActive(s)) { reply(ctx, 'Набег уже идёт.'); return 0; }
    if (!team) { reply(ctx, 'Нет команды.'); return 0; }
    if (fac && !AVRD_FACTIONS[fac]) { reply(ctx, 'Фракции: ' + Object.keys(AVRD_FACTIONS).join(', ')); return 0; }
    if (plan && !AVRD_PLANS[plan]) { reply(ctx, 'Замыслы: ' + Object.keys(AVRD_PLANS).join(', ')); return 0; }
    var id = String(team.getId()), base = avrdBase(id);
    var center = base ? [base.x, base.z] : [Math.round(p.x), Math.round(p.z)];
    (offer ? avrdOffer : avrdStart)(s, { team: id, tname: avrdTeamName(team), center: center, rad: base ? base.rad : 0, t: Math.max(1, avsqTeamTier(team.getId())), fac: fac, plan: plan });
    return 1;
  };
  var dbg = function (ctx, plan, renown) { return avrdDebugStart(ctx.source.getServer(), S(ctx, 'faction'), I(ctx, 'tier'), I(ctx, 'x'), I(ctx, 'z'), plan, renown); };
  // the answer to an offer: everyone may use it, avrdAnswer checks the clan
  var answer = function (what) { return function (ctx) { var p = ctx.source.getPlayerOrException(); return avrdAnswer(p.server, p, what); }; };
  e.register(C.literal('nabeg').executes(answer('show')).then(C.literal('da').executes(answer('da'))).then(C.literal('net').executes(answer('net'))));
  e.register(C.literal('avraid').requires(function (src) { return src.hasPermission(2); })
    .then(C.literal('status').executes(function (ctx) {
      var s = ctx.source.getServer(), pd = avrdPd(s), seenTeams = {};
      if (avrdActive(s)) reply(ctx, 'Идёт набег: ' + pd.getString('avrd_fac') + ' (' + avrdPlan(s) + '), волна ' + pd.getInt('avrd_wave') + ', ярус ' + pd.getInt('avrd_t') + ', угроза ' + pd.getInt('avrd_stars') + ', центр ' + avrdCenter(s).join(' ') + ', унесено ' + pd.getInt('avrd_stolen'));
      if (AVRD_OFFER) reply(ctx, 'Вызов ждёт ответа: ' + AVRD_OFFER.fac + ' (' + AVRD_OFFER.plan + '), ещё ' + Math.max(0, Math.round((AVRD_OFFER.until - Date.now()) / 1000)) + ' с, отказались: ' + (Object.keys(AVRD_OFFER.no).join(', ') || 'никто'));
      s.players.forEach(function (p) {
        var t = teamOf(p); if (!t) return; var id = String(t.getId()); if (seenTeams[id]) return; seenTeams[id] = true;
        var b = avrdBase(id), acc = pd.getLong('avrd_acc_' + id), need = pd.getLong('avrd_need_' + id), ren = pd.getInt('avrd_renown_' + id);
        reply(ctx, avrdTeamName(t) + ': база ' + (b ? b.x + ' ' + b.z + ' (' + b.chunks + ' чанков, радиус ' + b.rad + ')' : 'нет (нужно ' + AVRD_MIN_CHUNKS + '+ соседних чанков)') +
          ', ярус ' + avsqTeamTier(t.getId()) + ', слава ' + ren + ' (угроза ' + avrdStarText(avrdStars(ren)) + '), до набега ' + Math.max(0, Math.round((need - acc) / 60000)) + ' мин онлайна' +
          (String(pd.getString('avrd_rev_' + id)) ? ', реванш: ' + pd.getString('avrd_rev_' + id) : '') + ', видели: ' + pd.getString('avrd_seen_' + id));
      });
      return 1;
    }))
    .then(C.literal('offer').executes(function (ctx) { return startFor(ctx, null, null, true); })
      .then(C.argument('faction', Arg.STRING.create(e)).executes(function (ctx) { return startFor(ctx, S(ctx, 'faction'), null, true); })
        .then(C.argument('plan', Arg.STRING.create(e)).executes(function (ctx) { return startFor(ctx, S(ctx, 'faction'), S(ctx, 'plan'), true); }))))
    .then(C.literal('start').executes(function (ctx) { return startFor(ctx, null, null); })
      .then(C.argument('faction', Arg.STRING.create(e)).executes(function (ctx) { return startFor(ctx, S(ctx, 'faction'), null); })
        .then(C.argument('plan', Arg.STRING.create(e)).executes(function (ctx) { return startFor(ctx, S(ctx, 'faction'), S(ctx, 'plan')); }))))
    .then(C.literal('here').then(C.argument('faction', Arg.STRING.create(e)).executes(function (ctx) { return avrdHere(ctx, S(ctx, 'faction'), -1, null); })
      .then(C.argument('tier', Arg.INTEGER.create(e)).executes(function (ctx) { return avrdHere(ctx, S(ctx, 'faction'), I(ctx, 'tier'), null); })
        .then(C.argument('plan', Arg.STRING.create(e)).executes(function (ctx) { return avrdHere(ctx, S(ctx, 'faction'), I(ctx, 'tier'), S(ctx, 'plan')); })))))
    .then(C.literal('debug').then(C.argument('faction', Arg.STRING.create(e)).then(C.argument('tier', Arg.INTEGER.create(e))
      .then(C.argument('x', Arg.INTEGER.create(e)).then(C.argument('z', Arg.INTEGER.create(e)).executes(function (ctx) { return dbg(ctx, null, 0); })
        .then(C.argument('plan', Arg.STRING.create(e)).executes(function (ctx) { return dbg(ctx, S(ctx, 'plan'), 0); })
          .then(C.argument('renown', Arg.INTEGER.create(e)).executes(function (ctx) { return dbg(ctx, S(ctx, 'plan'), I(ctx, 'renown')); }))))))))
    .then(C.literal('avenger').then(C.argument('who', Arg.GREEDY_STRING.create(e)).executes(function (ctx) {
      var id = String(Arg.GREEDY_STRING.getResult(ctx, 'who'));
      if (id !== 'any' && id !== 'no' && !AVBS[id]) { reply(ctx, 'any — любой по силам, no — никого, или id босса.'); return 0; }
      AVRD_AV_NEXT = id; reply(ctx, 'Мститель следующего набега: ' + id + '.'); return 1;
    })))
    .then(C.literal('stop').executes(function (ctx) { avrdEnd(ctx.source.getServer(), false, 'Набег остановлен.', false); return 1; }))
    .then(C.literal('renown').then(C.argument('n', Arg.INTEGER.create(e)).executes(function (ctx) {
      var p = ctx.source.getPlayerOrException(), t = teamOf(p); if (!t) return 0;
      var n = Math.max(0, I(ctx, 'n'));
      avrdPd(p.server).putInt('avrd_renown_' + String(t.getId()), n);
      reply(ctx, 'Слава клана: ' + n + ' (угроза ' + avrdStarText(avrdStars(n)) + ').');
      return 1;
    })))
    .then(C.literal('next').then(C.argument('minutes', Arg.INTEGER.create(e)).executes(function (ctx) {
      var p = ctx.source.getPlayerOrException(), s = p.server, t = teamOf(p); if (!t) return 0;
      var id = String(t.getId()), pd = avrdPd(s);
      pd.putLong('avrd_need_' + id, pd.getLong('avrd_acc_' + id) + I(ctx, 'minutes') * 60000);
      reply(ctx, 'Следующий вызов через ' + I(ctx, 'minutes') + ' мин онлайна (когда кто-то будет дома).');
      return 1;
    }))));
});
