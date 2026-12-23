import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();

/**
 * Safaricom Daraja C2B confirmation URL. Register for the shop's Till/Paybill:
 *   https://<deployment>.convex.site/mpesa/confirmation?shop=<slug>&secret=<MPESA_WEBHOOK_SECRET>
 */
http.route({
  path: "/mpesa/confirmation",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const secret = process.env.MPESA_WEBHOOK_SECRET;
    if (!secret || url.searchParams.get("secret") !== secret) {
      return Response.json({ ResultCode: 1, ResultDesc: "Rejected" }, { status: 401 });
    }
    const b: any = await req.json().catch(() => ({}));
    if (b.TransID && b.TransAmount) {
      await ctx.runMutation(internal.orders.recordWebhookPayment, {
        slug: url.searchParams.get("shop") ?? "",
        code: String(b.TransID),
        amount: Number(b.TransAmount),
        payer: [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(" ") || undefined,
        phone: String(b.MSISDN ?? "").replace(/\D/g, "") || undefined,
        billRef: b.BillRefNumber ? String(b.BillRefNumber) : undefined,
      });
    }
    return Response.json({ ResultCode: 0, ResultDesc: "Accepted" });
  }),
});

export default http;
