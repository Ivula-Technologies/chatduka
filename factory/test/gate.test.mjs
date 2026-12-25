import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { collectDiff } from "../lib/diff.mjs";
import { judge, withChecks } from "../lib/gate.mjs";
import { matchesAny } from "../lib/glob.mjs";
import { profile } from "../lib/stacks.mjs";

const convex = { ...profile(["convex", "clerk", "next", "expo"]), limits: { files: 15, lines: 400 } };
const supabase = { ...profile(["supabase", "next", "resend"]), limits: { files: 15, lines: 400 } };
const F = (path, text = "const x = 1;", over = {}) => ({ path, status: "M", mode: "100644", added: 1, removed: 0, binary: false, lines: [{ n: 1, text }], ...over });

test("a small tested change is clear", () => {
  assert.equal(judge([F("packages/core/src/parser.ts"), F("packages/core/tests/parser.test.ts")], convex).verdict, "clear");
});

test("the factory can't change its own rules or secrets files", () => {
  for (const p of [".github/workflows/ci.yml", "factory/lib/gate.mjs", ".claude/settings.json", "apps/web/.env.local", ".env", "CLAUDE.md", "apps/web/AGENTS.md", ".GitHub/workflows/x.yml"]) {
    assert.equal(judge([F(p)], convex).verdict, "stop", p);
    assert.equal(judge([F(p)], convex, { byFactory: false }).verdict, "look", p);
  }
  assert.equal(judge([F("apps/web/.env.example", "KEY=")], convex).stop.length, 0);
});

test("names the sensitive areas in both stacks", () => {
  const areas = (p, cfg) => judge([F(p)], cfg).look.join(" ");
  assert.match(areas("convex/schema.ts", convex), /Database/);
  assert.match(areas("convex/auth.config.ts", convex), /Sign-in/);
  assert.match(areas("packages/core/src/mpesa.ts", convex), /Payments/);
  assert.match(areas("convex/channels.ts", convex), /Messages to people/);
  assert.match(areas("supabase/migrations/010_new.sql", supabase), /Database/);
  assert.match(areas("src/app/api/stripe/webhook/route.ts", supabase), /Payments/);
  assert.match(areas("src/middleware.ts", supabase), /Sign-in/);
  assert.match(areas("package.json", supabase), /Packages/);
});

test("names a file that uses the key which skips row level security", () => {
  const route = F("src/app/api/teams/route.ts", "const x = 1;", { text: "import { createServiceClient } from '@/lib/supabase/server'" });
  assert.match(judge([route], supabase).look.join(" "), /skips database security: `src\/app\/api\/teams\/route\.ts`/);
  assert.doesNotMatch(judge([F("src/app/api/teams/route.ts")], supabase).look.join(" "), /skips database security/);
});

test("names a change to the checks themselves", () => {
  for (const p of ["vitest.config.mts", "eslint.config.mjs", "tsconfig.json", "apps/web/tsconfig.json"]) {
    assert.match(judge([F(p)], supabase).look.join(" "), /The checks themselves/, p);
  }
});

test("finds a key and never repeats it", () => {
  const key = "sk-ant-" + "a1B2".repeat(8);
  const r = judge([F("apps/web/lib/env.ts", `const k = "${key}"`)], convex, { byFactory: false });
  assert.equal(r.verdict, "stop");
  assert.match(r.stop[0], /a Claude key in apps\/web\/lib\/env\.ts, line 1/);
  assert.ok(!JSON.stringify(r).includes(key));
});

test("a skipped test or a failed check stops it", () => {
  assert.equal(judge([F("a/tests/x.test.ts", "it." + "skip('pays', () => {")], convex).verdict, "stop");
  const ok = judge([F("a/tests/x.test.ts")], convex);
  assert.equal(withChecks(ok, [{ name: "Tests", run: "npm test", ok: false }]).verdict, "stop");
});

test("code with no test, and a big change, get a closer read", () => {
  assert.match(judge([F("packages/core/src/parser.ts")], convex).look.join(), /no test changed/);
  assert.match(judge([F("docs/a.md", "x", { added: 900 })], convex).look.join(), /Big change/);
  assert.equal(judge([F("package-lock.json", "x", { added: 9000 })], convex).size.lines, 0);
});

test("path patterns", () => {
  assert.ok(matchesAny("src/a/b/checkout-form.tsx", ["**/*{checkout}*"]));
  assert.ok(!matchesAny("src/a/b.tsx", ["src/*.tsx"]));
  assert.ok(matchesAny("src/app/(auth)/login/page.tsx", ["**/{auth,(auth)}/**"]));
});

test("reads a real git change, new files and links included, and leaves staging alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "factory-test-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8" });
  try {
    git("init", "-q");
    writeFileSync(join(dir, "a.ts"), "one\ntwo\nthree\n");
    git("add", "."); git("commit", "-qm", "start");
    writeFileSync(join(dir, "a.ts"), "one\n++two\nthree\n");
    mkdirSync(join(dir, "new folder"));
    writeFileSync(join(dir, "new folder", "b é.ts"), "hello\n");
    symlinkSync("/etc/hostname", join(dir, "link"));
    const files = Object.fromEntries(collectDiff(dir, "HEAD").map((f) => [f.path, f]));
    assert.deepEqual(files["a.ts"].lines, [{ n: 2, text: "++two" }]);
    assert.equal(files["a.ts"].text, "one\n++two\nthree\n");
    assert.equal(files["new folder/b é.ts"].status, "A");
    assert.equal(judge([files.link], convex).verdict, "stop");
    assert.equal(git("diff", "--cached", "--name-only"), "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
