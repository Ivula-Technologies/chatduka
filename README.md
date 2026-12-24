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
4. **M-Pesa:** register `https://<deployment>.convex.site/mpesa/confirmation?shop=<slug>&secret=<MPESA_WEBHOOK_SECRET>` as the C2B confirmation URL in Safaricom Daraja.
5. **Website:** live at https://chatduka.ivulatechnologies.com, run by cPanel from this repo's `cpanel` branch. To update it, run `npm run deploy:cpanel` with the production `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` set. Then in cPanel open Git Version Control > chatduka > Pull or Deploy > Update from Remote, then Deploy HEAD Commit, which restarts the site (the Restart button in Setup Node.js App doesn't). Don't press Run NPM Install: the branch already holds everything.
6. **Phone app:** `npm run dev:mobile`, then build with EAS when ready for the stores.

**Deploying the backend from GitHub (no local command):** in the Convex dashboard for the `chatduka` project, create the production deployment, set `CLERK_JWT_ISSUER_DOMAIN` there (Settings > Environment variables), then generate a production deploy key (Settings > Deploy key). Save it in GitHub as the repository secret `CONVEX_DEPLOY_KEY` (Settings > Secrets and variables > Actions). The `Deploy Convex backend` workflow then pushes `convex/` on every change to `main`; run it once by hand from the Actions tab for the first deploy.

`convex/_generated` is committed so the apps typecheck before the first `npx convex dev`; that command regenerates it.

## Next steps

- WhatsApp Business Platform (Cloud API) inbox, so chats arrive without pasting
- M-Pesa STK Push from an order ("send payment prompt")
- Catalog and settings screens in the phone app
- Product photos (Convex file storage)
