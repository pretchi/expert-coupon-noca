import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readKnowledgeDatabase, writeKnowledgeDatabase } from "../scripts/knowledge-store.mjs";

test("moves fixture records into small shards and restores every record", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-knowledge-"));
  const dataDir = path.join(root, "data");
  try {
    const fixtures = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [
      "fixture-" + i,
      { id: "fixture-" + i, sport: i % 2 ? "football" : "basketball", evidence: "verified-" + i }
    ]));
    const database = { version: 1, teams: { alpha: { name: "Alpha" } }, fixtures, sport_history: { basketball: { teams: { beta: { name: "Beta" } }, results: { game1: { score: "90-80" } } } } };
    const written = await writeKnowledgeDatabase(database, { dataDir, shardCount: 128 });
    assert.equal(written.fixtureCount, 150);
    assert.ok(written.shardCount > 1);
    const rootJson = JSON.parse(await fs.readFile(path.join(dataDir, "match-knowledge.json"), "utf8"));
    assert.equal(Object.hasOwn(rootJson, "fixtures"), false);
    assert.equal(rootJson.fixture_storage.fixture_count, 150);
    const restored = await readKnowledgeDatabase({ dataDir });
    assert.deepEqual(restored.fixtures, fixtures);
    assert.deepEqual(restored.teams, database.teams);
    assert.deepEqual(restored.sport_history.basketball.teams, database.sport_history.basketball.teams);
    assert.deepEqual(restored.sport_history.basketball.results, database.sport_history.basketball.results);
    assert.equal(Object.hasOwn(rootJson.sport_history.basketball, "teams"), false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("reads legacy inline fixtures together with existing shards", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-legacy-"));
  const dataDir = path.join(root, "data");
  const shardDir = path.join(dataDir, "match-knowledge-fixtures");
  try {
    await fs.mkdir(shardDir, { recursive: true });
    await fs.writeFile(path.join(dataDir, "match-knowledge.json"), JSON.stringify({
      version: 1, fixtures: { legacy: { id: "legacy" } }
    }));
    await fs.writeFile(path.join(shardDir, "fixtures-00.json"), JSON.stringify({
      sharded: { id: "sharded" }
    }));
    const restored = await readKnowledgeDatabase({ dataDir });
    assert.deepEqual(Object.keys(restored.fixtures).sort(), ["legacy", "sharded"]);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});


test("stores large knowledge collections outside the lightweight index", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-sections-"));
  const dataDir = path.join(root, "data");
  try {
    const database = {
      version: 1,
      fixtures: { match: { id: "match" } },
      teams: { alpha: { name: "Alpha", results: [{ score: 2 }] } },
      results: { "alpha|event": { score_for: 2 } },
      sources: { "example.test": { urls: ["https://example.test"] } },
      external_sports: { football: { rows: [{ id: "row-1" }] } }
    };
    await writeKnowledgeDatabase(database, { dataDir, shardCount: 4 });
    const index = JSON.parse(await fs.readFile(path.join(dataDir, "match-knowledge.json"), "utf8"));
    for (const key of ["fixtures", "teams", "results", "sources", "external_sports"]) {
      assert.equal(Object.hasOwn(index, key), false, key + " must be stored outside the index");
    }
    const restored = await readKnowledgeDatabase({ dataDir });
    for (const key of ["fixtures", "teams", "results", "sources", "external_sports"]) {
      assert.deepEqual(restored[key], database[key], key + " round trip");
    }
    const sectionDir = path.join(dataDir, "match-knowledge-sections", "teams");
    const shard = (await fs.readdir(sectionDir)).find(name => name.endsWith(".json"));
    const shardPath = path.join(sectionDir, shard);
    const before = await fs.readFile(shardPath, "utf8");
    await writeKnowledgeDatabase(database, { dataDir, shardCount: 4 });
    assert.equal(await fs.readFile(shardPath, "utf8"), before, "unchanged shard bytes must be preserved");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
