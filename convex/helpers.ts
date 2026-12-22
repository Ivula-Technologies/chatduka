import type { QueryCtx, MutationCtx } from "./_generated/server";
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
