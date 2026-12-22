"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Order, Product, Shop } from "./types";
import { demoData } from "./demo";

/**
 * One interface, two back ends:
 *  - Supabase when NEXT_PUBLIC_SUPABASE_URL / ANON_KEY are set (real accounts, many devices)
 *  - this browser's localStorage otherwise (instant demo, no setup)
 */
export interface ShopData {
  shop: Shop;
  products: Product[];
  orders: Order[];
}

export interface Store {
  mode: "supabase" | "local";
  load(): Promise<ShopData | null>;
  loadPublic(slug: string): Promise<{ shop: Shop; products: Product[] } | null>;
  saveShop(s: Shop): Promise<void>;
  saveProduct(p: Product): Promise<void>;
  deleteProduct(id: string): Promise<void>;
  saveOrder(o: Order): Promise<void>;
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
export function supabase() {
  if (!url || !key) return null;
  client ??= createClient(url, key);
  return client;
}

const LS = "chatduka:v1";

const local: Store = {
  mode: "local",
  async load() {
    try {
      const raw = localStorage.getItem(LS);
      if (raw) return JSON.parse(raw) as ShopData;
    } catch {}
    const seeded = demoData();
    write(seeded);
    return seeded;
  },
  async loadPublic() {
    const d = await local.load();
    return d && { shop: d.shop, products: d.products.filter((p) => p.active) };
  },
  async saveShop(s) { mutate((d) => { d.shop = s; }); },
  async saveProduct(p) { mutate((d) => { d.products = upsert(d.products, p); }); },
  async deleteProduct(id) { mutate((d) => { d.products = d.products.filter((p) => p.id !== id); }); },
  async saveOrder(o) { mutate((d) => { d.orders = upsert(d.orders, o); }); },
};

function write(d: ShopData) { try { localStorage.setItem(LS, JSON.stringify(d)); } catch {} }
function mutate(fn: (d: ShopData) => void) {
  const d = JSON.parse(localStorage.getItem(LS) || "null") as ShopData | null;
  if (!d) return;
  fn(d);
  write(d);
}
function upsert<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  return i < 0 ? [item, ...list] : list.map((x) => (x.id === item.id ? item : x));
}

// --- Supabase mapping (snake_case columns, see supabase/schema.sql) ---
const toShop = (r: any): Shop => ({
  id: r.id, slug: r.slug, name: r.name, whatsapp: r.whatsapp, mpesaType: r.mpesa_type,
  mpesaNumber: r.mpesa_number, mpesaAccount: r.mpesa_account ?? undefined,
  deliveryAreas: r.delivery_areas ?? [], currency: r.currency ?? "KSh",
});
const toProduct = (r: any): Product => ({
  id: r.id, shopId: r.shop_id, name: r.name, price: Number(r.price), stock: r.stock,
  aliases: r.aliases ?? [], active: r.active,
});
const toOrder = (r: any): Order => ({
  id: r.id, shopId: r.shop_id, code: r.code, customer: r.customer, phone: r.phone ?? undefined,
  items: r.items ?? [], deliveryArea: r.delivery_area ?? undefined, deliveryFee: Number(r.delivery_fee),
  total: Number(r.total), status: r.status, payment: r.payment ?? undefined, notes: r.notes ?? undefined,
  source: r.source, chat: r.chat ?? undefined, createdAt: r.created_at, updatedAt: r.updated_at,
});

const remote = (sb: SupabaseClient): Store => ({
  mode: "supabase",
  async load() {
    const { data: auth } = await sb.auth.getUser();
    if (!auth.user) return null;
    let { data: shop } = await sb.from("shops").select("*").eq("owner_id", auth.user.id).maybeSingle();
    if (!shop) {
      const slug = "shop-" + auth.user.id.slice(0, 6);
      ({ data: shop } = await sb.from("shops")
        .insert({ owner_id: auth.user.id, slug, name: "My shop", whatsapp: "", mpesa_type: "till", mpesa_number: "" })
        .select("*").single());
    }
    const [{ data: products }, { data: orders }] = await Promise.all([
      sb.from("products").select("*").eq("shop_id", shop.id).order("name"),
      sb.from("orders").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false }).limit(500),
    ]);
    return { shop: toShop(shop), products: (products ?? []).map(toProduct), orders: (orders ?? []).map(toOrder) };
  },
  async loadPublic(slug) {
    const { data: shop } = await sb.from("shops").select("*").eq("slug", slug).maybeSingle();
    if (!shop) return null;
    const { data: products } = await sb.from("products").select("*").eq("shop_id", shop.id).eq("active", true).order("name");
    return { shop: toShop(shop), products: (products ?? []).map(toProduct) };
  },
  async saveShop(s) {
    await sb.from("shops").update({
      slug: s.slug, name: s.name, whatsapp: s.whatsapp, mpesa_type: s.mpesaType, mpesa_number: s.mpesaNumber,
      mpesa_account: s.mpesaAccount ?? null, delivery_areas: s.deliveryAreas, currency: s.currency,
    }).eq("id", s.id).throwOnError();
  },
  async saveProduct(p) {
    await sb.from("products").upsert({
      id: p.id, shop_id: p.shopId, name: p.name, price: p.price, stock: p.stock, aliases: p.aliases ?? [], active: p.active,
    }).throwOnError();
  },
  async deleteProduct(id) { await sb.from("products").delete().eq("id", id).throwOnError(); },
  async saveOrder(o) {
    await sb.from("orders").upsert({
      id: o.id, shop_id: o.shopId, code: o.code, customer: o.customer, phone: o.phone ?? null, items: o.items,
      delivery_area: o.deliveryArea ?? null, delivery_fee: o.deliveryFee, total: o.total, status: o.status,
      payment: o.payment ?? null, notes: o.notes ?? null, source: o.source, chat: o.chat ?? null,
      created_at: o.createdAt, updated_at: o.updatedAt,
    }).throwOnError();
  },
});

export function getStore(): Store {
  const sb = supabase();
  return sb ? remote(sb) : local;
}

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);

export const newOrderCode = (orders: Order[]) => {
  const max = orders.reduce((m, o) => Math.max(m, parseInt(o.code.split("-")[1] || "0", 10) || 0), 1000);
  return `CD-${max + 1}`;
};
