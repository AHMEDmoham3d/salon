import { useState } from 'react';
import { CheckCircle2, Scissors, Award, Store, Send, ChevronLeft, ChevronRight, FlaskConical } from 'lucide-react';

const money = (n: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n)} ج`;

const TIERS = [
  { min: 20, label: 'ذهبي' },
  { min: 10, label: 'فضي' },
  { min: 5, label: 'برونزي' },
  { min: 0, label: 'جديد' },
];
const tierOf = (n: number) => TIERS.find((t) => n >= t.min) ?? TIERS[TIERS.length - 1];
function nextTarget(n: number): { target: number; label: string; base: number } | null {
  if (n >= 20) return null;
  if (n >= 10) return { target: 20, label: 'ذهبي', base: 10 };
  if (n >= 5) return { target: 10, label: 'فضي', base: 5 };
  return { target: 5, label: 'برونزي', base: 0 };
}

const SHOP = 'صالون التجربة';
const VISIT_NO = 4;
const FAKE_LINK = 'https://shaveup.vercel.app/#/receipt/xxxx-demo';

const STEPS = ['صاحب المحل يسجّل الزيارة', 'يبعت الإيصال على واتساب', 'العميل يفتح الإيصال'];

export default function ReceiptDemoPage() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('أحمد');
  const [service, setService] = useState('حلاقة عامة');
  const [price, setPrice] = useState('100');
  const [recorded, setRecorded] = useState(false);
  const [showMsg, setShowMsg] = useState(false);

  const first = name.trim().split(/\s+/)[0] || 'أحمد';
  const amount = Number(price) || 0;
  const tier = tierOf(VISIT_NO);
  const next = nextTarget(VISIT_NO);
  const pct = next ? Math.round(((VISIT_NO - next.base) / (next.target - next.base)) * 100) : 100;
  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

  const msg =
    `أهلاً ${first}، شكراً لزيارتك ${SHOP} ✂️\n` +
    `الخدمة: ${service}\n` +
    `المبلغ: ${money(amount)}\n` +
    `كارت الولاء: زيارة رقم ${VISIT_NO}، باقي ${next ? next.target - VISIT_NO : 0} زيارات للمستوى ${next?.label ?? ''}\n` +
    `تفاصيل الإيصال: ${FAKE_LINK}\n` +
    `ننورك دايماً 🙏`;

  return (
    <div dir="rtl" className="min-h-screen bg-stone-100 px-4 py-6 text-stone-900">
      <div className="mx-auto max-w-sm space-y-4">
        <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
          <FlaskConical className="h-4 w-4" />
          صفحة تجريبية - كل البيانات هنا وهمية للعرض فقط
        </div>

        <div className="flex items-center justify-between gap-1">
          {STEPS.map((s, i) => (
            <button
              key={s}
              onClick={() => setStep(i)}
              className={`flex-1 rounded-lg px-1 py-2 text-[10px] font-bold transition ${
                i === step ? 'bg-stone-900 text-white' : i < step ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-stone-400'
              }`}
            >
              {i + 1}. {s}
            </button>
          ))}
        </div>

        {step === 0 && (
          <div className="card space-y-4 p-5">
            <h2 className="font-display text-base font-extrabold text-stone-900">تسجيل زيارة (كما يراها صاحب المحل)</h2>
            <label className="block text-xs font-bold text-stone-600">
              اسم العميل
              <input className="input mt-1 w-full" value={name} onChange={(e) => { setName(e.target.value); setRecorded(false); }} />
            </label>
            <label className="block text-xs font-bold text-stone-600">
              الخدمة
              <select className="input mt-1 w-full" value={service} onChange={(e) => { setService(e.target.value); setRecorded(false); }}>
                <option>حلاقة عامة</option>
                <option>دقن</option>
                <option>حلاقة + دقن</option>
                <option>تنضيف بشره</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-stone-600">
              المبلغ (جنيه)
              <input className="input mt-1 w-full" inputMode="numeric" value={price} onChange={(e) => { setPrice(e.target.value); setRecorded(false); }} />
            </label>
            <button
              onClick={() => setRecorded(true)}
              className="btn w-full rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white"
            >
              تسجيل الزيارة
            </button>
            {recorded && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  تم تسجيل الزيارة لـ {first} - {service} - {money(amount)}
                </div>
                <button onClick={() => setStep(1)} className="flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white">
                  التالي: إرسال الإيصال
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="card p-5">
              <h2 className="font-display text-base font-extrabold text-stone-900">قائمة الإيصالات في لوحة المحل</h2>
              <p className="mt-1 text-xs text-stone-500">بعد كل زيارة مسجلة يظهر زر الإرسال جنب الزيارة:</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50 px-3 py-2 text-xs">
                <span className="font-bold text-stone-800">{first} · {service} · النهارده</span>
                <button
                  onClick={() => setShowMsg(!showMsg)}
                  className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  إرسال إيصال
                </button>
              </div>
            </div>

            {showMsg && (
              <div className="card overflow-hidden">
                <div className="bg-[#075e54] px-4 py-2.5 text-xs font-bold text-white">واتساب - معاينة الرسالة الجاهزة</div>
                <div className="bg-[#e5ddd5] p-4">
                  <div className="mr-auto max-w-[85%] rounded-xl rounded-tr-none bg-[#dcf8c6] p-3 text-xs leading-6 text-stone-900 shadow-sm" style={{ whiteSpace: 'pre-line' }}>
                    {msg}
                  </div>
                </div>
                <div className="p-3">
                  <button onClick={() => setStep(2)} className="flex w-full items-center justify-center gap-1 rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white">
                    التالي: الإيصال كما يراه العميل
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
            {!showMsg && (
              <button onClick={() => setStep(2)} className="flex w-full items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white py-2 text-xs font-bold text-stone-600">
                تخطي للإيصال
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="card overflow-hidden">
              <div className="bg-stone-900 px-5 py-6 text-center text-white">
                <div className="mx-auto mb-3 grid h-14 w-14 place-items-center overflow-hidden rounded-2xl bg-white text-stone-900">
                  <Store className="h-6 w-6" />
                </div>
                <h1 className="font-display text-lg font-extrabold">{SHOP}</h1>
                <p className="mt-1 text-xs text-stone-300">{today}</p>
              </div>
              <div className="space-y-4 p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                  شكرًا يا {first}، تمت زيارتك
                </div>
                <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <div className="flex items-center gap-2 text-sm text-stone-800">
                    <Scissors className="h-4 w-4 text-stone-500" />
                    <span>{service}</span>
                  </div>
                </div>
                <div className="flex items-end justify-between border-t border-dashed border-stone-300 pt-4">
                  <span className="text-xs font-bold text-stone-500">الإجمالي</span>
                  <span className="font-display text-2xl font-extrabold text-stone-900">{money(amount)}</span>
                </div>
                <p className="text-[11px] text-stone-500">لا توجد أي رسوم إضافية عليك.</p>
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
                {next ? `الزيارة رقم ${VISIT_NO} · باقي ${next.target - VISIT_NO} زيارات للمستوى ${next.label}` : `الزيارة رقم ${VISIT_NO} · وصلت لأعلى مستوى، شكرًا لثقتك!`}
              </p>
            </div>

            <p className="text-center text-[11px] font-bold text-stone-400">ShaveUp by ULMI</p>

            <button onClick={() => setStep(0)} className="flex w-full items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white py-2 text-xs font-bold text-stone-600">
              <ChevronRight className="h-4 w-4" />
              إعادة التجربة من الأول
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
