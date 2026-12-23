import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const statusV = v.union(
  v.literal("new"), v.literal("awaiting_payment"), v.literal("paid"),
  v.literal("out_for_delivery"), v.literal("delivered"), v.literal("cancelled"),
);
export const itemV = v.object({ productId: v.string(), name: v.string(), price: v.number(), qty: v.number() });
export const paymentV = v.object({
  code: v.string(), amount: v.number(), payer: v.optional(v.string()), phone: v.optional(v.string()), at: v.string(),
});
export const areaV = v.object({ name: v.string(), fee: v.number() });

export default defineSchema({
  shops: defineTable({
    ownerId: v.string(), // Clerk user id (identity.subject)
    ownerEmail: v.optional(v.string()),
    slug: v.string(),
    name: v.string(),
    whatsapp: v.string(),
    mpesaType: v.union(v.literal("till"), v.literal("paybill")),
    mpesaNumber: v.string(),
    mpesaAccount: v.optional(v.string()),
    deliveryAreas: v.array(areaV),
    currency: v.string(),
  }).index("by_owner", ["ownerId"]).index("by_slug", ["slug"]),

  products: defineTable({
    shopId: v.id("shops"),
    name: v.string(),
    price: v.number(),
    stock: v.number(),
    aliases: v.array(v.string()),
    active: v.boolean(),
  }).index("by_shop", ["shopId"]),

  orders: defineTable({
    shopId: v.id("shops"),
    code: v.string(),
    customer: v.string(),
    phone: v.optional(v.string()),
    items: v.array(itemV),
    deliveryArea: v.optional(v.string()),
    deliveryFee: v.number(),
    total: v.number(),
    status: statusV,
    payment: v.optional(paymentV),
    notes: v.optional(v.string()),
    source: v.union(v.literal("chat"), v.literal("storefront"), v.literal("manual")),
    chat: v.optional(v.string()),
    seq: v.number(),
  }).index("by_shop", ["shopId"]).index("by_shop_status", ["shopId", "status"]).index("by_shop_code", ["shopId", "code"]),

  // Every M-Pesa payment the Daraja webhook receives, matched or not.
  payments: defineTable({
    shopId: v.id("shops"),
    code: v.string(),
    amount: v.number(),
    payer: v.optional(v.string()),
    phone: v.optional(v.string()),
    billRef: v.optional(v.string()),
    orderId: v.optional(v.id("orders")),
  }).index("by_code", ["code"]).index("by_shop", ["shopId"]),
});
