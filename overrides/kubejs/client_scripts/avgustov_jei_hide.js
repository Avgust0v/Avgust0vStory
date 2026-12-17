// AvgustovStory (19.11.2026): items left without a recipe by the weapon recipe audit (avgustov_extra_recipes.js) are
// hidden in JEI: Epic Knights tin and silver weapons (no tin or silver in the pack) and the Basic Weapons spears that
// duplicated the Backported Spears ones.
RecipeViewerEvents.removeEntries('item', function (e) {
  e.remove(/^magistuarmory:(tin|silver)_/)
  // 16.12.2026: no recipes since 1.7.0 (avgustov_recipe_fixes.js)
  e.remove(/^analogaudio:(radio|cassette_tape|cassette_deck|cassette_bag)$/)
  e.remove(/^basicweapons:(wooden|stone|iron|golden|diamond)_spear$/)
})
