import { v } from "convex/values";
import { action } from "./_generated/server";
import { api } from "./_generated/api";
import { parseChat, type ParsedOrder, type Product } from "@chatduka/core";

/**
 * Turns a pasted customer chat into a draft order.
 * With ANTHROPIC_API_KEY set in Convex, Claude reads it (Sheng, edits mid-chat);
 * otherwise, or if Claude fails, the offline rule reader does.
 */
export const read = action({
  args: { text: v.string() },
  handler: async (ctx, { text }): Promise<ParsedOrder & { engine: "claude" | "rules" }> => {
    const shop = await ctx.runQuery(api.shops.mine, {});
    if (!shop) throw new Error("Sign in first");
    const rows = await ctx.runQuery(api.products.list, {});
    const products: Product[] = rows.map((p) => ({ id: p._id, shopId: p.shopId, name: p.name, price: p.price, stock: p.stock, aliases: p.aliases, active: p.active }));
    const body = text.slice(0, 20000);
    const local = parseChat(body, products, shop.deliveryAreas, shop.name);
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { ...local, engine: "rules" };
    try {
      const catalog = products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, aliases: p.aliases }));
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
          max_tokens: 800,
          system:
            "You turn a customer's chat with a small shop into a draft order. The chat may mix English, Swahili and Sheng. " +
            "Use only product ids from the catalog. Apply changes the customer makes later in the chat. Ignore lines written by the shop. " +
            'Reply with JSON only: {"customer": string|null, "phone": string|null, "deliveryArea": string|null, "items": [{"productId": string, "qty": number}], "unmatched": string[], "notes": string|null}',
          messages: [{ role: "user", content: `Shop: ${shop.name}\nCatalog: ${JSON.stringify(catalog)}\nDelivery areas: ${JSON.stringify(shop.deliveryAreas.map((a) => a.name))}\n\nChat:\n${body}` }],
        }),
      });
      if (!res.ok) throw new Error(`Anthropic ${res.status}`);
      const j = JSON.parse(((await res.json()).content?.[0]?.text ?? "").replace(/^```(?:json)?|```$/g, "").trim());
      const ids = new Set(catalog.map((p) => p.id));
      const items = (j.items ?? []).filter((i: any) => ids.has(i.productId) && Number(i.qty) > 0)
        .map((i: any) => ({ productId: String(i.productId), qty: Math.min(999, Math.round(Number(i.qty))) }));
      if (!items.length) return { ...local, engine: "rules" };
      return {
        customer: j.customer ?? local.customer,
        phone: local.phone ?? (j.phone ? String(j.phone).replace(/\D/g, "") : undefined),
        deliveryArea: shop.deliveryAreas.find((a) => a.name.toLowerCase() === String(j.deliveryArea ?? "").toLowerCase())?.name ?? local.deliveryArea,
        items,
        unmatched: Array.isArray(j.unmatched) ? j.unmatched.slice(0, 5).map(String) : [],
        notes: j.notes ?? local.notes,
        engine: "claude",
      };
    } catch (e) {
      console.error("chat.read: Claude failed, using rules", e);
      return { ...local, engine: "rules" };
    }
  },
});
