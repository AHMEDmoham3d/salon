import { useEffect, useState } from 'react';
import { Receipt as ReceiptIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type V = {
  id: string;
  customer_id: string;
  payment_type: string;
  haircut_type: string | null;
  charge_amount: number | null;
  visit_date: string;
  created_at: string;
};
type C = {
  id: string;
  name: string;
  phone: string | null;
  whatsapp_opt_out_at: string | null;
};
type Item = { v: V; c: C; visitNo: number };

function nextInfo(n: number): { left: number; label: string } | null {
  if (n >= 20) return null;
  if (n >= 10) return { left: 20 - n, label: 'ذهبي' };
  if (n >= 5) return { left: 10 - n, label: 'فضي' };
  return { left: 5 - n, label: 'برونزي' };
}

export function buildReceiptMessage(shopName: string, item: Item, origin: string): string {
  const first = (item.c.name || '').trim().split(/\s+/)[0] || '';
  const service = (item.v.haircut_type || 'حلاقة').trim();
  const price =
    item.v.payment_type === 'subscription' && Number(item.v.charge_amount ?? 0) === 0
      ? 'من باقتك'
      : `${Number(item.v.charge_amount ?? 0)} ج`;
  const nx = nextInfo(item.visitNo);
  const loyalty = nx
    ? `كارت الولاء: زيارة رقم ${item.visitNo}، باقي ${nx.left} زيارات للمستوى ${nx.label}`
    : `كارت الولاء: زيارة رقم ${item.visitNo}، أنت في أعلى مستوى`;
  return (
    `أهلاً ${first}، شكراً لزيارتك ${shopName} ✂️\n` +
    `الخدمة: ${service}\n` +
    `المبلغ: ${price}\n` +
    `${loyalty}\n` +
    `تفاصيل الإيصال: ${origin}/#/receipt/${item.v.id}\n` +
    `ننورك دايماً 🙏`
  );
}

export default function ReceiptSendList({ shopId }: { shopId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [shopName, setShopName] = useState('المحل');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sh = await supabase.from('shops').select('shop_name').eq('id', shopId).maybeSingle();
        const nm = (sh.data as { shop_name?: string } | null)?.shop_name;
        if (alive && nm) setShopName(nm);
        const { data: vs, error } = await supabase
          .from('visits')
          .select('id, customer_id, payment_type, haircut_type, charge_amount, visit_date, created_at')
          .eq('shop_id', shopId)
          .order('visit_date', { ascending: false })
          .limit(12);
        if (error) throw error;
        const visits = (vs ?? []) as V[];
        const ids = [...new Set(visits.map((v) => v.customer_id))];
        if (!ids.length) {
          if (alive) setItems([]);
          return;
        }
        const [cs, all] = await Promise.all([
          supabase.from('customers').select('id, name, phone, whatsapp_opt_out_at').in('id', ids),
          supabase.from('visits').select('customer_id, visit_date, created_at').in('customer_id', ids),
        ]);
        if (cs.error) throw cs.error;
        const cmap = new Map(((cs.data ?? []) as C[]).map((c) => [c.id, c]));
        const key = (x: { visit_date: string; created_at: string }) => `${x.visit_date}|${x.created_at}`;
        const allRows = (all.data ?? []) as { customer_id: string; visit_date: string; created_at: string }[];
        const out: Item[] = [];
        for (const v of visits) {
          const c = cmap.get(v.customer_id);
          if (!c) continue;
          const visitNo = allRows.filter((r) => r.customer_id === v.customer_id && key(r) <= key(v)).length;
          out.push({ v, c, visitNo });
        }
        if (alive) setItems(out);
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [shopId]);

  if (loading || failed || items.length === 0) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
        <ReceiptIcon className="h-4 w-4" />
        إيصالات الزيارات الأخيرة ({items.length})
      </h3>
      <p className="mt-1 text-xs text-stone-500">
        اضغط "إرسال إيصال" لفتح رسالة واتساب جاهزة بالخدمة والسعر وتقدم كارت الولاء ورابط الإيصال، وتبعتها من واتسابك.
      </p>
      <ul className="mt-3 space-y-2">
        {items.map((it) => {
          const digits = (it.c.phone || '').replace(/\D/g, '');
          const ok = digits.length >= 10 && !it.c.whatsapp_opt_out_at;
          const intl = digits.startsWith('20') ? digits : digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
          const link = ok
            ? `https://wa.me/${intl}?text=${encodeURIComponent(buildReceiptMessage(shopName, it, origin))}`
            : null;
          return (
            <li key={it.v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50 px-3 py-2 text-xs">
              <span className="font-bold text-stone-800">
                {it.c.name} · {it.v.haircut_type || 'حلاقة'} ·{' '}
                {new Date(it.v.visit_date).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })}
              </span>
              {link ? (
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                >
                  إرسال إيصال
                </a>
              ) : (
                <span className="text-stone-400">{it.c.whatsapp_opt_out_at ? 'العميل أوقف الرسائل' : 'لا يوجد رقم'}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
