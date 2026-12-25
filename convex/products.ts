import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { myShop, requireShop } from "./helpers";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const shop = await myShop(ctx);
    if (!shop) return [];
    const all = await ctx.db.query("products").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect();
    return all.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const upsert = mutation({
  args: {
    id: v.optional(v.id("products")),
    name: v.string(), price: v.number(), stock: v.number(), aliases: v.array(v.string()), active: v.boolean(),
    unit: v.optional(v.string()), fromPrice: v.optional(v.boolean()), quote: v.optional(v.boolean()),
    details: v.optional(v.string()), start: v.optional(v.string()), asks: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { id, ...fields }) => {
    const shop = await requireShop(ctx);
    const clean = {
      ...fields, name: fields.name.trim(), price: Math.max(0, fields.price), stock: Math.max(0, Math.round(fields.stock)),
      asks: fields.asks?.map((q) => q.trim().slice(0, 200)).filter(Boolean).slice(0, 6),
      details: fields.details?.slice(0, 500), start: fields.start?.slice(0, 300), unit: fields.unit?.slice(0, 40),
    };
    if (id) {
      const p = await ctx.db.get(id);
      if (!p || p.shopId !== shop._id) throw new Error("Product not found");
      await ctx.db.patch(id, clean);
      return id;
    }
    return await ctx.db.insert("products", { shopId: shop._id, ...clean });
  },
});

export const remove = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const shop = await requireShop(ctx);
    const p = await ctx.db.get(id);
    if (p && p.shopId === shop._id) await ctx.db.delete(id);
  },
});
