import { useEffect, useMemo, useState } from 'react';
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
  const [monthFilter, setMonthFilter] = useState('all');
  const [shopFilter, setShopFilter] = useState('all');
  const [digits, setDigits] = useState<'ar' | 'en'>('en');
  const [sortKey, setSortKey] = useState<keyof Row>('month');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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

  const cols: { key: keyof Row; label: string; money?: boolean }[] = [
    { key: 'shop', label: 'المحل' },
    { key: 'month', label: 'الشهر' },
    { key: 'customers', label: 'عملاء جدد' },
    { key: 'paid', label: 'زيارات مدفوعة' },
    { key: 'sub', label: 'زيارات اشتراك' },
    { key: 'visits', label: 'إجمالي الزيارات' },
    { key: 'visitRevenue', label: 'إيراد الزيارات', money: true },
    { key: 'subsSold', label: 'باقات مباعة' },
    { key: 'subsAmount', label: 'قيمة الباقات', money: true },
    { key: 'txCount', label: 'عمليات الرسوم' },
    { key: 'txFees', label: 'رسوم مسجلة', money: true },
    { key: 'legacyPaidFee', label: 'رسوم زيارات غير مسجلة', money: true },
    { key: 'legacySubFee', label: 'رسوم باقات غير مسجلة', money: true },
    { key: 'totalFee', label: 'إجمالي رسوم الشركة', money: true },
  ];

  const nf = useMemo(
    () => new Intl.NumberFormat(digits === 'ar' ? 'ar-EG' : 'en-US', { maximumFractionDigits: 2 }),
    [digits]
  );
  const monthLabel = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    if (!y || !mo) return m || '-';
    return new Date(y, mo - 1, 1).toLocaleDateString(digits === 'ar' ? 'ar-EG' : 'ar-EG-u-nu-latn', {
      month: 'long',
      year: 'numeric',
    });
  };

  const months = useMemo(() => [...new Set(rows.map((r) => r.month))].sort().reverse(), [rows]);
  const shopNames = useMemo(() => [...new Set(rows.map((r) => r.shop))].sort(), [rows]);

  const shown = useMemo(() => {
    const f = rows.filter(
      (r) => (monthFilter === 'all' || r.month === monthFilter) && (shopFilter === 'all' || r.shop === shopFilter)
    );
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...f].sort((a, b) => {
      const x = a[sortKey];
      const y = b[sortKey];
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [rows, monthFilter, shopFilter, sortKey, sortDir]);

  const sum = (k: keyof Row) => shown.reduce((a, r) => a + Number(r[k]), 0);

  const toggleSort = (k: keyof Row) => {
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(k);
      setSortDir('desc');
    }
  };

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [cols.map((c) => esc(c.label)).join(',')];
    for (const r of shown) lines.push(cols.map((c) => esc(r[c.key])).join(','));
    lines.push(cols.map((c, i) => (i === 0 ? esc('الإجمالي') : i === 1 ? '""' : esc(sum(c.key)))).join(','));
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `تفصيل-رسوم-الشركة-${monthFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card mb-6 p-5" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-extrabold text-stone-900">تفصيل شهري لكل محل</h3>
          <p className="mt-1 text-xs text-stone-500">
            نفس قاعدة صفحة المحل: الرسوم المسجلة + {nf.format(COMPANY_FEE_PER_VISIT)} ج لكل زيارة مدفوعة بلا عملية مسجلة +{' '}
            {nf.format(COMPANY_FEE_PER_VISIT)} ج لكل حلاقة في باقة بلا عملية مسجلة. رسوم الحلاقة الواحدة ثابتة: {nf.format(COMPANY_FEE_PER_VISIT)} ج (للعرض فقط).
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <button type="button" onClick={exportCsv} className="btn-ghost text-xs">تصدير CSV</button>
          <button type="button" onClick={() => window.print()} className="btn-ghost text-xs">طباعة</button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/80 p-2 print:hidden">
        <span className="px-2 text-xs font-bold text-stone-600">تنظيمات العرض</span>
        <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} className="input !w-auto !py-1.5 text-xs">
          <option value="all">كل الأشهر</option>
          {months.map((m) => (
            <option key={m} value={m}>{monthLabel(m)}</option>
          ))}
        </select>
        <select value={shopFilter} onChange={(e) => setShopFilter(e.target.value)} className="input !w-auto !py-1.5 text-xs">
          <option value="all">كل المحلات</option>
          {shopNames.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <select value={digits} onChange={(e) => setDigits(e.target.value as 'ar' | 'en')} className="input !w-auto !py-1.5 text-xs">
          <option value="en">أرقام إنجليزية (1,180)</option>
          <option value="ar">أرقام عربية (١٬١٨٠)</option>
        </select>
      </div>

      {loading && <p className="mt-3 text-sm text-stone-500">جاري التحميل...</p>}
      {error && <p className="mt-3 text-sm font-bold text-red-600">خطأ في تحميل البيانات: {error}</p>}
      {!loading && !error && (
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-center text-sm">
            <thead>
              <tr className="bg-stone-50">
                {cols.map((c) => (
                  <th key={c.key} className="whitespace-nowrap px-2 py-2 text-xs font-bold text-stone-600">
                    <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 hover:text-stone-900">
                      {c.label}
                      {sortKey === c.key ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.shop + r.month} className="border-t border-stone-100">
                  {cols.map((c) => (
                    <td
                      key={c.key}
                      className={`px-2 py-2 ${c.key === 'shop' || c.key === 'month' ? 'whitespace-nowrap text-stone-800' : 'text-stone-700'} ${c.key === 'totalFee' ? 'font-extrabold text-stone-900' : ''}`}
                    >
                      {c.key === 'shop'
                        ? r.shop
                        : c.key === 'month'
                          ? monthLabel(r.month)
                          : c.money
                            ? `${nf.format(Number(r[c.key]))} ج`
                            : nf.format(Number(r[c.key]))}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t-2 border-stone-300 bg-stone-50 font-extrabold text-stone-900">
                <td className="px-2 py-2" colSpan={2}>الإجمالي ({nf.format(shown.length)} صف)</td>
                {cols.slice(2).map((c) => (
                  <td key={c.key} className="px-2 py-2">
                    {c.money ? `${nf.format(sum(c.key))} ج` : nf.format(sum(c.key))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
