import fs from "node:fs/promises";

// Historical ESPN event statistics are reusable evidence for future fixtures.
// Never delete an event merely because it is no longer referenced by the
// current rolling fixture window. Keep the cache intact; report its size only.
const cache = JSON.parse(await fs.readFile("data/espn-event-statistics.json", "utf8"));
const events = cache.events && typeof cache.events === "object" ? cache.events : {};
const count = Object.keys(events).length;
cache.retention_policy = "preserve_all_verified_historical_events";
cache.last_retention_check = new Date().toISOString();
await fs.writeFile("data/espn-event-statistics.json", JSON.stringify(cache) + "\n");
console.log("ESPN historical statistics retained:", count, "verified event records; no entries deleted.");
