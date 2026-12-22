import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Service-role client for API routes only (storefront orders, M-Pesa webhook). Never import in client code. */
export function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}
