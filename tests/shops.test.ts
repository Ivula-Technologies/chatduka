// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = (import.meta as any).glob("../convex/**/*.*s");
const payment = (code: string, amount = 100) => ({ code, amount, at: "2026-12-24T12:00:00.000Z" });

/** Two shops with one product and one order each. */
async function twoShops() {
  const t = convexTest(schema, modules);
  const open = async (subject: string) => {
    const as = t.withIdentity({ subject });
    const shopId = await as.mutation(api.shops.ensure, {});
    const productId = await as.mutation(api.products.upsert, { name: "Cake", price: 100, stock: 9, aliases: [], active: true });
    const orderId = await as.mutation(api.orders.createFromChat, { customer: subject, items: [{ productId, qty: 1 }] });
    return { as, shopId, productId, orderId, slug: (await as.query(api.shops.mine, {}))!.slug };
  };
  return { t, a: await open("user_aaaaaa"), b: await open("user_bbbbbb") };
}

beforeEach(() => { vi.stubEnv("MPESA_WEBHOOK_SECRET", "test-secret"); vi.stubEnv("CONVEX_SITE_URL", "https://x.convex.site"); });
afterEach(() => vi.unstubAllEnvs());

describe("shops are kept apart", () => {
  it("shows each owner only their own shop", async () => {
    const { t, a, b } = await twoShops();
    expect(a.shopId).not.toBe(b.shopId);
    expect((await a.as.query(api.products.list, {})).map((p) => p._id)).toEqual([a.productId]);
    expect((await a.as.query(api.orders.list, {})).map((o) => o._id)).toEqual([a.orderId]);
    expect(await t.query(api.orders.list, {})).toEqual([]);
    expect(await t.query(api.products.list, {})).toEqual([]);
  });

  it("refuses changes to another shop's products and orders", async () => {
    const { a, b } = await twoShops();
    await expect(a.as.mutation(api.products.upsert, { id: b.productId, name: "Mine", price: 1, stock: 1, aliases: [], active: true })).rejects.toThrow("Product not found");
    await a.as.mutation(api.products.remove, { id: b.productId });
    expect(await b.as.query(api.products.list, {})).toHaveLength(1);
    await expect(a.as.mutation(api.orders.setStatus, { id: b.orderId, status: "cancelled" })).rejects.toThrow("Order not found");
    await expect(a.as.mutation(api.orders.markPaid, { id: b.orderId, payment: payment("X1") })).rejects.toThrow("Order not found");
    await expect(a.as.mutation(api.orders.createFromChat, { customer: "x", items: [{ productId: b.productId, qty: 1 }] })).rejects.toThrow("Add at least one item");
  });

  it("keeps chats private, and refuses replies in another shop's chat", async () => {
    const { t, a, b } = await twoShops();
    const id = (await t.mutation(internal.agent.ingest, { shopId: b.shopId, channel: "web", contact: "c", text: "hi" }))!;
    expect(await a.as.query(api.inbox.list, {})).toEqual([]);
    expect(await a.as.query(api.inbox.messages, { id })).toEqual([]);
    await expect(a.as.mutation(api.inbox.ownerReply, { id, text: "hello" })).rejects.toThrow("Chat not found");
    await expect(a.as.mutation(api.inbox.setChatAutoReply, { id, on: false })).rejects.toThrow("Chat not found");
    await expect(a.as.mutation(api.inbox.handBack, { id })).rejects.toThrow("Chat not found");
    expect(await b.as.query(api.inbox.messages, { id })).toHaveLength(1);
  });

  it("does not let one shop take over another shop's M-Pesa payment", async () => {
    const { t, a, b } = await twoShops();
    await t.mutation(internal.orders.recordWebhookPayment, { shopId: b.shopId, code: "SAME1", amount: 55 });
    await a.as.mutation(api.orders.markPaid, { id: a.orderId, payment: payment("SAME1") });
    const rows = await t.run((ctx) => ctx.db.query("payments").collect());
    expect(rows.find((p) => p.shopId === b.shopId)?.orderId).toBeUndefined();
    expect(rows.find((p) => p.shopId === a.shopId)?.orderId).toBe(a.orderId);
  });

  it("still refuses the same M-Pesa code twice in one shop", async () => {
    const { a } = await twoShops();
    await a.as.mutation(api.orders.markPaid, { id: a.orderId, payment: payment("ONCE1") });
    const second = await a.as.mutation(api.orders.createFromChat, { customer: "x", items: [{ productId: a.productId, qty: 1 }] });
    await expect(a.as.mutation(api.orders.markPaid, { id: second, payment: payment("ONCE1") })).rejects.toThrow("already used");
  });

  it("accepts an M-Pesa confirmation only with that shop's own key", async () => {
    const { t, a, b } = await twoShops();
    const url = new URL(await t.action(internal.shops.mpesaUrl, { slug: a.slug }));
    const post = (query: string) => t.fetch("/mpesa/confirmation" + query, { method: "POST", body: JSON.stringify({ TransID: "PAY1", TransAmount: "100" }) });
    const key = url.searchParams.get("key");
    expect((await post(`?shop=${b.shopId}&key=${key}`)).status).toBe(401);
    expect((await post(`?shop=${b.shopId}&secret=test-secret`)).status).toBe(401);
    expect((await post(url.search)).status).toBe(200);
    expect((await a.as.query(api.orders.list, {}))[0].status).toBe("paid");
    expect((await b.as.query(api.orders.list, {}))[0].status).toBe("awaiting_payment");
  });

  it("gives accounts with the same ending different catalog links", async () => {
    const t = convexTest(schema, modules);
    const slugs = [];
    for (const subject of ["user_1ABCDEF", "user_2abcdef"]) {
      const as = t.withIdentity({ subject });
      await as.mutation(api.shops.ensure, {});
      slugs.push((await as.query(api.shops.mine, {}))!.slug);
    }
    expect(slugs).toEqual(["shop-abcdef", "shop-abcdef-2"]);
  });
});
