import { NextResponse } from "next/server";
import { parseChat } from "@/lib/parser";
import type { DeliveryArea, ParsedOrder, Product } from "@/lib/types";

/**
 * POST { text, products, areas, shopName } -> ParsedOrder
 * Uses Claude when ANTHROPIC_API_KEY is set (handles slang, Sheng, voice-note
 * transcripts, edits mid-chat); always falls back to the offline rule reader.
 */
export async function POST(req: Request) {
  const { text, products, areas, shopName } = (await req.json()) as {
    text: string; products: Product[]; areas: DeliveryArea[]; shopName?: string;
  };
  if (typeof text !== "string" || !Array.isArray(products)) {
    return NextResponse.json({ error: "text and products are required" }, { status: 400 });
  }
  const local = parseChat(text.slice(0, 20000), products, areas ?? [], shopName);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ ...local, engine: "rules" });

  try {
    const ai = await askClaude(key, text.slice(0, 20000), products, areas ?? [], shopName);
    return NextResponse.json({ ...ai, phone: ai.phone ?? local.phone, engine: "claude" });
  } catch (e) {
    console.error("parse: Claude failed, using rules", e);
    return NextResponse.json({ ...local, engine: "rules" });
  }
}

async function askClaude(
  key: string, text: string, products: Product[], areas: DeliveryArea[], shopName?: string,
): Promise<ParsedOrder> {
  const catalog = products.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, price: p.price, aliases: p.aliases }));
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
      max_tokens: 800,
      system:
        "You turn a customer's chat with a small shop into a draft order. The chat may mix English, Swahili and Sheng. " +
        "Only use product ids from the catalog. Apply changes the customer makes later in the chat (e.g. 'make it two', 'remove the mango'). " +
        "Ignore lines written by the shop itself. Reply with JSON only, no prose: " +
        '{"customer": string|null, "phone": string|null, "deliveryArea": string|null, "items": [{"productId": string, "qty": number}], "unmatched": string[], "notes": string|null}',
      messages: [{
        role: "user",
        content: `Shop: ${shopName ?? "unknown"}\nCatalog: ${JSON.stringify(catalog)}\nDelivery areas: ${JSON.stringify(areas.map((a) => a.name))}\n\nChat:\n${text}`,
      }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}`);
  const body = await res.json();
  const raw = (body.content?.[0]?.text ?? "").replace(/^```(?:json)?|```$/g, "").trim();
  const j = JSON.parse(raw);
  const ids = new Set(catalog.map((p) => p.id));
  return {
    customer: j.customer ?? undefined,
    phone: j.phone ?? undefined,
    deliveryArea: areas.find((a) => a.name.toLowerCase() === String(j.deliveryArea ?? "").toLowerCase())?.name,
    items: (j.items ?? [])
      .filter((i: any) => ids.has(i.productId) && Number(i.qty) > 0)
      .map((i: any) => ({ productId: i.productId, qty: Math.min(999, Math.round(Number(i.qty))) })),
    unmatched: Array.isArray(j.unmatched) ? j.unmatched.slice(0, 5).map(String) : [],
    notes: j.notes ?? undefined,
  };
}
