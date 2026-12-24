import { describe, expect, it } from "vitest";
import { newChatState, respond, withOrderCode, type ChatState } from "../src/agent";
import { demoData } from "../src/demo";

const { shop, products } = demoData();

function chat(lines: string[], start: ChatState = newChatState()) {
  let state = start;
  const out: ReturnType<typeof respond>[] = [];
  for (const text of lines) {
    const r = respond({ shop, products, state, text, contactName: "Jane", contactPhone: "254712345678" });
    if (r.actions.some((a) => a.type === "create_order")) r.state.orderCode = "CD-2001";
    state = r.state;
    out.push(r);
  }
  return out;
}

describe("respond", () => {
  it("takes an order in English from greeting to payment", () => {
    const [hi, order, area, yes] = chat(["Hi", "I'd like 2 black sesame cakes", "Kilimani please", "yes"]);
    expect(hi.reply).toMatch(/welcome to Mama Njeri Bakes/);
    expect(order.reply).toMatch(/2 x Black sesame cake/);
    expect(order.reply).toMatch(/Where should we deliver/);
    expect(area.reply).toMatch(/Total: KSh 3,250/);
    expect(area.reply).toMatch(/Reply YES/);
    const create = yes.actions.find((a) => a.type === "create_order");
    expect(create).toMatchObject({ customer: "Jane", phone: "254712345678", area: "Kilimani", items: [{ productId: "p1", qty: 2 }] });
    expect(withOrderCode(yes.reply, "CD-2001")).toMatch(/CD-2001.*\n.*Till 123456/);
  });

  it("answers in Swahili", () => {
    const [hi, order, yes] = chat(["Habari", "Nataka banana bread mbili, niletee Westlands", "ndiyo"]);
    expect(hi.reply).toMatch(/Karibu/);
    expect(order.reply).toMatch(/2 x Banana bread/);
    expect(order.reply).toMatch(/Jibu NDIYO/);
    expect(yes.actions[0]).toMatchObject({ type: "create_order", area: "Westlands" });
    expect(yes.reply).toMatch(/Lipa KSh 1,500/);
  });

  it("says when something is sold out and offers what's in stock", () => {
    const [r] = chat(["I want a matcha cake"]);
    expect(r.reply).toMatch(/Matcha cake is sold out/);
    expect(r.state.cart).toHaveLength(0);
  });

  it("caps an order at the stock left", () => {
    const [r] = chat(["send me 10 black sesame cakes to CBD"]);
    expect(r.reply).toMatch(/only have 4/);
    expect(r.state.cart).toEqual([{ productId: "p1", qty: 4 }]);
  });

  it("answers a price question without adding to the order", () => {
    const [r] = chat(["how much is the mango cake?"]);
    expect(r.reply).toMatch(/Mango cake: KSh 1,400/);
    expect(r.state.cart).toHaveLength(0);
  });

  it("sends the price list", () => {
    const [r] = chat(["bei?"]);
    expect(r.reply).toMatch(/Banana bread: KSh 650/);
    expect(r.reply).toMatch(/Matcha cake: KSh 1,600 \(imeisha\)/);
  });

  it("hands over when the customer asks for a person", () => {
    const [r] = chat(["can I talk to a real person"]);
    expect(r.actions).toMatchObject([{ type: "handoff", reason: "Customer asked for a person" }]);
  });

  it("hands over after two messages it can't read", () => {
    const [a, b] = chat(["do you do weddings in Mombasa next year", "what about gluten free options for my aunt"]);
    expect(a.actions).toHaveLength(0);
    expect(b.actions[0]).toMatchObject({ type: "handoff" });
  });

  it("hands a cancel over once the order is placed", () => {
    const [, , , cancel] = chat(["2 mango cakes", "pickup", "yes", "cancel please"]);
    expect(cancel.actions[0]).toMatchObject({ type: "handoff", reason: "Customer wants to cancel CD-2001" });
  });

  it("reads a forwarded M-Pesa message", () => {
    const [, , , pay] = chat([
      "1 banana bread", "CBD", "yes",
      "SLK4H7XQ2P Confirmed. Ksh800.00 sent to MAMA NJERI BAKES on 24/12/26 at 3:41 PM.",
    ]);
    expect(pay.actions[0]).toMatchObject({ type: "payment_claimed", code: "SLK4H7XQ2P", amount: 800, orderCode: "CD-2001" });
  });

  it("remembers the cake from a price question when the customer orders a number", () => {
    const [price, order, yes] = chat(["How much is the mango cake?", "I want 2, deliver to Kilimani", "yes"]);
    expect(price.reply).toMatch(/Mango cake: KSh 1,400/);
    expect(order.reply).toMatch(/2 x Mango cake: KSh 2,800/);
    expect(order.reply).toMatch(/Delivery \(Kilimani\)/);
    expect(order.reply).toMatch(/Reply YES/);
    expect(yes.actions.find((a) => a.type === "create_order")).toMatchObject({ area: "Kilimani", items: [{ productId: order.state.cart[0].productId, qty: 2 }] });
  });

  it("remembers the cake in Swahili", () => {
    const [price, order] = chat(["Bei ya mango cake ni ngapi?", "Nataka mbili, niletee Kilimani"]);
    expect(price.reply).toMatch(/Ungependa ngapi/);
    expect(order.reply).toMatch(/2 x Mango cake/);
    expect(order.reply).toMatch(/Jibu NDIYO/);
  });

  it("takes a bare number as the answer to how many, then asks where", () => {
    const [, two] = chat(["how much is the banana bread", "2"]);
    expect(two.reply).toMatch(/2 x Banana bread/);
    expect(two.reply).toMatch(/Where should we deliver/);
  });

  it("takes 'I'll take it' as one of the cake just asked about", () => {
    const [, it1] = chat(["price of black sesame cake?", "ok I'll take it, pick up"]);
    expect(it1.reply).toMatch(/1 x Black sesame cake/);
  });

  it("asks which one when the price question named two cakes", () => {
    const [, which] = chat(["how much are the mango cake and banana bread?", "I want 2"]);
    expect(which.reply).toMatch(/Which one would you like 2 of: .*Mango cake.* or .*|Which one would you like 2 of: .*Banana bread/);
    expect(which.state.cart).toHaveLength(0);
  });

  it("does not take a phone number or a time as a quantity", () => {
    const [, r] = chat(["how much is the mango cake?", "my number is 0712 345 678"]);
    expect(r.state.cart).toHaveLength(0);
    const [, r2] = chat(["how much is the mango cake?", "deliver at 2pm to Kilimani"]);
    expect(r2.state.cart).toHaveLength(0);
    expect(r2.reply).toMatch(/Great, Kilimani/);
    expect(r.reply).toMatch(/I have your number/);
  });

  it("says sold out when the remembered cake has run out", () => {
    const [, r] = chat(["how much is the matcha cake?", "I want 2"]);
    expect(r.reply).toMatch(/Matcha cake is sold out/);
    expect(r.state.cart).toHaveLength(0);
  });
});
