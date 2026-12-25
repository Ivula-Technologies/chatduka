import { matchesAny } from "./glob.mjs";

/** Shapes of real keys. The report says where one is, and never repeats it. */
const SECRETS = [
  ["a private key", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ["a Claude key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["a Stripe live key", /\b(?:sk|rk)_live_[A-Za-z0-9]{16,}/],
  ["a Clerk live key", /\bsk_live_[A-Za-z0-9]{16,}/],
  ["a webhook secret", /\bwhsec_[A-Za-z0-9+/=]{24,}/],
  ["a Resend key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ["a Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{16,}/],
  ["a Convex deploy key", /\b(?:prod|dev|preview):[a-z]+-[a-z]+-\d+\|[A-Za-z0-9+/=]{20,}/],
  ["a signed token", /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/],
  ["a Meta access token", /\bEAA[A-Za-z0-9]{60,}/],
  ["an AWS key", /\bAKIA[0-9A-Z]{16}\b/],
];

const LOCK = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/;
const TEST = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const LOGIC = /\.(?:[cm]?[jt]s)$/i;

/**
 * Judges a change by its files, before any of it runs.
 *   stop  = the factory must not open this
 *   look  = fine to open, and a person should read the named parts closely
 *   clear = small, tested, and outside the sensitive areas
 */
export function judge(files, cfg, { byFactory = true } = {}) {
  const stop = [], look = [];
  const paths = files.map((f) => f.path);
  if (!files.length) stop.push("Nothing changed.");

  const blocked = paths.filter((p) => matchesAny(p, cfg.blocked));
  if (blocked.length) (byFactory ? stop : look).push(`Changes the factory's own rules or a secrets file: ${list(blocked)}.`);

  const odd = files.filter((f) => f.mode === "120000" || f.mode === "160000").map((f) => f.path);
  if (odd.length) (byFactory ? stop : look).push(`Adds a link to another file or repository: ${list(odd)}.`);

  for (const f of files) {
    for (const [name, re] of SECRETS) {
      const hit = f.lines.find((l) => re.test(l.text));
      if (hit) stop.push(`Looks like ${name} in ${f.path}, line ${hit.n}. Remove it, and replace the key if it was real.`);
    }
  }

  for (const [area, globs] of Object.entries(cfg.guarded)) {
    const hit = paths.filter((p) => !TEST.test(p) && matchesAny(p, globs));
    if (hit.length) look.push(`${area}: ${list(hit)}.`);
  }

  for (const [area, words] of Object.entries(cfg.guardedText ?? {})) {
    const hit = files.filter((f) => !TEST.test(f.path) && words.some((w) => f.text?.includes(w))).map((f) => f.path);
    if (hit.length) look.push(`${area}: ${list(hit)}.`);
  }

  const counted = files.filter((f) => !LOCK.test(f.path));
  const lines = counted.reduce((n, f) => n + f.added + f.removed, 0);
  if (counted.length > cfg.limits.files || lines > cfg.limits.lines) {
    look.push(`Big change: ${counted.length} files and ${lines} lines. The limit for a quick read is ${cfg.limits.files} files and ${cfg.limits.lines} lines.`);
  }

  const logic = files.filter((f) => LOGIC.test(f.path) && !TEST.test(f.path) && !/\.config\.|\.d\.ts$/.test(f.path) && f.status !== "D");
  const tests = files.filter((f) => TEST.test(f.path) && f.status !== "D");
  if (logic.length && !tests.length) look.push("Code changed and no test changed with it.");
  const gone = files.filter((f) => TEST.test(f.path) && f.status === "D").map((f) => f.path);
  if (gone.length) look.push(`Deletes a test: ${list(gone)}.`);
  const skipped = tests.filter((f) => f.lines.some((l) => /\b(?:it|test|describe)\.(?:skip|only|todo)\b|\bx(?:it|describe)\(/.test(l.text))).map((f) => f.path);
  if (skipped.length) (byFactory ? stop : look).push(`Skips a test: ${list(skipped)}.`);

  return { verdict: stop.length ? "stop" : look.length ? "look" : "clear", stop, look, size: { files: counted.length, lines } };
}

export function withChecks(result, checks) {
  const failed = checks.filter((c) => !c.ok);
  if (!failed.length) return { ...result, checks };
  return { ...result, checks, verdict: "stop", stop: [...result.stop, ...failed.map((c) => `${c.name} failed.`)] };
}

const list = (a) => a.slice(0, 6).map((p) => "`" + p.replace(/`/g, "") + "`").join(", ") + (a.length > 6 ? ` and ${a.length - 6} more` : "");
