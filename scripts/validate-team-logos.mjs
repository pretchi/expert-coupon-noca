import fs from "node:fs/promises";

const calendar = JSON.parse(await fs.readFile("data/calendar.json", "utf8"));
const registry = JSON.parse(await fs.readFile("data/sportapi-team-logos.json", "utf8"));
const teams = registry.teams && typeof registry.teams === "object" ? registry.teams : {};
const matches = Array.isArray(calendar.matches)
  ? calendar.matches
  : (Array.isArray(calendar.days) ? calendar.days.flatMap(day => day.matches || []) : []);
const normalize = value => {
  const name = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\b(?:f c|c f|s c|a f c|c d|d c|a c|u d|c a|fc|cf|sc|afc|ac|club)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  const aliases = new Map([["inver gordon", "invergordon"], ["cd nacional", "nacional"],
    ["c d nacional", "nacional"], ["deportivo nacional", "nacional"]]);
  return aliases.get(name) || name;
};
let checked = 0, local = 0, remote = 0;
const errors = [];
for (const match of matches) {
  for (const side of ["home", "away"]) {
    const value = match[side + "_badge_url"];
    if (!value) continue;
    checked++;
    let url;
    try { url = new URL(String(value)); } catch { errors.push(match.home + " - " + match.away + ": URL invalide"); continue; }
    if (url.protocol !== "https:") {
      errors.push(match.home + " - " + match.away + ": logo non HTTPS");
      continue;
    }
    if (url.hostname.toLowerCase() === "pretchi.github.io" &&
        url.pathname.includes("/data/team-logos/")) {
      const file = url.pathname.split("/").pop();
      const found = file.match(/^(football|basketball)-(\d+)\.(?:png|svg|webp|jpe?g)$/i);
      const sport = String(match.sport || "").toLowerCase();
      if (!found || found[1].toLowerCase() !== sport) {
        errors.push(match.home + " - " + match.away + ": logo local d'un autre sport ou fichier invalide (" + file + ")");
        continue;
      }
      const entry = teams[sport + ":" + found[2]];
      if (!entry || !entry.file || entry.status === "generic_logo_rejected" ||
          entry.url !== url.href || normalize(entry.name) !== normalize(match[side])) {
        errors.push(match.home + " - " + match.away + ": logo local non vérifié pour " + match[side] + " (" + file + ")");
        continue;
      }
      try { await fs.access("data/team-logos/" + entry.file); }
      catch { errors.push(match.home + " - " + match.away + ": fichier logo absent (" + entry.file + ")"); continue; }
      local++;
      continue;
    }
    const host = url.hostname.toLowerCase();
    const trusted = host === "espncdn.com" || host.endsWith(".espncdn.com") ||
      host === "thesportsdb.com" || host.endsWith(".thesportsdb.com");
    if (!trusted) {
      errors.push(match.home + " - " + match.away + ": domaine de logo non autorisé (" + host + ")");
      continue;
    }
    remote++;
  }
}
if (errors.length) {
  console.error("LOGO VALIDATION FAILED:", errors.slice(0, 30).join("\n"));
  throw new Error(errors.length + " logo(s) non vérifié(s) sur " + matches.length + " matchs.");
}
console.log("Logos vérifiés:", checked, "| SportAPI locaux:", local, "| catalogues distants:", remote,
  "| matchs contrôlés:", matches.length, "| aucun logo d'une autre équipe.");
