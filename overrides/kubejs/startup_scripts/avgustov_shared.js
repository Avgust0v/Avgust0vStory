// AvgustovStory 1.7.0 (16.12.2026): what server scripts must keep over a /reload. KubeJS lets only startup scripts assign
// to `global`, so the boxes are made here and the server scripts change their fields.
// avgd: avgustov_claim_guard.js, ear = its listener that is on the event bus now.
global.avgd = { ear: null };
