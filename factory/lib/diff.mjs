import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const git = (root, args, env) =>
  execFileSync("git", ["-c", "core.quotePath=false", ...args], {
    cwd: root, encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, ...env },
  });

/** Everything that differs between `base` and the working folder, new files included. Your staged files are left as they are. */
export function collectDiff(root, base) {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  try {
    const index = join(dir, "index");
    const real = resolve(root, git(root, ["rev-parse", "--git-path", "index"]).trim());
    if (existsSync(real)) copyFileSync(real, index);
    const env = { GIT_INDEX_FILE: index };
    git(root, ["add", "-A"], env);
    const tree = git(root, ["write-tree"], env).trim();
    const from = git(root, ["merge-base", base, "HEAD"]).trim();
    return describeDiff(root, from, tree);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function describeDiff(root, from, to) {
  const opts = ["--no-renames", "--no-ext-diff", "--no-textconv", from, to];
  const files = new Map();
  const raw = git(root, ["diff", "--raw", "-z", ...opts]).split("\0");
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [, mode, , , status] = raw[i].split(" ");
    files.set(raw[i + 1], { path: raw[i + 1], status, mode, added: 0, removed: 0, binary: false, lines: [], text: "" });
  }
  for (const row of git(root, ["diff", "--numstat", "-z", ...opts]).split("\0").filter(Boolean)) {
    const [a, r, ...p] = row.split("\t");
    const f = files.get(p.join("\t"));
    if (!f) continue;
    if (a === "-") f.binary = true;
    else { f.added = +a; f.removed = +r; }
  }
  for (const f of files.values()) {
    if (f.binary) continue;
    f.text = whole(root, f.status === "D" ? from : to, f.path);
    if (!f.added) continue;
    const patch = git(root, ["diff", "-U0", ...opts, "--", `:(literal)${f.path}`]);
    let n = 0, inHunk = false;
    for (const l of patch.split("\n")) {
      const h = l.match(/^@@ -\S+ \+(\d+)/);
      if (h) { n = +h[1]; inHunk = true; } else if (inHunk && l[0] === "+") f.lines.push({ n: n++, text: l.slice(1) });
    }
  }
  return [...files.values()];
}

/** The whole file, so the gate can judge a change by what surrounds it. A link to another repository has no text here. */
function whole(root, tree, path) {
  try { return execFileSync("git", ["show", `${tree}:${path}`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; }
}
