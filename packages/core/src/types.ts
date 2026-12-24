export type OrderStatus =
  | "new"
  | "awaiting_payment"
  | "paid"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export const STATUS_FLOW: OrderStatus[] = [
  "new",
  "awaiting_payment",
  "paid",
  "out_for_delivery",
  "delivered",
];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  awaiting_payment: "Awaiting payment",
  paid: "Paid",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export interface DeliveryArea {
  name: string;
  fee: number;
}

export interface Shop {
  id: string;
  slug: string;
  name: string;
  /** International format without +, e.g. 254743761460 */
  whatsapp: string;
  /** "till" (Buy Goods) or "paybill" */
  mpesaType: "till" | "paybill";
  mpesaNumber: string;
  /** Paybill account number, if any */
  mpesaAccount?: string;
  deliveryAreas: DeliveryArea[];
  currency: string;
  /** Automatic replies to customers. Missing means on. */
  autoReply?: boolean;
  /** WhatsApp Business Platform phone number ID, set when the shop connects WhatsApp. */
  waPhoneNumberId?: string;
}

export interface Product {
  id: string;
  shopId: string;
  name: string;
  price: number;
  stock: number;
  /** Extra words customers use for this item, e.g. "choc" for chocolate cake */
  aliases?: string[];
  active: boolean;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  qty: number;
}

export interface Payment {
  code: string;
  amount: number;
  payer?: string;
  phone?: string;
  at: string;
}

export interface Order {
  id: string;
  shopId: string;
  code: string;
  customer: string;
  phone?: string;
  items: OrderItem[];
  deliveryArea?: string;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  payment?: Payment;
  notes?: string;
  source: "chat" | "storefront" | "manual";
  chat?: string;
  /** The chat ChatDuka took this order in, if any. */
  conversationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedOrder {
  customer?: string;
  phone?: string;
  deliveryArea?: string;
  items: { productId: string; qty: number }[];
  unmatched: string[];
  notes?: string;
}

export interface ChatMessage {
  id: string;
  role: "customer" | "bot" | "owner";
  text: string;
  at: string;
  failed?: boolean;
}

export interface Conversation {
  id: string;
  channel: "whatsapp" | "instagram" | "web";
  contact: string;
  name?: string;
  autoReply: boolean;
  needsOwner: boolean;
  reason?: string;
  pausedUntil?: number;
  lastText: string;
  lastAt: string;
}
