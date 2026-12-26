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
//     v veg/fruit   — healing out of combat (5 s without damage): 5% of the health every 10 / 7 / 5 s (12 s with any food);
//     g grain/bread — running and fighting burn the food slower: −15 / −25 / −35%;
//     s sweet       — faster walk: +4 / +7 / +10%;
//     hearty dishes (soup, stew, curry; "*") have both roles, the second at half strength for ★★.
//   The same role from two dishes does not add up, the strongest counts. In the second half of its time a dish gives half its
//   role and its hearts go one by one.
// - Three places with three different main groups: +1 heart «Полноценный стол».
// - The same dish again only after half of its time (then it refreshes its place). Full places: a new dish takes a place in its
//   second half (same group first, else the least time left); all fresh: only a strictly stronger dish replaces the weakest.
// - Drinks never take a place: a drink lengthens every place by 10% (once per place); its own effects stay.
// - Snacks (less than 4 hunger points) take no place: they lengthen the weakest place by 1–2 minutes (twice per place).
// - Feast servings (AV_KD_FEAST) take the fourth place «Пир» (22.12.2026, live server: «пир можно есть бесконечно, толком
//   ничего не даёт»): the dish, its stars' hearts (+2/+3/+4, meat more), its role at full strength, healing as veg ★★★, for
//   30 minutes; again only in its second half. Only the eater gets it, not the guild.
// - Vanilla hunger works as usual (22.12.2026, live server: «можно есть бесконечно», the backpack feeding upgrade ate all the
//   food): food fills the bar, nobody eats at 20. Every drumstick or saturation point the bar loses burns AV_BURN_TICKS of
//   the places' time too. Vanilla natural regeneration is off (gamerule) and the food heals instead.
// - A bite heals at once, under blows too (23.12.2026, live server, a dragon fight: «не можем нормально отъедаться, даже
//   золотыми яблоками»): 2/3/4 hearts by stars, a snack 1, 1 heart a second. A wounded player (2 hearts missing) eats
//   always, with a full bar and full places. Food that vanilla lets eat at any time is never refused; golden apples are a
//   medicine: they take no place, heal 4 / 8 hearts besides their own effects.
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
const AV_REGEN_SEC = [12, 10, 7, 5];               // seconds per 5% of the health: any food, veg ★ / ★★ / ★★★
const AV_GRAIN = [0, 0.15, 0.25, 0.35];            // less burning by running and fighting
const AV_SWEET = [0, 0.04, 0.07, 0.10];            // faster walk
const AV_QUIET_TICKS = 100;                        // no healing for 5 s after damage
// Place time burnt per 4 exhaustion (one vanilla drumstick): 7.5 s. Sprinting (~8 drumsticks a minute in vanilla) makes the
// food go about twice as fast, ordinary play with some running about 1.4 times (balance, ЕДА_2.0.md section 9).
const AV_BURN_TICKS = 150;
// 25.12.2026 (live server: «голод падает так долго, что у меня часто бывает только 1 вид еды съедено»): one dish filled the bar and
// its saturation held it for 7–13 minutes, half the time of a place, so the other two places stayed empty. The saturation the
// bar may keep now goes by the places filled (0..3): with a free place the bar falls at once, three different dishes hold it.
const AV_SAT_CAP = [4, 4, 8, 20]; // model: 1.95 → 2.72 places filled on average, a tenth more food
const AV_HUNGER_FLOOR = 3;                         // drumsticks with no food: no sprint (needs 7), no starving
const AV_DRINK_ADD = 0.10, AV_SNACKS_PER_PLACE = 2, AV_FEAST_RANGE = 16;
const AV_FEAST_TICKS = 36000, AV_FEAST_REGEN = 5;  // «Пир»: 30 minutes, 5% every 5 s (as veg ★★★)
// A bite heals (health points = ½ heart): by stars, snack = [0]; the rate per second; what may wait at most.
const AV_BITE_HP = [2, 4, 6, 8], AV_BITE_RATE = 2, AV_BITE_MAX = 16, AV_WOUND_HP = 4;
const AV_MEDICINE = { 'minecraft:golden_apple': 8, 'minecraft:enchanted_golden_apple': 16 };
const AV_ROLES = {
  m: { name: 'мясо и рыба', what: 'больше сердец', icon: 'minecraft:health_boost', hud: 'meat' },
  v: { name: 'овощи и фрукты', what: 'лечение вне боя', icon: 'minecraft:regeneration', hud: 'veg' },
  g: { name: 'хлеб и злаки', what: 'еда горит медленнее', icon: 'minecraft:saturation', hud: 'bread' },
  s: { name: 'сладкое', what: 'быстрее шаг', icon: 'minecraft:speed', hud: 'sweet' } };
const AV_ROLE_ORDER = ['m', 'v', 'g', 's', 'd'];
// 1.9.3 (22.12.2026): a dish has up to three roles (tools/kitchen_roles.js, by its recipe). Strength of the second and the
// third role by stars (★ second only): a hearty dish («*») keeps its second role at full strength (★★ at half).
const AV_ROLE2 = [0, 0.4, 0.6, 0.8], AV_ROLE3 = [0, 0, 0.4, 0.5];
const AV_SLOT_MIN_RICH = [0, 15, 30, 40];          // minutes of a dish with three roles (★★ and up)
// the strength of each role of a place: { g: share }; the main one 1
function avSlotShares(sl) {
  var o = {};
  if (sl.g) o[sl.g] = 1;
  if (sl.g2 && o[sl.g2] === undefined) o[sl.g2] = sl.hy ? (sl.t >= 3 ? 1 : 0.5) : AV_ROLE2[sl.t] || 0;
  if (sl.g3 && o[sl.g3] === undefined) o[sl.g3] = AV_ROLE3[sl.t] || 0;
  return o;
}
// the roles of a place in words: «больше сердец, лечение вне боя 80%, еда горит медленнее 50%»
function avRolesWords(sl) {
  var sh = avSlotShares(sl), out = [];
  [sl.g, sl.g2, sl.g3].forEach(function (g) { if (g && AV_ROLES[g] && sh[g] > 0 && out.indexOf(g) < 0) out.push(g); });
  return out.map(function (g) { return AV_ROLES[g].what + (sh[g] < 1 ? ' ' + Math.round(sh[g] * 100) + '%' : ''); }).join(', ');
}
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
// 5% of the health a step, at least ½ heart (the old ½ heart took up to ten minutes for 25 hearts)
function avRegenHp(p) { return Math.max(1, p.getMaxHealth() / 20); }
function avWounded(p) { return p.getHealth() <= p.getMaxHealth() - AV_WOUND_HP; }
// The healing of a bite is given by the second tick; returns its words for the action bar (empty when not hurt).
function avBite(p, hp) {
  var live = avLive(p);
  live.eat = Math.min(AV_BITE_MAX, (live.eat || 0) + hp);
  return p.getHealth() < p.getMaxHealth() ? [{ text: 'Лечит +' + hp / 2 + ' ❤ · ', color: 'red' }] : [];
}
function avLive(p) { var k = String(p.uuid); return AV_KH_LIVE[k] || (AV_KH_LIVE[k] = { hurt: -1000, foe: -1000, heal: 0, speed: -1, fs: -1, eat: 0 }); }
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
function avSlotsSave(st, a) { avMeatAssign(a); a.forEach(function (sl) { sl.fade = avFading(sl) ? 1 : 0; }); st.putString('slots', JSON.stringify(a)); }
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
function avLevels(a, fp) {
  var lv = { m: 0, v: 0, g: 0, s: 0 };
  // the feast place: its role at full strength while it lasts
  if (fp && fp.r > 0) {
    var fs = avSlotShares(fp);
    Object.keys(fs).forEach(function (g) { if (lv[g] !== undefined) lv[g] = Math.max(lv[g], fp.t * fs[g]); });
  }
  a.forEach(function (sl) {
    if (sl.r <= 0) return;
    var fade = avFading(sl) ? 0.5 : 1;
    var sh = avSlotShares(sl);
    Object.keys(sh).forEach(function (g) { if (lv[g] !== undefined) lv[g] = Math.max(lv[g], sl.t * sh[g] * fade); });
  });
  return lv;
}
// The feast place, av_hearts/<uuid>/feastp = JSON of a place (k, i, n, t, hb, mh, h, g, g2, hy, b, gn, d, r, fade).
// Before 22.12.2026 «Пир» was only ticks in 'feast': such a feast becomes a place worth one heart.
function avFeastPlace(st) {
  var fp = null;
  try { var j = String(st.getString('feastp') || ''); if (j) fp = JSON.parse(j); } catch (x) {}
  if (st.contains('feast')) {
    var old = st.getInt('feast');
    st.remove('feast');
    if (!fp && old > 0) { fp = { k: '', i: '', n: 'Пир', t: 1, hb: 1, mh: 0, h: 1, g: '', d: AV_FEAST_TICKS, r: Math.min(AV_FEAST_TICKS, old) }; avFeastSave(st, fp); }
  }
  return fp && fp.r > 0 ? fp : null;
}
function avFeastSave(st, fp) {
  if (fp && fp.r > 0) { fp.fade = avFading(fp) ? 1 : 0; st.putString('feastp', JSON.stringify(fp)); } else st.remove('feastp');
}
function avFeastLeft(st) { var fp = avFeastPlace(st); return fp ? fp.r : 0; }
// The fourth cell for the panel (Tweaks 1.10.0): a separate message {"feast": place or null}. Tweaks 1.2.0 reads only an
// array of places: it logs this object as unreadable and keeps its three cells, so it is sent only when the feast changes.
function avHudFeast(player, st) {
  if (!AV_KH_Hud || !player) return;
  var fp = avFeastPlace(st), o = null;
  if (fp) o = { k: fp.k, i: fp.i, n: fp.n, t: fp.t, h: avSlotNow(fp), g: fp.g, g2: fp.g2 || '', g3: fp.g3 || '', b: fp.b || '', gn: fp.gn || '', d: fp.d, r: fp.r, fade: avFading(fp) ? 1 : 0 };
  try { AV_KH_Hud.send(player, JSON.stringify({ feast: o })); } catch (x) {}
}
function avHeartsOf(st, a) {
  var h = AV_HEARTS_BASE + st.getInt('cryst');
  a.forEach(function (sl) { h += avSlotNow(sl); });
  if (avFullTable(a)) h += 1;
  var fp = avFeastPlace(st);
  if (fp) h += avSlotNow(fp);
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
  return [{ translate: sl.n || sl.k, color: 'yellow' }, { text: ' ' + avStars(sl.t) + ' +' + avSlotNow(sl) + ' ❤' + (role ? ', ' + avRolesWords(sl) : '') + ' · ' + avClock(sl.r), color: 'gray' }];
}
function avSlotsBar(st) {
  var a = avSlots(st), out = [{ text: 'Сытость: ', color: 'gold' }];
  for (var i = 0; i < AV_SLOTS; i++) {
    if (i) out.push({ text: ' | ', color: 'dark_gray' });
    out = out.concat(a[i] ? avSlotText(a[i]) : [{ text: '—', color: 'dark_gray' }]);
  }
  if (avFullTable(a)) out.push({ text: ' · Полноценный стол +1 ❤', color: 'green' });
  var fp = avFeastPlace(st);
  if (fp) out.push({ text: ' · Пир: ', color: 'gold' }, { translate: fp.n || fp.k, color: 'yellow' }, { text: ' ' + avStars(fp.t) + ' +' + avSlotNow(fp) + ' ❤ ' + avClock(fp.r), color: 'gold' });
  return out;
}
// What the roles give right now, in words (for /сердца and the journal).
function avRolesNow(a, fp) {
  var lv = avLevels(a, fp), out = [], feast = !!fp;
  var meat = 0;
  a.forEach(function (sl) { if (sl.h > sl.hb && sl.r > 0) meat = sl.h - sl.hb; });
  if (fp && fp.mh > 0) meat += fp.mh;
  if (meat) out.push('мясо +' + meat + ' ❤');
  if (a.length || feast) {
    var every = a.length ? avRoleVal(AV_REGEN_SEC, lv.v) : 99;
    if (feast) every = Math.min(every, AV_FEAST_REGEN);
    out.push('лечение 5% за ' + Math.round(every * 10) / 10 + ' с');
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
function avSlotMake(server, player, key, descId) {
  var fk = avDishKey(key), tier = Math.min(3, Math.max(1, avDishTier(fk)));
  var role = avRole(key), hy = role.indexOf('*') >= 0, ls = role.replace('*', '');
  var g = ls.charAt(0), g2 = ls.charAt(1) || '', g3 = tier >= 2 ? ls.charAt(2) || '' : '';
  var dur = Math.round((g3 ? AV_SLOT_MIN_RICH[tier] : AV_SLOT_MIN[tier]) * 1200 * (1 + avDurBonus(avStages(server, player))));
  var sl = { k: fk, i: key, n: descId, t: tier, hb: AV_SLOT_HEARTS[tier], g: g, d: dur, r: dur };
  if (g2) sl.g2 = g2;
  if (g3) sl.g3 = g3;
  if (hy) sl.hy = 1;
  var sm = avSlotShares(sl).m || 0;
  var meat = sm >= 1 ? AV_MEAT_HEARTS[tier] : hy ? 0 : Math.round(AV_MEAT_HEARTS[tier] * sm); // a hearty ★★ soup: as before
  sl.mh = meat; sl.h = sl.hb + meat;
  if (AV_ROLES[g]) { sl.b = AV_ROLES[g].icon; sl.gn = hy ? 'soup' : AV_ROLES[g].hud; }
  return sl;
}
// A feast serving takes the feast place: refused while the feast is in its first half (why 'feast', wait = ticks).
function avFeastEat(server, player, key, descId, dry) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  var fp = avFeastPlace(st);
  if (fp && !avFading(fp)) return { ok: false, why: 'feast', wait: fp.r - fp.d / 2 };
  var sl = avSlotMake(server, player, key, descId);
  sl.d = sl.r = AV_FEAST_TICKS;
  if (!dry) avFeastSave(st, sl);
  return { ok: true, why: fp ? 'refresh' : 'new', sl: sl };
}
function avSlotEat(server, player, key, descId, dry) {
  var st = avHeartState(server, player);
  avHeartsMigrate(st);
  var sl = avSlotMake(server, player, key, descId), fk = sl.k, g = sl.g;
  var a = avSlots(st);
  avMeatAssign(a);
  for (var i = 0; i < a.length; i++) if (a[i].k === fk) {
    if (!avFading(a[i])) return { ok: false, why: 'again', wait: a[i].r - a[i].d / 2, at: i };
    if (!dry) { a[i] = sl; avSlotsSave(st, a); }
    return { ok: true, why: 'refresh' };
  }
  if (a.length < AV_SLOTS) { if (!dry) { a.push(sl); avSlotsSave(st, a); } return { ok: true, why: 'new' }; }
  // 22.12.2026 (live server: «ем новую, даже лучше — не меняется»; РАЗБОР_ЕДЫ_МЕСТА.md): a place in its second half is taken
  // first, the one of the same group, else the one with the least time left; never a refusal then. The old rule took the
  // place with the fewest hearts now, and a fading ★★★ still shows all its hearts, so a fresh ★ was knocked out instead.
  var w = -1;
  for (var j = 0; j < a.length; j++) if (avFading(a[j]) && a[j].g === g && (w < 0 || a[j].r < a[w].r)) w = j;
  if (w < 0) for (var j2 = 0; j2 < a.length; j2++) if (avFading(a[j2]) && (w < 0 || a[j2].r < a[w].r)) w = j2;
  if (w < 0) {
    // all fresh: only a strictly stronger dish (full hearts, then stars) replaces the weakest place
    var power = function (x) { return ((x.hb || 0) + (x.mh || 0)) * 10 + (x.t || 0); };
    w = 0;
    for (var j3 = 1; j3 < a.length; j3++) if (power(a[j3]) < power(a[w]) || (power(a[j3]) === power(a[w]) && a[j3].r < a[w].r)) w = j3;
    if (!(power(sl) > power(a[w]))) {
      var free = a[0].r - a[0].d / 2;
      a.forEach(function (x) { free = Math.min(free, x.r - x.d / 2); });
      return { ok: false, why: 'full', wait: Math.max(0, free), at: w };
    }
  }
  var old = a[w].n || a[w].k;
  if (!dry) { a[w] = sl; avSlotsSave(st, a); }
  return { ok: true, why: 'replace', old: old };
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
// 22.12.2026: no longer touches the bar (it made the bar never full: endless eating, the backpack fed all the food).
function avHungerShow(player, a) {
  return;
  try {
    var fd = player.getFoodData(), sum = 0, full = 0;
    a.forEach(function (sl) { if (sl.r > 0) { sum += Math.min(1, sl.r / sl.d); if (!avFading(sl)) full++; } });
    var food = a.length ? Math.max(AV_HUNGER_FLOOR, Math.min(20, Math.round(AV_HUNGER_FLOOR + (20 - AV_HUNGER_FLOOR) * sum / AV_SLOTS))) : AV_HUNGER_FLOOR;
    fd.setFoodLevel(food);
    fd.setSaturation(Math.min(food, 20 * full / AV_SLOTS));
  } catch (x) {}
}
// Saturation above what the filled places hold is dropped; not a loss of the player's own doing, so nothing burns for it.
function avSatCap(player, places) {
  try {
    if (player.isCreative() || player.isSpectator()) return;
    var fd = player.getFoodData(), cap = AV_SAT_CAP[Math.min(AV_SLOTS, places)];
    if (!(fd.getSaturationLevel() > cap)) return;
    fd.setSaturation(cap);
    avLive(player).fs = fd.getFoodLevel() + cap;
  } catch (x) {}
}
// Speed of the sweet role: an attribute modifier, changed only when it changes.
const AV_KH_Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
const AV_KH_AttrMod = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
const AV_KH_AttrOp = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
const AV_KH_SWEET_ID = Java.loadClass('net.minecraft.resources.ResourceLocation').parse('avgustov:food_sweet');
function avSweetApply(server, player, level) {
  var live = avLive(player), v = Math.round(avRoleVal(AV_SWEET, level) * 1000) / 1000;
  if (Math.abs(v - live.speed) < 0.001) return;
  live.speed = v;
  // the attribute itself, not the /attribute command (the boottest showed no speed from the command, 22.12); a transient
  // modifier is not saved: live.speed is -1 after login and respawn, so it comes back. The old saved one (same id) goes too.
  try {
    var ai = player.getAttribute(AV_KH_Attr.MOVEMENT_SPEED);
    ai.removeModifier(AV_KH_SWEET_ID);
    if (v > 0) ai.addTransientModifier(new AV_KH_AttrMod(AV_KH_SWEET_ID, v, AV_KH_AttrOp.ADD_MULTIPLIED_BASE));
  } catch (x) {
    server.runCommandSilent('attribute ' + player.username + ' minecraft:generic.movement_speed modifier remove avgustov:food_sweet');
    if (v > 0) server.runCommandSilent('attribute ' + player.username + ' minecraft:generic.movement_speed modifier add avgustov:food_sweet ' + v + ' add_multiplied_base');
  }
}
// Once a second per player: time goes (and burns with exhaustion), hearts fade, roles work, the hunger bar follows.
function avSlotsTick(server, player) {
  var st = avHeartState(server, player);
  var a = avSlots(st), live = avLive(player);
  var exh = 0;
  // what the vanilla bar lost since the last second (drumsticks + saturation; 1 point = 4 exhaustion); eating only adds
  try {
    var fd = player.getFoodData(), fs = fd.getFoodLevel() + fd.getSaturationLevel();
    if (live.fs >= 0 && live.fs > fs) exh = (live.fs - fs) * 4;
    live.fs = fs;
  } catch (x) {}
  if (!(exh > 0) || player.isCreative() || player.isSpectator()) exh = 0;
  var fp = avFeastPlace(st), lv0 = avLevels(a, fp);
  var burn = Math.round(exh / 4 * AV_BURN_TICKS * (1 - avRoleVal(AV_GRAIN, lv0.g)));
  var gone = [];
  a.forEach(function (sl) { sl.r -= 20 + burn; if (sl.r <= 0) gone.push(sl); });
  a = a.filter(function (sl) { return sl.r > 0; });
  if (a.length || gone.length) avSlotsSave(st, a);
  avSatCap(player, a.length);
  var feast = fp ? fp.r : 0, feastEnd = false, fade0 = fp && avFading(fp);
  if (fp) { fp.r = Math.max(0, fp.r - 20); feast = fp.r; feastEnd = feast === 0; avFeastSave(st, fp); if (feastEnd) fp = null; }
  var lv = avLevels(a, fp);
  var h = avHeartsOf(st, a);
  if (h !== st.getInt('applied')) avHeartsApply(server, player);
  avSweetApply(server, player, lv.s);
  avHungerShow(player, a);
  // healing of the bites: at once and under blows; nothing is kept for a healthy player
  if (live.eat > 0) {
    if (player.isDeadOrDying() || player.getHealth() >= player.getMaxHealth()) live.eat = 0;
    else { var bite = Math.min(AV_BITE_RATE, live.eat); live.eat -= bite; player.heal(bite); }
  }
  // healing from food: 5 s after the last damage, 5% every 12 s with any food, down to 5 s with veg ★★★ or «Пир»
  if ((a.length || feast > 0) && player.getHealth() < player.getMaxHealth() && avNow(server) - live.hurt >= AV_QUIET_TICKS && !player.isDeadOrDying()) {
    var every = a.length ? avRoleVal(AV_REGEN_SEC, lv.v) : 99;
    if (feast > 0) every = Math.min(every, AV_FEAST_REGEN);
    live.heal += 1;
    if (live.heal >= every) { live.heal -= every; player.heal(avRegenHp(player)); }
  } else live.heal = 0;
  if (gone.length || (a.length && player.tickCount % 100 === 0)) avHudSend(player, st);
  if (feastEnd || (fp && avFading(fp) && !fade0)) avHudFeast(player, st);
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
      { translate: descId, color: 'yellow' }, { text: ' ' + avStars(tier) + ' +' + tier + ' очк. · Пир на 30 мин', color: 'gray' }]));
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
function avFeastText(sl) {
  var role = AV_ROLES[sl.g];
  return ' · Пир ' + avStars(sl.t) + ' +' + sl.h + ' ❤, лечение' + (role ? ', ' + avRolesWords(sl) : '') + ' · 30 мин';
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
  if (AV_MEDICINE[key]) {
    var hpm = AV_MEDICINE[key];
    avBite(player, hpm);
    avBar(s, n, news.concat([{ translate: descId, color: 'yellow' }, { text: ' · лечит +' + hpm / 2 + ' ❤', color: 'red' }, { text: ', места еды не занимает', color: 'gray' }]));
    return;
  }
  if (!big) {
    var bites = avBite(player, AV_BITE_HP[0]);
    var add = avSnack(s, player, food.nutrition());
    avHungerShow(player, avSlots(st)); avHudSend(player, st);
    avBar(s, n, bites.concat([{ translate: descId, color: 'yellow' }, { text: add > 0 ? ' · перекус: еда продлена на ' + Math.round(add / 600) / 2 + ' мин'
      : add < 0 ? ' · перекус: еда уже подкреплена, нужно настоящее блюдо' : ' · перекус: мест еды нет, сытость не растёт', color: 'gray' }]));
    return;
  }
  news = news.concat(avBite(player, AV_BITE_HP[Math.min(3, Math.max(1, avDishTier(avDishKey(key))))]));
  if (AV_KD_FEAST[key]) {
    var fr = avFeastEat(s, player, key, descId);
    if (!fr.ok) {
      // eaten anyway (hungry, or another mod fed the player): the feast lengthens by half, like a place
      var fp0 = avFeastPlace(st), addf = 0;
      // +25% once per feast (a feeder must not keep it fresh for ever)
      if (fp0 && !fp0.fx) { addf = Math.min(fp0.d - fp0.r, Math.round(fp0.d * 0.25)); fp0.r += addf; fp0.fx = 1; avFeastSave(st, fp0); avHudFeast(player, st); }
      avBar(s, n, news.concat([{ translate: descId, color: 'yellow' }, { text: addf > 0 ? ' · Пир ещё идёт, продлён на ' + avMin(addf) + ' мин' : ' · Пир ещё идёт и так свежий', color: 'gray' }]));
      return;
    }
    // only the eater (22.12.2026, the player: «всему клану не надо, только тому, кто ест»)
    var hf = avHeartsApply(s, player);
    avHudFeast(player, st);
    avBar(s, n, news.concat([{ translate: descId, color: 'yellow' }, { text: avFeastText(fr.sl) + ' · сердец ' + hf, color: 'gold' }]));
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
    // +25% once per place, like the snacks (a feeder feeding the same dish again and again must not keep it fresh)
    if (p2 && !p2.fx) { add2 = Math.min(p2.d - p2.r, Math.round(p2.d * 0.25)); p2.r += add2; p2.fx = 1; avSlotsSave(st, a2); avHudSend(player, st); }
    bar = [{ translate: descId, color: 'yellow' }, { text: add2 > 0 ? ' · места заняты, еда продлена на ' + avMin(add2) + ' мин' : p2 && p2.fx ? ' · места заняты, еда уже продлена' : ' · места заняты, еда и так свежая', color: 'gray' }];
  } else {
    var mine = null;
    avSlots(st).forEach(function (x) { if (x.k === avDishKey(key)) mine = x; });
    bar = [{ translate: descId, color: 'yellow' }];
    if (mine) bar.push({ text: ' ' + avStars(mine.t) + ' +' + avSlotNow(mine) + ' ❤' + (AV_ROLES[mine.g] ? ', ' + avRolesWords(mine) : '') + ' · ' + avMin(mine.r) + ' мин', color: 'gray' });
    bar.push({ text: ' · сердец ' + h, color: h > before ? 'red' : 'gray' });
    if (slot.why === 'replace' && slot.old) bar.push({ text: ' · Заменило: ', color: 'gray' }, { translate: slot.old, color: 'gray' });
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
  try { var v = e.entity; if (v && v.isPlayer() && Number(e.damage) > 0) {
    var lv = avLive(v), t = avNow(v.getServer());
    lv.hurt = t;
    if (e.source && e.source.getEntity() != null) lv.foe = t; // a blow of somebody, not thirst, cold or a fall
  } } catch (x) {}
});
// Vanilla healing from a full hunger bar is off: the food heals (decision 21.12.2026). A world setting, the script keeps it.
ServerEvents.loaded(function (e) {
  try { e.server.runCommandSilent('gamerule naturalRegeneration false'); } catch (x) { console.warn('[avgustov] gamerule: ' + x); }
});

// A dish that no place would take is not eaten at all (22.12.2026, main chat: «пропадает зря»): the start of eating is
// cancelled with a hint. The client of the player may already play the eating: the inventory is sent again afterwards.
// The stack is the one in the player's hand (a real bite), not a candidate a feeder asks about (1.10.0: Tweaks lets the
// backpack feeder pick a dish through the Start event, a cancelled candidate is skipped). Same object, not an equal stack.
// (java.lang.System is not allowed by the KubeJS class filter: the whole script failed to load on live 22.12)
const AV_KH_HandList = Java.loadClass('java.util.ArrayList');
function avInHand(ent, it) {
  try {
    // not ==, === or .equals in the script: KubeJS compares ItemStacks by item (equalsIgnoringCount), so a bread from the
    // backpack "equals" the bread in hand (boottest 22.12). ArrayList.indexOf calls equals() in Java: identity for ItemStack.
    var l = new AV_KH_HandList(); l.add(ent.getMainHandItem()); l.add(ent.getOffhandItem());
    return l.indexOf(it) >= 0;
  } catch (x) { return true; }
}
const AV_KH_FeederPass = (function () { try { return Java.loadClass('avgustov.tweaks.fix.FeederPass'); } catch (x) { return null; } })();
function avFeederPicky() { try { return AV_KH_FeederPass != null && AV_KH_FeederPass.picky() === true; } catch (x) { return false; } }
// Hungry: the whole dish fits the bar, or 4 drumsticks are missing (a dish of 14–20 points would be refused to a starving one).
function avHungry(ent, food) { var f = ent.getFoodData().getFoodLevel(); return f + food.nutrition() <= 20 || f <= 12; }
// Would a snack still lengthen a place?
function avSnackUseful(s, ent) {
  return avSlots(avHeartState(s, ent)).some(function (sl) { return sl.r > 0 && (sl.sn || 0) < AV_SNACKS_PER_PLACE; });
}
function avRefuseText(slot) {
  return slot.why === 'again' ? [{ text: 'Это блюдо ещё держится', color: 'red' }, { text: ' · снова через ' + avMin(slot.wait) + ' мин, подробно: /сердца', color: 'gray' }]
    : [{ text: 'Места заняты', color: 'red' }, { text: ' · место освободится через ' + avMin(slot.wait) + ' мин, подробно: /сердца', color: 'gray' }];
}
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Start', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || !ent.isPlayer() || ent.level.isClientSide() || ent.isCreative()) return;
    var it = e.getItem();
    if (!it || it.isEmpty()) return;
    var food = it.get(AV_DataComponents.FOOD);
    if (food == null) return;
    var key = String(it.getItem().builtInRegistryHolder().key().location());
    var s = ent.getServer();
    if (!s) return;
    var hand = avInHand(ent, it), drink = avIsDrink(key, it), snack = food.nutrition() < AV_KITCHEN_MIN_NUTRITION;
    if (drink || snack) {
      // the picky pass: berries or honey lying first in the backpack must not win over a dish that a place takes
      if (!hand && avFeederPicky()) { e.setCanceled(true); return; }
      // Farmer's Delight: under Nourishment Player.canEat is always true, so snacks could be eaten without end at a full bar
      if (drink || !hand || AV_MEDICINE[key] || food.canAlwaysEat() || ent.getFoodData().getFoodLevel() < 20 || avWounded(ent) || avSnackUseful(s, ent)) return;
      e.setCanceled(true);
      avBar(s, ent.username, [{ text: 'Вы сыты', color: 'red' }, { text: ' · перекус сейчас ничего не даст', color: 'gray' }]);
      s.scheduleInTicks(40, function () { try { ent.containerMenu.sendAllDataToRemote(); ent.inventoryMenu.sendAllDataToRemote(); } catch (x) {} });
      return;
    }
    // a feeder gives golden apples only in a fight: wounded and hit by somebody in the last 10 s. Wounded alone is not enough: every new
    // dish raises the maximum, so a player who has just eaten looks wounded (food13: 3 apples of 8 gone)
    if (AV_MEDICINE[key] && !hand && !(avWounded(ent) && avNow(s) - avLive(ent).foe < 200)) { e.setCanceled(true); return; }
    // the picky pass of the backpack feeder (Tweaks 187): only a dish that a place (or the feast place) takes, even when
    // the player is hungry; if none does, Tweaks feeds in its normal pass. Without Tweaks there is no picky pass.
    if (!hand && avFeederPicky()) {
      var ok = false;
      if (AV_KD_FEAST[key]) ok = avFeastEat(s, ent, key, String(it.getDescriptionId()), true).ok;
      else if (!AV_MEDICINE[key]) {
        // with a free place the same dish once more waits for the normal pass: a new one further in the backpack goes first (25.12.2026)
        var pr = avSlotEat(s, ent, key, String(it.getDescriptionId()), true);
        ok = pr.ok && !(pr.why === 'refresh' && avSlots(avHeartState(s, ent)).length < AV_SLOTS);
      }
      if (!ok) { e.setCanceled(true); return; }
    }
    // golden apples and the like: never refused; a wounded player eats always, by hand (23.12.2026)
    if (AV_MEDICINE[key] || food.canAlwaysEat() || (hand && avWounded(ent))) return;
    if (AV_KD_FEAST[key]) {
      if (avHungry(ent, food)) return;
      var fr = avFeastEat(s, ent, key, String(it.getDescriptionId()), true);
      if (fr.ok) return;
      e.setCanceled(true);
      if (!hand) return; // a feeder candidate (Tweaks 1.10.0): skipped silently
      avBar(s, ent.username, [{ text: 'Пир ещё идёт', color: 'red' }, { text: ' · снова через ' + avMin(fr.wait) + ' мин, подробно: /сердца', color: 'gray' }]);
      s.scheduleInTicks(40, function () { try { ent.containerMenu.sendAllDataToRemote(); ent.inventoryMenu.sendAllDataToRemote(); } catch (x) {} });
      return;
    }
    // a hungry player always eats: the bar fills even when no place takes the dish (22.12.2026)
    if (avHungry(ent, food)) return;
    var slot = avSlotEat(s, ent, key, String(it.getDescriptionId()), true);
    if (slot.ok) return;
    e.setCanceled(true);
    if (!hand) return; // a feeder candidate (Tweaks 1.10.0): skipped silently
    avBar(s, ent.username, avRefuseText(slot));
    s.scheduleInTicks(40, function () { try { ent.containerMenu.sendAllDataToRemote(); ent.inventoryMenu.sendAllDataToRemote(); } catch (x) {} });
  } catch (x) { console.warn('[avgustov] eat start: ' + x); }
});

// The vanilla bar at 20 does not let the player start eating. A dish that a place (or the feast place) would take is still
// worth eating: on the player's own click the bar goes to 19 for this use (22.12.2026, review: a bar held at 19 all the
// time let the backpack feeder feed the same dish again and again). Feeders do not click: at 20 they stand still.
NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem', function (e) {
  try {
    var ent = e.getEntity();
    if (!ent || ent.level.isClientSide()) return;
    var fd = ent.getFoodData();
    if (fd.getFoodLevel() < 20) return;
    var it = e.getItemStack();
    if (!it || it.isEmpty()) return;
    var food = it.get(AV_DataComponents.FOOD);
    if (food == null || food.canAlwaysEat()) return;
    var snack = food.nutrition() < AV_KITCHEN_MIN_NUTRITION;
    if (snack && !avWounded(ent)) return; // a snack at a full bar only heals
    var key = String(it.getItem().builtInRegistryHolder().key().location());
    if (avIsDrink(key, it)) return;
    var s = ent.getServer();
    if (!s) return;
    var ok = snack || (AV_KD_FEAST[key] ? avFeastEat(s, ent, key, String(it.getDescriptionId()), true).ok : avSlotEat(s, ent, key, String(it.getDescriptionId()), true).ok);
    if (!ok && !avWounded(ent)) return;
    fd.setFoodLevel(19);
    var live = avLive(ent); if (live.fs >= 0) live.fs -= 1; // not a loss: no burn for it
  } catch (x) { console.warn('[avgustov] eat click: ' + x); }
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
  avLive(ent).eat = 0;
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
  avHudSend(p, st); if (avFeastPlace(st)) avHudFeast(p, st);
  if (st.getBoolean('v4_msg')) st.remove('v4_msg');
  var had5 = st.getBoolean('v5_msg');
  if (!had5) {
    st.putBoolean('v5_msg', true);
    p.tell(Text.of('Еда 2.0: у блюд есть роли — мясо даёт больше сердец, овощи лечат вне боя, хлеб и злаки держат сытость дольше, сладкое ускоряет шаг. ' +
      'Три разные группы — +1 сердце. Напитки и перекусы продлевают еду. Бег и бой тратят полоску голода и сжигают срок еды, лечит еда. Подробно: /сердца').gold());
  }
  if (!st.getBoolean('v6_msg')) {
    st.putBoolean('v6_msg', true);
    if (had5) p.tell(Text.of('Еда 2.0: полоска голода снова обычная — еда её наполняет, на полной есть нельзя. Сердца и роли от мест остались.').gold());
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
  avHudSend(p, st); if (avFeastPlace(st)) avHudFeast(p, st);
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
    (avFullTable(slots) ? '\n§2Полноценный стол +1§r' : '') + (avFeastPlace(st) ? '\n§6Пир ' + avStars(avFeastPlace(st).t) + ' +' + avSlotNow(avFeastPlace(st)) + ', ' + avMin(avFeastLeft(st)) + ' мин§r' : '') +
    '\nОчков: ' + pts + (next ? ', до ступени ' + (next - pts) : '') + '\nЕда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
    '\nБлюд: ' + tried + ' из ' + dishes));
  add(avLit('§lСердца§r\nПостоянно 8 и кристальные сердца (до +' + AV_CRYST_MAX + ').\n\nТри места под блюда:\n★ +2, 15 мин\n★★ +3, 20 мин\n★★★ +4, 30 мин\n\n' +
    'Вторую половину срока сердца уходят по одному. Смерть — места пустеют.'));
  add(avLit('§lМеста§r\nТо же блюдо снова — после половины срока.\n\nМеста заняты: новое встаёт на кончающееся. Все свежие — только если сильнее слабого.\n\n' +
    '§lОчки§r за новое блюдо: ★ 1, ★★ 2, ★★★ 3. Каждая ступень — еда держится на 5% дольше, до +60%.'));
  add(avLit('§lРоли еды§r\nГлавная группа блюда даёт бонус, ★ / ★★ / ★★★:\n§4Мясо, рыба§r\n+1 / +1 / +2 ❤\n§2Овощи, фрукты§r\nлечение вне боя:\n5% за 10 / 7 / 5 с\n' +
    '§6Хлеб, злаки§r\nеда горит медленнее:\n−15 / 25 / 35%\n§dСладкое§r\nшаг +4 / 7 / 10%'));
  add(avLit('§lСтол§r\nСложное блюдо — до 3 ролей по рецепту: вторая ★ 40, ★★ 60, ★★★ 80%, третья 40/50%. Суп, рагу: вторая в полную силу. Три роли: место ★★ 30, ★★★ 40 мин.\n\nРоли не складываются.\n\n' +
    '§2Полноценный стол§r: три места, три разные группы — +1 ❤.'));
  add(avLit('§lПир§r\nЧетвёртое место, 30 мин: ❤ по звёздам, роль блюда, лечение 5% за 5 с. Снова — после половины срока.\n\n' +
    '§lНапитки§r\n+10% срока всем местам, одно запивание на блюдо.\n\n§lПерекусы§r\nягоды, печенье: +1–2 мин слабому месту, по 2 на место.'));
  add(avLit('§lГолод§r\nПолоска голода обычная: еда её наполняет. Пока место свободно, она падает быстро, и новое блюдо можно съесть даже на полной. Три разных блюда держат её долго.\n\nБег, бой и копание сжигают срок мест.\n\n' +
    '§lЛечение§r\nУкус лечит сразу, и в бою: ★ 2, ★★ 3, ★★★ 4 ❤, золотое яблоко 4. Без урона 5 с — ещё 5% за 12 с.'));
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
    var a = avSlots(st), feast = avFeastPlace(st);
    p.tell(Text.of('Сердец: ' + h + ' (постоянных ' + (AV_HEARTS_BASE + st.getInt('cryst')) + ', кристальных ' + st.getInt('cryst') + ' из ' + AV_CRYST_MAX + ')' +
      ' · очков гурмана: ' + pts + (next ? ' · следующая ступень на ' + next : '') + ' · еда дольше на ' + Math.round(avDurBonus(stages) * 100) + '%' +
      (rank ? ' · звание «' + rank.name + '»' : '') + ' · подробно: /гурман').gold());
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(avSlotsBar(st)));
    var roles = avRolesNow(a, feast);
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify([{ text: 'Роли сейчас: ', color: 'gold' },
      { text: roles.length ? roles.join(' · ') : 'нет — поешьте', color: roles.length ? 'white' : 'gray' }]));
    var groups = {};
    a.forEach(function (sl) { if (sl.g && AV_ROLES[sl.g]) groups[sl.g] = true; });
    var missing = ['m', 'v', 'g', 's'].filter(function (g) { return !groups[g]; }).map(function (g) { return AV_ROLES[g].name; });
    s.runCommandSilent('tellraw ' + p.username + ' ' + JSON.stringify(avFullTable(a)
      ? [{ text: 'Полноценный стол: ', color: 'gold' }, { text: 'есть, +1 ❤', color: 'green' }]
      : [{ text: 'Полноценный стол: ', color: 'gold' }, { text: 'нет · нужны три места с разными группами, ещё нет: ' + missing.join(', '), color: 'gray' }]));
    p.tell(Text.of('Голод: полоска обычная, еда её наполняет. Пока место свободно, она падает быстро, и новое блюдо можно съесть даже на полной: зажмите правую кнопку. Три разных блюда держат её долго. Бег, прыжки, бой и копание тратят полоску и сжигают срок мест, ' +
      'срок идёт, только пока вы в игре. Укус лечит сразу, и в бою: ★ 2, ★★ 3, ★★★ 4 ❤, золотое яблоко 4. Через 5 с без урона еда лечит ещё 5% за 12 с, овощи быстрее. ' +
      'Напитки продлевают места на 10%, перекусы — слабое место на 1–2 мин.').gray());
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
