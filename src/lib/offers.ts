import { supabase } from './supabase';
import { registerServiceWorker } from './bookingPush';

export type Offer = {
  id: string;
  shop_id: string;
  title: string;
  details: string | null;
  price_before: number | null;
  price_after: number | null;
  expires_at: string | null;
  status: 'active' | 'ended';
  created_at: string;
};

export async function listOffers(shopId: string): Promise<Offer[]> {
  const { data, error } = await supabase
    .from('offers')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as Offer[];
}

export function isOfferLive(o: Offer): boolean {
  return o.status === 'active' && (!o.expires_at || new Date(o.expires_at).getTime() > Date.now());
}

// Offers are created and ended only through the owner-checked edge function (admin session token).
function ownerSessionToken(): string {
  try {
    const raw = sessionStorage.getItem('barber_admin_session');
    const token = raw ? (JSON.parse(raw) as { sessionToken?: string }).sessionToken : '';
    return token || '';
  } catch {
    return '';
  }
}

export async function createOfferAndPush(
  _shopId: string,
  input: { title: string; details: string; priceBefore: number | null; priceAfter: number | null; expiresAt: string | null }
): Promise<{ sent: number }> {
  const sessionToken = ownerSessionToken();
  if (!sessionToken) throw new Error('انتهت الجلسة، سجّل الدخول من جديد');
  const { data, error } = await supabase.functions.invoke('send-offer-push', {
    body: {
      action: 'create',
      sessionToken,
      title: input.title,
      details: input.details || null,
      price_before: input.priceBefore,
      price_after: input.priceAfter,
      expires_at: input.expiresAt,
    },
  });
  if (error || !data?.ok) throw new Error('تعذر حفظ العرض');
  return { sent: Number(data.sent ?? 0) };
}

export async function endOffer(offerId: string): Promise<void> {
  const sessionToken = ownerSessionToken();
  if (!sessionToken) throw new Error('انتهت الجلسة، سجّل الدخول من جديد');
  const { data, error } = await supabase.functions.invoke('send-offer-push', {
    body: { action: 'end', sessionToken, offer_id: offerId },
  });
  if (error || !data?.ok) throw new Error('تعذر إنهاء العرض');
}

function b64ToU8(b: string): Uint8Array {
  const pad = '='.repeat((4 - (b.length % 4)) % 4);
  const raw = window.atob((b + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function isIosNotStandalone(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  return ios && !standalone;
}

export async function enableCustomerOfferPush(shopId: string, customerId: string): Promise<{ ok: boolean; message: string }> {
  if (isIosNotStandalone()) {
    return { ok: false, message: 'على الآيفون: افتح الموقع في Safari، اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة وفعّل الإشعارات.' };
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, message: 'هذا المتصفح لا يدعم الإشعارات.' };
  }
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (!key) return { ok: false, message: 'الإشعارات غير مفعّلة من المحل بعد.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'تم رفض إذن الإشعارات. فعّله من إعدادات المتصفح.' };
  const reg = await registerServiceWorker();
  if (!reg || !reg.pushManager) return { ok: false, message: 'تعذر تفعيل الإشعارات.' };
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) }));
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return { ok: false, message: 'بيانات الاشتراك ناقصة.' };
  const { error } = await supabase.from('customer_push_subscriptions').insert({
    shop_id: shopId,
    customer_id: customerId,
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
  });
  if (error && !/duplicate|unique/i.test(error.message)) return { ok: false, message: 'تعذر حفظ الاشتراك.' };
  if (!error) {
    // Greet the new subscriber with the shop's current offer, once. Best effort: never block enabling.
    try {
      await supabase.functions.invoke('send-offer-push', {
        body: { action: 'subscribe', shop_id: shopId, endpoint: j.endpoint },
      });
    } catch {
      // ignore: the notification switch must not fail because the greeting push did
    }
  }
  return { ok: true, message: 'تم تفعيل إشعارات العروض على هذا الجهاز.' };
}
