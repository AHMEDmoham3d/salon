-- Offers + customer push subscriptions. NOT applied automatically: run manually after owner approval.
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  title text not null,
  details text,
  price_before numeric,
  price_after numeric,
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active','ended')),
  push_sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.offers enable row level security;
create policy "anon can read offers" on public.offers for select to anon using (true);
create policy "anon can create offers" on public.offers for insert to anon with check (status = 'active' and push_sent_at is null);

create table if not exists public.customer_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  customer_id uuid,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.customer_push_subscriptions enable row level security;
create policy "anon can subscribe" on public.customer_push_subscriptions for insert to anon with check (true);
-- no anon SELECT: only the edge function (service role) reads endpoints/keys.

-- Status-only ending of an offer (same pattern as set_booking_status).
create or replace function public.end_offer(p_offer_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.offers set status = 'ended' where id = p_offer_id;
$$;
grant execute on function public.end_offer(uuid) to anon;

-- UNDO: drop function public.end_offer(uuid); drop table public.customer_push_subscriptions; drop table public.offers;
