// Sends a web push for one offer to all subscribed customers of its shop. Sends at most once per offer.
// Secrets required: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...). SUPABASE_URL / SERVICE_ROLE are provided.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { offer_id } = await req.json();
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    // claim: only the first call for an offer sends
    const { data: claimed } = await db
      .from('offers')
      .update({ push_sent_at: new Date().toISOString() })
      .eq('id', offer_id)
      .eq('status', 'active')
      .is('push_sent_at', null)
      .select('id, shop_id, title, details, price_after')
      .maybeSingle();
    if (!claimed) {
      return new Response(JSON.stringify({ ok: true, sent: 0, note: 'already sent or not active' }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
    const { data: subs } = await db.from('customer_push_subscriptions').select('id, endpoint, p256dh, auth').eq('shop_id', claimed.shop_id);
    const payload = JSON.stringify({
      title: `ShaveUp | عرض جديد: ${claimed.title}`,
      body: claimed.details || (claimed.price_after ? `بسعر ${claimed.price_after} ج.م` : 'افتح التطبيق لتشوف العرض'),
      icon: '/icon-192.png',
      data: { url: '/#/customer' },
    });
    let sent = 0;
    const results: { host: string; status?: number; error?: string }[] = [];
    for (const s of subs ?? []) {
      const host = new URL(s.endpoint).host;
      try {
        // high urgency + short TTL so Android (Doze) delivers right away instead of batching
        const r = await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { urgency: 'high', TTL: 3600 },
        );
        sent++;
        results.push({ host, status: r.statusCode });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        results.push({ host, status: code, error: String((e as Error).message ?? e).slice(0, 120) });
        if (code === 404 || code === 410) await db.from('customer_push_subscriptions').delete().eq('id', s.id);
      }
    }
    return new Response(JSON.stringify({ ok: true, sent, results }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
