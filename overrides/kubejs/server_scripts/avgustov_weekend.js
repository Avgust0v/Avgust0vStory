// ignored: true
// 1.7.0 (16.12.2026): заменён модом avgustov_threat (event/Weekend.java). На живом сервере 1.6.1 его нет, файл оставлен как запасной путь до выпуска.
// Вернуть скрипту работу: убрать первую строку, мод тогда сам отойдёт (core/Sys.java). Скрипт берёт имена из avgustov_elites.js и avgustov_mob_zones.js: вернуть надо и их.
// AvgustovStory 1.6.2 (16.12.2026; PLAN_2026-12-16_challenge.md, stage 1): «Выходные артели» — one shared event every
// weekend, Friday 18:00 to Sunday 24:00 Moscow time. The idea is Arcania's (a new event every Friday); here six events
// take turns by the week number, each with a bonus for everybody and one goal for the whole server.
// - hunt    «Большая охота»: twice as many marked mobs and twice the spurs from them; goal: marked mobs.
// - caravan «Небесный караван»: the Predecessors' parcels come twice as often; goal: opened parcels.
// - fishing «Большой клёв»: Luck II for everybody; goal: caught fish (the vanilla statistic).
// - road    «Дальняя дорога»: the travel log pays double; goal: kilometres.
// - guard   «Дни стражей»: the reward of a Fierce or Ancient face is given twice; goal: points for bosses (tier/2 for a
//           normal one, tier x face for a face).
// - mine    «Золотая жила»: Haste I below y 40; goal: ores broken without Silk Touch.
// Goal = the event's share x the number of different players seen this weekend (at least 2). When it is reached,
// everyone who gave at least a tenth of one share gets avgustov:weekend/era<t> (tools/challenge_loot.js; t = the era of
// their guild) and the advancement avgustov:weekend/done; the one who gave the most gets 2 tokens more. Whoever is offline
// gets it at the next login.
// - /sobytie shows the event, the progress and the own share. Op level 2: /avweek status | start <key> | stop | add <n>.
// State: server persistentData avwe {week, key, total, done, give_<uuid>, name_<uuid>, seen_<uuid>}, avwe_owe_<uuid>.
const AVWE = {
  hunt: { name: 'Большая охота', color: 'red', share: 12, unit: 'меченых', rule: 'меченых врагов вдвое больше, шпор с них тоже', goal: 'одолеть меченых' },
  caravan: { name: 'Небесный караван', color: 'gold', share: 1, unit: 'посылок', rule: 'посылки Предтеч прилетают вдвое чаще', goal: 'вскрыть посылки Предтеч' },
  fishing: { name: 'Большой клёв', color: 'aqua', share: 30, unit: 'рыб', rule: 'всем удача II на рыбалке', goal: 'наловить рыбы' },
  road: { name: 'Дальняя дорога', color: 'yellow', share: 15, unit: 'км', rule: 'судовой журнал платит вдвое', goal: 'пройти путь на корабле, поезде или верхом' },
  guard: { name: 'Дни стражей', color: 'light_purple', share: 8, unit: 'очков', rule: 'награда за Свирепый и Древний лик двойная', goal: 'побеждать стражей (сильнее страж — больше очков)' },
  mine: { name: 'Золотая жила', color: 'green', share: 60, unit: 'руд', rule: 'ниже 40-й высоты вы копаете быстрее', goal: 'добыть руду' }
};
const AVWE_ORDER = ['hunt', 'road', 'guard', 'caravan', 'mine', 'fishing'];
const AVWE_Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
const AVWE_MSK = 3 * 3600000, AVWE_DAY = 86400000;
var AVWE_NOW = null, AVWE_FORCE = null; // the running event's key, or null

// days from Monday 05.01.1970 in Moscow time; the window is from day 4.75 of the week (Friday 18:00) to its end
function avweClock() { var d = (Date.now() + AVWE_MSK) / AVWE_DAY - 4, w = Math.floor(d / 7); return { week: w, open: d - w * 7 >= 4.75 }; }
function avweKey() { if (AVWE_FORCE) return AVWE_FORCE; var c = avweClock(); return c.open ? AVWE_ORDER[c.week % AVWE_ORDER.length] : null; }
// a multiplier for the other scripts: 2 while the event runs, else 1
function avweMul(key) { return AVWE_NOW === key ? 2 : 1; }
function avweState(s) { var r = s.persistentData; if (!r.contains('avwe')) r.put('avwe', new AVWE_Tag()); return r.getCompound('avwe'); }
function avwePeople(st) { var n = 0; st.getAllKeys().forEach(function (k) { if (String(k).indexOf('seen_') === 0) n++; }); return n; }
function avweGoal(st, key) { return AVWE[key].share * Math.max(2, avwePeople(st)); }
function avweLine(st, key, p) {
  var E = AVWE[key], goal = avweGoal(st, key), have = Math.min(goal, st.getInt('total')), mine = st.getInt('give_' + p.uuid), done = st.getBoolean('done');
  var bar = Math.floor(have / goal * 10), full = '▮▮▮▮▮▮▮▮▮▮';
  return [{ text: '⚑ Выходные артели: ', color: 'gold' }, { text: '«' + E.name + '»', color: E.color, bold: true }, { text: ' — ' + E.rule + '.', color: 'gray' },
    { text: '\nОбщая цель: ', color: 'gray' }, { text: E.goal, color: 'white' }, { text: ' ' + full.substring(0, bar), color: 'green' }, { text: full.substring(bar), color: 'dark_gray' },
    { text: ' ' + have + '/' + goal + ' ' + E.unit, color: 'yellow' }, { text: done ? ' · выполнено!' : ' · ваш вклад: ' + mine, color: done ? 'green' : 'gray' },
    { text: '\nНаграда каждому, кто помог. До конца воскресенья (Москва). Посмотреть ещё раз: /sobytie', color: 'dark_gray' }];
}
function avweTier(p) { try { var t = AVRD_TEAMS.api().getManager().getTeamForPlayer(p); return t.isPresent() ? Math.max(0, Math.min(7, avsqTeamTier(t.get().getId()))) : 1; } catch (err) { return 1; } }
function avwePay(s, p, best) {
  s.runCommandSilent('loot give ' + p.username + ' loot avgustov:weekend/era' + avweTier(p));
  if (best) s.runCommandSilent('give ' + p.username + ' kubejs:guardian_token 2');
  s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:weekend/done');
  var pd = p.persistentData, n = pd.getInt('av_weekends') + 1; pd.putInt('av_weekends', n);
  if (n >= 3) s.runCommandSilent('advancement grant ' + p.username + ' only avgustov:weekend/three');
  s.runCommandSilent('execute as ' + p.username + ' at @s run playsound minecraft:ui.toast.challenge_complete player @s ~ ~ ~ 0.7 1');
  avdgTell(s, p, [{ text: '⚑ Общая цель выходных выполнена! ', color: 'gold', bold: true }, { text: 'Награда артели у вас в сумке.' + (best ? ' За самый большой вклад — ещё 2 жетона стража.' : ''), color: 'gray' }]);
}
function avweFinish(s, st, key) {
  st.putBoolean('done', true);
  var min = Math.max(1, AVWE[key].share / 10), top = '', most = 0, ids = [];
  st.getAllKeys().forEach(function (k) {
    k = String(k); if (k.indexOf('give_') !== 0) return;
    var n = st.getInt(k), u = k.substring(5); if (n < min) return;
    ids.push(u); if (n > most) { most = n; top = u; }
  });
  var online = {}; s.players.forEach(function (p) { online[String(p.uuid)] = p; });
  ids.forEach(function (u) {
    if (online[u]) avwePay(s, online[u], u === top && ids.length > 1);
    else s.persistentData.putInt('avwe_owe_' + u, u === top && ids.length > 1 ? 2 : 1);
  });
  s.runCommandSilent('tellraw @a ' + JSON.stringify(['', { text: '⚑ «' + AVWE[key].name + '»: артель справилась! ', color: 'gold', bold: true }, { text: 'Помогли: ' + ids.map(function (u) { return String(st.getString('name_' + u)); }).join(', ') + '.', color: 'gray' }]));
  console.info('[weekend] ' + key + ' done: ' + st.getInt('total') + ', helpers ' + ids.length);
}
// n towards the goal of the event from player p; once = a key that counts one time per player (a parcel's id)
function avweAdd(s, p, key, n, once) {
  try {
    if (AVWE_NOW !== key || !(n > 0)) return;
    var st = avweState(s), u = String(p.uuid);
    if (st.getBoolean('done') || String(st.getString('key')) !== key) return;
    if (once) { var mark = 'once_' + u + '_' + once; if (st.contains(mark)) return; st.putBoolean(mark, true); }
    var before = st.getInt('total'), goal = avweGoal(st, key), now = before + n;
    st.putInt('total', now); st.putInt('give_' + u, st.getInt('give_' + u) + n); st.putString('name_' + u, String(p.username)); st.putBoolean('seen_' + u, true);
    if (now >= goal) { avweFinish(s, st, key); return; }
    var step = [0.25, 0.5, 0.75].filter(function (f) { return before < goal * f && now >= goal * f; }).pop();
    if (step) s.runCommandSilent('tellraw @a ' + JSON.stringify(['', { text: '⚑ «' + AVWE[key].name + '»: ', color: 'gold' }, { text: now + '/' + goal + ' ' + AVWE[key].unit, color: 'yellow' }, { text: ', уже ' + Math.round(step * 100) + ' %.', color: 'gray' }]));
    else avdgBar(s, p, '⚑ ' + now + '/' + goal + ' ' + AVWE[key].unit, AVWE[key].color);
  } catch (err) { avdgOops('weekend add', err); }
}
function avweFish(p) { // scoreboard av_fish = the vanilla statistic, counted since the objective was made
  var sb = p.server.getScoreboard(), o = sb.getObjective('av_fish'), i = o ? sb.getPlayerScoreInfo(AVMZ_ScoreHolder.forNameOnly(String(p.username)), o) : null;
  return i ? i.value() : 0;
}

// once a minute and at the start: opens, closes and runs the event
function avweStep(s) {
  var key = avweKey(), st = avweState(s), c = avweClock(), was = String(st.getString('key'));
  if (key && (was !== key || st.getInt('week') !== c.week)) { // a new weekend
    s.persistentData.put('avwe', new AVWE_Tag()); st = avweState(s);
    st.putInt('week', c.week); st.putString('key', key); AVWE_NOW = key;
    s.players.forEach(function (p) { avweSeen(st, p); });
    s.players.forEach(function (p) {
      s.runCommandSilent('title ' + p.username + ' times 10 70 20');
      s.runCommandSilent('title ' + p.username + ' subtitle ' + JSON.stringify({ text: AVWE[key].rule, color: 'gray' }));
      s.runCommandSilent('title ' + p.username + ' title ' + JSON.stringify({ text: AVWE[key].name, color: AVWE[key].color, bold: true }));
      avdgTell(s, p, avweLine(st, key, p));
    });
    console.info('[weekend] start ' + key + ' week ' + c.week);
  } else if (!key && was) { // the weekend is over
    if (!st.getBoolean('done')) s.runCommandSilent('tellraw @a ' + JSON.stringify(['', { text: '⚑ Выходные закончились. ', color: 'gold' }, { text: 'До общей цели не хватило: ' + Math.max(0, avweGoal(st, was) - st.getInt('total')) + ' ' + AVWE[was].unit + '. Новое событие — в пятницу в 18:00.', color: 'gray' }]));
    s.persistentData.put('avwe', new AVWE_Tag());
    console.info('[weekend] end ' + was);
  }
  AVWE_NOW = key;
}
function avweSeen(st, p) { st.putBoolean('seen_' + p.uuid, true); st.putString('name_' + p.uuid, String(p.username)); }
function avweBonus(s) { // every 10 s: the effects and the fish count
  if (AVWE_NOW === 'fishing') s.players.forEach(function (p) {
    if (/fishing_rod|_rod$/.test(String(p.mainHandItem.id)) || /fishing_rod|_rod$/.test(String(p.offHandItem.id))) avsqEffect(p, AVSQ_Effects.LUCK, 300, 1);
    var n = avweFish(p), pd = p.persistentData, had = pd.contains('avwe_fish') ? pd.getInt('avwe_fish') : n;
    pd.putInt('avwe_fish', n); if (n > had) avweAdd(s, p, 'fishing', n - had);
  });
  else if (AVWE_NOW === 'mine') s.players.forEach(function (p) { if (p.y < 40 && String(avdgDim(avdgLevel(p))) === 'minecraft:overworld') avsqEffect(p, AVSQ_Effects.DIG_SPEED, 300, 0); });
}
ServerEvents.loaded(function (e) { e.server.runCommandSilent('scoreboard objectives add av_fish minecraft.custom:minecraft.fish_caught ' + JSON.stringify({ text: 'Рыбаки' })); });
ServerEvents.loaded(function (e) { try { avweStep(e.server); } catch (err) { avdgOops('weekend start', err); } });
ServerEvents.tick(function (e) {
  var s = e.server, t = s.tickCount; if (t % 200 !== 111) return;
  try { if (t % 1200 === 111) avweStep(s); if (AVWE_NOW && s.players.size() > 0) avweBonus(s); } catch (err) { avdgOops('weekend step', err); }
});
PlayerEvents.loggedIn(function (e) {
  var s = e.server, n = e.player.username;
  if (AVWE_NOW === 'fishing') e.player.persistentData.putInt('avwe_fish', avweFish(e.player)); // fish caught between the events does not count
  s.scheduleInTicks(160, function () {
    try {
      s.players.forEach(function (p) {
        if (p.username !== n) return;
        var k = 'avwe_owe_' + p.uuid, owe = s.persistentData.getInt(k);
        if (owe > 0) { s.persistentData.putInt(k, 0); avwePay(s, p, owe === 2); }
        if (!AVWE_NOW) return;
        var st = avweState(s); if (!st.getBoolean('done')) avweSeen(st, p);
        avdgTell(s, p, avweLine(st, AVWE_NOW, p));
      });
    } catch (err) { avdgOops('weekend login', err); }
  });
});
// ores for «Золотая жила»: by hand only, and not with Silk Touch (the block could be placed and broken again)
BlockEvents.broken(function (e) {
  if (AVWE_NOW !== 'mine') return;
  try {
    var id = String(e.block.id); if (!/_ore$|ancient_debris$/.test(id)) return;
    var p = e.player; if (!p || p instanceof AVEL_FAKE || p.isCreative() || String(p.mainHandItem.enchantments).indexOf('silk_touch') >= 0) return;
    avweAdd(p.server, p, 'mine', 1);
  } catch (err) { avdgOops('weekend ore', err); }
});

ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments;
  e.register(C.literal('sobytie').executes(function (ctx) {
    var p = ctx.source.getPlayerOrException(), s = p.server;
    if (AVWE_NOW) { avdgTell(s, p, avweLine(avweState(s), AVWE_NOW, p)); return 1; }
    var c = avweClock(), next = AVWE[AVWE_ORDER[c.week % AVWE_ORDER.length]];
    avdgTell(s, p, [{ text: '⚑ Выходные артели ', color: 'gold' }, { text: 'начнутся в пятницу в 18:00 по Москве: ', color: 'gray' }, { text: '«' + next.name + '»', color: next.color, bold: true }, { text: ' — ' + next.rule + '.', color: 'gray' }]);
    return 1;
  }));
  var reply = function (ctx, t) { ctx.source.sendSystemMessage(Text.of(t)); return 1; };
  e.register(C.literal('avweek').requires(function (src) { return src.hasPermission(2); })
    .then(C.literal('status').executes(function (ctx) { var s = ctx.source.getServer(), st = avweState(s); return reply(ctx, 'Событие: ' + AVWE_NOW + ', ' + st.toString()); }))
    .then(C.literal('start').then(C.argument('key', Arg.STRING.create(e)).executes(function (ctx) {
      var k = String(Arg.STRING.getResult(ctx, 'key')); if (!AVWE[k]) return reply(ctx, 'События: ' + AVWE_ORDER.join(', '));
      AVWE_FORCE = k; avweStep(ctx.source.getServer()); return reply(ctx, 'Идёт событие ' + k + '. Завершить: /avweek stop');
    })))
    .then(C.literal('stop').executes(function (ctx) { AVWE_FORCE = null; avweStep(ctx.source.getServer()); return reply(ctx, 'Событие по команде снято. Сейчас по расписанию: ' + AVWE_NOW); }))
    .then(C.literal('add').then(C.argument('n', Arg.INTEGER.create(e)).executes(function (ctx) { var p = ctx.source.getPlayerOrException(); avweAdd(p.server, p, AVWE_NOW, Number(Arg.INTEGER.getResult(ctx, 'n'))); return 1; }))));
});
