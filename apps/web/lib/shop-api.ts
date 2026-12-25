"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  demoData, demoServicesData, newChatState, parseChat, respond, templates, withOrderCode,
  type ChatMessage, type Conversation, type DemoConversation,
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

export type ProductInput = Pick<Product, "name" | "price" | "stock" | "aliases" | "active">
  & Partial<Pick<Product, "unit" | "fromPrice" | "quote" | "details" | "start" | "asks">>;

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
  /* Chats ChatDuka answers */
  conversations: Conversation[];
  useMessages(id: string | null): ChatMessage[] | undefined;
  /** Type as a customer (the test chat). Returns the chat's id. */
  sendAsCustomer(text: string): Promise<string | null>;
  setShopAutoReply(on: boolean): Promise<void>;
  setChatAutoReply(id: string, on: boolean): Promise<void>;
  ownerReply(id: string, text: string): Promise<void>;
  handBack(id: string): Promise<void>;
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
  const convDocs = useQuery(api.inbox.list);
  const simulate = useAction(api.agent.simulate);
  const shopAuto = useMutation(api.inbox.setShopAutoReply);
  const chatAuto = useMutation(api.inbox.setChatAutoReply);
  const reply = useMutation(api.inbox.ownerReply);
  const back = useMutation(api.inbox.handBack);

  useEffect(() => { if (shopDoc === null) void ensure({}); }, [shopDoc, ensure]);

  return useMemo(() => {
    if (!shopDoc || !productDocs || !orderDocs || !convDocs) return null;
    const shop: Shop = {
      id: shopDoc._id, slug: shopDoc.slug, name: shopDoc.name, whatsapp: shopDoc.whatsapp, mpesaType: shopDoc.mpesaType,
      mpesaNumber: shopDoc.mpesaNumber, mpesaAccount: shopDoc.mpesaAccount, deliveryAreas: shopDoc.deliveryAreas, currency: shopDoc.currency,
      autoReply: shopDoc.autoReply, waPhoneNumberId: shopDoc.waPhoneNumberId, kind: shopDoc.kind, about: shopDoc.about,
    };
    const conversations: Conversation[] = convDocs.map((c) => ({
      id: c._id, channel: c.channel, contact: c.contact, name: c.name, autoReply: c.autoReply, needsOwner: c.needsOwner,
      reason: c.reason, suggestion: c.suggestion, pausedUntil: c.pausedUntil, lastText: c.lastText, lastAt: new Date(c.lastAt).toISOString(),
    }));
    const products: Product[] = productDocs.map((p) => ({
      id: p._id, shopId: p.shopId, name: p.name, price: p.price, stock: p.stock, aliases: p.aliases, active: p.active,
      unit: p.unit, fromPrice: p.fromPrice, quote: p.quote, details: p.details, start: p.start, asks: p.asks,
    }));
    const orders: Order[] = orderDocs.map((o) => {
      const at = new Date(o._creationTime).toISOString();
      return {
        id: o._id, shopId: o.shopId, code: o.code, customer: o.customer, phone: o.phone, items: o.items,
        deliveryArea: o.deliveryArea, deliveryFee: o.deliveryFee, total: o.total, status: o.status, payment: o.payment,
        notes: o.notes, source: o.source, chat: o.chat, conversationId: o.conversationId, kind: o.kind, createdAt: at, updatedAt: o.payment?.at ?? at,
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
        mpesaAccount: s.mpesaAccount, deliveryAreas: s.deliveryAreas, currency: s.currency, waPhoneNumberId: s.waPhoneNumberId,
        kind: s.kind, about: s.about,
      }); },
      conversations,
      useMessages: useLiveMessages,
      sendAsCustomer: (text) => simulate({ text }),
      setShopAutoReply: async (on) => { await shopAuto({ on }); },
      setChatAutoReply: async (id, on) => { await chatAuto({ id: id as Id<"conversations">, on }); },
      ownerReply: async (id, text) => { await reply({ id: id as Id<"conversations">, text }); },
      handBack: async (id) => { await back({ id: id as Id<"conversations"> }); },
    } satisfies ShopApi;
  }, [shopDoc, productDocs, orderDocs, convDocs, read, create, status, paid, upsert, remove, update, simulate, shopAuto, chatAuto, reply, back]);
}

function useLiveMessages(id: string | null): ChatMessage[] | undefined {
  const docs = useQuery(api.inbox.messages, id ? { id: id as Id<"conversations"> } : "skip");
  return useMemo(() => docs?.map((m) => ({ id: m._id, role: m.role, text: m.text, at: new Date(m._creationTime).toISOString(), failed: m.failed })), [docs]);
}

/* ---------------- Demo: this browser only ---------------- */

/** The demo has two sample businesses: a bakery (shop) and a salon (services). */
export type DemoSample = "shop" | "services";
const LS_KEYS: Record<DemoSample, string> = { shop: "chatduka:demo:v3", services: "chatduka:demo-services:v1" };
type Data = { shop: Shop; products: Product[]; orders: Order[]; conversations: DemoConversation[] };

function loadDemo(sample: DemoSample): Data {
  try {
    const raw = localStorage.getItem(LS_KEYS[sample]);
    if (raw) { const d = JSON.parse(raw); if (Array.isArray(d.conversations)) return d; }
  } catch {}
  return sample === "services" ? demoServicesData() : demoData();
}

const now = () => new Date().toISOString();
const say = (c: DemoConversation, role: ChatMessage["role"], text: string): DemoConversation =>
  ({ ...c, messages: [...c.messages, { id: crypto.randomUUID(), role, text, at: now() }], lastText: text, lastAt: now() });

/** Runs ChatDuka's reply engine on one customer message, the same engine Convex runs. */
function demoTurn(x: Data, convId: string, text: string): Data {
  let c = x.conversations.find((y) => y.id === convId)!;
  c = say(c, "customer", text);
  const paused = c.pausedUntil && c.pausedUntil > Date.now();
  if (x.shop.autoReply === false || !c.autoReply || c.needsOwner || paused) {
    return { ...x, conversations: [c, ...x.conversations.filter((y) => y.id !== convId)] };
  }
  // The test chat's label ("You (test customer)") isn't the client's name, so ChatDuka asks for one.
  const r = respond({ shop: x.shop, products: x.products, state: c.state, text, contactName: c.channel === "web" ? undefined : c.name });
  let reply = r.reply;
  let state = r.state;
  let next: Data = x;
  for (const a of r.actions) {
    if (a.type === "create_order" && a.kind === "enquiry") {
      const items = a.items.flatMap((i) => {
        const p = next.products.find((y) => y.id === i.productId);
        return p ? [{ productId: p.id, name: p.name, price: p.price, qty: 1 }] : [];
      });
      const seq = next.orders.reduce((m, o) => Math.max(m, parseInt(o.code.split("-")[1] || "0", 10) || 0), 1000) + 1;
      const order: Order = {
        id: crypto.randomUUID(), shopId: next.shop.id, code: `CD-${seq}`, customer: a.customer, phone: a.phone, items,
        deliveryFee: 0, total: items.reduce((s, i) => s + i.price, 0), status: "new", kind: "enquiry",
        notes: [a.notes, "Taken by ChatDuka in the demo chat"].filter(Boolean).join("\n"), source: "chat", conversationId: convId,
        createdAt: now(), updatedAt: now(),
      };
      next = { ...next, orders: [order, ...next.orders] };
      state = { ...state, orderCode: order.code };
      reply = withOrderCode(reply, order.code);
    } else if (a.type === "create_order") {
      const items = a.items.flatMap((i) => {
        const p = next.products.find((y) => y.id === i.productId);
        return p ? [{ productId: p.id, name: p.name, price: p.price, qty: i.qty }] : [];
      });
      const area = next.shop.deliveryAreas.find((y) => y.name === a.area);
      const seq = next.orders.reduce((m, o) => Math.max(m, parseInt(o.code.split("-")[1] || "0", 10) || 0), 1000) + 1;
      const order: Order = {
        id: crypto.randomUUID(), shopId: next.shop.id, code: `CD-${seq}`, customer: a.customer, phone: a.phone, items,
        deliveryArea: area?.name, deliveryFee: area?.fee ?? 0, total: items.reduce((s, i) => s + i.price * i.qty, 0) + (area?.fee ?? 0),
        status: "awaiting_payment", notes: "Taken by ChatDuka in the demo chat", source: "chat", conversationId: convId,
        createdAt: now(), updatedAt: now(),
      };
      next = {
        ...next, orders: [order, ...next.orders],
        products: next.products.map((p) => { const it = items.find((i) => i.productId === p.id); return it ? { ...p, stock: Math.max(0, p.stock - it.qty) } : p; }),
      };
      state = { ...state, orderCode: order.code };
      reply = withOrderCode(reply, order.code);
    } else if (a.type === "handoff") {
      c = { ...c, needsOwner: true, reason: a.reason, suggestion: a.suggestion };
    } else if (a.type === "payment_claimed" && a.orderCode) {
      next = { ...next, orders: next.orders.map((o) => o.code === a.orderCode && o.status !== "paid"
        ? { ...o, notes: [o.notes, `Customer sent M-Pesa ${a.code} for KSh ${a.amount}. Check it before marking paid.`].filter(Boolean).join("\n") } : o) };
    }
  }
  c = say({ ...c, state }, "bot", reply);
  return { ...next, conversations: [c, ...next.conversations.filter((y) => y.id !== convId)] };
}

function tellDemoCustomer(x: Data, o: Order): Data {
  if (!o.conversationId || o.kind === "enquiry") return x;
  const text = o.status === "paid" ? templates.paid(x.shop, o) : o.status === "out_for_delivery" ? templates.out(x.shop, o) : o.status === "delivered" ? templates.delivered(x.shop, o) : null;
  if (!text) return x;
  return { ...x, conversations: x.conversations.map((c) => (c.id === o.conversationId ? say(c, "bot", text) : c)) };
}

export function useDemoShop(sample: DemoSample = "shop"): ShopApi | null {
  const [d, setD] = useState<Data | null>(null);
  const LS = LS_KEYS[sample];
  useEffect(() => {
    setD(loadDemo(sample));
    // The demo chat page and the shop owner's screen share this browser's data; keep both tabs in step.
    const sync = (e: StorageEvent) => { if (e.key === LS) setD(loadDemo(sample)); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [sample, LS]);
  const commit = useCallback((fn: (x: Data) => Data) => {
    setD((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      try { localStorage.setItem(LS, JSON.stringify(next)); } catch {}
      return next;
    });
  }, [LS]);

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
        const next = { ...x, orders: x.orders.map((y) => (y.id === id ? { ...y, status: s, updatedAt: now() } : y)) };
        return tellDemoCustomer(s === "cancelled" && o.status !== "cancelled" && o.kind !== "enquiry" ? stock(next, o.items, 1) : next, { ...o, status: s });
      }),
      markPaid: async (id, payment) => commit((x) => {
        const o = x.orders.find((y) => y.id === id);
        const next: Data = { ...x, orders: x.orders.map((y) => (y.id === id ? { ...y, status: "paid", payment, updatedAt: payment.at } : y)) };
        return o ? tellDemoCustomer(next, { ...o, status: "paid", payment }) : next;
      }),
      saveProduct: async (p, id) => commit((x) => ({
        ...x,
        products: id
          ? x.products.map((y) => (y.id === id ? { ...y, ...p } : y))
          : [...x.products, { ...p, id: crypto.randomUUID(), shopId: x.shop.id }],
      })),
      deleteProduct: async (id) => commit((x) => ({ ...x, products: x.products.filter((p) => p.id !== id) })),
      saveShop: async (s) => commit((x) => ({ ...x, shop: s })),
      conversations: d.conversations.map(({ state: _s, messages: _m, ...c }) => c),
      useMessages: (id) => (id ? d.conversations.find((c) => c.id === id)?.messages : undefined),
      sendAsCustomer: async (text) => {
        const id = "try";
        commit((x) => {
          const has = x.conversations.some((c) => c.id === id);
          const base: Data = has ? x : { ...x, conversations: [{ id, channel: "web", contact: "you", name: "You (test customer)", autoReply: true, needsOwner: false, lastText: "", lastAt: now(), state: newChatState(), messages: [] }, ...x.conversations] };
          return demoTurn(base, id, text);
        });
        return id;
      },
      setShopAutoReply: async (on) => commit((x) => ({ ...x, shop: { ...x.shop, autoReply: on } })),
      setChatAutoReply: async (id, on) => commit((x) => ({ ...x, conversations: x.conversations.map((c) => c.id === id
        ? { ...c, autoReply: on, ...(on ? { needsOwner: false, reason: undefined, suggestion: undefined, pausedUntil: undefined } : {}) } : c) })),
      ownerReply: async (id, text) => commit((x) => ({ ...x, conversations: x.conversations.map((c) => c.id === id
        ? { ...say(c, "owner", text), needsOwner: false, reason: undefined, suggestion: undefined, autoReply: false } : c) })),
      handBack: async (id) => commit((x) => ({ ...x, conversations: x.conversations.map((c) => c.id === id
        ? { ...c, needsOwner: false, reason: undefined, suggestion: undefined, autoReply: true, pausedUntil: undefined, state: { ...c.state, misses: 0 } } : c) })),
    } satisfies ShopApi;
  }, [d, commit]);
}

/** Starts the demo shop again from the sample data. */
export function resetDemo(sample: DemoSample = "shop") {
  try { localStorage.removeItem(LS_KEYS[sample]); } catch {}
}
