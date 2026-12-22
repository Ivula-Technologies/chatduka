"use client";
import { useEffect, useMemo, useState } from "react";
import { MessageCircle, Minus, Plus } from "lucide-react";
import { getStore } from "@/lib/store";
import { money, storefrontMessage, waLink } from "@/lib/messages";
import type { Product, Shop } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function Storefront({ slug }: { slug: string }) {
  const store = useMemo(() => getStore(), []);
  const [data, setData] = useState<{ shop: Shop; products: Product[] } | null | undefined>(undefined);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [area, setArea] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { store.loadPublic(slug).then(setData); }, [store, slug]);

  if (data === undefined) return <main className="p-6">Loading…</main>;
  if (!data) return <main className="p-6">This shop link doesn&apos;t exist.</main>;
  const { shop, products } = data;
  const lines = products.filter((p) => cart[p.id]).map((p) => ({ productId: p.id, name: p.name, price: p.price, qty: cart[p.id] }));
  const fee = shop.deliveryAreas.find((a) => a.name === area)?.fee ?? 0;
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0) + (lines.length ? fee : 0);
  const setQty = (id: string, n: number) => setCart((c) => { const x = { ...c }; if (n > 0) x[id] = n; else delete x[id]; return x; });

  const send = async () => {
    setErr("");
    if (store.mode === "supabase") {
      setBusy(true);
      const res = await fetch("/api/orders", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, items: lines.map((l) => ({ productId: l.productId, qty: l.qty })), area, name }),
      });
      const j = await res.json().catch(() => ({}));
      setBusy(false);
      if (!res.ok) return setErr(j.error ?? "Could not place the order");
      location.href = j.whatsapp;
    } else {
      const code = `CD-${Math.floor(1000 + Math.random() * 9000)}`;
      location.href = waLink(shop.whatsapp, storefrontMessage(shop, code, lines, area || undefined, fee, name));
    }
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
