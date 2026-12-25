import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { statusV, paymentV } from "./schema";
import { insertOrder, moveStock, myShop, nextSeq, postBotMessage, requireShop } from "./helpers";
import { storefrontMessage, templates, waLink } from "@chatduka/core";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const shop = await myShop(ctx);
    if (!shop) return [];
    return await ctx.db.query("orders").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).order("desc").take(500);
  },
});

/** Creates an order from a chat the owner pasted. Prices come from the catalog, not the client. */
export const createFromChat = mutation({
  args: {
    customer: v.string(), phone: v.optional(v.string()), deliveryArea: v.optional(v.string()),
    items: v.array(v.object({ productId: v.id("products"), qty: v.number() })),
    notes: v.optional(v.string()), chat: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const shop = await requireShop(ctx);
    return (await insertOrder(ctx, shop, a))._id;
  },
});

export const setStatus = mutation({
  args: { id: v.id("orders"), status: statusV },
  handler: async (ctx, { id, status }) => {
    const shop = await requireShop(ctx);
    const o = await ctx.db.get(id);
    if (!o || o.shopId !== shop._id) throw new Error("Order not found");
    if (status === "cancelled" && o.status !== "cancelled" && o.kind !== "enquiry") await moveStock(ctx, o.items, 1);
    await ctx.db.patch(id, { status });
    await tellCustomer(ctx, { ...o, status }, shop);
  },
});

export const markPaid = mutation({
  args: { id: v.id("orders"), payment: paymentV },
  handler: async (ctx, { id, payment }) => {
    const shop = await requireShop(ctx);
    const o = await ctx.db.get(id);
    if (!o || o.shopId !== shop._id) throw new Error("Order not found");
    const dup = await ctx.db.query("payments").withIndex("by_shop_code", (q) => q.eq("shopId", shop._id).eq("code", payment.code)).unique();
    if (dup?.orderId && dup.orderId !== id) throw new Error("That M-Pesa code is already used on another order");
    await ctx.db.patch(id, { status: "paid", payment });
    await tellCustomer(ctx, { ...o, status: "paid", payment }, shop);
    if (dup) await ctx.db.patch(dup._id, { orderId: id });
    else await ctx.db.insert("payments", { shopId: shop._id, code: payment.code, amount: payment.amount, payer: payment.payer, phone: payment.phone, orderId: id });
  },
});

/**
 * Catalog checkout, open to anyone with the link. Validates prices and stock on the server,
 * records the order as "new", emails the owner (Resend) and returns the WhatsApp link.
 */
export const placeFromCatalog = mutation({
  args: {
    slug: v.string(), name: v.string(), area: v.optional(v.string()),
    items: v.array(v.object({ productId: v.id("products"), qty: v.number() })),
  },
  handler: async (ctx, a) => {
    const shop = await ctx.db.query("shops").withIndex("by_slug", (q) => q.eq("slug", a.slug)).unique();
    if (!shop) throw new Error("Shop not found");
    const name = a.name.trim().slice(0, 80);
    if (!name) throw new Error("Add your name");
    const items = [];
    for (const it of a.items.slice(0, 50)) {
      const p = await ctx.db.get(it.productId);
      if (!p || p.shopId !== shop._id || !p.active || p.stock <= 0) continue;
      const qty = Math.min(p.stock, Math.max(1, Math.min(99, Math.round(it.qty))));
      items.push({ productId: p._id as string, name: p.name, price: p.price, qty });
    }
    if (!items.length) throw new Error("Those items are sold out");
    const area = shop.deliveryAreas.find((x) => x.name === a.area);
    const seq = await nextSeq(ctx, shop._id);
    const code = `CD-${seq}`;
    const total = items.reduce((s, i) => s + i.price * i.qty, 0) + (area?.fee ?? 0);
    await ctx.db.insert("orders", {
      shopId: shop._id, seq, code, customer: name, items, deliveryArea: area?.name, deliveryFee: area?.fee ?? 0,
      total, status: "new", source: "storefront",
    });
    await moveStock(ctx, items, -1);
    if (shop.ownerEmail) {
      await ctx.scheduler.runAfter(0, internal.email.newOrder, {
        to: shop.ownerEmail, shopName: shop.name, code, customer: name, total, currency: shop.currency,
        items: items.map(({ name, qty }) => ({ name, qty })), area: area?.name,
      });
    }
    const text = storefrontMessage(shop as any, code, items, area?.name, area?.fee ?? 0, name);
    return { code, total, whatsapp: waLink(shop.whatsapp, text) };
  },
});

/** Used by the M-Pesa webhook (http.ts). */
export const recordWebhookPayment = internalMutation({
  args: {
    shopId: v.string(), code: v.string(), amount: v.number(), payer: v.optional(v.string()),
    phone: v.optional(v.string()), billRef: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const shopId = ctx.db.normalizeId("shops", a.shopId);
    const shop = shopId && (await ctx.db.get(shopId));
    if (!shop) return;
    if (await ctx.db.query("payments").withIndex("by_shop_code", (q) => q.eq("shopId", shop._id).eq("code", a.code)).unique()) return; // Daraja retries
    const open = [
      ...(await ctx.db.query("orders").withIndex("by_shop_status", (q) => q.eq("shopId", shop._id).eq("status", "new")).collect()),
      ...(await ctx.db.query("orders").withIndex("by_shop_status", (q) => q.eq("shopId", shop._id).eq("status", "awaiting_payment")).collect()),
    ];
    const ref = (a.billRef ?? "").trim().toUpperCase();
    const same = open.filter((o) => Math.abs(o.total - a.amount) < 0.5);
    const match =
      open.find((o) => ref && o.code.toUpperCase() === ref) ??
      same.find((o) => a.phone && o.phone === a.phone) ??
      (same.length === 1 ? same[0] : undefined);
    await ctx.db.insert("payments", { shopId: shop._id, code: a.code, amount: a.amount, payer: a.payer, phone: a.phone, billRef: ref || undefined, orderId: match?._id });
    if (match && match.total - a.amount < 0.5) {
      const payment = { code: a.code, amount: a.amount, payer: a.payer, phone: a.phone, at: new Date().toISOString() };
      await ctx.db.patch(match._id, { status: "paid", payment });
      await tellCustomer(ctx, { ...match, status: "paid", payment }, shop);
    }
  },
});

/**
 * When an order came from a chat, ChatDuka tells the customer as it moves along,
 * so the owner doesn't have to: payment received, on the way, delivered.
 */
async function tellCustomer(ctx: MutationCtx, o: Doc<"orders">, shop: Doc<"shops">) {
  if (!o.conversationId || o.kind === "enquiry") return;
  const order = { ...o, id: o._id, createdAt: "", updatedAt: "" } as any;
  const text =
    o.status === "paid" ? templates.paid(shop as any, order) :
    o.status === "out_for_delivery" ? templates.out(shop as any, order) :
    o.status === "delivered" ? templates.delivered(shop as any, order) : null;
  if (!text) return;
  await postBotMessage(ctx, o.conversationId, text);
}
