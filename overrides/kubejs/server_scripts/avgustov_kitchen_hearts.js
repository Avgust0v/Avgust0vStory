// AvgustovStory 1.9.0: «Еда 2.0» (user, 21.12.2026: «всю систему надо делать гораздо глубже, у нас сотни видов еды, какая-то
// сложна, какая-то проще, сами виды... может кроме сердец ещё какие лёгкие бонусы, как вальхейм»; «систему еды надо ещё как-то
// синхронизировать с ванильным голодом»). Project and the user's choices: ЕДА_2.0.md in the build folder.
// Before (1.8.0): base 8 + Crystal Hearts (at most 4) + up to 3 dishes ★ +2 / ★★ +3 / ★★★ +4 hearts for 15/20/30 minutes.
//
// Now:
// - Kept: base 8, Crystal Hearts +1 each forever (at most 8; was 4 until 21.12.2026), 3 places, ★/★★/★★★ +2/+3/+4 hearts, 15/20/30 minutes of play
//   (only while online), gourmet points make food last longer (+5% per stage, +60% at all 12), death empties the places,
//   ranks, the journal, /hearts (/сердца), /gourmet (/гурман).
// - Every dish has a role by its main group (avgustov_kitchen_roles.js, tools/kitchen_roles.js), stronger by its stars:
//     m meat/fish   — more hearts: +1 / +1 / +2 (one place only, the strongest);
//     v veg/fruit   — healing out of combat (5 s without damage): ½ heart every 10 / 7 / 5 s (12 s with any food);
//     g grain/bread — running and fighting burn the food slower: −15 / −25 / −35%;
//     s sweet       — faster walk: +4 / +7 / +10%;
//     hearty dishes (soup, stew, curry; "*") have both roles, the second at half strength for ★★.
//   The same role from two dishes does not add up, the strongest counts. In the second half of its time a dish gives half its
//   role and its hearts go one by one.
// - Three places with three different main groups: +1 heart «Полноценный стол».
// - The same dish again only after half of its time (then it refreshes its place). Full places: a new dish takes the weakest
//   or fading place, otherwise «Вы сыты».
// - Drinks never take a place: a drink lengthens every place by 10% (once per place); its own effects stay.
// - Snacks (less than 4 hunger points) take no place: they lengthen the weakest place by 1–2 minutes (twice per place).
// - Feast servings (AV_KD_FEAST) take no place: the eater and the guild mates within 16 blocks get «Пир» for 20 minutes:
//   +1 heart and healing ½ heart every 8 s.
// - One system with vanilla hunger: the hunger bar shows the food of the places (each place a third, by its time left; gold =
//   the share still in its full first half); running, jumping, fighting and digging burn the places' time instead of
//   drumsticks (AV_BURN_TICKS per vanilla drumstick); vanilla natural regeneration is off (gamerule) and the food heals
//   instead; with no food the bar stays at three drumsticks: no sprint, no healing, no starving.
// - The places are sent to our mod Tweaks for the panel left of the hotbar (1.9.0); without it nothing changes.
// The old diet effects (Haste, Strength, Resistance for groups of the last 10 meals, Weakness, «Приелось») are gone: the roles
// and «Полноценный стол» replace them.
// State: server persistent data by player UUID, av_kitchen/<uuid> = tasted dishes, av_hearts/<uuid> = the rest
// (kd_v 4: cryst = Crystal Hearts counted, slots = JSON of the places; feast = ticks of «Пир» left).
// A place: k family key, i item (panel icon), n description id, t tier, hb hearts by tier, mh meat hearts, h hearts now given
// at full (hb + mh of the strongest meat place only), g main group, g2 second group, hy hearty, d/r duration/left in ticks,
// dr drink used, sn snacks used, b/gn role badge and group name for the panel.
const AV_KITCHEN_OLD_MILESTONES = [5, 10, 20, 30, 45, 60, 80, 100, 125, 150, 180, 210];
const AV_KITCHEN_MIN_NUTRITION = 4;
// Milestones before 1.6.1 (kd_v 2); the kd_v 3 migration keeps the stages reached under them.
const AV_KITCHEN_V2_MILESTONES = [10, 15, 35, 50, 75, 100, 135, 165, 210, 250, 310, 360];
const AV_HEARTS_BASE = 8, AV_CRYST_MAX = 8, AV_SLOTS = 3;
const AV_SLOT_HEARTS = [0, 2, 3, 4];               // by tier ★, ★★, ★★★
const AV_SLOT_MIN = [0, 15, 20, 30];               // minutes of play by tier
const AV_STAGE_BONUS = 0.05;                       // +5% duration per gourmet stage
// Role strength by level 0..3 (level = stars, halved for a fading place or the second role of a hearty ★★ dish).
const AV_MEAT_HEARTS = [0, 1, 1, 2];               // meat role, by tier
const AV_REGEN_SEC = [12, 10, 7, 5];               // seconds per ½ heart: any food, veg ★ / ★★ / ★★★
const AV_GRAIN = [0, 0.15, 0.25, 0.35];            // less burning by running and fighting
const AV_SWEET = [0, 0.04, 0.07, 0.10];            // faster walk
const AV_QUIET_TICKS = 100;                        // no healing for 5 s after damage
// Place time burnt per 4 exhaustion (one vanilla drumstick): 7.5 s. Sprinting (~8 drumsticks a minute in vanilla) makes the
// food go about twice as fast, ordinary play with some running about 1.4 times (balance, ЕДА_2.0.md section 9).
const AV_BURN_TICKS = 150;
const AV_HUNGER_FLOOR = 3;                         // drumsticks with no food: no sprint (needs 7), no starving
const AV_DRINK_ADD = 0.10, AV_SNACKS_PER_PLACE = 2, AV_FEAST_RANGE = 16;
const AV_FEAST_TICKS = 24000, AV_FEAST_REGEN = 8;  // «Пир»: 20 minutes, ½ heart every 8 s
const AV_ROLES = {
  m: { name: 'мясо и рыба', what: 'больше сердец', icon: 'minecraft:health_boost', hud: 'meat' },
  v: { name: 'овощи и фрукты', what: 'лечение вне боя', icon: 'minecraft:regeneration', hud: 'veg' },
  g: { name: 'хлеб и злаки', what: 'еда горит медленнее', icon: 'minecraft:saturation', hud: 'bread' },
  s: { name: 'сладкое', what: 'быстрее шаг', icon: 'minecraft:speed', hud: 'sweet' } };
const AV_ROLE_ORDER = ['m', 'v', 'g', 's', 'd'];
const AV_ROLE_LIST_NAME = { m: 'мясо и рыба', v: 'овощи и фрукты', g: 'хлеб и злаки', s: 'сладкое', d: 'напитки' };
const AV_RANKS = [
  { stage: 1, name: 'Поварёнок', reward: 'numismatics:bevel 2' }, { stage: 3, name: 'Кашевар', reward: 'numismatics:cog 1' },
  { stage: 5, name: 'Повар', reward: 'numismatics:cog 2' }, { stage: 7, name: 'Повар артели', reward: 'numismatics:cog 4' },
  { stage: 9, name: 'Шеф-повар', reward: 'numismatics:crown 1' }, { stage: 11, name: 'Гурман', reward: 'numismatics:crown 2' },
  { stage: 12, name: 'Легенда кухни', reward: 'numismatics:crown 4' }];
const AV_DataComponents = Java.loadClass('net.minecraft.core.component.DataComponents');
const AV_KH_CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag');
// 1.9.0: food places beside the hotbar, drawn by our mod Tweaks (avgustov.tweaks.hud.FoodHud). No Tweaks or an old client: nothing changes.
const AV_KH_Hud = (function () { try { return Java.loadClass('avgustov.tweaks.hud.FoodHud'); } catch (x) { return null; } })();
// Per player, not saved: server tick of the last damage, healing progress in seconds, sweet speed applied.
const AV_KH_LIVE = {};
function avLive(p) { var k = String(p.uuid); return AV_KH_LIVE[k] || (AV_KH_LIVE[k] = { hurt: -1000, heal: 0, speed: -1 }); }
function avNow(server) { try { return server.getTickCount(); } catch (x) { return 0; } }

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
// Role string of a dish: main letter, second letter, '*' hearty. Unknown food: by its diet groups.
function avRole(key) {
  var r = (typeof AV_KR !== 'undefined') && (AV_KR[key] || AV_KR[avDishKey(key)]);
  if (r) return String(r);
  var g = avDishGroups(key);
  return g & 16 ? 'd' : g & 1 ? 'm' : g & 8 ? 's' : g & 4 ? 'g' : 'v';
}
// Value of a role table at a level 0..3, between the steps for half levels.
// a dish with a role from the generator is a drink only by that role: create_things_and_misc:slime_cake has the drink
// animation but is a cake (22.12.2026). The animation decides only for items the generator does not know.
function avIsDrink(key, item) {
  var r = (typeof AV_KR !== "undefined") && (AV_KR[key] || AV_KR[avDishKey(key)]);
  if (r) return String(r) === "d";
  return avRole(key) === "d" || String(item.getUseAnimation()).toLowerCase() === "drink";
}
function avRoleVal(table, level) {
  var l = Math.max(0, Math.min(3, level)), i = Math.floor(l);
  return i >= 3 ? table[3] : table[i] + (table[i + 1] - table[i]) * (l - i);
}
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
// ---- places of food ----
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
// The meat role does not add up: only the strongest meat place (ties: the longer one) adds its meat hearts to h.
function avMeatAssign(a) {
  var best = -1;
  a.forEach(function (sl, i) {
    if (sl.hb === undefined) sl.hb = sl.h || 0; // places from 1.8.0
    if (!(sl.mh > 0)) return;
    if (best < 0 || sl.mh > a[best].mh || (sl.mh === a[best].mh && sl.r > a[best].r)) best = i;
  });
  a.forEach(function (sl, i) { sl.h = sl.hb + (i === best ? sl.mh : 0); });
}
function avSlotsSave(st, a) { avMeatAssign(a); st.putString('slots', JSON.stringify(a)); }
function avFading(sl) { return sl.r < sl.d / 2; }
// Hearts a place gives now: all of them for the first half, then they go one by one.
function avSlotNow(sl) {
  if (sl.r <= 0) return 0;
  var half = sl.d / 2;
  if (sl.r >= half) return sl.h;
  return Math.ceil(sl.h * sl.r / half);
}
// «Полноценный стол»: three places with three different main groups.
function avFullTable(a) {
  if (a.length < 3) return false;
  var seen = {};
  a.forEach(function (sl) { if (sl.r > 0 && sl.g) seen[sl.g] = true; });
  return Object.keys(seen).length >= 3;
}
// Role levels now (0..3, the strongest place counts): level = stars × share (second role of a hearty ★★ dish: half) × fade.
function avLevels(a) {
  var lv = { m: 0, v: 0, g: 0, s: 0 };
  a.forEach(function (sl) {
    if (sl.r <= 0) return;
    var fade = avFading(sl) ? 0.5 : 1;
    if (sl.g && lv[sl.g] !== undefined) lv[sl.g] = Math.max(lv[sl.g], sl.t * fade);
    if (sl.g2 && sl.hy && lv[sl.g2] !== undefined) lv[sl.g2] = Math.max(lv[sl.g2], sl.t * (sl.t >= 3 ? 1 : 0.5) * fade);
  });
  return lv;
}
function avFeastLeft(st) { return st.getInt('feast'); }
function avHeartsOf(st, a) {
  var h = AV_HEARTS_BASE + st.getInt('cryst');
  a.forEach(function (sl) { h += avSlotNow(sl); });
  if (avFullTable(a)) h += 1;
  if (avFeastLeft(st) > 0) h += 1;
  return h;
}
function avHearts(server, player) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  return avHeartsOf(st, avSlots(st));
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
function avClock(ticks) { var s = Math.max(0, Math.ceil(ticks / 20)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
function avSlotText(sl) {
  var role = AV_ROLES[sl.g];
  return [{ translate: sl.n || sl.k, color: 'yellow' }, { text: ' ' + avStars(sl.t) + ' +' + avSlotNow(sl) + ' ❤' + (role ? ', ' + role.what : '') + ' · ' + avClock(sl.r), color: 'gray' }];
}
function avSlotsBar(st) {
  var a = avSlots(st), out = [{ text: 'Сытость: ', color: 'gold' }];
  for (var i = 0; i < AV_SLOTS; i++) {
    if (i) out.push({ text: ' | ', color: 'dark_gray' });
    out = out.concat(a[i] ? avSlotText(a[i]) : [{ text: '—', color: 'dark_gray' }]);
  }
  if (avFullTable(a)) out.push({ text: ' · Полноценный стол +1 ❤', color: 'green' });
  if (avFeastLeft(st) > 0) out.push({ text: ' · Пир +1 ❤ ' + avClock(avFeastLeft(st)), color: 'gold' });
  return out;
}
// What the roles give right now, in words (for /сердца and the journal).
function avRolesNow(a, feast) {
  var lv = avLevels(a), out = [];
  var meat = 0;
  a.forEach(function (sl) { if (sl.h > sl.hb && sl.r > 0) meat = sl.h - sl.hb; });
  if (meat) out.push('мясо +' + meat + ' ❤');
  if (a.length || feast) {
    var every = a.length ? avRoleVal(AV_REGEN_SEC, lv.v) : 99;
    if (feast) every = Math.min(every, AV_FEAST_REGEN);
    out.push('лечение ½ ❤ за ' + Math.round(every * 10) / 10 + ' с');
  }
  if (lv.g > 0) out.push('еда горит на ' + Math.round(avRoleVal(AV_GRAIN, lv.g) * 100) + '% медленнее');
  if (lv.s > 0) out.push('шаг +' + Math.round(avRoleVal(AV_SWEET, lv.s) * 100) + '%');
  return out;
}
function avHudSend(player, st) {
  if (!AV_KH_Hud || !player) return;
  try { AV_KH_Hud.send(player, String(st.getString('slots') || '[]')); } catch (x) {}
}
// A dish takes a place. Returns { ok, why, wait } and saves the places (dry: only says what would happen); hearts are
// applied by the caller. why: new, refresh, replace; refused: again (the same dish in its first half), full.
function avSlotEat(server, player, key, descId, dry) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  var fk = avDishKey(key), tier = Math.min(3, Math.max(1, avDishTier(fk)));
  var dur = Math.round(AV_SLOT_MIN[tier] * 1200 * (1 + avDurBonus(avStages(server, player))));
  var role = avRole(key), g = role.charAt(0), g2 = role.length > 1 && role.charAt(1) !== '*' ? role.charAt(1) : '', hy = role.indexOf('*') >= 0;
  var meat = g === 'm' ? AV_MEAT_HEARTS[tier] : (hy && g2 === 'm' && tier >= 3 ? AV_MEAT_HEARTS[tier] : 0);
  var sl = { k: fk, i: key, n: descId, t: tier, hb: AV_SLOT_HEARTS[tier], mh: meat, h: AV_SLOT_HEARTS[tier] + meat, g: g, d: dur, r: dur };
  if (g2) sl.g2 = g2;
  if (hy) sl.hy = 1;
  if (AV_ROLES[g]) { sl.b = AV_ROLES[g].icon; sl.gn = hy ? 'soup' : AV_ROLES[g].hud; }
  var a = avSlots(st);
  avMeatAssign(a);
  for (var i = 0; i < a.length; i++) if (a[i].k === fk) {
    if (!avFading(a[i])) return { ok: false, why: 'again', wait: a[i].r - a[i].d / 2, at: i };
    if (!dry) { a[i] = sl; avSlotsSave(st, a); }
    return { ok: true, why: 'refresh' };
  }
  if (a.length < AV_SLOTS) { if (!dry) { a.push(sl); avSlotsSave(st, a); } return { ok: true, why: 'new' }; }
  var w = 0;
  for (var j = 1; j < a.length; j++) if (avSlotNow(a[j]) < avSlotNow(a[w]) || (avSlotNow(a[j]) === avSlotNow(a[w]) && a[j].r < a[w].r)) w = j;
  if (avFading(a[w]) || sl.h > avSlotNow(a[w])) { if (!dry) { a[w] = sl; avSlotsSave(st, a); } return { ok: true, why: 'replace' }; }
  var free = a[0].r - a[0].d / 2;
  a.forEach(function (x) { free = Math.min(free, x.r - x.d / 2); });
  return { ok: false, why: 'full', wait: free, at: w };
}
// A drink: every place +10% of its time, once per place.
function avDrink(server, player) {
  var st = avHeartState(server, player), a = avSlots(st), n = 0;
  a.forEach(function (sl) { if (!sl.dr && sl.r > 0) { sl.r = Math.min(sl.d, sl.r + Math.round(sl.d * AV_DRINK_ADD)); sl.dr = 1; n++; } });
  if (n) avSlotsSave(st, a);
  return n;
}
// A snack: the weakest place +1..2 minutes (by hunger points 1..3), at most AV_SNACKS_PER_PLACE times per place.
// Returns ticks added, 0 with no places, -1 when every place has had its snacks.
function avSnack(server, player, nutrition) {
  var st = avHeartState(server, player), a = avSlots(st);
  if (!a.length) return 0;
  var w = -1;
  for (var j = 0; j < a.length; j++) if ((a[j].sn || 0) < AV_SNACKS_PER_PLACE && (w < 0 || a[j].r < a[w].r)) w = j;
  if (w < 0) return -1;
  var add = Math.round((1 + Math.min(2, Math.max(0, nutrition - 1)) / 2) * 1200);
  a[w].r = Math.min(a[w].d, a[w].r + add);
  a[w].sn = (a[w].sn || 0) + 1;
  avSlotsSave(st, a);
  return add;
}
// The vanilla hunger bar follows the places (see the head of the file).
function avHungerShow(player, a) {
  try {
    var fd = player.getFoodData(), sum = 0, full = 0;
    a.forEach(function (sl) { if (sl.r > 0) { sum += Math.min(1, sl.r / sl.d); if (!avFading(sl)) full++; } });
    var food = a.length ? Math.max(AV_HUNGER_FLOOR, Math.min(20, Math.round(AV_HUNGER_FLOOR + (20 - AV_HUNGER_FLOOR) * sum / AV_SLOTS))) : AV_HUNGER_FLOOR;
    fd.setFoodLevel(food);
    fd.setSaturation(Math.min(food, 20 * full / AV_SLOTS));
  } catch (x) {}
}
// Speed of the sweet role: an attribute modifier, changed only when it changes.
function avSweetApply(server, player, level) {
  var live = avLive(player), v = Math.round(avRoleVal(AV_SWEET, level) * 1000) / 1000;
  if (Math.abs(v - live.speed) < 0.001) return;
  live.speed = v;
  server.runCommandSilent('attribute ' + player.username + ' minecraft:generic.movement_speed modifier remove avgustov:food_sweet');
  if (v > 0) server.runCommandSilent('attribute ' + player.username + ' minecraft:generic.movement_speed modifier add avgustov:food_sweet ' + v + ' add_multiplied_base');
}
// Once a second per player: time goes (and burns with exhaustion), hearts fade, roles work, the hunger bar follows.
function avSlotsTick(server, player) {
  var st = avHeartState(server, player);
  var a = avSlots(st), live = avLive(player);
  var exh = 0;
  try { var fd = player.getFoodData(); exh = fd.getExhaustionLevel(); fd.setExhaustion(0); } catch (x) {}
  if (!(exh > 0) || player.isCreative() || player.isSpectator()) exh = 0;
  var lv0 = avLevels(a);
  var burn = Math.round(exh / 4 * AV_BURN_TICKS * (1 - avRoleVal(AV_GRAIN, lv0.g)));
  var gone = [];
  a.forEach(function (sl) { sl.r -= 20 + burn; if (sl.r <= 0) gone.push(sl); });
  a = a.filter(function (sl) { return sl.r > 0; });
  if (a.length || gone.length) avSlotsSave(st, a);
  var feast = avFeastLeft(st), feastEnd = false;
  if (feast > 0) { feast = Math.max(0, feast - 20); st.putInt('feast', feast); feastEnd = feast === 0; }
  var lv = avLevels(a);
  var h = avHeartsOf(st, a);
  if (h !== st.getInt('applied')) avHeartsApply(server, player);
  avSweetApply(server, player, lv.s);
  avHungerShow(player, a);
  // healing from food: 5 s after the last damage, ½ heart every 12 s with any food, down to 5 s with veg ★★★; «Пир» 8 s
  if ((a.length || feast > 0) && player.getHealth() < player.getMaxHealth() && avNow(server) - live.hurt >= AV_QUIET_TICKS && !player.isDeadOrDying()) {
    var every = a.length ? avRoleVal(AV_REGEN_SEC, lv.v) : 99;
    if (feast > 0) every = Math.min(every, AV_FEAST_REGEN);
    live.heal += 1;
    if (live.heal >= every) { live.heal -= every; player.heal(1); }
  } else live.heal = 0;
  if (gone.length || (a.length && player.tickCount % 100 === 0)) avHudSend(player, st);
  gone.forEach(function (sl) {
    server.runCommandSilent('title ' + player.username + ' actionbar ' + JSON.stringify([{ text: 'Сытость прошла: ', color: 'red' }, { translate: sl.n || sl.k, color: 'yellow' },
      { text: ' · сердец ' + h + ' — пора поесть', color: 'gray' }]));
  });
  if (feastEnd) server.runCommandSilent('title ' + player.username + ' actionbar ' + JSON.stringify([{ text: 'Пир закончился', color: 'gold' }, { text: ' · сердец ' + h, color: 'gray' }]));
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
    s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify([{ text: 'Пир: ', color: 'gold' }, { text: feastFrom + ' угостил: ', color: 'gray' },
      { translate: descId, color: 'yellow' }, { text: ' ' + avStars(tier) + ' +' + tier + ' очк. · +1 ❤ и лечение на 20 мин', color: 'gray' }]));
  }
  return { pts: pts, tier: tier, next: avNextMilestone(pts, avStages(s, player)) };
}

// Guild mates of the player within AV_FEAST_RANGE blocks (FTB Teams party), without the player.
const AV_KH_Teams = (function () { try { return Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI'); } catch (x) { return null; } })();
function avTeamNear(s, player) {
  var out = [];
  if (!AV_KH_Teams) return out;
  try {
    var opt = AV_KH_Teams.api().getManager().getTeamForPlayer(player);
    if (!opt.isPresent() || !opt.get().isPartyTeam()) return out;
    var it = opt.get().getMembers().iterator();
    while (it.hasNext()) {
      var mate = s.getPlayerList().getPlayer(it.next());
      if (!mate || String(mate.uuid) === String(player.uuid)) continue;
      if (String(mate.level.dimension) !== String(player.level.dimension) || mate.distanceToSqr(player) > AV_FEAST_RANGE * AV_FEAST_RANGE) continue;
      out.push(mate);
    }
  } catch (x) { console.warn('[avgustov] feast team: ' + x); }
  return out;
}
// «Пир» for one player: +1 heart and healing for 20 minutes (a new serving starts the 20 minutes again).
function avFeastGive(s, player) {
  var st = avHeartState(s, player);
  avHeartsMigrate(st);
  st.putInt('feast', AV_FEAST_TICKS);
  return avHeartsApply(s, player);
}
// A feast serving: «Пир» for the eater and the guild mates nearby; the mates also get the gourmet points.
function avFeastShare(s, player, key, descId) {
  var mates = avTeamNear(s, player);
  mates.forEach(function (mate) {
    var hm = avFeastGive(s, mate);
    if (!avCreditDish(s, mate, key, descId, player.username))
      avBar(s, mate.username, [{ text: 'Пир: ', color: 'gold' }, { text: player.username + ' накрыл стол · +1 ❤ и лечение на 20 мин · сердец ' + hm, color: 'gray' }]);
  });
  return mates.length;
}
function avBar(s, n, bar) { s.runCommandSilent('title ' + n + ' actionbar ' + JSON.stringify(bar)); }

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
  var role = avRole(key), st = avHeartState(s, player);
  avHeartsMigrate(st);
  var big = food.nutrition() >= AV_KITCHEN_MIN_NUTRITION;
  var got = big ? avCreditDish(s, player, key, descId, null) : null;
  var news = got ? [{ text: 'Новое блюдо +' + got.tier + ' очк. · ', color: 'gold' }] : [];
  if (avIsDrink(key, item)) {
    var nd = avDrink(s, player);
    avHungerShow(player, avSlots(st)); avHudSend(player, st);
    avBar(s, n, news.concat([{ translate: descId, color: 'yellow' }, { text: nd ? ' · запили: еда продлена на 10%' : avSlots(st).length ? ' · еда уже запита' : ' · мест еды нет, запивать нечего', color: 'gray' }]));
    return;
  }
  if (!big) {
    var add = avSnack(s, player, food.nutrition());
    avHungerShow(player, avSlots(st)); avHudSend(player, st);
    avBar(s, n, [{ translate: descId, color: 'yellow' }, { text: add > 0 ? ' · перекус: еда продлена на ' + Math.round(add / 600) / 2 + ' мин'
      : add < 0 ? ' · перекус: еда уже подкреплена, нужно настоящее блюдо' : ' · перекус: мест еды нет, сытость не растёт', color: 'gray' }]);
    return;
  }
  if (AV_KD_FEAST[key]) {
    var mates = avFeastShare(s, player, key, descId);
    var hf = avFeastGive(s, player);
    avHungerShow(player, avSlots(st)); avHudSend(player, st);
    avBar(s, n, news.concat([{ translate: descId, color: 'yellow' }, { text: ' · Пир: +1 ❤ и лечение на 20 мин' + (mates ? ', и ещё ' + mates + ' из гильдии' : '') + ' · сердец ' + hf, color: 'gold' }]));
    return;
  }
  var before = st.getInt('applied');
  var slot = avSlotEat(s, player, key, descId);
  var h = avHeartsApply(s, player);
  avHungerShow(player, avSlots(st));
  avHudSend(player, st);
  var bar;
  if (!slot.ok) {
    // Normally the eating is stopped before it starts (LivingEntityUseItemEvent.Start below). Eaten anyway (another mod fed
    // the player): the food is not wasted, it lengthens a place — the same dish, or the weakest place by a quarter.
    var a2 = avSlots(st), p2 = a2[slot.at], add2 = 0;
    if (p2) { add2 = Math.min(p2.d - p2.r, Math.round(p2.d * (slot.why === 'again' ? 0.5 : 0.25))); p2.r += add2; avSlotsSave(st, a2); avHungerShow(player, a2); avHudSend(player, st); }
    bar = [{ translate: descId, color: 'yellow' }, { text: add2 > 0 ? ' · места заняты, еда продлена на ' + avMin(add2) + ' мин' : ' · места заняты, еда и так свежая', color: 'gray' }];
  } else {
    var mine = null;
    avSlots(st).forEach(function (x) { if (x.k === avDishKey(key)) mine = x; });
    bar = [{ translate: descId, color: 'yellow' }];
    if (mine) bar.push({ text: ' ' + avStars(mine.t) + ' +' + avSlotNow(mine) + ' ❤' + (AV_ROLES[mine.g] ? ', ' + AV_ROLES[mine.g].what : '') + ' · ' + avMin(mine.r) + ' мин', color: 'gray' });
    bar.push({ text: ' · сердец ' + h, color: h > before ? 'red' : 'gray' });
    if (avFullTable(avSlots(st))) bar.push({ text: ' · Полноценный стол', color: 'green' });
  }
  avBar(s, n, news.concat(bar));
});

// Once a second per player: food fades, roles work, the hunger bar follows.
PlayerEvents.tick(function (e) {
  var p = e.player;
  if (!p || p.level.isClientSide() || p.tickCount % 20 !== 0) return;
  try { avSlotsTick(e.server, p); } catch (x) { console.warn('[avgustov] hearts tick: ' + x); }
});
// Damage stops the healing for 5 s (server ticks: a respawned player is a new entity with its own tickCount).
EntityEvents.afterHurt(function (e) {
  try { var v = e.entity; if (v && v.isPlayer() && Number(e.damage) > 0) avLive(v).hurt = avNow(v.getServer()); } catch (x) {}
});
// Vanilla healing from a full hunger bar is off: the food heals (decision 21.12.2026). A world setting, the script keeps it.
ServerEvents.loaded(function (e) {
  try { e.server.runCommandSilent('gamerule naturalRegeneration false'); } catch (x) { console.warn('[avgustov] gamerule: ' + x); }
});

// A dish that no place would take is not eaten at all (22.12.2026, main chat: «пропадает зря»): the start of eating is
// cancelled with a hint. The client of the player may already play the eating: the inventory is sent again afterwards.
function avRefuseText(slot) {
  return slot.why === 'again' ? [{ text: 'Это блюдо ещё держится', color: 'red' }, { text: ' · снова через ' + avMin(slot.wait) + ' мин, подробно: /сердца', color: 'gray' }]
    : [{ text: 'Места заняты', color: 'red' }, { text: ' · свободно через ' + avMin(slot.wait) + ' мин, подробно: /сердца', color: 'gray' }];
}
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Start', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide() || ent.isCreative()) return;
    var it = e.getItem();
    if (!it || it.isEmpty()) return;
    var food = it.get(AV_DataComponents.FOOD);
    if (food == null || food.nutrition() < AV_KITCHEN_MIN_NUTRITION) return;
    var key = String(it.getItem().builtInRegistryHolder().key().location());
    if (avIsDrink(key, it) || AV_KD_FEAST[key]) return;
    var s = ent.getServer();
    if (!s) return;
    var slot = avSlotEat(s, ent, key, String(it.getDescriptionId()), true);
    if (slot.ok) return;
    e.setCanceled(true);
    avBar(s, ent.username, avRefuseText(slot));
    s.scheduleInTicks(40, function () { try { ent.containerMenu.sendAllDataToRemote(); ent.inventoryMenu.sendAllDataToRemote(); } catch (x) {} });
  } catch (x) { console.warn('[avgustov] eat start: ' + x); }
});

// Drinks without a food component (water, juices, potions, milk) lengthen the food too.
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide()) return;
    var st = e.getItem();
    if (!st || st.isEmpty() || st.get(AV_DataComponents.FOOD) != null) return;
    if (String(st.getUseAnimation()).toLowerCase() !== 'drink') return;
    var s = ent.getServer();
    if (!s) return;
    var nd = avDrink(s, ent), hs = avHeartState(s, ent);
    avHudSend(ent, hs);
    if (nd) avBar(s, ent.username, [{ text: 'Запили: еда продлена на 10%', color: 'gray' }]);
  } catch (x) { console.warn('[avgustov] drink: ' + x); }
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

// Death empties the places of food (Valheim); nothing permanent is lost. «Пир» stays.
EntityEvents.death(function (e) {
  var ent = e.entity;
  if (!ent.isPlayer() || !e.server) return;
  var st = avHeartState(e.server, ent);
  avHeartsMigrate(st);
  if (avSlots(st).length) st.putBoolean('lost_msg', true);
  avSlotsSave(st, []);
  avHudSend(ent, st);
});

PlayerEvents.loggedIn(function (e) {
  var s = e.server, p = e.player;
  avKitchenSync(s, p);
  var st = avHeartState(s, p);
  avHeartsMigrate(st);
  avLive(p).speed = -1;
  avHeartsApply(s, p);
  avRankCheck(s, p);
  avHungerShow(p, avSlots(st));
  avHudSend(p, st);
  if (st.getBoolean('v4_msg')) st.remove('v4_msg');
  if (!st.getBoolean('v5_msg')) {
    st.putBoolean('v5_msg', true);
    p.tell(Text.of('Еда 2.0: у блюд есть роли — мясо даёт больше сердец, овощи лечат вне боя, хлеб и злаки держат сытость дольше, сладкое ускоряет шаг. ' +
      'Три разные группы — +1 сердце. Напитки и перекусы продлевают еду. Полоска голода теперь показывает вашу сытость, бег и бой сжигают еду, лечит еда. Подробно: /сердца').gold());
  }
});
PlayerEvents.respawned(function (e) {
  var s = e.server, p = e.player;
  avLive(p).speed = -1;
  avLive(p).hurt = -1000;
  var h = avHeartsApply(s, p);
  var fromEnd = false;
  try { fromEnd = e.isEndConquered(); } catch (x) {}
  if (!fromEnd) p.setHealth(h * 2);
  var st = avHeartState(s, p);
  avHungerShow(p, avSlots(st));
  avHudSend(p, st);
  if (st.getBoolean('lost_msg')) {
    st.remove('lost_msg');
    avHeartsTitle(s, p.username, 'Сытость пропала', 'dark_red', 'Сердец: ' + h + ' · поешьте, чтобы вернуть сердца');
  }
});

// "Журнал гурмана": a written book with the progress, the roles of food, hunger and the dishes not tried yet.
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
  add(avLit('§l' + AV_JOURNAL_TITLE + '§r\n' + p.username + '\nЗвание: ' + (rank ? rank.name : '—') + '\nСердец: ' + h +
    ' (постоянных ' + (AV_HEARTS_BASE + st.getInt('cryst')) + ')\nСытость:' + sl +
    (avFullTable(slots) ? '\n§2Полноценный стол +1§r' : '') + (avFeastLeft(st) > 0 ? '\n§6Пир +1, ' + avMin(avFeastLeft(st)) + ' мин§r' : '') +
    '\nОчков: ' + pts + (next ? ', до ступени ' + (next - pts) : '') + '\nЕда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
    '\nБлюд: ' + tried + ' из ' + dishes));
  add(avLit('§lСердца§r\nПостоянно 8 и кристальные сердца (до +' + AV_CRYST_MAX + ').\n\nТри места под блюда:\n★ +2, 15 мин\n★★ +3, 20 мин\n★★★ +4, 30 мин\n\n' +
    'Вторую половину срока сердца уходят по одному. Смерть — места пустеют.'));
  add(avLit('§lМеста§r\nТо же блюдо снова — после половины срока.\n\nМеста заняты: новое блюдо встаёт на место слабого.\n\n' +
    '§lОчки§r за новое блюдо: ★ 1, ★★ 2, ★★★ 3. Каждая ступень — еда держится на 5% дольше, до +60%.'));
  add(avLit('§lРоли еды§r\nГлавная группа блюда даёт бонус, ★ / ★★ / ★★★:\n§4Мясо, рыба§r\n+1 / +1 / +2 ❤\n§2Овощи, фрукты§r\nлечение вне боя:\n½ ❤ за 10 / 7 / 5 с\n' +
    '§6Хлеб, злаки§r\nеда горит медленнее:\n−15 / 25 / 35%\n§dСладкое§r\nшаг +4 / 7 / 10%'));
  add(avLit('§lСтол§r\nСуп и рагу (★★ и выше) дают обе роли, у ★★ вторая вполсилы.\n\nОдинаковые роли не складываются: берётся сильнейшая.\n\n' +
    '§2Полноценный стол§r: три места, три разные группы — +1 ❤.'));
  add(avLit('§lПир§r\nПорция пира места не занимает. Вам и гильдии в ' + AV_FEAST_RANGE + ' блоках: +1 ❤ и лечение ½ ❤ за 8 с на 20 мин.\n\n' +
    '§lНапитки§r\n+10% срока всем местам, одно запивание на блюдо.\n\n§lПерекусы§r\nягоды, печенье: +1–2 мин слабому месту, по 2 на место.'));
  add(avLit('§lГолод§r\nПолоска голода — ваша сытость, каждое место даёт треть.\n\nБег, прыжки, бой и копание сжигают срок еды.\n\n' +
    'Лечит еда: через 5 с без урона ½ ❤ за 12 с.\n\nБез еды: 3 окорочка, нет бега и лечения, от голода не умирают.'));
  var groups = {};
  Object.keys(AV_KD).forEach(function (k) {
    var d = AV_KD[k];
    if (!(d[0] > 0) || avDishKey(k) !== k || tasted.contains(k)) return;
    var r = avRole(k).charAt(0);
    (groups[r] = groups[r] || []).push(k);
  });
  var budget = 92;
  AV_ROLE_ORDER.forEach(function (r) {
    var ids = groups[r]; if (!ids || budget <= 0) return;
    ids.sort(function (a, b) { return AV_KD[b][0] - AV_KD[a][0] || (a < b ? -1 : 1); });
    for (var off = 0; off < ids.length && budget > 0; off += 7) {
      var page = avLit('§lНе пробовали: ' + AV_ROLE_LIST_NAME[r] + '§r\n');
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
    var a = avSlots(st), feast = avFeastLeft(st);
    p.tell(Text.of('Сердец: ' + h + ' (постоянных ' + (AV_HEARTS_BASE + st.getInt('cryst')) + ', кристальных ' + st.getInt('cryst') + ' из ' + AV_CRYST_MAX + ')' +
      ' · очков гурмана: ' + pts + (next ? ' · следующая ступень на ' + next : '') + ' · еда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
      (rank ? ' · звание «' + rank.name + '»' : '') + ' · подробно: /гурман').gold());
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(avSlotsBar(st)));
    var roles = avRolesNow(a, feast > 0);
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([{ text: 'Роли сейчас: ', color: 'gold' },
      { text: roles.length ? roles.join(' · ') : 'нет — поешьте', color: roles.length ? 'white' : 'gray' }]));
    var groups = {};
    a.forEach(function (sl) { if (sl.g && AV_ROLES[sl.g]) groups[sl.g] = true; });
    var missing = ['m', 'v', 'g', 's'].filter(function (g) { return !groups[g]; }).map(function (g) { return AV_ROLES[g].name; });
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(avFullTable(a)
      ? [{ text: 'Полноценный стол: ', color: 'gold' }, { text: 'есть, +1 ❤', color: 'green' }]
      : [{ text: 'Полноценный стол: ', color: 'gold' }, { text: 'нет · нужны три места с разными группами, ещё нет: ' + missing.join(', '), color: 'gray' }]));
    p.tell(Text.of('Голод: полоска показывает сытость от мест, каждое — треть. Бег, прыжки, бой и копание сжигают еду быстрее, ' +
      'срок идёт, только пока вы в игре. Лечит еда: через 5 с без урона ½ ❤ за 12 с, овощи быстрее. ' +
      'Без еды полоска на трёх окорочках: нет бега и лечения, но от голода не умирают. Напитки продлевают места на 10%, перекусы — слабое место на 1–2 мин.').gray());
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
