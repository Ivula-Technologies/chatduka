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
  /** "shop" sells items with stock and delivery; "services" takes bookings and enquiries. Missing means shop. */
  kind?: "shop" | "services";
  /** One or two sentences ChatDuka can use to say what the business does. */
  about?: string;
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
  /* The fields below are for services (Shop.kind "services"). A service has no stock or delivery. */
  /** What the price covers, e.g. "a month", "a year", "per child". */
  unit?: string;
  /** The price is a starting price ("from KSh 2,999"). */
  fromPrice?: boolean;
  /** The price depends on the job: ChatDuka collects the details and hands the chat over for a quote. */
  quote?: boolean;
  /** A sentence or two on what the client gets. */
  details?: string;
  /** How to get started, e.g. "Book a free consultation". */
  start?: string;
  /** What ChatDuka asks before passing a booking on, one question each. */
  asks?: string[];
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
  /** "enquiry" for a service booking or quote request taken by ChatDuka. Missing means an order. */
  kind?: "order" | "enquiry";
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
  /** A reply ChatDuka drafted for the owner to check and send, when it handed the chat over. */
  suggestion?: string;
  pausedUntil?: number;
  lastText: string;
  lastAt: string;
}
