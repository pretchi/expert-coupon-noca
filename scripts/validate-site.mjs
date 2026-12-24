import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
let checked = 0;

for (const [, attributes, source] of scripts) {
  if (/type\\s*=\\s*["']application\\/ld\\+json["']/i.test(attributes)) continue;
  if (!source.trim()) continue;
  new vm.Script(source, { filename: "index.html:inline-script-" + (checked + 1) });
  checked++;
}

if (!checked) throw new Error("No inline JavaScript was found to validate.");
console.log("Validated " + checked + " inline JavaScript block(s) in index.html.");
