/**
 * The front door. On an open repository anyone can write an issue or a
 * comment, so the factory takes work only from people who can already push
 * code, and it never reads comments at all.
 */
export const LABEL = "factory";
const TRUSTED = new Set(["admin", "maintain", "write"]);
export const isTrusted = (permission) => TRUSTED.has(String(permission ?? "").toLowerCase());

const SECTION = {
  what: /^(?:what should change|what|change|request)$/i,
  done: /^(?:done when|acceptance criteria|acceptance)$/i,
  leave: /^(?:leave alone|do not touch|out of scope)$/i,
};
const MAX = 8000;

export function parseTicket(title, body) {
  const text = String(body ?? "").replace(/\r/g, "").replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  const out = { what: "", done: "", leave: "" };
  let at = "what";
  for (const line of text.split("\n")) {
    const h = line.match(/^#{1,4}\s+(.+?)\s*:?\s*$/);
    if (h) {
      at = Object.keys(SECTION).find((k) => SECTION[k].test(h[1])) ?? null;
      continue;
    }
    if (at) out[at] += line + "\n";
  }
  const clean = (s) => (s.trim() === "_No response_" ? "" : s.trim());
  const criteria = clean(out.done).split("\n")
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, "").trim()).filter(Boolean);
  return { title: String(title ?? "").trim().slice(0, 200), what: clean(out.what), criteria, leave: clean(out.leave) };
}

export function checkTicket(t) {
  const problems = [];
  if (!t.title) problems.push("The ticket has no title.");
  if (t.what.length < 15) problems.push("Say what should change, in a sentence or two, under \"What should change\".");
  if (!t.criteria.length) problems.push("Add at least one line under \"Done when\", so there is something to check the work against.");
  if (t.what.length + t.criteria.join("").length + t.leave.length > MAX) problems.push("The ticket is too long. Split it into smaller ones.");
  return problems;
}

/**
 * Decides whether a labelled issue may enter the factory.
 * `permissions` holds what GitHub says each person may do here.
 */
export function admit(event, permissions) {
  const refuse = (reason) => ({ ok: false, reason });
  if (event.action !== "labeled" || event.label?.name !== LABEL) return refuse("Only adding the factory label starts work.");
  if (event.issue?.pull_request) return refuse("The factory takes issues, not pull requests.");
  if (event.issue?.state !== "open") return refuse("The issue is closed.");
  if (event.sender?.type !== "User") return refuse("A person has to add the label.");
  if (!isTrusted(permissions.sender)) return refuse("The person who added the label can't push code here.");
  if (!isTrusted(permissions.author)) {
    return refuse("Someone outside the team wrote this issue. If you want it built, write it again as your own issue in your own words.");
  }
  // The text comes from the label event itself, so a later edit changes nothing.
  const ticket = { number: event.issue.number, ...parseTicket(event.issue.title, event.issue.body) };
  const problems = checkTicket(ticket);
  return problems.length ? refuse(problems.join(" ")) : { ok: true, ticket };
}
