// AvgustovStory 1.8.0: hearts like in Valheim (user, 20.12.2026: «сердца дают ещё и кристаллы, получается слишком много
// сердец, я бы сделал систему больше похожую на Valheim»). Was (1.2.0–1.7.x): permanent hearts for new dishes up to 20 and
// Crystal Hearts up to 30, a death took one.
//
// Now (user's choices, 20.12.2026):
// - Base 8 hearts, plus Crystal Hearts (Legendary Survival Overhaul item) +1 each forever, at most +4.
// - Up to 3 dishes eaten recently ("сытость") add hearts by complexity: ★ +2, ★★ +3, ★★★ +4, so 20 at most with three
//   fine dishes (24 with all crystals). Only food restoring 4+ hunger points takes a place.
// - A dish lasts ★ 15, ★★ 20, ★★★ 30 minutes of play (only while the player is online). It gives all its hearts for the
//   first half, then they go one by one. Gourmet stages (points for new dishes, AV_KD_MILESTONES) make food last longer:
//   +5% per stage, +60% at all 12.
// - The same dish again refreshes its place. With all three places taken, a new dish takes the place that gives the
//   fewest hearts right now, if it is already fading or the new dish gives more; otherwise it does not count.
// - Death empties all three places (no permanent heart is lost any more; old heart debts are dropped).
// Kept as before: gourmet points, ranks with coins, diet bonuses (groups of the last 10 meals), feasts shared with the
// guild for the points, "Журнал гурмана", /hearts (/сердца) and /gourmet (/гурман).
// Data per food item: avgustov_kitchen_data.js (tools/kitchen_gen.js), AV_KD[id] = [tier, groups], AV_KD_FAM = families.
// State: server persistent data by player UUID, av_kitchen/<uuid> = tasted dishes, av_hearts/<uuid> = the rest
// (kd_v 4: cryst = Crystal Hearts counted, slots = JSON of the places).
const AV_KITCHEN_OLD_MILESTONES = [5, 10, 20, 30, 45, 60, 80, 100, 125, 150, 180, 210];
const AV_KITCHEN_MIN_NUTRITION = 4;
// Milestones before 1.6.1 (kd_v 2); the kd_v 3 migration keeps the stages reached under them.
const AV_KITCHEN_V2_MILESTONES = [10, 15, 35, 50, 75, 100, 135, 165, 210, 250, 310, 360];
const AV_HEARTS_BASE = 8, AV_CRYST_MAX = 4, AV_SLOTS = 3;
const AV_SLOT_HEARTS = [0, 2, 3, 4];               // by tier ★, ★★, ★★★
const AV_SLOT_MIN = [0, 15, 20, 30];               // minutes of play by tier
const AV_STAGE_BONUS = 0.05;                       // +5% duration per gourmet stage
const AV_HEARTS_MAX = AV_HEARTS_BASE + AV_CRYST_MAX + AV_SLOTS * AV_SLOT_HEARTS[3];
const AV_DIET_LEN = 10, AV_BORED = 8, AV_FEAST_RANGE = 16;
const AV_GROUPS = [
  { bit: 1, name: 'мясо, рыба, яйца' }, { bit: 2, name: 'овощи и фрукты' }, { bit: 4, name: 'хлеб и злаки' },
  { bit: 8, name: 'сладкое' }, { bit: 16, name: 'напитки' }];
const AV_RANKS = [
  { stage: 1, name: 'Поварёнок', reward: 'numismatics:bevel 2' }, { stage: 3, name: 'Кашевар', reward: 'numismatics:cog 1' },
  { stage: 5, name: 'Повар', reward: 'numismatics:cog 2' }, { stage: 7, name: 'Повар артели', reward: 'numismatics:cog 4' },
  { stage: 9, name: 'Шеф-повар', reward: 'numismatics:crown 1' }, { stage: 11, name: 'Гурман', reward: 'numismatics:crown 2' },
  { stage: 12, name: 'Легенда кухни', reward: 'numismatics:crown 4' }];
const AV_DataComponents = Java.loadClass('net.minecraft.core.component.DataComponents');
const AV_KH_CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag');

function avKitchenSub(server, name, id) {
  var root = server.persistentData;
  if (!root.contains(name)) root.put(name, new AV_KH_CompoundTag());
  var store = root.getCompound(name);
  if (!store.contains(id)) store.put(id, new AV_KH_CompoundTag());
  return store.getCompound(id);
}
function avKitchenPlayer(server, player) { return avKitchenSub(server, 'av_kitchen', String(player.uuid)); }
function avHeartState(server, player) { return avKitchenSub(server, 'av_hearts', String(player.uuid)); }
function avDishKey(key) { return (typeof AV_KD_FAM !== 'undefined' && AV_KD_FAM[key]) || key; }
function avDishTier(key) { var d = AV_KD[avDishKey(key)]; return d ? (d[0] || 0) : 1; }
function avDishGroups(key) { var d = AV_KD[key]; return d ? (d[1] || 0) : 0; }
function avStars(t) { return t >= 3 ? '★★★' : t == 2 ? '★★' : '★'; }
function avPointsOf(tag) {
  var p = 0, seen = {}, it = tag.getAllKeys().iterator();
  while (it.hasNext()) {
    var k = avDishKey(String(it.next()));
    if (seen[k]) continue;
    seen[k] = true;
    p += Math.max(1, avDishTier(k));
  }
  return p;
}
function avStagesBy(points) {
  var h = 0;
  AV_KD_MILESTONES.forEach(function (m) { if (points >= m) h++; });
  return h;
}
// The milestone of the next heart: stages may run ahead of the points (m_floor), so it is indexed by stages.
function avNextMilestone(points, stages) {
  if (stages !== undefined) return stages < AV_KD_MILESTONES.length ? AV_KD_MILESTONES[stages] : null;
  for (var i = 0; i < AV_KD_MILESTONES.length; i++) if (AV_KD_MILESTONES[i] > points) return AV_KD_MILESTONES[i];
  return null;
}
// Points and the old-rules floor are refreshed once per login (migration to kd_v 2 on the first one).
function avKitchenSync(server, player) {
  var st = avHeartState(server, player), tasted = avKitchenPlayer(server, player);
  if (st.getInt('kd_v') < 2) {
    var n = tasted.getAllKeys().size(), old = 0;
    AV_KITCHEN_OLD_MILESTONES.forEach(function (m) { if (n >= m) old++; });
    st.putInt('m_floor', old);
    st.putInt('kd_v', 2);
    st.putInt('rec_need', 0); // the debt is counted in points from now on
  }
  if (st.getInt('kd_v') < 3) {
    // 1.6.1: higher milestones must not take hearts away; pts is still the value under the old data here.
    var oldPts = st.getInt('pts'), oldStages = 0;
    AV_KITCHEN_V2_MILESTONES.forEach(function (m) { if (oldPts >= m) oldStages++; });
    if (oldStages > st.getInt('m_floor')) st.putInt('m_floor', oldStages);
    st.putInt('kd_v', 3);
  }
  st.putInt('pts', avPointsOf(tasted));
  return st;
}
function avStages(server, player) {
  var st = avHeartState(server, player);
  return Math.max(avStagesBy(st.getInt('pts')), st.getInt('m_floor'));
}
// ---- Valheim-style hearts ----
function avDurBonus(stages) { return Math.min(stages, AV_KD_MILESTONES.length) * AV_STAGE_BONUS; }
// kd_v 4: Crystal Hearts eaten so far = delta + debt of the old model (a death moved one from delta to debt).
function avHeartsMigrate(st) {
  if (st.getInt('kd_v') >= 4) return;
  var c = st.getInt('delta') + st.getInt('debt');
  st.putInt('cryst', Math.max(0, Math.min(AV_CRYST_MAX, c)));
  st.putInt('debt', 0); st.putInt('rec_need', 0); st.remove('rec'); st.remove('lost_msg');
  st.putString('slots', '[]');
  st.putInt('kd_v', 4);
  st.putBoolean('v4_msg', true);
}
function avSlots(st) {
  var raw = String(st.getString('slots'));
  if (!raw) return [];
  try { var a = JSON.parse(raw); return Array.isArray(a) ? a : []; } catch (x) { return []; }
}
function avSlotsSave(st, a) { st.putString('slots', JSON.stringify(a)); }
// Hearts a place gives now: all of them for the first half, then they go one by one.
function avSlotNow(sl) {
  if (sl.r <= 0) return 0;
  var half = sl.d / 2;
  if (sl.r >= half) return sl.h;
  return Math.ceil(sl.h * sl.r / half);
}
function avHearts(server, player) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  var h = AV_HEARTS_BASE + st.getInt('cryst');
  avSlots(st).forEach(function (sl) { h += avSlotNow(sl); });
  return h;
}
function avHeartsApply(server, player) {
  var n = player.username;
  var h = avHearts(server, player);
  var st = avHeartState(server, player);
  st.putInt('applied', h);
  server.runCommandSilent('attribute ' + n + ' minecraft:generic.max_health modifier remove avgustov:kitchen_hearts');
  if (h !== 10) server.runCommandSilent('attribute ' + n + ' minecraft:generic.max_health modifier add avgustov:kitchen_hearts ' + ((h - 10) * 2) + ' add_value');
  try { if (player.getHealth() > player.getMaxHealth()) player.setHealth(player.getMaxHealth()); } catch (x) {}
  server.runCommandSilent('scoreboard players set ' + n + ' av_hearts ' + h);
  return h;
}
function avMin(ticks) { return Math.max(1, Math.ceil(ticks / 1200)); }
function avSlotText(sl) {
  return [{ translate: sl.n || sl.k, color: 'yellow' }, { text: ' ' + avStars(sl.t) + ' +' + avSlotNow(sl) + ' · ' + avMin(sl.r) + ' мин', color: 'gray' }];
}
function avSlotsBar(st) {
  var a = avSlots(st), out = [{ text: 'Сытость: ', color: 'gold' }];
  for (var i = 0; i < AV_SLOTS; i++) {
    if (i) out.push({ text: ' | ', color: 'dark_gray' });
    out = out.concat(a[i] ? avSlotText(a[i]) : [{ text: '—', color: 'dark_gray' }]);
  }
  return out;
}
// A dish takes a place. Returns { ok, why } and saves the places; hearts are applied by the caller.
function avSlotEat(server, player, key, descId) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  var fk = avDishKey(key), tier = Math.min(3, Math.max(1, avDishTier(fk)));
  var dur = Math.round(AV_SLOT_MIN[tier] * 1200 * (1 + avDurBonus(avStages(server, player))));
  var sl = { k: fk, n: descId, t: tier, h: AV_SLOT_HEARTS[tier], d: dur, r: dur };
  var a = avSlots(st);
  for (var i = 0; i < a.length; i++) if (a[i].k === fk) { a[i] = sl; avSlotsSave(st, a); return { ok: true, why: 'refresh' }; }
  if (a.length < AV_SLOTS) { a.push(sl); avSlotsSave(st, a); return { ok: true, why: 'new' }; }
  var w = 0;
  for (var j = 1; j < a.length; j++) if (avSlotNow(a[j]) < avSlotNow(a[w]) || (avSlotNow(a[j]) === avSlotNow(a[w]) && a[j].r < a[w].r)) w = j;
  var fading = a[w].r < a[w].d / 2;
  if (fading || sl.h > avSlotNow(a[w])) { a[w] = sl; avSlotsSave(st, a); return { ok: true, why: 'replace' }; }
  return { ok: false, why: 'full' };
}
// Once a second per player: time goes, hearts fade, gone places say so.
function avSlotsTick(server, player) {
  var st = avHeartState(server, player);
  var a = avSlots(st);
  if (!a.length) return;
  var gone = [];
  a.forEach(function (sl) { sl.r -= 20; if (sl.r <= 0) gone.push(sl); });
  a = a.filter(function (sl) { return sl.r > 0; });
  avSlotsSave(st, a);
  var h = AV_HEARTS_BASE + st.getInt('cryst');
  a.forEach(function (sl) { h += avSlotNow(sl); });
  if (h !== st.getInt('applied')) avHeartsApply(server, player);
  gone.forEach(function (sl) {
    server.runCommandSilent('title ' + player.username + ' actionbar ' + JSON.stringify([{ text: 'Сытость прошла: ', color: 'red' }, { translate: sl.n || sl.k, color: 'yellow' },
      { text: ' · сердец ' + h + ' — пора поесть', color: 'gray' }]));
  });
}

function avHeartsTitle(server, n, title, color, sub) {
  server.runCommandSilent('title ' + n + ' times 10 60 20');
  server.runCommandSilent('title ' + n + ' subtitle ' + JSON.stringify({ text: sub, color: 'gray', italic: true }));
  server.runCommandSilent('title ' + n + ' title ' + JSON.stringify({ text: title, color: color, bold: true }));
}
function avRankOf(stages) {
  var r = null;
  AV_RANKS.forEach(function (x) { if (stages >= x.stage) r = x; });
  return r;
}
// Announces ranks the player has newly reached (once each) and pays their reward.
function avRankCheck(server, player) {
  var st = avHeartState(server, player), stages = avStages(server, player), n = player.username;
  AV_RANKS.forEach(function (x, i) {
    if (stages < x.stage || st.getInt('rank') > i) return;
    st.putInt('rank', i + 1);
    server.runCommandSilent('give ' + n + ' ' + x.reward);
    server.runCommandSilent('tellraw @a ' + JSON.stringify([{ text: n, color: 'yellow' }, { text: ' получает кухонное звание ', color: 'gold' },
      { text: '«' + x.name + '»', color: 'yellow', bold: true }, { text: '.', color: 'gold' }]));
  });
}

// Diet over the last meals; returns the action bar part and applies the effects.
function avDiet(s, player, key, groups, isFood) {
  var n = player.username;
  var st = avHeartState(s, player);
  if (isFood) {
    var streak = String(st.getString('streak_item')) === key ? st.getInt('streak') + 1 : 1;
    st.putString('streak_item', key);
    st.putInt('streak', streak);
    if (streak >= AV_BORED) {
      s.runCommandSilent('effect give ' + n + ' minecraft:hunger 20 0');
      return [{ text: 'Приелось: ', color: 'red' }, { text: streak + '-й раз подряд одно и то же — поешьте что-нибудь другое', color: 'gray' }];
    }
  }
  var raw = String(st.getString('diet'));
  var list = raw ? raw.split(',') : [];
  list.push(String(groups));
  while (list.length > AV_DIET_LEN) list.shift();
  st.putString('diet', list.join(','));
  var union = 0, same = list.length >= AV_DIET_LEN, first = parseInt(list[0]) || 0;
  list.forEach(function (g) { var v = parseInt(g) || 0; union |= v; if (v !== first) same = false; });
  var count = 0;
  AV_GROUPS.forEach(function (g) { if (union & g.bit) count++; });
  if (count >= 3) s.runCommandSilent('effect give ' + n + ' minecraft:haste 600 0 true');
  if (count >= 4) s.runCommandSilent('effect give ' + n + ' minecraft:strength 600 0 true');
  if (count >= 5) s.runCommandSilent('effect give ' + n + ' minecraft:resistance 600 0 true');
  if (same && count <= 1) {
    s.runCommandSilent('effect give ' + n + ' minecraft:weakness 300 0');
    return [{ text: 'Однообразно: ', color: 'red' }, { text: '10 раз подряд одна группа еды — Слабость. Нужен рацион пошире.', color: 'gray' }];
  }
  var bonus = count >= 5 ? 'Спешка, Сила, Сопротивление' : count >= 4 ? 'Спешка и Сила · 5 групп — Сопротивление' :
    count >= 3 ? 'Спешка · 4 группы — Сила' : '3 группы — Спешка';
  return [{ text: 'Рацион ' + count + '/5', color: count >= 3 ? 'green' : 'gray' }, { text: ' · ' + bonus, color: 'gray' }];
}

// Records a new dish for a player. Returns null if it was already known, else { pts, tier, next }.
function avCreditDish(s, player, key, descId, feastFrom) {
  var tasted = avKitchenPlayer(s, player);
  var fk = avDishKey(key);
  if (tasted.contains(fk) || tasted.contains(key)) return null;
  var n = player.username;
  var stBefore = avStages(s, player);
  tasted.putBoolean(fk, true);
  var st = avHeartState(s, player);
  var tier = Math.max(1, avDishTier(fk));
  var pts = st.getInt('pts') + tier;
  st.putInt('pts', pts);
  s.runCommandSilent('scoreboard players set ' + n + ' av_dishes ' + tasted.getAllKeys().size());
  var stAfter = avStages(s, player);
  if (stAfter > stBefore) {
    avHeartsTitle(s, n, 'Еда держится дольше', 'gold', 'Очков гурмана: ' + pts + ' · еда держится на ' + Math.round(avDurBonus(stAfter) * 100) + '% дольше');
    s.runCommandSilent('execute as ' + n + ' at @s run playsound minecraft:entity.player.levelup master @s ~ ~ ~ 0.8 1.2');
    s.runCommandSilent('tellraw @a ' + JSON.stringify([{ text: n, color: 'yellow' }, { text: ': ' + pts + ' очков гурмана — еда держится на ' + Math.round(avDurBonus(stAfter) * 100) + '% дольше.', color: 'gold' }]));
  }
  avRankCheck(s, player);
  if (feastFrom) {
    s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify([{ text: 'Общий стол: ', color: 'gold' }, { text: feastFrom + ' угостил: ', color: 'gray' },
      { translate: descId, color: 'yellow' }, { text: ' ' + avStars(tier) + ' +' + tier + ' · очков ' + pts, color: 'gray' }]));
  }
  return { pts: pts, tier: tier, next: avNextMilestone(pts, avStages(s, player)) };
}

// Feast servings count for the eater's guild mates nearby.
const AV_KH_Teams = (function () { try { return Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI'); } catch (x) { return null; } })();
function avFeastShare(s, player, key, descId) {
  if (!AV_KH_Teams) return 0;
  var shared = 0;
  try {
    var opt = AV_KH_Teams.api().getManager().getTeamForPlayer(player);
    if (!opt.isPresent() || !opt.get().isPartyTeam()) return 0;
    var it = opt.get().getMembers().iterator();
    while (it.hasNext()) {
      var mate = s.getPlayerList().getPlayer(it.next());
      if (!mate || String(mate.uuid) === String(player.uuid)) continue;
      if (String(mate.level.dimension) !== String(player.level.dimension) || mate.distanceToSqr(player) > AV_FEAST_RANGE * AV_FEAST_RANGE) continue;
      if (avCreditDish(s, mate, key, descId, player.username)) shared++;
    }
  } catch (x) { console.warn('[avgustov] feast share: ' + x); }
  return shared;
}

ItemEvents.foodEaten(function (e) {
  var player = e.player || (e.entity && e.entity.isPlayer() ? e.entity : null);
  if (!player || !e.server) return;
  var item = e.item;
  var food = null;
  try { food = item.get(AV_DataComponents.FOOD); } catch (x) {}
  if (!food) return;
  var s = e.server;
  var n = player.username;
  var key = String(item.id), descId = String(item.descriptionId);
  var bar = avDiet(s, player, key, avDishGroups(key), true);
  if (food.nutrition() < AV_KITCHEN_MIN_NUTRITION) { s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify(bar)); return; }
  var got = avCreditDish(s, player, key, descId, null);
  if (AV_KD_FEAST[key]) avFeastShare(s, player, key, descId);
  var before = avHeartState(s, player).getInt('applied');
  var slot = avSlotEat(s, player, key, descId);
  var h = avHeartsApply(s, player);
  var st = avHeartState(s, player);
  if (!slot.ok) {
    bar = [{ text: 'Вы сыты: ', color: 'red' }, { text: 'три блюда ещё держатся и дают не меньше — это не засчитано', color: 'gray' }];
  } else {
    bar = avSlotsBar(st).concat([{ text: ' · сердец ' + h, color: h > before ? 'red' : 'gray' }]);
    if (got) bar = [{ text: 'Новое блюдо ' + avStars(got.tier) + ' +' + got.tier + ' очк. · ', color: 'gold' }].concat(bar);
  }
  s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify(bar));
});

// Once a second per player: food fades.
PlayerEvents.tick(function (e) {
  var p = e.player;
  if (!p || p.level.isClientSide() || p.tickCount % 20 !== 0) return;
  try { avSlotsTick(e.server, p); } catch (x) { console.warn('[avgustov] hearts tick: ' + x); }
});

// Drinks without a food component (water, juices, potions) still count for the "drinks" diet group.
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide()) return;
    var st = e.getItem();
    if (!st || st.isEmpty() || st.get(AV_DataComponents.FOOD) != null) return;
    if (String(st.getUseAnimation()).toLowerCase() !== 'drink') return;
    var s = ent.getServer();
    if (!s) return;
    var key = String(st.getItem().builtInRegistryHolder().key().location());
    var groups = avDishGroups(key) | 16;
    s.runCommandSilent('title ' + ent.username + ' actionbar ' + JSON.stringify(avDiet(s, ent, key, groups, false)));
  } catch (x) { console.warn('[avgustov] drink diet: ' + x); }
});

// Crystal Heart: +1 heart forever, at most AV_CRYST_MAX.
ItemEvents.rightClicked('legendarysurvivaloverhaul:heart_container', function (e) {
  var player = e.player, s = e.server;
  if (!player || !s) return;
  var n = player.username;
  var st = avHeartState(s, player);
  avHeartsMigrate(st);
  if (st.getInt('cryst') >= AV_CRYST_MAX) {
    s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify({ text: 'Кристальные сердца уже дали +' + AV_CRYST_MAX + ' — больше нельзя. Сердца теперь даёт еда.', color: 'gray' }));
    e.cancel();
    return;
  }
  st.putInt('cryst', st.getInt('cryst') + 1);
  var after = avHeartsApply(s, player);
  if (!player.isCreative()) e.item.shrink(1);
  player.heal(2);
  avHeartsTitle(s, n, '+1 сердце навсегда', 'light_purple', 'Кристальное сердце ' + st.getInt('cryst') + ' из ' + AV_CRYST_MAX + ' · сердец: ' + after);
  s.runCommandSilent('execute as ' + n + ' at @s run playsound minecraft:block.amethyst_block.resonate master @s ~ ~ ~ 1 1');
  e.cancel();
});

// Death empties the places of food (Valheim); nothing permanent is lost.
EntityEvents.death(function (e) {
  var ent = e.entity;
  if (!ent.isPlayer() || !e.server) return;
  var st = avHeartState(e.server, ent);
  avHeartsMigrate(st);
  if (avSlots(st).length) st.putBoolean('lost_msg', true);
  avSlotsSave(st, []);
});

PlayerEvents.loggedIn(function (e) {
  var s = e.server, p = e.player;
  avKitchenSync(s, p);
  var st = avHeartState(s, p);
  avHeartsMigrate(st);
  var h = avHeartsApply(s, p);
  avRankCheck(s, p);
  if (st.getBoolean('v4_msg')) {
    st.remove('v4_msg');
    p.tell(Text.of('Сердца теперь как в Valheim: постоянно ' + (AV_HEARTS_BASE + st.getInt('cryst')) + ' (8 и кристальные сердца, их не больше ' + AV_CRYST_MAX +
      '), остальное дают три последних блюда: ★ +2, ★★ +3, ★★★ +4. Блюдо держится 15–30 минут, потом сердца уходят по одному. Очки гурмана продлевают еду. Подробно: /сердца').gold());
  }
});
PlayerEvents.respawned(function (e) {
  var s = e.server, p = e.player;
  var h = avHeartsApply(s, p);
  var fromEnd = false;
  try { fromEnd = e.isEndConquered(); } catch (x) {}
  if (!fromEnd) p.setHealth(h * 2);
  var st = avHeartState(s, p);
  if (st.getBoolean('lost_msg')) {
    st.remove('lost_msg');
    avHeartsTitle(s, p.username, 'Сытость пропала', 'dark_red', 'Сердец: ' + h + ' · поешьте, чтобы вернуть сердца');
  }
});

// "Журнал гурмана": a written book with the progress, the diet and the dishes not tried yet.
const AV_KH_WBC = Java.loadClass('net.minecraft.world.item.component.WrittenBookContent');
const AV_KH_Filterable = Java.loadClass('net.minecraft.server.network.Filterable');
const AV_KH_Component = Java.loadClass('net.minecraft.network.chat.Component');
const AV_KH_ArrayList = Java.loadClass('java.util.ArrayList');
const AV_KH_ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack');
const AV_KH_Items = Java.loadClass('net.minecraft.world.item.Items');
const AV_KH_BuiltIn = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
const AV_KH_RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
const AV_JOURNAL_TITLE = 'Журнал гурмана';
function avLit(text) { return AV_KH_Component.literal(text); }
function avJournalPages(s, p) {
  var st = avKitchenSync(s, p), tasted = avKitchenPlayer(s, p);
  avHeartsMigrate(st);
  var pts = st.getInt('pts'), h = avHearts(s, p), stages = avStages(s, p), next = avNextMilestone(pts, stages), rank = avRankOf(stages);
  var pages = new AV_KH_ArrayList();
  var add = function (c) { pages.add(AV_KH_Filterable.passThrough(c)); };
  var dishes = 0, tried = 0;
  Object.keys(AV_KD).forEach(function (k) { if (AV_KD[k][0] > 0 && avDishKey(k) === k) { dishes++; if (tasted.contains(k)) tried++; } });
  var slots = avSlots(st), sl = '';
  for (var i = 0; i < AV_SLOTS; i++) sl += '\n' + (slots[i] ? avStars(slots[i].t) + ' +' + avSlotNow(slots[i]) + ', ' + avMin(slots[i].r) + ' мин' : '— пусто');
  add(avLit('§l' + AV_JOURNAL_TITLE + '§r\n\n' + p.username + '\nЗвание: ' + (rank ? rank.name : '—') + '\n\nСердец: ' + h +
    '\nПостоянных: ' + (AV_HEARTS_BASE + st.getInt('cryst')) + '\nСытость:' + sl +
    '\n\nОчков: ' + pts + (next ? ' · до ступени ' + (next - pts) : '') + '\nЕда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
    '\nБлюд: ' + tried + ' из ' + dishes));
  add(avLit('§lСердца§r\nПостоянно 8 и кристальные сердца (до +' + AV_CRYST_MAX + ').\nТри последних блюда:\n★ +2, 15 мин\n★★ +3, 20 мин\n★★★ +4, 30 мин\n' +
    'Вторую половину времени сердца уходят по одному. То же блюдо обновляет место. Смерть — сытость пропадает.\n\n' +
    '§lОчки§r за новое блюдо: ★ 1, ★★ 2, ★★★ 3. Пир — всему клану в ' + AV_FEAST_RANGE + ' блоках. Каждая ступень (' + AV_KD_MILESTONES.join(', ') + ') — еда держится на 5% дольше.'));
  var raw = String(st.getString('diet')), list = raw ? raw.split(',') : [], union = 0;
  list.forEach(function (g) { union |= parseInt(g) || 0; });
  var diet = '§lРацион§r\nПоследние ' + list.length + ' из ' + AV_DIET_LEN + ':\n';
  AV_GROUPS.forEach(function (g) { diet += (union & g.bit ? '§2✔ ' : '§4✘ ') + g.name + '§r\n'; });
  add(avLit(diet + '\n3 группы — Спешка\n4 — и Сила\n5 — и Сопротивление\n10 раз одна группа — Слабость'));
  var groups = {};
  Object.keys(AV_KD).forEach(function (k) {
    var d = AV_KD[k];
    if (!(d[0] > 0) || avDishKey(k) !== k || tasted.contains(k)) return;
    var gi = 0;
    for (var i = 0; i < AV_GROUPS.length; i++) if (d[1] & AV_GROUPS[i].bit) { gi = i; break; }
    (groups[gi] = groups[gi] || []).push(k);
  });
  var budget = 95;
  AV_GROUPS.forEach(function (g, gi) {
    var ids = groups[gi]; if (!ids || budget <= 0) return;
    ids.sort(function (a, b) { return AV_KD[b][0] - AV_KD[a][0] || (a < b ? -1 : 1); });
    for (var off = 0; off < ids.length && budget > 0; off += 7) {
      var page = avLit('§lНе пробовали: ' + g.name + '§r\n');
      ids.slice(off, off + 7).forEach(function (k) {
        var desc = k;
        try { desc = String(AV_KH_BuiltIn.ITEM.get(AV_KH_RL.parse(k)).getDescriptionId()); } catch (x) {}
        page.append(avLit('\n' + avStars(AV_KD[k][0]) + ' ')).append(AV_KH_Component.translatable(desc))
          .append(avLit(' §8(' + (AV_KD_MODS[k.split(':')[0]] || k.split(':')[0]) + (AV_KD_FEAST[k] ? ', пир' : '') + ')§r'));
      });
      add(page); budget--;
    }
  });
  return pages;
}
function avJournalGive(s, p) {
  var stack = new AV_KH_ItemStack(AV_KH_Items.WRITTEN_BOOK);
  stack.set(AV_DataComponents.WRITTEN_BOOK_CONTENT, new AV_KH_WBC(AV_KH_Filterable.passThrough(AV_JOURNAL_TITLE), 'Артель', 0, avJournalPages(s, p), true));
  var inv = p.getInventory();
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var it = inv.getItem(i);
    if (it.isEmpty() || !it.has(AV_DataComponents.WRITTEN_BOOK_CONTENT)) continue;
    var c = it.get(AV_DataComponents.WRITTEN_BOOK_CONTENT);
    if (String(c.title().raw()) === AV_JOURNAL_TITLE && String(c.author()) === 'Артель') { inv.setItem(i, stack); return 'обновлён'; }
  }
  if (!inv.add(stack)) p.drop(stack, false);
  return 'выдан';
}

ServerEvents.commandRegistry(function (e) {
  var Commands = e.commands;
  // each command has a Russian name beside the Latin one
  ['hearts', 'сердца'].forEach(function (name) { e.register(Commands.literal(name).executes(function (ctx) {
    var p = ctx.source.player;
    if (!p) return 0;
    var s = ctx.source.server;
    var st = avKitchenSync(s, p);
    avHeartsMigrate(st);
    var pts = st.getInt('pts'), h = avHearts(s, p), stages = avStages(s, p), next = avNextMilestone(pts, stages), rank = avRankOf(stages);
    p.tell(Text.of('Сердец: ' + h + ' (постоянных ' + (AV_HEARTS_BASE + st.getInt('cryst')) + ', кристальных ' + st.getInt('cryst') + ' из ' + AV_CRYST_MAX + ')' +
      ' · очков гурмана: ' + pts + (next ? ' · следующая ступень на ' + next : '') + ' · еда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
      (rank ? ' · звание «' + rank.name + '»' : '') + ' · подробно: /гурман').gold());

    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(avSlotsBar(st)));
    return 1;
  })); });
  ['gourmet', 'гурман'].forEach(function (name) { e.register(Commands.literal(name).executes(function (ctx) {
    var p = ctx.source.player;
    if (!p) return 0;
    var how = avJournalGive(ctx.source.server, p);
    p.tell(Text.of('Журнал гурмана ' + how + ' — он в инвентаре.').gold());
    return 1;
  })); });
});
