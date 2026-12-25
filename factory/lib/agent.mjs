import { spawnSync } from "node:child_process";

export const CLAUDE_CODE = "@anthropic-ai/claude-code@2.1.358";

/**
 * Runs Claude Code with file tools only: no shell, no web, no connectors, and
 * none of the repository's own Claude settings. That keeps the sign-in token
 * out of reach of anything the model reads or writes.
 */
export function agentArgs({ write, budgetUsd, model, schema, addDir }) {
  const args = [
    "--yes", CLAUDE_CODE, "-p", "--restricted", "--strict-mcp-config", "--disable-slash-commands",
    "--tools", write ? "Read,Glob,Grep,Edit,Write" : "Read,Glob,Grep",
    "--permission-mode", write ? "acceptEdits" : "dontAsk",
    "--max-budget-usd", String(budgetUsd), "--output-format", "json",
  ];
  if (!write) args.push("--allowedTools", "Read,Glob,Grep");
  if (model) args.push("--model", model);
  if (schema) args.push("--json-schema", JSON.stringify(schema));
  if (addDir) args.push("--add-dir", addDir);
  return args;
}

export function runAgent(prompt, opts) {
  const env = { ...process.env };
  for (const k of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]) if (!env[k]) delete env[k];
  if (!env.ANTHROPIC_API_KEY && !env.CLAUDE_CODE_OAUTH_TOKEN) {
    throw new Error("No Claude sign-in. Add CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY to the repository's Actions secrets.");
  }
  const r = spawnSync("npx", agentArgs(opts), { input: prompt, encoding: "utf8", env, maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "inherit"] });
  if (r.error) throw r.error;
  return readAgent(r.stdout, r.status);
}

export function readAgent(stdout, status = 0) {
  let j;
  try { j = JSON.parse(stdout); } catch { throw new Error(`Claude Code gave no readable answer (exit ${status}).`); }
  if (Array.isArray(j)) j = j.findLast((m) => m.type === "result") ?? {};
  if (status !== 0 || j.is_error || (j.subtype && j.subtype !== "success")) throw new Error(`Claude Code stopped early: ${j.subtype ?? "error"}, exit ${status}.`);
  return { text: String(j.result ?? ""), data: j.structured_output ?? null, costUsd: j.total_cost_usd ?? null };
}
