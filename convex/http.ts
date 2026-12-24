import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();

/**
 * Safaricom Daraja C2B confirmation URL. Register for the shop's Till/Paybill:
 *   https://<deployment>.convex.site/mpesa/confirmation?shop=<slug>&secret=<MPESA_WEBHOOK_SECRET>
 */
http.route({
  path: "/mpesa/confirmation",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const secret = process.env.MPESA_WEBHOOK_SECRET;
    if (!secret || url.searchParams.get("secret") !== secret) {
      return Response.json({ ResultCode: 1, ResultDesc: "Rejected" }, { status: 401 });
    }
    const b: any = await req.json().catch(() => ({}));
    if (b.TransID && b.TransAmount) {
      await ctx.runMutation(internal.orders.recordWebhookPayment, {
        slug: url.searchParams.get("shop") ?? "",
        code: String(b.TransID),
        amount: Number(b.TransAmount),
        payer: [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(" ") || undefined,
        phone: String(b.MSISDN ?? "").replace(/\D/g, "") || undefined,
        billRef: b.BillRefNumber ? String(b.BillRefNumber) : undefined,
      });
    }
    return Response.json({ ResultCode: 0, ResultDesc: "Accepted" });
  }),
});

/**
 * WhatsApp Business Platform webhook. In the Meta app, set the callback URL to
 *   https://<deployment>.convex.site/whatsapp/webhook
 * with WHATSAPP_VERIFY_TOKEN as the verify token, and subscribe to "messages"
 * (and "smb_message_echoes" when the shop keeps its number in the WhatsApp Business app).
 * Convex env: WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET (checks Meta's signature), WHATSAPP_ACCESS_TOKEN.
 */
http.route({
  path: "/whatsapp/webhook",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const u = new URL(req.url).searchParams;
    const token = process.env.WHATSAPP_VERIFY_TOKEN;
    if (u.get("hub.mode") === "subscribe" && token && u.get("hub.verify_token") === token) {
      return new Response(u.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }),
});

http.route({
  path: "/whatsapp/webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const raw = await req.text();
    const secret = process.env.WHATSAPP_APP_SECRET;
    if (!secret || !(await validSignature(secret, raw, req.headers.get("x-hub-signature-256")))) {
      return new Response("Bad signature", { status: 401 });
    }
    let body: any;
    try { body = JSON.parse(raw); } catch { return new Response("ok"); }
    for (const entry of body?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        const value = change?.value ?? {};
        const phoneNumberId = String(value?.metadata?.phone_number_id ?? "");
        if (!phoneNumberId) continue;
        const shopId = await ctx.runQuery(internal.agent.shopForPhoneNumberId, { phoneNumberId });
        if (!shopId) continue;

        for (const m of value.messages ?? []) {
          const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
          const media = text ? undefined : ({ image: "photo", audio: "voice note", video: "video", document: "document", sticker: "sticker", location: "location" } as Record<string, string>)[m.type] ?? m.type;
          const name = (value.contacts ?? []).find((c: any) => c.wa_id === m.from)?.profile?.name;
          const conversationId = await ctx.runMutation(internal.agent.ingest, {
            shopId, channel: "whatsapp", contact: String(m.from), name, externalId: String(m.id),
            text: text || `[${media}]`, media,
          });
          if (conversationId) await ctx.scheduler.runAfter(0, internal.agent.reply, { conversationId });
        }
        for (const e of value.message_echoes ?? []) {
          const text = e.text?.body;
          if (text && e.to) await ctx.runMutation(internal.agent.ownerEcho, { shopId, contact: String(e.to), text, externalId: String(e.id) });
        }
      }
    }
    return new Response("ok"); // Meta expects 200 quickly
  }),
});

async function validSignature(secret: string, raw: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

export default http;
