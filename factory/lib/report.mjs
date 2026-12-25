const HEAD = {
  stop: "Stopped: this can't go ahead as it is",
  look: "Ready for you, with parts to read closely",
  clear: "Ready for you: small, tested and outside the sensitive areas",
};

/** Text written by a model or a ticket goes out with no mentions, links or HTML that could act on GitHub. */
export function plain(s, max = 600) {
  return String(s ?? "").replace(/[\r\n]+/g, " ").replace(/@/g, "@\u200b").replace(/[<>]/g, "")
    .replace(/\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?)(\s+#)/gi, "$1\u200b$2")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\//gi, "").replace(/`/g, "'").trim().slice(0, max);
}

export function report(result, { ticket, review, summary } = {}) {
  const out = [];
  if (ticket) {
    out.push("## What was asked", "", plain(ticket.what, 2000), "", "**Done when**", "", ...ticket.criteria.map((c, i) => {
      const r = review?.criteria?.[i];
      return `- ${r ? (r.met ? "Met: " : "Not met: ") : ""}${plain(c)}${r?.evidence ? ` (${plain(r.evidence, 200)})` : ""}`;
    }), "");
  }
  if (summary) out.push("## What changed", "", plain(summary, 1500), "");
  out.push(`## ${HEAD[result.verdict]}`, "");
  if (result.stop.length) out.push("**Must be fixed**", "", ...result.stop.map((s) => `- ${s}`), "");
  if (result.look.length) out.push("**Read closely**", "", ...result.look.map((s) => `- ${s}`), "");
  out.push("**Checks**", "");
  for (const c of result.checks ?? []) out.push(`- ${c.ok ? "Passed" : "Failed"}: ${c.name} (\`${c.run}\`)`);
  if (!result.checks?.length) out.push("- None ran.");
  out.push(`- Size: ${result.size.files} files, ${result.size.lines} lines`, "");
  if (review) {
    out.push("**Second reader**", "");
    const f = review.findings ?? [];
    if (!f.length) out.push("- Found nothing to fix.");
    for (const x of f.slice(0, 10)) out.push(`- ${plain(x.severity, 20)}: ${plain(x.file, 120)}${x.line ? `, line ${Number(x.line) || "?"}` : ""}. ${plain(x.issue)}`);
    out.push("");
  }
  out.push("Merging is always a person's decision. The factory can't merge.");
  return out.join("\n") + "\n";
}
