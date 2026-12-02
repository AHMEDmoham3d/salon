import { useEffect, useState } from 'react';
import { supabase, COMPANY_FEE_PER_VISIT } from '@/lib/supabase';

type Row = {
  shop: string;
  month: string;
  customers: number;
  paid: number;
  sub: number;
  visits: number;
  visitRevenue: number;
  subsSold: number;
  subsAmount: number;
  txCount: number;
  txFees: number;
  legacyPaidFee: number;
  legacySubFee: number;
  totalFee: number;
};

const mk = (d?: string | null) => (d ? d.slice(0, 7) : '');

export default function CompanyMonthlyBreakdown() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [s, c, v, su, tx] = await Promise.all([
          supabase.from('shops').select('id, shop_name'),
          supabase.from('customers').select('id, shop_id, created_at'),
          supabase.from('visits').select('id, shop_id, payment_type, visit_date, charge_amount'),
          supabase.from('subscriptions').select('id, shop_id, status, created_at, plan:plans(price, haircut_count)'),
          supabase
            .from('payment_transactions')
            .select('shop_id, visit_id, subscription_id, payment_status, payment_date, company_fee_amount'),
        ]);
        for (const r of [s, c, v, su, tx]) if (r.error) throw r.error;
        const names = new Map<string, string>();
        (s.data ?? []).forEach((x: { id: string; shop_name: string }) => names.set(x.id, x.shop_name));
        const txVisit = new Set<string>();
        const txSub = new Set<string>();
        (tx.data ?? []).forEach((x: { visit_id: string | null; subscription_id: string | null }) => {
          if (x.visit_id) txVisit.add(x.visit_id);
          if (x.subscription_id) txSub.add(x.subscription_id);
        });
        const m = new Map<string, Row>();
        const get = (shopId: string | null, month: string) => {
          const key = `${shopId ?? '-'}|${month}`;
          let r = m.get(key);
          if (!r) {
            r = {
              shop: (shopId && names.get(shopId)) || 'غير مرتبط بمحل',
              month,
              customers: 0, paid: 0, sub: 0, visits: 0, visitRevenue: 0,
              subsSold: 0, subsAmount: 0, txCount: 0, txFees: 0, legacyPaidFee: 0, legacySubFee: 0, totalFee: 0,
            };
            m.set(key, r);
          }
          return r;
        };
        (c.data ?? []).forEach((x: { shop_id: string | null; created_at: string }) => {
          get(x.shop_id, mk(x.created_at)).customers += 1;
        });
        (v.data ?? []).forEach(
          (x: { id: string; shop_id: string | null; payment_type: string; visit_date: string; charge_amount: number | null }) => {
            const r = get(x.shop_id, mk(x.visit_date));
            if (x.payment_type === 'paid' && !txVisit.has(x.id)) r.legacyPaidFee += COMPANY_FEE_PER_VISIT;
            r.visits += 1;
            if (x.payment_type === 'paid') {
              r.paid += 1;
              r.visitRevenue += Number(x.charge_amount ?? 0);
            } else if (x.payment_type === 'subscription') r.sub += 1;
          }
        );
        (su.data ?? []).forEach((x: { id: string; shop_id: string | null; status: string; created_at: string; plan: unknown }) => {
          const r = get(x.shop_id, mk(x.created_at));
          const p0 = x.plan as { price?: number; haircut_count?: number } | { price?: number; haircut_count?: number }[] | null;
          const p = Array.isArray(p0) ? p0[0] : p0;
          const price = p?.price;
          if ((x.status === 'active' || x.status === 'expired') && !txSub.has(x.id)) {
            r.legacySubFee += Number(p?.haircut_count ?? 0) * COMPANY_FEE_PER_VISIT;
          }
          r.subsSold += 1;
          r.subsAmount += Number(price ?? 0);
        });
        (tx.data ?? []).forEach(
          (x: { shop_id: string | null; payment_status: string; payment_date: string; company_fee_amount: number | null }) => {
            if (x.payment_status !== 'recorded') return;
            const r = get(x.shop_id, mk(x.payment_date));
            r.txCount += 1;
            r.txFees += Number(x.company_fee_amount ?? 0);
          }
        );
        const out = [...m.values()].map((r) => ({
          ...r,
          totalFee: r.txFees + r.legacyPaidFee + r.legacySubFee,
        }));
        out.sort((a, b) => a.shop.localeCompare(b.shop) || b.month.localeCompare(a.month));
        setRows(out);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذر تحميل البيانات');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const heads = [
    'المحل', 'الشهر', 'عملاء جدد', 'زيارات مدفوعة', 'زيارات اشتراك', 'إجمالي الزيارات',
    'إيراد الزيارات', 'باقات مباعة', 'قيمة الباقات', 'عمليات الرسوم', 'رسوم مسجلة',
    'رسوم زيارات غير مسجلة', 'رسوم باقات غير مسجلة', 'إجمالي رسوم الشركة',
  ];
  const sum = (k: keyof Row) => rows.reduce((a, r) => a + Number(r[k]), 0);

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-6" dir="rtl">
      <h3 className="font-bold text-lg mb-1">تفصيل شهري لكل محل</h3>
      <p className="text-xs text-gray-500 mb-3">
        نفس قاعدة صفحة المحل: الرسوم المسجلة + ١٠ ج لكل زيارة مدفوعة بلا عملية مسجلة + ١٠ ج لكل حلاقة في باقة بلا عملية مسجلة.
      </p>
      {loading && <p className="text-sm text-gray-500">جاري التحميل...</p>}
      {error && <p className="text-sm text-red-600">خطأ في تحميل البيانات: {error}</p>}
      {!loading && !error && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm text-center">
            <thead>
              <tr className="bg-gray-50">
                {heads.map((h) => (
                  <th key={h} className="px-2 py-2 whitespace-nowrap font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.shop + r.month} className="border-t">
                  <td className="px-2 py-2 whitespace-nowrap">{r.shop}</td>
                  <td className="px-2 py-2">{r.month}</td>
                  <td>{r.customers}</td><td>{r.paid}</td><td>{r.sub}</td><td>{r.visits}</td>
                  <td>{r.visitRevenue}</td><td>{r.subsSold}</td><td>{r.subsAmount}</td>
                  <td>{r.txCount}</td><td>{r.txFees}</td><td>{r.legacyPaidFee}</td><td>{r.legacySubFee}</td><td className="font-bold">{r.totalFee}</td>
                </tr>
              ))}
              <tr className="border-t-2 font-bold bg-gray-50">
                <td className="px-2 py-2" colSpan={2}>الإجمالي</td>
                <td>{sum('customers')}</td><td>{sum('paid')}</td><td>{sum('sub')}</td><td>{sum('visits')}</td>
                <td>{sum('visitRevenue')}</td><td>{sum('subsSold')}</td><td>{sum('subsAmount')}</td>
                <td>{sum('txCount')}</td><td>{sum('txFees')}</td><td>{sum('legacyPaidFee')}</td><td>{sum('legacySubFee')}</td><td>{sum('totalFee')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
