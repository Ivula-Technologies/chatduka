import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { money } from "@chatduka/core";

/**
 * Emails the shop owner about a catalog order through Resend.
 * Set RESEND_API_KEY and RESEND_FROM (a sender on a domain verified in Resend) in the Convex dashboard.
 */
export const newOrder = internalAction({
  args: {
    to: v.string(), shopName: v.string(), code: v.string(), customer: v.string(), total: v.number(),
    currency: v.string(), items: v.array(v.object({ name: v.string(), qty: v.number() })), area: v.optional(v.string()),
  },
  handler: async (_ctx, o) => {
    const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM;
    if (!key || !from) return;
    const site = process.env.SITE_URL;
    const text =
      `${o.customer} ordered from ${o.shopName}'s catalog.\n\n${o.items.map((i) => `${i.qty} x ${i.name}`).join("\n")}\n` +
      `${o.area ? `Delivery: ${o.area}` : "Pickup"}\nTotal: ${money(o.total, o.currency)}\n\n` +
      `The customer is opening WhatsApp to send you this order.${site ? `\n\nOpen your counter: ${site}/dashboard` : ""}`;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: o.to, subject: `New order ${o.code} from ${o.customer} · ${money(o.total, o.currency)}`, text }),
    });
    if (!res.ok) console.error("Resend failed", res.status, await res.text());
  },
});
