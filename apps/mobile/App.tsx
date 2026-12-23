import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Linking, Pressable, SafeAreaView, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { ClerkProvider, useAuth, useClerk } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useHostedAuth } from "@clerk/expo/hosted-auth";
import { Authenticated, AuthLoading, ConvexReactClient, Unauthenticated, useAction, useMutation, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  matchPayment, money, parseMpesaSms, templates, waLink, STATUS_FLOW, STATUS_LABEL,
  type Order, type ParsedOrder, type Shop,
} from "@chatduka/core";

const CONVEX_URL = process.env.EXPO_PUBLIC_CONVEX_URL;
const CLERK_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const convex = CONVEX_URL ? new ConvexReactClient(CONVEX_URL, { unsavedChangesWarning: false }) : null;

const C = { ver: "#ff4a1c", ink: "#151110", mute: "#6b625d", line: "#e7e1dc", wa: "#18804a", bg: "#ffffff", soft: "#fff3ef" };

export default function App() {
  if (!convex || !CLERK_KEY) {
    return (
      <Screen>
        <Text style={s.h1}>ChatDuka</Text>
        <Text style={s.p}>Add EXPO_PUBLIC_CONVEX_URL and EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY to apps/mobile/.env, then restart Expo.</Text>
      </Screen>
    );
  }
  return (
    <ClerkProvider publishableKey={CLERK_KEY} tokenCache={tokenCache}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        <StatusBar style="light" />
        <AuthLoading><Screen><ActivityIndicator color={C.ver} /></Screen></AuthLoading>
        <Unauthenticated><SignIn /></Unauthenticated>
        <Authenticated><Counter /></Authenticated>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

function SignIn() {
  const { startHostedAuth } = useHostedAuth();
  const [err, setErr] = useState("");
  return (
    <View style={[s.fill, { backgroundColor: C.ver, justifyContent: "center", padding: 24 }]}>
      <Text style={[s.h1, { color: "#fff" }]}>ChatDuka</Text>
      <Text style={[s.p, { color: "#fff" }]}>Your WhatsApp shop counter.</Text>
      <Btn label="Sign in" light onPress={async () => {
        setErr("");
        try { await startHostedAuth(); } catch (e) { setErr(e instanceof Error ? e.message : "Sign-in failed"); }
      }} />
      {!!err && <Text style={{ color: "#fff", marginTop: 12 }}>{err}</Text>}
    </View>
  );
}

type Tab = "orders" | "chat" | "mpesa";

function Counter() {
  const ensure = useMutation(api.shops.ensure);
  const shopDoc = useQuery(api.shops.mine);
  const products = useQuery(api.products.list);
  const orderDocs = useQuery(api.orders.list);
  const { signOut } = useClerk();
  const [tab, setTab] = useState<Tab>("orders");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => { if (shopDoc === null) void ensure({}); }, [shopDoc, ensure]);

  const shop = useMemo<Shop | null>(() => shopDoc ? {
    id: shopDoc._id, slug: shopDoc.slug, name: shopDoc.name, whatsapp: shopDoc.whatsapp, mpesaType: shopDoc.mpesaType,
    mpesaNumber: shopDoc.mpesaNumber, mpesaAccount: shopDoc.mpesaAccount, deliveryAreas: shopDoc.deliveryAreas, currency: shopDoc.currency,
  } : null, [shopDoc]);
  const orders = useMemo<Order[]>(() => (orderDocs ?? []).map((o) => {
    const at = new Date(o._creationTime).toISOString();
    return { ...o, id: o._id, createdAt: at, updatedAt: o.payment?.at ?? at };
  }), [orderDocs]);

  if (!shop || !products || !orderDocs) return <Screen><ActivityIndicator color={C.ver} /></Screen>;
  const open = orders.find((o) => o.id === openId);

  return (
    <View style={s.fill}>
      <SafeAreaView style={{ backgroundColor: C.ver }}>
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#fff", fontWeight: "700" }}>ChatDuka</Text>
            <Text style={s.shopName} numberOfLines={1}>{shop.name}</Text>
          </View>
          <Pressable onPress={() => signOut()}><Text style={{ color: "#fff" }}>Sign out</Text></Pressable>
        </View>
      </SafeAreaView>
      <View style={s.fill}>
        {open ? <OrderDetail order={open} shop={shop} onBack={() => setOpenId(null)} />
          : tab === "orders" ? <OrderList orders={orders} shop={shop} onOpen={setOpenId} />
          : tab === "chat" ? <PasteChat shop={shop} products={products} onCreated={(id) => { setTab("orders"); setOpenId(id); }} />
          : <Mpesa orders={orders} shop={shop} />}
      </View>
      {!open && (
        <SafeAreaView style={s.tabs}>
          {(["orders", "chat", "mpesa"] as Tab[]).map((t) => (
            <Pressable key={t} style={s.tab} onPress={() => setTab(t)}>
              <Text style={[s.tabText, tab === t && { color: C.ver }]}>{t === "orders" ? "Orders" : t === "chat" ? "Paste chat" : "M-Pesa"}</Text>
            </Pressable>
          ))}
        </SafeAreaView>
      )}
    </View>
  );
}

function OrderList({ orders, shop, onOpen }: { orders: Order[]; shop: Shop; onOpen: (id: string) => void }) {
  const owed = orders.filter((o) => o.status === "new" || o.status === "awaiting_payment");
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Text style={s.p}>Unpaid: <Text style={{ color: C.ver, fontWeight: "700" }}>{money(owed.reduce((t, o) => t + o.total, 0), shop.currency)}</Text> across {owed.length} orders</Text>
      {STATUS_FLOW.map((st) => {
        const list = orders.filter((o) => o.status === st);
        if (!list.length) return null;
        return (
          <View key={st} style={{ marginTop: 16 }}>
            <Text style={s.h3}>{STATUS_LABEL[st]} · {list.length}</Text>
            {list.map((o) => (
              <Pressable key={o.id} style={s.card} onPress={() => onOpen(o.id)}>
                <Text style={s.mute}>{o.code}</Text>
                <Text style={s.bold}>{o.customer}</Text>
                <Text style={s.mute} numberOfLines={1}>{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</Text>
                <Text style={s.bold}>{money(o.total, shop.currency)}</Text>
              </Pressable>
            ))}
          </View>
        );
      })}
      {!orders.length && <Text style={s.p}>No orders yet. Paste a customer's chat to make one.</Text>}
    </ScrollView>
  );
}

function OrderDetail({ order, shop, onBack }: { order: Order; shop: Shop; onBack: () => void }) {
  const setStatus = useMutation(api.orders.setStatus);
  const i = STATUS_FLOW.indexOf(order.status);
  const next = i >= 0 && i < STATUS_FLOW.length - 1 ? STATUS_FLOW[i + 1] : null;
  const replies: [string, string][] = [
    ["Confirm and how to pay", templates.confirm(shop, order)],
    ["Payment reminder", templates.reminder(shop, order)],
    ["Payment received", templates.paid(shop, order)],
    ["On the way", templates.out(shop, order)],
    ["Delivered, thank you", templates.delivered(shop, order)],
  ];
  const id = order.id as Id<"orders">;
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <Pressable onPress={onBack}><Text style={{ color: C.ver }}>‹ Orders</Text></Pressable>
      <Text style={s.mute}>{order.code} · {STATUS_LABEL[order.status]}</Text>
      <Text style={s.h1}>{order.customer}</Text>
      {order.items.map((it) => <Row key={it.productId} l={`${it.qty}× ${it.name}`} r={money(it.qty * it.price, shop.currency)} />)}
      {order.deliveryFee > 0 && <Row l={`Delivery, ${order.deliveryArea}`} r={money(order.deliveryFee, shop.currency)} />}
      <Row l="Total" r={money(order.total, shop.currency)} bold />
      {order.payment && <Text style={{ color: C.wa, marginTop: 8 }}>Paid by M-Pesa {order.payment.code}</Text>}
      {next && <Btn label={`Move to ${STATUS_LABEL[next]}`} onPress={() => setStatus({ id, status: next })} />}
      <Text style={[s.h3, { marginTop: 20 }]}>Replies</Text>
      {replies.map(([label, text]) => (
        <View key={label} style={s.card}>
          <Text style={s.bold}>{label}</Text>
          <Text style={s.mute}>{text}</Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            {order.phone ? <Btn small wa label="WhatsApp" onPress={() => Linking.openURL(waLink(order.phone, text))} /> : null}
            <Btn small outline label="Share" onPress={() => Share.share({ message: text })} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function PasteChat({ shop, products, onCreated }: { shop: Shop; products: Doc<"products">[]; onCreated: (id: string) => void }) {
  const read = useAction(api.chat.read);
  const create = useMutation(api.orders.createFromChat);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<ParsedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const setQty = (pid: string, n: number) => draft && setDraft({ ...draft, items: [...draft.items.filter((x) => x.productId !== pid), ...(n > 0 ? [{ productId: pid, qty: n }] : [])] });

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h3}>Paste a customer's chat</Text>
      <TextInput style={[s.input, { minHeight: 120, textAlignVertical: "top" }]} multiline value={text} onChangeText={setText}
        placeholder="2 banana bread na cupcakes x1, deliver Westlands. 0722 123 456" />
      <Btn label={busy ? "Reading…" : "Turn into an order"} disabled={!text.trim() || busy} onPress={async () => {
        setBusy(true); setErr("");
        try { setDraft(await read({ text })); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't read that"); }
        finally { setBusy(false); }
      }} />
      {!!err && <Text style={{ color: C.ver }}>{err}</Text>}
      {draft && (
        <View style={{ marginTop: 16 }}>
          <TextInput style={s.input} value={draft.customer ?? ""} placeholder="Customer" onChangeText={(v) => setDraft({ ...draft, customer: v })} />
          <TextInput style={s.input} value={draft.phone ?? ""} placeholder="2547…" keyboardType="phone-pad" onChangeText={(v) => setDraft({ ...draft, phone: v })} />
          <Text style={s.mute}>Delivery: {draft.deliveryArea ?? "pickup"}</Text>
          {products.filter((p) => p.active).map((p) => {
            const q = draft.items.find((x) => x.productId === p._id)?.qty ?? 0;
            return (
              <View key={p._id} style={[s.rowBetween, { opacity: q ? 1 : 0.45 }]}>
                <Text style={{ flex: 1 }}>{p.name} · {money(p.price, shop.currency)}</Text>
                <Btn small outline label="−" onPress={() => setQty(p._id, Math.max(0, q - 1))} />
                <Text style={{ width: 28, textAlign: "center" }}>{q}</Text>
                <Btn small outline label="+" onPress={() => setQty(p._id, q + 1)} />
              </View>
            );
          })}
          <Btn label="Create order" disabled={!draft.items.length || busy} onPress={async () => {
            setBusy(true); setErr("");
            try {
              const id = await create({
                customer: draft.customer || "Customer", phone: draft.phone?.replace(/\D/g, "") || undefined, deliveryArea: draft.deliveryArea,
                items: draft.items.map((x) => ({ productId: x.productId as Id<"products">, qty: x.qty })), notes: draft.notes, chat: text,
              });
              setText(""); setDraft(null); onCreated(id);
            } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't create the order"); }
            finally { setBusy(false); }
          }} />
        </View>
      )}
    </ScrollView>
  );
}

function Mpesa({ orders, shop }: { orders: Order[]; shop: Shop }) {
  const markPaid = useMutation(api.orders.markPaid);
  const [sms, setSms] = useState("");
  const [msg, setMsg] = useState("");
  const pay = sms.trim() ? parseMpesaSms(sms) : null;
  const matches = pay ? matchPayment(pay, orders).slice(0, 3) : [];
  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h3}>Paste an M-Pesa message</Text>
      <TextInput style={[s.input, { minHeight: 100, textAlignVertical: "top" }]} multiline value={sms} onChangeText={(v) => { setSms(v); setMsg(""); }}
        placeholder="SLK4H7XQ2P Confirmed. Ksh1,800.00 received from JANE WANJIRU…" />
      {!!sms.trim() && !pay && <Text style={{ color: C.ver }}>That doesn't look like an M-Pesa confirmation.</Text>}
      {pay && <Text style={s.p}>{money(pay.amount, shop.currency)} from {pay.payer ?? "unknown"} · {pay.code}</Text>}
      {pay && !matches.length && <Text style={s.mute}>No unpaid order fits this payment.</Text>}
      {pay && matches.map(({ order }) => (
        <View key={order.id} style={s.card}>
          <Text style={s.bold}>{order.code} · {order.customer} · {money(order.total, shop.currency)}</Text>
          <Btn small label="Mark paid" onPress={async () => {
            try { await markPaid({ id: order.id as Id<"orders">, payment: { ...pay, at: new Date().toISOString() } }); setSms(""); setMsg(`${order.code} marked paid`); }
            catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't save"); }
          }} />
        </View>
      ))}
      {!!msg && <Text style={{ color: C.wa, marginTop: 8 }}>{msg}</Text>}
    </ScrollView>
  );
}

/* ---------- small UI pieces ---------- */

function Screen({ children }: { children: React.ReactNode }) {
  return <SafeAreaView style={[s.fill, { justifyContent: "center", padding: 24 }]}>{children}</SafeAreaView>;
}
function Row({ l, r, bold }: { l: string; r: string; bold?: boolean }) {
  return <View style={s.rowBetween}><Text style={bold ? s.bold : undefined}>{l}</Text><Text style={bold ? s.bold : undefined}>{r}</Text></View>;
}
function Btn({ label, onPress, disabled, small, outline, wa, light }: {
  label: string; onPress: () => void; disabled?: boolean; small?: boolean; outline?: boolean; wa?: boolean; light?: boolean;
}) {
  const bg = light ? "#fff" : outline ? "transparent" : wa ? C.wa : C.ver;
  const fg = light ? C.ink : outline ? C.ink : "#fff";
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[s.btn, small && s.btnSmall, { backgroundColor: bg, borderColor: outline ? C.line : bg, opacity: disabled ? 0.45 : 1 }]}>
      <Text style={{ color: fg, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 16, paddingBottom: 40 },
  header: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  shopName: { color: "#fff", fontSize: 30, fontWeight: "800" },
  h1: { fontSize: 32, fontWeight: "800", color: C.ink, marginVertical: 6 },
  h3: { fontSize: 18, fontWeight: "700", color: C.ink, marginBottom: 8 },
  p: { fontSize: 16, color: C.ink, marginVertical: 6 },
  mute: { color: C.mute, marginTop: 2 },
  bold: { fontWeight: "700", color: C.ink },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, marginTop: 8 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 12, fontSize: 16, marginVertical: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6, gap: 6 },
  btn: { minHeight: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, marginTop: 12, borderWidth: 1 },
  btnSmall: { minHeight: 40, marginTop: 0, paddingHorizontal: 12 },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  tab: { flex: 1, alignItems: "center", paddingVertical: 14 },
  tabText: { fontWeight: "600", color: C.mute },
});
