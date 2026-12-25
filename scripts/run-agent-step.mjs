import fs from "node:fs/promises";
import { spawn } from "node:child_process";

const [agentId, label, script, ...args] = process.argv.slice(2);
if (!agentId || !label || !script) {
  console.error("Usage: node scripts/run-agent-step.mjs <agent-id> <label> <script> [args...]");
  process.exit(2);
}
const startedAt = new Date().toISOString();
const started = Date.now();
let stdout = "", stderr = "";
const child = spawn(process.execPath, [script, ...args], { stdio: ["inherit", "pipe", "pipe"], env: process.env });
child.stdout.on("data", chunk => { const value = chunk.toString(); stdout += value; process.stdout.write(chunk); });
child.stderr.on("data", chunk => { const value = chunk.toString(); stderr += value; process.stderr.write(chunk); });
const exitCode = await new Promise(resolve => {
  child.on("error", error => { stderr += String(error); resolve(127); });
  child.on("close", code => resolve(code ?? 1));
});
const record = {
  agent_id: agentId, label, script, status: exitCode === 0 ? "completed" : "failed",
  exit_code: exitCode, started_at: startedAt, completed_at: new Date().toISOString(),
  duration_ms: Date.now() - started,
  error: exitCode === 0 ? null : (stderr.trim().slice(-3000) || stdout.trim().slice(-1500) || "Échec sans message exploitable")
};
const reportPath = "data/agent-execution-errors.json";
let report = { schema_version: 1, generated_at: null, executions: [] };
try {
  report = JSON.parse(await fs.readFile(reportPath, "utf8"));
  if (!Array.isArray(report.executions)) report.executions = [];
} catch {}
report.executions.push(record);
report.generated_at = new Date().toISOString();
await fs.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log("Agent step", agentId, record.status, "exit", exitCode);
if (exitCode !== 0) console.log("Failure recorded; remaining workflow steps will continue.");
// Intentionally return success to GitHub Actions: failure is isolated and recorded.
