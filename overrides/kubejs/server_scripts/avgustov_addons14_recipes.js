// AvgustovStory 1.4.0 (02.12.2026): recipes of the mods added in 1.4.0, fitted to the eras (BALANCE_PLAN.md).
// - Create Simulated Additions: the V4 engine (twice the power of the portable engine) needs a precision mechanism
//   (end of the brass era) instead of an iron sheet; the I2 (weaker, thriftier) and Mid-Drive engines stay as the mod has
//   them (engine assembly + furnace / cogwheel — brass era, where the guild is building its first ships).
// - Create More: Package Couriers: the location transmitter (the one-time tool that addresses a cardboard plane) needs a
//   precision mechanism instead of an andesite casing, so plane deliveries between bases come with the brass-era logistics;
//   each flight itself still costs cardboard, sticks and a firework rocket. The portable stock ticker recipes point to an
//   item this version does not register (recipe errors in the boottest log 02.12 03:25) and are removed.
ServerEvents.recipes(event => {
  event.replaceInput({ id: 'create_simulated_additions:v_4_engine' }, 'create:iron_sheet', 'create:precision_mechanism')
  event.replaceInput({ id: 'cmpackagecouriers:location_transmitter' }, 'create:andesite_casing', 'create:precision_mechanism')
  event.remove({ id: 'cmpackagecouriers:portable_stock_ticker' })
  event.remove({ id: 'cmpackagecouriers:portable_stock_ticker_clear' })
})
