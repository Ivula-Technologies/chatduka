import { v } from "convex/values";
import { action, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  newChatState, respond, withOrderCode,
  type AgentResult, type ChatState, type Product, type Shop,
} from "@chatduka/core";
import { channelV } from "./schema";
import { insertOrder, postBotMessage } from "./helpers";

/**
 * ChatDuka's automatic replies.
 *   1. ingest: a customer's message arrives (WhatsApp webhook, or the owner testing) and is saved.
 *   2. reply: the reply engine in @chatduka/core reads it with the shop's catalog, stock and delivery areas.
 *      With ANTHROPIC_API_KEY set, Claude helps when the engine can't read a message.
 *   3. apply: the order is created, the owner is flagged, the reply is saved and sent.
 */

const toShop = (s: Doc<"shops">): Shop => ({
  id: s._id, slug: s.slug, name: s.name, whatsapp: s.whatsapp, mpesaType: s.mpesaType,
  mpesaNumber: s.mpesaNumber, mpesaAccount: s.mpesaAccount, deliveryAreas: s.deliveryAreas, currency: s.currency,
});
const toProduct = (p: Doc<"products">): Product => ({
  id: p._id, shopId: p.shopId, name: p.name, price: p.price, stock: p.stock, aliases: p.aliases, active: p.active,
});

/** Saves an incoming message. Returns the chat to answer, or null when ChatDuka should stay quiet. */
export const ingest = internalMutation({
  args: {
    shopId: v.id("shops"), channel: channelV, contact: v.string(), name: v.optional(v.string()),
    text: v.string(), externalId: v.optional(v.string()), media: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    if (a.externalId && (await ctx.db.query("messages").withIndex("by_external", (q) => q.eq("externalId", a.externalId)).first())) {
      return null; // WhatsApp retries the same message
    }
    const shop = await ctx.db.get(a.shopId);
    if (!shop) return null;
    const text = a.text.slice(0, 4000);
    let conv = await ctx.db.query("conversations")
      .withIndex("by_contact", (q) => q.eq("shopId", a.shopId).eq("channel", a.channel).eq("contact", a.contact)).unique();
    if (!conv) {
      const id = await ctx.db.insert("conversations", {
        shopId: a.shopId, channel: a.channel, contact: a.contact, name: a.name, state: newChatState(),
        autoReply: true, needsOwner: false, lastText: text, lastAt: Date.now(),
      });
      conv = (await ctx.db.get(id))!;
    } else {
      await ctx.db.patch(conv._id, { lastText: text, lastAt: Date.now(), name: conv.name ?? a.name });
    }
    await ctx.db.insert("messages", { conversationId: conv._id, shopId: a.shopId, role: "customer", text, externalId: a.externalId });

    // Photos, voice notes and the like go to the owner.
    if (a.media) {
      await ctx.db.patch(conv._id, { needsOwner: true, reason: `Customer sent a ${a.media}` });
      return null;
    }
    const paused = conv.pausedUntil && conv.pausedUntil > Date.now();
    if (shop.autoReply === false || !conv.autoReply || conv.needsOwner || paused) return null;
    return conv._id;
  },
});

export const context = internalQuery({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const conv = await ctx.db.get(conversationId);
    if (!conv) return null;
    const shop = await ctx.db.get(conv.shopId);
    if (!shop) return null;
    const products = await ctx.db.query("products").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect();
    const last = await ctx.db.query("messages").withIndex("by_conversation", (q) => q.eq("conversationId", conversationId)).order("desc").first();
    return { conv, shop: toShop(shop), products: products.map(toProduct), text: last?.role === "customer" ? last.text : "" };
  },
});

/** Works out the reply for the newest customer message and sends it. */
export const reply = internalAction({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const c = await ctx.runQuery(internal.agent.context, { conversationId });
    if (!c || !c.text) return;
    const state: ChatState = { ...newChatState(), ...(c.conv.state ?? {}) };
    const input = { shop: c.shop, products: c.products, state, text: c.text, contactName: c.conv.name, contactPhone: c.conv.channel === "whatsapp" ? c.conv.contact : undefined };
    let result = respond(input);
    if (result.state.misses > state.misses || result.actions.some((x) => x.type === "handoff" && x.reason.startsWith("ChatDuka couldn't"))) {
      result = (await claudeAssist(input, result)) ?? result;
    }
    await ctx.runMutation(internal.agent.apply, { conversationId, result });
  },
});

export const apply = internalMutation({
  args: { conversationId: v.id("conversations"), result: v.any() },
  handler: async (ctx, { conversationId, result }) => {
    const r = result as AgentResult;
    const conv = await ctx.db.get(conversationId);
    if (!conv) return;
    const shop = (await ctx.db.get(conv.shopId))!;
    let text = r.reply;
    const state = { ...r.state };
    for (const a of r.actions) {
      if (a.type === "create_order") {
        try {
          const o = await insertOrder(ctx, shop, {
            customer: a.customer, phone: a.phone, deliveryArea: a.area, items: a.items, conversationId,
            notes: `Taken by ChatDuka on ${conv.channel === "web" ? "the test chat" : conv.channel}`,
          });
          state.orderCode = o.code;
          text = withOrderCode(text, o.code);
        } catch {
          await ctx.db.patch(conversationId, { needsOwner: true, reason: "Couldn't create the order (stock may have changed)" });
          text = state.lang === "sw" ? "Samahani, kuna tatizo kidogo. Mwenye duka atakujibu hivi karibuni." : "Sorry, something went wrong with that order. The shop will reply to you shortly.";
        }
      } else if (a.type === "handoff") {
        await ctx.db.patch(conversationId, { needsOwner: true, reason: a.reason });
      } else if (a.type === "payment_claimed") {
        const order = a.orderCode
          ? await ctx.db.query("orders").withIndex("by_shop_code", (q) => q.eq("shopId", shop._id).eq("code", a.orderCode!)).unique()
          : null;
        if (order && order.status !== "paid") {
          const note = `Customer sent M-Pesa ${a.code} for ${shop.currency} ${a.amount}. Check it before marking paid.`;
          await ctx.db.patch(order._id, { notes: [order.notes, note].filter(Boolean).join("\n") });
        }
      }
    }
    await ctx.db.patch(conversationId, { state });
    await postBotMessage(ctx, conversationId, text);
  },
});

/** Owner's test chat in the dashboard: type as a customer, ChatDuka answers, orders land on the board. */
export const simulate = action({
  args: { text: v.string() },
  handler: async (ctx, { text }): Promise<Id<"conversations"> | null> => {
    const shop = await ctx.runQuery(api.shops.mine, {});
    if (!shop) throw new Error("Sign in first");
    const id = await ctx.runMutation(internal.agent.ingest, { shopId: shop._id, channel: "web", contact: "test", name: "Test customer", text });
    if (id) await ctx.runAction(internal.agent.reply, { conversationId: id });
    return id;
  },
});

/**
 * When the engine can't read a message, Claude reads it against the catalog and returns
 * structured facts only. The engine still builds the cart, prices and reply.
 */
async function claudeAssist(input: Parameters<typeof respond>[0], fallback: AgentResult): Promise<AgentResult | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const catalog = input.products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, aliases: p.aliases, price: p.price, inStock: p.stock > 0 }));
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
        max_tokens: 400,
        system:
          `You read one customer message sent to the shop "${input.shop.name}". The customer may write English, Swahili or Sheng. ` +
          "Only use facts given here; never invent products, prices, hours or policies. " +
          'Reply with JSON only: {"intent":"order"|"question"|"person"|"other","items":[{"productId":string,"qty":number}],"area":string|null,"answer":string|null}. ' +
          '"answer" is a one-sentence reply, in the customer\'s language, to a question the facts below fully answer; otherwise null.',
        messages: [{ role: "user", content: `Catalog: ${JSON.stringify(catalog)}\nDelivery areas: ${JSON.stringify(input.shop.deliveryAreas)}\nPayment: M-Pesa ${input.shop.mpesaType} ${input.shop.mpesaNumber}\n\nMessage: ${input.text.slice(0, 1500)}` }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}`);
    const j = JSON.parse(((await res.json()).content?.[0]?.text ?? "").replace(/^```(?:json)?|```$/g, "").trim());
    if (j.intent === "person") return respond({ ...input, text: "I want to talk to a person" });
    const byId = new Map(input.products.map((p) => [p.id, p]));
    const items = (Array.isArray(j.items) ? j.items : []).filter((i: any) => byId.has(String(i.productId)) && Number(i.qty) > 0);
    if (items.length || (j.area && input.shop.deliveryAreas.some((a) => a.name === j.area))) {
      const said = [
        items.length ? `I want ${items.map((i: any) => `${Math.round(Number(i.qty))} ${byId.get(String(i.productId))!.name}`).join(", ")}` : "",
        j.area ? `deliver to ${j.area}` : "",
      ].filter(Boolean).join(", ");
      return respond({ ...input, text: said });
    }
    if (j.intent === "question" && typeof j.answer === "string" && j.answer.trim()) {
      return { ...fallback, reply: j.answer.trim().slice(0, 600), actions: [], state: { ...fallback.state, misses: input.state.misses } };
    }
    return null;
  } catch (e) {
    console.error("agent: Claude failed, keeping the engine's reply", e);
    return null;
  }
}

/** Finds the shop a WhatsApp number belongs to. */
export const shopForPhoneNumberId = internalQuery({
  args: { phoneNumberId: v.string() },
  handler: async (ctx, { phoneNumberId }) =>
    (await ctx.db.query("shops").withIndex("by_wa_phone", (q) => q.eq("waPhoneNumberId", phoneNumberId)).first())?._id ?? null,
});

/**
 * The owner replied from the WhatsApp Business app on their phone (coexistence).
 * ChatDuka saves it and stays quiet in that chat for two hours.
 */
export const ownerEcho = internalMutation({
  args: { shopId: v.id("shops"), contact: v.string(), text: v.string(), externalId: v.optional(v.string()) },
  handler: async (ctx, a) => {
    if (a.externalId && (await ctx.db.query("messages").withIndex("by_external", (q) => q.eq("externalId", a.externalId)).first())) return;
    const conv = await ctx.db.query("conversations")
      .withIndex("by_contact", (q) => q.eq("shopId", a.shopId).eq("channel", "whatsapp").eq("contact", a.contact)).unique();
    if (!conv) return;
    await ctx.db.insert("messages", { conversationId: conv._id, shopId: a.shopId, role: "owner", text: a.text, externalId: a.externalId });
    await ctx.db.patch(conv._id, { lastText: a.text, lastAt: Date.now(), pausedUntil: Date.now() + 2 * 3600_000, needsOwner: false, reason: undefined });
  },
});
