export function deduplicateFixturesPreservingAliases(fixtures, keyFor, evidenceCountFor = () => 0) {
  const unique = new Map();
  for (const fixture of fixtures) {
    const key = keyFor(fixture);
    const previous = unique.get(key);
    if (!previous) {
      unique.set(key, {
        ...fixture,
        source_fixture_ids: [...new Set([...(fixture.source_fixture_ids || []), String(fixture.id)])]
      });
      continue;
    }
    const previousEvidence = Number(evidenceCountFor(previous)) || 0;
    const currentEvidence = Number(evidenceCountFor(fixture)) || 0;
    const selected = currentEvidence > previousEvidence ? fixture : previous;
    const aliases = [
      ...(previous.source_fixture_ids || []), previous.id,
      ...(fixture.source_fixture_ids || []), fixture.id
    ].filter(value => value !== null && value !== undefined && String(value).trim() !== "");
    unique.set(key, {
      ...selected,
      source_fixture_ids: [...new Set(aliases.map(String))]
    });
  }
  return [...unique.values()];
}

function statisticsQuality(record) {
  if (!record || typeof record !== "object") return -1;
  const homeMetrics = Object.keys(record.home?.metrics || {}).length;
  const awayMetrics = Object.keys(record.away?.metrics || {}).length;
  const markets = Array.isArray(record.event_prediction_markets?.markets)
    ? record.event_prediction_markets.markets.length : 0;
  const samples = Number(record.home?.sample_size || 0) + Number(record.away?.sample_size || 0);
  return markets * 1000 + (homeMetrics + awayMetrics) * 10 + samples;
}

export function findBestFixtureStatistics(fixture, statisticsById = {}) {
  const ids = [...new Set([
    fixture?.id,
    ...(Array.isArray(fixture?.source_fixture_ids) ? fixture.source_fixture_ids : [])
  ].filter(value => value !== null && value !== undefined).map(String))];
  let best = null;
  let bestQuality = -1;
  for (const id of ids) {
    const record = statisticsById[id];
    const quality = statisticsQuality(record);
    if (quality > bestQuality) {
      best = record;
      bestQuality = quality;
    }
  }
  return best;
}
