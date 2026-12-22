import { NextResponse } from "next/server";
import { admin } from "@/lib/server/admin";
import { storefrontMessage, waLink } from "@/lib/messages";
import { emailNewOrder } from "@/lib/server/email";

/**
 * Storefront checkout. POST { slug, items:[{productId, qty}], area, name, phone }
 * Prices and stock come from the database, never from the browser.
 * Records the order as "new" and returns the WhatsApp link that opens the chat
 * with the order already typed, so the customer still talks to the shop.
 */
export async function POST(req: Request) {
  const sb = admin();
  if (!sb) return NextResponse.json({ error: "Storefront checkout needs Supabase env vars" }, { status: 501 });

  const body = await req.json().catch(() => null);
  const { slug, items, area, name, phone } = body ?? {};
  if (!slug || !Array.isArray(items) || !items.length || typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "slug, items and name are required" }, { status: 400 });
  }

  const { data: shop } = await sb.from("shops").select("*").eq("slug", slug).maybeSingle();
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

  const ids = items.map((i: any) => String(i.productId));
  const { data: products } = await sb.from("products").select("*").eq("shop_id", shop.id).in("id", ids).eq("active", true);
  const lines = items
    .map((i: any) => {
      const p = products?.find((x) => x.id === i.productId);
      const qty = Math.max(1, Math.min(99, Math.round(Number(i.qty) || 0)));
      return p && p.stock > 0 ? { productId: p.id, name: p.name, price: Number(p.price), qty: Math.min(qty, p.stock) } : null;
    })
    .filter(Boolean) as { productId: string; name: string; price: number; qty: number }[];
  if (!lines.length) return NextResponse.json({ error: "Those items are sold out" }, { status: 409 });

  const areaRow = (shop.delivery_areas ?? []).find((a: any) => a.name === area);
  const fee = areaRow ? Number(areaRow.fee) : 0;
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0) + fee;

  const { count } = await sb.from("orders").select("id", { count: "exact", head: true }).eq("shop_id", shop.id);
  const code = `CD-${1001 + (count ?? 0)}`;

  const { error } = await sb.from("orders").insert({
    shop_id: shop.id, code, customer: name.trim().slice(0, 80), phone: typeof phone === "string" ? phone.slice(0, 20) : null,
    items: lines, delivery_area: areaRow?.name ?? null, delivery_fee: fee, total, status: "new", source: "storefront",
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  for (const l of lines) {
    const p = products!.find((x) => x.id === l.productId)!;
    await sb.from("products").update({ stock: p.stock - l.qty }).eq("id", p.id);
  }

  const { data: owner } = await sb.auth.admin.getUserById(shop.owner_id);
  await emailNewOrder(owner?.user?.email, {
    shopName: shop.name, code, customer: name.trim(), total, currency: shop.currency, items: lines, area: areaRow?.name,
    dashboardUrl: process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard` : undefined,
  });

  const shopForMsg = { name: shop.name, currency: shop.currency } as any;
  const text = storefrontMessage(shopForMsg, code, lines, areaRow?.name, fee, name.trim());
  return NextResponse.json({ code, total, whatsapp: waLink(shop.whatsapp, text) });
}
