// AvgustovStory 1.4.0 (03.12.2026, user: "посмотреть бесполезные предметы и сделать полезнее, например мех с животных"):
// mob drops that no recipe used (tools/deadend_audit.js on the server's own recipe and loot dump) get a use that fits
// the pack's systems:
// - fur (bears, tigers, lions, mammoths, moles, rats, capybaras) -> warm string on the LSO sewing table, the material of
//   the warm lining the cold bosses ask for ("Холод: тёплая подкладка"); 4 fur -> leather;
// - fat (whales, mammoths, boars) -> candles; it also burns (kubejs/data/neoforge/data_maps/item/furnace_fuels.json);
// - antlers, teeth, crab shells and claws -> bone meal on the millstone and the crushing wheel (farms);
// - dragonfly wings -> phantom membrane (elytra repair, slow falling for the ship era);
// - penguin feathers, hyper and zombified rabbit feet, bone spider eyes, tropical slime balls -> their vanilla twins;
// - scorpion poison glands -> fermented spider eye; withering dust -> wither rose.
ServerEvents.recipes(event => {
  const id = s => 'avgustov:animal/' + s
  const crush = (type, input, results, name, time) => event.custom({ type: type, ingredients: [{ item: input }], results: results, processing_time: time })
    .id(id(type.split(':')[1] + '/' + name))

  // fur
  event.custom({ type: 'legendarysurvivaloverhaul:sewing', base: { item: 'minecraft:string' }, addition: { item: 'naturalist:fur' },
    result: { id: 'legendarysurvivaloverhaul:warm_string', count: 2 } }).id(id('warm_string_from_fur'))
  event.shaped('minecraft:leather', ['FF', 'FF'], { F: 'naturalist:fur' }).id(id('leather_from_fur'))
  // fat
  event.shapeless(Item.of('minecraft:candle', 2), ['naturalist:fat', 'minecraft:string']).id(id('candle_from_fat'))
  // bones of beasts and shells
  const BONY = [
    ['naturalist:antler', 'antler', 4, [{ id: 'minecraft:bone', chance: 0.5 }]],
    ['naturalist:tooth', 'tooth', 2, [{ id: 'minecraft:flint', chance: 0.25 }]],
    ['livingthings:crab_shell', 'crab_shell', 3, []],
    ['friendsandfoes:crab_claw', 'crab_claw', 2, []],
    ['spawn:coastal_crab_claw', 'coastal_crab_claw', 2, []],
  ]
  BONY.forEach(b => {
    crush('create:milling', b[0], [{ id: 'minecraft:bone_meal', count: Math.max(1, b[2] - 1) }], b[1], 150)
    crush('create:crushing', b[0], [{ id: 'minecraft:bone_meal', count: b[2] }].concat(b[3]), b[1], 150)
  })
  // wings, feathers, feet, eyes, slime
  event.shaped('minecraft:phantom_membrane', [' W ', 'W W', ' W '], { W: 'crittersandcompanions:dragonfly_wing' }).id(id('phantom_membrane_from_wings'))
  event.shapeless('minecraft:feather', ['friendsandfoes:penguin_feather']).id(id('feather_from_penguin'))
  event.shapeless(Item.of('minecraft:rabbit_foot', 2), ['earthmobsmod:hyper_rabbit_foot']).id(id('rabbit_foot_from_hyper'))
  event.custom({ type: 'create:splashing', ingredients: [{ item: 'earthmobsmod:zombified_rabbit_foot' }], results: [{ id: 'minecraft:rabbit_foot' }] })
    .id(id('splashing/zombified_rabbit_foot'))
  event.shapeless('minecraft:spider_eye', ['earthmobsmod:bone_spider_eye']).id(id('spider_eye_from_bone_spider'))
  event.shapeless('minecraft:slime_ball', ['earthmobsmod:tropical_ball']).id(id('slime_from_tropical'))
  // poisons
  event.shapeless('minecraft:fermented_spider_eye', ['naturalist:scorpion_poison_gland', 'minecraft:brown_mushroom', 'minecraft:sugar']).id(id('fermented_eye_from_gland'))
  event.shapeless('minecraft:wither_rose', ['enderzoology:withering_dust', 'minecraft:poppy']).id(id('wither_rose_from_dust'))
})
