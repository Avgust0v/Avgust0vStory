// AvgustovStory 1.8.0 (20.12.2026, user: «Ярмарочный купец по выходным у доски деревни с редкими вещами за монеты»):
// a fair merchant comes to the notice board of every village each weekend, Friday 18:00 to Sunday 24:00 Moscow time
// (the same window as the weekend events of the raids mod). He sells rare things that are hard to come by otherwise,
// for Numismatics coins, so the coins from marked mobs and the kitchen have somewhere to go. No diamonds, no Mending,
// nothing of a later era: only seeds, saplings, discs, patterns, sherds, trims and eggs.
// - The boards come from the village mod (VillageApi.boards, Living Village 2.0). Without it nobody comes.
// - 1.9.0: he comes only when the village has built his fair stall on the square (stall, sx/sy/sz); no stall, no merchant.
// - He comes only when the chunk of the board is loaded (somebody is near), never loads a chunk himself, places no block.
// - wandering_trader with the tag av_fair, NoAI (stands at his stall), invulnerable, DespawnDelay 0 (never leaves by himself);
//   6 offers that change every week.
// - Every minute: comes where he has not been this weekend, goes away when the weekend is over (or on the next one, when nobody was near in between).
// State: server persistentData avfr {week, b_<x>_<z>: 1}. Op level 2: /avfair status | here | at <x y z> | open | close | auto | clear.
const AVFR_Api = Platform.isLoaded('avgustov_village') ? Java.loadClass('avgustov.village.VillageApi') : null;
const AVFR_Tag = Java.loadClass('net.minecraft.nbt.CompoundTag');
const AVFR_Pos = Java.loadClass('net.minecraft.core.BlockPos');
const AVFR_Dir = Java.loadClass('net.minecraft.core.Direction');
const AVFR_Trader = Java.loadClass('net.minecraft.world.entity.npc.WanderingTrader');
const AVFR_AABB = Java.loadClass('net.minecraft.world.phys.AABB');
const AVFR_MSK = 3 * 3600000, AVFR_DAY = 86400000, AVFR_NAME = 'Ярмарочный купец';
// coins: spur 1, bevel 8, sprocket 16, cog 64
const AVFR_CHEAP = [
  ['minecraft:name_tag', 1, 'bevel', 1], ['minecraft:saddle', 1, 'bevel', 2], ['minecraft:lead', 2, 'bevel', 1],
  ['minecraft:golden_carrot', 6, 'bevel', 1], ['minecraft:cherry_sapling', 2, 'bevel', 1], ['minecraft:mangrove_propagule', 2, 'bevel', 1],
  ['minecraft:flowering_azalea', 2, 'bevel', 1], ['minecraft:pitcher_pod', 1, 'bevel', 2], ['minecraft:torchflower_seeds', 2, 'bevel', 2],
  ['minecraft:glow_ink_sac', 4, 'bevel', 1]];
const AVFR_LOOKS = [
  ['minecraft:music_disc_otherside', 1, 'sprocket', 2], ['minecraft:music_disc_relic', 1, 'sprocket', 2], ['minecraft:music_disc_creator', 1, 'sprocket', 2],
  ['minecraft:music_disc_precipice', 1, 'sprocket', 2], ['minecraft:music_disc_pigstep', 1, 'sprocket', 2], ['minecraft:music_disc_creator_music_box', 1, 'sprocket', 2],
  ['minecraft:flow_banner_pattern', 1, 'sprocket', 1], ['minecraft:guster_banner_pattern', 1, 'sprocket', 1], ['minecraft:globe_banner_pattern', 1, 'sprocket', 1],
  ['minecraft:piglin_banner_pattern', 1, 'sprocket', 1]];
const AVFR_SHERDS = ['angler', 'archer', 'arms_up', 'blade', 'brewer', 'burn', 'danger', 'explorer', 'flow', 'friend', 'guster', 'heart', 'heartbreak',
  'howl', 'miner', 'mourner', 'plenty', 'prize', 'scrape', 'sheaf', 'shelter', 'skull', 'snort'];
const AVFR_LIFE = [['minecraft:axolotl_bucket', 1, 'sprocket', 2], ['minecraft:turtle_egg', 2, 'sprocket', 2], ['minecraft:sniffer_egg', 1, 'cog', 2]];
const AVFR_TRIMS = [['sentry', 1], ['dune', 1], ['coast', 1], ['wild', 1], ['tide', 1], ['snout', 1], ['rib', 1], ['wayfinder', 1], ['shaper', 1],
  ['raiser', 1], ['host', 1], ['flow', 1], ['bolt', 1], ['ward', 2], ['vex', 2], ['eye', 2], ['silence', 2], ['spire', 2]];

// days from Monday 05.01.1970 in Moscow time; open from day 4.75 of the week (Friday 18:00) to its end
var AVFR_FORCE = null; // true / false from /avfair open|close (checks), null = by the clock
function avfrClock() { var d = (Date.now() + AVFR_MSK) / AVFR_DAY - 4, w = Math.floor(d / 7); return { week: w, open: AVFR_FORCE !== null ? AVFR_FORCE : d - w * 7 >= 4.75 }; }
function avfrState(s) { var r = s.persistentData; if (!r.contains('avfr')) r.put('avfr', new AVFR_Tag()); return r.getCompound('avfr'); }
// the six offers of a week: two cheap, a disc or pattern, a sherd, a live one, a trim
function avfrGoods(week) {
  var pick = function (a, k) { return a[((week * k) % a.length + a.length) % a.length]; };
  var c1 = pick(AVFR_CHEAP, 3), c2 = AVFR_CHEAP[(AVFR_CHEAP.indexOf(c1) + 1 + week % 4) % AVFR_CHEAP.length];
  var t = pick(AVFR_TRIMS, 7);
  return [c1, c2, pick(AVFR_LOOKS, 5), ['minecraft:' + pick(AVFR_SHERDS, 11) + '_pottery_sherd', 1, 'sprocket', 1], pick(AVFR_LIFE, 1),
    ['minecraft:' + t[0] + '_armor_trim_smithing_template', 1, 'cog', t[1]]];
}
function avfrOffers(week) {
  return avfrGoods(week).map(function (g) {
    var uses = g[2] === 'bevel' ? 3 : g[2] === 'sprocket' ? 2 : 1;
    return '{buy:{id:"numismatics:' + g[2] + '",count:' + g[3] + '},sell:{id:"' + g[0] + '",count:' + g[1] + '},maxUses:' + uses + ',rewardExp:0b,xp:0}';
  }).join(',');
}
// a free spot next to the board: firm ground, two blocks of air, 2 to 5 blocks away; null when the place is not loaded
function avfrSpot(lvl, b) {
  var best = null;
  for (var r = 2; r <= 5 && !best; r++) for (var dx = -r; dx <= r && !best; dx++) for (var dz = -r; dz <= r && !best; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (var dy = 2; dy >= -3 && !best; dy--) {
      var p = new AVFR_Pos(b.x + dx, b.y + dy, b.z + dz);
      if (!lvl.isLoaded(p) || !lvl.isLoaded(p.below())) continue;
      var under = lvl.getBlockState(p.below());
      if (!under.isFaceSturdy(lvl, p.below(), AVFR_Dir.UP) || !lvl.getBlockState(p).isAir() || !lvl.getBlockState(p.above()).isAir() || !lvl.getFluidState(p.below()).isEmpty()) continue;
      best = p;
    }
  }
  return best;
}
function avfrHere(lvl, b) { var out = []; lvl.getEntitiesOfClass(AVFR_Trader, new AVFR_AABB(b.x - 24, b.y - 12, b.z - 24, b.x + 24, b.y + 12, b.z + 24)).forEach(function (t) { if (t.getTags().contains('av_fair')) out.push(t); }); return out; }
function avfrSummon(s, p, week) {
  s.runCommandSilent('execute in minecraft:overworld run summon minecraft:wandering_trader ' + p.x + ' ' + p.y + ' ' + p.z +
    ' {Tags:["av_fair","avfr_' + week + '"],CustomName:\'"' + AVFR_NAME + '"\',CustomNameVisible:1b,NoAI:1b,Invulnerable:1b,PersistenceRequired:1b,Silent:0b,DespawnDelay:0,Offers:{Recipes:[' + avfrOffers(week) + ']}}');
  s.runCommandSilent('execute in minecraft:overworld run particle minecraft:happy_villager ' + p.x + ' ' + (p.y + 1) + ' ' + p.z + ' 0.4 0.6 0.4 0 12');
}
function avfrBoards(s) {
  if (!AVFR_Api) return [];
  try { var l = AVFR_Api.boards(s.overworld()), out = []; for (var i = 0; i < l.size(); i++) out.push(l.get(i)); return out; } catch (err) { return []; } // no such method yet: nobody comes
}
function avfrPass(s) {
  var c = avfrClock(), st = avfrState(s), lvl = s.overworld();
  if (st.getInt('week') !== c.week) { s.persistentData.put('avfr', new AVFR_Tag()); st = avfrState(s); st.putInt('week', c.week); }
  avfrBoards(s).forEach(function (t) {
    var b = { x: t.getInt('x'), y: t.getInt('y'), z: t.getInt('z') }, key = 'b_' + b.x + '_' + b.z;
    if (!lvl.isLoaded(new AVFR_Pos(b.x, b.y, b.z))) return;
    var here = avfrHere(lvl, b);
    if (!c.open) { here.forEach(function (m) { m.discard(); }); return; }
    // 1.13.0: nobody was near while the fair was closed, so the merchant of a past week is still here with his used-up offers: he goes, a new one comes.
    // One without the tag of a week came before 1.13.0: he stays only for the weekend he came for.
    here = here.filter(function (m) {
      var tags = m.getTags(), own = tags.contains('avfr_' + c.week), any = String(tags).indexOf('avfr_') >= 0;
      if (own || (!any && st.getBoolean(key))) return true;
      m.discard(); return false;
    });
    if (here.length || st.getBoolean(key)) return;
    // 1.9.0 (user, 21.12.2026: «торговец новый должен иметь своё место, пока его жители не построят, он не приходит»):
    // he comes only to the stall the village built on its square (VillageApi.boards: stall = 1, sx sy sz = where he stands).
    if (!t.getBoolean('stall') || !t.contains('sx')) return;
    var p = new AVFR_Pos(t.getInt('sx'), t.getInt('sy'), t.getInt('sz'));
    avfrSummon(s, p, c.week); st.putBoolean(key, true);
    var name = t.getString('name') || 'деревня';
    s.runCommandSilent('tellraw @a ' + JSON.stringify(['', { text: '⚖ ', color: 'gold' }, { text: AVFR_NAME, color: 'yellow' },
      { text: ' приехал: «' + name + '», у доски до конца воскресенья. Редкие вещи за монеты.', color: 'gray' }]));
  });
}
ServerEvents.tick(function (e) {
  var s = e.server; if (s.getTickCount() % 1200 !== 611) return;
  try { avfrPass(s); } catch (err) { console.error('avgustov_fair: ' + err); }
});
ServerEvents.commandRegistry(function (e) {
  var C = e.commands, Arg = e.arguments;
  var reply = function (ctx, t) { ctx.source.sendSystemMessage(Text.of(t)); return 1; };
  e.register(C.literal('avfair').requires(function (src) { return src.hasPermission(2); })
    .then(C.literal('status').executes(function (ctx) {
      var s = ctx.source.getServer(), c = avfrClock();
      return reply(ctx, 'Ярмарка: неделя ' + c.week + (c.open ? ', открыта' : ', закрыта') + '; досок ' + avfrBoards(s).length + (AVFR_Api ? '' : ' (нет мода деревни)') +
        '; товары: ' + avfrGoods(c.week).map(function (g) { return g[0].replace('minecraft:', '') + '×' + g[1] + '=' + g[3] + ' ' + g[2]; }).join(', ') + '; ' + avfrState(s).toString());
    }))
    .then(C.literal('here').executes(function (ctx) { // a merchant at the player's feet, for checks
      var p = ctx.source.getPlayerOrException(), b = p.blockPosition(); avfrSummon(p.server, b, avfrClock().week); return reply(ctx, 'Купец поставлен.');
    }))
    .then(C.literal('at').then(C.argument('x', Arg.INTEGER.create(e)).then(C.argument('y', Arg.INTEGER.create(e)).then(C.argument('z', Arg.INTEGER.create(e)).executes(function (ctx) {
      var p = { x: Arg.INTEGER.getResult(ctx, 'x'), y: Arg.INTEGER.getResult(ctx, 'y'), z: Arg.INTEGER.getResult(ctx, 'z') }; avfrSummon(ctx.source.getServer(), p, avfrClock().week); return reply(ctx, 'Купец поставлен: ' + p.x + ' ' + p.y + ' ' + p.z);
    })))))
    .then(C.literal('open').executes(function (ctx) { AVFR_FORCE = true; avfrPass(ctx.source.getServer()); return reply(ctx, 'Ярмарка открыта вручную.'); }))
    .then(C.literal('close').executes(function (ctx) { AVFR_FORCE = false; avfrPass(ctx.source.getServer()); return reply(ctx, 'Ярмарка закрыта вручную.'); }))
    .then(C.literal('auto').executes(function (ctx) { AVFR_FORCE = null; return reply(ctx, 'Ярмарка по часам.'); }))
    .then(C.literal('clear').executes(function (ctx) {
      var s = ctx.source.getServer(), n = 0; s.overworld().getEntitiesOfClass(AVFR_Trader, ctx.source.getPlayerOrException().getBoundingBox().inflate(64)).forEach(function (t) { if (t.getTags().contains('av_fair')) { t.discard(); n++; } });
      s.persistentData.put('avfr', new AVFR_Tag()); return reply(ctx, 'Убрано купцов: ' + n + ', отметки недели сброшены.');
    })));
});
