import fs from "node:fs/promises";
const now=Date.now();
const cache=JSON.parse(await fs.readFile("data/sportscore-football-cache.json","utf8"));
const fixtures=Array.isArray(cache.matches)?cache.matches:[];
const matches=fixtures.filter(m=>String(m.sport||"").toLowerCase()==="football"&&m.status==="upcoming"&&Number.isFinite(Date.parse(m.date||""))&&Date.parse(m.date)>now)
 .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).slice(0,3000);
const unique=new Map();
for(const m of matches)unique.set(String(m.id),m);
const output={generated_at:new Date().toISOString(),provider:"SportScore",collection_mode:"football_calendar_only",matches:[...unique.values()]};
await fs.writeFile("data/matches.json",JSON.stringify(output)+"\\n");
console.log("Published",output.matches.length,"future football fixtures from SportScore only; live, basketball, tennis and other sports excluded.");
