import { dialable } from "./parser";
import type { Order, Product, Shop } from "./types";

export const money = (n: number, cur = "KSh") => `${cur} ${Math.round(n).toLocaleString("en-KE")}`;

export function waLink(phone: string | undefined, text: string) {
  return `https://wa.me/${dialable(phone)}?text=${encodeURIComponent(text)}`;
}

function payLine(shop: Shop, order: Order) {
  return shop.mpesaType === "till"
    ? `Pay ${money(order.total, shop.currency)} via M-Pesa Buy Goods, Till ${shop.mpesaNumber}.`
    : `Pay ${money(order.total, shop.currency)} via M-Pesa Paybill ${shop.mpesaNumber}, account ${shop.mpesaAccount || order.code}.`;
}

function itemLines(order: Order, shop: Shop) {
  const lines = order.items.map((i) => `• ${i.qty} x ${i.name} — ${money(i.price * i.qty, shop.currency)}`);
  if (order.deliveryFee) lines.push(`• Delivery (${order.deliveryArea}) — ${money(order.deliveryFee, shop.currency)}`);
  return lines.join("\n");
}

export const templates = {
  confirm: (shop: Shop, o: Order) =>
    `Hi ${first(o.customer)}, thank you for your order ${o.code}:\n${itemLines(o, shop)}\nTotal: ${money(o.total, shop.currency)}\n\n${payLine(shop, o)} Send the M-Pesa message here once done.`,
  paid: (shop: Shop, o: Order) =>
    `Payment received for ${o.code}${o.payment ? ` (${o.payment.code})` : ""}. Thank you ${first(o.customer)}! We are preparing your order.`,
  out: (shop: Shop, o: Order) =>
    `Good news ${first(o.customer)}, order ${o.code} is on the way${o.deliveryArea ? ` to ${o.deliveryArea}` : ""}. The rider will call you on arrival.`,
  delivered: (shop: Shop, o: Order) =>
    `Delivered! Thank you for buying from ${shop.name}, ${first(o.customer)}. We'd love to see you again.`,
  reminder: (shop: Shop, o: Order) =>
    `Hi ${first(o.customer)}, a gentle reminder about order ${o.code} (${money(o.total, shop.currency)}). ${payLine(shop, o)}`,
};

export function priceList(shop: Shop, products: Product[], storeUrl?: string) {
  const rows = products
    .filter((p) => p.active)
    .map((p) => `• ${p.name} — ${money(p.price, shop.currency)}${p.stock <= 0 ? " (sold out)" : ""}`);
  return `*${shop.name}* price list\n${rows.join("\n")}\n\nReply with what you'd like and your delivery area.${storeUrl ? `\nOr order here: ${storeUrl}` : ""}`;
}

/** The message a customer sends from the storefront. parseChat reads it back exactly. */
export function storefrontMessage(shop: Shop, code: string, items: { name: string; qty: number; price: number }[], area: string | undefined, fee: number, name: string) {
  const total = items.reduce((s, i) => s + i.qty * i.price, 0) + fee;
  return [
    `Hi ${shop.name}, I'd like to order (Order ${code}):`,
    ...items.map((i) => `${i.qty} x ${i.name}`),
    area ? `Delivery to ${area}` : "Pickup",
    `Total ${money(total, shop.currency)}`,
    `My name is ${name}`,
  ].join("\n");
}

const first = (n: string) => (n || "there").split(/\s+/)[0];
