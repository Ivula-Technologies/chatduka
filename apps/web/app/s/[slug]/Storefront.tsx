"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { MessageCircle, Minus, Plus } from "lucide-react";
import { demoData, money, storefrontMessage, waLink } from "@chatduka/core";
import { LIVE } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type CatalogShop = { name: string; whatsapp: string; currency: string; deliveryAreas: { name: string; fee: number }[] };
type CatalogProduct = { id: string; name: string; price: number; stock: number };
type Line = { productId: string; name: string; price: number; qty: number };

export default function Storefront({ slug }: { slug: string }) {
  return LIVE ? <LiveCatalog slug={slug} /> : <DemoCatalog />;
}

function LiveCatalog({ slug }: { slug: string }) {
  const data = useQuery(api.shops.catalog, { slug });
  const place = useMutation(api.orders.placeFromCatalog);
  if (data === undefined) return <main className="p-6">Loading…</main>;
  if (!data) return <main className="p-6">This shop link doesn&apos;t exist.</main>;
  return (
    <Catalog shop={data.shop} products={data.products.map((p) => ({ id: p._id, name: p.name, price: p.price, stock: p.stock }))}
      onOrder={async (lines, area, name) => {
        const r = await place({ slug, name, area: area || undefined, items: lines.map((l) => ({ productId: l.productId as Id<"products">, qty: l.qty })) });
        location.href = r.whatsapp;
      }} />
  );
}

function DemoCatalog() {
  const [data, setData] = useState<{ shop: CatalogShop; products: CatalogProduct[] } | null>(null);
  useEffect(() => {
    let d = demoData();
    try { const raw = localStorage.getItem("chatduka:demo:v2"); if (raw) d = JSON.parse(raw); } catch {}
    setData({ shop: d.shop, products: d.products.filter((p) => p.active) });
  }, []);
  if (!data) return <main className="p-6">Loading…</main>;
  return (
    <Catalog shop={data.shop} products={data.products}
      onOrder={async (lines, area, name) => {
        const fee = data.shop.deliveryAreas.find((a) => a.name === area)?.fee ?? 0;
        const code = `CD-${Math.floor(1000 + Math.random() * 9000)}`;
        location.href = waLink(data.shop.whatsapp, storefrontMessage(data.shop as never, code, lines, area || undefined, fee, name));
      }} />
  );
}

function Catalog({ shop, products, onOrder }: {
  shop: CatalogShop; products: CatalogProduct[]; onOrder: (lines: Line[], area: string, name: string) => Promise<void>;
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [area, setArea] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const lines: Line[] = products.filter((p) => cart[p.id]).map((p) => ({ productId: p.id, name: p.name, price: p.price, qty: cart[p.id] }));
  const fee = shop.deliveryAreas.find((a) => a.name === area)?.fee ?? 0;
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0) + (lines.length ? fee : 0);
  const setQty = (id: string, n: number) => setCart((c) => { const x = { ...c }; if (n > 0) x[id] = n; else delete x[id]; return x; });

  const send = async () => {
    setErr(""); setBusy(true);
    try { await onOrder(lines, area, name.trim()); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not place the order"); }
    finally { setBusy(false); }
  };

  return (
    <main className="min-h-screen pb-44">
      <header className="bg-primary text-primary-foreground px-4 pt-8 pb-6">
        <div className="mx-auto max-w-3xl">
          <h1 className="font-display text-5xl leading-none">{shop.name}</h1>
          <p className="mt-2 opacity-90">Pick what you want, then send the order on WhatsApp.</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-3xl gap-3 px-4 py-6 sm:grid-cols-2">
        {products.map((p) => {
          const q = cart[p.id] ?? 0;
          const out = p.stock <= 0;
          return (
            <Card key={p.id} className={`py-4 ${out ? "opacity-60" : ""}`}>
              <CardContent className="flex items-center justify-between gap-3 px-4">
                <div>
                  <div className="font-semibold">{p.name}</div>
                  {out ? <Badge variant="secondary">Sold out</Badge> : <div>{money(p.price, shop.currency)}</div>}
                </div>
                {!out && (
                  <div className="flex items-center gap-1">
                    {q > 0 && <Button variant="outline" size="icon" aria-label={`Less ${p.name}`} onClick={() => setQty(p.id, q - 1)}><Minus /></Button>}
                    {q > 0 && <span className="w-6 text-center">{q}</span>}
                    <Button size="icon" aria-label={`Add ${p.name}`} disabled={q >= p.stock} onClick={() => setQty(p.id, q + 1)}><Plus /></Button>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {lines.length > 0 && (
        <div className="bg-background fixed inset-x-0 bottom-0 border-t p-4">
          <div className="mx-auto grid max-w-3xl gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Input placeholder="Your name" aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} />
            <NativeSelect aria-label="Delivery" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Pickup</option>
              {shop.deliveryAreas.map((a) => <option key={a.name} value={a.name}>{a.name} (+{money(a.fee, shop.currency)})</option>)}
            </NativeSelect>
            <Button variant="whatsapp" disabled={!name.trim() || busy} onClick={send}>
              <MessageCircle /> Order on WhatsApp · {money(total, shop.currency)}
            </Button>
          </div>
          {err && <p className="text-destructive mx-auto mt-2 max-w-3xl">{err}</p>}
        </div>
      )}
    </main>
  );
}
