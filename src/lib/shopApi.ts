
import {
  supabase,
  type Shop,
  type ShopAdmin,
  type ShopStatus,
  COMPANY_FEE_PER_VISIT,
} from './supabase';

export type { Shop, ShopAdmin, ShopStatus };

const SHOP_LOGOS_BUCKET = 'shop-logos';
const MAX_SHOP_LOGO_SIZE = 2 * 1024 * 1024;
const ALLOWED_SHOP_LOGO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

/* ---------- Shared helpers ---------- */

function getMonthKey(dateValue: string): string {
  const date = new Date(dateValue);

  if (!Number.isFinite(date.getTime())) {
    return '';
  }

  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, '0')}`;
}

function getCurrentMonthStart(): string {
  const now = new Date();

  return new Date(
    now.getFullYear(),
    now.getMonth(),
    1
  ).toISOString();
}

function isInCurrentMonth(
  dateValue: string,
  monthStart: string
): boolean {
  const date = new Date(dateValue).getTime();
  const start = new Date(monthStart).getTime();

  return (
    Number.isFinite(date) &&
    Number.isFinite(start) &&
    date >= start
  );
}

function getRecordedFee(
  transactions: {
    company_fee_amount: number | null;
  }[]
): number {
  return transactions.reduce(
    (sum, transaction) =>
      sum + Number(transaction.company_fee_amount ?? 0),
    0
  );
}

function getFeeUnits(fee: number): number {
  return fee / COMPANY_FEE_PER_VISIT;
}

/* ---------- Shop registration ---------- */

export type ShopRegistration = {
  shop_name: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string;
  national_id: string;
  shop_type: string;
  has_branches: boolean;
  branch_count: number;
  shop_address: string;
  personal_address: string;
  year_started: number;
  admin_full_name: string;
  admin_phone: string;
  admin_email: string;
  admin_national_id: string;
};

export async function registerShop(
  data: ShopRegistration
): Promise<{ shop: Shop }> {
  const { data: shop, error: sErr } = await supabase
    .from('shops')
    .insert({
      shop_name: data.shop_name.trim(),
      owner_name: data.owner_name.trim(),
      owner_phone: data.owner_phone.trim(),
      owner_email: data.owner_email.trim().toLowerCase(),
      national_id: data.national_id.trim(),
      shop_type: data.shop_type,
      has_branches: data.has_branches,
      branch_count: data.branch_count,
      shop_address: data.shop_address.trim(),
      personal_address: data.personal_address.trim(),
      year_started: data.year_started,
      status: 'pending',
    })
    .select()
    .single();

  if (sErr) throw sErr;

  // Public (anon) reads of shop_admins are closed, so the insert must not ask
  // for the row back. The admin row is read later through shop-admin-verify
  // with the owner's session token.
  const { error: aErr } = await supabase
    .from('shop_admins')
    .insert({
      shop_id: shop.id,
      full_name: data.admin_full_name.trim(),
      phone: data.admin_phone.trim(),
      email: data.admin_email.trim().toLowerCase(),
      national_id: data.admin_national_id.trim(),
    });

  if (aErr) throw aErr;

  return { shop };
}

/* ---------- Admin login (server-side lookup + session) ---------- */

export async function adminLogin(
  phone: string,
  email: string
): Promise<{
  shop: Shop;
  admin: ShopAdmin;
  sessionToken: string;
  expiresAt: string;
} | null> {
  const normalizedPhone = phone.trim();
  const normalizedEmail = email.trim().toLowerCase();

  if (!normalizedPhone || !normalizedEmail) {
    return null;
  }

  const { data, error } = await supabase.functions.invoke(
    'shop-admin-login',
    {
      body: {
        phone: normalizedPhone,
        email: normalizedEmail,
      },
    }
  );

  if (error) {
    throw error;
  }

  if (
    !data?.ok ||
    !data.shop ||
    !data.admin ||
    !data.sessionToken ||
    !data.expiresAt
  ) {
    return null;
  }

  return {
    shop: data.shop as Shop,
    admin: data.admin as ShopAdmin,
    sessionToken: data.sessionToken as string,
    expiresAt: data.expiresAt as string,
  };
}

/* ---------- Admin session verification ---------- */

export async function verifyAdminSession(
  sessionToken: string
): Promise<{
  shop: Shop;
  admin: ShopAdmin;
  expiresAt: string;
} | null> {
  if (
    typeof sessionToken !== 'string' ||
    !sessionToken.trim()
  ) {
    return null;
  }

  const { data, error } = await supabase.functions.invoke(
    'shop-admin-verify',
    {
      body: {
        sessionToken,
      },
    }
  );

  if (error) {
    console.error(
      'Session verification request failed:',
      error
    );

    throw error;
  }

  if (
    !data?.ok ||
    !data.shop ||
    !data.admin ||
    !data.expiresAt
  ) {
    return null;
  }

  const expiresAt = new Date(data.expiresAt);

  if (
    !Number.isFinite(expiresAt.getTime()) ||
    expiresAt.getTime() <= Date.now()
  ) {
    return null;
  }

  return {
    shop: data.shop as Shop,
    admin: data.admin as ShopAdmin,
    expiresAt: data.expiresAt as string,
  };
}

/*
 * Public pages read the shops table directly today. When that table is closed
 * to anonymous requests they fall back to the public view, which carries only
 * the columns a customer needs (no owner phone, no national id).
 */
function isPermissionError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  if (code === '42501' || code === '401' || code === '403') return true;
  return (error.message ?? '').toLowerCase().includes('permission denied');
}

export async function getShopById(
  shopId: string
): Promise<Shop | null> {
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('id', shopId)
    .maybeSingle();

  // The row-level policy hides other shops without raising an error, so an
  // empty result means "not visible here" and the public view is the next stop.
  if (!error && data) return data;

  if (error && !isPermissionError(error)) throw error;

  const { data: publicRow, error: publicError } = await supabase
    .from('shops_public')
    .select('*')
    .eq('id', shopId)
    .maybeSingle();

  if (publicError) throw publicError;

  return (publicRow as Shop | null) ?? null;
}

export async function getShopAdmin(
  shopId: string
): Promise<ShopAdmin | null> {
  const { data, error } = await supabase
    .from('shop_admins')
    .select('*')
    .eq('shop_id', shopId)
    .maybeSingle();

  if (error) throw error;

  return data;
}

/* ---------- Shop branding and settings ---------- */

export type ShopSettingsUpdate = {
  shop_name?: string;
  logo_url?: string | null;
  regular_haircut_price?: number;
};

export async function updateShopSettings(
  shopId: string,
  updates: ShopSettingsUpdate
): Promise<Shop> {
  if (!shopId) {
    throw new Error('معرّف المحل غير موجود.');
  }

  if (
    updates.regular_haircut_price !== undefined &&
    (
      !Number.isFinite(updates.regular_haircut_price) ||
      updates.regular_haircut_price < 0
    )
  ) {
    throw new Error(
      'سعر الحلاقة يجب أن يكون رقمًا صحيحًا أكبر من أو يساوي صفر.'
    );
  }

  const payload: ShopSettingsUpdate & { updated_at: string } = {
    ...updates,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('shops')
    .update(payload)
    .eq('id', shopId)
    .select('*')
    .single();

  if (error) throw error;

  return data;
}

export async function uploadShopLogo(
  shopId: string,
  file: File
): Promise<Shop> {
  if (!shopId) {
    throw new Error('معرّف المحل غير موجود.');
  }

  if (!file) {
    throw new Error('من فضلك اختر صورة للشعار.');
  }

  if (!ALLOWED_SHOP_LOGO_TYPES.includes(file.type)) {
    throw new Error(
      'صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP.'
    );
  }

  if (file.size > MAX_SHOP_LOGO_SIZE) {
    throw new Error(
      'حجم الشعار يجب ألا يزيد عن 2 ميجابايت.'
    );
  }

  const fileExtension =
    file.type === 'image/jpeg'
      ? 'jpg'
      : file.type.split('/')[1];

  const filePath = `${shopId}/logo-${Date.now()}.${fileExtension}`;

  const { error: uploadError } = await supabase.storage
    .from(SHOP_LOGOS_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) throw uploadError;

  const { data: publicUrlData } = supabase.storage
    .from(SHOP_LOGOS_BUCKET)
    .getPublicUrl(filePath);

  return updateShopSettings(shopId, {
    logo_url: publicUrlData.publicUrl,
  });
}

/* ---------- Company dashboard: all shops ---------- */

export async function getAllShops(): Promise<Shop[]> {
  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .order('created_at', { ascending: false });

  if (!error && data && data.length > 0) return data;

  if (error && !isPermissionError(error)) throw error;

  const { data: publicRows, error: publicError } = await supabase
    .from('shops_public')
    .select('*')
    .order('created_at', { ascending: false });

  if (publicError) throw publicError;

  return (publicRows as Shop[] | null) ?? [];
}

export async function updateShopStatus(
  shopId: string,
  status: ShopStatus
): Promise<void> {
  const updates: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };

  if (status === 'approved') {
    updates.approved_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from('shops')
    .update(updates)
    .eq('id', shopId);

  if (error) throw error;
}

export async function deleteShop(shopId: string): Promise<void> {
  const { error } = await supabase
    .from('shops')
    .delete()
    .eq('id', shopId);

  if (error) throw error;
}

/* ---------- Shop-scoped data ---------- */

export async function getShopCustomers(shopId: string) {
  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return data ?? [];
}

export async function getShopVisits(shopId: string) {
  const { data, error } = await supabase
    .from('visits')
    .select('*')
    .eq('shop_id', shopId)
    .order('visit_date', { ascending: false });

  if (error) throw error;

  return data ?? [];
}

export async function getAllVisits(): Promise<{
  id: string;
  customer_id: string;
  shop_id: string | null;
  payment_type: string;
  charge_amount: number;
  visit_date: string;
  haircut_type: string | null;
}[]> {
  const { data, error } = await supabase
    .from('visits')
    .select(
      'id, customer_id, shop_id, payment_type, charge_amount, visit_date, haircut_type'
    )
    .order('visit_date', { ascending: false });

  if (error) throw error;

  return data ?? [];
}

/* ---------- Recorded payment transactions ---------- */

async function getShopPaymentTransactions(shopId: string) {
  const { data, error } = await supabase
    .from('payment_transactions')
    .select(
      'id, shop_id, customer_id, visit_id, subscription_id, payment_kind, amount, payment_status, payment_date, company_fee_amount, service_name'
    )
    .eq('shop_id', shopId)
    .eq('payment_status', 'recorded')
    .order('payment_date', { ascending: false });

  if (error) throw error;

  return data ?? [];
}

async function getAllRecordedPaymentTransactions() {
  const { data, error } = await supabase
    .from('payment_transactions')
    .select(
      'id, shop_id, customer_id, visit_id, subscription_id, payment_kind, amount, payment_status, payment_date, company_fee_amount, service_name'
    )
    .eq('payment_status', 'recorded')
    .order('payment_date', { ascending: false });

  if (error) throw error;

  return data ?? [];
}

/* ---------- Shop revenue + company fee ---------- */

export type ShopInvoice = {
  shop: Shop;
  thisMonthVisits: number;
  thisMonthFee: number;
  totalVisits: number;
  totalFee: number;
  thisMonthRevenue: number;
  thisMonthNetRevenue: number;
  thisMonthFeeUnits: number;
  totalFeeUnits: number;
  isPaid: boolean;
};

export type MonthFeeDetail = {
  month: string;
  monthLabel: string;
  visits: number;
  fee: number;
  feeUnits: number;
  paid: boolean;
};

export async function getShopInvoice(
  shopId: string
): Promise<ShopInvoice | null> {
  const shop = await getShopById(shopId);

  if (!shop) return null;

  const [visits, transactions] = await Promise.all([
    getShopVisits(shopId),
    getShopPaymentTransactions(shopId),
  ]);

  const monthStart = getCurrentMonthStart();

  // Actual visits are counted independently from company fees.
  const thisMonthVisits = visits.filter((visit) =>
    isInCurrentMonth(visit.visit_date, monthStart)
  );

  // Company fees come only from explicitly recorded transactions.
  // Package usage does not create a new company fee.
  const thisMonthTransactions = transactions.filter(
    (transaction) =>
      isInCurrentMonth(transaction.payment_date, monthStart)
  );

  const thisMonthFee = getRecordedFee(
    thisMonthTransactions
  );

  const totalFee = getRecordedFee(transactions);

  // Revenue includes recorded visit, subscription and other payments.
  const thisMonthRevenue = thisMonthTransactions.reduce(
    (sum, transaction) =>
      sum + Number(transaction.amount ?? 0),
    0
  );

  const thisMonthNetRevenue =
    thisMonthRevenue - thisMonthFee;

  return {
    shop,
    thisMonthVisits: thisMonthVisits.length,
    thisMonthFee,
    totalVisits: visits.length,
    totalFee,
    thisMonthRevenue,
    thisMonthNetRevenue,
    thisMonthFeeUnits: getFeeUnits(thisMonthFee),
    totalFeeUnits: getFeeUnits(totalFee),
    isPaid: false,
  };
}

/* ---------- Company-wide fees ---------- */

export async function getCompanyTotalFees(): Promise<{
  totalShops: number;
  approvedShops: number;
  pendingShops: number;
  totalVisits: number;
  totalFees: number;
  thisMonthFees: number;
  thisMonthVisits: number;
  totalFeeUnits: number;
  thisMonthFeeUnits: number;
  shopBreakdown: {
    shop: Shop;
    visits: number;
    fee: number;
    feeUnits: number;
    thisMonthVisits: number;
    thisMonthFee: number;
    thisMonthFeeUnits: number;
    paid: boolean;
  }[];
}> {
  const [shops, allVisits, allTransactions, subsRes] =
    await Promise.all([
      getAllShops(),
      getAllVisits(),
      getAllRecordedPaymentTransactions(),
      supabase
        .from('subscriptions')
        .select('id, shop_id, status, created_at, plan:plans(haircut_count)'),
    ]);
  const allSubs = (subsRes.data ?? []) as unknown as {
    id: string;
    shop_id: string | null;
    status: string;
    created_at: string;
    plan: { haircut_count?: number } | { haircut_count?: number }[] | null;
  }[];
  const txVisitIds = new Set<string>();
  const txSubIds = new Set<string>();
  for (const t of allTransactions as { visit_id?: string | null; subscription_id?: string | null }[]) {
    if (t.visit_id) txVisitIds.add(t.visit_id);
    if (t.subscription_id) txSubIds.add(t.subscription_id);
  }

  const approvedShops = shops.filter(
    (shop) => shop.status === 'approved'
  );

  const pendingShops = shops.filter(
    (shop) => shop.status === 'pending'
  );

  const monthStart = getCurrentMonthStart();

  let totalVisits = 0;
  let thisMonthVisits = 0;
  let totalFees = 0;
  let thisMonthFees = 0;

  const shopBreakdown: {
    shop: Shop;
    visits: number;
    fee: number;
    feeUnits: number;
    thisMonthVisits: number;
    thisMonthFee: number;
    thisMonthFeeUnits: number;
    paid: boolean;
  }[] = [];

  for (const shop of approvedShops) {
    const shopVisits = allVisits.filter(
      (visit) => visit.shop_id === shop.id
    );

    const shopThisMonthVisits = shopVisits.filter(
      (visit) =>
        isInCurrentMonth(visit.visit_date, monthStart)
    );

    const shopTransactions = allTransactions.filter(
      (transaction) => transaction.shop_id === shop.id
    );

    const shopThisMonthTransactions =
      shopTransactions.filter((transaction) =>
        isInCurrentMonth(transaction.payment_date, monthStart)
      );

    // Same rule as the shop page: recorded fees + fees for visits and packages that have no recorded transaction.
    const legacyPaid = shopVisits.filter(
      (visit) => visit.payment_type === 'paid' && !txVisitIds.has(visit.id)
    );
    const legacySubs = allSubs.filter(
      (s) =>
        s.shop_id === shop.id &&
        (s.status === 'active' || s.status === 'expired') &&
        !txSubIds.has(s.id)
    );
    const subFee = (s: (typeof allSubs)[number]) => {
      const p = Array.isArray(s.plan) ? s.plan[0] : s.plan;
      return Number(p?.haircut_count ?? 0) * COMPANY_FEE_PER_VISIT;
    };
    const fee =
      getRecordedFee(shopTransactions) +
      legacyPaid.length * COMPANY_FEE_PER_VISIT +
      legacySubs.reduce((a, s) => a + subFee(s), 0);

    const thisMonthFee =
      getRecordedFee(shopThisMonthTransactions) +
      legacyPaid.filter((x) => isInCurrentMonth(x.visit_date, monthStart)).length *
        COMPANY_FEE_PER_VISIT +
      legacySubs
        .filter((s) => isInCurrentMonth(s.created_at, monthStart))
        .reduce((a, s) => a + subFee(s), 0);

    totalVisits += shopVisits.length;
    thisMonthVisits += shopThisMonthVisits.length;
    totalFees += fee;
    thisMonthFees += thisMonthFee;

    shopBreakdown.push({
      shop,
      visits: shopVisits.length,
      fee,
      feeUnits: getFeeUnits(fee),
      thisMonthVisits: shopThisMonthVisits.length,
      thisMonthFee,
      thisMonthFeeUnits: getFeeUnits(thisMonthFee),
      paid: false,
    });
  }

  return {
    totalShops: shops.length,
    approvedShops: approvedShops.length,
    pendingShops: pendingShops.length,
    totalVisits,
    totalFees,
    thisMonthFees,
    thisMonthVisits,
    totalFeeUnits: getFeeUnits(totalFees),
    thisMonthFeeUnits: getFeeUnits(thisMonthFees),
    shopBreakdown,
  };
}

/* ---------- Monthly fee history per shop ---------- */

export async function getShopMonthlyFees(
  shopId: string
): Promise<MonthFeeDetail[]> {
  const [visits, transactions] = await Promise.all([
    getShopVisits(shopId),
    getShopPaymentTransactions(shopId),
  ]);

  const monthlyData = new Map<
    string,
    {
      visits: number;
      fee: number;
    }
  >();

  // Count actual visits independently from fee transactions.
  for (const visit of visits) {
    const key = getMonthKey(visit.visit_date);

    if (!key) continue;

    const current = monthlyData.get(key) ?? {
      visits: 0,
      fee: 0,
    };

    current.visits += 1;
    monthlyData.set(key, current);
  }

  // Add only recorded company fees.
  for (const transaction of transactions) {
    const key = getMonthKey(transaction.payment_date);

    if (!key) continue;

    const current = monthlyData.get(key) ?? {
      visits: 0,
      fee: 0,
    };

    current.fee += Number(
      transaction.company_fee_amount ?? 0
    );

    monthlyData.set(key, current);
  }

  const result: MonthFeeDetail[] = [];

  for (const [month, values] of monthlyData) {
    const [year, monthNumber] = month.split('-');

    const label = new Intl.DateTimeFormat('ar-EG', {
      month: 'long',
      year: 'numeric',
    }).format(
      new Date(
        Number(year),
        Number(monthNumber) - 1
      )
    );

    result.push({
      month,
      monthLabel: label,
      visits: values.visits,
      fee: values.fee,
      feeUnits: getFeeUnits(values.fee),
      paid: false,
    });
  }

  result.sort(
    (a, b) => b.month.localeCompare(a.month)
  );

  return result;
}
