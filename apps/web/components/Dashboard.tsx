"use client";
import { useEffect, useState } from "react";
import { Copy, ExternalLink, MessageCircle, Minus, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  matchPayment, money, parseMpesaSms, priceList, templates, waLink,
  STATUS_FLOW, STATUS_LABEL, type Order, type ParsedOrder, type Shop,
} from "@chatduka/core";
import type { ShopApi } from "@/lib/shop-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import Chats from "@/components/Chats";

export default function Dashboard({ api, account }: { api: ShopApi; account?: React.ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = api.orders.find((o) => o.id === openId) ?? null;
  const needYou = api.conversations.filter((c) => c.needsOwner).length;
  const answering = api.shop.autoReply !== false;

  return (
    <div className="min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-3 px-4 pt-5 pb-4">
          <div>
            <p className="font-display text-xl">ChatDuka</p>
            <h1 className="font-display text-4xl leading-none sm:text-5xl">{api.shop.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="bg-primary-foreground/15 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-white" checked={answering} onChange={(e) => api.setShopAutoReply(e.target.checked)} />
              {answering ? "ChatDuka is answering customers" : "ChatDuka is off"}
            </label>
            <Button asChild variant="secondary">
              <a href={`/s/${api.shop.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> Catalog link</a>
            </Button>
            {account}
          </div>
        </div>
        {api.mode === "demo" && (
          <p className="mx-auto max-w-6xl px-4 pb-3 text-sm opacity-90">Demo mode: sample shop, saved in this browser only.</p>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Tabs defaultValue="chats">
          <TabsList className="mb-4">
            <TabsTrigger value="chats">Chats{needYou > 0 && <Badge variant="destructive" className="ml-1">{needYou}</Badge>}</TabsTrigger>
            <TabsTrigger value="orders">Orders</TabsTrigger>
            <TabsTrigger value="catalog">Catalog</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="chats"><Chats api={api} /></TabsContent>
          <TabsContent value="orders"><Orders api={api} onOpen={(o) => setOpenId(o.id)} /></TabsContent>
          <TabsContent value="catalog"><Catalog api={api} /></TabsContent>
          <TabsContent value="payments"><Payments api={api} /></TabsContent>
          <TabsContent value="settings"><Settings shop={api.shop} onSave={api.saveShop} /></TabsContent>
        </Tabs>
      </main>

      <OrderSheet order={open} shop={api.shop} onClose={() => setOpenId(null)} api={api} />
    </div>
  );
}

/* ---------------- Orders ---------------- */

function Orders({ api, onOpen }: { api: ShopApi; onOpen: (o: Order) => void }) {
  const data = api;
  const today = new Date().toDateString();
  const sales = data.orders.filter((o) => o.payment && new Date(o.payment.at).toDateString() === today).reduce((s, o) => s + (o.payment?.amount ?? o.total), 0);
  const owed = data.orders.filter((o) => o.status === "new" || o.status === "awaiting_payment");
  const toDeliver = data.orders.filter((o) => o.status === "paid" || o.status === "out_for_delivery").length;
  const cur = data.shop.currency;

  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Paid today" value={money(sales, cur)} />
        <Stat label={`Unpaid (${owed.length})`} value={money(owed.reduce((s, o) => s + o.total, 0), cur)} accent />
        <Stat label="To deliver" value={String(toDeliver)} />
      </div>
      <div className="flex snap-x gap-3 overflow-x-auto pb-2">
        {STATUS_FLOW.map((st) => {
          const list = data.orders.filter((o) => o.status === st);
          return (
            <section key={st} className="w-64 flex-none snap-start">
              <h2 className="mb-2 flex justify-between font-semibold">{STATUS_LABEL[st]} <span className="text-muted-foreground">{list.length}</span></h2>
              <div className="grid gap-2">
                {list.map((o) => (
                  <button key={o.id} onClick={() => onOpen(o)}
                    className="bg-card hover:border-primary rounded-xl border p-3 text-left transition-colors">
                    <div className="text-muted-foreground flex justify-between text-sm"><span>{o.code}</span><span>{timeAgo(o.createdAt)}</span></div>
                    <div className="font-semibold">{o.customer}</div>
                    <div className="text-muted-foreground text-sm">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</div>
                    <div className="mt-1 font-semibold">{money(o.total, cur)}</div>
                  </button>
                ))}
                {!list.length && <p className="text-muted-foreground text-sm">None</p>}
              </div>
            </section>
          );
        })}
      </div>
      <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">Got an order in a chat ChatDuka doesn&apos;t see? Paste it</summary>
        <div className="mt-3"><PasteChat api={api} onCreated={(id) => { const o = api.orders.find((x) => x.id === id); if (o) onOpen(o); }} /></div>
      </details>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <Card className="gap-1 py-3">
      <CardContent className="px-3">
        <div className="text-muted-foreground text-sm">{label}</div>
        <div className={`font-display text-2xl sm:text-3xl ${accent ? "text-primary" : ""}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function PasteChat({ api, onCreated }: { api: ShopApi; onCreated: (id: string) => void }) {
  const data = api;
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<(ParsedOrder & { engine?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const read = async () => {
    setBusy(true); setErr("");
    try { setDraft(await api.readChat(text)); }
    catch (e) { setErr(e instanceof Error ? e.message : "Couldn't read that chat"); }
    finally { setBusy(false); }
  };

  const create = async () => {
    if (!draft) return;
    setBusy(true); setErr("");
    try {
      const id = await api.createOrder({
        customer: draft.customer || "Customer", phone: draft.phone, deliveryArea: draft.deliveryArea,
        items: draft.items, notes: draft.notes, chat: text,
      });
      setText(""); setDraft(null);
      onCreated(id);
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't create the order"); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-2xl"><Label htmlFor="chat" className="text-2xl">Paste a customer&apos;s chat</Label></CardTitle>
        <CardDescription>WhatsApp exports, Instagram DMs, English or Swahili. Check the draft before you create the order.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Textarea id="chat" className="min-h-28" value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Hi! 2 black sesame and one mango cake, deliver to Kilimani. Jane 0712 345 678" />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!text.trim() || busy} onClick={read}><Sparkles /> {busy ? "Reading…" : "Turn into an order"}</Button>
          {draft?.engine && <span className="text-muted-foreground text-sm">{draft.engine === "claude" ? "Read by Claude" : "Read by the built-in reader"}</span>}
          {err && <span className="text-destructive text-sm">{err}</span>}
        </div>

        {draft && (
          <div className="grid gap-3 border-t pt-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <Input aria-label="Customer" value={draft.customer ?? ""} onChange={(e) => setDraft({ ...draft, customer: e.target.value })} placeholder="Customer" />
              <Input aria-label="Phone" inputMode="tel" value={draft.phone ?? ""} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="2547…" />
              <NativeSelect aria-label="Delivery area" value={draft.deliveryArea ?? ""} onChange={(e) => setDraft({ ...draft, deliveryArea: e.target.value || undefined })}>
                <option value="">Pickup</option>
                {data.shop.deliveryAreas.map((a) => <option key={a.name} value={a.name}>{a.name} (+{a.fee})</option>)}
              </NativeSelect>
            </div>
            {data.products.filter((p) => p.active).map((p) => {
              const q = draft.items.find((i) => i.productId === p.id)?.qty ?? 0;
              const set = (n: number) => setDraft({ ...draft, items: [...draft.items.filter((i) => i.productId !== p.id), ...(n > 0 ? [{ productId: p.id, qty: n }] : [])] });
              return (
                <div key={p.id} className={`flex items-center justify-between gap-2 ${q ? "" : "opacity-50"}`}>
                  <span>{p.name} <span className="text-muted-foreground">{money(p.price, data.shop.currency)}</span>
                    {p.stock < q && <Badge variant="destructive" className="ml-2">only {p.stock} left</Badge>}</span>
                  <span className="flex items-center gap-1">
                    <Button variant="outline" size="icon" onClick={() => set(Math.max(0, q - 1))} aria-label={`Less ${p.name}`}><Minus /></Button>
                    <span className="w-6 text-center">{q}</span>
                    <Button variant="outline" size="icon" onClick={() => set(q + 1)} aria-label={`More ${p.name}`}><Plus /></Button>
                  </span>
                </div>
              );
            })}
            {draft.unmatched.length > 0 && <p className="text-destructive text-sm">Not in your catalog: {draft.unmatched.join("; ")}</p>}
            <div className="flex gap-2">
              <Button disabled={!draft.items.length || busy} onClick={create}>Create order</Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OrderSheet({ order, shop, onClose, api }: { order: Order | null; shop: Shop; onClose: () => void; api: ShopApi }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); }, [order?.id]);
  if (!order) return <Sheet open={false} onOpenChange={onClose} />;
  const idx = STATUS_FLOW.indexOf(order.status);
  const next = idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null;
  const replies: [string, string][] = [
    ["Confirm and how to pay", templates.confirm(shop, order)],
    ["Payment reminder", templates.reminder(shop, order)],
    ["Payment received", templates.paid(shop, order)],
    ["On the way", templates.out(shop, order)],
    ["Delivered, thank you", templates.delivered(shop, order)],
  ];
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetDescription>{order.code} · {STATUS_LABEL[order.status]}</SheetDescription>
          <SheetTitle className="font-display text-3xl">{order.customer}</SheetTitle>
          {order.phone && <p>+{order.phone}</p>}
        </SheetHeader>
        <div className="grid gap-4 px-5 pb-8">
          <ul className="grid gap-1">
            {order.items.map((i) => <li key={i.productId} className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{money(i.qty * i.price, shop.currency)}</span></li>)}
            {order.deliveryFee > 0 && <li className="flex justify-between"><span>Delivery, {order.deliveryArea}</span><span>{money(order.deliveryFee, shop.currency)}</span></li>}
            <li className="flex justify-between border-t pt-1 font-semibold"><span>Total</span><span>{money(order.total, shop.currency)}</span></li>
          </ul>
          {order.payment && <Badge variant="success">Paid {money(order.payment.amount, shop.currency)} · M-Pesa {order.payment.code}</Badge>}
          <div className="flex flex-wrap gap-2">
            {next && <Button onClick={() => api.setStatus(order.id, next)}>Move to {STATUS_LABEL[next]}</Button>}
            {order.status !== "cancelled" && order.status !== "delivered" && (
              <Button variant={sure ? "destructive" : "outline"}
                onClick={() => (sure ? api.setStatus(order.id, "cancelled") : setSure(true))}>
                {sure ? "Tap again to cancel" : "Cancel order"}
              </Button>
            )}
          </div>
          {order.conversationId && <p className="text-muted-foreground text-sm">ChatDuka messages {order.customer.split(" ")[0]} when the payment comes in and when you move this order along.</p>}
          <details open={!order.conversationId}>
          <summary className="cursor-pointer font-semibold">Send a message yourself</summary>
          <div className="mt-2 grid gap-2">
          {replies.map(([label, text]) => (
            <Card key={label} className="gap-2 py-3">
              <CardContent className="grid gap-2 px-3">
                <div className="font-semibold">{label}</div>
                <p className="text-muted-foreground text-sm whitespace-pre-line">{text}</p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(text)}><Copy /> Copy</Button>
                  {order.phone && (
                    <Button asChild variant="whatsapp" size="sm">
                      <a href={waLink(order.phone, text)} target="_blank" rel="noreferrer"><MessageCircle /> Open in WhatsApp</a>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          </div>
          </details>
          {order.chat && (<details><summary className="cursor-pointer">Original chat</summary><pre className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">{order.chat}</pre></details>)}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ---------------- Catalog ---------------- */

function Catalog({ api }: { api: ShopApi }) {
  const data = api;
  const fields = (p: ShopApi["products"][number]) => ({ name: p.name, price: p.price, stock: p.stock, aliases: p.aliases ?? [], active: p.active });
  const [form, setForm] = useState({ name: "", price: "", stock: "", aliases: "" });
  const list = priceList(data.shop, data.products);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="grid gap-2">
        {data.products.map((p) => (
          <Card key={p.id} className="py-3">
            <CardContent className="flex flex-wrap items-center gap-2 px-3">
              <Input className="min-w-40 flex-1" aria-label="Name" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && api.saveProduct({ ...fields(p), name: e.target.value }, p.id)} />
              <Input className="w-28" aria-label="Price" type="number" defaultValue={p.price} onBlur={(e) => +e.target.value !== p.price && api.saveProduct({ ...fields(p), price: +e.target.value }, p.id)} />
              <Input className="w-20" aria-label="Stock" type="number" defaultValue={p.stock} onBlur={(e) => +e.target.value !== p.stock && api.saveProduct({ ...fields(p), stock: +e.target.value }, p.id)} />
              <Label className="font-normal"><input type="checkbox" className="accent-primary size-4" checked={p.active} onChange={(e) => api.saveProduct({ ...fields(p), active: e.target.checked }, p.id)} /> Listed</Label>
              {p.stock <= 0 ? <Badge variant="destructive">Sold out</Badge> : p.stock <= 3 ? <Badge variant="secondary">Low stock</Badge> : null}
              <Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} onClick={() => api.deleteProduct(p.id)}><Trash2 /></Button>
            </CardContent>
          </Card>
        ))}
        <Card className="py-3">
          <CardContent className="px-3">
            <form className="grid gap-2 sm:grid-cols-[1fr_7rem_5rem]" onSubmit={async (e) => {
              e.preventDefault();
              if (!form.name.trim()) return;
              await api.saveProduct({ name: form.name.trim(), price: +form.price || 0, stock: +form.stock || 0, active: true,
                aliases: form.aliases.split(",").map((s) => s.trim()).filter(Boolean) });
              setForm({ name: "", price: "", stock: "", aliases: "" });
            }}>
              <Input placeholder="New product" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input placeholder="Price" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              <Input placeholder="Stock" type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              <Input className="sm:col-span-2" placeholder="Other names customers use, comma separated" value={form.aliases} onChange={(e) => setForm({ ...form, aliases: e.target.value })} />
              <Button type="submit"><Plus /> Add</Button>
            </form>
          </CardContent>
        </Card>
      </section>
      <Card>
        <CardHeader><CardTitle className="font-display text-2xl">Price list for WhatsApp</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <pre className="text-sm whitespace-pre-wrap">{list}</pre>
          <Button onClick={() => navigator.clipboard?.writeText(list)}><Copy /> Copy</Button>
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------- Payments ---------------- */

function Payments({ api }: { api: ShopApi }) {
  const data = api;
  const [err, setErr] = useState("");
  const [sms, setSms] = useState("");
  const pay = parseMpesaSms(sms);
  const dup = pay && data.orders.find((o) => o.payment?.code === pay.code);
  const matches = pay && !dup ? matchPayment(pay, data.orders) : [];
  const paid = data.orders.filter((o) => o.payment).slice(0, 20);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-2xl"><Label htmlFor="sms" className="text-2xl">Paste an M-Pesa message</Label></CardTitle>
          <CardDescription>ChatDuka reads the code, amount and payer, then finds the unpaid order that fits.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Textarea id="sms" value={sms} onChange={(e) => setSms(e.target.value)}
            placeholder="SLK4H7XQ2P Confirmed. Ksh1,800.00 received from JANE WANJIRU 0712345678 on 22/12/26 at 3:41 PM…" />
          {sms && !pay && <p className="text-destructive">That doesn&apos;t look like an M-Pesa confirmation.</p>}
          {err && <p className="text-destructive">{err}</p>}
          {pay && (
            <div className="grid gap-2">
              <p><b>{money(pay.amount, data.shop.currency)}</b> from {pay.payer ?? "unknown"} · {pay.code}</p>
              {dup && <p className="text-destructive">Already recorded on {dup.code}.</p>}
              {!dup && matches.length === 0 && <p>No unpaid order fits this payment.</p>}
              {matches.slice(0, 3).map(({ order, score }, k) => (
                <div key={order.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                  <span>{order.code} · {order.customer} · {money(order.total, data.shop.currency)} {k === 0 && score >= 60 && <Badge variant="success">best match</Badge>}</span>
                  <Button onClick={async () => {
                    setErr("");
                    try { await api.markPaid(order.id, { ...pay, at: new Date().toISOString() }); setSms(""); }
                    catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save the payment"); }
                  }}>Mark paid</Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <section>
        <h2 className="font-display text-2xl">Recent payments</h2>
        <ul className="mt-2 grid gap-1">
          {paid.map((o) => <li key={o.id} className="flex justify-between border-b py-2"><span>{o.payment!.code} · {o.customer}</span><span>{money(o.payment!.amount, data.shop.currency)}</span></li>)}
          {!paid.length && <li className="text-muted-foreground">None yet.</li>}
        </ul>
      </section>
    </div>
  );
}

/* ---------------- Settings ---------------- */

function Settings({ shop, onSave }: { shop: Shop; onSave: (s: Shop) => Promise<void> }) {
  const [s, setS] = useState(shop);
  const [areas, setAreas] = useState(shop.deliveryAreas.map((a) => `${a.name} - ${a.fee}`).join("\n"));
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const field = (k: "name" | "slug" | "whatsapp" | "mpesaNumber" | "mpesaAccount" | "waPhoneNumberId", label: string) => (
    <div className="grid gap-2">
      <Label htmlFor={`s-${k}`}>{label}</Label>
      <Input id={`s-${k}`} value={String(s[k] ?? "")} onChange={(e) => setS({ ...s, [k]: e.target.value })} />
    </div>
  );
  return (
    <Card className="max-w-xl">
      <CardContent>
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const deliveryAreas = areas.split("\n").map((l) => l.match(/^(.+?)\s*[-:]\s*(\d+)\s*$/)).filter(Boolean).map((m) => ({ name: m![1].trim(), fee: +m![2] }));
          setErr(""); setSaved(false);
          try {
            await onSave({ ...s, whatsapp: s.whatsapp.replace(/\D/g, "").replace(/^0(?=[17])/, "254"), deliveryAreas });
            setSaved(true);
          } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't save"); }
        }}>
          {field("name", "Shop name")}
          {field("slug", "Catalog link name")}
          {field("whatsapp", "WhatsApp number (e.g. 254712345678)")}
          <div className="grid gap-2">
            <Label htmlFor="s-type">M-Pesa</Label>
            <NativeSelect id="s-type" value={s.mpesaType} onChange={(e) => setS({ ...s, mpesaType: e.target.value as Shop["mpesaType"] })}>
              <option value="till">Buy Goods (Till)</option><option value="paybill">Paybill</option>
            </NativeSelect>
          </div>
          {field("mpesaNumber", s.mpesaType === "till" ? "Till number" : "Paybill number")}
          {s.mpesaType === "paybill" && field("mpesaAccount", "Account (blank means the order code)")}
          <div className="grid gap-2">
            <Label htmlFor="s-areas">Delivery areas, one per line as Area - fee</Label>
            <Textarea id="s-areas" className="min-h-28" value={areas} onChange={(e) => setAreas(e.target.value)} />
          </div>
          <div className="grid gap-1">
            {field("waPhoneNumberId", "WhatsApp Business Platform phone number ID")}
            <p className="text-muted-foreground text-sm">From WhatsApp Manager, under your number. Leave blank until your number is connected; the test chat works without it.</p>
          </div>
          <div className="flex items-center gap-3"><Button type="submit">Save</Button>{saved && <span className="text-whatsapp">Saved</span>}{err && <span className="text-destructive">{err}</span>}</div>
        </form>
      </CardContent>
    </Card>
  );
}

function timeAgo(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
