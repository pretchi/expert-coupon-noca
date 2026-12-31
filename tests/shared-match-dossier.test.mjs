import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dossier = await readFile(new URL("../assets/js/match-dossier.js", import.meta.url), "utf8");

test("shared match dossier renders recent_results grouped by team", () => {
  const form = dossier.match(/function form\(m\)\{([\s\S]*?)\n?function h2h\(/)?.[1] || "";
  assert.match(form, /m\.recent_results/);
  assert.match(form, /entry\.results/);
  assert.match(form, /entry\.summary/);
});

test("shared match dossier reads standard, extended and event prediction markets", () => {
  const market = dossier.match(/function market\(m\)\{([\s\S]*?)\n?function form\(/)?.[1] || "";
  assert.match(market, /p\.markets/);
  assert.match(market, /p\.extended_markets/);
  assert.match(market, /p\.event_prediction_markets/);
  assert.match(market, /m\.event_prediction_markets/);
});

test("shared match dossier loads football and basketball simulations and joins agent reports", () => {
  assert.match(dossier, /simulation-lab\.json/);
  assert.match(dossier, /basketball-simulation-lab\.json/);
  assert.match(dossier, /loadSimulationPredictions/);
  assert.match(dossier, /findSimulationPrediction/);
  assert.match(dossier, /merged\.agent_prediction=simulation/);\n  assert.match(dossier, /Statistiques détaillées des matchs récents/);\n  assert.match(dossier, /p\.evidence/);\n  assert.match(dossier, /ind\.inputs/);
});
