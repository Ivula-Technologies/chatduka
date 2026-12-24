import type { Product, Shop } from "./types";
import { parseChat } from "./parser";
import { respondServices } from "./services";
import { suggestReply } from "./suggest";
import { parseMpesaSms } from "./mpesa";
import { money } from "./messages";

/**
 * ChatDuka's reply engine: reads one customer message, keeps the chat's
 * state (what they want, where to deliver), and writes the shop's reply.
 * Pure and offline, so the same code answers in the browser demo, in Convex
 * and in tests. With an Anthropic key, Convex can let Claude word replies,
 * but the cart, prices and totals always come from here.
 */

export type Lang = "en" | "sw";

export interface ChatState {
  stage: "open" | "confirm" | "awaiting_payment";
  cart: { productId: string; qty: number }[];
  area?: string; // a delivery area name, or "Pickup"
  name?: string;
  phone?: string;
  orderCode?: string;
  lang: Lang;
  misses: number;
  /** Products named in the last message that named any, so "I want 2" knows which. */
  focus?: string[];
  /** Services: the booking ChatDuka is taking, and which of its questions comes next. */
  booking?: { serviceId: string; step: number; answers: string[]; withName?: boolean };
}

export const newChatState = (): ChatState => ({ stage: "open", cart: [], lang: "en", misses: 0 });

export type AgentAction =
  | { type: "create_order"; customer: string; phone?: string; area?: string; items: { productId: string; qty: number }[]; kind?: "enquiry"; notes?: string }
  | { type: "handoff"; reason: string; suggestion?: string }
  | { type: "payment_claimed"; code: string; amount: number; orderCode?: string };

export interface AgentResult {
  reply: string;
  state: ChatState;
  actions: AgentAction[];
}

export interface AgentInput {
  shop: Shop;
  products: Product[];
  state: ChatState;
  text: string;
  /** Name the channel gives (e.g. the WhatsApp profile name). */
  contactName?: string;
  /** Customer's number from the channel, e.g. 2547… */
  contactPhone?: string;
  /** Set by the caller once create_order has run, so the reply can quote the code. */
}

const SW_WORDS = /\b(habari|mambo|niaje|sasa|nataka|naomba|nipe|bei|ngapi|asante|sawa|ndiyo|ndio|tafadhali|je|una|mna|leo|kesho|nitachukua|tuma|lete|kiasi|hapana|sitaki|futa|karibu|shikamoo|vipi|poa|mzigo|nauli|mtu|binadamu)\b/;
const EN_WORDS = /\b(hi|hello|hey|please|want|need|how|much|price|yes|order|deliver|delivery|thanks|thank|would|like|send|can|i'd|i'll)\b/;

export const HANDOFF = /\b(human|person|real person|agent|owner|manager|speak to|talk to|call me|complain|complaint|refund|wrong|bad|late|broken|spoilt|spoiled|mtu|binadamu|mwenye duka|nipigie|nataka kuongea|malalamiko|mbaya|imeharibika)\b/;
export const GREET = /^(hi|hello|hey|habari|mambo|niaje|sasa|vipi|good (morning|afternoon|evening)|hujambo|shikamoo|salaam?)\b/;
export const MENU = /\b(menu|price ?list|prices|catalog(ue)?|what do you (have|sell)|una nini|mna nini|bidhaa|list)\b/;
export const PRICE_Q = /\b(how much|price|cost|bei|ngapi|kiasi gani|costs)\b/;
const ORDER_INTENT = /\b(want|need|order|i'?d like|i'?ll take|send|deliver|get me|buy|nataka|naomba|nipe|niletee|lete|tuma|nunua|nichukulie)\b/;
export const YES = /^(yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|go ahead|place it|place order|done|ndiyo|ndio|sawa|poa|safi|haya|thibitisha|👍)\b/;
export const NO = /^(no|nope|not now|hapana|la)\b/;
export const CANCEL = /\b(cancel|never ?mind|forget it|remove all|clear|futa|sitaki|acha)\b/;
const PICKUP = /\b(pick ?up|collect|i'?ll come|nitachukua|nitakuja|nitapitia)\b/;
const DELIVERY_Q = /\b(deliver|delivery|where do you|location|mnafika|mnaleta|mnapeleka|nauli|wapi)\b/;
export const THANKS = /^(thanks|thank you|asante|shukran|ok thanks|sawa asante)\b/;
const QTY_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12,
  moja: 1, mbili: 2, tatu: 3, nne: 4, tano: 5, sita: 6, saba: 7, nane: 8, tisa: 9, kumi: 10,
};
const QTY_RE = new RegExp(`(?<![\\d+.,:])\\b(\\d{1,2})\\b(?![\\d:.,]\\d|\\s?(?:am|pm|ksh|kes|bob|\\/=|%))|\\b(${Object.keys(QTY_WORDS).join("|")})\\b`);
const THAT_ONE = /\b(it|that|that one|this one|them|those|hiyo|hii|hizo|hizi|hicho|hiyo moja)\b/;

/** A quantity with no product named: "I want 2", "nipe mbili", "2 please". */
function bareQty(t: string): number | undefined {
  const m = t.match(QTY_RE);
  if (!m) return undefined;
  const n = m[1] ? +m[1] : QTY_WORDS[m[2]];
  if (!n || n > 50) return undefined;
  // Only when the number is the point of the message: an order, or a reply that starts with it.
  if (ORDER_INTENT.test(t) || t.trim().startsWith(m[0]) || THAT_ONE.test(t)) return n;
  return undefined;
}

export function detectLang(text: string, prev: Lang): Lang {
  const t = text.toLowerCase();
  const sw = SW_WORDS.test(t), en = EN_WORDS.test(t);
  if (sw && !en) return "sw";
  if (en && !sw) return "en";
  return prev;
}

const S = {
  welcome: (shop: Shop, l: Lang) => l === "sw"
    ? `Karibu ${shop.name}! Ungependa nini leo? Tuma "bei" upate orodha ya bei, au niambie unachotaka.`
    : `Hi, welcome to ${shop.name}! What would you like today? Send "menu" for our price list, or just tell me what you'd like.`,
  handoff: (shop: Shop, l: Lang) => l === "sw"
    ? `Sawa, nimemwarifu mwenye ${shop.name}. Atakujibu hapa hivi karibuni.`
    : `No problem, I've let the team at ${shop.name} know. Someone will reply to you here shortly.`,
  askArea: (shop: Shop, l: Lang) => {
    const areas = shop.deliveryAreas.map((a) => `${a.name} (${money(a.fee, shop.currency)})`).join(", ");
    return l === "sw"
      ? `Tukuletee wapi? Tunafika ${areas}. Au unaweza kuchukua mwenyewe.`
      : `Where should we deliver? We deliver to ${areas}. Or you can pick up.`;
  },
  confirm: (l: Lang) => l === "sw" ? `Jibu NDIYO kuthibitisha.` : `Reply YES to confirm.`,
  emptyYes: (l: Lang) => l === "sw" ? `Ungependa nini? Tuma "bei" upate orodha.` : `What would you like? Send "menu" to see what we have.`,
  cleared: (l: Lang) => l === "sw" ? `Sawa, nimefuta oda hiyo. Niambie ukihitaji kitu kingine.` : `Okay, I've cleared that. Tell me whenever you'd like something else.`,
  notNow: (l: Lang) => l === "sw" ? `Sawa. Ungependa kubadilisha nini?` : `Okay. What would you like to change?`,
  thanks: (l: Lang) => l === "sw" ? `Karibu sana! 🙏` : `You're welcome! 🙏`,
  paid: (code: string, l: Lang) => l === "sw"
    ? `Asante! Tumepokea ujumbe wa M-Pesa ${code}. Tunathibitisha malipo na kuandaa oda yako.`
    : `Thank you! We've got your M-Pesa message ${code}. We're confirming the payment and getting your order ready.`,
  miss: (l: Lang) => l === "sw"
    ? `Samahani, sijaelewa vizuri. Niambie bidhaa na idadi, kwa mfano "keki 2 ya mango", au tuma "bei".`
    : `Sorry, I didn't quite get that. Tell me the item and how many, like "2 mango cakes", or send "menu".`,
  waitingPay: (l: Lang) => l === "sw"
    ? `Ukishalipa, tuma ujumbe wa M-Pesa hapa nitaithibitisha.`
    : `Once you've paid, send the M-Pesa message here and I'll confirm it.`,
};

function payLine(shop: Shop, total: number, code: string, l: Lang) {
  const amt = money(total, shop.currency);
  if (shop.mpesaType === "till") {
    return l === "sw" ? `Lipa ${amt} kwa M-Pesa Buy Goods, Till ${shop.mpesaNumber}.` : `Please pay ${amt} via M-Pesa Buy Goods, Till ${shop.mpesaNumber}.`;
  }
  const acc = shop.mpesaAccount || code;
  return l === "sw"
    ? `Lipa ${amt} kwa M-Pesa Paybill ${shop.mpesaNumber}, akaunti ${acc}.`
    : `Please pay ${amt} via M-Pesa Paybill ${shop.mpesaNumber}, account ${acc}.`;
}

export function cartTotal(shop: Shop, products: Product[], state: Pick<ChatState, "cart" | "area">) {
  const lines = state.cart.flatMap((c) => {
    const p = products.find((x) => x.id === c.productId);
    return p ? [{ p, qty: c.qty }] : [];
  });
  const fee = shop.deliveryAreas.find((a) => a.name === state.area)?.fee ?? 0;
  return { lines, fee, total: lines.reduce((s, x) => s + x.p.price * x.qty, 0) + fee };
}

function summary(shop: Shop, products: Product[], state: ChatState) {
  const { lines, fee, total } = cartTotal(shop, products, state);
  const rows = lines.map((x) => `• ${x.qty} x ${x.p.name}: ${money(x.p.price * x.qty, shop.currency)}`);
  if (state.area && state.area !== "Pickup") rows.push(`• ${state.lang === "sw" ? "Usafiri" : "Delivery"} (${state.area}): ${money(fee, shop.currency)}`);
  if (state.area === "Pickup") rows.push(state.lang === "sw" ? "• Utachukua mwenyewe" : "• Pickup");
  rows.push(`${state.lang === "sw" ? "Jumla" : "Total"}: ${money(total, shop.currency)}`);
  return rows.join("\n");
}

function priceRows(shop: Shop, products: Product[], l: Lang) {
  return products.filter((p) => p.active).map((p) =>
    `• ${p.name}: ${money(p.price, shop.currency)}${p.stock <= 0 ? (l === "sw" ? " (imeisha)" : " (sold out)") : ""}`).join("\n");
}

/** One customer message in, the shop's reply out. */
export function respond(input: AgentInput): AgentResult {
  if (input.shop.kind === "services") return respondServices(input);
  const { shop, products } = input;
  const raw = input.text.trim().slice(0, 2000);
  const t = raw.toLowerCase();
  const st: ChatState = { ...input.state, cart: [...input.state.cart], lang: detectLang(raw, input.state.lang) };
  const l = st.lang;
  const actions: AgentAction[] = [];
  const done = (reply: string): AgentResult => ({ reply, state: st, actions });
  const handoff = (reason: string) => {
    actions.push({ type: "handoff", reason, suggestion: suggestReply({ shop, reason, lang: l, name: st.name || input.contactName, orderCode: st.orderCode }) });
    st.misses = 0;
    return done(S.handoff(shop, l));
  };
  const active = products.filter((p) => p.active);

  if (!raw) return done(S.miss(l));

  // 1. A person, a complaint or a refund: the owner takes it.
  if (HANDOFF.test(t)) return handoff(/refund|wrong|bad|late|broken|spoil|complain|malalamiko|mbaya|imeharibika/.test(t) ? "Complaint or problem with an order" : "Customer asked for a person");

  // 2. An M-Pesa confirmation the customer forwarded.
  const pay = parseMpesaSms(raw);
  if (pay) {
    actions.push({ type: "payment_claimed", code: pay.code, amount: pay.amount, orderCode: st.orderCode });
    st.misses = 0;
    return done(S.paid(pay.code, l));
  }

  if (THANKS.test(t) && t.length < 25) { st.misses = 0; return done(S.thanks(l)); }

  // 3. Cancel before the order is placed. After that, the owner decides.
  if (CANCEL.test(t)) {
    if (st.stage === "awaiting_payment") return handoff(`Customer wants to cancel ${st.orderCode ?? "their order"}`);
    st.cart = []; st.stage = "open"; st.misses = 0;
    return done(S.cleared(l));
  }

  // 4. Confirming the summary.
  if (st.stage === "confirm" && YES.test(t)) {
    if (!st.cart.length) { st.stage = "open"; return done(S.emptyYes(l)); }
    const { total } = cartTotal(shop, products, st);
    actions.push({
      type: "create_order",
      customer: st.name || input.contactName || "Customer",
      phone: st.phone || input.contactPhone,
      area: st.area && st.area !== "Pickup" ? st.area : undefined,
      items: st.cart,
    });
    st.stage = "awaiting_payment"; st.misses = 0;
    // The caller fills {CODE} once the order exists.
    const head = l === "sw" ? `Asante! Oda yako {CODE} imepokelewa.` : `Thank you! Your order {CODE} is confirmed.`;
    return done(`${head}\n${payLine(shop, total, "{CODE}", l)} ${S.waitingPay(l)}`);
  }
  if (st.stage === "confirm" && NO.test(t)) { st.stage = "open"; return done(S.notNow(l)); }

  // 5. Read items, area, name and phone from the message.
  const parsed = parseChat(raw, active, shop.deliveryAreas, shop.name);
  const asksPrice = PRICE_Q.test(t);
  // "How much is the mango cake?" then "I want 2, deliver to Kilimani": the 2 are mango cakes.
  let carried = false;
  const focus = (st.focus ?? []).filter((id) => active.some((p) => p.id === id));
  if (!parsed.items.length && !asksPrice && focus.length) {
    const n = bareQty(t);
    const meansIt = n !== undefined || (ORDER_INTENT.test(t) && THAT_ONE.test(t));
    if (meansIt && focus.length === 1) {
      parsed.items = [{ productId: focus[0], qty: n ?? 1 }];
      parsed.unmatched = [];
      carried = true;
    } else if (meansIt) {
      const names = focus.map((id) => active.find((p) => p.id === id)!.name);
      const list = names.slice(0, -1).join(", ") + (l === "sw" ? " au " : " or ") + names[names.length - 1];
      if (parsed.deliveryArea) st.area = parsed.deliveryArea;
      st.misses = 0;
      return done(l === "sw" ? `Ungependa ipi: ${list}?` : `Which one would you like${n ? ` ${n} of` : ""}: ${list}?`);
    }
  }
  if (parsed.items.length) st.focus = parsed.items.map((i) => i.productId);
  const wantsToOrder = carried || ORDER_INTENT.test(t) || /\b\d+\s*x?\s*[a-z]/.test(t) || (!asksPrice && parsed.items.length > 0);
  if (parsed.customer && !/^you$/i.test(parsed.customer)) st.name = parsed.customer;
  if (parsed.phone) st.phone = parsed.phone;
  let areaChanged = false;
  if (parsed.deliveryArea) { st.area = parsed.deliveryArea; areaChanged = true; }
  else if (PICKUP.test(t)) { st.area = "Pickup"; areaChanged = true; }

  // Price question about named items, without asking to order them.
  if (asksPrice && parsed.items.length && !ORDER_INTENT.test(t)) {
    st.misses = 0;
    const rows = parsed.items.map((i) => {
      const p = active.find((x) => x.id === i.productId)!;
      const left = p.stock <= 0 ? (l === "sw" ? " (imeisha kwa sasa)" : " (sold out right now)") : "";
      return `• ${p.name}: ${money(p.price, shop.currency)}${left}`;
    }).join("\n");
    return done(`${rows}\n${l === "sw" ? "Ungependa ngapi?" : "How many would you like?"}`);
  }

  const notes: string[] = [];
  if (parsed.items.length && wantsToOrder) {
    if (st.stage === "awaiting_payment") { st.cart = []; st.orderCode = undefined; } // a new order
    for (const it of parsed.items) {
      const p = active.find((x) => x.id === it.productId);
      if (!p) continue;
      if (p.stock <= 0) {
        const alt = active.filter((x) => x.stock > 0 && x.id !== p.id).slice(0, 3).map((x) => x.name).join(", ");
        notes.push(l === "sw" ? `${p.name} imeisha kwa sasa.${alt ? ` Tuna ${alt}.` : ""}` : `Sorry, ${p.name} is sold out right now.${alt ? ` We have ${alt}.` : ""}`);
        continue;
      }
      const qty = Math.min(it.qty, p.stock);
      if (qty < it.qty) notes.push(l === "sw" ? `Tuna ${p.stock} tu za ${p.name}, nimeweka ${qty}.` : `We only have ${p.stock} ${p.name} left, so I've put ${qty}.`);
      st.cart = [...st.cart.filter((c) => c.productId !== p.id), { productId: p.id, qty }];
    }
    st.stage = "open";
  }

  if (parsed.unmatched.length && !parsed.items.length) {
    notes.push(l === "sw" ? `Hatuna "${parsed.unmatched[0]}" kwa sasa.` : `We don't have "${parsed.unmatched[0]}" at the moment.`);
  }

  const touched = (parsed.items.length && wantsToOrder) || areaChanged;
  if (touched && st.cart.length) {
    st.misses = 0;
    const lead = notes.length ? notes.join(" ") + "\n" : "";
    if (!st.area) return done(`${lead}${l === "sw" ? "Nimeweka:" : "Got it:"}\n${summary(shop, products, st)}\n\n${S.askArea(shop, l)}`);
    st.stage = "confirm";
    return done(`${lead}${l === "sw" ? "Oda yako:" : "Here's your order:"}\n${summary(shop, products, st)}\n\n${S.confirm(l)}`);
  }
  if (notes.length) { st.misses = 0; return done(`${notes.join(" ")}\n${l === "sw" ? "Ungependa nini kingine?" : "What else would you like?"}`); }

  // 6. Questions.
  if (MENU.test(t) || (asksPrice && !parsed.items.length)) {
    st.misses = 0;
    return done(`*${shop.name}*\n${priceRows(shop, products, l)}\n\n${l === "sw" ? "Niambie unachotaka na wapi tukuletee." : "Tell me what you'd like and where to deliver."}`);
  }
  if (areaChanged && !st.cart.length) { st.misses = 0; return done(l === "sw" ? `Sawa, ${st.area}. Ungependa nini?` : `Great, ${st.area}. What would you like?`); }
  if (DELIVERY_Q.test(t)) { st.misses = 0; return done(S.askArea(shop, l)); }
  if (parsed.phone) { st.misses = 0; return done(l === "sw" ? "Asante, nimepata namba yako. Ungependa nini?" : "Thanks, I have your number. What would you like?"); }
  if (GREET.test(t)) { st.misses = 0; return done(S.welcome(shop, l)); }
  if (st.stage === "confirm" && YES.test(t) === false && /\b(ok|sawa)\b/.test(t)) return done(S.confirm(l));
  if (st.stage === "awaiting_payment" && /\b(paid|nimelipa|nimetuma|sent)\b/.test(t)) { st.misses = 0; return done(S.waitingPay(l)); }

  // 7. Not understood. Twice in a row means the owner should look.
  st.misses += 1;
  if (st.misses >= 2) return handoff("ChatDuka couldn't understand the customer");
  return done(S.miss(l));
}

/** Fills the order code into a reply written before the order existed. */
export const withOrderCode = (reply: string, code: string) => reply.split("{CODE}").join(code);
