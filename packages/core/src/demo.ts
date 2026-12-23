import type { Order, Product, Shop } from "./types";

/** Sample shop so the app opens mid-use. Replace from Settings and Catalog. */
export function demoData(): { shop: Shop; products: Product[]; orders: Order[] } {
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
  return { shop, products, orders };
}
