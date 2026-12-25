import { describe, expect, it } from "vitest";
import { newChatState, respond, withOrderCode, type ChatState } from "../src/agent";
import { demoData, demoServicesData } from "../src/demo";
import { suggestReply } from "../src/suggest";

const { shop, products } = demoServicesData();

function chat(lines: string[], opts: { name?: string; start?: ChatState } = {}) {
  let state = opts.start ?? newChatState();
  const out: ReturnType<typeof respond>[] = [];
  for (const text of lines) {
    const r = respond({ shop, products, state, text, contactName: opts.name, contactPhone: "254712345678" });
    if (r.actions.some((a) => a.type === "create_order")) r.state.orderCode = "CD-2001";
    state = r.state;
    out.push(r);
  }
  return out;
}

describe("services", () => {
  it("welcomes with what the business does and its services", () => {
    const [hi] = chat(["Hi"]);
    expect(hi.reply).toMatch(/welcome to Neema Hair & Beauty/);
    expect(hi.reply).toMatch(/Box braids: from KSh 3,500/);
    expect(hi.reply).toMatch(/Bridal hair and make-up: from KSh 15,000/);
  });

  it("answers what a service costs and offers to book", () => {
    const [r] = chat(["How much are braids?"]);
    expect(r.reply).toMatch(/\*Box braids\*: from KSh 3,500/);
    expect(r.reply).toMatch(/Knotless box braids/);
    expect(r.reply).toMatch(/deposit/);
    expect(r.reply).toMatch(/Would you like to book\? Reply YES/);
    expect(r.actions).toHaveLength(0);
  });

  it("takes a booking: asks the name and the service's questions, then passes it on", () => {
    const [, yes, name, length, when] = chat(["how much is box braids?", "yes", "My name is Achieng Otieno", "mid-back", "Saturday 10am"]);
    expect(yes.reply).toMatch(/May I have your name/);
    expect(name.reply).toMatch(/Which length/);
    expect(length.reply).toMatch(/Which day and time/);
    const order = when.actions.find((a) => a.type === "create_order");
    expect(order).toMatchObject({ kind: "enquiry", customer: "Achieng Otieno", items: [{ productId: "s1", qty: 1 }] });
    expect((order as { notes?: string }).notes).toMatch(/Which length.*mid-back[\s\S]*Saturday 10am/);
    expect(withOrderCode(when.reply, "CD-2001")).toMatch(/Thank you, Achieng! Your booking CD-2001 for Box braids is in/);
    expect(when.actions.some((a) => a.type === "handoff")).toBe(false);
  });

  it("skips the name question when WhatsApp gives a name, and books straight from 'I want'", () => {
    const [r, done] = chat(["I want to book a haircut", "Tomorrow at 2"], { name: "Brian Mwangi" });
    expect(r.reply).toBe("Which day and time suit you?");
    expect(done.actions[0]).toMatchObject({ type: "create_order", customer: "Brian Mwangi", items: [{ productId: "s2" }] });
  });

  it("collects the details for a quote and hands it over with a suggested reply", () => {
    const [info, yes, when, people] = chat(["Do you do bridal make-up?", "yes", "14 Feb in Karen", "5 of us"], { name: "Wanjiku" });
    expect(info.reply).toMatch(/Would you like a quote\? Reply YES/);
    expect(yes.reply).toMatch(/When is the wedding/);
    expect(when.reply).toMatch(/How many people/);
    expect(people.reply).toMatch(/They'll send you a quote here/);
    const h = people.actions.find((a) => a.type === "handoff") as { reason: string; suggestion?: string };
    expect(h.reason).toBe("Quote needed: Bridal hair and make-up");
    expect(h.suggestion).toMatch(/^Hi Wanjiku, thanks for the details\. For Bridal hair and make-up, the cost would be KSh ___/);
  });

  it("works in Swahili", () => {
    const [bei, ndiyo, siku] = chat(["Bei ya kusuka braids ni ngapi?", "ndiyo", "Jumamosi saa nne"], { name: "Amina" });
    expect(bei.reply).toMatch(/kuanzia KSh 3,500/);
    expect(bei.reply).toMatch(/Jibu NDIYO/);
    expect(ndiyo.reply).toMatch(/Which length/); // the business's own question, as the owner wrote it
    const [, , , done] = chat(["Bei ya kusuka braids ni ngapi?", "ndiyo", "kiunoni", "Jumamosi saa nne"], { name: "Amina" });
    expect(withOrderCode(done.reply, "CD-2001")).toMatch(/Asante, Amina! Ombi lako CD-2001 la Box braids limepokelewa/);
  });

  it("asks which service when someone wants to book without naming one", () => {
    const [r] = chat(["I'd like to book an appointment"]);
    expect(r.reply).toMatch(/Which service would you like/);
    expect(r.reply).toMatch(/Manicure and pedicure/);
  });

  it("stops a booking when the client cancels", () => {
    const [, , stop] = chat(["I want a manicure", "", "cancel"], { name: "Joy" });
    expect(stop.reply).toMatch(/stopped there/);
    expect(stop.state.booking).toBeUndefined();
    expect(stop.actions).toHaveLength(0);
  });

  it("hands over a person request with a suggested reply", () => {
    const [r] = chat(["Can I talk to someone?"], { name: "Peter Kamau" });
    const h = r.actions[0] as { type: string; suggestion?: string };
    expect(h.type).toBe("handoff");
    expect(h.suggestion).toBe("Hi Peter, this is Neema Hair & Beauty. How can I help?");
  });

  it("hands over after two messages it can't read", () => {
    const [a, b] = chat(["blorp", "zzz qqq"]);
    expect(a.actions).toHaveLength(0);
    expect(b.actions[0]).toMatchObject({ type: "handoff", reason: "ChatDuka couldn't understand the client" });
  });

  it("leaves the shop version as it was, with suggestions on its handoffs too", () => {
    const d = demoData();
    const r = respond({ shop: d.shop, products: d.products, state: newChatState(), text: "I want to talk to a person", contactName: "Jane" });
    expect(r.reply).toMatch(/I've let the team at Mama Njeri Bakes know/);
    expect(r.actions[0]).toMatchObject({ type: "handoff", suggestion: "Hi Jane, this is Mama Njeri Bakes. How can I help?" });
  });

  it("drafts a Swahili suggestion", () => {
    expect(suggestReply({ shop, reason: "Complaint or problem", lang: "sw", name: "Amina" })).toMatch(/^Habari Amina, samahani/);
  });
});
