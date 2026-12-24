/* eslint-disable */
/**
 * Generated utilities. `npx convex dev` regenerates this file; written by hand for the first commit.
 */
import type * as agent from "../agent.js";
import type * as channels from "../channels.js";
import type * as chat from "../chat.js";
import type * as email from "../email.js";
import type * as helpers from "../helpers.js";
import type * as http from "../http.js";
import type * as inbox from "../inbox.js";
import type * as orders from "../orders.js";
import type * as products from "../products.js";
import type * as shops from "../shops.js";
import type * as sign from "../sign.js";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  agent: typeof agent;
  channels: typeof channels;
  chat: typeof chat;
  email: typeof email;
  helpers: typeof helpers;
  http: typeof http;
  inbox: typeof inbox;
  orders: typeof orders;
  products: typeof products;
  shops: typeof shops;
  sign: typeof sign;
}>;
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
