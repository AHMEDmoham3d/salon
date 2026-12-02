import { useState } from 'react';
import { CheckCircle2, Scissors, Award, Store, Send, ChevronLeft, Search, Coins, Clock, XCircle, FlaskConical } from 'lucide-react';
import Modal from '@/components/Modal';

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
const FEE = 10;
const FAKE_LINK = 'https://shaveup.vercel.app/#/receipt/xxxx-demo';
const FAKE_CUSTOMERS = ['أحمد', 'محمود', 'كريم'];

const STEPS = ['صاحب المحل يسجّل الزيارة', 'يبعت الإيصال على واتساب', 'العميل يفتح الإيصال'];

export default function ReceiptDemoPage() {
  const [step, setStep] = useState(0);
  const [service, setService] = useState('حلاقة عامة');
  const [price, setPrice] = useState(100);
  const [payMethod, setPayMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState('أحمد');
  const [recordedFor, setRecordedFor] = useState<string | null>(null);

  const visible = FAKE_CUSTOMERS.filter((n) => n.includes(query.trim()));
  const first = (recordedFor ?? 'أحمد').trim().split(/\s+/)[0];
  const tier = tierOf(VISIT_NO);
  const next = nextTarget(VISIT_NO);
  const pct = next ? Math.round(((VISIT_NO - next.base) / (next.target - next.base)) * 100) : 100;
  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

  const msg =
    `أهلاً ${first}، شكراً لزيارتك ${SHOP} ✂️\n` +
    `الخدمة: ${service}\n` +
    `المبلغ: ${money(price)}\n` +
    `كارت الولاء: زيارة رقم ${VISIT_NO}، باقي ${next ? next.target - VISIT_NO : 0} زيارات للمستوى ${next?.label ?? ''}\n` +
    `تفاصيل الإيصال: ${FAKE_LINK}\n` +
    `ننورك دايماً 🙏`;

  const confirmRecord = () => {
    setRecordedFor(target);
    setModalOpen(false);
  };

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
          <div className="space-y-4">
            <p className="text-center text-[11px] font-bold text-stone-500">هنا بالظبط شكل تبويب «الزيارات» في لوحة المحل: بحث بالاسم، بعدين تسجيل الزيارة للعميل</p>

            <div className="relative">
              <Search className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} className="input bg-white pr-11" placeholder="ابحث عن عميل..." />
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500">
              <Clock className="h-4 w-4" />
              <span>زيارات اليوم — {today}</span>
            </div>

            {visible.length === 0 ? (
              <div className="card p-6 text-center text-xs font-bold text-stone-500">لا يوجد عملاء مطابقون</div>
            ) : (
              visible.map((name) => {
                const recorded = recordedFor === name;
                return (
                  <div key={name} className={`card flex flex-wrap items-center justify-between gap-3 p-3.5 transition ${recorded ? 'border-emerald-200 bg-emerald-50/30' : ''}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 font-display text-sm font-extrabold text-white">{name.charAt(0)}</div>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-stone-900">{name}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="badge bg-stone-100 text-stone-600">غير مشترك</span>
                          {recorded && (
                            <span className="badge bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              {money(price)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {recorded ? (
                        <>
                          <button
                            onClick={() => setStep(1)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                          >
                            <Send className="h-4 w-4" />
                            إرسال إيصال
                          </button>
                          <button
                            onClick={() => setRecordedFor(null)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                          >
                            <XCircle className="h-4 w-4 text-stone-500" />
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => { setTarget(name); setModalOpen(true); }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-stone-800"
                        >
                          <Scissors className="h-4 w-4" />
                          زاره — {money(price)}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {recordedFor && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-[11px] font-bold text-emerald-700">
                الزيارة اتسجلت لـ {recordedFor} - وزر «إرسال إيصال» ظهر في نفس السطر. اضغط عليه.
              </p>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-center text-[11px] font-bold text-stone-500">الزر بيفتح واتساب على رقم العميل بالرسالة دي جاهزة</p>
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
                  <span className="font-display text-2xl font-extrabold text-stone-900">{money(price)}</span>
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

            <button onClick={() => { setStep(0); setRecordedFor(null); setQuery(''); }} className="flex w-full items-center justify-center gap-1 rounded-xl border border-stone-300 bg-white py-2 text-xs font-bold text-stone-600">
              إعادة التجربة من الأول
            </button>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="تسجيل زيارة" maxWidth="max-w-md">
        <div className="space-y-4">
          <div>
            <label className="label">اسم الخدمة *</label>
            <input value={service} onChange={(e) => setService(e.target.value)} className="input" placeholder="مثال: حلاقة، تنظيف بشرة، تهذيب لحية" />
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs font-bold leading-relaxed text-stone-800">
            <span className="flex items-start gap-1.5">
              <Coins className="mt-0.5 h-4 w-4 shrink-0 text-stone-700" />
              حلاقة عادية مدفوعة — رسوم الشركة {money(FEE)} والصافي ({money(Math.max(0, price - FEE))})
            </span>
          </div>

          <div>
            <label className="label">سعر الحلاقة العادية *</label>
            <input type="number" min={0.01} step="0.01" value={price} onChange={(e) => setPrice(Number(e.target.value))} className="input" />
          </div>

          <div>
            <label className="label">طريقة الدفع *</label>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="input">
              <option value="cash">كاش</option>
              <option value="instapay">InstaPay</option>
              <option value="vodafone_cash">Vodafone Cash</option>
              <option value="card">بطاقة بنكية</option>
            </select>
          </div>

          <div>
            <label className="label">ملاحظات</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="input min-h-16 resize-none" placeholder="اختياري" />
          </div>

          <div className="flex gap-3">
            <button
              onClick={confirmRecord}
              disabled={!service.trim() || !Number.isFinite(price) || price <= 0}
              className="btn-primary flex-1"
            >
              <Scissors className="h-4 w-4" />
              تأكيد التسجيل
            </button>
            <button onClick={() => setModalOpen(false)} className="btn-ghost">
              إلغاء
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
