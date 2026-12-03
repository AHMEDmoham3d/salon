-- Allow one device (endpoint) to subscribe to several shops. NOT applied automatically: run manually after owner approval.
-- Before: endpoint was unique on its own, so a second shop on the same phone was silently not linked.
alter table public.customer_push_subscriptions drop constraint if exists customer_push_subscriptions_endpoint_key;
create unique index if not exists customer_push_subscriptions_shop_endpoint_key on public.customer_push_subscriptions (shop_id, endpoint);
-- UNDO (works only while no endpoint is linked to two shops):
-- drop index public.customer_push_subscriptions_shop_endpoint_key;
-- alter table public.customer_push_subscriptions add constraint customer_push_subscriptions_endpoint_key unique (endpoint);
