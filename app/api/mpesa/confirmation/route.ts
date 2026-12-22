import { NextResponse } from "next/server";
import { admin } from "@/lib/server/admin";

/**
 * Safaricom Daraja C2B "confirmation" URL. Register it for the shop's Till/Paybill:
 *   https://<your-domain>/api/mpesa/confirmation?shop=<slug>&secret=<MPESA_WEBHOOK_SECRET>
 * Every payment is stored; it is matched to an unpaid order by the account
 * number (order code) first, then by exact amount + phone.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!process.env.MPESA_WEBHOOK_SECRET || url.searchParams.get("secret") !== process.env.MPESA_WEBHOOK_SECRET) {
    return NextResponse.json({ ResultCode: 1, ResultDesc: "Rejected" }, { status: 401 });
  }
  const sb = admin();
  if (!sb) return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });

  const b = await req.json().catch(() => ({}));
  const { data: shop } = await sb.from("shops").select("id").eq("slug", url.searchParams.get("shop") ?? "").maybeSingle();
  if (!shop || !b.TransID) return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });

  const amount = Number(b.TransAmount);
  const phone = String(b.MSISDN ?? "").replace(/\D/g, "") || null;
  const payer = [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(" ") || null;
  const ref = String(b.BillRefNumber ?? "").trim().toUpperCase();

  const { data: open } = await sb.from("orders").select("*").eq("shop_id", shop.id).in("status", ["new", "awaiting_payment"]);
  const match =
    open?.find((o) => ref && o.code.toUpperCase() === ref) ??
    open?.find((o) => Math.abs(Number(o.total) - amount) < 0.5 && phone && o.phone === phone) ??
    (open?.filter((o) => Math.abs(Number(o.total) - amount) < 0.5).length === 1
      ? open.find((o) => Math.abs(Number(o.total) - amount) < 0.5)
      : undefined);

  await sb.from("payments").upsert(
    { shop_id: shop.id, code: b.TransID, amount, payer, phone, bill_ref: ref || null, order_id: match?.id ?? null, raw: b },
    { onConflict: "code" },
  );
  if (match && Number(match.total) - amount < 0.5) {
    await sb.from("orders").update({
      status: "paid",
      payment: { code: b.TransID, amount, payer, phone, at: new Date().toISOString() },
      updated_at: new Date().toISOString(),
    }).eq("id", match.id);
  }
  return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
}
