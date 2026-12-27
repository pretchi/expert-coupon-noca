import fs from "node:fs/promises";
import path from "node:path";

const root = "data";
const maxBytes = 90 * 1024 * 1024; // Internal ceiling: 90 MiB, safely below GitHub's 100 MB hard limit.
const compacted = [];
const oversized = [];

async function walk(dir) {
  let entries = [];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (entry.isFile() && entry.name.endsWith(".json")) {
      const before = (await fs.stat(file)).size;
      if (before < 1024 * 1024) continue;
      const raw = await fs.readFile(file, "utf8");
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch (error) { throw new Error("Refusing to compact invalid JSON " + file + ": " + error.message); }
      const output = JSON.stringify(parsed) + "\n";
      const after = Buffer.byteLength(output);
      if (output !== raw) await fs.writeFile(file, output);
      compacted.push({ file, before, after, changed: output !== raw });
      if (after >= maxBytes) oversized.push({ file, bytes: after });
    }
  }
}

await walk(root);
for (const row of compacted) {
  if (row.changed) console.log("COMPACT", row.file, row.before + " -> " + row.after, "bytes");
}
if (oversized.length) {
  for (const row of oversized) console.error("OVERSIZED", row.file, row.bytes, "bytes; split into preserved shards before publishing.");
  throw new Error("At least one JSON file remains at or above the 90 MiB internal ceiling. No data was deleted.");
}
console.log("SIZE CHECK OK:", compacted.length, "JSON files checked;", compacted.filter(row => row.changed).length, "rewritten; every JSON file is below 90 MiB.");
