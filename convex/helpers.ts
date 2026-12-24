import type { QueryCtx, MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";

/** The signed-in owner's shop, or null. */
export async function myShop(ctx: QueryCtx | MutationCtx): Promise<Doc<"shops"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db.query("shops").withIndex("by_owner", (q) => q.eq("ownerId", identity.subject)).unique();
}

export async function requireShop(ctx: QueryCtx | MutationCtx): Promise<Doc<"shops">> {
  const shop = await myShop(ctx);
  if (!shop) throw new Error("Sign in and set up your shop first");
  return shop;
}

/** Next order number for a shop, e.g. 1005 -> "CD-1005". */
export async function nextSeq(ctx: MutationCtx, shopId: Doc<"shops">["_id"]) {
  const last = await ctx.db.query("orders").withIndex("by_shop", (q) => q.eq("shopId", shopId)).order("desc").first();
  return Math.max(1000, last?.seq ?? 1000) + 1;
}

export async function moveStock(ctx: MutationCtx, items: { productId: string; qty: number }[], sign: 1 | -1) {
  for (const it of items) {
    const id = ctx.db.normalizeId("products", it.productId);
    const p = id && (await ctx.db.get(id));
    if (p) await ctx.db.patch(p._id, { stock: Math.max(0, p.stock + sign * it.qty) });
  }
}

/**
 * Creates an order with prices from the catalog (never from the client or a chat),
 * takes the items out of stock and returns the new order. Used by pasted chats and by ChatDuka's replies.
 */
export async function insertOrder(
  ctx: MutationCtx,
  shop: Doc<"shops">,
  a: {
    customer: string; phone?: string; deliveryArea?: string; notes?: string; chat?: string;
    items: { productId: string; qty: number }[]; conversationId?: Doc<"conversations">["_id"];
    /** A service booking or quote request: no stock, no delivery, and it starts as New. */
    kind?: "enquiry";
  },
) {
  const items = [];
  for (const it of a.items) {
    const id = ctx.db.normalizeId("products", it.productId);
    const p = id && (await ctx.db.get(id));
    if (!p || p.shopId !== shop._id || it.qty < 1) continue;
    items.push({ productId: p._id as string, name: p.name, price: p.price, qty: Math.round(it.qty) });
  }
  if (!items.length) throw new Error("Add at least one item");
  const area = shop.deliveryAreas.find((x) => x.name === a.deliveryArea);
  const seq = await nextSeq(ctx, shop._id);
  const doc = {
    shopId: shop._id, seq, code: `CD-${seq}`, customer: a.customer.trim() || "Customer", phone: a.phone || undefined,
    items, deliveryArea: area?.name, deliveryFee: area?.fee ?? 0,
    total: items.reduce((s, i) => s + i.price * i.qty, 0) + (area?.fee ?? 0),
    status: a.kind === "enquiry" ? ("new" as const) : ("awaiting_payment" as const), notes: a.notes, kind: a.kind, source: "chat" as const, chat: a.chat?.slice(0, 20000),
    conversationId: a.conversationId,
  };
  const id = await ctx.db.insert("orders", doc);
  if (shop.kind !== "services" && a.kind !== "enquiry") await moveStock(ctx, items, -1);
  return { _id: id, ...doc };
}

/** Saves a message from ChatDuka in a chat and sends it on the chat's channel. */
export async function postBotMessage(ctx: MutationCtx, conversationId: Doc<"conversations">["_id"], text: string, role: "bot" | "owner" = "bot") {
  const conv = await ctx.db.get(conversationId);
  if (!conv) return;
  const messageId = await ctx.db.insert("messages", { conversationId, shopId: conv.shopId, role, text });
  await ctx.db.patch(conversationId, { lastText: text, lastAt: Date.now() });
  if (conv.channel !== "web") await ctx.scheduler.runAfter(0, internal.channels.send, { messageId });
}
