// ignored: true
// 1.7.0 (16.12.2026): заменён модом avgustov_threat (mark/Lands.java, mark/SpawnRules.java). Файл есть на живом сервере 1.6.1, поэтому остаётся в сборке выключенным: так он заменит старый.
// Вернуть скрипту работу: убрать первую строку, мод тогда сам отойдёт (core/Sys.java). avgustov_elites.js и avgustov_mob_zones.js возвращайте только вместе.
// AvgustovStory 1.1-dev.11j: mob zones (mob audit 2026-11-19, tested on boottest-1.1).
// Overworld monsters get harder with distance from 0 0 (same rings as tools/distance_loot.js) and with the world era:
//   zone: core < 800 | home < 2000 | far < 3500 | remote (max(|x|,|z|), like the loot rings)
//   era bonus: scoreboard av_era for the holder #world (set by a command reward in each era-gate quest, it only goes up):
//              era < 2 -> +0, brass quest (sets 2) -> +1, steel quest (sets 6) and later -> +2 (VERSIONS.md; audit 19.11)
//   level = min(4, zone + era bonus)
// 1. Gate: listed mini-bosses do not spawn NATURALLY below their level (structures, spawners, eggs untouched).
// 2. Scaling: once, at spawn, permanent attribute modifiers (survive reloads); bosses in AVBS (avgustov_bosses.js) are skipped,
//    they have the B1-B6 ladder and party scaling. Normal mobs get no party scaling: every player already has own mob cap.
// 3. Elites: a small share gets x2 health and Speed I; since 1.6.2 they are «Меченые» with a name, a look and one or two
//    traits, and their reward lives there too (avgustov_elites.js).
// 4. Other dimensions (1.6.2, 16.12.2026; before, the Nether and the End stayed vanilla in every era, so past steel they
//    were safer than the overworld's edge): Nether rings 300 / 900 / 1800 blocks + the same era bonus, with milder
//    health and attack (AVMZ_SOFT: half the overworld's bonus; Nether mobs are stronger to begin with); the End: the
//    dragon's island (300 blocks) stays as it was, beyond it level 2 + (era 6+: 1).
// Every hook is wrapped (Neruina stops the server after repeated entity-tick exceptions).
const AVMZ_Finalize = Java.loadClass('net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent');
const AVMZ_Enemy = Java.loadClass('net.minecraft.world.entity.monster.Enemy');
const AVMZ_EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
const AVMZ_Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
const AVMZ_Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
const AVMZ_Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
const AVMZ_RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
const AVMZ_Effect = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
const AVMZ_Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
const AVMZ_ScoreHolder = Java.loadClass('net.minecraft.world.scores.ScoreHolder');

const AVMZ_RINGS = [800, 2000, 3500];                 // zone 0..3
const AVMZ_NETHER = [300, 900, 1800];
const AVMZ_SOFT = 0.5;                                // share of the health / attack / armour bonus outside the overworld
const AVMZ_HP = [0, 0.2, 0.5, 1.0, 1.5];               // ADD_MULTIPLIED_BASE on max health, by level
const AVMZ_ATK = [0, 0, 1, 2, 3];                      // + attack damage
const AVMZ_ARMOR = [0, 0, 2, 4, 6];                    // + armor
const AVMZ_ELITE = [0, 0.02, 0.04, 0.07, 0.10];        // elite chance
// minimum level for a NATURAL / CHUNK_GENERATION spawn
const AVMZ_GATE = {
  'mutantmonsters:mutant_zombie': 1, 'mutantmonsters:mutant_skeleton': 1, 'mutantmonsters:mutant_creeper': 1,
  'mutantmonsters:mutant_enderman': 4,                 // safety net; config weight should be 0
  'enderzoology:fallen_knight': 1, 'rottencreatures:dead_beard': 1,
  'minecraft:illusioner': 1, 'friendsandfoes:illusioner': 1
};
// spawn reasons that get scaled (eggs, commands, buckets, breeding, conversions, trial spawners are left alone)
const AVMZ_SCALE = { NATURAL: 1, CHUNK_GENERATION: 1, SPAWNER: 1, STRUCTURE: 1, PATROL: 1, REINFORCEMENT: 1, JOCKEY: 1 };
const AVMZ_ID = function (s) { return AVMZ_RL.fromNamespaceAndPath('avgustov', s); };

var AVMZ_ERA = 0, AVMZ_OOPS = false;
const avmzOops = function (err) { if (!AVMZ_OOPS) { AVMZ_OOPS = true; console.error('[avgustov] mob zones failed: ' + err); } };

ServerEvents.loaded(function (e) { e.server.runCommandSilent('scoreboard objectives add av_era dummy'); });
ServerEvents.tick(function (e) {
  if (e.server.tickCount % 200 !== 0) return;
  try {
    var sb = e.server.getScoreboard(), obj = sb.getObjective('av_era');
    var info = obj ? sb.getPlayerScoreInfo(AVMZ_ScoreHolder.forNameOnly('#world'), obj) : null;
    AVMZ_ERA = info ? info.value() : 0;
  } catch (err) { avmzOops(err); }
});

const avmzAdd = function (m, attr, key, amount, op) {
  var a = m.getAttribute(attr); if (!a || !amount) return;
  // 1.2.3: removeModifier(id) is ambiguous for Rhino and threw here since 19.11, so no mob was ever scaled
  a.addOrReplacePermanentModifier(new AVMZ_Modifier(AVMZ_ID(key), amount, op));
};

NativeEvents.onEvent(AVMZ_Finalize, function (e) {
  try {
    var m = e.getEntity(); if (!(m instanceof AVMZ_Enemy)) return;
    var lv = m.level; if (typeof lv === 'function') lv = m.level();   // KubeJS: level is a property
    var dm = lv.dimension; if (typeof dm === 'function') dm = lv.dimension();
    dm = String(dm);
    var over = dm.indexOf('minecraft:overworld') >= 0, nether = dm.indexOf('minecraft:the_nether') >= 0, end = dm.indexOf('minecraft:the_end') >= 0;
    if (!over && !nether && !end) return;
    var tt = m.getType(), ts = String(tt), id = (ts.indexOf(':') > 0 && ts.indexOf(' ') < 0) ? ts : String(AVMZ_EntityType.getKey(tt)), why = String(e.getSpawnType());
    var d = Math.max(Math.abs(e.getX()), Math.abs(e.getZ())), zone = 0;
    var rings = nether ? AVMZ_NETHER : AVMZ_RINGS, bonus = AVMZ_ERA >= 6 ? 2 : AVMZ_ERA >= 2 ? 1 : 0;
    while (zone < rings.length && d >= rings[zone]) zone++;
    var lvl = end ? (d < 300 ? 0 : AVMZ_ERA >= 6 ? 3 : 2) : Math.min(4, zone + bonus), soft = over ? 1 : AVMZ_SOFT;
    var gate = over ? AVMZ_GATE[id] : undefined;
    if (gate !== undefined && lvl < gate && (why === 'NATURAL' || why === 'CHUNK_GENERATION')) { e.setSpawnCancelled(true); return; }
    if (typeof AVBS !== 'undefined' && AVBS[id]) return;
    if (!lvl || !AVMZ_SCALE[why]) return;
    avmzAdd(m, AVMZ_Attributes.MAX_HEALTH, 'zone_hp', AVMZ_HP[lvl] * soft, AVMZ_Op.ADD_MULTIPLIED_BASE);
    avmzAdd(m, AVMZ_Attributes.ATTACK_DAMAGE, 'zone_atk', AVMZ_ATK[lvl] * soft, AVMZ_Op.ADD_VALUE);
    avmzAdd(m, AVMZ_Attributes.ARMOR, 'zone_armor', AVMZ_ARMOR[lvl] * soft, AVMZ_Op.ADD_VALUE);
    if (Math.random() < AVMZ_ELITE[lvl] * (typeof avweMul === 'function' ? avweMul('hunt') : 1)) { // weekend «Большая охота»: twice as many
      avmzAdd(m, AVMZ_Attributes.MAX_HEALTH, 'zone_elite', 1.0, AVMZ_Op.ADD_MULTIPLIED_BASE);
      m.addEffect(new AVMZ_Effect(AVMZ_Effects.MOVEMENT_SPEED, -1, 0));
      m.persistentData.putBoolean('avElite', true);
      m.persistentData.putInt('avZone', lvl);
      avelMark(m, lvl);                               // name, look, traits; the reward is in avgustov_elites.js
    }
    m.persistentData.putInt('avZone', lvl);
    m.setHealth(m.getMaxHealth());
  } catch (err) { avmzOops(err); }
});
// Era-gate quests (first quest of era_2_brass, era_6_steel, ...): command reward, elevated permissions:
//   execute unless score #world av_era matches 2.. run scoreboard players set #world av_era 2

