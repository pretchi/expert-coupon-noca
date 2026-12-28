import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readIndexedJson, writeIndexedJson, preserveUnchangedTimestamps } from "../scripts/indexed-match-store.mjs";

test("writes a lightweight index and reads only requested match records", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-index-"));
  const file = path.join(root, "match-statistics.json");
  try {
    const fixtures = Object.fromEntries(Array.from({ length: 205 }, (_, i) => ["match-" + i, {
      match_id: "match-" + i, generated_at: "2026-12-28T00:00:00.000Z", stats: [i]
    }]));
    await writeIndexedJson(file, { schema_version: 1, generated_at: "2026-12-28T00:00:00.000Z", provider: "test", fixtures }, {
      fixtures: { chunkSize: 25 }
    });
    const index = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(index.indexed_storage.collections.fixtures.count, 205);
    assert.equal(Object.hasOwn(index, "fixtures"), false);
    assert.ok((await fs.stat(file)).size < 20000);
    const selected = await readIndexedJson(file, { idsByCollection: { fixtures: ["match-4", "match-199"] } });
    assert.deepEqual(Object.keys(selected.fixtures).sort(), ["match-199", "match-4"]);
    assert.equal(selected.fixtures["match-199"].stats[0], 199);
    const all = await readIndexedJson(file);
    assert.equal(Object.keys(all.fixtures).length, 205);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("does not rewrite unchanged match records just because timestamps advance", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "expert-coupon-stable-"));
  const file = path.join(root, "simulation-lab.json");
  try {
    const predictions = [{ match_id: "m1", generated_at: "2026-12-27T10:00:00Z", result: { home: 55 } }];
    await writeIndexedJson(file, { generated_at: "2026-12-27T10:00:00Z", predictions }, {
      predictions: { chunkSize: 50, key: row => row.match_id }
    });
    const shardDir = path.join(root, "simulation-lab-details", "predictions");
    const shard = path.join(shardDir, "part-0000.json");
    const before = await fs.readFile(shard, "utf8");
    await writeIndexedJson(file, { generated_at: "2026-12-28T10:00:00Z", predictions: [{ ...predictions[0], generated_at: "2026-12-28T10:00:00Z" }] }, {
      predictions: { chunkSize: 50, key: row => row.match_id }
    });
    assert.equal(await fs.readFile(shard, "utf8"), before);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("preserves old timestamps only when the non-time content is unchanged", () => {
  const old = { generated_at: "old", nested: { processed_at: "new", value: 3 } };
  assert.deepEqual(preserveUnchangedTimestamps({ generated_at: "new", nested: { processed_at: "new", value: 2 } }, old), {
    generated_at: "new", nested: { processed_at: "new", value: 2 }
  });
  assert.deepEqual(preserveUnchangedTimestamps({ generated_at: "new", nested: { processed_at: "new", value: 3 } }, old), {
    generated_at: "new", nested: { processed_at: "new", value: 3 }
  });
});
