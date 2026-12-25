import { parseChat } from "./parser";
import { parseMpesaSms } from "./mpesa";
import { money } from "./messages";
import { suggestReply } from "./suggest";
import {
  CANCEL, GREET, HANDOFF, MENU, NO, PRICE_Q, THANKS, YES, detectLang,
  type AgentAction, type AgentInput, type AgentResult, type ChatState, type Lang,
} from "./agent";
import type { Product, Shop } from "./types";

/**
 * Replies for a business that sells services (classes, websites, hosting, repairs, salons):
 * it answers what a service is, what it costs and how to start, asks the business's own
 * questions, and passes the booking or enquiry to the owner. Prices always come from the
 * catalog. Anything that needs judgement, such as a custom quote, goes to the owner with
 * a suggested reply for them to check and send.
 */

const BOOK = /\b(book|booking|enrol|enroll|sign me up|sign up|register|join|start|interested|appointment|reserve|schedule|order|want|need|i'?d like|get me|nataka|naomba|kujiunga|nijiunge|kusajili|nisajili|niandikishe|nipangie|nahitaji)\b/;
const WHAT = /\b(what is|what's|tell me (more )?about|details|more info|information|explain|how does|maelezo|ni nini|niambie kuhusu)\b/;

export function priceText(p: Product, shop: Pick<Shop, "currency">, l: Lang): string {
  if (p.quote && !p.price) return l === "sw" ? "bei hutegemea kazi" : "priced for each job";
  if (!p.price) return l === "sw" ? "bure" : "free";
  const amt = money(p.price, shop.currency);
  const unit = p.unit ? ` ${p.unit}` : "";
  if (p.fromPrice || p.quote) return l === "sw" ? `kuanzia ${amt}${unit}` : `from ${amt}${unit}`;
  return `${amt}${unit}`;
}

const T = {
  welcome: (shop: Shop, list: string, l: Lang) => l === "sw"
    ? `Karibu ${shop.name}!${shop.about ? ` ${shop.about}` : ""}\n\n${list}\n\nNiambie unachohitaji, nitakusaidia kuanza.`
    : `Hi, welcome to ${shop.name}!${shop.about ? ` ${shop.about}` : ""}\n\n${list}\n\nTell me what you need and I'll help you get started.`,
  list: (shop: Shop, list: string, l: Lang) => l === "sw"
    ? `*${shop.name}*\n${list}\n\nUngependa ipi?`
    : `*${shop.name}*\n${list}\n\nWhich one would you like?`,
  offer: (p: Product, l: Lang) => p.quote
    ? (l === "sw" ? "Ungependa tukupe bei? Jibu NDIYO." : "Would you like a quote? Reply YES.")
    : (l === "sw" ? "Ungependa kuanza? Jibu NDIYO." : "Would you like to book? Reply YES."),
  which: (list: string, l: Lang) => l === "sw" ? `Ungependa huduma ipi?\n${list}` : `Which service would you like?\n${list}`,
  askName: (l: Lang) => l === "sw" ? "Sawa! Naomba jina lako." : "Great! May I have your name?",
  askDefault: (l: Lang) => l === "sw" ? "Ungependa msaada gani hasa, na ni lini inakufaa?" : "What would you like help with, and when suits you?",
  cleared: (l: Lang) => l === "sw" ? "Sawa, nimesimamisha. Niambie ukihitaji kitu kingine." : "Okay, I've stopped there. Tell me whenever you need something else.",
  notNow: (l: Lang) => l === "sw" ? "Sawa. Niambie ukiwa tayari, au uliza swali lolote." : "Okay. Tell me when you're ready, or ask me anything.",
  handoff: (shop: Shop, l: Lang) => l === "sw"
    ? `Sawa, nimemwarifu mtu wa ${shop.name}. Atakujibu hapa hivi karibuni.`
    : `No problem, I've let the team at ${shop.name} know. Someone will reply to you here shortly.`,
  thanks: (l: Lang) => l === "sw" ? "Karibu sana! 🙏" : "You're welcome! 🙏",
  paid: (code: string, l: Lang) => l === "sw"
    ? `Asante! Tumepokea ujumbe wa M-Pesa ${code}. Timu itathibitisha malipo.`
    : `Thank you! We've got your M-Pesa message ${code}. The team will confirm the payment.`,
  miss: (l: Lang) => l === "sw"
    ? `Samahani, sijaelewa vizuri. Tuma "huduma" uone tunachofanya, au niambie unachohitaji.`
    : `Sorry, I didn't quite get that. Send "services" to see what we do, or tell me what you need.`,
  booked: (shop: Shop, p: Product, name: string | undefined, l: Lang) => {
    const n = name ? `, ${name.split(/\s+/)[0]}` : "";
    const price = p.price ? (l === "sw" ? ` Bei ni ${priceText(p, shop, l)}.` : ` The price is ${priceText(p, shop, l)}.`) : "";
    return l === "sw"
      ? `Asante${n}! Ombi lako {CODE} la ${p.name} limepokelewa. Timu ya ${shop.name} itathibitisha nawe hapa.${price}`
      : `Thank you${n}! Your booking {CODE} for ${p.name} is in. The ${shop.name} team will confirm the details with you here.${price}`;
  },
  quoted: (shop: Shop, p: Product, name: string | undefined, l: Lang) => {
    const n = name ? `, ${name.split(/\s+/)[0]}` : "";
    return l === "sw"
      ? `Asante${n}! Nimepeleka maelezo yako ya ${p.name} kwa timu ya ${shop.name}. Watakutumia bei hapa.`
      : `Thank you${n}! I've passed your details for ${p.name} to the ${shop.name} team. They'll send you a quote here.`;
  },
};

function describe(p: Product, shop: Shop, l: Lang) {
  const lines = [`*${p.name}*: ${priceText(p, shop, l)}`];
  if (p.details) lines.push(p.details);
  if (p.start) lines.push(p.start);
  lines.push(T.offer(p, l));
  return lines.join("\n");
}

const listOf = (shop: Shop, services: Product[], l: Lang) =>
  services.map((p) => `• ${p.name}: ${priceText(p, shop, l)}`).join("\n");

const cleanName = (raw: string) =>
  raw.replace(/^(hi|hello|habari)[,!. ]*/i, "").replace(/^(my name is|i am|i'm|it's|this is|jina langu ni|naitwa|ni)\s+/i, "")
    .replace(/[.!]+$/, "").trim().split(/\s+/).slice(0, 3).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");

export function respondServices(input: AgentInput): AgentResult {
  const { shop, products } = input;
  const raw = input.text.trim().slice(0, 2000);
  const t = raw.toLowerCase();
  const st: ChatState = { ...input.state, cart: [...input.state.cart], lang: detectLang(raw, input.state.lang) };
  const l = st.lang;
  const actions: AgentAction[] = [];
  const done = (reply: string): AgentResult => ({ reply, state: st, actions });
  const name = () => st.name || input.contactName;
  const handoff = (reason: string, service?: string) => {
    actions.push({ type: "handoff", reason, suggestion: suggestReply({ shop, reason, lang: l, name: name(), service }) });
    st.misses = 0;
    return done(T.handoff(shop, l));
  };
  const services = products.filter((p) => p.active);
  const byId = (id?: string) => services.find((p) => p.id === id);

  if (!raw) return done(T.miss(l));

  // 1. A person, a complaint or a refund: the owner takes it.
  if (HANDOFF.test(t)) return handoff(/refund|wrong|bad|late|broken|complain|malalamiko|mbaya/.test(t) ? "Complaint or problem" : "Customer asked for a person");

  // 2. A forwarded M-Pesa message.
  const pay = parseMpesaSms(raw);
  if (pay) {
    actions.push({ type: "payment_claimed", code: pay.code, amount: pay.amount, orderCode: st.orderCode });
    st.misses = 0;
    return done(T.paid(pay.code, l));
  }

  // 3. In the middle of a booking: each message answers the question just asked.
  if (st.booking) {
    if (CANCEL.test(t) || NO.test(t)) { st.booking = undefined; st.stage = "open"; return done(T.cleared(l)); }
    const b = { ...st.booking, answers: [...st.booking.answers] };
    const p = byId(b.serviceId);
    if (!p) { st.booking = undefined; return done(T.miss(l)); }
    const qs = questions(p, !b.withName, l);
    const q = qs[b.step];
    if (q?.key === "name") st.name = cleanName(raw) || raw.slice(0, 40);
    else b.answers.push(`${q?.text ?? "Note"} ${raw}`);
    b.step += 1;
    st.misses = 0;
    if (b.step < qs.length) { st.booking = b; return done(qs[b.step].text); }
    st.booking = undefined;
    st.stage = "awaiting_payment";
    actions.push({
      type: "create_order", kind: "enquiry", customer: name() || "Client", phone: st.phone || input.contactPhone,
      items: [{ productId: p.id, qty: 1 }], notes: b.answers.join("\n") || undefined,
    });
    if (p.quote) {
      actions.push({ type: "handoff", reason: `Quote needed: ${p.name}`, suggestion: suggestReply({ shop, reason: "Quote needed", lang: l, name: name(), service: p.name }) });
      return done(T.quoted(shop, p, name(), l));
    }
    return done(T.booked(shop, p, name(), l));
  }

  if (THANKS.test(t) && t.length < 25) { st.misses = 0; return done(T.thanks(l)); }
  if (CANCEL.test(t)) { st.stage = "open"; st.focus = undefined; return done(T.cleared(l)); }

  const start = (p: Product): AgentResult => {
    const qs = questions(p, !!name(), l);
    st.booking = { serviceId: p.id, step: 0, answers: [], withName: !name() };
    st.focus = [p.id];
    st.stage = "open";
    st.misses = 0;
    return done(qs[0].text);
  };

  const named = parseChat(raw, services, [], shop.name).items.map((i) => byId(i.productId)).filter((p): p is Product => !!p);
  if (named.length) st.focus = named.map((p) => p.id);
  const phone = parseChat(raw, [], [], shop.name).phone;
  if (phone) st.phone = phone;
  const focus = (st.focus ?? []).map(byId).filter((p): p is Product => !!p);

  // 4. "Yes" to "Would you like to book?"
  if (st.stage === "confirm" && YES.test(t)) {
    if (focus.length === 1) return start(focus[0]);
    st.stage = "open";
    return done(T.which(listOf(shop, focus.length ? focus : services, l), l));
  }
  if (st.stage === "confirm" && NO.test(t)) { st.stage = "open"; return done(T.notNow(l)); }

  // 5. A named service: book it, or say what it is and what it costs.
  const asks = PRICE_Q.test(t) || WHAT.test(t) || /\?$/.test(raw);
  if (named.length === 1) {
    if (BOOK.test(t) && !asks) return start(named[0]);
    st.stage = "confirm";
    st.misses = 0;
    return done(describe(named[0], shop, l));
  }
  if (named.length > 1) {
    st.stage = "confirm";
    st.misses = 0;
    return done(`${named.map((p) => `• ${p.name}: ${priceText(p, shop, l)}`).join("\n")}\n${l === "sw" ? "Ungependa ipi?" : "Which one would you like?"}`);
  }

  // 6. "I want to book" with no service named: use the one just talked about, or ask which.
  if (BOOK.test(t) && !asks) {
    if (focus.length === 1) return start(focus[0]);
    st.misses = 0;
    return done(T.which(listOf(shop, focus.length ? focus : services, l), l));
  }

  // 7. Questions about what's on offer.
  if (MENU.test(t) || /\b(services|huduma|what do you do|mnafanya nini|unafanya nini|offer|courses|classes|packages|plans)\b/.test(t) || (PRICE_Q.test(t) && !named.length)) {
    st.misses = 0;
    return done(T.list(shop, listOf(shop, services, l), l));
  }
  if (GREET.test(t)) { st.misses = 0; return done(T.welcome(shop, listOf(shop, services, l), l)); }
  if (phone) { st.misses = 0; return done(l === "sw" ? "Asante, nimepata namba yako. Nikusaidie na nini?" : "Thanks, I have your number. What can I help you with?"); }

  // 8. Not understood. Twice in a row means the owner should look.
  st.misses += 1;
  if (st.misses >= 2) return handoff("ChatDuka couldn't understand the client");
  return done(T.miss(l));
}

/** The questions ChatDuka asks before passing a booking on: a name if it has none, then the service's own. */
function questions(p: Product, haveName: boolean, l: Lang): { key: string; text: string }[] {
  const qs: { key: string; text: string }[] = [];
  if (!haveName) qs.push({ key: "name", text: T.askName(l) });
  const own = (p.asks ?? []).map((q) => q.trim()).filter(Boolean);
  for (const q of own.length ? own : [T.askDefault(l)]) qs.push({ key: "ask", text: q });
  return qs;
}
