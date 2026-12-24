import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { areaV } from "./schema";
import { myShop, requireShop } from "./helpers";

export const mine = query({ args: {}, handler: (ctx) => myShop(ctx) });

/** Creates the owner's shop on first sign-in. Safe to call repeatedly. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const existing = await myShop(ctx);
    if (existing) return existing._id;
    return await ctx.db.insert("shops", {
      ownerId: identity.subject,
      ownerEmail: identity.email,
      slug: "shop-" + identity.subject.slice(-6).toLowerCase(),
      name: "My shop",
      whatsapp: "",
      mpesaType: "till",
      mpesaNumber: "",
      deliveryAreas: [],
      currency: "KSh",
    });
  },
});

export const update = mutation({
  args: {
    name: v.string(), slug: v.string(), whatsapp: v.string(),
    mpesaType: v.union(v.literal("till"), v.literal("paybill")), mpesaNumber: v.string(),
    mpesaAccount: v.optional(v.string()), deliveryAreas: v.array(areaV), currency: v.optional(v.string()),
    waPhoneNumberId: v.optional(v.string()),
    kind: v.optional(v.union(v.literal("shop"), v.literal("services"))), about: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const shop = await requireShop(ctx);
    const slug = args.slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || shop.slug;
    const taken = await ctx.db.query("shops").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();
    if (taken && taken._id !== shop._id) throw new Error("That catalog link name is taken");
    const wa = args.waPhoneNumberId?.replace(/\D/g, "") || undefined;
    if (wa) {
      const other = await ctx.db.query("shops").withIndex("by_wa_phone", (q) => q.eq("waPhoneNumberId", wa)).first();
      if (other && other._id !== shop._id) throw new Error("That WhatsApp number is connected to another shop");
    }
    await ctx.db.patch(shop._id, { ...args, about: args.about?.slice(0, 300), waPhoneNumberId: wa, slug, currency: args.currency ?? shop.currency });
  },
});

/** Public catalog: shop profile and listed products. No private fields. */
export const catalog = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const shop = await ctx.db.query("shops").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();
    if (!shop) return null;
    const products = (await ctx.db.query("products").withIndex("by_shop", (q) => q.eq("shopId", shop._id)).collect())
      .filter((p) => p.active)
      .map(({ _id, name, price, stock }) => ({ _id, name, price, stock }));
    const { name, whatsapp, deliveryAreas, currency, mpesaType, mpesaNumber } = shop;
    return { shop: { slug, name, whatsapp, deliveryAreas, currency, mpesaType, mpesaNumber }, products };
  },
});
