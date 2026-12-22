/* eslint-disable */
/**
 * Generated utilities. `npx convex dev` regenerates this file; written by hand for the first commit.
 */
import type * as chat from "../chat.js";
import type * as email from "../email.js";
import type * as helpers from "../helpers.js";
import type * as http from "../http.js";
import type * as orders from "../orders.js";
import type * as products from "../products.js";
import type * as shops from "../shops.js";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  chat: typeof chat;
  email: typeof email;
  helpers: typeof helpers;
  http: typeof http;
  orders: typeof orders;
  products: typeof products;
  shops: typeof shops;
}>;
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
