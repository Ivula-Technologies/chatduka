"use client";
import { useState } from "react";
import Link from "next/link";
import { Hand, RotateCcw, Send } from "lucide-react";
import { money, STATUS_LABEL } from "@chatduka/core";
import { resetDemo, useDemoShop } from "@/lib/shop-api";
import { LIVE } from "@/lib/env";
import { Thread } from "@/components/Chats";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const SAMPLES = [
  "Hi",
  "Nataka banana bread mbili",
  "How much is the mango cake?",
  "2 black sesame cakes to Kilimani",
  "Yes",
  "I want a matcha cake",
  "Can I talk to a person?",
];

/**
 * A sample bakery anyone can message as a customer. ChatDuka's real reply engine answers in the browser;
 * the right side shows what the shop owner sees. Nothing is sent to WhatsApp.
 */
export default function TryChat() {
  const api = useDemoShop();
  const [text, setText] = useState("");
  const messages = api?.useMessages("try") ?? [];
  const chat = api?.conversations.find((c) => c.id === "try");
  const orders = api?.orders.filter((o) => o.conversationId === "try") ?? [];
  if (!api) return <main className="p-6">Loading…</main>;

  const send = async (t: string) => { if (t.trim()) { await api.sendAsCustomer(t.trim()); setText(""); } };

  return (
    <main className="min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-6xl px-4 py-6">
          <Link href="/" className="font-display text-xl">ChatDuka</Link>
          <h1 className="font-display mt-2 text-4xl leading-none sm:text-5xl">You&apos;re the customer. ChatDuka is the shop.</h1>
          <p className="mt-2 max-w-2xl opacity-90">Message {api.shop.name} the way you would on WhatsApp, in English or Swahili. ChatDuka answers from the shop&apos;s price list and stock, takes the order and asks for M-Pesa.</p>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="grid grid-rows-[auto_1fr_auto] gap-3 rounded-2xl border p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">{api.shop.name}</p>
              <p className="text-muted-foreground text-xs">Sample shop · answered by ChatDuka</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => { resetDemo(); location.reload(); }}><RotateCcw /> Start over</Button>
          </div>
          <div className="bg-muted/40 h-[55vh] overflow-y-auto rounded-xl p-3">
            {messages.length ? <Thread messages={messages} mine="customer" /> : (
              <p className="text-muted-foreground text-sm">Say hi, ask for the menu, or order something. Try one of the messages below.</p>
            )}
          </div>
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              {SAMPLES.map((s) => <Button key={s} variant="outline" size="sm" onClick={() => send(s)}>{s}</Button>)}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Your message" />
              <Button type="submit" variant="whatsapp" disabled={!text.trim()}><Send /> Send</Button>
            </form>
          </div>
        </section>

        <aside className="grid content-start gap-4">
          <Card>
            <CardHeader><CardTitle className="font-display text-2xl">What the shop owner sees</CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              {chat?.needsOwner ? (
                <p className="bg-destructive/10 rounded-lg p-2 text-sm"><Hand className="mr-1 inline size-4" />This chat is marked <b>Needs you</b>: {chat.reason}. ChatDuka has stopped replying here until the owner answers.</p>
              ) : <p className="text-muted-foreground text-sm">Nothing for the owner to do. ChatDuka is handling this chat.</p>}
              {orders.map((o) => (
                <div key={o.id} className="rounded-lg border p-3">
                  <div className="flex justify-between text-sm"><span className="font-semibold">{o.code}</span><Badge variant="secondary">{STATUS_LABEL[o.status]}</Badge></div>
                  <div className="text-sm">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</div>
                  <div className="text-sm">{o.deliveryArea ? `Delivery to ${o.deliveryArea}` : "Pickup"} · <b>{money(o.total, api.shop.currency)}</b></div>
                </div>
              ))}
              {!orders.length && <p className="text-muted-foreground text-sm">Orders from this chat show up here, on the owner&apos;s order board.</p>}
              {/* With real keys, /dashboard is the signed-in shop, not this sample. */}
              {!LIVE && <Button asChild variant="outline"><Link href="/dashboard">Open the owner&apos;s screen</Link></Button>}
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-sm">This sample runs in your browser and sends nothing to WhatsApp. A real shop connects its own WhatsApp Business number, and these replies go to its customers.</p>
        </aside>
      </div>
    </main>
  );
}
