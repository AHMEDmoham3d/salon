-- Owner-only offers. NOT applied automatically: run manually after owner approval, AFTER the new send-offer-push function is deployed and the matching site code is live.
-- Offers are now created/ended only by the send-offer-push edge function (service role) after it verifies the shop owner's admin session token.
drop policy if exists "anon can create offers" on public.offers;
revoke insert, update, delete on public.offers from anon;
revoke execute on function public.end_offer(uuid) from anon, public;
-- Customers still read offers ("anon can read offers" stays) and still subscribe to push ("anon can subscribe" stays).
-- UNDO:
-- create policy "anon can create offers" on public.offers for insert to anon with check (status = 'active' and push_sent_at is null);
-- grant insert on public.offers to anon;
-- grant execute on function public.end_offer(uuid) to anon;
