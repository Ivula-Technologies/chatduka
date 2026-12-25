#!/usr/bin/env node
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { admit, checkTicket, parseTicket } from "./lib/intake.mjs";
import { guessConfig, loadConfig } from "./lib/config.mjs";
import { collectDiff } from "./lib/diff.mjs";
import { judge, withChecks } from "./lib/gate.mjs";
import { report } from "./lib/report.mjs";
import { builderPrompt, reviewerPrompt, REVIEW_SCHEMA } from "./lib/prompt.mjs";
import { runAgent } from "./lib/agent.mjs";
import { STACKS } from "./lib/stacks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.cwd();
const HELP = `The software factory

  init <folder>                      Set the factory up in another project
  doctor                             Show what the factory knows about this project
  ticket <file.md> --out t.json      Read and check a ticket written as a file
  install                            Install this project's packages
  check --out checks.json            Run this project's checks
  gate --base <ref> [--ticket t.json] [--checks checks.json] [--review r.json]
       [--summary s.txt] [--by person|factory] [--out report.md]
                                     Judge the change against the rules

  Used by the GitHub workflow: admit, build, review
`;

const [cmd, ...rest] = process.argv.slice(2);
const flags = {}, words = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) flags[rest[i].slice(2)] = rest[++i];
  else words.push(rest[i]);
}
const json = (f) => (f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined);
const save = (f, v) => { mkdirSync(dirname(resolve(f)), { recursive: true }); writeFileSync(f, typeof v === "string" ? v : JSON.stringify(v, null, 2) + "\n"); };
const need = (name) => { if (!flags[name]) throw new Error(`Missing --${name}`); return flags[name]; };
const output = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

const commands = {
  init() {
    const to = resolve(words[0] ?? ".");
    if (to === resolve(HERE, "..")) throw new Error("The factory is already set up here.");
    const cfg = guessConfig(to);
    const kept = existsSync(join(to, "factory", "config.json"));
    for (const p of ["factory/cli.mjs", "factory/lib", "factory/test", "factory/README.md", ".github/workflows/factory.yml",
      ".github/workflows/factory-gate.yml", ".github/ISSUE_TEMPLATE/factory.yml", ".claude/skills/factory"]) {
      cpSync(join(HERE, "..", p), join(to, p), { recursive: true });
    }
    if (!kept) save(join(to, "factory", "config.json"), cfg);
    console.log(`Factory set up in ${to}${kept ? ", with its own config kept" : ""}.`);
    console.log(`Stack: ${cfg.stack.map((s) => STACKS[s].label).join(", ") || "none recognised"}`);
    console.log(`Checks: ${cfg.checks.map((c) => c.run).join("; ") || "none found, add some to factory/config.json"}`);
  },

  doctor() {
    const c = loadConfig(HERE);
    console.log(`Stack:   ${c.stack.map((s) => STACKS[s].label).join(", ")}`);
    console.log(`Checks:  ${c.checks.map((x) => `${x.name} (${x.run})`).join(", ") || "none"}`);
    console.log(`Limits:  ${c.limits.files} files, ${c.limits.lines} lines, $${c.budgetUsd} per agent run`);
    console.log(`Closely: ${Object.keys(c.guarded).join(", ")}`);
    if (!c.checks.some((x) => /test/i.test(x.name))) console.log("Note:    this project has no tests, so the factory can't show that behaviour still works.");
  },

  ticket() {
    const text = readFileSync(words[0], "utf8");
    const title = text.match(/^#\s+(.+)$/m)?.[1] ?? "";
    const t = parseTicket(title, text.replace(/^#\s+.+$/m, ""));
    const problems = checkTicket(t);
    if (problems.length) throw new Error(problems.join("\n"));
    save(need("out"), t);
    console.log(`Ticket ready: ${t.title} (${t.criteria.length} things to check)`);
  },

  admit() {
    const event = json(need("event"));
    const r = admit(event, { sender: flags.sender, author: flags.author });
    output("ok", r.ok);
    if (r.ok) save(need("out"), r.ticket);
    else save(need("reason"), r.reason + "\n");
    console.log(r.ok ? `Let in: ${r.ticket.title}` : `Turned away: ${r.reason}`);
  },

  build() {
    const cfg = loadConfig(HERE);
    const failure = flags.failure ? readFileSync(flags.failure, "utf8") : undefined;
    const a = runAgent(builderPrompt(json(need("ticket")), cfg, failure), { write: true, budgetUsd: cfg.budgetUsd, model: cfg.model });
    save(need("out"), a.text);
    console.log(`Built.${a.costUsd == null ? "" : ` Claude Code's own estimate: $${a.costUsd.toFixed(2)}.`}`);
  },

  review() {
    const cfg = loadConfig(HERE), diff = resolve(need("diff"));
    const a = runAgent(reviewerPrompt(json(need("ticket")), cfg, diff), { write: false, budgetUsd: cfg.budgetUsd, model: cfg.model, schema: REVIEW_SCHEMA, addDir: dirname(diff) });
    if (!Array.isArray(a.data?.findings) || !Array.isArray(a.data?.criteria)) throw new Error("The second reader gave no usable answer.");
    save(need("out"), a.data);
    console.log(`Second reader: ${a.data.findings.length} finding(s).`);
  },

  install() {
    const r = spawnSync(loadConfig(HERE).install, { cwd: ROOT, shell: true, stdio: "inherit" });
    process.exitCode = r.status ?? 1;
  },

  check() {
    const cfg = loadConfig(HERE);
    let log = "";
    const results = cfg.checks.map((c) => {
      const r = spawnSync(c.run, { cwd: ROOT, shell: true, encoding: "utf8", maxBuffer: 1 << 28 });
      const text = `$ ${c.run}\n${r.stdout ?? ""}${r.stderr ?? ""}\n`;
      process.stdout.write(text);
      if (r.status !== 0) log += text;
      return { ...c, ok: r.status === 0 };
    });
    if (flags.out) save(flags.out, results);
    if (flags.log) save(flags.log, log);
    if (results.some((r) => !r.ok)) process.exitCode = 1;
  },

  gate() {
    const cfg = loadConfig(HERE);
    let r = judge(collectDiff(ROOT, flags.base ?? "HEAD"), cfg, { byFactory: flags.by !== "person" });
    r = withChecks(r, json(flags.checks) ?? []);
    const text = report(r, {
      ticket: json(flags.ticket), review: json(flags.review),
      summary: flags.summary && existsSync(flags.summary) ? readFileSync(flags.summary, "utf8") : undefined,
    });
    if (flags.out) save(flags.out, text);
    console.log(text);
    if (r.verdict === "stop") process.exitCode = 1;
  },
};

if (!commands[cmd]) {
  console.log(HELP);
  process.exitCode = cmd && cmd !== "help" ? 1 : 0;
} else {
  try { commands[cmd](); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
