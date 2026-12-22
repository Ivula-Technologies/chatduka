"use client";
import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, MessageCircle, Minus, Plus, Sparkles, Trash2 } from "lucide-react";
import { getStore, newId, newOrderCode, type ShopData } from "@/lib/store";
import { parseChat } from "@/lib/parser";
import { matchPayment, parseMpesaSms } from "@/lib/mpesa";
import { money, priceList, templates, waLink } from "@/lib/messages";
import { STATUS_FLOW, STATUS_LABEL, type Order, type ParsedOrder, type Product, type Shop } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export default function Dashboard() {
  const store = useMemo(() => getStore(), []);
  const [data, setData] = useState<ShopData | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    store.load().then((d) => (d ? setData(d) : setNeedsLogin(true)));
  }, [store]);

  if (needsLogin) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p>Sign in to open your shop.</p>
        <Button asChild className="mt-4"><a href="/login">Sign in</a></Button>
      </main>
    );
  }
  if (!data) return <main className="p-6">Loading your shop…</main>;

  const open = data.orders.find((o) => o.id === openId) ?? null;

  const saveOrder = async (o: Order) => {
    setData((d) => d && { ...d, orders: [o, ...d.orders.filter((x) => x.id !== o.id)] });
    await store.saveOrder(o);
  };
  const saveProduct = async (p: Product) => {
    setData((d) => d && { ...d, products: d.products.some((x) => x.id === p.id) ? d.products.map((x) => (x.id === p.id ? p : x)) : [...d.products, p] });
    await store.saveProduct(p);
  };
  const adjustStock = async (o: Order, sign: 1 | -1) => {
    for (const it of o.items) {
      const p = data.products.find((x) => x.id === it.productId);
      if (p) await saveProduct({ ...p, stock: Math.max(0, p.stock + sign * it.qty) });
    }
  };

  return (
    <div className="min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-3 px-4 pt-5 pb-4">
          <div>
            <p className="font-display text-xl">ChatDuka</p>
            <h1 className="font-display text-4xl leading-none sm:text-5xl">{data.shop.name}</h1>
          </div>
          <Button asChild variant="secondary">
            <a href={`/s/${data.shop.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> Catalog link</a>
          </Button>
        </div>
        {store.mode === "local" && (
          <p className="mx-auto max-w-6xl px-4 pb-3 text-sm opacity-90">Demo mode: sample shop, saved in this browser only.</p>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Tabs defaultValue="orders">
          <TabsList className="mb-4">
            <TabsTrigger value="orders">Orders</TabsTrigger>
            <TabsTrigger value="catalog">Catalog</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="orders">
            <Orders data={data} onOpen={(o) => setOpenId(o.id)}
              onCreate={async (o) => { await saveOrder(o); await adjustStock(o, -1); setOpenId(o.id); }} />
          </TabsContent>
          <TabsContent value="catalog">
            <Catalog data={data} onSave={saveProduct}
              onDelete={async (id) => { setData({ ...data, products: data.products.filter((p) => p.id !== id) }); await store.deleteProduct(id); }} />
          </TabsContent>
          <TabsContent value="payments"><Payments data={data} onPaid={saveOrder} /></TabsContent>
          <TabsContent value="settings">
            <Settings shop={data.shop} onSave={async (s) => { setData({ ...data, shop: s }); await store.saveShop(s); }} />
          </TabsContent>
        </Tabs>
      </main>

      <OrderSheet order={open} shop={data.shop} onClose={() => setOpenId(null)}
        onChange={async (o) => {
          if (open && o.status === "cancelled" && open.status !== "cancelled") await adjustStock(o, 1);
          await saveOrder({ ...o, updatedAt: new Date().toISOString() });
        }} />
    </div>
  );
}

/* ---------------- Orders ---------------- */

function Orders({ data, onOpen, onCreate }: { data: ShopData; onOpen: (o: Order) => void; onCreate: (o: Order) => Promise<void> }) {
  const today = new Date().toDateString();
  const sales = data.orders.filter((o) => o.payment && new Date(o.updatedAt).toDateString() === today).reduce((s, o) => s + (o.payment?.amount ?? o.total), 0);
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
      <PasteChat data={data} onCreate={onCreate} />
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

function PasteChat({ data, onCreate }: { data: ShopData; onCreate: (o: Order) => Promise<void> }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<(ParsedOrder & { engine?: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async () => {
    setBusy(true);
    const local = () => ({ ...parseChat(text, data.products, data.shop.deliveryAreas, data.shop.name), engine: "rules" });
    try {
      const res = await fetch("/api/parse", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, products: data.products, areas: data.shop.deliveryAreas, shopName: data.shop.name }),
      });
      setDraft(res.ok ? await res.json() : local());
    } catch {
      setDraft(local());
    } finally { setBusy(false); }
  };

  const create = async () => {
    if (!draft) return;
    const items = draft.items.flatMap((i) => {
      const p = data.products.find((x) => x.id === i.productId);
      return p ? [{ productId: p.id, name: p.name, price: p.price, qty: i.qty }] : [];
    });
    const fee = data.shop.deliveryAreas.find((a) => a.name === draft.deliveryArea)?.fee ?? 0;
    const now = new Date().toISOString();
    await onCreate({
      id: newId(), shopId: data.shop.id, code: newOrderCode(data.orders), customer: draft.customer || "Customer",
      phone: draft.phone, items, deliveryArea: draft.deliveryArea, deliveryFee: fee,
      total: items.reduce((s, i) => s + i.price * i.qty, 0) + fee, status: "awaiting_payment",
      notes: draft.notes, source: "chat", chat: text, createdAt: now, updatedAt: now,
    });
    setText(""); setDraft(null);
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
          {draft?.engine && <span className="text-muted-foreground text-sm">{draft.engine === "claude" ? "Read by Claude" : "Read on the server rules"}</span>}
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
              <Button disabled={!draft.items.length} onClick={create}>Create order</Button>
              <Button variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OrderSheet({ order, shop, onClose, onChange }: { order: Order | null; shop: Shop; onClose: () => void; onChange: (o: Order) => Promise<void> }) {
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [order?.id]);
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
            {next && <Button onClick={() => onChange({ ...order, status: next })}>Move to {STATUS_LABEL[next]}</Button>}
            {order.status !== "cancelled" && order.status !== "delivered" && (
              <Button variant={sure ? "destructive" : "outline"}
                onClick={() => (sure ? onChange({ ...order, status: "cancelled" }) : setSure(true))}>
                {sure ? "Tap again to cancel" : "Cancel order"}
              </Button>
            )}
          </div>
          <h3 className="font-semibold">Replies</h3>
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
          {order.chat && (<details><summary className="cursor-pointer">Original chat</summary><pre className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">{order.chat}</pre></details>)}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ---------------- Catalog ---------------- */

function Catalog({ data, onSave, onDelete }: { data: ShopData; onSave: (p: Product) => Promise<void>; onDelete: (id: string) => Promise<void> }) {
  const [form, setForm] = useState({ name: "", price: "", stock: "", aliases: "" });
  const list = priceList(data.shop, data.products);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="grid gap-2">
        {data.products.map((p) => (
          <Card key={p.id} className="py-3">
            <CardContent className="flex flex-wrap items-center gap-2 px-3">
              <Input className="min-w-40 flex-1" aria-label="Name" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && onSave({ ...p, name: e.target.value })} />
              <Input className="w-28" aria-label="Price" type="number" defaultValue={p.price} onBlur={(e) => +e.target.value !== p.price && onSave({ ...p, price: +e.target.value })} />
              <Input className="w-20" aria-label="Stock" type="number" defaultValue={p.stock} onBlur={(e) => +e.target.value !== p.stock && onSave({ ...p, stock: +e.target.value })} />
              <Label className="font-normal"><input type="checkbox" className="accent-primary size-4" checked={p.active} onChange={(e) => onSave({ ...p, active: e.target.checked })} /> Listed</Label>
              {p.stock <= 0 ? <Badge variant="destructive">Sold out</Badge> : p.stock <= 3 ? <Badge variant="secondary">Low stock</Badge> : null}
              <Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} onClick={() => onDelete(p.id)}><Trash2 /></Button>
            </CardContent>
          </Card>
        ))}
        <Card className="py-3">
          <CardContent className="px-3">
            <form className="grid gap-2 sm:grid-cols-[1fr_7rem_5rem]" onSubmit={async (e) => {
              e.preventDefault();
              if (!form.name.trim()) return;
              await onSave({ id: newId(), shopId: data.shop.id, name: form.name.trim(), price: +form.price || 0, stock: +form.stock || 0, active: true,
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

function Payments({ data, onPaid }: { data: ShopData; onPaid: (o: Order) => Promise<void> }) {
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
          {pay && (
            <div className="grid gap-2">
              <p><b>{money(pay.amount, data.shop.currency)}</b> from {pay.payer ?? "unknown"} · {pay.code}</p>
              {dup && <p className="text-destructive">Already recorded on {dup.code}.</p>}
              {!dup && matches.length === 0 && <p>No unpaid order fits this payment.</p>}
              {matches.slice(0, 3).map(({ order, score }, k) => (
                <div key={order.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                  <span>{order.code} · {order.customer} · {money(order.total, data.shop.currency)} {k === 0 && score >= 60 && <Badge variant="success">best match</Badge>}</span>
                  <Button onClick={async () => {
                    await onPaid({ ...order, status: "paid", payment: { ...pay, at: new Date().toISOString() }, updatedAt: new Date().toISOString() });
                    setSms("");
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
  const field = (k: "name" | "slug" | "whatsapp" | "mpesaNumber" | "mpesaAccount", label: string) => (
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
          await onSave({ ...s, whatsapp: s.whatsapp.replace(/\D/g, "").replace(/^0(?=[17])/, "254"), deliveryAreas });
          setSaved(true);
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
          <div className="flex items-center gap-3"><Button type="submit">Save</Button>{saved && <span className="text-whatsapp">Saved</span>}</div>
        </form>
      </CardContent>
    </Card>
  );
}

function timeAgo(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
