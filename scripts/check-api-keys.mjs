import fs from "node:fs/promises";

const config = JSON.parse(await fs.readFile("config/api-keys.json", "utf8"));
const keys = Array.isArray(config.keys) ? config.keys : [];
let missingRequired = 0;
console.log("API secret availability (values are never printed):");
for (const item of keys) {
  const present = Boolean(process.env[item.name]);
  const state = present ? "configured" : "missing";
  console.log(`- ${item.name}: ${state}${item.required ? " (required)" : " (optional)"}`);
  if (!present && item.required) missingRequired++;
}
if (missingRequired) process.exitCode = 1;
