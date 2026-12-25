import type { DeliveryArea, ParsedOrder, Product } from "./types";

/**
 * Rule-based reader that turns a pasted WhatsApp / Instagram chat into a
 * draft order. Works offline with no API key. The AI route uses this as a
 * fallback and to check the model's answer.
 */

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, single: 1, moja: 1,
  two: 2, pair: 2, mbili: 2,
  three: 3, tatu: 3,
  four: 4, nne: 4,
  five: 5, tano: 5,
  six: 6, sita: 6,
  seven: 7, saba: 7,
  eight: 8, nane: 8,
  nine: 9, tisa: 9,
  ten: 10, kumi: 10,
  dozen: 12,
};

const STOP = new Set([
  "the", "and", "with", "for", "of", "a", "an", "pc", "pcs", "piece", "pieces",
  "pack", "kg", "ml", "litre", "liter", "large", "small", "medium", "big",
]);

const WA_LINE =
  /^\[?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?\s?(?:[ap]\.?m\.?)?)\]?\s*(?:-\s*)?([^:]{1,40}):\s?(.*)$/i;

export function normalisePhone(raw: string): string | undefined {
  const digits = raw.replace(/[^\d+]/g, "");
  let m = digits.match(/^\+?254([17]\d{8})$/);
  if (m) return "254" + m[1];
  m = digits.match(/^0([17]\d{8})$/);
  if (m) return "254" + m[1];
  return undefined;
}

/** The number WhatsApp and M-Pesa use for a phone someone typed: 0712 345 678 or 712345678 becomes 254712345678. */
export function dialable(raw: string | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  return normalisePhone(raw ?? "") ?? (/^[17]\d{8}$/.test(digits) ? "254" + digits : digits);
}

export function findPhone(text: string): string | undefined {
  const re = /(?:\+?254|\b0)\s?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g;
  for (const m of text.match(re) ?? []) {
    const p = normalisePhone(m);
    if (p) return p;
  }
  return undefined;
}

/** Splits a WhatsApp export into sender + message; plain text passes through. */
export function splitChat(text: string, shopName?: string) {
  const lines = text.split(/\r?\n/);
  const out: { sender?: string; text: string }[] = [];
  for (const line of lines) {
    const m = line.match(WA_LINE);
    if (m) out.push({ sender: m[3].trim(), text: m[4] });
    else if (line.trim()) {
      if (out.length && out[out.length - 1].sender) out[out.length - 1].text += "\n" + line;
      else out.push({ text: line });
    }
  }
  const shop = shopName?.toLowerCase().trim();
  const customerSender = out.find(
    (l) => l.sender && (!shop || !l.sender.toLowerCase().includes(shop)) && !/^you$/i.test(l.sender),
  )?.sender;
  // Only the customer's lines carry the order; the shop's own replies (price lists) would add noise.
  const customerText = out
    .filter((l) => !l.sender || l.sender === customerSender)
    .map((l) => l.text)
    .join("\n");
  return { customerSender, customerText: customerText || text };
}

function tokens(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\u00C0-\u024f ]+/g, " ").split(/\s+/).filter(Boolean);
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Phrases that can stand for a product, longest first. */
function phrasesFor(p: Product, all: Product[]): string[] {
  const name = p.name.toLowerCase().trim();
  const set = new Set<string>([name, ...(p.aliases ?? []).map((a) => a.toLowerCase().trim())]);
  const words = tokens(name).filter((w) => !STOP.has(w));
  // "black sesame cake" -> "black sesame" when no other product shares it
  if (words.length > 1) {
    const head = words.slice(0, -1).join(" ");
    if (head.length >= 4 && !all.some((o) => o.id !== p.id && o.name.toLowerCase().includes(head))) set.add(head);
  }
  // distinctive single words (4+ letters, not in any other product name)
  for (const w of words) {
    if (w.length >= 4 && !all.some((o) => o.id !== p.id && tokens(o.name).includes(w))) {
      set.add(w);
      if (w.endsWith("s")) set.add(w.slice(0, -1));
      else set.add(w + "s");
    }
  }
  return [...set].filter(Boolean).sort((a, b) => b.length - a.length);
}

function qtyNear(text: string, start: number, end: number): number {
  const before = text.slice(Math.max(0, start - 24), start).toLowerCase();
  const after = text.slice(end, end + 12).toLowerCase();
  let m = after.match(/^\s*(?:x|\*|×)\s?(\d{1,3})\b/);
  if (m) return +m[1];
  m = before.match(/(\d{1,3})\s?(?:x|\*|×|pcs?|pieces?)?\s*(?:of\s+)?(?:the\s+)?$/);
  if (m) return +m[1];
  m = before.match(/half\s+(?:a\s+)?dozen\s*(?:of\s+)?$/);
  if (m) return 6;
  m = before.match(/([a-z]+)\s+(?:whole\s+|of\s+|more\s+)?(?:the\s+)?$/);
  if (m && NUMBER_WORDS[m[1]] !== undefined) return NUMBER_WORDS[m[1]];
  m = after.match(/^\s*([a-z]+)\b/);
  if (m && m[1] !== "a" && m[1] !== "an" && NUMBER_WORDS[m[1]] !== undefined) return NUMBER_WORDS[m[1]];
  m = after.match(/^\s*(?:pcs?\s*)?(?:x\s?)?(\d{1,3})\b(?!\s?(?:am|pm|:|ksh|\/=|bob))/);
  if (m && +m[1] < 100) return +m[1];
  return 1;
}

const NAME_STOP = new Set(["and", "from", "in", "at", "please", "here", "my", "number", "na", "kutoka", "for", "on"]);

function findName(text: string): string | undefined {
  const m = text.match(/\b(?:my name is|this is|i am|i'm|jina langu ni|naitwa|name\s*[:\-])\s+([a-z\u00C0-\u024f]+)(?:\s+([a-z\u00C0-\u024f]+))?/i);
  if (!m) return undefined;
  const words = [m[1], m[2]].filter((w): w is string => !!w && !NAME_STOP.has(w.toLowerCase()) && !NUMBER_WORDS[w.toLowerCase()]);
  if (!words.length || words[0].length < 2) return undefined;
  // only keep a second word that looks like a surname (capitalised in the original)
  const keep = words.length > 1 && /^[A-Z]/.test(words[1]) ? words : words.slice(0, 1);
  return keep.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export function parseChat(
  raw: string,
  products: Product[],
  areas: DeliveryArea[] = [],
  shopName?: string,
): ParsedOrder {
  const { customerSender, customerText } = splitChat(raw, shopName);
  const text = customerText;
  const lower = text.toLowerCase();
  const active = products.filter((p) => p.active);

  // Claim character ranges so "chocolate" inside "chocolate cake" is not counted twice.
  const taken: [number, number][] = [];
  const free = (s: number, e: number) => taken.every(([a, b]) => e <= a || s >= b);
  const qty = new Map<string, number>();

  const candidates = active.flatMap((p) => phrasesFor(p, active).map((ph) => ({ p, ph })));
  candidates.sort((a, b) => b.ph.length - a.ph.length);
  for (const { p, ph } of candidates) {
    const re = new RegExp(`(?<![a-z])${escapeRe(ph)}(?![a-z])`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      const s = m.index, e = s + ph.length;
      if (!free(s, e)) continue;
      taken.push([s, e]);
      qty.set(p.id, (qty.get(p.id) ?? 0) + qtyNear(text, s, e));
    }
  }

  // Customer saying "cancel the X" / "no X" removes it.
  for (const p of active) {
    const name = p.name.toLowerCase();
    if (new RegExp(`(?:cancel|remove|no more|without)\\s+(?:the\\s+)?${escapeRe(name)}`).test(lower)) qty.delete(p.id);
  }

  const deliveryArea = areas
    .map((a) => a.name)
    .sort((a, b) => b.length - a.length)
    .find((a) => new RegExp(`(?<![a-z])${escapeRe(a.toLowerCase())}(?![a-z])`).test(lower));

  const code = text.match(/\border\s*(?:no\.?|#|ref)?\s*([A-Z]{2}-\d{3,6})\b/i)?.[1];

  const unmatched = text
    .split(/\n|,|;| and /i)
    .map((s) => s.trim())
    .filter((s) => /\b\d{1,2}\s?(?:x|pcs?)?\s+[a-z]{3,}/i.test(s))
    .filter((s) => !active.some((p) => phrasesFor(p, active).some((ph) => s.toLowerCase().includes(ph))))
    .slice(0, 5);

  return {
    customer: findName(text) ?? customerSender,
    phone: findPhone(raw),
    deliveryArea,
    items: [...qty].map(([productId, q]) => ({ productId, qty: Math.max(1, q) })),
    unmatched,
    notes: code ? `Storefront ref ${code.toUpperCase()}` : undefined,
  };
}
