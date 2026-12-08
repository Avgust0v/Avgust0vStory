# AvgustovStory: вызывается из incendium:clocks/main раз в 4 тика.
scoreboard players set $avg.slow in.dummy 0
execute as @e[type=#incendium:mobs_no_player, tag=!in.checked] at @s run function incendium:entity/mob/init
execute as @e[type=#incendium:mobs_no_player] unless score @s in.eid matches 0..32767 run function incendium:technical/entity_id/check
