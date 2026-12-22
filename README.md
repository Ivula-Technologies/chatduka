# ChatDuka

"Shopify for shops that sell through chat." Small shops in Nairobi (and everywhere) take orders in WhatsApp and Instagram DMs and get paid by M-Pesa, with no website. ChatDuka is the counter behind the chat:

- **Paste a chat, get an order.** Reads English, Swahili number words ("mbili", "tatu"), WhatsApp exports, and the shop's own catalog names. With `ANTHROPIC_API_KEY` set, Claude reads messier chats (Sheng, changes mid-chat); without it, the offline rule reader runs.
- **Paste an M-Pesa SMS, mark the right order paid.** Matches by amount, phone and name.
- **One-tap replies**: order confirmation with Till/Paybill instructions, payment reminder, "on the way", "delivered". Opens WhatsApp with the text ready.
- **Order board**: New, Awaiting payment, Paid, Out for delivery, Delivered. Stock goes down on order and back on cancel.
- **Catalog link** (`/s/<slug>`): customers tap items and "Order on WhatsApp"; the chat opens with the order typed, and the shop can read it straight back in.
- **M-Pesa webhook** (`/api/mpesa/confirmation`): Daraja C2B confirmations mark orders paid on their own.

## Stack

Next.js (App Router) + TypeScript, Tailwind CSS + shadcn/ui, Supabase (Postgres, Auth), Resend for email, Vercel for hosting. Claude (Anthropic API) is optional for chat reading.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # parser + M-Pesa tests
```

With no env vars it runs in **demo mode**: a sample bakery, saved in your browser.

## Go live

1. Create a Supabase project, run `supabase/schema.sql`, turn on email sign-in.
2. Copy `.env.example` to `.env.local` and fill in the Supabase keys.
3. Optional: `ANTHROPIC_API_KEY` for smarter chat reading, and `RESEND_API_KEY` + `RESEND_FROM` to email you each catalog order.
4. Optional: register `https://<domain>/api/mpesa/confirmation?shop=<slug>&secret=<MPESA_WEBHOOK_SECRET>` as the C2B confirmation URL in Safaricom Daraja.
5. Deploy to Vercel.

## Code map

| Path | What it does |
| --- | --- |
| `lib/parser.ts` | Chat to draft order (offline) |
| `lib/mpesa.ts` | M-Pesa SMS reader and order matcher |
| `lib/messages.ts` | Reply templates, price list, wa.me links |
| `lib/store.ts` | Data layer: Supabase or localStorage |
| `components/ui/*` | shadcn/ui components (button, card, input, sheet, tabs, badge…) |
| `lib/server/email.ts` | Resend: new-order email to the shop owner |
| `components/Dashboard.tsx` | Owner's counter: orders, catalog, payments, settings |
| `app/s/[slug]` | Customer catalog |
| `app/api/parse` | Chat reader API (Claude + fallback) |
| `app/api/orders` | Storefront checkout, server-side prices |
| `app/api/mpesa/confirmation` | Daraja C2B webhook |

## Next steps

- WhatsApp Business Platform (Cloud API) inbox, so chats arrive without pasting
- M-Pesa STK Push from the order ("send payment prompt")
- Rider assignment and delivery tracking link
- Product photos (Supabase Storage)
