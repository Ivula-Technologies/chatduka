import "server-only";
import { Resend } from "resend";
import { money } from "@/lib/messages";

/**
 * Emails the shop owner when a customer orders from the catalog link.
 * Needs RESEND_API_KEY and a sender on a domain verified in Resend (RESEND_FROM).
 * Skips quietly when not set up, so checkout never fails because of email.
 */
export async function emailNewOrder(to: string | undefined, o: {
  shopName: string; code: string; customer: string; total: number; currency: string;
  items: { name: string; qty: number }[]; area?: string | null; dashboardUrl?: string;
}) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!key || !from || !to) return;
  const lines = o.items.map((i) => `${i.qty} x ${i.name}`).join("\n");
  try {
    await new Resend(key).emails.send({
      from,
      to,
      subject: `New order ${o.code} from ${o.customer} · ${money(o.total, o.currency)}`,
      text:
        `${o.customer} ordered from ${o.shopName}'s catalog.\n\n${lines}\n${o.area ? `Delivery: ${o.area}\n` : "Pickup\n"}` +
        `Total: ${money(o.total, o.currency)}\n\nThe customer is opening WhatsApp to send you this order.` +
        (o.dashboardUrl ? `\n\nOpen your counter: ${o.dashboardUrl}` : ""),
    });
  } catch (e) {
    console.error("emailNewOrder failed", e);
  }
}
