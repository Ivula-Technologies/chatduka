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

export const channelV = v.union(v.literal("whatsapp"), v.literal("instagram"), v.literal("web"));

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
    // Automatic replies. Missing means on.
    autoReply: v.optional(v.boolean()),
    // WhatsApp Business Platform "Phone number ID" (not a secret) that routes incoming messages to this shop.
    waPhoneNumberId: v.optional(v.string()),
    // "services" takes bookings and enquiries instead of orders with stock and delivery. Missing means shop.
    kind: v.optional(v.union(v.literal("shop"), v.literal("services"))),
    about: v.optional(v.string()),
  }).index("by_owner", ["ownerId"]).index("by_slug", ["slug"]).index("by_wa_phone", ["waPhoneNumberId"]),

  products: defineTable({
    shopId: v.id("shops"),
    name: v.string(),
    price: v.number(),
    stock: v.number(),
    aliases: v.array(v.string()),
    active: v.boolean(),
    // Services only (see Product in @chatduka/core).
    unit: v.optional(v.string()),
    fromPrice: v.optional(v.boolean()),
    quote: v.optional(v.boolean()),
    details: v.optional(v.string()),
    start: v.optional(v.string()),
    asks: v.optional(v.array(v.string())),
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
    conversationId: v.optional(v.id("conversations")),
    kind: v.optional(v.union(v.literal("order"), v.literal("enquiry"))),
    seq: v.number(),
  }).index("by_shop", ["shopId"]).index("by_shop_status", ["shopId", "status"]).index("by_shop_code", ["shopId", "code"]),

  // One chat with one customer on one channel. ChatDuka answers unless the owner has stepped in.
  conversations: defineTable({
    shopId: v.id("shops"),
    channel: channelV,
    contact: v.string(), // WhatsApp number, Instagram user id, or a test id
    name: v.optional(v.string()),
    state: v.any(), // ChatState from @chatduka/core
    autoReply: v.boolean(), // the owner's switch for this chat
    needsOwner: v.boolean(), // ChatDuka handed over and is waiting
    reason: v.optional(v.string()),
    suggestion: v.optional(v.string()), // a reply drafted for the owner to check and send
    pausedUntil: v.optional(v.number()), // owner replied from their phone: ChatDuka waits
    lastText: v.string(),
    lastAt: v.number(),
  }).index("by_shop", ["shopId", "lastAt"]).index("by_contact", ["shopId", "channel", "contact"]),

  messages: defineTable({
    conversationId: v.id("conversations"),
    shopId: v.id("shops"),
    role: v.union(v.literal("customer"), v.literal("bot"), v.literal("owner")),
    text: v.string(),
    externalId: v.optional(v.string()),
    failed: v.optional(v.boolean()),
  }).index("by_conversation", ["conversationId"]).index("by_external", ["externalId"]),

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
