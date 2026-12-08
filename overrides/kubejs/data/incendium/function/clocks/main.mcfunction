# AvgustovStory 1.6.0: облегчённая копия incendium:clocks/main из Incendium 5.4.4.
# Каждый @e без координат перебирает все сущности всех миров; оригинал делал это 9 раз за тик.
# Отличия от оригинала:
#  - первичная настройка мобов и проверка их id — раз в 4 тика (задержка до 0.15 с у новых мобов);
#  - заморозка: один проход вместо двух;
#  - щиты: in.cd_shield ставится только игрокам, поэтому @a вместо @e.
# clock: 1t
schedule function incendium:clocks/main 1t replace
function incendium:technical/main
execute as @a at @s run function incendium:player/main
function incendium:castle/main
# mob init (раз в 4 тика)
scoreboard players add $avg.slow in.dummy 1
execute if score $avg.slow in.dummy matches 4.. run function avgustov:incendium/slow
execute as @e[type=#incendium:mobs_no_player, tag=in.ticking_entity] at @s run function incendium:entity/mob/main
execute as @e[type=#incendium:mobs,scores={in.frozen=1..}] at @s run function avgustov:incendium/frozen
# other
execute as @e[type=#incendium:other, tag=!in.checked] at @s run function incendium:entity/other/init
execute as @e[type=#incendium:other, tag=in.ticking_entity] at @s run function incendium:entity/other/main
execute if entity @a[tag=nbs_borderofli] run function incendium:border_of_life/tick
# shield cloud effect clear
execute if entity @a[scores={in.cd_shield=1..},predicate=incendium:holding/radiation_shield] run effect clear @a[scores={in.cd_shield=1..},predicate=incendium:holding/radiation_shield] poison
execute if entity @a[scores={in.cd_shield=1..},predicate=incendium:holding/necrotic_shield] run effect clear @a[scores={in.cd_shield=1..},predicate=incendium:holding/necrotic_shield] wither
