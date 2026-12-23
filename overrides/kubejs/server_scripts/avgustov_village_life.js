// AvgustovStory 1.6.2 (16.12.2026, user: "Жителей в деревне хотелось бы как-то оживить ещё, вот как огород"): village life.
// Server side only, no new mod: the ready mods were looked at (Settlements is a nightly beta that rewrites the villager's
// whole brain and would fight Smarter Farmers and Guard Villagers). Everything happens only near players.
// - Work can be seen: at the job site a villager holds a tool of the trade, and every 12-25 s there are a few strokes with
//   sound and sparks (AVVL_WORK; other mods' professions get their own work sound). One burst per 1.5 s for the whole server,
//   so a trading hall does not clang.
// - The chest rule: a chest or barrel (but a barrel is a fisherman's job block: the jobless take it) within 3 blocks of the job site gets what the villager makes. Farmers carry the
//   surplus harvest (AVVL_KEEP stays with them for bread, sharing and sowing; Smarter Farmers does the field work itself),
//   shepherds shear sheep within 16 blocks and bring the wool, fishermen fish where there is water within 14 blocks of
//   their barrel, at most AVVL_FISH_DAY fish a day each. Loot chests (Lootr, loot tables) are left alone.
// - The evening at the bell (only where there is no board: a village with one has its own musicians, Music.java): one villager plays a tune of Immersive Melodies for a minute and a half, the others turn to the
//   music and hop now and then. At dusk 3 of 5 carry a lantern home (LambDynamicLights makes it shine).
// - Greetings: a short line over the head, once a day from each villager to each player, about the hour, the weather, the
//   job and what the villager lacks.
// How it moves them: WALK_TARGET / LOOK_TARGET memories with a short life, and a transient speed modifier while one stands at
// the water or plays; nothing of that is saved. A held tool is remembered in persistentData avvl_tool and taken back; a right
// click takes it back first (Immersive Melodies would drop the instrument).
// The village mod (avgustov_village, 1.7.0) says through VillageApi.busy which villager is on an errand; such a villager is left
// alone here. Its marks cannot be read from here: KubeJS keeps persistentData of its own, apart from the one mods write to.
// Op command: /avvillage on|off|music|fish|shear|store|state
const AVVL_Vil = Java.loadClass('net.minecraft.world.entity.npc.Villager');
const AVVL_Api = Platform.isLoaded('avgustov_village') ? Java.loadClass('avgustov.village.VillageApi') : null;
const AVVL_Sheep = Java.loadClass('net.minecraft.world.entity.animal.Sheep');
const AVVL_Display = Java.loadClass('net.minecraft.world.entity.Display');
const AVVL_MEM = Java.loadClass('net.minecraft.world.entity.ai.memory.MemoryModuleType');
const AVVL_Walk = Java.loadClass('net.minecraft.world.entity.ai.memory.WalkTarget');
const AVVL_LookB = Java.loadClass('net.minecraft.world.entity.ai.behavior.BlockPosTracker');
const AVVL_LookE = Java.loadClass('net.minecraft.world.entity.ai.behavior.EntityTracker');
const AVVL_Act = Java.loadClass('net.minecraft.world.entity.schedule.Activity');
const AVVL_Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
const AVVL_AABB = Java.loadClass('net.minecraft.world.phys.AABB');
const AVVL_POS = Java.loadClass('net.minecraft.core.BlockPos');
const AVVL_Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
const AVVL_Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
const AVVL_Cap = Java.loadClass('net.neoforged.neoforge.capabilities.Capabilities$ItemHandler');
const AVVL_Put = Java.loadClass('net.neoforged.neoforge.items.ItemHandlerHelper');
const AVVL_Attr = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
const AVVL_Mod = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
const AVVL_Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
const AVVL_RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
const AVVL_Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');

// Rhino finds BlockPos, Vec3 and Entity versions equally good, so the signature is named
const AVVL_LookNew = AVVL_LookB['(net.minecraft.core.BlockPos)'], AVVL_WalkNew = AVVL_Walk['(net.minecraft.world.entity.ai.behavior.PositionTracker,float,int)'];

const AVVL_RANGE = 36, AVVL_FISH_DAY = 8;
// kept by a farmer of each kind; plain seeds stay up to a stack (he composts them), else the barrel would fill with seeds
const AVVL_KEEP = { seed: 64, sown: 24, bread: 6, wheat: 6, other: 4 };
// food that is sown as it is
const AVVL_SOWN = { 'minecraft:carrot': 1, 'minecraft:potato': 1, 'farmersdelight:onion': 1 };
// tool in hand, sound [id, volume, pitch], particles [id, count, spread, speed], strokes in a burst
const AVVL_WORK = {
  armorer: { tool: 'minecraft:iron_helmet', snd: ['minecraft:block.anvil.hit', 0.3, 1.3], part: [['minecraft:electric_spark', 6, 0.2, 0.25], ['minecraft:flame', 2, 0.15, 0.02]], n: 3 },
  weaponsmith: { tool: 'minecraft:iron_sword', snd: ['minecraft:block.grindstone.use', 0.25, 1.2], part: [['minecraft:electric_spark', 8, 0.15, 0.4], ['minecraft:crit', 3, 0.15, 0.2]], n: 1 },
  toolsmith: { tool: 'minecraft:iron_pickaxe', snd: ['minecraft:block.anvil.hit', 0.28, 1.6], part: [['minecraft:electric_spark', 5, 0.2, 0.25]], n: 4 },
  butcher: { tool: 'farmersdelight:iron_knife', snd: ['minecraft:block.smoker.smoke', 0.6, 1], part: [['minecraft:campfire_cosy_smoke', 2, 0.15, 0.01], ['minecraft:smoke', 5, 0.2, 0.01]], n: 2 },
  cartographer: { tool: 'minecraft:map', snd: ['minecraft:ui.cartography_table.take_result', 0.4, 1], part: [], n: 1 },
  cleric: { tool: 'minecraft:glass_bottle', snd: ['minecraft:block.brewing_stand.brew', 0.4, 1], part: [['minecraft:witch', 5, 0.2, 0.02], ['minecraft:bubble_pop', 4, 0.2, 0.02]], n: 1 },
  fletcher: { tool: 'minecraft:bow', snd: ['minecraft:entity.villager.work_fletcher', 0.4, 1], part: [['minecraft:crit', 3, 0.2, 0.1]], n: 1 },
  leatherworker: { tool: 'minecraft:leather', snd: ['minecraft:entity.villager.work_leatherworker', 0.4, 1], part: [['minecraft:splash', 8, 0.2, 0.05]], n: 1 },
  librarian: { tool: 'minecraft:book', snd: ['minecraft:item.book.page_turn', 0.6, 1], part: [['minecraft:enchant', 10, 0.4, 0.4]], n: 2 },
  mason: { tool: 'minecraft:brick', snd: ['minecraft:ui.stonecutter.take_result', 0.3, 1], part: [['minecraft:white_ash', 8, 0.2, 0.02], ['minecraft:poof', 2, 0.1, 0.01]], n: 2 },
  shepherd: { tool: 'minecraft:shears', snd: ['minecraft:ui.loom.take_result', 0.4, 1], part: [], n: 2 },
  fisherman: { tool: 'minecraft:fishing_rod', snd: ['minecraft:entity.villager.work_fisherman', 0.4, 1], part: [['minecraft:splash', 6, 0.2, 0.05]], n: 1 },
  builder: { tool: 'minecraft:feather', snd: ['minecraft:ui.cartography_table.take_result', 0.4, 1.1], part: [], n: 2 },
  herbalist: { tool: 'minecraft:bowl', snd: ['minecraft:item.bone_meal.use', 0.5, 0.9], part: [['minecraft:happy_villager', 3, 0.25, 0], ['minecraft:composter', 4, 0.2, 0.02]], n: 3 },
  elder: { tool: 'minecraft:writable_book', snd: ['minecraft:item.book.page_turn', 0.6, 0.9], part: [['minecraft:enchant', 4, 0.3, 0.3]], n: 2 }
};
const AVVL_CATCH = ['minecraft:cod', 'minecraft:cod', 'minecraft:salmon', 'minecraft:salmon', 'aquaculture:perch', 'aquaculture:carp', 'aquaculture:bluegill', 'aquaculture:catfish', 'aquaculture:brown_trout'];
const AVVL_BAND_ITEMS = ['immersive_melodies:lute', 'immersive_melodies:flute', 'immersive_melodies:vielle', 'immersive_melodies:lute'];
// folk tunes only: the mod also ships film and game themes
const AVVL_TUNES = ['allewander', 'elise_polka', 'clog_waltz', 'branda_schottisch', 'gallopede', 'ally_croker', 'hopser_walzer', 'a_hunting_we_will_go', 'drunken_sailor', 'les_180_pucelles', 'cooleys', 'windmill', 'chuchirast', 'chinder_vo_jaun', 'en_alte_plaffeyer', 'the_bard_s_song'];
const AVVL_SAY = {
  morning: ['Доброе утро, @!', 'Рано вы сегодня, @.', 'С добрым утром! Как спалось?'],
  day: ['Добрый день, @!', 'Заходите, поторгуем.', 'Рады видеть вас, @.'],
  evening: ['Добрый вечер, @.', 'Посидите с нами у колокола.', 'Хороший был день.'],
  dusk: ['Темнеет. Пора по домам.', 'Не задерживайтесь на улице, @.'],
  rain: ['Ну и погода сегодня.', 'Дождь — это хорошо, поля напьются.'],
  raid: ['Спасибо, что отбили набег, @!', 'С вами за стенами спокойнее.'],
  grump: ['А, это вы…', 'Я всё помню, @.'],
  child: ['А вы правда дрались с боссом?', 'Догоняйте!', 'Когда вырасту, построю дирижабль!'],
  nitwit: ['Я сегодня отдыхаю. И вчера тоже.', 'Работа не волк, @.'],
  none: ['Мне бы работу. Нужен только рабочий блок.'],
  farmer: ['Всходы в этом году хорошие.', 'Хлеб сам себя не испечёт.'],
  farmer_no: ['Поставьте сундук у компостера, и я буду складывать туда урожай.'],
  farmer_full: ['Складывать урожай больше некуда, всё полно.'],
  fisherman: ['Клюёт сегодня неплохо.', 'Рыба любит тишину.'],
  fisherman_no: ['Мне бы воду поближе к бочке — наловил бы рыбы.'],
  shepherd: ['Овцы сегодня смирные.', 'Шерсть сама себя не настрижёт.'],
  shepherd_no: ['Поставьте сундук у станка, и я буду складывать туда шерсть.'],
  armorer: ['Осторожно, горячо!', 'Хорошая броня начинается с хорошей стали.'], weaponsmith: ['Не порежьтесь, только наточил.'], toolsmith: ['Инструмент любит уход.'],
  butcher: ['Чуете, чем пахнет? Копчёности!'], cartographer: ['За холмами ещё столько неизведанного.'], cleric: ['Берегите себя, @.'], fletcher: ['Стрел много не бывает.'],
  leatherworker: ['Кожа не терпит спешки.'], librarian: ['Тише, я читаю.'], mason: ['Камень к камню — будет стена.'],
  builder: ['Семь раз отмерь — один раз поставь.', 'Этим домам ещё стоять и стоять.', 'Загляните на доску, @: там видно, чего не хватает.'],
  herbalist: ['Травы собирают на рассвете.', 'Поранитесь — приходите, @.'], elder: ['Хорошо, когда в окнах горит свет.', 'Нас снова становится больше, @.']
};

var AVVL_ST = {}, AVVL_BOX = {}, AVVL_SHORE = {}, AVVL_BAND = {}, AVVL_SAID = {}, AVVL_QUIET = {}, AVVL_BURST = 0, AVVL_PASS = 0, AVVL_ERR = 0, AVVL_FORCE = {};
function avvlOops(where, err) { if (AVVL_ERR++ < 20) console.warn('[village] ' + where + ': ' + err); }
function avvlPick(a) { return a[Math.floor(Math.random() * a.length)]; }
function avvlRnd(a, b) { return Math.floor(a + Math.random() * (b - a)); }
function avvlMem(v, t) { var o = v.getBrain().getMemory(t); return o != null && o.isPresent() ? o.get() : null; }
function avvlDist(v, p) { var dx = v.getX() - p.x - 0.5, dy = v.getY() - p.y, dz = v.getZ() - p.z - 0.5; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
function avvlXYZ(p) { return { x: Number(p.getX()), y: Number(p.getY()), z: Number(p.getZ()) }; }
function avvlNow(lvl) { return Number(lvl.getLevelData().getGameTime()); }
function avvlAt(p) { return new AVVL_POS(p.x, p.y, p.z); }
function avvlKey(lvl, p) { return avdgDim(lvl) + ' ' + p.x + ' ' + p.y + ' ' + p.z; }
function avvlGo(v, p, speed, near) { v.getBrain().setMemoryWithExpiry(AVVL_MEM.WALK_TARGET, new AVVL_WalkNew(new AVVL_LookNew(avvlAt(p)), speed, near), 30); }
function avvlLook(v, p) { v.getBrain().setMemoryWithExpiry(AVVL_MEM.LOOK_TARGET, new AVVL_LookNew(avvlAt(p)), 25); }
function avvlLookAt(v, ent) { v.getBrain().setMemoryWithExpiry(AVVL_MEM.LOOK_TARGET, new AVVL_LookE(ent, true), 25); }
function avvlSound(s, lvl, snd, x, y, z, vol, pitch) { avdgRun(s, lvl, 'playsound ' + snd + ' neutral @a ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + z.toFixed(1) + ' ' + vol + ' ' + pitch); }
function avvlStand(v, on) {
  var a = v.getAttribute(AVVL_Attr.MOVEMENT_SPEED);
  if (a != null) a.addOrUpdateTransientModifier(new AVVL_Mod(AVVL_RL.parse('avgustov:village_stand'), on ? -1 : 0, AVVL_Op.ADD_MULTIPLIED_TOTAL));
}
function avvlItemId(stack) { return String(AVVL_Reg.ITEM.getKey(stack.getItem())); }
// puts a tool into the villager's hand (id, or null to take it back); foreign items (trade samples, the farmer's hoe) stay
function avvlHold(v, id, comps) {
  var cur = v.getMainHandItem(), pd = v.persistentData, mine = String(pd.getString('avvl_tool')), cid = cur.isEmpty() ? '' : avvlItemId(cur);
  if (id) {
    if (cid === id && mine === id) return;
    if (cid && cid !== mine) return;
    var st = Item.of(id + (comps || '')); if (st.isEmpty()) return;
    v.setItemSlot(AVVL_Slot.MAINHAND, st); v.setDropChance(AVVL_Slot.MAINHAND, 0); pd.putString('avvl_tool', id);
  } else if (mine) {
    if (cid === mine) v.setItemSlot(AVVL_Slot.MAINHAND, AVVL_Stack.EMPTY);
    pd.remove('avvl_tool');
  }
}
function avvlProf(v) { var n = String(v.getVillagerData().getProfession().name()); return n.indexOf(':') > 0 ? n.split(':')[1] : n; }
function avvlHandler(lvl, p) { return lvl.getCapability(AVVL_Cap.BLOCK, avvlAt(p), null); }
// the nearest barrel or chest within 3 blocks of the job site (the fisherman's barrel is the job site itself); null when none
function avvlBoxOf(lvl, site, now) {
  var k = avvlKey(lvl, site), c = AVVL_BOX[k]; if (c && c.until > now) return c.box;
  var best = null, bd = 99;
  for (var y = -1; y <= 2; y++) for (var x = -3; x <= 3; x++) for (var z = -3; z <= 3; z++) {
    var d = x * x + y * y + z * z; if (d >= bd) continue;
    var p = { x: site.x + x, y: site.y + y, z: site.z + z }, id = String(lvl.getBlock(p.x, p.y, p.z).id);
    if (!/barrel|chest|crate|vault|drawer/.test(id) || /^lootr:|ender/.test(id)) continue;
    var be = lvl.getBlockEntity(avvlAt(p)); if (be == null) continue;
    var lt = null; try { lt = be.getLootTable(); } catch (x1) { } if (lt != null) continue;
    if (avvlHandler(lvl, p) == null) continue;
    best = p; bd = d;
  }
  AVVL_BOX[k] = { box: best, until: now + 300 }; return best;
}
// puts a stack into the box; returns what did not fit
function avvlStore(lvl, box, stack) { var h = avvlHandler(lvl, box); return h == null ? stack : AVVL_Put.insertItemStacked(h, stack, false); }
function avvlLid(s, lvl, box) {
  var x = box.x + 0.5, y = box.y + 0.5, z = box.z + 0.5;
  avvlSound(s, lvl, 'minecraft:block.barrel.open', x, y, z, 0.4, 1); s.scheduleInTicks(14, function () { avvlSound(s, lvl, 'minecraft:block.barrel.close', x, y, z, 0.4, 1); });
  avdgPart(lvl, 'minecraft:happy_villager', x, y + 0.6, z, 0.3, 0.1, 0.3, 4, 0);
}
function avvlStop(s, lvl, v, st, next) {
  if (st.stand) { avvlStand(v, false); st.stand = false; }
  if (st.bob) { avdgRun(s, lvl, 'kill @e[type=block_display,tag=' + st.bob + ']'); st.bob = ''; }
  st.act = ''; st.next = next; avvlHold(v, null);
}

// ---- the farmer: what is over the keep goes into the box
function avvlSurplus(v, box, lvl) { // without a box: how much there is; with a box: puts it in, returns how much went
  var I = v.getInventory(), kept = {}, n = 0;
  for (var i = 0; i < I.getContainerSize(); i++) {
    var t = I.getItem(i); if (t.isEmpty()) continue;
    var id = avvlItemId(t), keep = AVVL_SOWN[id] ? AVVL_KEEP.sown : id.indexOf('seed') >= 0 ? AVVL_KEEP.seed : id === 'minecraft:bread' ? AVVL_KEEP.bread : id === 'minecraft:wheat' ? AVVL_KEEP.wheat : AVVL_KEEP.other;
    var stay = Math.min(Math.max(0, keep - (kept[id] || 0)), t.getCount()), over = t.getCount() - stay; kept[id] = (kept[id] || 0) + stay;
    if (over < 1) continue;
    if (!box) { n += over; continue; }
    var went = over - avvlStore(lvl, box, t.copyWithCount(over)).getCount();
    if (went > 0) { n += went; t.shrink(went); if (t.isEmpty()) I.setItem(i, AVVL_Stack.EMPTY); }
  }
  if (box && n) I.setChanged();
  return n;
}
// ---- the fisherman: open water and a dry place beside it, within 14 blocks of the barrel
function avvlShoreOf(lvl, site, v, now) {
  var k = avvlKey(lvl, site), c = AVVL_SHORE[k]; if (c && c.until > now) return c.spot;
  var H = AVVL_Height.MOTION_BLOCKING_NO_LEAVES, wet = {}, found = [], around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  var top = function (x, z) { var q = x + ' ' + z; if (wet[q] === undefined) { var y = Number(lvl.getHeight(H, x, z)) - 1; wet[q] = { y: y, w: String(lvl.getBlock(x, y, z).id) === 'minecraft:water' }; } return wet[q]; };
  for (var x = -14; x <= 14; x++) for (var z = -14; z <= 14; z++) {
    var X = site.x + x, Z = site.z + z, a = top(X, Z); if (!a.w || Math.abs(a.y - site.y) > 6) continue;
    var n = 0; around.forEach(function (o) { if (top(X + o[0], Z + o[1]).w) n++; }); if (n < 7) continue;
    [[2, 0], [-2, 0], [0, 2], [0, -2]].forEach(function (o) {
      var b = top(X + o[0], Z + o[1]);
      if (!b.w && Math.abs(b.y - a.y) <= 1) found.push({ d: x * x + z * z, water: { x: X, y: a.y, z: Z }, stand: { x: X + o[0], y: b.y + 1, z: Z + o[1] } });
    });
  }
  found.sort(function (p, q) { return p.d - q.d; });
  var spot = null;
  for (var i = 0; i < 5 && i < found.length && !spot; i++) {
    var f = found[Math.floor(i * found.length / 5)], path = v.getNavigation()['createPath(net.minecraft.core.BlockPos,int)'](avvlAt(f.stand), 0);
    if (path != null && path.canReach()) spot = f;
  }
  AVVL_SHORE[k] = { spot: spot, until: now + (spot ? 12000 : 2400) }; return spot;
}
function avvlBobber(s, lvl, st, id, w) {
  st.bob = 'avvl_b' + id.substring(0, 8);
  [['white', 0.86], ['red', 0.93]].forEach(function (c) {
    avdgRun(s, lvl, 'summon block_display ' + (w.x + 0.5) + ' ' + (w.y + c[1]).toFixed(2) + ' ' + (w.z + 0.5) + ' {Tags:["avvl_tmp","' + st.bob + '"],block_state:{Name:"minecraft:' + c[0]
      + '_concrete"},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[-0.07f,0f,-0.07f],scale:[0.14f,0.07f,0.14f]}}');
  });
}
const AVVL_ACTS = {
  store: function (s, lvl, v, st, now) {
    if (now > st.until) { avvlStop(s, lvl, v, st, now + 600); return; }
    if (avvlDist(v, st.box) > 2.4) { avvlGo(v, st.box, 0.6, 1); return; }
    var n = avvlSurplus(v, st.box, lvl); avvlLook(v, st.box);
    if (n) avvlLid(s, lvl, st.box);
    st.full = !n; avvlStop(s, lvl, v, st, now + (n ? 500 : 1500));
  },
  carry: function (s, lvl, v, st, now) { // brings st.item home
    if (st.box && now <= st.until && avvlDist(v, st.box) > 2.4) { avvlHold(v, st.item); avvlGo(v, st.box, 0.6, 1); return; }
    if (st.box) { st.full = !avvlStore(lvl, st.box, Item.of(st.item, st.count || 1)).isEmpty(); avvlLid(s, lvl, st.box); }
    avvlStop(s, lvl, v, st, now + avvlRnd(500, 1100));
  },
  shear: function (s, lvl, v, st, now) {
    var h = st.sheep;
    if (now > st.until || h == null || h.isRemoved() || !h.readyForShearing()) { st.sheep = null; avvlStop(s, lvl, v, st, now + 800); return; }
    avvlHold(v, 'minecraft:shears'); avvlLookAt(v, h);
    if (v.distanceToSqr(h) > 5) { avvlGo(v, avvlXYZ(h.blockPosition()), 0.65, 1); return; }
    h.setSheared(true); avvlSound(s, lvl, 'minecraft:entity.sheep.shear', h.getX(), h.getY(), h.getZ(), 0.7, 1);
    avdgPart(lvl, 'minecraft:poof', h.getX(), h.getY() + 0.8, h.getZ(), 0.3, 0.2, 0.3, 4, 0.01);
    avvlHold(v, null); st.sheep = null; st.act = 'carry'; st.item = 'minecraft:' + String(h.getColor().getName()) + '_wool'; st.count = avvlRnd(1, 4); st.until = now + 400; avvlHold(v, st.item);
  },
  fish: function (s, lvl, v, st, now, id, day) {
    var f = st.shore, w = f.water;
    if (!st.at) {
      if (now > st.until) { avvlStop(s, lvl, v, st, now + 2400); return; }
      avvlHold(v, 'minecraft:fishing_rod');
      if (avvlDist(v, f.stand) > 1.1) { avvlGo(v, f.stand, 0.6, 0); return; }
      st.at = now; st.bite = now + avvlRnd(500, 1000); avvlStand(v, true); st.stand = true; avvlBobber(s, lvl, st, id, w);
      avvlSound(s, lvl, 'minecraft:entity.fishing_bobber.throw', v.getX(), v.getY() + 1, v.getZ(), 0.4, 0.5); avdgPart(lvl, 'minecraft:splash', w.x + 0.5, w.y + 0.95, w.z + 0.5, 0.1, 0, 0.1, 6, 0.1);
    }
    avvlLook(v, w); avvlHold(v, 'minecraft:fishing_rod');
    if (st.bite - now < 80 || Math.random() < 0.06) avdgPart(lvl, 'minecraft:fishing', w.x + 0.5, w.y + 0.95, w.z + 0.5, 0.3, 0, 0.3, 3, 0.02);
    if (now < st.bite) return;
    avvlSound(s, lvl, 'minecraft:entity.fishing_bobber.splash', w.x + 0.5, w.y + 1, w.z + 0.5, 0.35, 1.1); avdgPart(lvl, 'minecraft:splash', w.x + 0.5, w.y + 1, w.z + 0.5, 0.2, 0.1, 0.2, 14, 0.2);
    var d = Math.floor(day / 24000), got = st.fday === d ? st.fish : 0;
    avvlStop(s, lvl, v, st, now + 600);
    if (got >= AVVL_FISH_DAY) { st.next = now + 2400; return; }
    st.fday = d; st.fish = got + 1; st.act = 'carry'; st.item = avvlPick(AVVL_CATCH); st.count = 1; st.until = now + 500; avvlHold(v, st.item);
  },
  play: function (s, lvl, v, st, now) {
    if (now > st.until || (!v.getBrain().isActive(AVVL_Act.MEET) && !st.forced)) { avvlStop(s, lvl, v, st, now + 1200); return; }
    if (Math.random() < 0.1) avdgPart(lvl, 'minecraft:note', v.getX(), v.getY() + 2.2, v.getZ(), 0.3, 0.1, 0.3, 1, 1);
  }
};
function avvlWork(s, lvl, v, st, now) {
  var g = avvlMem(v, AVVL_MEM.JOB_SITE); if (g == null) { avvlHold(v, null); return; }
  var site = avvlXYZ(g.pos()), far = avvlDist(v, site), prof = avvlProf(v), W = AVVL_WORK[prof]; if (far > 24) return;
  if (now >= (st.look || 0)) { // once in 10 s: is there something to carry, shear or catch?
    st.look = now + 200; var box = avvlBoxOf(lvl, site, now); st.box = box; st.site = site;
    if (now >= st.next || AVVL_FORCE[prof]) {
      if (prof === 'farmer' && box && avvlSurplus(v, null, lvl) >= 16) { st.act = 'store'; st.until = now + 400; return; }
      if (prof === 'shepherd' && box) {
        var best = null, bd = 1e9;
        lvl.getEntitiesOfClass(AVVL_Sheep, new AVVL_AABB(site.x - 16, site.y - 4, site.z - 16, site.x + 17, site.y + 5, site.z + 17)).forEach(function (h) { var d = v.distanceToSqr(h); if (d < bd && h.readyForShearing()) { bd = d; best = h; } });
        if (best) { avvlHold(v, null); st.act = 'shear'; st.sheep = best; st.until = now + 500; return; }
      }
      if (prof === 'fisherman') {
        var f = avvlShoreOf(lvl, site, v, now); st.none = !f;
        if (f) { st.act = 'fish'; st.shore = f; st.at = 0; st.until = now + 600; return; }
      }
    }
  }
  if (far > 2.6) { if (far > 5) avvlHold(v, null); return; }
  if (W) avvlHold(v, W.tool);
  if (now < (st.burst || 0) || now < AVVL_BURST || prof === 'farmer') return;
  st.burst = now + avvlRnd(240, 500); AVVL_BURST = now + 30; avvlLook(v, site);
  var x = site.x + 0.5, y = site.y + 1.05, z = site.z + 0.5;
  if (!W) { var ws = v.getVillagerData().getProfession().workSound(); if (ws != null) avvlSound(s, lvl, String(AVVL_Reg.SOUND_EVENT.getKey(ws)), x, y, z, 0.35, 1); return; }
  for (var i = 0; i < W.n; i++) s.scheduleInTicks(1 + i * 13, function () {
    try {
      avvlSound(s, lvl, W.snd[0], x, y, z, W.snd[1], (W.snd[2] + Math.random() * 0.1).toFixed(2));
      W.part.forEach(function (q) { avdgPart(lvl, q[0], x, y + 0.1, z, q[2], 0.1, q[2], q[1], q[3]); });
    } catch (err) { avvlOops('stroke', err); }
  });
}
function avvlMeet(s, lvl, v, st, now, day) {
  avvlHold(v, null);
  if (AVVL_Api && AVVL_Api.music(v)) return; // 1.10.0: the villages with a board have a band of their own
  var g = avvlMem(v, AVVL_MEM.MEETING_POINT); if (g == null) return;
  var bell = avvlXYZ(g.pos()), k = avvlKey(lvl, bell), d = Math.floor(day / 24000), B = AVVL_BAND[k], force = AVVL_FORCE.music === true;
  if (avvlDist(v, bell) > 9) return;
  if (B && B.until > now && B.v != null && !B.v.isRemoved()) { // the audience
    if (v.distanceToSqr(B.v) > 120) return;
    avvlLookAt(v, B.v); if (Math.random() < 0.05 && v.onGround()) v.getJumpControl().jump();
    return;
  }
  if (!force && (B && B.day === d || day % 24000 < 9300)) return;
  var pr = avvlProf(v); if (!force && Math.random() > (pr === 'nitwit' || pr === 'none' ? 0.5 : 0.06)) return; // the idle ones are the likeliest to play
  AVVL_FORCE.music = false; st.forced = force; st.act = 'play'; st.until = now + 1800; avvlStand(v, true); st.stand = true; AVVL_BAND[k] = { day: d, v: v, until: st.until };
  avvlHold(v, avvlPick(AVVL_BAND_ITEMS), '[melody="immersive_melodies:melody/' + avvlPick(AVVL_TUNES) + '.midi",playing=true,start_time=' + now + 'L]');
}
function avvlLife(s, lvl, v, id, now, day) {
  var st = AVVL_ST[id];
  if (!st) { st = AVVL_ST[id] = { act: '', next: now + avvlRnd(60, 400), h: parseInt(id.substring(0, 6), 16) || 0 }; avvlHold(v, null); } // h: the same for a villager every day
  st.seen = now; st.v = v; st.lvl = lvl;
  if (v.isBaby()) return;
  if (AVVL_Api && AVVL_Api.busy(v)) { if (st.act || v.persistentData.contains('avvl_tool')) avvlStop(s, lvl, v, st, now + 100); return; }
  var B = v.getBrain(), tod = day % 24000;
  if (v.isSleeping() || v.isTrading() || v.isPassenger() || v.isInWater() || B.isActive(AVVL_Act.PANIC) || B.isActive(AVVL_Act.HIDE) || B.isActive(AVVL_Act.RAID)) {
    if (st.act || v.persistentData.contains('avvl_tool')) avvlStop(s, lvl, v, st, now + 200);
    return;
  }
  if ((st.act === 'fish' || st.act === 'shear') && !B.isActive(AVVL_Act.WORK)) avvlStop(s, lvl, v, st, now + 200); // the working day is over
  if (st.act) { AVVL_ACTS[st.act](s, lvl, v, st, now, id, day); return; }
  if (B.isActive(AVVL_Act.WORK)) { avvlWork(s, lvl, v, st, now); return; }
  if (B.isActive(AVVL_Act.MEET)) { avvlMeet(s, lvl, v, st, now, day); return; }
  avvlHold(v, tod >= 11000 && tod < 15000 && st.h % 5 < 3 ? 'minecraft:lantern' : null);
}

// ---- greetings
function avvlLine(s, lvl, v, p, st, day) {
  var tod = day % 24000, L = [], S = AVVL_SAY, rep = 0, raids = 0, add = function (k) { if (S[k]) S[k].forEach(function (t) { L.push(t); }); };
  try { rep = Number(v.getPlayerReputation(p)); } catch (x) { }
  if (rep < -20) return avvlPick(S.grump);
  if (v.isBaby()) return avvlPick(S.child);
  var pr = avvlProf(v);
  try { raids = avrdPd(s).getInt('avrd_renown_' + avrdTeamId(p)); } catch (x2) { }
  if (st.full && S[pr + '_full']) return avvlPick(S[pr + '_full']);
  if ((pr === 'farmer' || pr === 'shepherd') && st.site && !st.box && Math.random() < 0.6) return avvlPick(S[pr + '_no']);
  if (pr === 'fisherman' && st.none && Math.random() < 0.6) return avvlPick(S.fisherman_no);
  add(tod < 3500 ? 'morning' : tod < 9000 ? 'day' : tod < 11500 ? 'evening' : 'dusk');
  if (lvl.isRaining()) add('rain');
  if (raids > 0) add('raid');
  add(pr); add(pr);
  return avvlPick(L);
}
function avvlBubble(s, lvl, v, text) {
  var tag = 'avvl_s' + String(v.uuid).substring(0, 8), json = JSON.stringify({ text: text }).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  avdgRun(s, lvl, 'summon text_display ' + v.getX().toFixed(2) + ' ' + (v.getY() + v.getBbHeight()).toFixed(2) + ' ' + v.getZ().toFixed(2) + ' {Tags:["avvl_tmp","' + tag + '"],billboard:"center",line_width:150,background:1342177280,alignment:"center",text:\''
    + json + '\',transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0.65f,0f],scale:[0.75f,0.75f,0.75f]}}');
  avdgRun(s, lvl, 'ride @e[type=text_display,tag=' + tag + ',limit=1] mount ' + v.uuid);
  avvlSound(s, lvl, 'minecraft:entity.villager.ambient', v.getX(), v.getY() + 1.6, v.getZ(), 0.5, v.isBaby() ? 1.5 : 1);
  s.scheduleInTicks(90, function () { avdgRun(s, lvl, 'kill @e[type=text_display,tag=' + tag + ']'); });
}
function avvlGreet(s, lvl, v, p, now, day) {
  var pid = String(p.uuid), id = String(v.uuid), st = AVVL_ST[id], d = Math.floor(day / 24000), k = pid + id;
  if (!st || (AVVL_QUIET[pid] || 0) > now || AVVL_SAID[k] === d) return;
  if (v.isSleeping() || v.isTrading() || st.act === 'play' || p.isCrouching() || !v.hasLineOfSight(p) || Math.random() > 0.4) return;
  AVVL_SAID[k] = d; AVVL_QUIET[pid] = now + 240;
  avvlBubble(s, lvl, v, avvlLine(s, lvl, v, p, st, day).replace('@', String(p.username)));
  if (!st.stand) avvlLookAt(v, p);
}

function avvlPass(s) {
  AVVL_PASS++; var seen = {}, sweep = AVVL_PASS % 20 === 0, last = 0;
  s.getAllLevels().forEach(function (lvl) {
    var pl = lvl.players; if (typeof pl === 'function') pl = lvl.players();
    if (!pl || pl.isEmpty()) return;
    var now = avvlNow(lvl), day = Number(lvl.getLevelData().getDayTime()); last = Math.max(last, now);
    pl.forEach(function (p) {
      if (p.isSpectator()) return;
      var x = p.getX(), y = p.getY(), z = p.getZ(), box = new AVVL_AABB(x - AVVL_RANGE, y - 14, z - AVVL_RANGE, x + AVVL_RANGE, y + 14, z + AVVL_RANGE);
      lvl.getEntitiesOfClass(AVVL_Vil, box).forEach(function (v) {
        if (!v.isAlive()) return; var id = String(v.uuid);
        if (!seen[id]) { seen[id] = 1; try { avvlLife(s, lvl, v, id, now, day); } catch (err) { avvlOops('life ' + avvlProf(v) + ' ' + (AVVL_ST[id] || {}).act, err); } }
        if (v.distanceToSqr(p) < 20) try { avvlGreet(s, lvl, v, p, now, day); } catch (err2) { avvlOops('greet', err2); }
      });
      if (sweep) lvl.getEntitiesOfClass(AVVL_Display, box).forEach(function (d) { if (d.getTags().contains('avvl_tmp') && d.tickCount > 1600) d.discard(); }); // left over from a crash
    });
  });
  if (!sweep) return;
  for (var id in AVVL_ST) { // nobody near any more: put everything back
    var st = AVVL_ST[id]; if (last - st.seen < 60 && last >= st.seen) continue;
    try { if (st.v && !st.v.isRemoved()) avvlStop(s, st.lvl, st.v, st, 0); else if (st.bob) avdgRun(s, st.lvl, 'kill @e[type=block_display,tag=' + st.bob + ']'); } catch (err3) { }
    delete AVVL_ST[id];
  }
}
var AVVL_REST = false;
function avvlRest(s) { for (var id in AVVL_ST) { var q = AVVL_ST[id]; if (q.v && !q.v.isRemoved()) avvlStop(s, q.lvl, q.v, q, 0); } }
ServerEvents.tick(function (e) {
  var s = e.server; if (s.getTickCount() % 10 !== 3) return;
  // «/деревня усыпить» stops this too; whoever is at something puts it down once
  if (s.persistentData.getBoolean('avvl_off') || AVVL_Api && AVVL_Api.asleep()) { if (!AVVL_REST) { AVVL_REST = true; try { avvlRest(s); } catch (err0) { avvlOops('rest', err0); } } return; }
  AVVL_REST = false;
  try { avvlPass(s); } catch (err) { avvlOops('pass', err); }
});
// before the click is handled: the hand must be empty, the instrument mod would throw its item out
ItemEvents.entityInteracted(function (e) {
  var v = e.target; if (!(v instanceof AVVL_Vil) || !v.persistentData.contains('avvl_tool')) return;
  try {
    var lvl = avdgLevel(v), st = AVVL_ST[String(v.uuid)];
    if (st) avvlStop(e.server, lvl, v, st, avvlNow(lvl) + 200); else avvlHold(v, null);
  } catch (err) { avvlOops('click', err); }
});
ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments;
  e.register(C.literal('avvillage').requires(function (src) { return src.hasPermission(2); }).then(C.argument('what', Arg.STRING.create(e)).executes(function (ctx) {
    var s = ctx.source.getServer(), w = String(Arg.STRING.getResult(ctx, 'what')), say = function (t) { ctx.source.sendSystemMessage(Text.of(t)); };
    return avdgLater(s, 'avvillage', function () {
      if (w === 'off' || w === 'on') {
        s.persistentData.putBoolean('avvl_off', w === 'off');
        if (w === 'off') avvlRest(s);
        say('Жизнь деревни: ' + (w === 'on' ? 'включена' : 'выключена'));
      } else if (w === 'music') { AVVL_FORCE.music = true; say('Музыка начнётся, как только жители соберутся у колокола (время 9000–11000)'); }
      else if (w === 'fish' || w === 'shear' || w === 'store') {
        var pr = { fish: 'fisherman', shear: 'shepherd', store: 'farmer' }[w]; AVVL_FORCE[pr] = true; s.scheduleInTicks(400, function () { AVVL_FORCE[pr] = false; });
        say('Начнут в ближайшие 20 секунд, если сейчас рабочее время (2000–9000): ' + { fish: 'рыбаки', shear: 'пастухи', store: 'фермеры' }[w]);
      } else {
        var c = {}; for (var i in AVVL_ST) { var a = AVVL_ST[i].act || 'обычные дела'; c[a] = (c[a] || 0) + 1; }
        say('Жители рядом с игроками: ' + JSON.stringify(c) + ', ошибок ' + AVVL_ERR);
      }
    });
  })));
});
