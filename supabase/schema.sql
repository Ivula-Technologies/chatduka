-- ChatDuka schema. Run in the Supabase SQL editor (or `supabase db push`).

create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique,
  name text not null,
  whatsapp text not null default '',
  mpesa_type text not null default 'till' check (mpesa_type in ('till', 'paybill')),
  mpesa_number text not null default '',
  mpesa_account text,
  delivery_areas jsonb not null default '[]',
  currency text not null default 'KSh',
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,
  price numeric(12,2) not null check (price >= 0),
  stock int not null default 0,
  aliases text[] not null default '{}',
  active boolean not null default true
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  code text not null,
  customer text not null,
  phone text,
  items jsonb not null default '[]',
  delivery_area text,
  delivery_fee numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  status text not null default 'new'
    check (status in ('new','awaiting_payment','paid','out_for_delivery','delivered','cancelled')),
  payment jsonb,
  notes text,
  source text not null default 'chat' check (source in ('chat','storefront','manual')),
  chat text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, code)
);
create index if not exists orders_shop_status on orders (shop_id, status);

-- M-Pesa payments received by webhook (Daraja C2B confirmation), kept even when no order matched.
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  code text not null unique,
  amount numeric(12,2) not null,
  payer text,
  phone text,
  bill_ref text,
  order_id uuid references orders(id),
  raw jsonb,
  received_at timestamptz not null default now()
);

alter table shops enable row level security;
alter table products enable row level security;
alter table orders enable row level security;
alter table payments enable row level security;

-- Owners manage their own shop.
create policy "owner manages shop" on shops for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
-- Anyone can read a shop's public profile (storefront).
create policy "public reads shops" on shops for select using (true);

create policy "owner manages products" on products for all
  using (exists (select 1 from shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from shops s where s.id = shop_id and s.owner_id = auth.uid()));
create policy "public reads active products" on products for select using (active);

create policy "owner manages orders" on orders for all
  using (exists (select 1 from shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from shops s where s.id = shop_id and s.owner_id = auth.uid()));

create policy "owner reads payments" on payments for select
  using (exists (select 1 from shops s where s.id = shop_id and s.owner_id = auth.uid()));
-- Storefront orders and webhook payments are written by API routes with the service role key.
