import { describe, expect, it } from "vitest";
import { parseChat, findPhone } from "../src/parser";
import { matchPayment, parseMpesaSms } from "../src/mpesa";
import { storefrontMessage, waLink } from "../src/messages";
import type { Order, Product, Shop } from "../src/types";

const P = (id: string, name: string, price: number, aliases?: string[]): Product => ({
  id, shopId: "s", name, price, stock: 10, aliases, active: true,
});
const products = [
  P("p1", "Black sesame cake", 1500),
  P("p2", "Matcha cake", 1600),
  P("p3", "Mango cake", 1400),
  P("p4", "Chocolate cupcakes (box of 6)", 900, ["cupcakes", "choc cupcakes"]),
  P("p5", "Banana bread", 650),
];
const areas = [{ name: "Westlands", fee: 200 }, { name: "Kilimani", fee: 250 }, { name: "Ngong Road", fee: 300 }];
const shop: Shop = {
  id: "s", slug: "s", name: "Mama Njeri Bakes", whatsapp: "254700000000", mpesaType: "till",
  mpesaNumber: "123456", deliveryAreas: areas, currency: "KSh",
};

describe("parseChat", () => {
  it("reads a plain customer message", () => {
    const r = parseChat(
      "Hi, still taking orders for tomorrow? I'd like 2 black sesame and one mango cake, deliver to Kilimani. My name is Jane, 0712 345 678",
      products, areas,
    );
    expect(r.items).toEqual(expect.arrayContaining([{ productId: "p1", qty: 2 }, { productId: "p3", qty: 1 }]));
    expect(r.items).toHaveLength(2);
    expect(r.deliveryArea).toBe("Kilimani");
    expect(r.customer).toBe("Jane");
    expect(r.phone).toBe("254712345678");
  });

  it("reads a WhatsApp export and ignores the shop's own lines", () => {
    const chat = `[22/12/2026, 09:01] Mama Njeri Bakes: Morning! Today: Matcha cake, Mango cake, Banana bread
[22/12/2026, 09:04] Brian Otieno: Nataka banana bread mbili na cupcakes x3
[22/12/2026, 09:05] Brian Otieno: Westlands please`;
    const r = parseChat(chat, products, areas, "Mama Njeri Bakes");
    expect(r.customer).toBe("Brian Otieno");
    expect(r.items).toEqual(expect.arrayContaining([{ productId: "p5", qty: 2 }, { productId: "p4", qty: 3 }]));
    expect(r.items.find((i) => i.productId === "p2")).toBeUndefined();
    expect(r.deliveryArea).toBe("Westlands");
  });

  it("round-trips the storefront message", () => {
    const msg = storefrontMessage(shop, "CD-4821", [
      { name: "Matcha cake", qty: 1, price: 1600 },
      { name: "Chocolate cupcakes (box of 6)", qty: 2, price: 900 },
    ], "Ngong Road", 300, "Akinyi");
    const r = parseChat(msg, products, areas, shop.name);
    expect(r.items).toEqual(expect.arrayContaining([{ productId: "p2", qty: 1 }, { productId: "p4", qty: 2 }]));
    expect(r.items).toHaveLength(2);
    expect(r.deliveryArea).toBe("Ngong Road");
    expect(r.customer).toBe("Akinyi");
    expect(r.notes).toContain("CD-4821");
  });

  it("finds Kenyan phone formats", () => {
    expect(findPhone("call +254 722 000 111")).toBe("254722000111");
    expect(findPhone("0110 222 333")).toBe("254110222333");
  });
});

describe("WhatsApp links", () => {
  const to = (phone?: string) => waLink(phone, "Hi").match(/wa\.me\/([^?]*)/)?.[1];

  it("opens the same chat however a Kenyan number is typed", () => {
    for (const typed of ["0712 345 678", "0712345678", "712345678", "+254 712 345 678", "254712345678", "0712-345-678"]) {
      expect(to(typed), typed).toBe("254712345678");
    }
    expect(to("0110 222 333")).toBe("254110222333");
  });

  it("leaves other countries' numbers and empty ones as they are", () => {
    expect(to("+256 772 123 456")).toBe("256772123456");
    expect(to("+1 (202) 555-0143")).toBe("12025550143");
    expect(to("+44 7123 456789")).toBe("447123456789");
    expect(to(undefined)).toBe("");
    expect(to("")).toBe("");
  });
});

describe("M-Pesa", () => {
  it("matches a payment to an order whose phone was typed the local way", () => {
    const pay = { code: "SLK4H7XQ2P", amount: 1500, phone: "254712345678", at: "" };
    const base = { shopId: "s", items: [], deliveryFee: 0, source: "chat" as const, createdAt: "", updatedAt: "", total: 1500, status: "awaiting_payment" as const };
    const orders: Order[] = [
      { ...base, id: "a", code: "CD-1", customer: "Brian", phone: "0799 000 111" },
      { ...base, id: "b", code: "CD-2", customer: "Customer", phone: "0712 345 678" },
    ];
    expect(matchPayment(pay, orders)[0].order.id).toBe("b");
  });

  it("reads a confirmation SMS and matches the order", () => {
    const p = parseMpesaSms("SLK4H7XQ2P Confirmed. Ksh2,650.00 received from JANE WANJIRU 0712345678 on 22/12/26 at 3:41 PM. New M-PESA balance is Ksh10,000.00.");
    expect(p).toMatchObject({ code: "SLK4H7XQ2P", amount: 2650, payer: "Jane Wanjiru", phone: "254712345678" });
    const base = { shopId: "s", items: [], deliveryFee: 0, source: "chat" as const, createdAt: "", updatedAt: "" };
    const orders: Order[] = [
      { ...base, id: "a", code: "CD-1", customer: "Brian", total: 2650, status: "awaiting_payment" },
      { ...base, id: "b", code: "CD-2", customer: "Jane", phone: "254712345678", total: 2650, status: "awaiting_payment" },
      { ...base, id: "c", code: "CD-3", customer: "Jane", total: 2650, status: "paid" },
    ];
    expect(matchPayment(p!, orders)[0].order.id).toBe("b");
  });
});
