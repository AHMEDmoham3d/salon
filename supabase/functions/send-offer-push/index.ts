// Owner-only. The shop owner's admin session token (same HS256 token as shop-admin-login/verify) is required.
//   {action:'create', sessionToken, title, details, price_before, price_after, expires_at} -> inserts the offer for the TOKEN's shop, then pushes it once.
//   {action:'end', sessionToken, offer_id} -> ends an offer of the TOKEN's shop.
// Secrets required: SHOP_SESSION_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. SUPABASE_URL / SERVICE_ROLE are provided.
// Secrets required: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...). SUPABASE_URL / SERVICE_ROLE are provided.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function b64u(v: string): Uint8Array {
  const n = v.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(n + '='.repeat((4 - (n.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function jsonPart(v: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64u(v)));
}
async function verifyOwnerToken(token: string, secret: string): Promise<{ shopId: string; adminId: string } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = jsonPart(parts[0]);
    const payload = jsonPart(parts[1]);
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const now = Math.floor(Date.now() / 1000);
    const exp = Number(payload.exp);
    const iat = Number(payload.iat);
    if (typeof payload.shop_id !== 'string' || typeof payload.admin_id !== 'string') return null;
    if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(iat) || exp <= now || iat > now + 60) return null;
    return { shopId: payload.shop_id, adminId: payload.admin_id };
  } catch {
    return null;
  }
}
const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const secret = Deno.env.get('SHOP_SESSION_SECRET');
    if (!secret || secret.length < 32) return reply({ ok: false, error: 'server config' }, 500);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const rawToken = typeof body.sessionToken === 'string' ? body.sessionToken.trim() : '';
    let owner = rawToken ? await verifyOwnerToken(rawToken, secret) : null;
    if (!owner && rawToken) {
      // fallback: opaque session token issued by shop-admin-login (only its sha256 hash is stored)
      try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
        const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
        const { data: sess } = await db.from('shop_admin_sessions').select('admin_id, shop_id, expires_at').eq('token_hash', tokenHash).maybeSingle();
        if (sess && new Date(String(sess.expires_at)).getTime() > Date.now()) owner = { shopId: String(sess.shop_id), adminId: String(sess.admin_id) };
        if (!sess) console.error('owner-auth: legacy token not found');
      } catch (e) { console.error('owner-auth: legacy token lookup failed', String(e)); }
    }
    if (!owner) { console.error('owner-auth: token missing or failed verification', rawToken ? `len=${rawToken.length} parts=${rawToken.split('.').length}` : 'no token'); return reply({ ok: false, error: 'unauthorized' }, 401); }
    if (!owner) return reply({ ok: false, error: 'unauthorized' }, 401);
    // the token must belong to a real admin of that shop
    const { data: admin } = await db.from('shop_admins').select('id').eq('id', owner.adminId).eq('shop_id', owner.shopId).maybeSingle();
    if (!admin) return reply({ ok: false, error: 'unauthorized' }, 401);

    if (body.action === 'end') {
      const { error } = await db.from('offers').update({ status: 'ended' }).eq('id', String(body.offer_id)).eq('shop_id', owner.shopId);
      return error ? reply({ ok: false, error: 'end failed' }, 500) : reply({ ok: true });
    }
    if (body.action !== 'create') return reply({ ok: false, error: 'bad action' }, 400);
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!title) return reply({ ok: false, error: 'title required' }, 400);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    // shop_id always comes from the verified token, never from the request body
    const { data: claimed, error: insErr } = await db
      .from('offers')
      .insert({
        shop_id: owner.shopId,
        title,
        details: typeof body.details === 'string' && body.details.trim() ? body.details.trim().slice(0, 500) : null,
        price_before: num(body.price_before),
        price_after: num(body.price_after),
        expires_at: typeof body.expires_at === 'string' ? body.expires_at : null,
        status: 'active',
        push_sent_at: new Date().toISOString(),
      })
      .select('id, shop_id, title, details, price_after')
      .single();
    if (insErr || !claimed) return reply({ ok: false, error: 'insert failed' }, 500);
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
    return new Response(JSON.stringify({ ok: true, sent, offer_id: claimed.id, results }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
