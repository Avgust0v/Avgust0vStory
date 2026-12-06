// AvgustovStory 1.5.0 (06.12.2026, user: «Ставь сразу всё только с твоими правками но без еды, ещё раз всё проанализируй
// чтобы всё сочеталось и соблюдало лор нашей сборки»): Create Nuclear, Tom's Simple Storage + Create Contraption Terminals,
// Create Prismatic Shine. Plan and reasons: PLAN_ADDONS_WEAPONS.md in the build folder.
//
// Create Nuclear 2.0.2 = the atomic power of era 6 (war): the reactor controller already asks for 4 netherite ingots and a
// nether star (the Wither), the core for precision mechanisms and steel. What it would break, and what is done about it:
// - `createnuclear:mixing/steel` (iron + coal dust in an unheated mixer) is cheap steel in era 1, and steel is TFMG's
//   era 5 (and netherite needs steel): removed;
// - its lead, steel and their nuggets/blocks are the same `c:` tags as TFMG's: unified to TFMG in avgustov_ore_unify.js;
// - lead, thorium and nitrate ores do not generate (kubejs/data/createnuclear/neoforge/biome_modifier): lead is TFMG's,
//   thorium is New Age's (one thorium ore in the world: a millstone grinds New Age thorium into Nuclear thorium dust),
//   nitrate comes from washing TFMG limesand (Nuclear's own recipe when TFMG is present). Uranium ore and the autunite
//   stone layer stay: they are Nuclear's own;
// - its crushing of raw copper and raw zinc (with a lead nugget) duplicates Create's own recipes for the same items, and
//   the crushing wheel would pick one of the two at random: removed, Create's stay.
ServerEvents.recipes(event => {
  event.remove({ id: 'createnuclear:mixing/steel' })
  event.remove({ id: 'createnuclear:crushing/raw_copper' })
  event.remove({ id: 'createnuclear:crushing/raw_zinc' })
  event.custom({
    type: 'create:milling',
    ingredients: [{ item: 'create_new_age:thorium' }],
    results: [{ id: 'createnuclear:thorium_dust' }, { id: 'createnuclear:thorium_dust', chance: 0.25 }],
    processing_time: 200,
  }).id('avgustov:addons15/thorium_dust_from_new_age_thorium')

  // Tom's Simple Storage 2.4.2: as shipped almost vanilla (planks, chests, a diamond, an ender pearl), so a whole-base
  // storage network in era 0. The network parts now need the factory era (brass casing + electron tube, the same as
  // Create's own logistics), the wireless terminal the rails era (precision mechanism); the advanced wireless one already
  // needs netherite. Cables, proxies, filters, trims and crates stay cheap: without a terminal they are just furniture.
  // Create Contraption Terminals has no items: it lets these terminals work on trains and other contraptions.
  const toms = (name, pattern, key) => {
    event.remove({ id: 'toms_storage:' + name })
    event.shaped('toms_storage:' + name, pattern, key).id('avgustov:addons15/toms_' + name)
  }
  toms('storage_terminal', ['PCP', 'EGg', 'PBP'], {
    P: '#minecraft:planks', C: 'minecraft:comparator', E: 'create:electron_tube', G: '#c:dusts/glowstone',
    g: '#c:glass_blocks/colorless', B: 'create:brass_casing' })
  toms('crafting_terminal', ['cEc', 'BtB', 'cEc'], {
    c: 'minecraft:crafting_table', E: 'create:electron_tube', B: 'create:brass_casing', t: 'toms_storage:storage_terminal' })
  toms('inventory_connector', ['PCP', 'cBc', 'PEP'], {
    P: '#minecraft:planks', C: 'minecraft:comparator', c: '#c:chests', B: 'create:brass_casing', E: 'create:electron_tube' })
  toms('inventory_cable_connector', [' qP', 'CcE', ' BP'], {
    q: '#c:gems/quartz', P: '#minecraft:planks', C: 'toms_storage:inventory_cable', c: '#c:chests', E: 'create:electron_tube',
    B: 'create:brass_casing' })
  toms('wireless_terminal', ['PCP', 'aGg', 'PMP'], {
    P: '#minecraft:planks', C: 'minecraft:comparator', a: 'minecraft:spyglass', G: '#c:dusts/glowstone',
    g: '#c:glass_blocks/colorless', M: 'create:precision_mechanism' })
})
