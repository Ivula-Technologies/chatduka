import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { myShop, postBotMessage, requireShop } from "./helpers";

/** The owner's chats, newest first. Chats that need the owner come back flagged. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const shop = await myShop(ctx);
    if (!shop) return [];
    return await ctx.db.query("conversations").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).order("desc").take(100);
  },
});

export const messages = query({
  args: { id: v.id("conversations") },
  handler: async (ctx, { id }) => {
    const shop = await myShop(ctx);
    const conv = await ctx.db.get(id);
    if (!shop || !conv || conv.shopId !== shop._id) return [];
    return await ctx.db.query("messages").withIndex("by_conversation", (q) => q.eq("conversationId", id)).order("asc").take(300);
  },
});

/** The one switch for the whole shop. */
export const setShopAutoReply = mutation({
  args: { on: v.boolean() },
  handler: async (ctx, { on }) => {
    const shop = await requireShop(ctx);
    await ctx.db.patch(shop._id, { autoReply: on });
  },
});

async function ownChat(ctx: Parameters<typeof requireShop>[0], id: any) {
  const shop = await requireShop(ctx);
  const conv = await ctx.db.get(id);
  if (!conv || (conv as any).shopId !== shop._id) throw new Error("Chat not found");
  return conv as any;
}

export const setChatAutoReply = mutation({
  args: { id: v.id("conversations"), on: v.boolean() },
  handler: async (ctx, { id, on }) => {
    await ownChat(ctx, id);
    await ctx.db.patch(id, { autoReply: on, ...(on ? { needsOwner: false, reason: undefined, suggestion: undefined, pausedUntil: undefined } : {}) });
  },
});

/** The owner answers in ChatDuka. ChatDuka keeps quiet in this chat until the owner hands it back. */
export const ownerReply = mutation({
  args: { id: v.id("conversations"), text: v.string() },
  handler: async (ctx, { id, text }) => {
    await ownChat(ctx, id);
    if (!text.trim()) return;
    await postBotMessage(ctx, id, text.trim().slice(0, 4096), "owner");
    await ctx.db.patch(id, { needsOwner: false, reason: undefined, suggestion: undefined, autoReply: false });
  },
});

/** "Let ChatDuka carry on": clears the flag and turns replies back on for this chat. */
export const handBack = mutation({
  args: { id: v.id("conversations") },
  handler: async (ctx, { id }) => {
    const conv = await ownChat(ctx, id);
    await ctx.db.patch(id, { needsOwner: false, reason: undefined, suggestion: undefined, autoReply: true, pausedUntil: undefined, state: { ...conv.state, misses: 0 } });
  },
});
