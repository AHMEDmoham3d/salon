import { useEffect, useState } from 'react';
import { CheckCircle2, Scissors, Award, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type VisitRow = {
  id: string;
  customer_id: string;
  shop_id: string | null;
  subscription_id: string | null;
  payment_type: string;
  haircut_type: string | null;
  charge_amount: number | null;
  visit_date: string;
  created_at: string;
};

type Receipt = {
  visit: VisitRow;
  shopName: string;
  logoUrl: string | null;
  firstName: string;
  services: string[];
  total: number;
  fromPackage: boolean;
  packageName: string | null;
  packageRemaining: number | null;
  visitNo: number;
};

const TIERS = [
  { min: 20, label: 'ذهبي' },
  { min: 10, label: 'فضي' },
  { min: 5, label: 'برونزي' },
  { min: 0, label: 'جديد' },
];

function tierOf(n: number) {
  return TIERS.find((t) => n >= t.min) ?? TIERS[TIERS.length - 1];
}

function nextTarget(n: number): { target: number; label: string; base: number } | null {
  if (n >= 20) return null;
  if (n >= 10) return { target: 20, label: 'ذهبي', base: 10 };
  if (n >= 5) return { target: 10, label: 'فضي', base: 5 };
  return { target: 5, label: 'برونزي', base: 0 };
}

const money = (n: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n)} ج`;

export default function ReceiptPage({ visitId: initialId }: { visitId: string }) {
  const [visitId, setVisitId] = useState(initialId);
  useEffect(() => {
    const onHash = () => setVisitId(window.location.hash.replace('#/receipt/', '').split(/[?&]/)[0]);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [data, setData] = useState<Receipt | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError('');
    (async () => {
      try {
        const { data: v, error: ve } = await supabase
          .from('visits')
          .select('id, customer_id, shop_id, subscription_id, payment_type, haircut_type, charge_amount, visit_date, created_at')
          .eq('id', visitId)
          .maybeSingle();
        if (ve) throw ve;
        if (!v) throw new Error('not-found');
        const visit = v as VisitRow;

        const [shopRes, custRes, allVisitsRes, txRes, subRes] = await Promise.all([
          visit.shop_id
            ? supabase.from('shops').select('shop_name, logo_url').eq('id', visit.shop_id).maybeSingle()
            : Promise.resolve({ data: null }),
          supabase.from('customers').select('name').eq('id', visit.customer_id).maybeSingle(),
          supabase.from('visits').select('id, visit_date, created_at').eq('customer_id', visit.customer_id),
          supabase.from('payment_transactions').select('amount, service_name, payment_status').eq('visit_id', visit.id),
          visit.subscription_id
            ? supabase
                .from('subscriptions')
                .select('haircuts_used, plan:plans(name, haircut_count)')
                .eq('id', visit.subscription_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        const shop = shopRes.data as { shop_name?: string; logo_url?: string | null } | null;
        const fullName = ((custRes.data as { name?: string } | null)?.name ?? '').trim();
        const firstName = fullName.split(/\s+/)[0] ?? '';

        const key = (x: { visit_date: string; created_at: string }) => `${x.visit_date}|${x.created_at}`;
        const mine = key(visit);
        const visitNo = ((allVisitsRes.data ?? []) as { visit_date: string; created_at: string }[]).filter(
          (x) => key(x) <= mine
        ).length;

        const txs = ((txRes.data ?? []) as { amount: number; service_name: string | null; payment_status: string }[]).filter(
          (t) => t.payment_status === 'recorded'
        );
        const services = [
          ...new Set(
            [visit.haircut_type, ...txs.map((t) => t.service_name)]
              .map((s) => (s ?? '').trim())
              .filter(Boolean)
          ),
        ];
        const fromPackage = visit.payment_type === 'subscription';
        const total = txs.length
          ? txs.reduce((a, t) => a + Number(t.amount || 0), 0)
          : Number(visit.charge_amount ?? 0);

        let packageName: string | null = null;
        let packageRemaining: number | null = null;
        const sub = subRes.data as
          | { haircuts_used?: number; plan?: { name?: string; haircut_count?: number } | { name?: string; haircut_count?: number }[] | null }
          | null;
        if (sub) {
          const p = Array.isArray(sub.plan) ? sub.plan[0] : sub.plan;
          packageName = p?.name ?? null;
          if (p?.haircut_count != null) {
            packageRemaining = Math.max(0, Number(p.haircut_count) - Number(sub.haircuts_used ?? 0));
          }
        }

        setData({
          visit,
          shopName: shop?.shop_name ?? 'المحل',
          logoUrl: shop?.logo_url ?? null,
          firstName,
          services: services.length ? services : ['حلاقة'],
          total,
          fromPackage,
          packageName,
          packageRemaining,
          visitNo,
        });
      } catch (e) {
        setError(e instanceof Error && e.message === 'not-found' ? 'الإيصال غير موجود.' : 'تعذر تحميل الإيصال.');
      } finally {
        setLoading(false);
      }
    })();
  }, [visitId]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">جاري التحميل...</div>;
  }
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50 px-4">
        <div className="card max-w-sm p-8 text-center text-sm font-bold text-stone-700">{error || 'الإيصال غير موجود.'}</div>
      </div>
    );
  }

  const tier = tierOf(data.visitNo);
  const next = nextTarget(data.visitNo);
  const pct = next ? Math.round(((data.visitNo - next.base) / (next.target - next.base)) * 100) : 100;
  const date = new Date(data.visit.visit_date);

  return (
    <div dir="rtl" className="min-h-screen bg-stone-50 px-4 py-8 text-stone-900">
      <div className="mx-auto max-w-sm space-y-4">
        <div className="card overflow-hidden">
          <div className="bg-stone-900 px-5 py-6 text-center text-white">
            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center overflow-hidden rounded-2xl bg-white text-stone-900">
              {data.logoUrl ? (
                <img src={data.logoUrl} alt={data.shopName} className="h-full w-full object-contain p-1" />
              ) : (
                <Store className="h-6 w-6" />
              )}
            </div>
            <h1 className="font-display text-lg font-extrabold">{data.shopName}</h1>
            <p className="mt-1 text-xs text-stone-300">
              {date.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>

          <div className="space-y-4 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              {data.firstName ? `شكرًا يا ${data.firstName}، تمت زيارتك` : 'تمت زيارتك بنجاح'}
            </div>

            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
              {data.services.map((s) => (
                <div key={s} className="flex items-center gap-2 text-sm text-stone-800">
                  <Scissors className="h-4 w-4 text-stone-500" />
                  <span>{s}</span>
                </div>
              ))}
            </div>

            <div className="flex items-end justify-between border-t border-dashed border-stone-300 pt-4">
              <span className="text-xs font-bold text-stone-500">الإجمالي</span>
              <span className="font-display text-2xl font-extrabold text-stone-900">
                {data.fromPackage && data.total === 0 ? 'من باقتك' : money(data.total)}
              </span>
            </div>
            <p className="text-[11px] text-stone-500">لا توجد أي رسوم إضافية عليك.</p>

            {data.fromPackage && data.packageName && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs font-bold text-emerald-800">
                باقتك: {data.packageName}
                {data.packageRemaining !== null ? ` · المتبقي ${data.packageRemaining} حلاقة` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-stone-700" />
              <span className="text-sm font-extrabold text-stone-900">كارت الولاء</span>
            </div>
            <span className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
              المستوى: {tier.label}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-200">
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-stone-600">
            {next
              ? `الزيارة رقم ${data.visitNo} · باقي ${next.target - data.visitNo} زيارات للمستوى ${next.label}`
              : `الزيارة رقم ${data.visitNo} · وصلت لأعلى مستوى، شكرًا لثقتك!`}
          </p>
        </div>

        <p className="text-center text-[11px] font-bold text-stone-400">ShaveUp by ULMI</p>
      </div>
    </div>
  );
}
