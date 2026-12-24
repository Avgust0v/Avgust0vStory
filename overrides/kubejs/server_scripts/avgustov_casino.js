// The casino of 1.11 (MineVegas Casino, Simple Basketball).
// The hiring card is sold only by a croupier, for 24 emeralds, and the first croupier can be hired only with that card: without a recipe the blackjack table
// never gets its dealer. The recipe costs the same 24 emeralds' worth of trust: emeralds, gold, paper and the red and black of the table.
ServerEvents.recipes(event => {
  event.shaped('roulettecasino:croupier_hiring_card', ['RGB', 'EPE', 'BGR'], {
    R: 'minecraft:red_dye', B: 'minecraft:black_dye', G: 'minecraft:gold_ingot', E: 'minecraft:emerald_block', P: 'minecraft:paper'
  }).id('avgustov:croupier_hiring_card')
  // The ball asked for a bottle of experience, which nobody has at hand in the first evening; slime is what makes it bounce.
  event.replaceInput({ id: 'basketball:basketball_recipe' }, 'minecraft:experience_bottle', 'minecraft:slime_ball')
})
