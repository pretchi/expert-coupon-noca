import fs from "node:fs/promises";
import { spawn } from "node:child_process";

const [agentId, label, script, ...args] = process.argv.slice(2);
if (!agentId || !label || !script) {
  console.error("Usage: node scripts/run-agent-step.mjs <agent-id> <label> <script> [args...]");
  process.exit(2);
}

const startedAt = new Date().toISOString();
const started = Date.now();
const timeoutMs = Math.max(30_000, Number(process.env.AGENT_STEP_TIMEOUT_MS) || 240_000);
let stdout = "", stderr = "", timedOut = false, settled = false;

const child = spawn(process.execPath, [script, ...args], {
  stdio: ["inherit", "pipe", "pipe"],
  env: process.env
});
const keepTail = (current, chunk, limit = 12_000) => (current + chunk.toString()).slice(-limit);
child.stdout.on("data", chunk => {
  stdout = keepTail(stdout, chunk);
  process.stdout.write(chunk);
});
child.stderr.on("data", chunk => {
  stderr = keepTail(stderr, chunk);
  process.stderr.write(chunk);
});

let killTimer;
const timer = setTimeout(() => {
  timedOut = true;
  stderr = keepTail(stderr, `\nAgent step timed out after ${timeoutMs} ms.\n`);
  console.error(`Agent step ${agentId} exceeded ${timeoutMs} ms; stopping it so the remaining agents can continue.`);
  child.kill("SIGTERM");
  killTimer = setTimeout(() => child.kill("SIGKILL"), 5_000);
}, timeoutMs);

const exitCode = await new Promise(resolve => {
  const finish = code => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (killTimer) clearTimeout(killTimer);
    resolve(code ?? 1);
  };
  child.once("error", error => {
    stderr = keepTail(stderr, String(error));
    finish(127);
  });
  child.once("close", code => finish(code));
});

const record = {
  agent_id: agentId, label, script,
  status: exitCode === 0 && !timedOut ? "completed" : "failed",
  exit_code: timedOut ? 124 : exitCode,
  timed_out: timedOut,
  timeout_ms: timeoutMs,
  started_at: startedAt,
  completed_at: new Date().toISOString(),
  duration_ms: Date.now() - started,
  error: exitCode === 0 && !timedOut ? null :
    (stderr.trim().slice(-3000) || stdout.trim().slice(-1500) || "Échec sans message exploitable")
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
console.log("Agent step", agentId, record.status, "exit", record.exit_code);
if (record.status !== "completed") {
  console.log("Failure recorded; remaining workflow steps will continue.");
}
// Intentionally return success to GitHub Actions: failure or timeout is isolated and recorded.
