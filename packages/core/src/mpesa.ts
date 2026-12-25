import { dialable } from "./parser";
import type { Order, Payment } from "./types";

/**
 * Reads an M-Pesa confirmation SMS the shop owner received, e.g.
 * "SLK4H7XQ2P Confirmed. Ksh1,650.00 received from JANE WANJIRU 0712345678 on 22/12/26 at 3:41 PM."
 * Also reads Buy Goods / Paybill variants.
 */
export function parseMpesaSms(sms: string): Payment | null {
  const code = sms.match(/\b([A-Z0-9]{10})\b\s*(?:Confirmed|confirmed)/)?.[1];
  const amountRaw = sms.match(/Ksh\.?\s?([\d,]+(?:\.\d{1,2})?)/i)?.[1];
  if (!code || !amountRaw) return null;
  const amount = Math.round(parseFloat(amountRaw.replace(/,/g, "")) * 100) / 100;
  const from = sms.match(/(?:received from|from)\s+(.+?)\s+(?:(?:\+?254|0)\d{9}|\d{3}\*{2,}\d{3}|on\s+\d)/i);
  const phone = sms.match(/\b(?:\+?254|0)([17]\d{8})\b/)?.[1];
  const when = sms.match(/on\s+(\d{1,2}\/\d{1,2}\/\d{2,4})\s+at\s+(\d{1,2}:\d{2}\s?[AP]M)/i);
  return {
    code,
    amount,
    payer: from ? titleCase(from[1].trim()) : undefined,
    phone: phone ? "254" + phone : undefined,
    at: when ? `${when[1]} ${when[2]}` : new Date().toISOString(),
  };
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Ranks unpaid orders by how well they fit a payment. Exact amount matters most. */
export function matchPayment(p: Payment, orders: Order[]): { order: Order; score: number }[] {
  const payerWords = new Set((p.payer ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 2));
  return orders
    .filter((o) => o.status === "new" || o.status === "awaiting_payment")
    .map((o) => {
      let score = 0;
      if (Math.abs(o.total - p.amount) < 0.5) score += 60;
      else if (p.amount > o.total * 0.5 && p.amount < o.total) score += 15; // part payment
      if (p.phone && o.phone && dialable(p.phone) === dialable(o.phone)) score += 30;
      const nameHits = o.customer.toLowerCase().split(/\s+/).filter((w) => payerWords.has(w)).length;
      score += Math.min(nameHits, 2) * 15;
      return { order: o, score };
    })
    .filter((x) => x.score >= 15)
    .sort((a, b) => b.score - a.score);
}
