import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";

/**
 * Sends a saved message out on its chat's channel.
 * WhatsApp: the official WhatsApp Business Platform (Cloud API).
 *   Convex env: WHATSAPP_ACCESS_TOKEN (a system user token), optional WHATSAPP_GRAPH_VERSION.
 *   Each shop sets its Phone number ID in Settings.
 * Instagram: the chat model and inbox already handle it; sending is the next adapter to add here.
 */
export const send = internalAction({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const m = await ctx.runQuery(internal.channels.load, { messageId });
    if (!m) return;
    let error: string | null = null;
    if (m.channel === "whatsapp") error = await sendWhatsApp(m.phoneNumberId, m.contact, m.text);
    else if (m.channel === "instagram") error = "Instagram replies aren't connected yet";
    if (error) await ctx.runMutation(internal.channels.failed, { messageId, error });
  },
});

export const load = internalQuery({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const msg = await ctx.db.get(messageId);
    if (!msg) return null;
    const conv = await ctx.db.get(msg.conversationId);
    const shop = conv && (await ctx.db.get(conv.shopId));
    if (!conv || !shop) return null;
    return { channel: conv.channel, contact: conv.contact, text: msg.text, phoneNumberId: shop.waPhoneNumberId };
  },
});

export const failed = internalMutation({
  args: { messageId: v.id("messages"), error: v.string() },
  handler: async (ctx, { messageId, error }) => {
    const msg = await ctx.db.get(messageId);
    if (!msg) return;
    await ctx.db.patch(messageId, { failed: true });
    await ctx.db.patch(msg.conversationId, { needsOwner: true, reason: `Reply not delivered: ${error}` });
  },
});

async function sendWhatsApp(phoneNumberId: string | undefined, to: string, body: string): Promise<string | null> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !phoneNumberId) return "WhatsApp isn't connected (token or phone number ID missing)";
  const ver = process.env.WHATSAPP_GRAPH_VERSION ?? "v23.0";
  const res = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4096), preview_url: false } }),
  });
  if (res.ok) return null;
  const j: any = await res.json().catch(() => ({}));
  // 131047: more than 24 hours since the customer's last message; only a template can go out.
  return j?.error?.code === 131047 ? "more than 24 hours since the customer last wrote" : `WhatsApp error ${j?.error?.code ?? res.status}`;
}
