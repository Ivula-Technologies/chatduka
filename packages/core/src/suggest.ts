import type { Shop } from "./types";

/**
 * A reply ChatDuka drafts for the owner when it hands a chat over. The owner reads it,
 * edits it and sends it: nothing here is ever sent on its own. Blanks (___) are for the
 * owner to fill, such as a quoted price ChatDuka can't know.
 */
export function suggestReply(a: {
  shop: Pick<Shop, "name" | "currency">;
  reason: string;
  lang?: "en" | "sw";
  name?: string;
  /** The service a quote is for. */
  service?: string;
  orderCode?: string;
}): string {
  const sw = a.lang === "sw";
  const first = (a.name ?? "").trim().split(/\s+/)[0];
  const hi = sw ? (first ? `Habari ${first},` : "Habari,") : first ? `Hi ${first},` : "Hi,";
  const r = a.reason.toLowerCase();

  if (r.startsWith("quote needed")) {
    return sw
      ? `${hi} asante kwa maelezo. Kwa ${a.service ?? "kazi hii"}, gharama ni ${a.shop.currency} ___. Nikutumie ankara?`
      : `${hi} thanks for the details. For ${a.service ?? "this"}, the cost would be ${a.shop.currency} ___. Shall I send you the invoice?`;
  }
  if (r.startsWith("complaint")) {
    return sw
      ? `${hi} samahani sana kwa hili. Tafadhali nieleze zaidi kidogo ili nilishughulikie leo.`
      : `${hi} I'm sorry about this. Could you tell me a little more so I can sort it out today?`;
  }
  if (r.startsWith("customer wants to cancel")) {
    const code = a.orderCode ? ` ${a.orderCode}` : "";
    return sw
      ? `${hi} hakuna shida. Naweza kufuta oda${code} sasa. Niendelee?`
      : `${hi} no problem. I can cancel${code ? ` order${code}` : " that"} for you now. Shall I go ahead?`;
  }
  if (r.startsWith("customer sent")) {
    return sw
      ? `${hi} asante kwa kututumia. Ngoja niangalie, nitakujibu sasa hivi.`
      : `${hi} thanks for sending that. Let me have a look and I'll get back to you shortly.`;
  }
  if (r.startsWith("couldn't create")) {
    return sw
      ? `${hi} samahani kwa kuchelewa. Nimeangalia oda yako na ___.`
      : `${hi} sorry for the wait. I've checked your order and ___.`;
  }
  if (r.startsWith("chatduka couldn't")) {
    return sw
      ? `${hi} asante kwa ujumbe wako. ___`
      : `${hi} thanks for your message. ___`;
  }
  // A person asked for, or anything else.
  return sw ? `${hi} hapa ni ${a.shop.name}. Nikusaidie vipi?` : `${hi} this is ${a.shop.name}. How can I help?`;
}
