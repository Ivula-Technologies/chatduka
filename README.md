# ChatDuka

"Shopify for shops that sell through chat." Small shops take orders in WhatsApp and Instagram DMs and get paid by M-Pesa, with no website. ChatDuka is the counter behind the chat:

- **Paste a chat, get an order.** Reads English, Swahili number words ("mbili", "tatu") and WhatsApp exports. With `ANTHROPIC_API_KEY` set in Convex, Claude reads messier chats; otherwise the built-in reader runs.
- **Paste an M-Pesa SMS, mark the right order paid.** Matches by amount, phone and name.
- **One-tap replies**: confirmation with Till/Paybill instructions, payment reminder, "on the way", "delivered".
- **Order board**: New, Awaiting payment, Paid, Out for delivery, Delivered. Stock goes down on order and back on cancel.
- **Catalog link** (`/s/<slug>`): customers tap items and "Order on WhatsApp"; the order is saved and WhatsApp opens with it typed.
- **M-Pesa webhook**: Daraja C2B confirmations mark orders paid on their own.
- **Phone app** for the shop owner (Expo / React Native, iOS and Android).

## Stack

| Layer | Tool |
| --- | --- |
| Backend and database | [Convex](https://convex.dev) (`convex/`), shared by the website and the phone app |
| Sign-in | [Clerk](https://clerk.com) |
| Website | Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui (`apps/web`) |
| Phone app | React Native with Expo (`apps/mobile`) |
| Email | Resend, called from a Convex action |
| Hosting | cPanel Node.js app (website), EAS (phone app) |

```
convex/          backend: schema, queries, mutations, chat reader, M-Pesa webhook, email
packages/core/   shared logic: chat-to-order reader, M-Pesa SMS matcher, message templates (+ tests)
apps/web/        Next.js website: owner dashboard and customer catalog
apps/mobile/     Expo app for the shop owner
```

Convex is the parent: both apps read and write the same data, so an order made on the phone shows on the website at once.

## Run it

```bash
npm install
npm test               # parser + M-Pesa tests
npm run dev:web        # http://localhost:3000, demo mode until Convex + Clerk are set
```

With no Convex or Clerk keys the website runs in **demo mode**: a sample bakery saved in your browser.

## Go live

1. **Convex:** `npx convex dev` from the repo root. It creates the project, pushes `convex/` and writes `NEXT_PUBLIC_CONVEX_URL` to `.env.local` (copy it into `apps/web/.env.local` and `apps/mobile/.env` as `EXPO_PUBLIC_CONVEX_URL`).
2. **Clerk:** create an application, add a JWT template named `convex`, and set `CLERK_JWT_ISSUER_DOMAIN` in the Convex dashboard. Put `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `apps/web/.env.local` (no secret key is needed), and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` in `apps/mobile/.env`.
3. **Optional, in the Convex dashboard:** `ANTHROPIC_API_KEY` (smarter chat reading), `RESEND_API_KEY` + `RESEND_FROM` + `SITE_URL` (email on catalog orders), `MPESA_WEBHOOK_SECRET`.
4. **M-Pesa:** each shop has its own confirmation address. Get it with `npx convex run --prod shops:mpesaUrl '{"slug":"<catalog link name>"}'` and register it as that Till or Paybill's C2B confirmation URL in Safaricom Daraja. Keep it private: whoever has it can confirm payments for that shop, and only that shop.
5. **Website:** live at https://chatduka.ivulatechnologies.com, run by cPanel from this repo's `cpanel` branch. To update it, run `npm run deploy:cpanel` with the production `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` set. Then in cPanel open Git Version Control > chatduka > Pull or Deploy > Update from Remote, then restart the app in Setup Node.js App. Don't press Run NPM Install: the branch already holds everything.
6. **Phone app:** `npm run dev:mobile`, then build with EAS when ready for the stores.

**Deploying the backend from GitHub (no local command):** in the Convex dashboard for the `chatduka` project, create the production deployment, set `CLERK_JWT_ISSUER_DOMAIN` there (Settings > Environment variables), then generate a production deploy key (Settings > Deploy key). Save it in GitHub as the repository secret `CONVEX_DEPLOY_KEY` (Settings > Secrets and variables > Actions). The `Deploy Convex backend` workflow then pushes `convex/` on every change to `main`; run it once by hand from the Actions tab for the first deploy.

`convex/_generated` is committed so the apps typecheck before the first `npx convex dev`; that command regenerates it.

## Automatic replies

ChatDuka answers a shop's customers by itself. A customer writes; ChatDuka replies from the shop's own price list, stock and delivery areas, in English, Swahili or a mix; puts the order on the board; and sends the shop's M-Pesa details. When the customer asks for a person, complains, wants to cancel a placed order, sends a photo or voice note, or writes something ChatDuka can't read twice in a row, it stops in that chat and marks it **Needs you**. The owner can switch replies off for one chat or for the whole shop. When the owner moves an order along, ChatDuka tells the customer (payment received, on the way, delivered).

- **Try it without WhatsApp:** `/try` is a sample bakery you message as a customer, and the dashboard's Chats tab has a test box for your own shop. Both use the same reply engine (`packages/core/src/agent.ts`).
- **Claude (optional):** with `ANTHROPIC_API_KEY` in Convex, Claude reads messages the built-in engine can't, and answers simple questions from the shop's facts. Prices, stock and totals always come from the catalog, never from the model.

### Connect WhatsApp (WhatsApp Business Platform)

1. In Meta's developer site, create an app with the WhatsApp product, and add the shop's number in WhatsApp Manager. With *coexistence*, the shop keeps using the number in the WhatsApp Business app on its phone; ChatDuka goes quiet in a chat for two hours after the owner replies from the phone.
2. Webhook: callback URL `https://<deployment>.convex.site/whatsapp/webhook`, verify token = the `WHATSAPP_VERIFY_TOKEN` you choose. Subscribe to `messages` (and `smb_message_echoes` for coexistence).
3. Convex environment variables: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` (App settings > Basic), `WHATSAPP_ACCESS_TOKEN` (a permanent system user token with `whatsapp_business_messaging`). Optional `WHATSAPP_GRAPH_VERSION`.
4. In ChatDuka Settings, paste the number's **Phone number ID** from WhatsApp Manager.

Meta charges per reply sent through the platform (since 1 October 2026, after 1,000 free a month per number), so the shop needs a payment method in Meta Business. Replies only go out within 24 hours of the customer's last message; ChatDuka always answers inside that window.

Instagram: chats, the inbox and the engine already take a channel; sending is the next adapter in `convex/channels.ts`.

## Services businesses

In Settings, set **What ChatDuka answers for** to **Services** for a business that sells classes, websites, hosting, repairs or appointments instead of stock. The Catalog tab becomes **Services**: each service has a price (or none, for free), what the price is per, whether it's a starting price, whether it **needs a quote**, a sentence on what the client gets, how to start, and the questions ChatDuka asks before passing a booking on.

ChatDuka then says what each service costs and how to start, asks the business's own questions (and the client's name if WhatsApp didn't give one), and puts the booking on the **Bookings** board as New with the client's answers. A service that needs a quote goes to the owner as **Needs you**.

Whenever ChatDuka hands a chat over, in either version, it drafts a **suggested reply** the owner can use, change and send. Blanks (`___`) mark what only the owner can fill in, like a quoted price, and Send stays off until they're filled. With `ANTHROPIC_API_KEY` set, Claude writes the draft from the chat and the catalog; without it, ChatDuka uses a short template. Nothing is ever sent without the owner pressing Send.

Try it at `/try?sample=services` (a sample salon).

### A separate WhatsApp number

Use a number that isn't on WhatsApp now (or delete WhatsApp from it first): a number registered on the Cloud API can't also be used in the WhatsApp or WhatsApp Business app, and friends and family would otherwise get ChatDuka's replies. Then:

1. In Meta's developer site, open the WhatsApp app used for ChatDuka and add the phone number to the business portfolio.
2. Verify it with the code Meta sends by SMS or voice call, set the display name (Meta may review it) and set a six-digit two-step PIN.
3. Register the number for the Cloud API, and confirm it shows as Connected.
4. Add a payment method in WhatsApp Manager. Each number gets 1,000 free replies a month; after that, replies cost about US$0.004 each in Kenya, and without a payment method replies stop when the free ones run out.
5. Copy the number's Phone number ID into ChatDuka's Settings, and point the webhook at `https://<deployment>.convex.site/whatsapp/webhook` with the same Convex env vars as in Automatic replies.

New business portfolios can register two numbers at first.

## Next steps

- WhatsApp Business Platform (Cloud API) inbox, so chats arrive without pasting
- M-Pesa STK Push from an order ("send payment prompt")
- Catalog and settings screens in the phone app
- Product photos (Convex file storage)
