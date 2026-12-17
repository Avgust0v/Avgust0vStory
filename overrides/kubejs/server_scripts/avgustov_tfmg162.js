// AvgustovStory 1.6.2 (16.12.2026): TFMG recipes, found by the second review of the quest book (rigs on the test server).
// - Create Metalwork 3.1.0 writes its chemical vat recipes for an older TFMG: machines "tfmg:mixing", vats "tfmg:steel_vat",
//   "tfmg:cast_iron_vat", "tfmg:firebrick_lined_vat". TFMG 1.3.3a registers "mixer", "steel", "cast_iron", "fireproof", so
//   none of these recipes can ever run, yet JEI shows them all. Its recipes for the blast furnace, the casting basin and
//   the basins do work and stay. The same goes for one copy of the arc furnace steel recipe in the tfmg namespace; the
//   working one is tfmg:vat/arc_furnace_steel.
// - Magnets: the first generator needs three and the polarizer needs a generator, so TFMG leaves only lightning, which turns
//   about every third ingot into a magnet. A server can wait for a thunderstorm for hours. The Tesla coil of Crafts &
//   Additions is the way round it: slow, but it loses nothing.
ServerEvents.recipes(event => {
  event.remove({ id: /^createmetalwork:tfmg\/(vat_|arc_furnace|leaching|electrolysis|centrifuge)/ })
  event.remove({ id: 'tfmg:vat_machine_recipe/arc_furnace_steel' })
  event.custom({ type: 'createaddition:charging', energy: 200000, max_charge_rate: 360,
    ingredients: [{ item: 'tfmg:magnetic_alloy_ingot' }], results: [{ id: 'tfmg:magnet' }] }).id('avgustov:tfmg/magnet_from_tesla_coil')
})
