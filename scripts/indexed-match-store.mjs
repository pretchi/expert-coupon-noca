import fs from "node:fs/promises";
import path from "node:path";

const getAt = (value, key) => key.split(".").reduce((current, part) => current?.[part], value);
const setAt = (value, key, next) => {
  const parts = key.split(".");
  let current = value;
  for (const part of parts.slice(0, -1)) {
    if (!current[part] || typeof current[part] !== "object") current[part] = {};
    current = current[part];
  }
  current[parts.at(-1)] = next;
};
const deleteAt = (value, key) => {
  const parts = key.split(".");
  let current = value;
  for (const part of parts.slice(0, -1)) current = current?.[part];
  if (current) delete current[parts.at(-1)];
};
const stableJson = value => JSON.stringify(value);

export async function readIndexedJson(filePath, { idsByCollection = null } = {}) {
  const index = JSON.parse(await fs.readFile(filePath, "utf8"));
  const storage = index.indexed_storage;
  if (!storage || storage.schema_version !== 1 || storage.format !== "indexed-match-collections-v1") return index;
  const output = { ...index };
  delete output.indexed_storage;
  const rootDir = path.join(path.dirname(filePath), storage.directory);
  for (const [field, descriptor] of Object.entries(storage.collections || {})) {
    const requested = idsByCollection && Object.hasOwn(idsByCollection, field)
      ? new Set((idsByCollection[field] || []).map(String)) : null;
    const shardForId = new Map((descriptor.order || []).map((id, index) => [String(id), descriptor.shards[Math.floor(index / descriptor.chunk_size)]]));
    const shardNames = requested
      ? [...new Set([...requested].map(id => shardForId.get(id)).filter(Boolean))]
      : descriptor.shards;
    const records = new Map();
    for (const name of shardNames || []) {
      const shard = JSON.parse(await fs.readFile(path.join(rootDir, field.replaceAll(".", "__"), name), "utf8"));
      for (const row of shard) records.set(String(row.id), row.value);
    }
    if (descriptor.kind === "array") {
      const order = requested ? descriptor.order.filter(id => requested.has(String(id))) : descriptor.order;
      setAt(output, field, order.filter(id => records.has(String(id))).map(id => records.get(String(id))));
    } else {
      const object = {};
      const keys = requested ? [...requested] : descriptor.order;
      for (const key of keys) if (records.has(String(key))) object[key] = records.get(String(key));
      setAt(output, field, object);
    }
  }
  return output;
}

export async function writeIndexedJson(filePath, payload, configs) {
  let previousPayload = null;
  try { previousPayload = await readIndexedJson(filePath); } catch {}
  const output = structuredClone(payload);
  const directory = path.basename(filePath, path.extname(filePath)) + "-details";
  const rootDir = path.join(path.dirname(filePath), directory);
  const collections = {};
  const pendingDeletes = [];
  await fs.mkdir(rootDir, { recursive: true });

  for (const [field, config] of Object.entries(configs)) {
    const source = getAt(payload, field);
    const kind = Array.isArray(source) ? "array" : "object";
    if (!source || typeof source !== "object" || (kind === "object" && Array.isArray(source))) {
      throw new Error("Cannot index " + field + ": expected an object or array collection.");
    }
    const entries = kind === "array"
      ? source.map((value, index) => [String(config.key?.(value, index) ?? value?.id ?? value?.match_id ?? index), value])
      : Object.entries(source);
    const previousCollection = getAt(previousPayload || {}, field);
    const previousById = Array.isArray(previousCollection)
      ? new Map(previousCollection.map((value, index) => [String(config.key?.(value, index) ?? value?.id ?? value?.match_id ?? index), value]))
      : previousCollection && typeof previousCollection === "object" ? previousCollection : {};
    const seen = new Set();
    const normalized = entries.map(([rawKey, value], index) => {
      let key = String(rawKey || "");
      if (!key) key = "record-" + index;
      if (seen.has(key)) key += "#" + index;
      seen.add(key);
      return [key, preserveUnchangedTimestamps(value, previousById instanceof Map ? previousById.get(key) : previousById[key])];
    });
    const chunkSize = Math.max(1, Number(config.chunkSize) || 100);
    const shards = [];
    for (let offset = 0; offset < normalized.length; offset += chunkSize) {
      const part = normalized.slice(offset, offset + chunkSize);
      const name = "part-" + String(shards.length).padStart(4, "0") + ".json";
      const file = path.join(rootDir, field.replaceAll(".", "__"), name);
      await fs.mkdir(path.dirname(file), { recursive: true });
      const content = JSON.stringify(part.map(([id, value]) => ({ id, value }))) + "\n";
      let previous = null;
      try { previous = await fs.readFile(file, "utf8"); } catch {}
      if (previous !== content) {
        const temporary = file + ".tmp";
        await fs.writeFile(temporary, content);
        await fs.rename(temporary, file);
      }
      shards.push(name);
    }
    collections[field] = {
      kind, count: normalized.length, chunk_size: chunkSize,
      order: normalized.map(([id]) => id), shards
    };
    deleteAt(output, field);
    pendingDeletes.push({ directory: path.join(rootDir, field.replaceAll(".", "__")), keep: new Set(shards) });
  }

  output.indexed_storage = { schema_version: 1, format: "indexed-match-collections-v1", directory, collections };
  const indexContent = JSON.stringify(output) + "\n";
  let oldIndex = null;
  try { oldIndex = await fs.readFile(filePath, "utf8"); } catch {}
  if (oldIndex !== indexContent) {
    const temporary = filePath + ".tmp";
    await fs.writeFile(temporary, indexContent);
    await fs.rename(temporary, filePath);
  }

  for (const item of pendingDeletes) {
    let files = [];
    try { files = await fs.readdir(item.directory); } catch {}
    for (const name of files) {
      if (/^part-\d{4}\.json$/.test(name) && !item.keep.has(name)) await fs.unlink(path.join(item.directory, name));
    }
  }
  return { collections: Object.fromEntries(Object.entries(collections).map(([key, value]) => [key, { count: value.count, shards: value.shards.length }])) };
}

export async function readIndexedJsonIndex(filePath) {
  const index = JSON.parse(await fs.readFile(filePath, "utf8"));
  return index.indexed_storage?.format === "indexed-match-collections-v1" ? index : null;
}

export function preserveUnchangedTimestamps(next, previous) {
  const volatile = new Set(["generated_at", "processed_at"]);
  const strip = value => {
    if (Array.isArray(value)) return value.map(strip);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).filter(([key]) => !volatile.has(key)).map(([key, child]) => [key, strip(child)]));
  };
  if (previous !== undefined && stableJson(strip(next)) === stableJson(strip(previous))) return previous;
  if (Array.isArray(next) && Array.isArray(previous)) {
    return next.map((value, index) => preserveUnchangedTimestamps(value, previous[index]));
  }
  if (next && previous && typeof next === "object" && typeof previous === "object" && !Array.isArray(next) && !Array.isArray(previous)) {
    const result = { ...next };
    for (const [key, value] of Object.entries(next)) {
      if (volatile.has(key)) continue;
      if (Object.hasOwn(previous, key)) result[key] = preserveUnchangedTimestamps(value, previous[key]);
    }
    return result;
  }
  return next;
}

export async function writeTextIfChanged(filePath, content) {
  let previous = null;
  try { previous = await fs.readFile(filePath, "utf8"); } catch {}
  if (previous === content) return false;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = filePath + ".tmp";
  await fs.writeFile(temporary, content);
  await fs.rename(temporary, filePath);
  return true;
}
