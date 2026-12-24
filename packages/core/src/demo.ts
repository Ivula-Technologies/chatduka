import type { ChatMessage, Conversation, Order, Product, Shop } from "./types";
import { newChatState, type ChatState } from "./agent";

export type DemoConversation = Conversation & { state: ChatState; messages: ChatMessage[] };

/** Sample shop so the app opens mid-use. Replace from Settings and Catalog. */
export function demoData(): { shop: Shop; products: Product[]; orders: Order[]; conversations: DemoConversation[] } {
  const shop: Shop = {
    id: "demo",
    slug: "demo",
    name: "Mama Njeri Bakes",
    whatsapp: "254700000000",
    mpesaType: "till",
    mpesaNumber: "123456",
    deliveryAreas: [
      { name: "Westlands", fee: 200 },
      { name: "Kilimani", fee: 250 },
      { name: "Ngong Road", fee: 300 },
      { name: "CBD", fee: 150 },
    ],
    currency: "KSh",
  };
  const P = (id: string, name: string, price: number, stock: number, aliases: string[] = []): Product => ({
    id, shopId: "demo", name, price, stock, aliases, active: true,
  });
  const products = [
    P("p1", "Black sesame cake", 1500, 4),
    P("p2", "Matcha cake", 1600, 0),
    P("p3", "Mango cake", 1400, 6),
    P("p4", "Chocolate cupcakes (box of 6)", 900, 12, ["cupcakes", "choc cupcakes"]),
    P("p5", "Banana bread", 650, 9),
    P("p6", "Carrot cake slice", 250, 20, ["carrot slice"]),
  ];
  const now = Date.now();
  const at = (minsAgo: number) => new Date(now - minsAgo * 60000).toISOString();
  const order = (
    id: string, code: string, customer: string, phone: string, items: [string, number][], area: string,
    status: Order["status"], mins: number,
  ): Order => {
    const its = items.map(([pid, qty]) => {
      const p = products.find((x) => x.id === pid)!;
      return { productId: pid, name: p.name, price: p.price, qty };
    });
    const fee = shop.deliveryAreas.find((a) => a.name === area)?.fee ?? 0;
    return {
      id, shopId: "demo", code, customer, phone, items: its, deliveryArea: area, deliveryFee: fee,
      total: its.reduce((s, i) => s + i.price * i.qty, 0) + fee, status, source: "chat",
      createdAt: at(mins), updatedAt: at(mins),
    };
  };
  const orders = [
    order("o1", "CD-1004", "Jane Wanjiru", "254712345678", [["p1", 1], ["p5", 1]], "Kilimani", "awaiting_payment", 25),
    order("o2", "CD-1003", "Brian Otieno", "254722111222", [["p4", 2]], "Westlands", "paid", 70),
    order("o3", "CD-1002", "Akinyi Odhiambo", "254733444555", [["p3", 1], ["p6", 4]], "Ngong Road", "out_for_delivery", 140),
    order("o4", "CD-1001", "Kevin Mwangi", "254711000999", [["p5", 2]], "CBD", "delivered", 300),
  ];
  orders[0].conversationId = "c1";
  const msg = (id: string, role: ChatMessage["role"], text: string, mins: number): ChatMessage => ({ id, role, text, at: at(mins) });
  const conversations: DemoConversation[] = [
    {
      id: "c2", channel: "whatsapp", contact: "254798765432", name: "Peter Kamau", autoReply: true, needsOwner: true,
      reason: "ChatDuka couldn't understand the customer", lastText: "Can you write a name on it and add a candle?", lastAt: at(4),
      state: { ...newChatState(), misses: 0 },
      messages: [
        msg("m6", "customer", "Do you make cakes for a 30th birthday?", 6),
        msg("m7", "bot", "Sorry, I didn't quite get that. Tell me the item and how many, like \"2 mango cakes\", or send \"menu\".", 6),
        msg("m8", "customer", "Can you write a name on it and add a candle?", 4),
        msg("m9", "bot", "No problem, I've let the team at Mama Njeri Bakes know. Someone will reply to you here shortly.", 4),
      ],
    },
    {
      id: "c1", channel: "whatsapp", contact: "254712345678", name: "Jane Wanjiru", autoReply: true, needsOwner: false,
      lastText: "Thank you! Your order CD-1004 is confirmed.", lastAt: at(25),
      state: { ...newChatState(), stage: "awaiting_payment", cart: [{ productId: "p1", qty: 1 }, { productId: "p5", qty: 1 }], area: "Kilimani", name: "Jane Wanjiru", orderCode: "CD-1004" },
      messages: [
        msg("m1", "customer", "Hi, one black sesame cake and a banana bread please", 27),
        msg("m2", "bot", "Got it:\n• 1 x Black sesame cake: KSh 1,500\n• 1 x Banana bread: KSh 650\nTotal: KSh 2,150\n\nWhere should we deliver? We deliver to Westlands (KSh 200), Kilimani (KSh 250), Ngong Road (KSh 300), CBD (KSh 150). Or you can pick up.", 27),
        msg("m3", "customer", "Kilimani", 26),
        msg("m4", "bot", "Here's your order:\n• 1 x Black sesame cake: KSh 1,500\n• 1 x Banana bread: KSh 650\n• Delivery (Kilimani): KSh 250\nTotal: KSh 2,400\n\nReply YES to confirm.", 26),
        msg("m5", "customer", "yes", 25),
        msg("m5b", "bot", "Thank you! Your order CD-1004 is confirmed.\nPlease pay KSh 2,400 via M-Pesa Buy Goods, Till 123456. Once you've paid, send the M-Pesa message here and I'll confirm it.", 25),
      ],
    },
  ];
  return { shop, products, orders, conversations };
}

/** Sample service business (a salon) for the services version: bookings and quotes instead of stock and delivery. */
export function demoServicesData(): { shop: Shop; products: Product[]; orders: Order[]; conversations: DemoConversation[] } {
  const shop: Shop = {
    id: "demo-services",
    slug: "demo-services",
    name: "Neema Hair & Beauty",
    whatsapp: "254700000001",
    mpesaType: "till",
    mpesaNumber: "654321",
    deliveryAreas: [],
    currency: "KSh",
    kind: "services",
    about: "We do hair, nails and bridal make-up in Kilimani, Monday to Saturday.",
  };
  const when = "Which day and time suit you?";
  const S = (id: string, name: string, price: number, extra: Partial<Product>): Product => ({
    id, shopId: shop.id, name, price, stock: 0, aliases: [], active: true, ...extra,
  });
  const products = [
    S("s1", "Box braids", 3500, {
      fromPrice: true, aliases: ["braids", "braiding", "knotless"],
      details: "Knotless box braids in any length. Hair extensions are included.",
      start: "Book a time and pay a KSh 500 deposit to hold it.",
      asks: ["Which length would you like: shoulder, mid-back or waist?", when],
    }),
    S("s2", "Haircut and blow-dry", 800, { aliases: ["haircut", "blow dry", "blowdry", "trim"], details: "Wash, cut and blow-dry, about an hour.", asks: [when] }),
    S("s3", "Manicure and pedicure", 1500, { aliases: ["manicure", "pedicure", "nails", "mani", "pedi"], details: "Gel polish on hands and feet.", asks: [when] }),
    S("s4", "Bridal hair and make-up", 15000, {
      fromPrice: true, quote: true, aliases: ["bridal", "wedding", "bride", "makeup", "make-up"],
      details: "Trial session, then hair and make-up on the day, at the salon or at your venue.",
      asks: ["When is the wedding, and where?", "How many people need hair or make-up?"],
    }),
  ];
  const now = Date.now();
  const at = (minsAgo: number) => new Date(now - minsAgo * 60000).toISOString();
  const msg = (id: string, role: ChatMessage["role"], text: string, mins: number): ChatMessage => ({ id, role, text, at: at(mins) });
  const orders: Order[] = [{
    id: "e1", shopId: shop.id, code: "CD-1001", customer: "Wanjiku", phone: "254711222333",
    items: [{ productId: "s4", name: "Bridal hair and make-up", price: 15000, qty: 1 }], deliveryFee: 0, total: 15000,
    status: "new", kind: "enquiry", source: "chat", conversationId: "c1",
    notes: "When is the wedding, and where? 14 February, Karen\nHow many people need hair or make-up? Me and 4 bridesmaids",
    createdAt: at(12), updatedAt: at(12),
  }];
  const conversations: DemoConversation[] = [{
    id: "c1", channel: "whatsapp", contact: "254711222333", name: "Wanjiku", autoReply: true, needsOwner: true,
    reason: "Quote needed: Bridal hair and make-up",
    suggestion: "Hi Wanjiku, thanks for the details. For Bridal hair and make-up, the cost would be KSh ___. Shall I send you the invoice?",
    lastText: "Thank you, Wanjiku! I've passed your details for Bridal hair and make-up to the Neema Hair & Beauty team. They'll send you a quote here.",
    lastAt: at(12),
    state: { ...newChatState(), name: "Wanjiku", stage: "awaiting_payment", orderCode: "CD-1001" },
    messages: [
      msg("n1", "customer", "Hi, do you do bridal make-up?", 15),
      msg("n2", "bot", "*Bridal hair and make-up*: from KSh 15,000\nTrial session, then hair and make-up on the day, at the salon or at your venue.\nWould you like a quote? Reply YES.", 15),
      msg("n3", "customer", "Yes please", 14),
      msg("n4", "bot", "When is the wedding, and where?", 14),
      msg("n5", "customer", "14 February, Karen", 13),
      msg("n6", "bot", "How many people need hair or make-up?", 13),
      msg("n7", "customer", "Me and 4 bridesmaids", 12),
      msg("n8", "bot", "Thank you, Wanjiku! I've passed your details for Bridal hair and make-up to the Neema Hair & Beauty team. They'll send you a quote here.", 12),
    ],
  }];
  return { shop, products, orders, conversations };
}
