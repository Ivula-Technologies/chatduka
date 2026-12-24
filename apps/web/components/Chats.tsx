"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, Hand, Send, Sparkles, UserRound } from "lucide-react";
import type { ChatMessage, Conversation } from "@chatduka/core";
import type { ShopApi } from "@/lib/shop-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

/** A chat drawn like WhatsApp: customer on the left, the shop (ChatDuka or the owner) on the right. */
export function Thread({ messages, mine = "shop" }: { messages: ChatMessage[]; mine?: "shop" | "customer" }) {
  const end = useRef<HTMLDivElement>(null);
  // Braces matter: newer browsers return a Promise from scrollIntoView, and React would call it as a cleanup.
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  return (
    <div className="grid content-start gap-2">
      {messages.map((m) => {
        const right = mine === "shop" ? m.role !== "customer" : m.role === "customer";
        return (
          <div key={m.id} className={`flex ${right ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line shadow-xs ${
              right ? "bg-whatsapp/15 rounded-br-sm" : "bg-card rounded-bl-sm border"}`}>
              {mine === "shop" && m.role !== "customer" && (
                <div className="text-muted-foreground mb-0.5 flex items-center gap-1 text-xs">
                  {m.role === "bot" ? <><Bot className="size-3" /> ChatDuka</> : <><UserRound className="size-3" /> You</>}
                </div>
              )}
              {m.text}
              {m.failed && <div className="text-destructive mt-1 text-xs">Not delivered</div>}
            </div>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

const channelLabel: Record<Conversation["channel"], string> = { whatsapp: "WhatsApp", instagram: "Instagram", web: "Test chat" };

/** The owner's inbox. ChatDuka answers; the owner only steps in on chats marked "Needs you". */
export default function Chats({ api }: { api: ShopApi }) {
  const sorted = [...api.conversations].sort((a, b) => Number(b.needsOwner) - Number(a.needsOwner) || b.lastAt.localeCompare(a.lastAt));
  const [openId, setOpenId] = useState<string | null>(sorted[0]?.id ?? null);
  const open = api.conversations.find((c) => c.id === openId) ?? null;
  const messages = api.useMessages(openId) ?? [];
  const [text, setText] = useState("");
  const [test, setTest] = useState("");
  const [busy, setBusy] = useState(false);
  const paused = open?.pausedUntil && open.pausedUntil > Date.now();
  const services = api.shop.kind === "services";
  // A new chat opened: start with an empty reply box.
  useEffect(() => { setText(""); }, [openId]);

  const sendTest = async () => {
    if (!test.trim()) return;
    setBusy(true);
    try { const id = await api.sendAsCustomer(test.trim()); if (id) setOpenId(id); setTest(""); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className="grid min-w-0 content-start gap-2">
        <Card className="py-3">
          <CardContent className="grid gap-2 px-3">
            <p className="text-sm font-semibold">Try it as a customer</p>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendTest(); }}>
              <Input className="min-w-0" value={test} onChange={(e) => setTest(e.target.value)} placeholder={services ? "How much is …?" : "Nataka banana bread mbili…"} aria-label="Message as a customer" />
              <Button type="submit" size="icon" disabled={busy || !test.trim()} aria-label="Send"><Send /></Button>
            </form>
          </CardContent>
        </Card>
        {sorted.map((c) => (
          <button key={c.id} onClick={() => setOpenId(c.id)}
            className={`bg-card min-w-0 overflow-hidden rounded-xl border p-3 text-left transition-colors ${c.id === openId ? "border-primary" : "hover:border-primary/50"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{c.name || `+${c.contact}`}</span>
              {c.needsOwner ? <Badge variant="destructive">Needs you</Badge>
                : !c.autoReply ? <Badge variant="secondary">You&apos;re replying</Badge>
                : <Badge variant="success">ChatDuka</Badge>}
            </div>
            <div className="text-muted-foreground truncate text-sm">{c.lastText}</div>
            <div className="text-muted-foreground text-xs">{channelLabel[c.channel]}</div>
          </button>
        ))}
        {!sorted.length && <p className="text-muted-foreground text-sm">No chats yet. When a customer writes on WhatsApp, ChatDuka answers and the chat shows up here.</p>}
      </aside>

      {open ? (
        <section className="grid min-h-[60vh] min-w-0 grid-rows-[auto_1fr_auto] gap-3 rounded-xl border p-3">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl leading-none">{open.name || `+${open.contact}`}</h2>
              <p className="text-muted-foreground text-sm">{channelLabel[open.channel]}{open.channel === "whatsapp" ? ` · +${open.contact}` : ""}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-primary size-4" checked={open.autoReply}
                onChange={(e) => api.setChatAutoReply(open.id, e.target.checked)} />
              ChatDuka answers this chat
            </label>
          </header>
          <div className="bg-muted/40 max-h-[60vh] overflow-y-auto rounded-lg p-3"><Thread messages={messages} /></div>
          <footer className="grid gap-2">
            {open.needsOwner && (
              <div className="bg-destructive/10 flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 text-sm">
                <span><Hand className="mr-1 inline size-4" />{open.reason ?? "ChatDuka handed this chat to you."} Reply below, or let ChatDuka carry on.</span>
                <Button size="sm" variant="outline" onClick={() => api.handBack(open.id)}>Let ChatDuka carry on</Button>
              </div>
            )}
            {open.needsOwner && open.suggestion && (
              <div className="grid gap-2 rounded-lg border border-dashed p-2 text-sm">
                <span className="text-muted-foreground flex items-center gap-1"><Sparkles className="size-4" /> Suggested reply. Check it, change what you need, then send.</span>
                <p className="whitespace-pre-line">{open.suggestion}</p>
                <div><Button size="sm" variant="outline" onClick={() => setText(open.suggestion!)}>Use this reply</Button></div>
              </div>
            )}
            {paused && <p className="text-muted-foreground text-sm">You replied from your phone, so ChatDuka is waiting in this chat for two hours.</p>}
            {!open.autoReply && !open.needsOwner && (
              <p className="text-muted-foreground text-sm">ChatDuka is quiet in this chat. <button className="underline" onClick={() => api.handBack(open.id)}>Let ChatDuka carry on</button></p>
            )}
            <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (!text.trim() || text.includes("___")) return; await api.ownerReply(open.id, text.trim()); setText(""); }}>
              <Textarea className="min-h-10" rows={text.length > 80 ? 3 : 1} value={text} onChange={(e) => setText(e.target.value)}
                placeholder={services ? "Reply as the business" : "Reply as the shop"} aria-label="Your reply" />
              <Button type="submit" disabled={!text.trim() || text.includes("___")}><Send /> Send</Button>
            </form>
            {text.includes("___") && <p className="text-muted-foreground text-sm">Fill in the blank (___) before you send.</p>}
          </footer>
        </section>
      ) : <div />}
    </div>
  );
}
