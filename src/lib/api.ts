import axios, { AxiosError } from 'axios'
import { auth } from './firebase'

const FALLBACK_API_URL = 'https://blorbmart-tr1i.onrender.com'

/**
 * The API host.
 *
 * `??` is deliberately not used here. A hosting dashboard holding
 * `VITE_API_URL` with an empty value builds to an empty string, not
 * `undefined` — so `??` keeps it, axios reads '' as "same origin", and every
 * call lands on the static host serving this console instead of the backend.
 * That host answers 404 to /api/*, so the admin gate never resolves and the
 * console looks broken to someone who signed in perfectly well. This shipped
 * twice: first on the rider app, then here.
 */
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
export const BASE_URL = configuredApiUrl
  ? configuredApiUrl.replace(/[/]+$/, '')
  : FALLBACK_API_URL

/**
 * 45s, not the usual 20.
 *
 * The API sleeps when idle and this console is often the first thing opened
 * in the morning, so the first request of the day pays a cold start. A short
 * timeout there produces a dashboard that looks broken exactly when somebody
 * is checking whether anything is broken.
 */
const api = axios.create({ baseURL: BASE_URL, timeout: 45_000 })

api.interceptors.request.use(async (config) => {
  const user = auth.currentUser
  if (user) config.headers.Authorization = `Bearer ${await user.getIdToken()}`
  return config
})

export function errorMessage(error: unknown, fallback = 'Something went wrong.') {
  const e = error as AxiosError<{ message?: string }>
  if (e?.response?.data?.message) return e.response.data.message
  if (e?.code === 'ECONNABORTED') return 'The API did not respond in time. It may be waking up — retry.'
  if (e?.message === 'Network Error') return 'Cannot reach the API. Check your connection.'
  const status = e?.response?.status
  if (status === 403) return 'Your account does not have admin access.'
  if (status === 401) return 'Your session expired. Sign in again.'
  if (status === 404) return 'That endpoint does not exist on this server. Check the deployed backend version.'
  if (status && status >= 500) return 'The API failed on this request. Check server logs.'
  return fallback
}

export function errorStatus(error: unknown): number | null {
  return (error as AxiosError)?.response?.status ?? null
}

const unwrap = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data)

/* ────────────────────────────── Shared types ─────────────────────────── */

export interface Paged<T> {
  count: number
  pagination?: { page: number; pageSize: number; hasMore: boolean; nextPage: number | null } | null
  nextCursor?: { cursorId: string; cursorCreatedAt: number | null } | null
  items: T[]
}

export interface AdminIdentity {
  uid: string
  email: string | null
  role: string | null
  admin: boolean
}

export interface Overview {
  counts: { users: number; vendors: number; products: number; orders: number; riders: number }
  activity: { orders24h: number; orders7d: number; bills24h: number; gmv24h: number; paid24h: number }
  queues: { ridersPending: number; vendorsPending: number; ridersOnline: number }
  orderStatus: Record<string, number>
  sampledOrders: number
}

export interface Health {
  checkedAt: number
  firestore: { ok: boolean; latencyMs: number; error: string | null; grade: 'good' | 'slow' | 'degraded' }
  process: {
    uptimeSeconds: number
    memoryMb: number
    nodeVersion: string
    loadAverage: number
    environment: string
  }
  integrations: { name: string; configured: boolean; detail: string }[]
  signals: {
    orders1h: number
    orders24h: number
    failedBills24h: number
    pendingRiderWithdrawals: number
    ridersOnline: number
  }
}

export interface Rider {
  uid: string
  firstName: string
  lastName: string
  displayName: string
  email: string | null
  phone: string | null
  status: 'onboarding' | 'pending' | 'active' | 'suspended' | 'rejected'
  onboardingStep: string | null
  onboardingComplete: boolean
  vehicleType: string | null
  plateNumber: string | null
  universityId: string | null
  universityName: string | null
  isAvailable: boolean
  online: boolean
  rating: number
  deliveriesCompleted: number
  deliveriesCancelled: number
  documents: {
    idType: string
    idNumber: string
    fullName?: string | null
    selfieUrl?: string | null
    idImageUrl?: string | null
  } | null
  photoUrl: string | null
  verification: {
    status: VerificationStatus
    reason: string | null
    submittedAt: number | null
    decidedAt: number | null
  }
  lastSeenAt: number | null
  createdAt: number | null
}

export interface Withdrawal {
  id: string
  system: 'rider' | 'seller'
  userId: string | null
  amount: number
  status: string
  bankName: string | null
  accountMasked: string | null
  accountName: string | null
  reference: string | null
  failureReason: string | null
  initiatedAt: number | null
  completedAt: number | null
}

export interface WalletSummary {
  systems: {
    system: string
    wallets: number
    truncated: boolean
    availableBalance: number
    cashOutstanding: number
    totalEarned: number
  }[]
  totalFloat: number
  cashOutstanding: number
  pendingWithdrawals: { system: string; count: number; amount: number }[]
  cap: number
}

export interface BillPayment {
  id: string
  userId: string | null
  category: string | null
  serviceId: string | null
  serviceName: string | null
  recipient: string | null
  /** The value bought, before the transaction fee. */
  amount: number
  /** The transaction fee added on top, per the dashboard settings. */
  fee: number
  /** What the customer was actually charged: amount + fee. */
  total: number
  cashback: number
  status: string | null
  reference: string | null
  providerRef: string | null
  simulated: boolean
  createdAt: number | null
}

export interface CampusMaintenance {
  enabled: boolean
  message: string | null
  startedAt?: string | null
  startedBy?: string | null
  endedAt?: string | null
}

export interface CampusHeadOfOps {
  userId: string
  email: string | null
  name: string | null
  phone: string | null
  status: 'active' | 'revoked'
  assignedAt: string | null
  assignedBy: string | null
  revokedAt: string | null
  mustChangePassword: boolean
}

export interface CampusRow {
  id: string
  name: string
  shortName: string
  state: string | null
  city: string | null
  stores: number
  products: number
  riders: number
  activeRiders: number
  buyers: number
  live: boolean
  active: boolean
  maintenance: CampusMaintenance
  headOfOps: CampusHeadOfOps | null
  /** 'seed' ships in the backend's static registry; 'firestore' was added here. */
  source: 'seed' | 'firestore'
}

/** The management view: identity and operational state, without the counts. */
export interface CampusRecord {
  id: string
  name: string
  shortName: string
  state: string | null
  city: string | null
  active: boolean
  source: 'seed' | 'firestore'
  maintenance: CampusMaintenance
  headOfOps: CampusHeadOfOps | null
  createdAt: string | null
  updatedAt: string | null
}

export interface AssignHeadResult {
  campus: CampusRecord
  userId: string
  email: string
  accountCreated: boolean
  emailed: boolean
  emailError: string | null
  /**
   * Present only when the credentials email did not send. The backend
   * withholds it on success rather than putting a live password into a
   * response that lands in browser history and error trackers.
   */
  temporaryPassword?: string
}

export interface BroadcastResult {
  campus: { id: string; name: string }
  audience: string
  channels: string[]
  result: {
    inApp?: { sentCount: number; totalUsers: number; skipped?: boolean }
    push?: { sentCount: number; failedCount: number; totalTokens: number; skipped?: boolean }
    email?: { sentCount: number; failedCount: number; totalEmails: number; skipped?: boolean }
  }
}

export interface Delivery {
  id: string
  orderId: string | null
  riderId: string | null
  riderName: string | null
  status: string | null
  mode: string | null
  settlement: string | null
  storeName: string | null
  dropoffArea: string | null
  earnings: number
  cashToPay: number
  /** Cash the rider has already handed the restaurant; only on the active list. */
  cashPaidAmount?: number
  createdAt: number | null
  deliveredAt: number | null
}

export interface TicketTier {
  id: string
  name: string
  description: string
  price: number
  free: boolean
  quantity: number
  sold: number
  remaining: number | null
  soldOut: boolean
  maxPerOrder: number
  /** 0 = no cap. How many one account may hold in total, across orders. */
  maxPerAccount: number
  salesEndAt: string | null
}

export interface BlorbEvent {
  id: string
  organizerId: string
  organizerName: string
  storeId: string
  title: string
  description: string
  category: string
  coverUrl: string
  venueName: string
  venueAddress: string
  city: string
  startsAt: string | null
  endsAt: string | null
  status: 'draft' | 'published' | 'cancelled'
  currency: string
  ticketTypes: TicketTier[]
  totalCapacity: number
  totalSold: number
}

/** What the organizer console needs to know about one ticket holder. */
export interface EventTicket {
  id: string
  eventTitle: string
  ticketTypeName: string
  holderName: string
  holderPhone: string
  price: number
  status: string
  createdAt: string | null
  usedAt: string | null
}

/** The shape the events API accepts back. Tier ids are preserved on edit so
 *  `sold` counts survive; a new tier simply arrives without one. */
export interface EventDraft {
  title: string
  description: string
  category: string
  coverUrl: string
  venueName: string
  venueAddress: string
  city: string
  startsAt: string
  endsAt: string | null
  organizerName: string
  /** The brand's store: the event becomes theirs, and so does the ticket money. */
  organizerStoreId?: string
  status: 'draft' | 'published' | 'cancelled'
  ticketTypes: {
    id?: string
    name: string
    description: string
    price: number
    quantity: number
    maxPerOrder: number
    maxPerAccount: number
  }[]
}

/** Rows from the pre-existing admin router, which returns loosely-typed docs. */
export type Row = Record<string, unknown>

/* ─────────────────────────────── Careers ─────────────────────────────── */

export type WorkType = 'onsite' | 'remote' | 'hybrid'
export type EmploymentType = 'full_time' | 'part_time' | 'internship' | 'contract'
export type JobStatus = 'draft' | 'published' | 'closed'
export type ApplicationStatus = 'new' | 'reviewing' | 'shortlisted' | 'rejected' | 'hired'

export interface CareerJob {
  id: string
  title: string
  department: string
  workType: WorkType
  location: string
  employmentType: EmploymentType
  description: string
  requirements: string[]
  /** When the role last went live. Null while it is a draft. */
  postedAt: string | null
  deadline: string | null
  status: JobStatus
  /** Published and not past its deadline — the only state that takes applications. */
  open: boolean
  applicationCount: number
  createdAt: string | null
  updatedAt: string | null
  closedAt: string | null
  createdBy: string | null
  updatedBy: string | null
}

export type CareerJobDraft = Omit<
  CareerJob,
  'id' | 'postedAt' | 'open' | 'applicationCount' | 'createdAt' | 'updatedAt' | 'closedAt' | 'createdBy' | 'updatedBy'
>

export interface CareerApplication {
  id: string
  /** 'general' is the "no role fits" CV drop. */
  kind: 'role' | 'general'
  jobId: string | null
  jobTitle: string | null
  jobDepartment: string | null
  name: string
  email: string
  phone: string | null
  note: string | null
  areaOfInterest: string | null
  status: ApplicationStatus
  cv: { fileName: string; contentType: string; size: number } | null
  createdAt: string | null
  updatedAt: string | null
  reviewedBy: string | null
}

/* ────────────────────────────── Volunteers ───────────────────────────── */

export type VolunteerStatus = 'new' | 'selected' | 'waitlisted' | 'declined'

/** One sign-up from blorbmart.com.ng/volunteer (services/volunteerService.js). */
export interface VolunteerSignup {
  id: string
  fullName: string
  phone: string
  email: string
  department: string
  level: string
  firstChoiceTeam: string
  secondChoiceTeam: string
  wantsTeamLead: boolean
  experience: string
  availableBothDays: boolean
  availableForPlanning: boolean
  status: VolunteerStatus
  /** The team a reviewer put them on. Empty until somebody decides. */
  assignedTeam: string
  /** More than one means they filled the form in again; the latest answers win. */
  submissions: number
  createdAt: string | null
  updatedAt: string | null
  reviewedBy: string | null
}

/** What the public volunteer page says. Every word of it is set here. */
export interface VolunteerForm {
  title: string
  intro: string
  /** The teams a volunteer chooses between, in this order. */
  teams: string[]
  /** Shown once somebody has signed up. */
  confirmation: string
  open: boolean
  /** Open and with at least two teams: the only state the page shows a form in. */
  accepting: boolean
  updatedAt: string | null
  updatedBy: string | null
}

export type VolunteerFormDraft = Pick<VolunteerForm, 'title' | 'intro' | 'teams' | 'confirmation' | 'open'>

/* ──────────────────────────────── Client ─────────────────────────────── */

type Q = Record<string, string | number | undefined | null>

/* ── Statements (adminStatementService) ── */
export interface StatementOwners {
  stores: { id: string; name: string; active: boolean }[]
  riders: { id: string; name: string; status: string | null }[]
}
export interface StatementLedgerRow {
  id: string
  at: string | null
  type: string | null
  direction: 'in' | 'out'
  amount: number
  orderId: string | null
  description: string | null
  reference: string | null
  balanceAfter: number
}
export interface StatementPayout {
  id: string
  at: string | null
  amount: number
  status: string | null
  offline: boolean
  testPayout: boolean
  method: string
  bankName: string | null
  accountMasked: string | null
  accountName: string | null
  reference: string | null
  transferCode: string | null
  note: string | null
}
export interface StatementWallet {
  walletId: string
  available: number
  pending: number
  totalEarned: number
  ledgerBalance: number
  ledger: StatementLedgerRow[]
  payouts: StatementPayout[]
  totals: {
    allTime: { credited: number; paidOutInApp: number; paidOutOffline: number; unconfirmedPayouts: number }
    window: { credited: number; paidOutInApp: number; paidOutOffline: number }
  }
}
export interface StatementOrder {
  orderId: string
  at: string | null
  customer: string | null
  orderStatus: string
  paymentStatus: string | null
  paymentMethod: string | null
  deliveryMethod: string
  items: {
    name: string
    quantity: number
    vendorPrice: number
    customerPrice: number
    addons: number
    addonList: { name: string; price: number; quantity: number }[]
    packaging: number
    vendorLine: number
    customerLine: number
  }[]
  vendorAmount: number
  storeFundedDiscount: number
  markup: number
  subtotal: number
  deliveryFee: number
  deliveryWaived: number
  serviceFee: number
  discount: number
  customerPaid: number
  paystackFee: number | null
  credited: number
  creditMismatch: number
}
export interface StoreStatement {
  kind: 'store'
  store: { id: string; name: string; vendorId: string | null }
  ownerUid: string | null
  window: { from: string | null; to: string | null; status: string }
  summary: {
    orders: number
    customerPaid: number
    vendorEarned: number
    markup: number
    deliveryFees: number
    deliveryWaived: number
    serviceFees: number
    paystackFees: number
    creditMismatch: number
  }
  orders: StatementOrder[]
  wallet: StatementWallet | null
}
export interface RiderStatement {
  kind: 'rider'
  rider: { id: string; name: string }
  window: { from: string | null; to: string | null }
  riderSharePercent: number
  summary: { deliveries: number; earnings: number; reimbursements: number; unsettled: number }
  deliveries: {
    id: string
    orderId: string | null
    at: string | null
    status: string | null
    store: string | null
    mode: string | null
    deliveryFee: number
    deliveryWaived: number
    earning: number
    platformCut: number
    sourcingBonus: number
    reimbursement: number
    cashFronted: number
    settled: boolean
  }[]
  wallet: StatementWallet
}

const clean = (params: Q) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'all'),
  )

export interface GiftCardRow {
  id: string
  amount: number
  status: 'pending_payment' | 'active' | 'redeemed' | 'expired' | 'revoked' | 'failed'
  design: { theme: string; headline: string }
  to: string
  from: string
  purchaserId: string
  purchaserEmail: string | null
  paymentMethod: string
  reference: string
  codeLast4: string | null
  recipientEmail: string | null
  redeemedBy: string | null
  redeemedByEmail: string | null
  createdAt: string | null
  activatedAt: string | null
  redeemedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  revokeReason: string | null
}

export interface GiftCardSummary {
  sold: number
  soldValue: number
  redeemed: number
  redeemedValue: number
  outstanding: number
  outstandingValue: number
}

/* Funding alerts and wallet corrections (routes/adminFinance.js) */

export type FundingAlertStatus = 'open' | 'cleared' | 'suspicious' | 'escalated'

export interface FundingAlert {
  id: string
  kind: 'large_funding' | 'daily_total'
  status: FundingAlertStatus
  userId: string
  customer: {
    name?: string | null
    email?: string | null
    phone?: string | null
    campus?: string | null
    accountCreatedAt?: number | null
    riskReasons?: string[]
  }
  reference: string
  references?: string[] | null
  amount: number
  threshold: number
  channel: string
  verification: { paystackVerified?: boolean; ledgerStatus?: string }
  dayTotal: number
  dayCount: number
  reasons: string[]
  fundedAt: number | null
  createdAt: number | null
  reviewedAt: number | null
  reviewedBy: string | null
  lastDecision?: { decision: string; note: string } | null
}

export interface LedgerRow {
  id: string
  type: string
  status: string
  amount: number
  previousBalance?: number | null
  newBalance?: number | null
  reference: string | null
  paymentMethod?: string | null
  description: string | null
  createdAt: number | null
}

export interface FundingAlertDetail {
  alert: FundingAlert
  reviews: { id: string; decision: string; note: string; previousStatus: string; adminEmail?: string | null; adminUid: string; createdAt: number | null }[]
  wallet: { balance: number; heldBalance: number }
  transactions: LedgerRow[]
  otherAlerts: FundingAlert[]
}

export interface WalletAdjustment {
  id: string
  userId: string
  direction: 'credit' | 'debit'
  amount: number
  previousBalance: number
  newBalance: number
  reason: string
  adminUid: string
  adminEmail: string | null
  createdAt: number | null
  repeat?: boolean
}

export interface CustomerWallet {
  userId: string
  name: string | null
  email: string | null
  phone: string | null
  balance: number
  heldBalance: number
  ledgerCheck: { lastRecordedBalance: number | null; matches: boolean | null; reference: string | null }
  transactions: LedgerRow[]
  adjustments: WalletAdjustment[]
  maxAdjustment: number
}

/* Ratings (routes/adminRatings.js) */

export interface RatingSummaryRow {
  id: string
  name?: string
  count: number
  average: number
  low: number
}

export interface RatingReport {
  kind: 'store' | 'rider'
  id: string
  days: number
  count: number
  average: number | null
  distribution: Record<string, number>
  positive: number
  negative: number
  compliments: { tag: string; count: number }[]
  complaints: { tag: string; count: number }[]
  trend: { week: string; count: number; average: number }[]
  comments: {
    stars: number
    comment: string
    visibility?: string
    orderId?: string
    userId?: string
    createdAt?: number | null
  }[]
}

export interface HeldReview {
  id: string
  orderId: string
  storeName: string | null
  food: number
  comment: string | null
  moderation: { status: string; reasons?: string[] }
  createdAt: number | null
}

/* Vendor readiness and marketing library (routes/adminGrowth.js) */

export interface ReadinessRow {
  storeId: string
  vendorId: string | null
  name: string
  vertical: string | null
  campus: string | null
  phone: string | null
  email: string | null
  createdAt: number | null
  lastContactAt: number | null
  ready: boolean
  score: number
  missing: { key: string; label: string; blocking: boolean }[]
  products: { total: number; available: number; withImages: number }
}

export interface MarketingAsset {
  id: string
  title: string
  category: string
  kind: string
  status: string
  campaign: string | null
  mediaUrl: string | null
  caption: string | null
  hashtags: string[]
  startDate: string | null
  endDate: string | null
  notes: string | null
  createdAt: number | null
}

export interface RestaurantMenuItem extends Row {
  id: string
  name: string
  description?: string | null
  price: number
  discountPrice?: number
  section?: string | null
  images: string[]
  imageUrl?: string | null
  imageSource?: 'restaurant' | 'platform' | string
  imageAssetId?: string | null
  isAvailable?: boolean
  status?: string
}

export interface RestaurantMenu {
  store: Row & { id: string }
  items: RestaurantMenuItem[]
}

export interface FallbackMenuImage {
  id: string
  title: string
  category: string
  url: string
  tags?: string[]
}

/** A photo in the Blorbmart stock library (admin view, hidden ones included). */
export interface StockImage extends FallbackMenuImage {
  tags: string[]
  hidden: boolean
  builtIn: boolean
  createdAt: number | null
  updatedAt: number | null
}

/* ── Blorbmart for Work ─────────────────────────────────────────────── */

export interface WorkCompanyRow {
  id: string
  name: string
  kind: string
  campusId: string
  campusName: string
  status: 'pending' | 'active' | 'suspended' | 'closed' | 'rejected'
  plan: string
  planLabel: string
  maxSeats: number
  seatFee: number
  seats: Record<string, number>
  activeMembers: number
  offices: { id: string; name: string; address: { addressLine1: string }; dropTimes: string[] }[]
  team: { uid: string; role: string; name: string; email: string }[]
  contactName: string
  contactPhone: string
  contactEmail: string
  staffEstimate: number | null
  rejectReason: string | null
  suspendReason: string | null
  createdAt: number | null
  approvedAt: number | null
  balance: number
  feesPaid: number
  budgetFunded: number
  notes?: string
}

export interface WorkInvoiceRow {
  id: string
  kind: string
  month: string | null
  seats: number
  addSeats: number
  feeAmount: number
  budgetAmount: number
  total: number
  status: string
  paidVia: string | null
  cancelReason: string | null
  reference: string
  createdAt: number | null
  paidAt: number | null
  needsReview?: boolean
}

export interface WorkCompanyDetail {
  company: WorkCompanyRow
  balance: number
  members: { uid: string; name: string; email: string; phone: string; team: string; dailyLimit: number; status: string; deliveryMode: string }[]
  invoices: WorkInvoiceRow[]
  ledger: { id: string; type: string; amount: number; balanceAfter: number; orderId: string | null; staffName: string | null; note: string | null; at: number | null }[]
  plans: { id: string; label: string; maxSeats: number; maxOffices: number; seatFee: number }[]
}

export const adminApi = {
  me: () => unwrap<AdminIdentity>(api.get('/api/admin/me')),

  vendorReadiness: (fresh = false) =>
    unwrap<{ generatedAt: number; total: number; ready: number; stores: ReadinessRow[] }>(
      api.get('/api/admin/vendor-readiness', { params: fresh ? { fresh: '1' } : {} }),
    ),
  vendorContacts: (storeId: string) =>
    unwrap<{ id: string; channel: string; note: string; adminUid: string; createdAt: number | null }[]>(
      api.get(`/api/admin/vendor-readiness/${encodeURIComponent(storeId)}/contacts`),
    ),
  recordVendorContact: (storeId: string, channel: string, note: string) =>
    unwrap<{ id: string }>(api.post(`/api/admin/vendor-readiness/${encodeURIComponent(storeId)}/contacts`, { channel, note })),
  marketingOptions: () =>
    unwrap<{ categories: string[]; kinds: string[]; statuses: string[] }>(api.get('/api/admin/marketing-library/options')),
  marketingLibrary: (params: { category?: string; status?: string } = {}) =>
    unwrap<MarketingAsset[]>(api.get('/api/admin/marketing-library', { params })),
  createMarketingAsset: (body: Row) => unwrap<MarketingAsset>(api.post('/api/admin/marketing-library', body)),
  updateMarketingAsset: (id: string, body: Row) =>
    unwrap<MarketingAsset>(api.patch(`/api/admin/marketing-library/${encodeURIComponent(id)}`, body)),
  archiveMarketingAsset: (id: string) =>
    unwrap<MarketingAsset>(api.post(`/api/admin/marketing-library/${encodeURIComponent(id)}/archive`)),

  engagementStats: (days = 30) =>
    unwrap<{
      enabled: boolean
      customers: number
      optedOut: number
      byKind: { kind: string; sent: number; delivered: number; opened: number }[]
    }>(api.get('/api/admin/engagement/stats', { params: { days } })),
  ratingOverview: (days = 30) =>
    unwrap<{ days: number; pendingReviews: number; stores: RatingSummaryRow[]; riders: RatingSummaryRow[] }>(
      api.get('/api/admin/ratings/overview', { params: { days } }),
    ),
  ratingReport: (kind: 'store' | 'rider', id: string, days = 30) =>
    unwrap<RatingReport>(api.get(`/api/admin/ratings/report/${kind}/${encodeURIComponent(id)}`, { params: { days } })),
  heldReviews: (status = 'pending') =>
    unwrap<HeldReview[]>(api.get('/api/admin/ratings/moderation', { params: { status } })),
  moderateReview: (id: string, decision: 'approved' | 'hidden', reason?: string) =>
    unwrap<{ id: string; status: string }>(
      api.post(`/api/admin/ratings/${encodeURIComponent(id)}/moderate`, { decision, reason }),
    ),

  fundingAlerts: (status: string) =>
    unwrap<{ alerts: FundingAlert[]; thresholds: { single: number; daily: number } }>(
      api.get('/api/admin/funding-alerts', { params: { status } }),
    ),
  fundingAlertCount: () => unwrap<{ open: number }>(api.get('/api/admin/funding-alerts/count')),
  fundingAlert: (id: string) => unwrap<FundingAlertDetail>(api.get(`/api/admin/funding-alerts/${encodeURIComponent(id)}`)),
  reviewFundingAlert: (id: string, decision: string, note: string) =>
    unwrap<FundingAlertDetail>(api.post(`/api/admin/funding-alerts/${encodeURIComponent(id)}/review`, { decision, note })),
  scanFundingAlerts: (days = 7) =>
    unwrap<{ checked: number; raised: number }>(api.post('/api/admin/funding-alerts/scan', { days })),
  walletAdjustPermission: () =>
    unwrap<{ canAdjust: boolean; maxAdjustment: number }>(api.get('/api/admin/customer-wallets/permission')),
  customerWallet: (userId: string) =>
    unwrap<CustomerWallet>(api.get(`/api/admin/customer-wallets/${encodeURIComponent(userId)}`)),
  adjustCustomerWallet: (
    userId: string,
    body: { direction: 'credit' | 'debit'; amount: number; reason: string; requestId: string; expectedBalance: number },
  ) => unwrap<WalletAdjustment>(api.post(`/api/admin/customer-wallets/${encodeURIComponent(userId)}/adjust`, body)),
  manualWalletCredits: (status = 'all') =>
    unwrap<Row[]>(api.get('/api/admin/wallet-credits', { params: { status } })),
  uploadManualCreditProof: (body: { base64: string; mimeType: string; fileName: string }) =>
    unwrap<Row>(api.post('/api/admin/wallet-credits/proof', body)),
  submitManualWalletCredit: (body: Row) => unwrap<Row>(api.post('/api/admin/wallet-credits', body)),
  approveManualWalletCredit: (id: string) => unwrap<Row>(api.post(`/api/admin/wallet-credits/${encodeURIComponent(id)}/approve`)),
  reverseManualWalletCredit: (id: string, reason: string) =>
    unwrap<Row>(api.post(`/api/admin/wallet-credits/${encodeURIComponent(id)}/reverse`, { reason, actionKey: `reverse_${id}_${Date.now()}` })),

  /* Oversight (routes/adminOversight.js) */
  overview: () => unwrap<Overview>(api.get('/api/admin/overview')),
  health: () => unwrap<Health>(api.get('/api/admin/health')),

  riders: (params: Q = {}) =>
    unwrap<{ count: number; riders: Rider[] }>(api.get('/api/admin/riders', { params: clean(params) })),
  rider: (uid: string) =>
    unwrap<{ rider: Row; wallet: Row; deliveries: Row[] }>(api.get(`/api/admin/riders/${uid}`)),
  setRiderStatus: (uid: string, status: string, reason?: string) =>
    unwrap<Row>(api.patch(`/api/admin/riders/${uid}/status`, { status, reason })),
  setRiderVerification: (uid: string, status: 'verified' | 'rejected', reason?: string) =>
    unwrap<{ uid: string; verificationStatus: VerificationStatus }>(
      api.post(`/api/admin/riders/${uid}/verification`, { status, reason }),
    ),

  /** Every campus's SOS alerts — admins are paged for campuses with no head of ops. */
  safety: {
    list: (status?: string) =>
      unwrap<SafetyAlertList>(api.get('/api/admin/safety-alerts', { params: clean({ status }) })),
    update: (id: string, action: 'acknowledge' | 'resolve', note?: string) =>
      unwrap<SafetyAlert>(api.post(`/api/admin/safety-alerts/${id}`, { action, note })),
  } satisfies SafetyApi,

  deliveries: (params: Q = {}) =>
    unwrap<{ count: number; deliveries: Delivery[] }>(
      api.get('/api/admin/deliveries', { params: clean(params) }),
    ),
  /** Every delivery still in progress — not capped like the list above. */
  activeDeliveries: () =>
    unwrap<{ count: number; deliveries: Delivery[] }>(api.get('/api/admin/deliveries/active')),
  /** Ends the delivery and cancels its order. Refunds nothing: for test orders. */
  cancelDelivery: (id: string, reason: string) =>
    unwrap<{
      deliveryId: string
      orderId: string | null
      orderCancelled: boolean
      orderError: string | null
      needsCashReview: boolean
      refundIssued: false
    }>(api.post(`/api/admin/deliveries/${id}/cancel`, { reason })),

  statementOwners: () => unwrap<StatementOwners>(api.get('/api/admin/statements/owners')),
  storeStatement: (storeId: string, params: Q = {}) =>
    unwrap<StoreStatement>(api.get(`/api/admin/statements/store/${storeId}`, { params: clean(params) })),
  riderStatement: (riderId: string, params: Q = {}) =>
    unwrap<RiderStatement>(api.get(`/api/admin/statements/rider/${riderId}`, { params: clean(params) })),
  recordOfflinePayout: (body: {
    ownerType: 'vendor' | 'rider'
    ownerId?: string | null
    storeId?: string | null
    amount: number
    paidAt: string
    method: 'bank_transfer' | 'cash' | 'pos'
    reference: string
    note: string
  }) => unwrap<{ id: string; walletId: string; amount: number; balanceAfter: number }>(api.post('/api/admin/statements/offline-payouts', body)),

  walletSummary: () => unwrap<WalletSummary>(api.get('/api/admin/wallets/summary')),
  withdrawals: (params: Q = {}) =>
    unwrap<{ count: number; withdrawals: Withdrawal[] }>(
      api.get('/api/admin/withdrawals', { params: clean(params) }),
    ),
  setWithdrawalStatus: (system: string, id: string, status: string, note?: string) =>
    unwrap<Row>(api.patch(`/api/admin/withdrawals/${system}/${id}/status`, { status, note })),

  bills: (params: Q = {}) =>
    unwrap<{
      count: number
      bills: BillPayment[]
      totals: { amount: number; fees: number; byStatus: Record<string, number> }
    }>(api.get('/api/admin/bills', { params: clean(params) })),

  campuses: () =>
    unwrap<{
      campuses: CampusRow[]
      billsOnlyBuyers: number
      untagged: { stores: number; products: number }
    }>(api.get('/api/admin/campuses')),

  /* ── Campus management (routes/campusAdmin.js) ─────────────────────── */

  /** Identity and operational state only — no per-campus aggregate counts. */
  manageCampuses: () =>
    unwrap<{ campuses: CampusRecord[]; count: number }>(api.get('/api/admin/campuses/manage')),

  createCampus: (body: {
    name: string
    shortName?: string
    state?: string
    city?: string
    aliases?: string[]
  }) => unwrap<CampusRecord>(api.post('/api/admin/campuses', body)),

  /**
   * Presentation and availability only.
   *
   * There is no id here on purpose: a campus id is written onto every user,
   * store, product and rider on that campus, and changing it detaches all of
   * them silently. The backend has no branch that accepts one either.
   */
  updateCampus: (
    id: string,
    body: { name?: string; shortName?: string; state?: string; city?: string; active?: boolean },
  ) => unwrap<CampusRecord>(api.patch(`/api/admin/campuses/${id}`, body)),

  assignHeadOfOps: (id: string, body: { email: string; name?: string; phone?: string }) =>
    unwrap<AssignHeadResult>(api.post(`/api/admin/campuses/${id}/head-of-ops`, body)),

  revokeHeadOfOps: (id: string, reason?: string) =>
    unwrap<{ campus: CampusRecord; userId: string; accountDisabled: boolean; emailed: boolean }>(
      // A body on DELETE is unusual but supported by both axios and the route,
      // and the reason belongs with the act rather than in a query string
      // where it would end up in server access logs.
      api.delete(`/api/admin/campuses/${id}/head-of-ops`, { data: { reason } }),
    ),

  resetHeadOfOpsPassword: (id: string) =>
    unwrap<{ emailed: boolean; emailError: string | null; email: string; temporaryPassword?: string }>(
      api.post(`/api/admin/campuses/${id}/head-of-ops/reset-password`, {}),
    ),

  setCampusMaintenance: (
    id: string,
    body: { enabled: boolean; message?: string; notify?: boolean; channels?: string[] },
  ) =>
    unwrap<{ campus: CampusRecord; notified: boolean; result: BroadcastResult['result'] }>(
      api.post(`/api/admin/campuses/${id}/maintenance`, body),
    ),

  broadcastToCampus: (
    id: string,
    body: {
      title: string
      subject?: string
      body: string
      audience?: 'all' | 'buyers' | 'vendors' | 'riders'
      channels?: string[]
    },
  ) => unwrap<BroadcastResult>(api.post(`/api/admin/campuses/${id}/broadcast`, body)),

  /* Pre-existing admin router (routes/admin.js) */
  metrics: () => unwrap<Row>(api.get('/api/admin/metrics')),

  orders: (params: Q = {}) =>
    unwrap<{ count: number; orders: Row[]; pagination: Paged<Row>['pagination'] }>(
      api.get('/api/admin/orders', { params: clean(params) }),
    ),
  order: (id: string) => unwrap<Row>(api.get(`/api/admin/orders/${id}`)),
  riderAssignmentOptions: (id: string) =>
    unwrap<{
      order: Row
      riders: Array<{
        uid: string
        name: string
        vehicleType: string | null
        online: boolean
        lastKnownLocation: { latitude: number; longitude: number; updatedAt: number | null } | null
        distanceToPickupKm: number | null
        activeDeliveries: number
      }>
    }>(api.get(`/api/admin/orders/${id}/assignment-options`)),
  assignRider: (id: string, body: { riderId: string; reason: string; actionKey: string; secondAdminId?: string }) =>
    unwrap<Row>(api.post(`/api/admin/orders/${id}/assign-rider`, body)),
  unassignRider: (id: string, body: { reason: string; actionKey: string }) =>
    unwrap<Row>(api.post(`/api/admin/orders/${id}/unassign-rider`, body)),
  completeManualDelivery: (id: string, body: { riderId: string; reason: string; actionKey: string; secondAdminId?: string }) =>
    unwrap<Row>(api.post(`/api/admin/orders/${id}/complete-delivery`, body)),
  /**
   * Takes a refunded amount back off the seller.
   *
   * This does NOT move money to the customer — it deducts from the seller's
   * wallet (available first, then pending). Refunding the buyer is a separate
   * act on the payment provider, and an admin who reads this as "the customer
   * has been refunded" will leave them out of pocket. The amount goes over the
   * wire in kobo, which is what the endpoint expects.
   */
  orderReconciliation: (id: string) => unwrap<Row>(api.get(`/api/admin/orders/${id}/reconciliation`)),
  refundOrder: (id: string, body: { amountKobo: number; destination: 'wallet' | 'paystack'; reason: string; components: { foodKobo: number; deliveryFeeKobo: number; serviceFeeKobo: number }; actionKey: string }) =>
    unwrap<Row>(api.post(`/api/admin/orders/${id}/refund`, body)),
  approveOrderRefund: (id: string) => unwrap<Row>(api.post(`/api/admin/order-refunds/${id}/approve`)),

  /**
   * Corrects the seller details carried on an order.
   *
   * Ops email and receipts read these fields, so a wrong shop name or phone
   * number follows the order everywhere until someone overrides it here.
   */
  sellerOverride: (
    id: string,
    body: { vendorName?: string; restaurantAddress?: string; contactNumber?: string; email?: string },
  ) => unwrap<Row>(api.patch(`/api/admin/orders/${id}/seller-override`, body)),
  reconcileOrder: (id: string) => unwrap<Row>(api.post(`/api/admin/orders/${id}/reconcile-payment`)),
  resendOpsEmail: (id: string) => unwrap<Row>(api.post(`/api/admin/orders/${id}/resend-ops-email`)),

  users: (params: Q = {}) =>
    unwrap<{ count: number; users: Row[]; pagination: Paged<Row>['pagination'] }>(
      api.get('/api/admin/users', { params: clean(params) }),
    ),
  user: (id: string) => unwrap<Row>(api.get(`/api/admin/users/${id}`)),
  userAction: (id: string, action: string, reason?: string) =>
    unwrap<Row>(api.patch(`/api/admin/users/${id}/action`, { action, reason })),
  /** Signs the user out everywhere too. Refused for admins and heads of ops. */
  setUserPassword: (id: string, password: string, reason?: string) =>
    unwrap<{ userId: string; signedOut: boolean }>(
      api.post(`/api/admin/users/${id}/password`, { password, reason }),
    ),
  /**
   * Customer or vendor. Becoming a customer parks the vendor profile and,
   * unless closeStore is false, closes their store; becoming a vendor again
   * restores the vendor status they had.
   */
  setUserRole: (id: string, role: 'buyer' | 'vendor', closeStore: boolean, reason?: string) =>
    unwrap<{
      userId: string
      from: string
      role: 'buyer' | 'vendor'
      vendorProfile: string | null
      storeClosed: boolean
      storeName: string | null
    }>(api.patch(`/api/admin/users/${id}/role`, { role, closeStore, reason })),

  /** Also moves the user's rider profile, store and menu, when they have them. */
  setUserCampus: (id: string, universityId: string, reason?: string) =>
    unwrap<{
      userId: string
      from: string | null
      universityId: string
      universityName: string
      moved: { user: boolean; rider: boolean; store: boolean; products: number }
    }>(api.patch(`/api/admin/users/${id}/campus`, { universityId, reason })),

  vendors: (params: Q = {}) =>
    unwrap<{ count: number; vendors: Row[]; pagination: Paged<Row>['pagination'] }>(
      api.get('/api/admin/vendors', { params: clean(params) }),
    ),
  setVendorStatus: (id: string, status: string, reason?: string) =>
    unwrap<Row>(api.patch(`/api/admin/vendors/${id}/status`, { status, reason })),
  deleteVendor: (id: string) => unwrap<Row>(api.delete(`/api/admin/vendors/${id}`)),

  products: (params: Q = {}) =>
    unwrap<{ count: number; products: Row[]; pagination: Paged<Row>['pagination'] }>(
      api.get('/api/admin/products', { params: clean(params) }),
    ),

  restaurantMenuRestaurants: (q = '') =>
    unwrap<Row[]>(api.get('/api/admin/restaurant-menus/restaurants', { params: q ? { q } : {} })),
  restaurantMenu: (storeId: string) =>
    unwrap<RestaurantMenu>(api.get(`/api/admin/restaurant-menus/${encodeURIComponent(storeId)}`)),
  fallbackMenuImages: () =>
    unwrap<FallbackMenuImage[]>(api.get('/api/admin/restaurant-menus/fallback-images')),
  workCompanies: (status = '') =>
    unwrap<WorkCompanyRow[]>(api.get('/api/admin/work-companies', { params: status ? { status } : {} })),
  workCompany: (id: string) => unwrap<WorkCompanyDetail>(api.get(`/api/admin/work-companies/${encodeURIComponent(id)}`)),
  workCompanyStatus: (id: string, body: { action: string; reason?: string; plan?: string; seatFee?: number | null }) =>
    unwrap<WorkCompanyDetail>(api.post(`/api/admin/work-companies/${encodeURIComponent(id)}/status`, body)),
  workCompanyAdjust: (id: string, body: { amount: number; reason: string; reference?: string }) =>
    unwrap<{ balance: number }>(api.post(`/api/admin/work-companies/${encodeURIComponent(id)}/adjust`, body)),
  workInvoiceTransfer: (id: string, invoiceId: string, body: { bankReference: string; note?: string }) =>
    unwrap<WorkCompanyDetail>(api.post(`/api/admin/work-companies/${encodeURIComponent(id)}/invoices/${encodeURIComponent(invoiceId)}/transfer`, body)),
  stockImages: () => unwrap<StockImage[]>(api.get('/api/admin/stock-images')),
  createStockImage: (body: { title: string; category: string; tags: string; url: string }) =>
    unwrap<StockImage>(api.post('/api/admin/stock-images', body)),
  updateStockImage: (id: string, body: Partial<{ title: string; category: string; tags: string; hidden: boolean }>) =>
    unwrap<StockImage>(api.patch(`/api/admin/stock-images/${encodeURIComponent(id)}`, body)),
  deleteStockImage: (id: string) =>
    unwrap<{ id: string }>(api.delete(`/api/admin/stock-images/${encodeURIComponent(id)}`)),
  createRestaurantMenuItem: (storeId: string, body: Row) =>
    unwrap<RestaurantMenuItem>(api.post(`/api/admin/restaurant-menus/${encodeURIComponent(storeId)}/items`, body)),
  updateRestaurantMenuItem: (storeId: string, id: string, body: Row) =>
    unwrap<RestaurantMenuItem>(api.patch(`/api/admin/restaurant-menus/${encodeURIComponent(storeId)}/items/${encodeURIComponent(id)}`, body)),
  deleteRestaurantMenuItem: (storeId: string, id: string) =>
    unwrap<{ id: string }>(api.delete(`/api/admin/restaurant-menus/${encodeURIComponent(storeId)}/items/${encodeURIComponent(id)}`)),

  activity: (params: Q = {}) =>
    unwrap<{ count: number; activity: Row[]; pagination: Paged<Row>['pagination'] }>(
      api.get('/api/admin/activity', { params: clean(params) }),
    ),

  settings: () => unwrap<Row>(api.get('/api/admin/settings')),
  updateSettings: (body: Row) => unwrap<Row>(api.patch('/api/admin/settings', body)),

  promos: () => unwrap<Row>(api.get('/api/admin/promo-codes')),
  createPromo: (body: Row) => unwrap<Row>(api.post('/api/admin/promo-codes', body)),
  updatePromo: (id: string, body: Row) => unwrap<Row>(api.patch(`/api/admin/promo-codes/${id}`, body)),
  deletePromo: (id: string) => unwrap<Row>(api.delete(`/api/admin/promo-codes/${id}`)),

  landmarks: () => unwrap<Row>(api.get('/api/admin/delivery-landmarks')),
  createLandmark: (body: Row) => unwrap<Row>(api.post('/api/admin/delivery-landmarks', body)),
  updateLandmark: (id: string, body: Row) =>
    unwrap<Row>(api.patch(`/api/admin/delivery-landmarks/${id}`, body)),
  deleteLandmark: (id: string) => unwrap<Row>(api.delete(`/api/admin/delivery-landmarks/${id}`)),

  /*
   * Per-category commission.
   *
   * Note the path: this router mounts at /api/category-commission, not under
   * /api/admin like everything else here. It is admin-gated all the same — the
   * guard sits on the mount rather than in the path.
   *
   * Reading the list seeds the platform defaults into Firestore the first time
   * it is called, so an unconfigured backend and a configured one look the
   * same from this console: a full table.
   */
  categoryCommissions: () => unwrap<Row[]>(api.get('/api/category-commission')),
  createCategoryCommission: (body: {
    categoryId: string
    categoryName: string
    commissionPercent: number
    active?: boolean
  }) => unwrap<Row>(api.post('/api/category-commission', body)),
  updateCategoryCommission: (
    id: string,
    body: { categoryName?: string; commissionPercent?: number; active?: boolean },
  ) => unwrap<Row>(api.patch(`/api/category-commission/${id}`, body)),
  deleteCategoryCommission: (id: string) =>
    unwrap<Row>(api.delete(`/api/category-commission/${id}`)),

  /** Field names are the route's own: `type`, not "channel"; `body`, not "message". */
  broadcast: (body: {
    type: 'push' | 'email' | 'both'
    title: string
    subject: string
    body: string
    audience: 'all' | 'buyers' | 'vendors' | 'riders'
  }) => unwrap<BroadcastResult['result']>(api.post('/api/admin/broadcast', body)),
  broadcastHistory: () => unwrap<Row>(api.get('/api/admin/broadcast/history')),

  /* Events. Same service the organizer app writes through, with the
     organizer-ownership check lifted for staff. */
  events: (params: Q = {}) =>
    unwrap<{ events: BlorbEvent[] }>(api.get('/api/admin/events', { params: clean(params) })),
  createEvent: (body: EventDraft) => unwrap<BlorbEvent>(api.post('/api/admin/events', body)),
  updateEvent: (id: string, body: EventDraft) =>
    unwrap<BlorbEvent>(api.put(`/api/admin/events/${id}`, body)),
  setEventStatus: (id: string, status: BlorbEvent['status']) =>
    unwrap<BlorbEvent>(api.patch(`/api/admin/events/${id}/status`, { status })),
  eventAttendees: (id: string) =>
    unwrap<{ tickets: EventTicket[]; checkedIn: number; total: number }>(
      api.get(`/api/admin/events/${id}/attendees`),
    ),

  /* Gift cards (routes/adminGiftCards.js). Never carries a full code. */
  giftCards: (params: Q = {}) =>
    unwrap<{ cards: GiftCardRow[]; summary: GiftCardSummary }>(
      api.get('/api/admin/gift-cards', { params: clean(params) }),
    ),
  revokeGiftCard: (id: string, body: { reason: string; refund: boolean }) =>
    unwrap<GiftCardRow>(api.post(`/api/admin/gift-cards/${id}/revoke`, body)),

  /* Careers (routes/adminCareers.js) */
  careerJobs: () => unwrap<{ jobs: CareerJob[] }>(api.get('/api/admin/careers/jobs')),
  createCareerJob: (body: CareerJobDraft) => unwrap<CareerJob>(api.post('/api/admin/careers/jobs', body)),
  updateCareerJob: (id: string, body: Partial<CareerJobDraft>) =>
    unwrap<CareerJob>(api.patch(`/api/admin/careers/jobs/${id}`, body)),
  /** Only ever allowed on a draft nobody has applied to. */
  deleteCareerJob: (id: string) =>
    unwrap<{ id: string; deleted: boolean }>(api.delete(`/api/admin/careers/jobs/${id}`)),

  careerApplications: (params: Q = {}) =>
    unwrap<{ applications: CareerApplication[] }>(
      api.get('/api/admin/careers/applications', { params: clean(params) }),
    ),
  setApplicationStatus: (id: string, status: ApplicationStatus) =>
    unwrap<CareerApplication>(api.patch(`/api/admin/careers/applications/${id}`, { status })),

  /* Volunteer sign-ups (routes/adminVolunteers.js) */
  volunteerSignups: () => unwrap<{ signups: VolunteerSignup[] }>(api.get('/api/admin/volunteers')),
  updateVolunteerSignup: (id: string, body: { status?: VolunteerStatus; assignedTeam?: string }) =>
    unwrap<VolunteerSignup>(api.patch(`/api/admin/volunteers/${id}`, body)),
  deleteVolunteerSignup: (id: string) =>
    unwrap<{ id: string; deleted: boolean }>(api.delete(`/api/admin/volunteers/${id}`)),
  volunteerForm: () => unwrap<VolunteerForm>(api.get('/api/admin/volunteers/form')),
  saveVolunteerForm: (body: Partial<VolunteerFormDraft>) =>
    unwrap<VolunteerForm>(api.put('/api/admin/volunteers/form', body)),

  /**
   * The CV, fetched with the admin's token and handed to the browser.
   *
   * It is somebody's phone number, address and work history, so it never
   * sits behind a public URL — the file comes through the API or not at all.
   */
  async downloadCv(application: CareerApplication) {
    const res = await api.get(`/api/admin/careers/applications/${application.id}/cv`, {
      responseType: 'blob',
      timeout: 120_000,
    })
    const url = URL.createObjectURL(res.data as Blob)
    const a = document.createElement('a')
    a.href = url
    a.download = application.cv?.fileName ?? `${application.name}-cv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },

  /**
   * CSV exports stream from the server already formatted, so they are fetched
   * as a blob and handed to the browser rather than rebuilt here — the server
   * is the one place that knows which columns an export is supposed to have.
   */
  async exportCsv(resource: 'users' | 'vendors' | 'orders' | 'products' | 'activity', params: Q = {}) {
    const res = await api.get(`/api/admin/${resource}/export`, {
      params: clean(params),
      responseType: 'blob',
      timeout: 120_000,
    })
    const url = URL.createObjectURL(res.data as Blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `blorbmart-${resource}-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  },
}

/* ══════════════════ Campus head of operations ═══════════════════════════ */

export interface CampusIdentity {
  uid: string
  email: string | null
  name: string | null
  role: 'head_of_ops'
  /**
   * True from the moment the account is provisioned until they set their own
   * password. The console forces the change-password screen on this alone.
   */
  mustChangePassword: boolean
  campus: {
    id: string
    name: string
    shortName: string
    active: boolean
    maintenance: CampusMaintenance
  } | null
}

export interface CampusOverview {
  campus: {
    id: string
    name: string
    shortName: string
    city: string | null
    state: string | null
    active: boolean
    maintenance: CampusMaintenance
  } | null
  counts: {
    stores: number
    products: number
    riders: number
    activeRiders: number
    buyers: number
    pendingVendors: number
  }
  live: boolean
}

export interface CampusOrder {
  id: string
  orderId: string
  status: string
  paymentStatus: string | null
  subtotal: number
  deliveryFee: number
  discountAmount: number
  totalAmount: number
  itemCount: number
  customerName: string | null
  address: string | null
  riderId: string | null
  createdAt: number | null
}

export interface CampusVendor {
  id: string
  businessName: string | null
  businessEmail: string | null
  businessPhone: string | null
  status: string
  sellerType: string | null
  createdAt: number | null
}

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected'

export interface RiderDocuments {
  idType: string | null
  idNumber: string | null
  fullName?: string | null
  selfieUrl: string | null
  idImageUrl: string | null
}

export interface CampusRider {
  uid: string
  name: string | null
  email: string | null
  phone: string | null
  status: string
  statusReason: string | null
  vehicleType: string | null
  plateNumber: string | null
  photoUrl: string | null
  verification: {
    status: VerificationStatus
    reason: string | null
    submittedAt: number | null
    decidedAt: number | null
  }
  documents: RiderDocuments | null
  online: boolean
  deliveriesCompleted: number
  rating: number
  lastSeenAt: number | null
}

/* ── Safety (services/safetyService.js) ─────────────────────────────────── */

export interface SafetyPerson {
  uid: string | null
  role: 'rider' | 'buyer'
  name: string | null
  phone: string | null
  photoUrl?: string | null
  vehicle?: string | null
  plate?: string | null
}

export interface SafetyAlert {
  id: string
  /** open → acknowledged → resolved. Anything not resolved is live. */
  status: 'open' | 'acknowledged' | 'resolved'
  campusId: string | null
  reporter: SafetyPerson
  counterpart: SafetyPerson | null
  orderId: string | null
  deliveryId: string | null
  deliveryStatus: string | null
  storeName: string | null
  dropoff: { addressLine1: string | null; landmark: string | null } | null
  location: { latitude: number; longitude: number; accuracy: number | null; at: number | null } | null
  mapsUrl: string | null
  note: string | null
  presses: number
  acknowledgedBy: { name: string | null; role: string | null } | null
  acknowledgedAt: number | null
  resolvedBy: { name: string | null; role: string | null } | null
  resolvedAt: number | null
  /** What happened, as written by whoever closed it; 'marked_safe' when the person did. */
  resolution: string | null
  createdAt: number | null
  updatedAt: number | null
}

export interface SafetyAlertList {
  count: number
  open: number
  alerts: SafetyAlert[]
}

/** The same two calls from either console; the server decides the scope. */
export interface SafetyApi {
  list: (status?: string) => Promise<SafetyAlertList>
  update: (id: string, action: 'acknowledge' | 'resolve', note?: string) => Promise<SafetyAlert>
}

/**
 * The head of operations' API.
 *
 * Every call here is scoped to their own campus by the server, from their user
 * document — there is deliberately no campus argument on any of them. A campus
 * id in this file would be a lie about where the boundary is.
 */
export const campusApi = {
  me: () => unwrap<CampusIdentity>(api.get('/api/head-of-ops/me')),

  /**
   * Usable while `mustChangePassword` is still true — the account is holding
   * its emailed temporary password at that point, and this is how it stops.
   */
  setPassword: (newPassword: string) =>
    unwrap<{ changed: boolean }>(api.post('/api/head-of-ops/password', { newPassword })),

  overview: () => unwrap<CampusOverview>(api.get('/api/head-of-ops/overview')),

  orders: (params: Q = {}) =>
    unwrap<{ count: number; orders: CampusOrder[]; scannedWindow: number; windowLimit: number }>(
      api.get('/api/head-of-ops/orders', { params: clean(params) }),
    ),

  vendors: (params: Q = {}) =>
    unwrap<{ count: number; vendors: CampusVendor[] }>(
      api.get('/api/head-of-ops/vendors', { params: clean(params) }),
    ),

  setVendorStatus: (vendorId: string, status: string, reason?: string) =>
    unwrap<{ vendorId: string; status: string }>(
      api.patch(`/api/head-of-ops/vendors/${vendorId}/status`, { status, reason }),
    ),

  riders: () => unwrap<{ count: number; riders: CampusRider[] }>(api.get('/api/head-of-ops/riders')),

  setRiderVerification: (uid: string, status: 'verified' | 'rejected', reason?: string) =>
    unwrap<{ uid: string; verificationStatus: VerificationStatus }>(
      api.post(`/api/head-of-ops/riders/${uid}/verification`, { status, reason }),
    ),

  /** Active or suspended only — the one lever campus ops has after a report. */
  setRiderStatus: (uid: string, status: 'active' | 'suspended', reason?: string) =>
    unwrap<{ uid: string; status: string; previous: string | null }>(
      api.patch(`/api/head-of-ops/riders/${uid}/status`, { status, reason }),
    ),

  safety: {
    list: (status?: string) =>
      unwrap<SafetyAlertList>(api.get('/api/head-of-ops/safety-alerts', { params: clean({ status }) })),
    update: (id: string, action: 'acknowledge' | 'resolve', note?: string) =>
      unwrap<SafetyAlert>(api.post(`/api/head-of-ops/safety-alerts/${id}`, { action, note })),
  } satisfies SafetyApi,

  broadcast: (body: {
    title: string
    subject?: string
    body: string
    audience?: 'all' | 'buyers' | 'vendors' | 'riders'
    channels?: string[]
  }) => unwrap<Omit<BroadcastResult, 'campus'>>(api.post('/api/head-of-ops/broadcast', body)),

  setMaintenance: (body: { enabled: boolean; message?: string; notify?: boolean; channels?: string[] }) =>
    unwrap<{ campus: CampusRecord; notified: boolean; result: BroadcastResult['result'] }>(
      api.post('/api/head-of-ops/maintenance', body),
    ),
}

/* ─────────────────────────── In-app pop-ups ──────────────────────────── */

export type PopupFrequency = 'once' | 'daily' | 'every_open'
export type PopupState = 'live' | 'scheduled' | 'ended' | 'paused'

export interface Announcement {
  id: string
  title: string
  body: string
  imageUrl: string
  ctaLabel: string
  ctaLink: string
  /** Null means every campus (and guests). */
  campusId: string | null
  frequency: PopupFrequency
  priority: number
  active: boolean
  state: PopupState
  startsAt: number | null
  endsAt: number | null
  stats: { views: number; clicks: number }
  push: { sentAt: number; push: { sentCount?: number } | null; inApp: { sentCount?: number } | null } | null
  createdAt: number | null
  updatedAt: number | null
}

export interface AnnouncementInput {
  title?: string
  body?: string
  ctaLabel?: string
  ctaLink?: string
  campusId?: string | null
  frequency?: PopupFrequency
  priority?: number
  active?: boolean
  startsAt?: number | null
  endsAt?: number | null
  /** A `data:image/...` URL; resized (never cropped) by the server. */
  imageBase64?: string
  removeImage?: boolean
  /** On an edit: count it as new for people who already saw the old one. */
  showAgain?: boolean
  /** On create: also tell buyers outside the app. Sent only if it is live now. */
  notify?: { push?: boolean; inbox?: boolean }
}

export type NotifyResult = { push?: { sentCount?: number; error?: string }; inApp?: { sentCount?: number; error?: string } }

/* ───────────────────────── Seasonal app icons ───────────────────────── */

export type SeasonApp = 'buyer' | 'vendor' | 'rider'

export interface AppSeason {
  id: string
  season: string
  label: string
  apps: SeasonApp[]
  startsAt: string | null
  endsAt: string | null
  state: 'scheduled' | 'live' | 'ended'
  createdAt: string | null
}

export const seasonsApi = {
  list: () => unwrap<{ seasons: AppSeason[]; options: Record<string, string>; apps: SeasonApp[] }>(api.get('/api/admin/seasons')),
  create: (body: { season: string; apps: SeasonApp[]; startsAt: string; endsAt: string }) =>
    unwrap<AppSeason>(api.post('/api/admin/seasons', body)),
  remove: (id: string) => unwrap<{ id: string }>(api.delete(`/api/admin/seasons/${encodeURIComponent(id)}`)),
}

/** Money off at one store, applied with no code (backend storeDiscountService). */
export type StoreDiscountKind = 'percent' | 'fixed' | 'delivery'
export interface StoreDiscount {
  id: string
  storeId: string
  storeName: string
  kind: StoreDiscountKind
  /** Percent, or naira. Null on a delivery discount means free delivery. */
  value: number | null
  maxDiscount: number | null
  minSubtotal: number | null
  fundedBy: 'platform' | 'store'
  active: boolean
  startsAt: string | null
  endsAt: string | null
  note: string
  label: string
  status: 'live' | 'scheduled' | 'ended' | 'paused'
  createdAt: string | null
}
export interface StoreDiscountInput {
  storeId: string
  kind: StoreDiscountKind
  value: number | null
  maxDiscount?: number | null
  minSubtotal?: number | null
  fundedBy: 'platform' | 'store'
  startsAt?: string | null
  endsAt?: string | null
  active?: boolean
  note?: string
}
export interface StoreOption {
  id: string
  name: string
  universityName: string
  closed: boolean
}

export const storeDiscountsApi = {
  list: () => unwrap<StoreDiscount[]>(api.get('/api/admin/store-discounts')),
  stores: () => unwrap<StoreOption[]>(api.get('/api/admin/store-discounts/stores')),
  create: (body: StoreDiscountInput) => unwrap<StoreDiscount>(api.post('/api/admin/store-discounts', body)),
  update: (id: string, body: Partial<StoreDiscountInput>) =>
    unwrap<StoreDiscount>(api.patch(`/api/admin/store-discounts/${encodeURIComponent(id)}`, body)),
  remove: (id: string) => unwrap<{ id: string }>(api.delete(`/api/admin/store-discounts/${encodeURIComponent(id)}`)),
}

/* ─────────────────────────── Store locations ─────────────────────────── */

export type PinStatus = 'ok' | 'missing' | 'far'

export interface StoreLocationRow {
  id: string
  name: string
  address: string
  city: string
  universityId: string | null
  logoUrl: string | null
  approvalStatus: string | null
  isOpen: boolean
  pin: { lat: number; lng: number } | null
  status: PinStatus
  kmFromCentre: number | null
  locationSetBy: string | null
  locationUpdatedAt: string | null
}

export const storeLocationsApi = {
  list: () =>
    unwrap<{ stores: StoreLocationRow[]; counts: Record<PinStatus, number> }>(api.get('/api/admin/store-locations')),
  save: (storeId: string, body: { lat: number; lng: number; address?: string }) =>
    unwrap<{ id: string; status: PinStatus; address: string; locationLabel: string | null }>(
      api.patch(`/api/admin/stores/${encodeURIComponent(storeId)}/location`, body),
    ),
}

export const announcementsApi = {
  list: () => unwrap<{ announcements: Announcement[] }>(api.get('/api/admin/announcements')),
  create: (body: AnnouncementInput) =>
    unwrap<{ announcement: Announcement; notified: NotifyResult | null }>(api.post('/api/admin/announcements', body)),
  update: (id: string, body: AnnouncementInput) =>
    unwrap<Announcement>(api.patch(`/api/admin/announcements/${id}`, body)),
  notify: (id: string, body: { push?: boolean; inbox?: boolean }) =>
    unwrap<NotifyResult>(api.post(`/api/admin/announcements/${id}/notify`, body)),
  remove: (id: string) => unwrap<{ id: string }>(api.delete(`/api/admin/announcements/${id}`)),
}

/* ──────────────────────────── Local market ───────────────────────────── */

export interface MarketStore {
  id: string
  name: string | null
  tagline: string
  address: string
  latitude: number | null
  longitude: number | null
  openingHour: number
  closingHour: number
  prepTimeMins: number
  isOpen: boolean
  /** Visible to buyers. Refused by the server until the market has a location. */
  isActive: boolean
  bannerUrl: string
  updatedAt: number | null
}

export interface MarketProduct {
  id: string
  name: string
  price: number
  unit: string
  section: string
  description: string
  image: string
  isAvailable: boolean
  priceUpdatedAt: number | null
  updatedAt: number | null
  createdAt: number | null
}

export interface Market {
  campus: { id: string; name: string; shortName: string }
  /** False until the first save or the first listing creates the store. */
  created: boolean
  store: MarketStore
  products: MarketProduct[]
  sections: string[]
}

export interface MarketSettingsInput {
  name?: string
  tagline?: string
  address?: string
  latitude?: number | null
  longitude?: number | null
  openingHour?: number
  closingHour?: number
  prepTimeMins?: number
  isOpen?: boolean
  isActive?: boolean
  bannerBase64?: string
  removeBanner?: boolean
}

export interface MarketProductInput {
  name?: string
  price?: number
  unit?: string
  section?: string
  description?: string
  isAvailable?: boolean
  /** A `data:image/...` URL; uploaded and square-cropped by the server. */
  imageBase64?: string
  removeImage?: boolean
}

/**
 * One campus market, from either console.
 *
 * A head of operations gets their own campus from the server and passes no id
 * — as with the rest of `campusApi`, a campus argument there would be a lie
 * about where the boundary is. An admin names the campus.
 */
export function marketApi(campusId?: string) {
  const base = campusId
    ? `/api/admin/campuses/${encodeURIComponent(campusId)}/market`
    : '/api/head-of-ops/market'

  return {
    get: () => unwrap<Market>(api.get(base)),
    save: (body: MarketSettingsInput) => unwrap<Market>(api.patch(base, body)),
    addProduct: (body: MarketProductInput) => unwrap<MarketProduct>(api.post(`${base}/products`, body)),
    updateProduct: (id: string, body: MarketProductInput) =>
      unwrap<MarketProduct>(api.patch(`${base}/products/${id}`, body)),
    removeProduct: (id: string) =>
      unwrap<{ id: string; name: string | null }>(api.delete(`${base}/products/${id}`)),
  }
}

/* ───────────────────────────── Market runs ────────────────────────────── */

export interface MarketRun {
  offerId: string
  orderId: string
  itemCount: number
  itemSummary: string[]
  dropoffArea: string | null
  distanceKm: number | null
  cashToPay: number
  deliveryEarning: number
  deliverBy: string | null
  createdAt: string | null
  expired: boolean
  declinedCount: number
}

export interface MarketRunRider {
  uid: string
  name: string
  phone: string | null
  online: boolean
  busy: boolean
  verified: boolean
  sourcingLimit: number
  deliveriesCompleted: number
}

export interface MarketRunUnderWay {
  deliveryId: string
  orderId: string
  riderId: string
  riderName: string
  status: string
  cashToPay: number
  assignedBy: { uid: string | null; role: string | null; overrideLimit: boolean } | null
  assignedAt: string | null
}

/**
 * Market runs waiting for a rider: a head of operations' own campus, or —
 * given a campusId — any campus, for an admin. A 409 with code OVER_LIMIT
 * from assign means the rider would front more than their limit.
 */
export function marketRunsApi(campusId?: string) {
  const base = campusId
    ? `/api/admin/campuses/${encodeURIComponent(campusId)}/market-runs`
    : '/api/head-of-ops/market-runs'
  return {
    list: () => unwrap<{ runs: MarketRun[]; riders: MarketRunRider[]; running: MarketRunUnderWay[] }>(api.get(base)),
    assign: (offerId: string, riderId: string, overrideLimit = false) =>
      unwrap<{ deliveryId: string; orderId: string; riderId: string; riderName: string }>(
        api.post(`${base}/${encodeURIComponent(offerId)}/assign`, { riderId, overrideLimit }),
      ),
  }
}

/* ───────────────────────── Student marketplace ───────────────────────── */

export interface ModerationListing {
  id: string
  title: string
  description: string
  price: number
  categoryLabel: string
  conditionLabel: string
  photos: string[]
  status: 'active' | 'reserved' | 'sold' | 'hidden' | 'removed'
  sellerId: string
  sellerName: string
  reportCount: number
  hiddenReason: string | null
  createdAt: string | null
  reports?: { reason: string; note: string | null; at: string | null }[]
}

export interface ModerationOrder {
  id: string
  status: string
  listing: { id: string; title: string; photo: string | null; price: number }
  amount: number
  buyer: { name: string; phone?: string | null }
  seller: { name: string; phone?: string | null }
  meetupNote: string | null
  meetup?: { place: string; time: string | null } | null
  dispute: { reason: string; by: string; openedAt: string | null; resolution: unknown } | null
  chat?: { count: number; lastAt: string | null }
  createdAt: string | null
  acceptedAt: string | null
}

/** One line of a sale's buyer–seller chat, as the campus team reads it. */
export interface MarketChatMessage {
  id: string
  from: 'buyer' | 'seller' | 'system'
  kind: 'text' | 'system' | 'proposal'
  text: string | null
  proposal?: { place: string; time: string | null; status: string }
  at: string | null
}

export type SellerStatus = 'unverified' | 'pending' | 'verified' | 'rejected' | 'suspended'

export interface MarketSeller {
  uid: string
  status: SellerStatus
  reason: string | null
  fullName: string | null
  matricNumber: string | null
  phone: string | null
  email: string | null
  idPhotoUrl: string | null
  selfieUrl: string | null
  submittedAt: string | null
  decidedAt: string | null
}

export interface ModerationQueue {
  listings: ModerationListing[]
  disputes: ModerationOrder[]
  stale: ModerationOrder[]
}

/**
 * The marketplace queue: a head of operations' own campus, or — given a
 * campusId — any campus, for an admin. Same shape both ways.
 */
export function marketplaceApi(campusId?: string) {
  const base = campusId
    ? `/api/admin/campuses/${encodeURIComponent(campusId)}/marketplace`
    : '/api/head-of-ops/marketplace'

  return {
    queue: () => unwrap<ModerationQueue>(api.get(base)),
    moderate: (id: string, action: 'hide' | 'restore' | 'dismiss', reason?: string) =>
      unwrap<ModerationListing>(api.post(`${base}/listings/${encodeURIComponent(id)}`, { action, reason })),
    messages: (id: string) =>
      unwrap<{ messages: MarketChatMessage[]; order: ModerationOrder }>(api.get(`${base}/orders/${encodeURIComponent(id)}/messages`)),
    resolve: (id: string, outcome: 'refund' | 'release', note?: string) =>
      unwrap<ModerationOrder>(api.post(`${base}/orders/${encodeURIComponent(id)}/resolve`, { outcome, note })),
    sellers: (status: SellerStatus) => unwrap<MarketSeller[]>(api.get(`${base}/sellers`, { params: { status } })),
    reviewSeller: (uid: string, decision: 'verified' | 'rejected' | 'suspended', reason?: string) =>
      unwrap<MarketSeller>(api.post(`${base}/sellers/${encodeURIComponent(uid)}`, { decision, reason })),
  }
}

export default api
