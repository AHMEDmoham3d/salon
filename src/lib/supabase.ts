import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseApiKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

async function safeAuthLock<R>(
  name: string,
  _acquireTimeout: number,
  fn: () => Promise<R>
): Promise<R> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    try {
      return await navigator.locks.request(
        name,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            return await fn();
          }
          return await fn();
        }
      );
    } catch {
      return await fn();
    }
  }
  return await fn();
}

/*
 * Shop-admin requests carry the admin session token in a header so the
 * database can identify the shop (see current_shop_id() in Postgres).
 * Without a stored session the header is simply absent and every request
 * behaves exactly as before.
 */
const SHOP_SESSION_STORAGE_KEY = 'barber_admin_session';

function currentShopSessionToken(): string | null {
  try {
    const raw = sessionStorage.getItem(SHOP_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { sessionToken?: string };
    const token = typeof parsed?.sessionToken === 'string' ? parsed.sessionToken.trim() : '';
    return token || null;
  } catch {
    return null;
  }
}

function fetchWithShopSession(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const token = currentShopSessionToken();
  if (!token) return fetch(input, init);

  // A Request object can carry a body that is already in use, so it is passed
  // through untouched.
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return fetch(input, init);
  }

  // Only the REST endpoints accept this header. The functions gateway allows a
  // fixed header list and rejects anything else at the preflight.
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : '';

  if (!url.includes('/rest/v1/')) return fetch(input, init);

  const headers = new Headers(init?.headers ?? undefined);
  headers.set('x-shop-token', token);
  return fetch(input, { ...(init ?? {}), headers });
}

export const supabase = createClient(supabaseUrl, supabaseApiKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    lock: safeAuthLock,
  },
  global: {
    fetch: fetchWithShopSession,
  },
});

export type PlanItemType = 'package' | 'service';

/**
- Subscription plan or shop service belonging to a shop.
- New plans should always have the current shop_id.
 */
export type Plan = {
  id: string;
  name: string;
  description: string | null;
  haircut_count: number;
  price: number;
  duration_days: number;
  item_type?: PlanItemType;
  is_active: boolean;
  shop_id?: string | null;
  created_at: string;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  is_blocked: boolean;
  shop_id: string | null;
  created_at: string;
  whatsapp_transactional_opt_in?: boolean;
  whatsapp_opt_in_at?: string | null;
  whatsapp_opt_in_source?: string | null;
  whatsapp_opt_out_at?: string | null;
};

export type SubscriptionStatus = 'active' | 'expired' | 'cancelled';

export type Subscription = {
  id: string;
  customer_id: string;
  plan_id: string;
  start_date: string;
  end_date: string;
  haircuts_used: number;
  status: SubscriptionStatus;
  shop_id?: string | null;
  created_at: string;
  plan?: Plan;
};

export type PaymentType = 'subscription' | 'paid';

/**
- Payment methods supported by payment_transactions.
 */
export type PaymentMethod =
  | 'cash'
  | 'instapay'
  | 'vodafone_cash'
  | 'card';

/**
- Payment transaction stored in Supabase.
 */
export type PaymentTransaction = {
  id: string;
  shop_id: string | null;
  customer_id: string | null;
  visit_id: string | null;
  subscription_id: string | null;
  payment_kind: 'visit' | 'subscription' | 'other';
  amount: number;
  company_fee_amount: number;
  service_name: string | null;
  payment_method: PaymentMethod | 'unknown';
  payment_status: 'recorded' | 'refunded' | 'void';
  payment_date: string;
  notes: string | null;
  external_reference: string | null;
  created_at: string;
};

export type Visit = {
  id: string;
  customer_id: string;
  subscription_id: string | null;
  payment_type: PaymentType;
  haircut_type: string | null;
  charge_amount: number;
  visit_date: string;
  notes: string | null;
  shop_id?: string | null;
  created_at: string;
};

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type Booking = {
  id: string;
  booking_number: number;
  booking_code: string;
  shop_id: string;
  customer_id: string;
  plan_id: string | null;
  subscription_id: string | null;
  visit_id: string | null;
  service_name: string;
  duration_minutes: number;
  start_at: string;
  end_at: string;
  status: BookingStatus;
  auto_confirmed: boolean;
  confirm_reason: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  customer?: Customer;
  plan?: Plan;
  subscription?: Subscription;
};

export type CustomerWithStats = Customer & {
  visits_count: number;
  active_subscription: Subscription | null;
  total_paid: number;
};

export const REGULAR_HAIRCUT_PRICE = 50;

export const COMPANY_FEE_PER_VISIT = 10;

export const COMPANY_NAME = 'رؤية';

export const SYSTEM_NAME = 'BarberOS';

export type ShopStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'blocked';

export type Shop = {
  id: string;
  shop_name: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string;
  national_id: string;
  shop_type: string;
  has_branches: boolean;
  branch_count: number;
  shop_address: string | null;
  personal_address: string | null;
  year_started: number | null;
  approved_at: string | null;
  status: ShopStatus;
  logo_url?: string | null;
  regular_haircut_price?: number;
  created_at: string;
  updated_at: string;
};

export type ShopAdmin = {
  id: string;
  shop_id: string;
  full_name: string;
  phone: string;
  email: string;
  national_id: string | null;
  created_at: string;
};