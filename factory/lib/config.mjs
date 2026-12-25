import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { detectStacks, profile } from "./stacks.mjs";

export const DEFAULT_LIMITS = { files: 15, lines: 400 };

export function readPackages(root) {
  const found = [];
  const add = (dir) => {
    const f = join(root, dir, "package.json");
    if (existsSync(f)) found.push({ dir: dir || ".", json: JSON.parse(readFileSync(f, "utf8")) });
  };
  add("");
  for (const parent of ["apps", "packages"]) {
    const p = join(root, parent);
    if (existsSync(p)) for (const d of readdirSync(p)) add(join(parent, d));
  }
  return found;
}

/** Works out a starting config from what is in the repository. */
export function guessConfig(root) {
  const pkgs = readPackages(root);
  if (!pkgs.length) throw new Error("No package.json here. Run this from a project's main folder.");
  const deps = Object.assign({}, ...pkgs.map((p) => ({ ...p.json.dependencies, ...p.json.devDependencies })));
  const scripts = pkgs[0].json.scripts ?? {};
  const checks = [];
  if (scripts.test && !/no test specified/.test(scripts.test)) checks.push({ name: "Tests", run: "npm test" });
  if (scripts.typecheck) checks.push({ name: "Types", run: "npm run typecheck" });
  else if (existsSync(join(root, "tsconfig.json"))) checks.push({ name: "Types", run: "npx --no-install tsc --noEmit" });
  return {
    stack: detectStacks(deps),
    install: existsSync(join(root, "package-lock.json")) ? "npm ci" : "npm install",
    checks,
    limits: { ...DEFAULT_LIMITS },
    budgetUsd: 5,
    extraGuarded: {},
    extraStandards: [],
  };
}

/** `dir` is the factory folder itself, so a run can use a copy that the change being judged can't touch. */
export function loadConfig(dir) {
  const f = join(dir, "config.json");
  if (!existsSync(f)) throw new Error("factory/config.json is missing. Run: node factory/cli.mjs init .");
  const c = JSON.parse(readFileSync(f, "utf8"));
  if (!Array.isArray(c.stack) || !Array.isArray(c.checks)) throw new Error("factory/config.json needs a stack list and a checks list");
  const p = profile(c.stack);
  for (const [area, globs] of Object.entries(c.extraGuarded ?? {})) p.guarded[area] = [...(p.guarded[area] ?? []), ...globs];
  return { ...c, limits: { ...DEFAULT_LIMITS, ...c.limits }, ...p, standards: [...p.standards, ...(c.extraStandards ?? [])] };
}
