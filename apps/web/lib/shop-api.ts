"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  demoData, parseChat,
  type Order, type OrderStatus, type ParsedOrder, type Payment, type Product, type Shop,
} from "@chatduka/core";

export interface DraftOrder {
  customer: string;
  phone?: string;
  deliveryArea?: string;
  items: { productId: string; qty: number }[];
  notes?: string;
  chat?: string;
}

export type ProductInput = Pick<Product, "name" | "price" | "stock" | "aliases" | "active">;

/** Everything the dashboard needs, whether data lives in Convex or in this browser. */
export interface ShopApi {
  mode: "live" | "demo";
  shop: Shop;
  products: Product[];
  orders: Order[];
  readChat(text: string): Promise<ParsedOrder & { engine: "claude" | "rules" }>;
  createOrder(d: DraftOrder): Promise<string>;
  setStatus(id: string, status: OrderStatus): Promise<void>;
  markPaid(id: string, payment: Payment): Promise<void>;
  saveProduct(p: ProductInput, id?: string): Promise<void>;
  deleteProduct(id: string): Promise<void>;
  saveShop(s: Shop): Promise<void>;
}

/* ---------------- Live: Convex + Clerk ---------------- */

export function useLiveShop(): ShopApi | null {
  const ensure = useMutation(api.shops.ensure);
  const shopDoc = useQuery(api.shops.mine);
  const productDocs = useQuery(api.products.list);
  const orderDocs = useQuery(api.orders.list);
  const read = useAction(api.chat.read);
  const create = useMutation(api.orders.createFromChat);
  const status = useMutation(api.orders.setStatus);
  const paid = useMutation(api.orders.markPaid);
  const upsert = useMutation(api.products.upsert);
  const remove = useMutation(api.products.remove);
  const update = useMutation(api.shops.update);

  useEffect(() => { if (shopDoc === null) void ensure({}); }, [shopDoc, ensure]);

  return useMemo(() => {
    if (!shopDoc || !productDocs || !orderDocs) return null;
    const shop: Shop = {
      id: shopDoc._id, slug: shopDoc.slug, name: shopDoc.name, whatsapp: shopDoc.whatsapp, mpesaType: shopDoc.mpesaType,
      mpesaNumber: shopDoc.mpesaNumber, mpesaAccount: shopDoc.mpesaAccount, deliveryAreas: shopDoc.deliveryAreas, currency: shopDoc.currency,
    };
    const products: Product[] = productDocs.map((p) => ({
      id: p._id, shopId: p.shopId, name: p.name, price: p.price, stock: p.stock, aliases: p.aliases, active: p.active,
    }));
    const orders: Order[] = orderDocs.map((o) => {
      const at = new Date(o._creationTime).toISOString();
      return {
        id: o._id, shopId: o.shopId, code: o.code, customer: o.customer, phone: o.phone, items: o.items,
        deliveryArea: o.deliveryArea, deliveryFee: o.deliveryFee, total: o.total, status: o.status, payment: o.payment,
        notes: o.notes, source: o.source, chat: o.chat, createdAt: at, updatedAt: o.payment?.at ?? at,
      };
    });
    return {
      mode: "live",
      shop, products, orders,
      readChat: (text) => read({ text }),
      createOrder: (d) => create({ ...d, items: d.items.map((i) => ({ productId: i.productId as Id<"products">, qty: i.qty })) }),
      setStatus: async (id, s) => { await status({ id: id as Id<"orders">, status: s }); },
      markPaid: async (id, payment) => { await paid({ id: id as Id<"orders">, payment }); },
      saveProduct: async (p, id) => { await upsert({ ...p, aliases: p.aliases ?? [], id: id as Id<"products"> | undefined }); },
      deleteProduct: async (id) => { await remove({ id: id as Id<"products"> }); },
      saveShop: async (s) => { await update({
        name: s.name, slug: s.slug, whatsapp: s.whatsapp, mpesaType: s.mpesaType, mpesaNumber: s.mpesaNumber,
        mpesaAccount: s.mpesaAccount, deliveryAreas: s.deliveryAreas, currency: s.currency,
      }); },
    } satisfies ShopApi;
  }, [shopDoc, productDocs, orderDocs, read, create, status, paid, upsert, remove, update]);
}

/* ---------------- Demo: this browser only ---------------- */

const LS = "chatduka:demo:v2";
type Data = { shop: Shop; products: Product[]; orders: Order[] };

function loadDemo(): Data {
  try { const raw = localStorage.getItem(LS); if (raw) return JSON.parse(raw); } catch {}
  return demoData();
}

export function useDemoShop(): ShopApi | null {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => setD(loadDemo()), []);
  const commit = useCallback((fn: (x: Data) => Data) => {
    setD((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      try { localStorage.setItem(LS, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  return useMemo(() => {
    if (!d) return null;
    const stock = (x: Data, items: { productId: string; qty: number }[], sign: 1 | -1) => ({
      ...x,
      products: x.products.map((p) => {
        const it = items.find((i) => i.productId === p.id);
        return it ? { ...p, stock: Math.max(0, p.stock + sign * it.qty) } : p;
      }),
    });
    return {
      mode: "demo",
      ...d,
      readChat: async (text) => ({ ...parseChat(text, d.products, d.shop.deliveryAreas, d.shop.name), engine: "rules" as const }),
      createOrder: async (draft) => {
        const items = draft.items.flatMap((i) => {
          const p = d.products.find((x) => x.id === i.productId);
          return p ? [{ productId: p.id, name: p.name, price: p.price, qty: i.qty }] : [];
        });
        const area = d.shop.deliveryAreas.find((a) => a.name === draft.deliveryArea);
        const seq = d.orders.reduce((m, o) => Math.max(m, parseInt(o.code.split("-")[1] || "0", 10) || 0), 1000) + 1;
        const now = new Date().toISOString();
        const id = crypto.randomUUID();
        const order: Order = {
          id, shopId: d.shop.id, code: `CD-${seq}`, customer: draft.customer || "Customer", phone: draft.phone, items,
          deliveryArea: area?.name, deliveryFee: area?.fee ?? 0, total: items.reduce((s, i) => s + i.price * i.qty, 0) + (area?.fee ?? 0),
          status: "awaiting_payment", notes: draft.notes, source: "chat", chat: draft.chat, createdAt: now, updatedAt: now,
        };
        commit((x) => stock({ ...x, orders: [order, ...x.orders] }, items, -1));
        return id;
      },
      setStatus: async (id, s) => commit((x) => {
        const o = x.orders.find((y) => y.id === id);
        if (!o) return x;
        const next = { ...x, orders: x.orders.map((y) => (y.id === id ? { ...y, status: s, updatedAt: new Date().toISOString() } : y)) };
        return s === "cancelled" && o.status !== "cancelled" ? stock(next, o.items, 1) : next;
      }),
      markPaid: async (id, payment) => commit((x) => ({
        ...x, orders: x.orders.map((y) => (y.id === id ? { ...y, status: "paid", payment, updatedAt: payment.at } : y)),
      })),
      saveProduct: async (p, id) => commit((x) => ({
        ...x,
        products: id
          ? x.products.map((y) => (y.id === id ? { ...y, ...p } : y))
          : [...x.products, { ...p, id: crypto.randomUUID(), shopId: x.shop.id }],
      })),
      deleteProduct: async (id) => commit((x) => ({ ...x, products: x.products.filter((p) => p.id !== id) })),
      saveShop: async (s) => commit((x) => ({ ...x, shop: s })),
    } satisfies ShopApi;
  }, [d, commit]);
}
