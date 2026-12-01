import { config } from '../config'
import { Preferences } from '@capacitor/preferences'
import { Capacitor } from '@capacitor/core'
import type {
  ParentRelease,
  User,
  Message,
  PostReach,
  Form,
  FormWithResponses,
  FormField,
  FormType,
  FormStatus,
  FormResponseData,
  FormAnalytics,
  Event,
  ScheduleItem,
  SubjectReminder,
  TermDate,
  WeeklyMessage,
  KnowledgeCategory,
  PulseSurvey,
  PulseAnalytics,
  PulseOptionalQuestion,
  PulseTemplate,
  Class,
  EventRsvpStatus,
  School,
  YearGroup,
  AuditLogListResponse,
  NotificationListResponse,
  DeviceTokenPlatform,
  ParentInvitation,
  ParentInvitationListResponse,
  InvitationValidationResponse,
  InvitationRedeemResponse,
  BulkInvitationResult,
  InvitationStatus,
  Student,
  StudentListResponse,
  StudentSearchResult,
  BulkStudentResult,
  ExternalLink,
  LinkCategory,
  LinksResponse,
  LinksAllResponse,
  Group,
  GroupCategory,
  GroupMember,
  GroupStaffAssignment,
  GroupMemberListResponse,
  ParentGroupInfo,
  EcaSettings,
  EcaTerm,
  EcaTermWithActivities,
  EcaActivity,
  EcaAllocationPreview,
  EcaAllocationResult,
  ParentEcaTerm,
  ParentEcaSelections,
  ParentEcaAllocations,
  EcaSelectionSubmission,
  EcaAttendanceSession,
  EcaAttendanceMarkRequest,
  EcaTermStatus,
  EcaSelectionMode,
  EcaTimeSlot,
  EcaActivityType,
  EcaGender,
  EcaAttendanceStatus,
  EcaAllocationSuggestion,
  EcaSuggestionStatus,
  ConsultationEvent,
  ConsultationTeacher,
  ConsultationAvailabilityWindow,
  ConsultationBooking,
  ConsultationStatus,
  AnalyticsOverview,
  AnalyticsMessagesResponse,
  EngagementTrendResponse,
  EcaStatsResponse,
  LaunchAnalytics,
  ActiveTrendResponse,
  FeatureUsageResponse,
  ByClassResponse,
  NotActivatedResponse,
  UnreachableFamiliesResponse,
  EmergencyAlert,
  EmergencyAlertCreateData,
  SchoolService,
  SchoolServiceWithStats,
  ServiceRegistration,
  ServiceRegistrationCreate,
  ServiceStatus,
  RegistrationStatus,
  PaymentStatus,
  StudentReport,
  ReportUploadResult,
  ChildTimetableWeek,
} from '../types'

const API_URL = config.apiUrl

// Token storage abstraction: uses Capacitor Preferences on native, localStorage in browser
const isNative = (() => {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
})()

async function persistRefreshToken(token: string): Promise<void> {
  if (isNative) {
    await Preferences.set({ key: 'refreshToken', value: token })
  } else {
    localStorage.setItem('refreshToken', token)
  }
}

async function removePersistedRefreshToken(): Promise<void> {
  if (isNative) {
    await Preferences.remove({ key: 'refreshToken' })
  } else {
    localStorage.removeItem('refreshToken')
  }
}

async function loadPersistedRefreshToken(): Promise<string | null> {
  if (isNative) {
    const { value } = await Preferences.get({ key: 'refreshToken' })
    return value
  } else {
    return localStorage.getItem('refreshToken')
  }
}

// Token state (in-memory cache for synchronous reads, write-through to secure storage)
let accessToken: string | null = null
let refreshTokenValue: string | null = null
let _tokenStorageReady = false

// Initialize tokens from secure storage. Must be called (and awaited) at app startup
// before any authenticated API calls. AuthContext already has an async init phase.
export async function initTokenStorage(): Promise<void> {
  refreshTokenValue = await loadPersistedRefreshToken()
  _tokenStorageReady = true
}

// Synchronous fallback for non-native: pre-populate from localStorage immediately
// so code that runs before initTokenStorage still works in the browser.
if (!isNative) {
  refreshTokenValue = localStorage.getItem('refreshToken')
  _tokenStorageReady = true
}

// Fired when a request fails with 401 and we cannot refresh the session.
// Apps listen for this to show a "Session expired" prompt without losing
// the current view (Gmail-style).
export const SESSION_EXPIRED_EVENT = 'auth:session-expired'
let sessionExpiredDispatched = false
function dispatchSessionExpired() {
  if (sessionExpiredDispatched) return
  sessionExpiredDispatched = true
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
  }
}
export function resetSessionExpiredFlag() {
  sessionExpiredDispatched = false
}

export function setTokens(access: string, refresh: string) {
  accessToken = access
  refreshTokenValue = refresh
  resetSessionExpiredFlag()
  // Write-through to persistent storage (fire-and-forget; errors are non-fatal)
  persistRefreshToken(refresh).catch(() => {})
}

export function clearTokens() {
  accessToken = null
  refreshTokenValue = null
  removePersistedRefreshToken().catch(() => {})
}

export function getRefreshToken(): string | null {
  return refreshTokenValue
}

export function getAccessToken(): string | null {
  return accessToken
}

let isRefreshing = false
let refreshPromise: Promise<boolean> | null = null

async function tryRefresh(): Promise<boolean> {
  // No early-out on a missing in-memory token: the refresh token may live only
  // in the httpOnly cookie (iOS/WebKit evicts localStorage on a ~7-day cap).
  // `credentials: 'include'` sends that cookie; the server 401s cleanly when
  // neither the cookie nor the body carries a token.
  if (isRefreshing && refreshPromise) return refreshPromise

  isRefreshing = true
  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/auth/token/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ refreshToken: refreshTokenValue }),
      })

      if (!response.ok) {
        clearTokens()
        return false
      }

      const data = await response.json()
      setTokens(data.accessToken, data.refreshToken)
      return true
    } catch {
      clearTokens()
      return false
    } finally {
      isRefreshing = false
      refreshPromise = null
    }
  })()

  return refreshPromise
}

async function fetchApi<T>(url: string, options?: RequestInit): Promise<T> {
  const hadAuth = !!accessToken
  const isFormData = options?.body instanceof FormData
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' }

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`
  }

  let response = await fetch(`${API_URL}${url}`, {
    ...options,
    // Send/receive the httpOnly refresh cookie (login/refresh set it; other
    // requests just carry it harmlessly).
    credentials: 'include',
    headers: {
      ...headers,
      ...options?.headers,
    },
  })

  // On 401, try refresh and retry once. Attempt even without an in-memory
  // refresh token when we DID send an access token (hadAuth) — the refresh token
  // may be cookie-only after an iOS storage eviction.
  if (response.status === 401 && (refreshTokenValue || hadAuth)) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      const retryHeaders: Record<string, string> = isFormData
        ? {}
        : { 'Content-Type': 'application/json' }
      if (accessToken) {
        retryHeaders['Authorization'] = `Bearer ${accessToken}`
      }

      response = await fetch(`${API_URL}${url}`, {
        ...options,
        credentials: 'include',
        headers: {
          ...retryHeaders,
          ...options?.headers,
        },
      })
    }
  }

  if (!response.ok) {
    // Session expired: we had an access token going in, but the request still
    // ended with 401 (refresh failed or wasn't available). Surface to the app.
    if (response.status === 401 && hadAuth) {
      dispatchSessionExpired()
    }
    const error = await response.json().catch(() => ({ error: 'Request failed' }))
    // Enrich rate limit errors with retry info
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After')
      const minutes = retryAfter ? Math.ceil(parseInt(retryAfter) / 60) : 15
      throw new Error(error.error || `Too many attempts. Please try again in ${minutes} minutes.`)
    }
    throw new Error(error.error || `Request failed (${response.status})`)
  }

  return response.json()
}

// 2FA error class
export class TwoFactorRequiredError extends Error {
  twoFactorSessionToken: string
  constructor(sessionToken: string) {
    super('Two-factor authentication required')
    this.name = 'TwoFactorRequiredError'
    this.twoFactorSessionToken = sessionToken
  }
}

// Shape returned by the token-issuing auth endpoints (/auth/login,
// /auth/code/verify): either a full session, or the 2FA-pending handoff.
export interface LoginResponse {
  user?: User
  accessToken?: string
  refreshToken?: string
  twoFactorRequired?: boolean
  twoFactorSessionToken?: string
}

// Public, unauthenticated school branding (multi-tenant login). `get` brands one
// school's sign-in page from the URL slug; `list` powers the root school picker.
export interface TenantBranding {
  slug: string
  name: string
  shortName: string
  city: string
  brandColor: string
  accentColor: string
  logoUrl: string | null
  logoIconUrl: string | null
  tagline: string | null
}
export interface TenantSummary {
  slug: string
  name: string
  shortName: string
  city: string
  brandColor: string
  logoUrl: string | null
}
export const publicTenant = {
  get: (slug: string) => fetchApi<TenantBranding>(`/api/public/tenant/${encodeURIComponent(slug)}`),
  list: () => fetchApi<TenantSummary[]>('/api/public/tenants'),
}

// Auth
export const auth = {
  me: () => fetchApi<User>('/auth/me'),
  // Passwordless sign-in, step 1: request a 6-digit code by email. Always
  // resolves { ok: true } — the server is enumeration-safe and never reveals
  // whether the email maps to a real account.
  requestCode: (email: string) =>
    fetchApi<{ ok: true }>('/auth/code/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  // Passwordless sign-in, step 2: verify the code. Returns the raw
  // LoginResponse (same shape /auth/login yields, including the 2FA-pending
  // { twoFactorRequired, twoFactorSessionToken } branch). Stores tokens when a
  // full session is issued; leaves 2FA handling to the caller/AuthContext.
  verifyCode: async (email: string, code: string): Promise<LoginResponse> => {
    const result = await fetchApi<LoginResponse>('/auth/code/verify', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    })
    if (result.accessToken && result.refreshToken) {
      setTokens(result.accessToken, result.refreshToken)
    }
    return result
  },
  login: async (email: string, password: string) => {
    const result = await fetchApi<{ user?: User; accessToken?: string; refreshToken?: string; twoFactorRequired?: boolean; twoFactorSessionToken?: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })

    if (result.twoFactorRequired && result.twoFactorSessionToken) {
      throw new TwoFactorRequiredError(result.twoFactorSessionToken)
    }

    if (result.accessToken && result.refreshToken) {
      setTokens(result.accessToken, result.refreshToken)
    }
    return result.user!
  },
  verify2fa: async (sessionToken: string, code: string) => {
    const result = await fetchApi<{ user: User; accessToken: string; refreshToken: string }>('/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ sessionToken, code }),
    })
    setTokens(result.accessToken, result.refreshToken)
    return result.user
  },
  recover2fa: async (sessionToken: string, code: string) => {
    const result = await fetchApi<{ user: User; accessToken: string; refreshToken: string; recoveryCodesRemaining?: number }>('/auth/2fa/recover', {
      method: 'POST',
      body: JSON.stringify({ sessionToken, code }),
    })
    setTokens(result.accessToken, result.refreshToken)
    return { user: result.user, recoveryCodesRemaining: result.recoveryCodesRemaining }
  },
  setup2fa: () =>
    fetchApi<{ qrCode: string; secret: string; recoveryCodes: string[] }>('/auth/2fa/setup', {
      method: 'POST',
    }),
  confirmSetup2fa: (code: string) =>
    fetchApi<{ success: boolean }>('/auth/2fa/confirm-setup', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  disable2fa: (code: string) =>
    fetchApi<{ success: boolean }>('/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  get2faStatus: () =>
    fetchApi<{ enabled: boolean; setupAt: string | null }>('/auth/2fa/status'),
  demoLogin: async (email: string, role?: string) => {
    const result = await fetchApi<{ user: User; accessToken: string; refreshToken: string }>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    })
    setTokens(result.accessToken, result.refreshToken)
    return result.user
  },
  logout: async () => {
    const token = refreshTokenValue
    clearTokens()
    await fetchApi<{ message: string }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: token }),
    }).catch(() => {})
  },
  refreshToken: async (): Promise<boolean> => {
    return tryRefresh()
  },
}

// Messages
/** One page of the parent Posts archive. */
export interface MessageArchivePage {
  messages: Message[]
  /** Pass back as `cursor` for the next page; null when there are no more. */
  nextCursor: string | null
}

/** "What's new" for parents: features launched since they last looked. */
export const whatsNew = {
  list: () => fetchApi<ParentRelease[]>('/api/whats-new'),
  markSeen: (ids: string[]) =>
    fetchApi<{ recorded: number }>('/api/whats-new/seen', { method: 'POST', body: JSON.stringify({ ids }) }),
}

export const messages = {
  /** The dashboard feed: what is CURRENT. Older posts are on the Posts page. */
  list: () => fetchApi<Message[]>('/api/messages'),
  /**
   * Everything a parent may see, newest first, including posts older than the
   * dashboard window. Cursor-paginated — a school posts daily, and an offset
   * would skip or repeat a post whenever a new one landed mid-scroll.
   */
  /** `id` asks for one post, `formId` for the latest post carrying that form;
   *  either returns no messages when this parent cannot see it. */
  archive: (cursor?: string | null, limit = 20, opts: { hiddenOnly?: boolean; id?: string; formId?: string } = {}) => {
    const params = new URLSearchParams({ limit: String(limit) })
    if (cursor) params.set('cursor', cursor)
    if (opts.hiddenOnly) params.set('hidden', 'only')
    if (opts.id) params.set('id', opts.id)
    if (opts.formId) params.set('form', opts.formId)
    return fetchApi<MessageArchivePage>(`/api/messages/archive?${params.toString()}`)
  },
  listAll: () => fetchApi<Message[]>('/api/messages/all'),
  uploadAttachment: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return fetchApi<{ fileName: string; fileUrl: string; fileType: string; fileSize: number }>('/api/messages/upload', {
      method: 'POST',
      body: formData,
    })
  },
  create: (data: {
    title: string
    content: string
    targetClass: string
    classId?: string
    yearGroupId?: string
    groupId?: string
    /** Post to several audiences at once: the server creates one post per
     *  audience — as Desk does — and announces once across the whole set, so a
     *  parent with children in two of them is not notified twice. The singular
     *  fields above are the first of them. */
    classIds?: string[]
    yearGroupIds?: string[]
    groupIds?: string[]
    actionType?: string
    actionLabel?: string
    actionDueDate?: string
    actionAmount?: string
    isPinned?: boolean
    isUrgent?: boolean
    expiresAt?: string
    formId?: string
    attachments?: { fileName: string; fileUrl: string; fileType: string; fileSize: number }[]
  }) =>
    fetchApi<Message>('/api/messages', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: {
    title: string
    content: string
    targetClass: string
    classId?: string
    yearGroupId?: string
    groupId?: string
    actionType?: string
    actionLabel?: string
    actionDueDate?: string
    actionAmount?: string
    isPinned?: boolean
    isUrgent?: boolean
    expiresAt?: string
    formId?: string
    attachments?: { fileName: string; fileUrl: string; fileType: string; fileSize: number }[]
  }) =>
    fetchApi<Message>(`/api/messages/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/messages/${id}`, {
      method: 'DELETE',
    }),
  acknowledge: (id: string) =>
    fetchApi<{ id: string; messageId: string }>(`/api/messages/${id}/ack`, {
      method: 'POST',
    }),
  /** A parent unpinning a post for themselves; the school's pin is untouched. */
  unpinForMe: (id: string) =>
    fetchApi<{ pinned: false }>(`/api/messages/${id}/unpin`, { method: 'POST' }),
  repinForMe: (id: string) =>
    fetchApi<{ pinned: true }>(`/api/messages/${id}/unpin`, { method: 'DELETE' }),
  /** A parent hiding a post from their own feed. It stays on the Posts page. */
  hideForMe: (id: string) =>
    fetchApi<{ hidden: true }>(`/api/messages/${id}/hide`, { method: 'POST' }),
  showForMe: (id: string) =>
    fetchApi<{ hidden: false }>(`/api/messages/${id}/hide`, { method: 'DELETE' }),
  /** Admin tidy-up: archive (hide from parents, keep) or restore, in bulk. */
  bulkArchive: (ids: string[], archived: boolean) =>
    fetchApi<{ changed: number }>('/api/messages/bulk-archive', {
      method: 'POST',
      body: JSON.stringify({ ids, archived }),
    }),
  /** Posts that have been on this parent's screen. Batched by the caller. */
  markSeen: (ids: string[]) =>
    fetchApi<{ recorded: number }>('/api/messages/seen', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  /** Who has seen a post, counted in children (admin). */
  reach: (id: string) => fetchApi<PostReach>(`/api/messages/${id}/reach`),
}


// Forms
export const forms = {
  list: () => fetchApi<Form[]>('/api/forms'),
  listAll: () => fetchApi<FormWithResponses[]>('/api/forms/all'),
  /** Forms attachable to a post — drafts (a first send) and active ones (a
   *  reminder). `unavailable.closed` explains an empty list. */
  listAvailable: () =>
    fetchApi<{ forms: Form[]; unavailable: { closed: number } }>('/api/forms/available'),
  getTemplates: () => fetchApi<{ message: string }>('/api/forms/templates'),
  create: (data: {
    title: string
    description?: string
    type: FormType
    status?: FormStatus
    fields: FormField[]
    targetClass: string
    classIds?: string[]
    yearGroupIds?: string[]
    expiresAt?: string
  }) =>
    fetchApi<Form>('/api/forms', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: {
    title?: string
    description?: string
    type?: FormType
    status?: FormStatus
    fields?: FormField[]
    targetClass?: string
    classIds?: string[]
    yearGroupIds?: string[]
    expiresAt?: string
  }) =>
    fetchApi<Form>(`/api/forms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/forms/${id}`, {
      method: 'DELETE',
    }),
  // `studentId` is required on a per-child form: which child this answer is for.
  respond: (id: string, answers: Record<string, unknown>, studentId?: string) =>
    fetchApi<FormResponseData>(`/api/forms/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify(studentId ? { answers, studentId } : { answers }),
    }),
  close: (id: string) =>
    fetchApi<{ id: string; status: string }>(`/api/forms/${id}/close`, {
      method: 'PATCH',
    }),
  exportCSV: (id: string, title: string) =>
    downloadCSV(`/api/forms/${id}/export`, `${title.replace(/[^a-zA-Z0-9]/g, '_')}_responses.csv`),
  // Public export link management
  getExportToken: (id: string) =>
    fetchApi<{ hasExportToken: boolean; exportToken: string | null; exportTokenCreatedAt?: string | null }>(`/api/forms/${id}/export-token`),
  generateExportToken: (id: string) =>
    fetchApi<{ exportToken: string; message: string }>(`/api/forms/${id}/export-token`, {
      method: 'POST',
    }),
  deleteExportToken: (id: string) =>
    fetchApi<{ message: string }>(`/api/forms/${id}/export-token`, {
      method: 'DELETE',
    }),
  getAnalytics: (id: string) =>
    fetchApi<FormAnalytics>(`/api/forms/${id}/analytics`),
}

// Events
/** One recently-moved event, for the parent dashboard's calendar strip. */
export interface CalendarChange {
  id: string
  title: string
  date: string
  time: string | null
  location: string | null
  previousDate: string | null
  previousTime: string | null
  previousLocation: string | null
  changedAt: string
}

export interface CalendarChanges {
  changes: CalendarChange[]
  /** The newest change's stamp — what the client remembers on dismiss, so a
   *  later change brings the strip back rather than being silenced with it. */
  latestChangedAt: string | null
}

export const events = {
  list: () => fetchApi<Event[]>('/api/events'),
  recentChanges: () => fetchApi<CalendarChanges>('/api/events/recent-changes'),
  listAll: () => fetchApi<Event[]>('/api/events/all'),
  create: (data: {
    title: string
    description?: string
    date: string
    time?: string
    location?: string
    targetClass: string
    classId?: string
    yearGroupId?: string
    groupId?: string
    targets?: { classId?: string; yearGroupId?: string }[]
    requiresRsvp?: boolean
    recurrence?: string
    recurrenceEnd?: string
    customIntervalDays?: number
  }) =>
    fetchApi<Event>('/api/events', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: {
    title: string
    description?: string
    date: string
    time?: string
    location?: string
    targetClass: string
    classId?: string
    yearGroupId?: string
    groupId?: string
    targets?: { classId?: string; yearGroupId?: string }[]
    requiresRsvp?: boolean
  }) =>
    fetchApi<Event>(`/api/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  rsvp: (id: string, status: EventRsvpStatus) =>
    fetchApi<{ id: string }>(`/api/events/${id}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  delete: (id: string, series?: boolean) =>
    fetchApi<{ message: string }>(`/api/events/${id}${series ? '?series=true' : ''}`, {
      method: 'DELETE',
    }),
  exportCalendar: () =>
    downloadFile('/api/events/calendar.ics', 'school-events.ics'),
  exportEventCalendar: (id: string, title: string) =>
    downloadFile(`/api/events/${id}/calendar.ics`, `${title.replace(/[^a-zA-Z0-9]/g, '_')}.ics`),

  // Teacher event proposals (Phase B). STAFF+ submit a class/year-group event
  // that Hub holds PENDING for super-admin approval; on approval it syncs back
  // as a confirmed event. Whole-school is not allowed — targets are required.
  proposals: {
    submit: (data: {
      title: string
      description?: string
      date: string // YYYY-MM-DD
      startTime?: string // HH:MM
      endTime?: string // HH:MM
      allDay?: boolean
      location?: string
      category?: string
      note?: string
      targets: { classId?: string; yearGroupId?: string }[]
    }) =>
      fetchApi<Event>('/api/events/proposals', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    list: () => fetchApi<Event[]>('/api/events/proposals'),
    withdraw: (id: string) =>
      fetchApi<{ message: string }>(`/api/events/proposals/${id}`, {
        method: 'DELETE',
      }),
  },
}

// Schedule
export const schedule = {
  list: (startDate?: string, endDate?: string) => {
    const params = new URLSearchParams()
    if (startDate) params.append('startDate', startDate)
    if (endDate) params.append('endDate', endDate)
    const query = params.toString() ? `?${params.toString()}` : ''
    return fetchApi<ScheduleItem[]>(`/api/schedule${query}`)
  },
  listAll: () => fetchApi<ScheduleItem[]>('/api/schedule/all'),
  create: (data: {
    targetClass: string
    classId?: string
    yearGroupId?: string
    isRecurring?: boolean
    dayOfWeek?: number
    date?: string
    type: string
    label: string
    description?: string
    icon?: string
  }) =>
    fetchApi<ScheduleItem>('/api/schedule', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<ScheduleItem>) =>
    fetchApi<ScheduleItem>(`/api/schedule/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/schedule/${id}`, {
      method: 'DELETE',
    }),
  // The editable subject→reminder map the Hub "today" helper uses. Admin-only
  // writes; list seeds the school's defaults on first call.
  reminders: {
    list: () => fetchApi<SubjectReminder[]>('/api/schedule/reminders'),
    create: (data: { subject: string; emoji: string; reminder: string }) =>
      fetchApi<SubjectReminder>('/api/schedule/reminders', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (
      id: string,
      data: Partial<{ subject: string; emoji: string; reminder: string; active: boolean }>,
    ) =>
      fetchApi<SubjectReminder>(`/api/schedule/reminders/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    remove: (id: string) =>
      fetchApi<{ message: string }>(`/api/schedule/reminders/${id}`, {
        method: 'DELETE',
      }),
  },
}

// Term Dates
export const termDates = {
  list: () => fetchApi<TermDate[]>('/api/term-dates'),
  create: (data: {
    term: number
    termName: string
    label: string
    sublabel?: string
    date: string
    endDate?: string
    type: string
    color: string
  }) =>
    fetchApi<TermDate>('/api/term-dates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<TermDate>) =>
    fetchApi<TermDate>(`/api/term-dates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/term-dates/${id}`, {
      method: 'DELETE',
    }),
  seed: () =>
    fetchApi<{ message: string; count: number }>('/api/term-dates/seed', {
      method: 'POST',
    }),
  exportCalendar: () =>
    downloadFile('/api/term-dates/calendar.ics', 'term-dates.ics'),
}

// Weekly Message
export const weeklyMessage = {
  getCurrent: () => fetchApi<WeeklyMessage | null>('/api/weekly-message/current'),
  list: () => fetchApi<WeeklyMessage[]>('/api/weekly-message'),
  create: (data: {
    title: string
    content: string
    weekOf: string
    isCurrent?: boolean
    imageUrl?: string
    scheduledAt?: string
  }) =>
    fetchApi<WeeklyMessage>('/api/weekly-message', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<WeeklyMessage>) =>
    fetchApi<WeeklyMessage>(`/api/weekly-message/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/weekly-message/${id}`, {
      method: 'DELETE',
    }),
  toggleHeart: (id: string) =>
    fetchApi<{ hearted: boolean }>(`/api/weekly-message/${id}/heart`, {
      method: 'POST',
    }),
}

// Knowledge Base
export const knowledge = {
  list: () => fetchApi<KnowledgeCategory[]>('/api/knowledge'),
  createCategory: (data: {
    name: string
    icon: string
    color: string
    order?: number
  }) =>
    fetchApi<KnowledgeCategory>('/api/knowledge/category', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (id: string, data: Partial<KnowledgeCategory>) =>
    fetchApi<KnowledgeCategory>(`/api/knowledge/category/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCategory: (id: string) =>
    fetchApi<{ message: string }>(`/api/knowledge/category/${id}`, {
      method: 'DELETE',
    }),
  createArticle: (data: { title: string; content: string; categoryId: string }) =>
    fetchApi<{ id: string }>('/api/knowledge/article', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateArticle: (id: string, data: { title?: string; content?: string }) =>
    fetchApi<{ id: string }>(`/api/knowledge/article/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteArticle: (id: string) =>
    fetchApi<{ message: string }>(`/api/knowledge/article/${id}`, {
      method: 'DELETE',
    }),
}

// Helper to download a file with auth (generic)
async function downloadFile(url: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {}
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`
  }

  const response = await fetch(`${API_URL}${url}`, { headers })

  if (response.status === 401 && refreshTokenValue) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      headers['Authorization'] = `Bearer ${accessToken}`
      const retryResponse = await fetch(`${API_URL}${url}`, { headers })
      if (!retryResponse.ok) throw new Error('Download failed')
      const blob = await retryResponse.blob()
      triggerDownload(blob, filename)
      return
    }
  }

  if (!response.ok) throw new Error('Download failed')
  const blob = await response.blob()
  triggerDownload(blob, filename)
}

// Helper to download CSV with auth
async function downloadCSV(url: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {}
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`
  }

  const response = await fetch(`${API_URL}${url}`, { headers })

  if (response.status === 401 && refreshTokenValue) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      headers['Authorization'] = `Bearer ${accessToken}`
      const retryResponse = await fetch(`${API_URL}${url}`, { headers })
      if (!retryResponse.ok) throw new Error('Export failed')
      const blob = await retryResponse.blob()
      triggerDownload(blob, filename)
      return
    }
  }

  if (!response.ok) throw new Error('Export failed')
  const blob = await response.blob()
  triggerDownload(blob, filename)
}

function triggerDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.URL.revokeObjectURL(url)
}

// Pulse Surveys
export const pulse = {
  list: () => fetchApi<PulseSurvey[]>('/api/pulse'),
  listAll: () => fetchApi<PulseSurvey[]>('/api/pulse/all'),
  get: (id: string) => fetchApi<PulseSurvey>(`/api/pulse/${id}`),
  analytics: (id: string) => fetchApi<PulseAnalytics>(`/api/pulse/${id}/analytics`),
  optionalQuestions: () => fetchApi<PulseOptionalQuestion[]>('/api/pulse/optional-questions'),
  /** Ready-made surveys for the points in a year a school asks something.
   *  Starting points, not records — applying one fills the form and the survey
   *  it creates has no link back. */
  templates: () => fetchApi<PulseTemplate[]>('/api/pulse/templates'),
  exportCSV: (id: string, halfTermName: string) =>
    downloadCSV(`/api/pulse/${id}/export`, `pulse_${halfTermName.replace(/[^a-zA-Z0-9]/g, '_')}.csv`),
  comparison: () =>
    fetchApi<{ comparison: import('../types').PulseComparison[] }>('/api/pulse/comparison'),
  create: (data: {
    halfTermName: string
    status?: string
    opensAt: string
    closesAt: string
    additionalQuestionKey?: string | null
    customQuestions?: Array<{ id: string; text: string; type: 'LIKERT_5' | 'TEXT_OPTIONAL' }>
  }) =>
    fetchApi<PulseSurvey>('/api/pulse', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: {
    halfTermName: string
    opensAt: string
    closesAt: string
    additionalQuestionKey?: string | null
    customQuestions?: Array<{ id: string; text: string; type: 'LIKERT_5' | 'TEXT_OPTIONAL' }>
  }) =>
    fetchApi<PulseSurvey>(`/api/pulse/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/pulse/${id}`, {
      method: 'DELETE',
    }),
  respond: (id: string, answers: Record<string, number | string>) =>
    fetchApi<{ id: string }>(`/api/pulse/${id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  send: (id: string) =>
    fetchApi<{ id: string }>(`/api/pulse/${id}/send`, {
      method: 'POST',
    }),
  close: (id: string) =>
    fetchApi<{ id: string }>(`/api/pulse/${id}/close`, {
      method: 'POST',
    }),
}

// Users
export const users = {
  list: () => fetchApi<User[]>('/api/users'),
  create: (data: {
    email: string
    name: string
    role?: string
    children?: Array<{ name: string; classId: string }>
  }) =>
    fetchApi<User>('/api/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<User>) =>
    fetchApi<User>(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/users/${id}`, {
      method: 'DELETE',
    }),
  languages: () => fetchApi<Array<{ code: string; name: string }>>('/api/users/languages'),
  updateLanguage: (language: string) =>
    fetchApi<{ language: string }>('/api/users/me/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),
  contactPrompt: () =>
    fetchApi<import('../types').ContactPrompt>('/api/users/me/contact-prompt'),
  /** `email` is the address the parent says is right: their current one to
   *  confirm it, or a new one to ask the school to change it to. */
  confirmContact: (phone: string, email?: string) =>
    fetchApi<{ phone: string; phoneReachable?: boolean; pendingEmail?: string | null; confirmedAt: string }>('/api/users/me/contact-confirm', {
      method: 'POST',
      body: JSON.stringify(email === undefined ? { phone } : { phone, email }),
    }),
}

// Parents' contact corrections, for the office to load into the MIS.
export const contactChanges = {
  list: (status: 'open' | 'done' = 'open') =>
    fetchApi<{ requests: import('../types').ContactChangeRequestItem[] }>(`/api/admin/contact-changes?status=${status}`),
  exportCsv: () =>
    downloadCSV('/api/admin/contact-changes/export.csv', `contact-updates-${new Date().toISOString().slice(0, 10)}.csv`),
  summary: () =>
    fetchApi<import('../types').ContactConfirmationSummary>('/api/admin/contact-changes/summary'),
  exportOutstanding: () =>
    downloadCSV('/api/admin/contact-changes/outstanding.csv', `contact-not-confirmed-${new Date().toISOString().slice(0, 10)}.csv`),
  resolve: (ids: string[]) =>
    fetchApi<{ resolved: number }>('/api/admin/contact-changes/resolve', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
}

// Classes
export interface ClassWithDetails extends Class {
  studentCount: number
  assignedStaff: Array<{ id: string; name: string; role: string }>
  yearGroupId?: string
  yearGroup?: { id: string; name: string; order: number } | null
  /** True when this class was ingested from Hub (hubClassId set). Admin only. */
  fromHub?: boolean
}

export const classes = {
  list: () => fetchApi<Class[]>('/api/classes'),
  listAll: () => fetchApi<ClassWithDetails[]>('/api/classes/all'),
  create: (data: { name: string; colorBg?: string; colorText?: string; staffIds?: string[]; yearGroupId?: string }) =>
    fetchApi<ClassWithDetails>('/api/classes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: { name?: string; colorBg?: string; colorText?: string; staffIds?: string[]; yearGroupId?: string }) =>
    fetchApi<ClassWithDetails>(`/api/classes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/classes/${id}`, {
      method: 'DELETE',
    }),
}

// Year Groups
export const yearGroups = {
  list: () => fetchApi<YearGroup[]>('/api/year-groups'),
  create: (data: { name: string; order: number }) =>
    fetchApi<YearGroup>('/api/year-groups', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: { name: string; order: number }) =>
    fetchApi<YearGroup>(`/api/year-groups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/year-groups/${id}`, {
      method: 'DELETE',
    }),
  reorder: (ids: string[]) =>
    fetchApi<{ message: string }>('/api/year-groups/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
}

// Policies
export interface Policy {
  id: string
  name: string
  description: string | null
  fileUrl: string
  fileSize: number | null
  updatedAt: string
}

export const policies = {
  list: () => fetchApi<Policy[]>('/api/policies'),
  create: (data: FormData) =>
    fetchApi<Policy>('/api/policies', {
      method: 'POST',
      body: data,
    }),
  update: (id: string, data: FormData) =>
    fetchApi<Policy>(`/api/policies/${id}`, {
      method: 'PUT',
      body: data,
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/policies/${id}`, {
      method: 'DELETE',
    }),
}

// Files
export const files = {
  list: () => fetchApi<any>('/api/files'),
  getFolder: (id: string) => fetchApi<any>(`/api/files/folder/${id}`),
  search: (query: string) => fetchApi<any>(`/api/files/search?q=${encodeURIComponent(query)}`),
  createFolder: (data: { name: string; icon?: string; color?: string; parentId?: string }) =>
    fetchApi<any>('/api/files/folder', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  /** Upload a file. Multipart — fetchApi drops the JSON content-type when the
   *  body is FormData and lets the browser set the boundary. Fields: `file`
   *  (required), plus optional `name` (display name, defaults to the original
   *  filename) and `folderId`. The route enforces a 25MB cap and a MIME
   *  allowlist checked against the extension AND the magic bytes.
   *
   *  (This replaces a JSON `createFile` that posted a `fileUrl` the caller was
   *  expected to have uploaded elsewhere. The route has taken multipart for as
   *  long as it has existed, so that method could never have worked; nothing
   *  called it.) */
  upload: (data: FormData) =>
    fetchApi<any>('/api/files/file', {
      method: 'POST',
      body: data,
    }),
  deleteFile: (id: string) =>
    fetchApi<{ message: string }>(`/api/files/file/${id}`, {
      method: 'DELETE',
    }),
  deleteFolder: (id: string) =>
    fetchApi<{ message: string }>(`/api/files/folder/${id}`, {
      method: 'DELETE',
    }),
}

// Staff Management
export interface StaffMember {
  id: string
  email: string
  name: string
  role: 'STAFF' | 'ADMIN'
  position?: string | null
  avatarUrl?: string
  hasPassword?: boolean
  twoFactorEnabled?: boolean
  lastLoginAt?: string | null
  /** True when this user is linked to Hub (hubUserId set). Admin only. */
  fromHub?: boolean
  /** The date this person LEAVES, ISO, per Hub. Null/absent = none on file.
   *  MAY BE IN THE FUTURE — Hub flags a teacher who gives notice in March for
   *  a July leaving date from March. So test it with `hasLeft()`, never for
   *  mere presence, or you hide someone who is still teaching.
   *  They stay in this list on purpose — the Staff page shows them, every
   *  picker filters out the ones whose date has passed. */
  leftAt?: string | null
  /** Hub has revoked their access outright — a summary dismissal. No date and
   *  no grace: unlike a leaving date this takes effect the moment it is set,
   *  which is the whole point of it. */
  accessRevokedAt?: string | null
  assignedClasses: Array<{ id: string; name: string }>
  createdAt: string
}

export interface BulkStaffResult {
  created: number
  skipped: number
  errors?: string[]
  staff: Array<{ id: string; email: string; name: string; role: string }>
}

export const staff = {
  list: () => fetchApi<StaffMember[]>('/api/staff'),
  create: (data: {
    email: string
    name: string
    role: 'STAFF' | 'ADMIN'
    assignedClassIds?: string[]
  }) =>
    fetchApi<StaffMember>('/api/staff', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  bulkCreate: (staff: Array<{ name: string; email: string; role: 'STAFF' | 'ADMIN' }>) =>
    fetchApi<BulkStaffResult>('/api/staff/bulk', {
      method: 'POST',
      body: JSON.stringify({ staff }),
    }),
  update: (id: string, data: {
    email?: string
    name?: string
    role?: 'STAFF' | 'ADMIN'
    assignedClassIds?: string[]
  }) =>
    fetchApi<StaffMember>(`/api/staff/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/staff/${id}`, {
      method: 'DELETE',
    }),
  sendLogin: (id: string) =>
    fetchApi<{ message: string }>(`/api/staff/${id}/send-login`, {
      method: 'POST',
    }),
  reset2fa: (id: string) =>
    fetchApi<{ message: string }>(`/api/staff/${id}/reset-2fa`, {
      method: 'POST',
    }),
}

// Schools (Super Admin)
import type { SchoolWithCount, SchoolStats, SystemStats, SchoolUser, CreateSchoolData, CreateAdminData, CreateAdminResponse } from '../types'

export const schools = {
  list: (includeArchived = false) =>
    fetchApi<SchoolWithCount[]>(`/api/schools${includeArchived ? '?includeArchived=true' : ''}`),
  get: (id: string) => fetchApi<SchoolWithCount>(`/api/schools/${id}`),
  create: (data: CreateSchoolData) =>
    fetchApi<School>('/api/schools', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateBranding: (id: string, data: Partial<School>) =>
    fetchApi<School>(`/api/schools/${id}/branding`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  archive: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/api/schools/${id}`, {
      method: 'DELETE',
    }),
  getStats: (id: string) => fetchApi<SchoolStats>(`/api/schools/${id}/stats`),
  getSystemStats: () => fetchApi<SystemStats>('/api/schools/system-stats'),
  getUsers: (id: string, role?: string) =>
    fetchApi<SchoolUser[]>(`/api/schools/${id}/users${role ? `?role=${role}` : ''}`),
  createAdmin: (id: string, data: CreateAdminData) =>
    fetchApi<CreateAdminResponse>(`/api/schools/${id}/admins`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  removeUser: (schoolId: string, userId: string) =>
    fetchApi<{ success: boolean; message: string }>(`/api/schools/${schoolId}/users/${userId}`, {
      method: 'DELETE',
    }),
}

// Audit Logs
export const auditLogs = {
  list: (params?: {
    action?: string
    resourceType?: string
    userId?: string
    startDate?: string
    endDate?: string
    page?: number
    limit?: number
  }) => {
    const searchParams = new URLSearchParams()
    if (params?.action) searchParams.append('action', params.action)
    if (params?.resourceType) searchParams.append('resourceType', params.resourceType)
    if (params?.userId) searchParams.append('userId', params.userId)
    if (params?.startDate) searchParams.append('startDate', params.startDate)
    if (params?.endDate) searchParams.append('endDate', params.endDate)
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<AuditLogListResponse>(`/api/audit-logs${query}`)
  },
}

// Notifications
export const notifications = {
  list: (params?: { page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams()
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<NotificationListResponse>(`/api/notifications${query}`)
  },
  unreadCount: () => fetchApi<{ count: number }>('/api/notifications/unread-count'),
  markRead: (id: string) =>
    fetchApi<{ success: boolean }>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  markAllRead: () =>
    fetchApi<{ success: boolean }>('/api/notifications/read-all', {
      method: 'POST',
    }),
  getPreferences: () =>
    fetchApi<import('../types').NotificationPreferences>('/api/notifications/preferences'),
  updatePreferences: (data: Partial<import('../types').NotificationPreferences>) =>
    fetchApi<import('../types').NotificationPreferences>('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
}

// Device Tokens
export const deviceTokens = {
  /** `installed`: web only — opened as the installed (Home Screen) app. */
  register: (data: { token: string; platform: DeviceTokenPlatform; installed?: boolean }) =>
    fetchApi<{ success: boolean }>('/api/device-tokens', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  remove: (token: string) =>
    fetchApi<{ success: boolean }>('/api/device-tokens', {
      method: 'DELETE',
      body: JSON.stringify({ token }),
    }),
}

// Parent Invitations
/** Whether push can actually reach this parent's device(s), and on what. */
export interface ParentPushStatus {
  /** True when at least one device token is registered. */
  enabled: boolean
  /** Distinct platforms with a live token: 'ios' | 'android' | 'web'. */
  platforms: string[]
  /** Most recent token registration/refresh; null when there are none. */
  lastRegisteredAt: string | null
  /** Each registered device, newest first. Optional for older responses. */
  devices?: ParentPushDevice[]
}
export interface ParentPushDevice {
  id: string
  platform: string
  /** e.g. "iPhone · Home Screen app", "Mac · Chrome". Null until a device
   *  registered before labels existed next opens the app. */
  label: string | null
  lastSeenAt: string
}
export interface TestPushResult {
  results: { id: string; platform: string; label: string | null; outcome: 'DELIVERED' | 'GONE' | 'FAILED' }[]
  /** Google's push service could not be reached at all. */
  unavailable: boolean
}
export interface ParentRow {
  id: string
  email: string
  name: string
  avatarUrl?: string
  lastLoginAt?: string | null
  lastSeenAt?: string | null
  welcomeSentAt?: string | null
  lastNudgedAt?: string | null
  /** Whether this parent has ever actually got into the app — not whether they
   *  were sent an invite. Covers the ones let in by a shared sign-in code. */
  hasSignedIn?: boolean
  hasPassword?: boolean
  createdAt: string
  children: Array<{ name: string; className: string; studentId?: string | null }>
  /** Optional so older cached responses still type-check. */
  push?: ParentPushStatus
}
export interface ParentListResponse {
  parents: ParentRow[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
  /** Roster-wide totals, not page-wide — these drive the filter tabs. */
  counts?: { all: number; signedIn: number; neverSignedIn: number }
}

export const parentInvitations = {
  // Admin endpoints
  list: (params?: {
    status?: InvitationStatus | 'all'
    search?: string
    page?: number
    limit?: number
  }) => {
    const searchParams = new URLSearchParams()
    if (params?.status) searchParams.append('status', params.status)
    if (params?.search) searchParams.append('search', params.search)
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<ParentInvitationListResponse>(`/api/parent-invitations${query}`)
  },
  get: (id: string) => fetchApi<ParentInvitation>(`/api/parent-invitations/${id}`),
  create: (data: {
    parentEmail?: string
    parentName?: string
    children?: Array<{ childName: string; classId: string }>
    studentIds?: string[]
    includeMagicLink?: boolean
    expiresInDays?: number
  }) =>
    fetchApi<ParentInvitation>('/api/parent-invitations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  bulkImport: (csvContent: string, expiresInDays?: number) =>
    fetchApi<BulkInvitationResult>('/api/parent-invitations/bulk', {
      method: 'POST',
      body: JSON.stringify({ csvContent, expiresInDays }),
    }),
  revoke: (id: string) =>
    fetchApi<{ message: string }>(`/api/parent-invitations/${id}/revoke`, {
      method: 'PATCH',
    }),
  regenerate: (id: string) =>
    fetchApi<{ accessCode: string; magicToken: string; registrationUrl: string; magicLinkUrl: string }>(
      `/api/parent-invitations/${id}/regenerate`,
      { method: 'POST' }
    ),
  resend: (id: string) =>
    fetchApi<{ message: string }>(`/api/parent-invitations/${id}/resend`, {
      method: 'PATCH',
    }),

  // Registered parents endpoints
  // Sign-up event: the app's own 6-digit sign-in codes, minted for a whole class
  // and printed instead of emailed.
  // `classId: 'all'` prints the whole school in one run.
  signInCodesByClass: (classId: string, expiresInHours: number) =>
    fetchApi<ClassSignInCodes>('/api/parent-invitations/sign-in-codes/by-class', {
      method: 'POST',
      body: JSON.stringify({ classId, expiresInHours }),
    }),
  revokeSignInCodes: (emails: string[]) =>
    fetchApi<{ revoked: number }>('/api/parent-invitations/sign-in-codes/revoke', {
      method: 'POST',
      body: JSON.stringify({ emails }),
    }),
  // Every outstanding code for the school's parents — the after-the-event
  // tidy-up, when you no longer have the batch on screen.
  revokeAllSignInCodes: () =>
    fetchApi<{ revoked: number }>('/api/parent-invitations/sign-in-codes/revoke-all', {
      method: 'POST',
    }),

  /** Send a test notification to each of a parent's devices; says which
   *  ones Google accepted. Removes devices that are gone. */
  testPush: (parentId: string) =>
    fetchApi<TestPushResult>(`/api/parent-invitations/parents/${parentId}/test-push`, { method: 'POST' }),
  listParents: (params?: { search?: string; classId?: string; page?: number; limit?: number; status?: 'all' | 'never' | 'signed-in' }) => {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.append('search', params.search)
    if (params?.classId) searchParams.append('classId', params.classId)
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    if (params?.status) searchParams.append('status', params.status)
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<ParentListResponse>(`/api/parent-invitations/parents${query}`)
  },
  // Admin "invite parents": send the passwordless welcome email to a selection
  // of parents (or all parents with an email when ids are omitted). Stamps
  // welcomeSentAt server-side. Re-sendable.
  sendInvites: (parentUserIds?: string[]) =>
    fetchApi<{ sent: number; skipped: number }>('/api/parent-invitations/send-invites', {
      method: 'POST',
      body: JSON.stringify({ parentUserIds }),
    }),
  /** Exactly what the nudge will say, rendered by the same builder that sends
   *  it, plus how many parents would receive it. */
  nudgePreview: () =>
    fetchApi<{ subject: string; html: string; recipientCount: number; missedCount: number }>(
      '/api/parent-invitations/nudge/preview',
    ),
  /** Chase parents who have never signed in. Omit ids to chase all of them.
   *  The server recomputes who qualifies, so a stale page cannot email a parent
   *  who has since got in. */
  nudge: (parentUserIds?: string[]) =>
    fetchApi<{ sent: number; skippedNoEmail: number; skippedAlreadySignedIn: number }>(
      '/api/parent-invitations/nudge',
      { method: 'POST', body: JSON.stringify({ parentUserIds }) },
    ),
  deleteParent: (id: string) =>
    fetchApi<{ message: string }>(`/api/parent-invitations/parents/${id}`, { method: 'DELETE' }),
  resetParentPassword: (id: string) =>
    fetchApi<{ message: string; emailSent: boolean }>(`/api/parent-invitations/parents/${id}/reset-password`, { method: 'POST' }),
  /** Change a parent's email deliberately. Invalidates any unused sign-in code
   *  or magic link sent to the old address. */
  changeParentEmail: (id: string, email: string) =>
    fetchApi<{ message: string; email: string }>(`/api/parent-invitations/parents/${id}/email`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  setParentPassword: (id: string, password: string) =>
    fetchApi<{ message: string }>(`/api/parent-invitations/parents/${id}/set-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  // Admin-issued one-time sign-in code for parents whose email can't receive the
  // passwordless code. Returns the plaintext 6-digit code (shown to the admin
  // only, never emailed) + its 24-hour expiry. Parent signs in via the normal
  // "I already have a code" path.
  generateSignInCode: (parentId: string) =>
    fetchApi<{ code: string; expiresAt: string }>(`/api/parent-invitations/parents/${parentId}/sign-in-code`, {
      method: 'POST',
    }),

  // Public/Parent endpoints
  validate: (data: { code?: string; token?: string }) =>
    fetchApi<InvitationValidationResponse>('/api/parent-invitations/validate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  redeem: (data: { code?: string; token?: string }) =>
    fetchApi<InvitationRedeemResponse>('/api/parent-invitations/redeem', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
}

// Students
export const students = {
  list: (params?: { search?: string; classId?: string; page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams()
    if (params?.search) searchParams.append('search', params.search)
    if (params?.classId) searchParams.append('classId', params.classId)
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<StudentListResponse>(`/api/students${query}`)
  },
  search: (q: string, classId?: string) => {
    const searchParams = new URLSearchParams({ q })
    if (classId) searchParams.append('classId', classId)
    return fetchApi<StudentSearchResult[]>(`/api/students/search?${searchParams.toString()}`)
  },
  get: (id: string) => fetchApi<Student>(`/api/students/${id}`),
  create: (data: { firstName: string; lastName: string; classId: string; externalId?: string; allergies?: string[]; medicalNotes?: string | null }) =>
    fetchApi<Student>('/api/students', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  bulkCreate: (students: Array<{ firstName: string; lastName: string; className: string; externalId?: string }>) =>
    fetchApi<BulkStudentResult>('/api/students/bulk', {
      method: 'POST',
      body: JSON.stringify({ students }),
    }),
  update: (id: string, data: { firstName?: string; lastName?: string; classId?: string; externalId?: string; allergies?: string[]; medicalNotes?: string | null }) =>
    fetchApi<Student>(`/api/students/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/students/${id}`, {
      method: 'DELETE',
    }),
  bulkDelete: (ids: string[]) =>
    fetchApi<{ deleted: number }>('/api/students/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  // Test data seeding
  seedStats: () =>
    fetchApi<{ testStudents: number; testParents: number; totalStudents: number; totalParents: number }>('/api/students/seed/stats'),
  seed: (options?: { studentsPerClass?: number; includeEcaActivities?: boolean; includeEcaSelections?: boolean }) =>
    fetchApi<{ studentsCreated: number; parentsCreated: number; linksCreated: number; ecaActivitiesCreated: number; ecaSelectionsCreated: number }>('/api/students/seed', {
      method: 'POST',
      body: options ? JSON.stringify(options) : undefined,
    }),
  clearSeed: () =>
    fetchApi<{ studentsDeleted: number; parentsDeleted: number }>('/api/students/seed', {
      method: 'DELETE',
    }),
  bulkReassign: (reassignments: Array<{
    studentId?: string
    externalId?: string
    firstName?: string
    lastName?: string
    newClassName: string
  }>) =>
    fetchApi<{ updated: number; skipped: number; total: number; errors?: string[] }>('/api/students/bulk-reassign', {
      method: 'POST',
      body: JSON.stringify({ reassignments }),
    }),
  uploadReports: (files: File[], reportPeriod?: string, academicYear?: string, reportType?: string) => {
    const formData = new FormData()
    files.forEach(f => formData.append('files', f))
    if (reportPeriod) formData.append('reportPeriod', reportPeriod)
    if (academicYear) formData.append('academicYear', academicYear)
    if (reportType) formData.append('reportType', reportType)
    return fetchApi<ReportUploadResult>('/api/students/reports/bulk', {
      method: 'POST',
      body: formData,
    })
  },
  getStudentReports: (studentId: string) =>
    fetchApi<StudentReport[]>(`/api/students/${studentId}/reports`),
  deleteReport: (reportId: string) =>
    fetchApi<{ message: string }>(`/api/students/reports/${reportId}`, { method: 'DELETE' }),
  myChildrenReports: () =>
    fetchApi<StudentReport[]>('/api/students/reports/my-children'),
  allReports: (params?: { page?: number; limit?: number; academicYear?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.limit) sp.set('limit', String(params.limit))
    if (params?.academicYear) sp.set('academicYear', params.academicYear)
    const qs = sp.toString() ? `?${sp.toString()}` : ''
    // The endpoint is paginated; existing callers expect the array.
    // Unwrap here and surface a wrapper helper for paginated callers below.
    return fetchApi<{ reports: StudentReport[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/students/reports/all${qs}`,
    ).then(r => r.reports)
  },
  allReportsPaged: (params?: { page?: number; limit?: number; academicYear?: string }) => {
    const sp = new URLSearchParams()
    if (params?.page) sp.set('page', String(params.page))
    if (params?.limit) sp.set('limit', String(params.limit))
    if (params?.academicYear) sp.set('academicYear', params.academicYear)
    const qs = sp.toString() ? `?${sp.toString()}` : ''
    return fetchApi<{ reports: StudentReport[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/students/reports/all${qs}`,
    )
  },
}

export const links = {
  list: () => fetchApi<LinksResponse>('/api/links'),
  listAll: () => fetchApi<LinksAllResponse>('/api/links/all'),
  create: (data: { title: string; description?: string; url: string; icon?: string; imageUrl?: string; order?: number; categoryId?: string }) =>
    fetchApi<ExternalLink>('/api/links', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: { title?: string; description?: string; url?: string; icon?: string; imageUrl?: string; order?: number; active?: boolean; categoryId?: string | null }) =>
    fetchApi<ExternalLink>(`/api/links/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/links/${id}`, {
      method: 'DELETE',
    }),
  createCategory: (data: { name: string; order?: number }) =>
    fetchApi<LinkCategory>('/api/links/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (id: string, data: { name?: string; order?: number }) =>
    fetchApi<LinkCategory>(`/api/links/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCategory: (id: string) =>
    fetchApi<{ message: string }>(`/api/links/categories/${id}`, {
      method: 'DELETE',
    }),
}

// Groups
export const groups = {
  list: () => fetchApi<Group[]>('/api/groups'),
  /**
   * A messaging group whose members are whoever currently holds a confirmed
   * place in a school service — optionally narrowed to one year group, because
   * message targeting takes a single audience so "Foundation Stage aftercare"
   * has to be its own group.
   *
   * Idempotent: asking twice for the same service and slice returns the group
   * that already exists rather than a second one.
   */
  createFromService: (data: { serviceId: string; yearGroupId?: string; name?: string; categoryId?: string }) =>
    fetchApi<{ id: string; name: string; created: boolean; members: number }>('/api/groups/from-service', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  get: (id: string) => fetchApi<Group>(`/api/groups/${id}`),
  getMembers: (id: string, params?: { page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams()
    if (params?.page) searchParams.append('page', params.page.toString())
    if (params?.limit) searchParams.append('limit', params.limit.toString())
    const query = searchParams.toString() ? `?${searchParams.toString()}` : ''
    return fetchApi<GroupMemberListResponse>(`/api/groups/${id}/members${query}`)
  },
  getStaff: (id: string) => fetchApi<GroupStaffAssignment[]>(`/api/groups/${id}/staff`),
  forParent: () => fetchApi<ParentGroupInfo[]>('/api/groups/for-parent'),
  create: (data: { name: string; description?: string; categoryId?: string; isActive?: boolean }) =>
    fetchApi<Group>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: { name?: string; description?: string; categoryId?: string; isActive?: boolean }) =>
    fetchApi<Group>(`/api/groups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/groups/${id}`, {
      method: 'DELETE',
    }),
  addMembers: (id: string, studentIds: string[], role?: string) =>
    fetchApi<{ added: number }>(`/api/groups/${id}/members`, {
      method: 'POST',
      body: JSON.stringify({ studentIds, role }),
    }),
  removeMember: (id: string, studentId: string) =>
    fetchApi<{ message: string }>(`/api/groups/${id}/members/${studentId}`, {
      method: 'DELETE',
    }),
  assignStaff: (id: string, userId: string, canMessage?: boolean, canManage?: boolean) =>
    fetchApi<GroupStaffAssignment>(`/api/groups/${id}/staff`, {
      method: 'POST',
      body: JSON.stringify({ userId, canMessage, canManage }),
    }),
  removeStaff: (id: string, userId: string) =>
    fetchApi<{ message: string }>(`/api/groups/${id}/staff/${userId}`, {
      method: 'DELETE',
    }),
  // Categories
  listCategories: () => fetchApi<GroupCategory[]>('/api/groups/categories'),
  createCategory: (data: { name: string; icon?: string; color?: string; order?: number }) =>
    fetchApi<GroupCategory>('/api/groups/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (id: string, data: { name?: string; icon?: string; color?: string; order?: number }) =>
    fetchApi<GroupCategory>(`/api/groups/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCategory: (id: string) =>
    fetchApi<{ message: string }>(`/api/groups/categories/${id}`, {
      method: 'DELETE',
    }),
  reorderCategories: (ids: string[]) =>
    fetchApi<{ message: string }>('/api/groups/categories/reorder', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    }),
}

// ECA (Extra-Curricular Activities)
/** One activity as it appears on a day of the parent's programme screen. */
export interface ParentProgrammeActivity {
  id: string
  name: string
  description: string | null
  categoryName: string | null
  location: string | null
  startTime: string
  endTime: string
  isCancelled: boolean
  cancelReason: string | null
  inviteOnly: boolean
  eligibleGender: 'MIXED' | 'BOYS_ONLY' | 'GIRLS_ONLY'
  yearGroupNames: string[]
  /** This parent's children who are on this club's roster.
   *
   *  PARTIAL BY NATURE. Only some activities carry a roster — eight of
   *  twenty-seven at the first school — so an empty array means "not on a
   *  roster we hold", never "not in the club". Use it to ADD a personal
   *  section above the programme, never to filter the programme: a parent
   *  whose club has no roster must keep seeing what they see today. */
  myChildren?: string[]
}

export interface ParentProgrammeDay {
  dayOfWeek: number
  activities: ParentProgrammeActivity[]
}

/**
 * The school's activity programme, read-only. Connect shows what runs and
 * when; signing up happens at the school's own link. `term: null` means no term
 * is running, which is a different answer from a term with no activities.
 */
export interface ParentProgramme {
  term: { id: string; name: string; academicYear: string; startDate: string; endDate: string } | null
  days: ParentProgrammeDay[]
  signUpUrl: string | null
  /** Whether EVERY club shown has published a register.
   *
   *  This is what licenses a page to say "not in any clubs" out loud. While it
   *  is false, an empty `myChildren` everywhere means "no register was
   *  published", not "your child is in nothing" — so the page must stay silent
   *  rather than assert an absence it cannot see.
   *
   *  Measured by whether a register was PUBLISHED, not by whether anyone is on
   *  it: a club can legitimately be empty, and a count cannot tell that apart
   *  from a roster that never arrived. One failed push anywhere in the
   *  programme turns this false. */
  registersComplete?: boolean
}

export const eca = {
  // Parent-facing programme (display only — no choice, no allocation).
  parentProgramme: (studentId?: string) =>
    fetchApi<ParentProgramme>(
      `/api/eca/parent/programme${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`,
    ),

  // Admin endpoints
  getSettings: () => fetchApi<EcaSettings>('/api/eca/settings'),
  updateSettings: (data: {
    selectionMode?: EcaSelectionMode
    attendanceEnabled?: boolean
    maxPriorityChoices?: number
    maxChoicesPerDay?: number
  }) =>
    fetchApi<EcaSettings>('/api/eca/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  // Terms
  listTerms: () => fetchApi<EcaTerm[]>('/api/eca/terms'),
  getTerm: (id: string) => fetchApi<EcaTermWithActivities>(`/api/eca/terms/${id}`),
  createTerm: (data: {
    name: string
    termNumber: number
    academicYear: string
    startDate: string
    endDate: string
    registrationOpens: string
    registrationCloses: string
    defaultBeforeSchoolStart?: string
    defaultBeforeSchoolEnd?: string
    defaultAfterSchoolStart?: string
    defaultAfterSchoolEnd?: string
  }) =>
    fetchApi<EcaTerm>('/api/eca/terms', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateTerm: (id: string, data: Partial<{
    name: string
    startDate: string
    endDate: string
    registrationOpens: string
    registrationCloses: string
    defaultBeforeSchoolStart: string
    defaultBeforeSchoolEnd: string
    defaultAfterSchoolStart: string
    defaultAfterSchoolEnd: string
  }>) =>
    fetchApi<EcaTerm>(`/api/eca/terms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteTerm: (id: string) =>
    fetchApi<{ message: string }>(`/api/eca/terms/${id}`, {
      method: 'DELETE',
    }),
  updateTermStatus: (id: string, status: EcaTermStatus) =>
    fetchApi<EcaTerm>(`/api/eca/terms/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Activities
  createActivity: (termId: string, data: {
    name: string
    description?: string
    categoryId?: string
    dayOfWeek: number
    timeSlot: EcaTimeSlot
    customStartTime?: string
    customEndTime?: string
    location?: string
    activityType?: EcaActivityType
    eligibleYearGroupIds?: string[]
    eligibleGender?: EcaGender
    minCapacity?: number
    maxCapacity?: number
    staffId?: string
  }) =>
    fetchApi<EcaActivity>(`/api/eca/terms/${termId}/activities`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateActivity: (id: string, data: Partial<{
    name: string
    description: string
    categoryId: string
    dayOfWeek: number
    timeSlot: EcaTimeSlot
    customStartTime: string
    customEndTime: string
    location: string
    activityType: EcaActivityType
    eligibleYearGroupIds: string[]
    eligibleGender: EcaGender
    minCapacity: number
    maxCapacity: number
    staffId: string
    isActive: boolean
  }>) =>
    fetchApi<EcaActivity>(`/api/eca/activities/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteActivity: (id: string) =>
    fetchApi<{ message: string }>(`/api/eca/activities/${id}`, {
      method: 'DELETE',
    }),
  cancelActivity: (id: string, reason?: string) =>
    fetchApi<EcaActivity>(`/api/eca/activities/${id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }),

  // Activity students
  getActivityStudents: (id: string) =>
    fetchApi<Array<{
      id: string
      studentId: string
      studentName: string
      className: string
      allocationType: string
      status: string
      createdAt: string
    }>>(`/api/eca/activities/${id}/students`),
  addStudentToActivity: (id: string, studentId: string) =>
    fetchApi<any>(`/api/eca/activities/${id}/students`, {
      method: 'POST',
      body: JSON.stringify({ studentId }),
    }),
  removeStudentFromActivity: (id: string, studentId: string) =>
    fetchApi<{ message: string }>(`/api/eca/activities/${id}/students/${studentId}`, {
      method: 'DELETE',
    }),

  // Waitlist
  getActivityWaitlist: (id: string) =>
    fetchApi<Array<{
      id: string
      studentId: string
      studentName: string
      className: string
      position: number
      createdAt: string
    }>>(`/api/eca/activities/${id}/waitlist`),
  promoteFromWaitlist: (activityId: string, studentId: string) =>
    fetchApi<{ message: string }>(`/api/eca/activities/${activityId}/waitlist/${studentId}/promote`, {
      method: 'POST',
    }),

  // Invitations
  inviteStudents: (activityId: string, studentIds: string[], isTryout?: boolean) =>
    fetchApi<{ created: number; invitations: any[] }>(`/api/eca/activities/${activityId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ studentIds, isTryout }),
    }),
  updateInvitation: (id: string, data: { status?: string; tryoutResult?: string }) =>
    fetchApi<any>(`/api/eca/invitations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Allocation
  runAllocation: (termId: string, options?: { selectionMode?: EcaSelectionMode; cancelBelowMinimum?: boolean }) =>
    fetchApi<EcaAllocationResult>(`/api/eca/terms/${termId}/run-allocation`, {
      method: 'POST',
      body: options ? JSON.stringify(options) : undefined,
    }),
  previewAllocation: (termId: string, selectionMode?: EcaSelectionMode) => {
    const params = selectionMode ? `?selectionMode=${selectionMode}` : ''
    return fetchApi<EcaAllocationPreview>(`/api/eca/terms/${termId}/allocation-preview${params}`)
  },
  publishAllocation: (termId: string) =>
    fetchApi<{ message: string }>(`/api/eca/terms/${termId}/publish-allocation`, {
      method: 'POST',
    }),

  // Attendance
  getAttendance: (activityId: string, date?: string) => {
    const params = date ? `?date=${date}` : ''
    return fetchApi<EcaAttendanceSession>(`/api/eca/activities/${activityId}/attendance${params}`)
  },
  markAttendance: (activityId: string, data: EcaAttendanceMarkRequest) =>
    fetchApi<{ message: string }>(`/api/eca/activities/${activityId}/attendance`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  exportAttendanceHtml: async (activityId: string, startDate?: string, endDate?: string, blank?: boolean) => {
    const params = new URLSearchParams()
    if (startDate) params.append('startDate', startDate)
    if (endDate) params.append('endDate', endDate)
    if (blank) params.append('blank', 'true')
    const query = params.toString() ? `?${params.toString()}` : ''

    const headers: Record<string, string> = {}
    const token = getAccessToken()
    if (token) headers['Authorization'] = `Bearer ${token}`

    const response = await fetch(`${API_URL}/api/eca/activities/${activityId}/attendance/export${query}`, { headers })
    if (!response.ok) throw new Error('Export failed')
    return response.text()
  },

  // Suggestions
  getSuggestions: (termId: string, status?: string) => {
    const params = status ? `?status=${status}` : ''
    return fetchApi<EcaAllocationSuggestion[]>(`/api/eca/terms/${termId}/suggestions${params}`)
  },
  updateSuggestion: (id: string, status: EcaSuggestionStatus) =>
    fetchApi<EcaAllocationSuggestion>(`/api/eca/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Student allocations overview
  getStudentAllocations: (termId: string) =>
    fetchApi<Array<{
      studentId: string
      studentName: string
      className: string
      yearGroup: string
      allocations: { [dayOfWeek: number]: { activityId: string; activityName: string; rank: number | null; isCompulsory: boolean } }
    }>>(`/api/eca/terms/${termId}/student-allocations`),

  // Parent endpoints
  parent: {
    listTerms: () => fetchApi<EcaTerm[]>('/api/eca/parent/terms'),
    getTerm: (id: string, studentId?: string) => {
      const params = studentId ? `?studentId=${studentId}` : ''
      return fetchApi<ParentEcaTerm>(`/api/eca/parent/terms/${id}${params}`)
    },
    getSelections: (termId: string) =>
      fetchApi<ParentEcaSelections[]>(`/api/eca/parent/terms/${termId}/selections`),
    submitSelections: (termId: string, data: EcaSelectionSubmission) =>
      fetchApi<{ message: string; count: number }>(`/api/eca/parent/terms/${termId}/selections`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getAllocations: () => fetchApi<ParentEcaAllocations[]>('/api/eca/parent/allocations'),
    getInvitations: () =>
      fetchApi<Array<{
        id: string
        studentId: string
        studentName: string
        activityId: string
        activityName: string
        activityDescription?: string
        dayOfWeek: number
        timeSlot: string
        location?: string
        isTryout: boolean
        invitedByName: string
        createdAt: string
      }>>('/api/eca/parent/invitations'),
    respondToInvitation: (id: string, accept: boolean) =>
      fetchApi<{ message: string }>(`/api/eca/parent/invitations/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ accept }),
      }),
  },
}

// Consultations (Parents' Evening)
/** What the dashboard card renders from. `state` is resolved by the server
 *  using the same rule as the booking gate — two implementations of "when may
 *  this family book" would eventually disagree, and the disagreement would be a
 *  parent invited by the card and refused by the route. */
export interface ConsultationSummary {
  id: string
  title: string
  date: string
  endDate?: string | null
  /** waiting = their wave is still to come; open = they can book and have
   *  children left to book for; booked = every child has a slot. */
  state: 'waiting' | 'open' | 'booked'
  /** Only when waiting. Null otherwise, so the card never has to decide whether
   *  a time it is holding is still relevant. */
  opensAt: string | null
  opensForYearGroup: string | null
  /** The school's own zone — an opening time means the school's clock, not the
   *  reader's phone. */
  schoolTimezone: string
  children: number
  booked: number
  nextAppointment: { date: string; startTime: string } | null
}

/** A parent's suggestion to the school. `fromName` null IS the anonymity —
 *  there is no id behind it to look up, because none was stored. */
export interface SuggestionItem {
  id: string
  body: string
  category: string | null
  status: 'NEW' | 'READ' | 'ACTIONED' | 'DECLINED'
  adminNote: string | null
  createdAt: string
  handledAt: string | null
  handledByName: string | null
  fromName: string | null
  canReply: boolean
}

export const suggestions = {
  /** Whether this school has the box open. Asked before the menu renders, so
   *  a parent never taps through to a 404. */
  enabled: () => fetchApi<{ enabled: boolean }>('/api/suggestions/enabled'),
  /** `anonymous` is required, never defaulted — a default would be a decision
   *  made for somebody about whether they can be identified. */
  send: (data: { body: string; category?: string; anonymous: boolean }) =>
    fetchApi<{ id: string; anonymous: boolean }>('/api/suggestions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  list: (status?: string) =>
    fetchApi<SuggestionItem[]>(`/api/suggestions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  update: (id: string, data: { status?: string; adminNote?: string }) =>
    fetchApi<{ id: string; status: string }>(`/api/suggestions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
}

export const consultations = {
  // Admin endpoints
  list: () => fetchApi<ConsultationEvent[]>('/api/consultations'),
  get: (id: string) => fetchApi<ConsultationEvent>(`/api/consultations/${id}`),
  create: (data: {
    title: string
    description?: string
    date: string
    endDate?: string
    slotDuration?: number
    breakDuration?: number
    targetClass?: string
    defaultStartTime?: string | null
    defaultEndTime?: string | null
  }) =>
    fetchApi<ConsultationEvent>('/api/consultations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: {
    title?: string
    description?: string
    date?: string
    endDate?: string
    status?: ConsultationStatus
    slotDuration?: number
    breakDuration?: number
    targetClass?: string
    defaultStartTime?: string | null
    defaultEndTime?: string | null
  }) =>
    fetchApi<ConsultationEvent>(`/api/consultations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/consultations/${id}`, {
      method: 'DELETE',
    }),
  addTeacher: (id: string, data: {
    teacherId: string
    location?: string
    locationType?: string
    startTime: string
    endTime: string
    availabilityWindows?: { date: string; startTime: string; endTime: string }[]
  }) =>
    fetchApi<ConsultationTeacher>(`/api/consultations/${id}/teachers`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  /**
   * Several teachers in one pass. Setup is identical for all of them — the
   * window, the location and the generated slot grid — so a primary school was
   * making ~30 trips through the same form.
   *
   * A teacher already on the event is skipped and reported, never a failure for
   * the whole batch: an admin who added three by hand and then reaches for
   * "everyone" should not have to work out which three.
   */
  addTeachers: (id: string, data: {
    teacherIds: string[]
    location?: string
    locationType?: string
    startTime: string
    endTime: string
    availabilityWindows?: { date: string; startTime: string; endTime: string }[]
  }) =>
    fetchApi<{ added: ConsultationTeacher[]; skipped: { teacherId: string; reason: string }[] }>(
      `/api/consultations/${id}/teachers`,
      { method: 'POST', body: JSON.stringify(data) },
    ),
  removeTeacher: (id: string, ctId: string) =>
    fetchApi<{ message: string }>(`/api/consultations/${id}/teachers/${ctId}`, {
      method: 'DELETE',
    }),
  addCustomSlot: (id: string, ctId: string, data: { startTime: string; endTime: string; date?: string }) =>
    fetchApi<{ id: string; startTime: string; endTime: string; date?: string; isCustom: boolean }>(`/api/consultations/${id}/teachers/${ctId}/slots`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteSlot: (id: string, ctId: string, slotId: string) =>
    fetchApi<{ message: string }>(`/api/consultations/${id}/teachers/${ctId}/slots/${slotId}`, {
      method: 'DELETE',
    }),
  getTeacherAvailability: (id: string, ctId: string) =>
    fetchApi<ConsultationAvailabilityWindow[]>(`/api/consultations/${id}/teachers/${ctId}/availability`),
  updateTeacherAvailability: (id: string, ctId: string, windows: Array<{ date: string; startTime: string; endTime: string }>) =>
    fetchApi<{ success: boolean; slotsGenerated: number }>(`/api/consultations/${id}/teachers/${ctId}/availability`, {
      method: 'PUT',
      body: JSON.stringify({ windows }),
    }),
  getBookings: (id: string) =>
    fetchApi<{
      bookings: Array<ConsultationBooking & {
        parentEmail?: string
        teacherId?: string
      }>
      stats: { totalSlots: number; bookedSlots: number }
    }>(`/api/consultations/${id}/bookings`),
  /** Replace the whole set of booking waves for an event. An empty list means
   *  no waves: it opens to everybody when its status says so. */
  /** Who can book and has not. Read-only; the count the nudge button sits on.
   *  Families still waiting for their own wave are counted separately and
   *  never listed — they are early, not late. */
  unbooked: (consultationId: string) =>
    fetchApi<{
      /** CHILDREN without an appointment — the number a school can check
       *  against its own roll. Counting parent accounts and calling them
       *  families gave 399 at a school with 276 children. */
      childrenWithout: number
      childrenEligible: number
      childrenWaiting: number
      /** How many adults a nudge would actually reach. Said alongside the
       *  child count, not instead of it: where most children have two linked
       *  guardians the two differ by half again. */
      adultsToTell: number
      children: Array<{ studentId: string; childName: string; guardianNames: string[] }>
      families: Array<{
        parentId: string
        parentName: string
        childrenWithout: string[]
        bookedCount: number
        lastNudgedAt: string | null
        nudgeCount: number
        onCooldown: boolean
      }>
    }>(`/api/consultations/${consultationId}/unbooked`),
  /** Chase them. Skips anyone nudged in the last day and reports how many,
   *  rather than sending nothing and leaving the count unmoved. */
  nudgeUnbooked: (consultationId: string) =>
    fetchApi<{ nudged: number; skipped: number; childrenWithout: number }>(
      `/api/consultations/${consultationId}/nudge`,
      { method: 'POST' },
    ),
  /** Book a slot for a family, as the school — the phone call and the
   *  conversation at the gate. The parent is always told; `notTheirClassTeacher`
   *  comes back so the office can see a mismatch it may not have intended,
   *  without the server refusing a deliberate one. */
  bookSlotAsSchool: (slotId: string, data: { studentId: string; parentId?: string; notes?: string }) =>
    fetchApi<{
      booking: { id: string; slotId: string; studentName: string }
      parent: { id: string; name: string; email: string | null }
      notTheirClassTeacher: boolean
      className: string | null
    }>(`/api/consultations/slots/${slotId}/book`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  /** Cancel a parent's booking as the school. `reason` is required and is
   *  shown to the parent — a cancellation they did not make and cannot explain
   *  is the half of the message that generates a phone call. */
  cancelBookingAsSchool: (bookingId: string, reason: string) =>
    fetchApi<{ cancelled: boolean; slotId: string }>(`/api/consultations/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  setBookingWindows: (id: string, windows: Array<{ yearGroupId: string; opensAt: string }>) =>
    fetchApi<{ windows: Array<{ id: string; yearGroupId: string; yearGroupName: string; opensAt: string }> }>(
      `/api/consultations/${id}/booking-windows`,
      { method: 'PUT', body: JSON.stringify({ windows }) },
    ),

  getGoogleAuthUrl: () =>
    fetchApi<{
      url: string | null
      /** Whether Google credentials exist on the server at all. */
      configured: boolean
      /** Whether THIS school has connected a calendar. */
      connected?: boolean
      connectedEmail?: string | null
      /** Exactly what the server will send Google, to be pasted into the
       *  OAuth client's Authorised redirect URIs. A mismatch names nothing,
       *  so without this the fix is comparing two strings you cannot see. */
      redirectUri?: string
    }>('/api/consultations/google-auth-url'),

  // Parent endpoints
  parent: {
    list: () => fetchApi<ConsultationEvent[]>('/api/consultations/parent'),
    /** The one line the dashboard needs. The full list carries every teacher,
     *  slot and booking — hundreds of rows to answer a question the home screen
     *  asks on every load. */
    summary: () => fetchApi<{ consultation: ConsultationSummary | null }>('/api/consultations/parent/summary'),
    get: (id: string) => fetchApi<ConsultationEvent>(`/api/consultations/parent/${id}`),
    book: (data: {
      slotId: string
      studentId: string
      studentName: string
      notes?: string
      /** Required when the teacher's locationType is PARENT_CHOICE; ignored
       *  otherwise, since any other setting is the teacher's decision. */
      locationType?: 'IN_PERSON' | 'GOOGLE_MEET'
    }) =>
      fetchApi<ConsultationBooking & { locationType?: string; meetingLinkFailed?: boolean }>('/api/consultations/parent/book', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    cancelBooking: (bookingId: string) =>
      fetchApi<{ message: string }>(`/api/consultations/parent/bookings/${bookingId}`, {
        method: 'DELETE',
      }),
  },
}

export const analytics = {
  overview: () =>
    fetchApi<AnalyticsOverview>('/api/analytics/overview'),
  messages: () =>
    fetchApi<AnalyticsMessagesResponse>('/api/analytics/messages'),
  engagementTrend: () =>
    fetchApi<EngagementTrendResponse>('/api/analytics/engagement-trend'),
  ecaStats: () =>
    fetchApi<EcaStatsResponse>('/api/analytics/eca-stats'),
  launch: () =>
    fetchApi<LaunchAnalytics>('/api/analytics/launch'),
  activeTrend: (days?: number) =>
    fetchApi<ActiveTrendResponse>(`/api/analytics/active-trend${days ? `?days=${days}` : ''}`),
  featureUsage: () =>
    fetchApi<FeatureUsageResponse>('/api/analytics/feature-usage'),
  byClass: () =>
    fetchApi<ByClassResponse>('/api/analytics/by-class'),
  notActivated: () =>
    fetchApi<NotActivatedResponse>('/api/analytics/not-activated'),
  /** Families nobody can reach — no guardian in the household has ever signed
   *  in. Distinct from notActivated(), which lists parents and so includes the
   *  unconnected second guardian of a family that is reachable already. */
  unreachableFamilies: () =>
    fetchApi<UnreachableFamiliesResponse>('/api/analytics/unreachable-families'),
}

// Admin-only "Test Student" backdoor accounts (school-scoped).
import type {
  TestAccountsProvisionResponse,
  TestAccountsListResponse,
  TestAccountsDeleteResponse,
} from '../types'
export const testAccounts = {
  // Idempotent: ensures one Test Parent + Test Student per class in the school.
  provision: () =>
    fetchApi<TestAccountsProvisionResponse>('/api/admin/test-accounts/provision', {
      method: 'POST',
    }),
  list: () =>
    fetchApi<TestAccountsListResponse>('/api/admin/test-accounts'),
  remove: () =>
    fetchApi<TestAccountsDeleteResponse>('/api/admin/test-accounts', {
      method: 'DELETE',
    }),
}

export const emergencyAlerts = {
  // Admin endpoints
  list: () =>
    fetchApi<EmergencyAlert[]>('/api/emergency-alerts'),
  get: (id: string) =>
    fetchApi<EmergencyAlert>(`/api/emergency-alerts/${id}`),
  create: (data: EmergencyAlertCreateData) =>
    fetchApi<EmergencyAlert & { parentCount: number }>('/api/emergency-alerts', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  resolve: (id: string) =>
    fetchApi<{ id: string; status: string; resolvedAt: string; resolvedBy: string }>(`/api/emergency-alerts/${id}/resolve`, {
      method: 'PUT',
    }),
  resend: (id: string) =>
    fetchApi<{ message: string; resent: number; total: number }>(`/api/emergency-alerts/${id}/resend`, {
      method: 'POST',
    }),

  // Parent endpoints
  active: () =>
    fetchApi<EmergencyAlert[]>('/api/emergency-alerts/active'),
  acknowledge: (id: string, device?: string) =>
    fetchApi<{ acknowledged: boolean; acknowledgedAt: string }>(`/api/emergency-alerts/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ device }),
    }),
  getAcknowledgments: (id: string) =>
    fetchApi<{ totalParents: number; acknowledged: number; rate: number; acknowledgments: Array<{ parentId: string; parentName: string; parentEmail: string; acknowledgedAt: string; device?: string }> }>(`/api/emergency-alerts/${id}/acknowledgments`),
}

// School Services (Wraparound Care)
export const schoolServices = {
  // Admin endpoints
  list: () => fetchApi<SchoolService[]>('/api/school-services'),
  get: (id: string) => fetchApi<SchoolServiceWithStats>(`/api/school-services/${id}`),
  create: (data: Partial<SchoolService> & { name: string; days: string[]; startTime: string; endTime: string }) =>
    fetchApi<SchoolService>('/api/school-services', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<SchoolService>) =>
    fetchApi<SchoolService>(`/api/school-services/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchApi<{ message: string }>(`/api/school-services/${id}`, {
      method: 'DELETE',
    }),
  updateStatus: (id: string, status: ServiceStatus) =>
    fetchApi<SchoolService>(`/api/school-services/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  getRegistrations: (id: string) =>
    fetchApi<ServiceRegistration[]>(`/api/school-services/${id}/registrations`),
  updateRegistrationStatus: (regId: string, status: RegistrationStatus) =>
    fetchApi<ServiceRegistration>(`/api/school-services/registrations/${regId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  updatePaymentStatus: (regId: string, paymentStatus: PaymentStatus) =>
    fetchApi<ServiceRegistration>(`/api/school-services/registrations/${regId}/payment`, {
      method: 'PUT',
      body: JSON.stringify({ paymentStatus }),
    }),

  // Parent endpoints
  parent: {
    list: () => fetchApi<SchoolService[]>('/api/school-services/parent'),
    get: (id: string) => fetchApi<SchoolService>(`/api/school-services/parent/${id}`),
    register: (data: ServiceRegistrationCreate) =>
      fetchApi<ServiceRegistration>('/api/school-services/parent/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    cancelRegistration: (regId: string) =>
      fetchApi<{ message: string }>(`/api/school-services/parent/registrations/${regId}`, {
        method: 'DELETE',
      }),
    myRegistrations: () =>
      fetchApi<ServiceRegistration[]>('/api/school-services/parent/my-registrations'),
  },
}

// Inbox (Two-Way Messaging)
import type {
  ConversationListItem,
  ConversationDetail,
  ConversationMessageItem,
  ConversationGuardiansResponse,
  ConversationStaffResponse,
  AvailableContactsResponse,
  SchoolContactInfo,
} from '../types'

export const inbox = {
  // Parent endpoints
  conversations: () =>
    fetchApi<ConversationListItem[]>('/api/inbox/conversations'),
  conversation: (id: string) =>
    fetchApi<ConversationDetail>(`/api/inbox/conversations/${id}`),
  createConversation: (data: { staffId: string; studentId?: string; schoolContactId?: string }) =>
    fetchApi<{ id: string; created: boolean }>('/api/inbox/conversations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  /**
   * Upload one attachment for an inbox message, then pass what comes back into
   * `sendMessage`.
   *
   * The route has always existed and accepted any signed-in user; nothing in
   * any client called it, so attachments only ever travelled staff → parent.
   * Two steps rather than one multipart send because the message may carry
   * several files and the composer shows each one as it lands.
   */
  uploadAttachment: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return fetchApi<{ fileName: string; fileUrl: string; fileType: string; fileSize: number }>(
      '/api/inbox/upload',
      { method: 'POST', body: formData },
    )
  },
  sendMessage: (conversationId: string, data: { content: string; replyToId?: string; attachments?: Array<{ fileName: string; fileUrl: string; fileType: string; fileSize: number }> }) =>
    fetchApi<ConversationMessageItem>(`/api/inbox/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  archiveConversation: (id: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/conversations/${id}/archive`, {
      method: 'PATCH',
    }),
  muteConversation: (conversationId: string, muted: boolean) =>
    fetchApi<{ success: boolean; muted: boolean }>(`/api/inbox/conversations/${conversationId}/mute`, {
      method: 'PATCH',
      body: JSON.stringify({ muted }),
    }),
  searchMessages: (conversationId: string, query: string) =>
    fetchApi<ConversationMessageItem[]>(`/api/inbox/conversations/${conversationId}/search?q=${encodeURIComponent(query)}`),
  deleteMessage: (conversationId: string, messageId: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/conversations/${conversationId}/messages/${messageId}`, {
      method: 'DELETE',
    }),
  reactToMessage: (conversationId: string, messageId: string, emoji: string) =>
    fetchApi<{ id: string; emoji: string }>(`/api/inbox/conversations/${conversationId}/messages/${messageId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }),
  removeReaction: (conversationId: string, messageId: string, emoji: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/conversations/${conversationId}/messages/${messageId}/react/${emoji}`, {
      method: 'DELETE',
    }),
  exportConversation: async (conversationId: string) => {
    const token = getAccessToken()
    const response = await fetch(`${config.apiUrl}/api/inbox/conversations/${conversationId}/export`, {
      headers: { 'Authorization': `Bearer ${token}` },
    })
    if (!response.ok) throw new Error('Export failed')
    const text = await response.text()
    const blob = new Blob([text], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `conversation-export-${new Date().toISOString().split('T')[0]}.txt`
    a.click()
    URL.revokeObjectURL(url)
  },
  availableContacts: () =>
    fetchApi<AvailableContactsResponse>('/api/inbox/contacts/available'),

  // Co-guardian thread sharing (Phase 1)
  conversationGuardians: (id: string) =>
    fetchApi<ConversationGuardiansResponse>(`/api/inbox/conversations/${id}/guardians`),
  addConversationGuardian: (id: string, userId: string) =>
    fetchApi<ConversationGuardiansResponse>(`/api/inbox/conversations/${id}/guardians`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  removeConversationGuardian: (id: string, userId: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/conversations/${id}/guardians/${userId}`, {
      method: 'DELETE',
    }),

  // Staff CC (Phase 2) — primary parent adds/removes an additional staff member.
  conversationStaff: (id: string) =>
    fetchApi<ConversationStaffResponse>(`/api/inbox/conversations/${id}/staff`),
  addConversationStaff: (id: string, userId: string) =>
    fetchApi<ConversationStaffResponse>(`/api/inbox/conversations/${id}/staff`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  removeConversationStaff: (id: string, userId: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/conversations/${id}/staff/${userId}`, {
      method: 'DELETE',
    }),

  // Staff/Admin endpoints
  staffConversations: (classId?: string) => {
    const query = classId ? `?classId=${classId}` : ''
    return fetchApi<ConversationListItem[]>(`/api/inbox/staff/conversations${query}`)
  },
  staffCreateConversation: (data: { parentId: string; studentId?: string }) =>
    fetchApi<{ id: string; created: boolean }>('/api/inbox/staff/conversations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Shared
  unreadCount: () =>
    fetchApi<{ count: number }>('/api/inbox/unread-count'),

  // Admin contact management
  contacts: () =>
    fetchApi<SchoolContactInfo[]>('/api/inbox/contacts'),
  createContact: (data: { name: string; description?: string; icon?: string; assignedUserId: string; order?: number; warnBeforeMessaging?: boolean; warningMessage?: string | null }) =>
    fetchApi<SchoolContactInfo>('/api/inbox/contacts', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateContact: (id: string, data: { name?: string; description?: string; icon?: string; assignedUserId?: string; order?: number; warnBeforeMessaging?: boolean; warningMessage?: string | null }) =>
    fetchApi<SchoolContactInfo>(`/api/inbox/contacts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteContact: (id: string) =>
    fetchApi<{ success: boolean }>(`/api/inbox/contacts/${id}`, {
      method: 'DELETE',
    }),
}

// Search
export interface SearchResult {
  type: string
  id: string
  title: string
  subtitle?: string
  date?: string
  route?: string
}

export const search = {
  query: (q: string) =>
    fetchApi<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`),
}

// Cafeteria
import type { CafeteriaMenu } from '../types'

export const cafeteria = {
  current: () => fetchApi<CafeteriaMenu | null>('/api/cafeteria/current'),
  week: (date: string) => fetchApi<CafeteriaMenu | null>(`/api/cafeteria/week/${date}`),
  // Admin
  listAll: () => fetchApi<CafeteriaMenu[]>('/api/cafeteria/all'),
  get: (id: string) => fetchApi<CafeteriaMenu>(`/api/cafeteria/${id}`),
  create: (data: {
    weekOf: string
    title?: string
    imageUrl?: string
    orderUrl?: string
    items?: Array<{ dayOfWeek: number; mealType?: string; name: string; description?: string; dietaryTags?: string[]; calories?: number; isDefault?: boolean }>
  }) => fetchApi<CafeteriaMenu>('/api/cafeteria', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: {
    title?: string
    imageUrl?: string
    orderUrl?: string
    isPublished?: boolean
    items?: Array<{ dayOfWeek: number; mealType?: string; name: string; description?: string; dietaryTags?: string[]; calories?: number; isDefault?: boolean }>
  }) => fetchApi<{ success: boolean }>(`/api/cafeteria/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => fetchApi<{ success: boolean }>(`/api/cafeteria/${id}`, { method: 'DELETE' }),
  duplicate: (id: string, weekOf: string) =>
    fetchApi<{ id: string; weekOf: string }>(`/api/cafeteria/${id}/duplicate`, { method: 'POST', body: JSON.stringify({ weekOf }) }),

  // Cafe menu (permanent items)
  cafeMenu: () =>
    fetchApi<import('../types').CafeteriaCategory[]>('/api/cafeteria/cafe'),
  cafeMenuAll: () =>
    fetchApi<import('../types').CafeteriaCategory[]>('/api/cafeteria/cafe/all'),
  createCategory: (data: { name: string; order?: number }) =>
    fetchApi<import('../types').CafeteriaCategory>('/api/cafeteria/cafe/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (id: string, data: { name?: string; order?: number; isActive?: boolean }) =>
    fetchApi<import('../types').CafeteriaCategory>(`/api/cafeteria/cafe/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (id: string) =>
    fetchApi<{ success: boolean }>(`/api/cafeteria/cafe/categories/${id}`, { method: 'DELETE' }),
  addCafeItem: (categoryId: string, data: { name: string; description?: string; price?: number; dietaryTags?: string[]; allergens?: string[]; calories?: number }) =>
    fetchApi<import('../types').CafeMenuItem>(`/api/cafeteria/cafe/categories/${categoryId}/items`, { method: 'POST', body: JSON.stringify(data) }),
  updateCafeItem: (id: string, data: any) =>
    fetchApi<import('../types').CafeMenuItem>(`/api/cafeteria/cafe/items/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCafeItem: (id: string) =>
    fetchApi<{ success: boolean }>(`/api/cafeteria/cafe/items/${id}`, { method: 'DELETE' }),
}

// This Week — a child's clubs and fixtures, read from Wasil Active.
//
// `state` is the whole contract: three of the four outcomes would otherwise
// render as a quiet week, and telling a family in writing that their child has
// no clubs — on the morning after one was allocated — is worse than telling
// them nothing. Only `ok` with empty days means "nothing on".
export interface ThisWeekItem {
  id?: string
  kind: 'club' | 'fixture'
  /** Already composed by Active — never assembled here. */
  name: string
  /** Wall clock in the school's own zone, e.g. "15:15". NEVER converted: there
   *  is no offset to apply, and passing it through the device's zone would
   *  shift the whole week while looking entirely plausible. */
  starts_at: string
  ends_at?: string | null
  venue?: string | null
  status: string
  /** The school's own words. Shown verbatim. */
  cancellation_reason?: string | null
  departs_at?: string | null
  returns_at?: string | null
  /** Fixture only: set INSTEAD of returns_at when families collect from the
   *  venue rather than the school. Not yet sent by Active's live feed. */
  collect_at?: string | null
  /** Fixture only, from Active's schedule feed. Null means not set. Wall clock
   *  at the school. */
  meet_at?: string | null
  kit?: string | null
  transport?: string | null
  /** The teacher's note for families, verbatim. */
  family_note?: string | null
  /** This child's place in the squad. */
  role?: 'playing' | 'substitute' | string | null
  /** This child is missing that club because of their own fixture. Per child,
   *  not per club — the rest of the squad still trains. */
  displaced_by_fixture_id?: string | null
}
export interface ThisWeekDay {
  date: string
  items: ThisWeekItem[]
}
export interface ThisWeekResponse {
  state: 'ok' | 'not_synced' | 'no_hub_link' | 'unavailable'
  childName?: string
  timezone?: string | null
  from?: string
  to?: string
  days?: ThisWeekDay[]
  /** Could this child have had a club this week — are any published? Clubs
   *  only; a fixture has no publication step. Undefined when Active doesn't
   *  say, which is a third thing and not the same as false. */
  clubsPublished?: boolean
  /** "Update to families" messages about this week's fixtures, by fixture id,
   *  newest first. The teacher's words, verbatim. */
  fixtureUpdates?: Record<string, FixtureUpdateMessage[]>
}

export interface FixtureUpdateMessage {
  message: string
  /** ISO instant the update was sent. */
  sentAt: string
}

/** One fixture on the home page: today's, tomorrow's from the afternoon
 *  before, or one further ahead that the school has sent an update about. */
export interface FixtureDayCard {
  studentId: string
  childName: string
  fixtureId: string
  /** YYYY-MM-DD at the school; null only for an update that named no date. */
  date: string | null
  name: string
  /** Active's schedule item, when the child is picked and it is today or
   *  tomorrow. Null for an update-only card. */
  item: ThisWeekItem | null
  updates: FixtureUpdateMessage[]
}

export interface FixtureDayResponse {
  /** The school's today, YYYY-MM-DD. */
  today: string
  cards: FixtureDayCard[]
  /** Active could not be read: updates still show, times may be missing. */
  scheduleUnavailable: boolean
}

/** A question the school has asked about a child and a fixture. */
export interface ThisWeekAvailabilityAsk {
  fixtureId: string
  studentId: string
  childName: string
  /** Already composed by Active. */
  name: string
  /** YYYY-MM-DD and wall clock at the school. Never converted. */
  date: string
  startsAt: string
  venue: string | null
  travelling: boolean
  state: 'available' | 'unavailable' | 'unknown'
  respondedVia: 'parent' | 'staff' | null
}

/**
 * Wasil Inclusion — a child's SEND plan, documents and therapy sessions.
 *
 * FOUR STATES, and only one of them means the child has no plan. The other
 * three are a missing Hub link, a family Inclusion has never mirrored, and a
 * missing credential — and a page that renders any of those as "no plan" is
 * telling a parent something about their child's support that nobody checked.
 */
export type InclusionState = 'ok' | 'no_hub_link' | 'not_known' | 'unavailable'

export interface InclusionLabel { label: string; tone: string }

export interface InclusionTarget {
  id: string
  target_number: number
  needs_category: string
  needs_category_label: string
  target_statement: string
  progress: InclusionLabel | null
  progress_notes: string | null
  outcome_at_review: InclusionLabel | null
}

export interface InclusionPlan {
  id: string
  version: number
  status: string
  status_label: string
  stage: string
  stage_label: string
  start_date: string | null
  review_date: string | null
  completed_review_date: string | null
  current_strengths: string | null
  barriers_to_learning: string | null
  shared_at: string | null
  parent_acknowledged: boolean
  parent_acknowledged_at: string | null
  /** OMITTED, not empty, when the token lacks the targets grant. Undefined is
   *  "not told", which must not render as "this plan has no targets". */
  targets?: InclusionTarget[]
}

export interface InclusionFileCard {
  id: string
  title: string
  fileName: string | null
  typeLabel: string | null
  createdAt: string | null
  sizeBytes: number | null
  /** Past retention: the RECORD survives, the file does not. Show it, say so,
   *  and do not offer a link that fails when tapped. */
  unavailable: boolean
  /** A CONNECT path, keyed by document id — never Inclusion's own URL. Theirs
   *  carries a short-lived token shared by every link in one response, so a
   *  link captured at page load is dead by the time an interrupted parent
   *  comes back to it. Connect's mints a fresh one on each open. */
  url: string | null
  downloadUrl: string | null
}

export interface InclusionTherapySession {
  id: string
  session_date: string | null
  provider_name: string | null
  provider_note: string | null
  files: InclusionFileCard[]
}

export interface InclusionChildResponse {
  state: InclusionState
  childName?: string
  /** Inclusion's own sentence for a plan that has gone away, e.g. "Your
   *  child's plan is being updated." Present only when Inclusion chooses to
   *  say something — never for an explicit stop-sharing, and never invented
   *  by Connect. RENDER IT VERBATIM: it is composed by the app that knows why
   *  the plan went, and re-wording it would be Connect speaking for them. */
  notice?: string
  /** Null is a real answer: no plan is currently shared. The card hides, and
   *  nothing is said about why — Inclusion knows whether that is a rollover,
   *  a redraft or an error being undone, and Connect does not. */
  plan?: InclusionPlan | null
  documents?: InclusionFileCard[]
  therapySessions?: InclusionTherapySession[]
}

export interface InclusionChildrenResponse {
  state: InclusionState
  children: Array<{
    id: string
    firstName: string
    /** true/false from Inclusion; null when it has not been asked or does not
     *  know this child. Three answers, because "no plan" and "no record" are
     *  different things to say to a parent. */
    hasPlan: boolean | null
  }>
}

export const inclusion = {
  children: () => fetchApi<InclusionChildrenResponse>('/api/inclusion/children'),
  child: (studentId: string) => fetchApi<InclusionChildResponse>(`/api/inclusion/child/${studentId}`),
}

export const thisWeek = {
  child: (studentId: string, weekOf?: string) =>
    fetchApi<ThisWeekResponse>(
      `/api/this-week/child/${studentId}${weekOf ? `?weekOf=${weekOf}` : ''}`,
    ),
  availability: () => fetchApi<{ asks: ThisWeekAvailabilityAsk[] }>('/api/this-week/availability'),
  fixtureDay: () => fetchApi<FixtureDayResponse>('/api/this-week/fixture-day'),
  replyAvailability: (body: { studentId: string; fixtureId: string; state: 'available' | 'unavailable' }) =>
    fetchApi<{ ok: true }>('/api/this-week/availability', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}

// Attendance
import type {
  AttendanceOverview,
  AttendanceAnalytics,
  AttendanceRequest as AttendanceRequestInterface,
  AttendanceStatus as AttendanceStatusEnum,
  ChildAttendanceSummary,
  AttendanceDigest,
} from '../types'

export const attendance = {
  // Admin
  todayOverview: () => fetchApi<AttendanceOverview>('/api/attendance/today'),
  classAttendance: (classId: string, date?: string) => {
    const params = date ? `?date=${date}` : ''
    return fetchApi<{ students: Array<{ studentId: string; studentName: string; status: AttendanceStatusEnum | null; notes?: string }> }>(`/api/attendance/class/${classId}${params}`)
  },
  mark: (records: Array<{ studentId: string; status: string; notes?: string }>, date: string) =>
    fetchApi<{ marked: number }>('/api/attendance/mark', {
      method: 'POST',
      body: JSON.stringify({ records, date }),
    }),
  listRequests: (params?: { status?: string; type?: string; page?: number }) => {
    const sp = new URLSearchParams()
    if (params?.status) sp.append('status', params.status)
    if (params?.type) sp.append('type', params.type)
    if (params?.page) sp.append('page', params.page.toString())
    return fetchApi<{ requests: AttendanceRequestInterface[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(`/api/attendance/requests?${sp}`)
  },
  reviewRequest: (id: string, status: 'APPROVED' | 'DECLINED', reviewNotes?: string) =>
    fetchApi<AttendanceRequestInterface>(`/api/attendance/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNotes }),
    }),
  analytics: () => fetchApi<AttendanceAnalytics>('/api/attendance/analytics'),
  exportCSV: (startDate: string, endDate: string) =>
    downloadCSV(
      `/api/attendance/export?startDate=${startDate}&endDate=${endDate}`,
      `attendance_${startDate}_to_${endDate}.csv`,
    ),
  printRegistersHtml: async (date: string): Promise<string> => {
    const headers: Record<string, string> = {}
    const token = getAccessToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    const response = await fetch(`${API_URL}/api/attendance/registers/print?date=${date}`, { headers })
    if (!response.ok) throw new Error('Failed to load registers')
    return response.text()
  },
  digest: (date?: string) =>
    fetchApi<AttendanceDigest>(`/api/attendance/digest${date ? `?date=${date}` : ''}`),
  sendDigest: (date?: string) =>
    fetchApi<{ recipients: number; date: string }>('/api/attendance/digest/send', {
      method: 'POST',
      body: JSON.stringify(date ? { date } : {}),
    }),

  // Parent
  submitRequest: (data: { studentId: string; type: string; startDate: string; endDate?: string; reason: string; notes?: string; time?: string }) =>
    fetchApi<AttendanceRequestInterface>('/api/attendance/request', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  myRequests: () => fetchApi<AttendanceRequestInterface[]>('/api/attendance/my-requests'),
  myChildren: () => fetchApi<ChildAttendanceSummary[]>('/api/attendance/my-children'),
}

import type { SchoolSettings, SchoolSettingsUpdate } from '../types'

export const schoolSettings = {
  get: () => fetchApi<SchoolSettings>('/api/school-settings'),
  update: (data: SchoolSettingsUpdate) =>
    fetchApi<SchoolSettings>('/api/school-settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
}

// ─── External providers (admin-side management) ──────────────────────────────
export interface ProviderSummary {
  id: string
  name: string
  type: 'ECA' | 'CATERING'
  status: 'ACTIVE' | 'SUSPENDED'
  logoUrl: string | null
  contactEmail: string | null
  contactPhone: string | null
  shareParentContact: boolean
  userCount: number
  activityCount: number
  createdAt: string
}
export interface ProviderDetail {
  id: string
  name: string
  type: 'ECA' | 'CATERING'
  status: 'ACTIVE' | 'SUSPENDED'
  logoUrl: string | null
  contactEmail: string | null
  contactPhone: string | null
  shareParentContact: boolean
  users: Array<{ id: string; email: string; name: string; hasPassword: boolean; lastLoginAt: string | null }>
  pendingInvites: Array<{ id: string; email: string; expiresAt: string | null }>
}
export interface ProviderInviteResult { id: string; email: string; token: string; registrationUrl?: string; expiresAt: string }

export const providers = {
  list: () => fetchApi<ProviderSummary[]>('/api/providers'),
  get: (id: string) => fetchApi<ProviderDetail>(`/api/providers/${id}`),
  create: (data: { name: string; type: 'ECA' | 'CATERING'; contactEmail?: string; contactPhone?: string }) =>
    fetchApi<{ id: string }>('/api/providers', { method: 'POST', body: JSON.stringify(data) }),
  update: (
    id: string,
    data: { name?: string; status?: 'ACTIVE' | 'SUSPENDED'; contactEmail?: string | null; contactPhone?: string | null; shareParentContact?: boolean },
  ) => fetchApi<{ message: string }>(`/api/providers/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  invite: (id: string, email: string) =>
    fetchApi<ProviderInviteResult>(`/api/providers/${id}/invitations`, { method: 'POST', body: JSON.stringify({ email }) }),
}

// ─── Provider portal, driven by the school's own admin ───────────────────────
// The same routes the provider's self-service portal uses (`/api/provider-portal`),
// with `provider_id` naming which provider the admin is acting on. The server
// authorises that against a ProviderSchoolLink to the admin's own school. Same
// records either way — a provider signing in later inherits whatever the school
// set up, and edits it themselves from then on.
export interface ProviderPortalProfile {
  provider: {
    id: string
    name: string
    type: string
    status: string
    logoUrl: string | null
    contactEmail: string | null
    contactPhone: string | null
    schools: Array<{ id: string; name: string; shortName?: string | null }>
  }
  me: { id: string; name: string; email: string; lastLoginAt: string | null } | null
  actingAsAdmin?: boolean
}
export interface ProviderPortalTerm {
  id: string
  name: string
  schoolId: string
  schoolName?: string
  academicYear?: string
  /** EcaTerm status — decides whether PARENTS can see the term at all, and so
   * whether a club added to it will ever appear. DRAFT is the state a
   * Hub-sourced term arrives in. */
  status?: string
  /** The term's fallback times per slot. A club that sets no time of its own
   * runs to these, so the club form shows them as its placeholder. */
  defaultBeforeSchoolStart?: string | null
  defaultBeforeSchoolEnd?: string | null
  defaultAfterSchoolStart?: string | null
  defaultAfterSchoolEnd?: string | null
}
export interface ProviderPortalOperator {
  id: string
  name: string
  logoUrl: string | null
  clubCount?: number
}
export interface ProviderPortalYearGroup {
  id: string
  name: string
  order: number
  schoolId: string
}
export interface ProviderPortalActivity {
  id: string
  name: string
  description: string | null
  dayOfWeek: number
  timeSlot: 'BEFORE_SCHOOL' | 'AFTER_SCHOOL'
  location: string | null
  maxCapacity: number | null
  cost: number | null
  costDescription: string | null
  paymentUrl: string | null
  /** Per-club time override, "HH:MM". Null = run to the term's slot default. */
  customStartTime: string | null
  customEndTime: string | null
  /** Override if set, else the term default — what parents actually see. */
  startTime: string | null
  endTime: string | null
  /** Empty = open to every year group. */
  eligibleYearGroupIds: string[]
  operatorId: string | null
  operatorName: string | null
  operatorLogoUrl: string | null
  isActive: boolean
  isCancelled: boolean
  isPublished: boolean
  ecaTermId: string
  termName?: string
  schoolName?: string
}
export interface ProviderPortalMenuItem {
  id?: string
  dayOfWeek: number
  mealType?: 'LUNCH' | 'BREAKFAST' | 'SNACK'
  name: string
  description?: string | null
  price?: number | null
  dietaryTags?: string[]
  allergens?: string[]
}
export interface ProviderPortalMenu {
  id: string
  schoolId: string
  weekOf: string
  title: string | null
  isPublished: boolean
  items?: ProviderPortalMenuItem[]
}

// ─── Parent dashboard: what the school is promoting ──────────────────────────
export interface DashboardFeature {
  id: string
  kind: 'SCHOOL_SERVICE'
  title: string
  blurb: string | null
  meta: string | null
  ctaLabel: string
  href: string
}

export const dashboard = {
  features: () => fetchApi<{ features: DashboardFeature[] }>('/api/dashboard/features'),
}

// ─── Sign-up event codes ─────────────────────────────────────────────────────
// The app's own 6-digit sign-in codes, printed rather than emailed. Keyed to an
// email, so one slip per guardian address, listing their children in that class.
export interface SignInCodeChild {
  name: string
  className: string | null
}
export interface ClassSignInCode {
  userId: string
  parentName: string
  email: string
  code: string
  expiresAt: string
  /** Their children in scope. Across a whole school these can span classes. */
  children: SignInCodeChild[]
  /** They've signed in before — the slip is a convenience, not a first step. */
  hasLoggedIn: boolean
}
export interface ClassSignInCodes {
  /** Null on a whole-school run. */
  className: string | null
  wholeSchool: boolean
  codes: ClassSignInCode[]
  /** Pupils whose guardian has no Connect account: nothing to sign in to yet. */
  pupilsWithoutAccount: SignInCodeChild[]
}

export const providerPortalAdmin = {
  profile: (providerId: string) =>
    fetchApi<ProviderPortalProfile>(`/api/provider-portal/profile?provider_id=${providerId}`),
  updateProfile: (
    providerId: string,
    data: { providerName?: string; contactEmail?: string | null; contactPhone?: string | null; logoUrl?: string | null },
  ) =>
    fetchApi<{ message: string }>(`/api/provider-portal/profile?provider_id=${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Multipart — fetchApi drops the JSON content-type when the body is FormData
  // and lets the browser set the boundary.
  uploadLogo: (providerId: string, file: File) => {
    const form = new FormData()
    form.append('logo', file)
    return fetchApi<{ logoUrl: string }>(`/api/provider-portal/logo?provider_id=${providerId}`, {
      method: 'POST',
      body: form,
    })
  },

  terms: (providerId: string) =>
    fetchApi<ProviderPortalTerm[]>(`/api/provider-portal/terms?provider_id=${providerId}`),

  yearGroups: (providerId: string) =>
    fetchApi<ProviderPortalYearGroup[]>(`/api/provider-portal/year-groups?provider_id=${providerId}`),

  operators: (providerId: string) =>
    fetchApi<ProviderPortalOperator[]>(`/api/provider-portal/operators?provider_id=${providerId}`),
  createOperator: (providerId: string, name: string) =>
    fetchApi<ProviderPortalOperator>(`/api/provider-portal/operators?provider_id=${providerId}`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  uploadOperatorLogo: (providerId: string, operatorId: string, file: File) => {
    const form = new FormData()
    form.append('logo', file)
    return fetchApi<{ logoUrl: string }>(
      `/api/provider-portal/operators/${operatorId}/logo?provider_id=${providerId}`,
      { method: 'POST', body: form },
    )
  },

  activities: (providerId: string) =>
    fetchApi<ProviderPortalActivity[]>(`/api/provider-portal/activities?provider_id=${providerId}`),
  createActivity: (providerId: string, data: Record<string, unknown>) =>
    fetchApi<ProviderPortalActivity>(`/api/provider-portal/activities?provider_id=${providerId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateActivity: (providerId: string, id: string, data: Record<string, unknown>) =>
    fetchApi<ProviderPortalActivity>(`/api/provider-portal/activities/${id}?provider_id=${providerId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteActivity: (providerId: string, id: string) =>
    fetchApi<{ message: string }>(`/api/provider-portal/activities/${id}?provider_id=${providerId}`, {
      method: 'DELETE',
    }),

  menus: (providerId: string) =>
    fetchApi<ProviderPortalMenu[]>(`/api/provider-portal/menus?provider_id=${providerId}`),
  menu: (providerId: string, id: string) =>
    fetchApi<ProviderPortalMenu>(`/api/provider-portal/menus/${id}?provider_id=${providerId}`),
  createMenu: (
    providerId: string,
    data: { schoolId: string; weekOf: string; title?: string | null; items?: ProviderPortalMenuItem[] },
  ) =>
    fetchApi<ProviderPortalMenu>(`/api/provider-portal/menus?provider_id=${providerId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateMenu: (
    providerId: string,
    id: string,
    data: { title?: string | null; isPublished?: boolean; items?: ProviderPortalMenuItem[] },
  ) =>
    fetchApi<ProviderPortalMenu>(`/api/provider-portal/menus/${id}?provider_id=${providerId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteMenu: (providerId: string, id: string) =>
    fetchApi<{ message: string }>(`/api/provider-portal/menus/${id}?provider_id=${providerId}`, {
      method: 'DELETE',
    }),
}

// ─── Admin Notices (parent-facing) ───────────────────────────────────────────
// Messages from a school department — clinic, accounts — kept out of the feed
// and filed in their own section. The email that announces one deliberately
// carries no content, so this is the only place to actually read it.
export interface AdminNotice {
  id: string
  title: string
  content: string
  /** Shown in place of the sender's name, e.g. "School Clinic". */
  department: string | null
  isUrgent: boolean
  createdAt: string
  /** Arrived since the parent last opened the section. */
  isNew: boolean
  attachments: Array<{ id: string; fileName: string; fileUrl: string; fileType: string; fileSize: number }>
}
export interface AdminNoticesResponse { lastSeenAt: string | null; notices: AdminNotice[] }

export const adminNotices = {
  list: () => fetchApi<AdminNoticesResponse>('/api/messages/notices'),
  unseenCount: () => fetchApi<{ count: number }>('/api/messages/notices/unseen-count'),
  /** Stamped when the section is opened — this is what clears the homepage bar. */
  markSeen: () => fetchApi<{ message: string }>('/api/messages/notices/seen', { method: 'POST' }),
}

// ─── Transport (parent-facing) ───────────────────────────────────────────────
// The only transport read in Connect, and it takes no arguments: it returns the
// signed-in guardian's own children and nothing else. See docs/adr/0001.
/** The office's mark for one bus today: the two times, never a sentence. The
 *  app does the wording (AM arrives at school, PM/FRI_PM leaves it) and the
 *  translation, which is why Desk sends neither. */
export interface TransportRunInfo {
  /** ISO instant the bus was actually marked. */
  markedAt: string
  /** Expected local wall clock ("15:40"), or null — recording one is optional
   *  in Desk. With none there is no lateness to state; never assume on time. */
  dueAt: string | null
}
export interface TransportLegInfo {
  /** FRI_PM is the consolidated Friday afternoon service — a distinct run, not
   *  a re-timed PM. The server has emitted it since the Friday-bus work; this
   *  type did not say so, while the page it feeds already handled it. */
  leg: 'AM' | 'PM' | 'FRI_PM'
  routeName: string
  routeCode: string | null
  /** Null when the school has suppressed it — a separated family where the
   *  address would otherwise be disclosed to the other parent. */
  stopName: string | null
  stopNameHidden: boolean
  timeLocal: string
  /** Null when the bus has not been marked today, or the mark was withdrawn. */
  run?: TransportRunInfo | null
}
export interface TransportChild {
  studentId: string
  studentName: string
  legs: TransportLegInfo[]
}
export interface TransportResponse { children: TransportChild[] }

export const transport = {
  mine: () => fetchApi<TransportResponse>('/api/transport/mine'),
}

// ─── Paid provider-run clubs (parent-facing) ─────────────────────────────────
export interface ClubStudent { id: string; name: string; className: string | null; yearGroupId: string | null }
export interface ClubActivity {
  id: string
  name: string
  description: string | null
  /** The company running the club — the brand parents recognise. Falls back to
   *  the booking partner when the club has no separate operator. */
  operatorName: string | null
  operatorLogoUrl: string | null
  /** The partner who organises the booking, when that is a different company
   *  from the one running the club. Null when they are the same. */
  bookedThrough: string | null
  providerName: string | null
  dayOfWeek: number
  timeSlot: string
  /** Clock times, the club's own or its term's default. Null when the term
   * has no default set for the slot and the club sets none either. */
  startTime: string | null
  endTime: string | null
  /** Empty = open to every year group. */
  eligibleYearGroupIds: string[]
  /** Names for the "Year 3, Year 4 only" label. */
  eligibleYearGroupNames: string[]
  /** This parent's children who may be booked into it. */
  eligibleStudentIds: string[]
  location: string | null
  cost: number | null
  costDescription: string | null
  maxCapacity: number | null
  spotsBooked: number
  spotsLeft: number | null
}
export interface ClubBooking {
  id: string
  activityId: string
  activityName: string
  studentId: string
  paymentStatus: string
  paymentUrl: string | null
  cost: number | null
  costDescription: string | null
  cancelled: boolean
  createdAt: string
}
export interface ClubsResponse { students: ClubStudent[]; clubs: ClubActivity[]; bookings: ClubBooking[] }

export const clubs = {
  list: () => fetchApi<ClubsResponse>('/api/clubs'),
  book: (activityId: string, studentId: string) =>
    fetchApi<ClubBooking>(`/api/clubs/${activityId}/book`, { method: 'POST', body: JSON.stringify({ studentId }) }),
  cancelBooking: (id: string) => fetchApi<{ message: string }>(`/api/clubs/bookings/${id}`, { method: 'DELETE' }),
}

// Timetable — the "Today your child has Swimming/Library" helper, sourced from
// Wasil Hub. Each item is a reminder-worthy block (Swimming/PE → kit, Library →
// books); ordinary lessons are omitted. A child whose class has no Hub timetable
// (or no Hub link) comes back with `items: []` — fall back to schedule.list().
export interface TimetableReminderItem {
  /** Subject name as Hub named it, e.g. "Swimming". */
  subject: string
  /** True for specialist subjects (Swimming, PE). */
  specialist: boolean
  /** A single emoji for the item, e.g. "🩱". */
  emoji: string
  /** Short parent-facing nudge, e.g. "Bring swimming kit". */
  reminder: string
}
export interface TimetableTodayChild {
  studentId: string
  name: string
  className: string
  items: TimetableReminderItem[]
}

// Admin read-only "what Hub has allocated" grid — reminder-worthy specialist
// subjects per class per weekday for the current week. `hubAvailable:false`
// (or a class with empty allocations) means fall back to the manual grid.
export interface TimetableGridSubject {
  subject: string
  emoji: string
  specialist: boolean
  /** Cancelled this week by a Connect override (shown struck through). */
  cancelled?: boolean
  /** Added this week by a Connect override (not from Hub). */
  added?: boolean
}
export interface TimetableGridClass {
  classId: string
  className: string
  /** weekday (1=Mon … 5=Fri) → subjects allocated that day. */
  allocations: Record<number, TimetableGridSubject[]>
}
export interface TimetableGrid {
  weekOf: string
  hubAvailable: boolean
  classes: TimetableGridClass[]
}

// A Connect-owned this-week override on the Hub timetable. The UI composes the
// primitives: cancel = one CANCELLED row; move = a CANCELLED on the source date
// + an ADDED on the target date (two rows); ad-hoc add = one ADDED row.
export interface TimetableOverride {
  id: string
  classId: string
  /** The specific day, YYYY-MM-DD. */
  date: string
  /** Display subject, e.g. "Swimming". */
  subject: string
  /** Normalised case-insensitive match key (server-derived). */
  subjectKey: string
  /** Optional emoji override; falls back to the reminder map / a default. */
  emoji: string | null
  action: 'CANCELLED' | 'ADDED'
  note: string | null
  createdByUserId: string | null
  createdAt: string
  updatedAt: string
}

export const timetable = {
  today: () => fetchApi<TimetableTodayChild[]>('/api/timetable/today'),
  grid: () => fetchApi<TimetableGrid>('/api/timetable/grid'),
  // Parent-app weekly child timetable (Mon–Fri) for one of the parent's own
  // children, sourced live from Hub. `weekOf` (any day in the target week)
  // defaults to the current week in the school timezone.
  childWeek: (studentId: string, weekOf?: string) =>
    fetchApi<ChildTimetableWeek>(
      `/api/timetable/child/${encodeURIComponent(studentId)}/week${
        weekOf ? `?weekOf=${encodeURIComponent(weekOf)}` : ''
      }`,
    ),
  // Admin-only this-week overrides (cancel / move / ad-hoc add).
  overrides: {
    list: (from: string, to: string) =>
      fetchApi<TimetableOverride[]>(
        `/api/timetable/overrides?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    create: (data: {
      classId: string
      date: string
      subject: string
      action: 'CANCELLED' | 'ADDED'
      emoji?: string
      note?: string
    }) =>
      fetchApi<TimetableOverride>('/api/timetable/overrides', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    remove: (id: string) =>
      fetchApi<{ message: string }>(`/api/timetable/overrides/${id}`, {
        method: 'DELETE',
      }),
  },
}

// ─── Wasil Hub roster sync (admin) ───────────────────────────────────────────
export interface HubSyncSummary {
  yearGroups: number
  classes: number
  pupils: number
  /** Pupils who have left, and how we found out. `stated` is Hub's own word
   *  (enrolmentStatus LEFT/ARCHIVED, visible only on a school-wide fetch);
   *  `vanished` is the remaining inference — gone from Hub's roster entirely —
   *  which refuses to run rather than take more than half the register, naming
   *  why in `sweepRefused`. `unplaced` counts pupils on roll whose Hub class
   *  Connect cannot resolve: in Hub's roster, not in Connect's. */
  leavers?: {
    marked: number
    returned: number
    stated?: number
    vanished?: number
    sweepRefused?: string
    unplaced?: number
  }
  staff: { created: number; updated: number; left?: number; returned?: number }
  /** Staff accounts holding a Hub id Hub's roster no longer returns. Hub never
   *  announces a retired or re-issued login, so nothing else in either product
   *  mentions these. `unmarked` is the actionable count — still offered in
   *  every picker. Reported only; the sync acts on none of it. */
  staffOrphans?: {
    total: number
    unmarked: number
    accounts: Array<{ name: string; email: string; lastLoginAt: string | null }>
    refused?: string
  }
  guardians: { fetched: number; created: number; linked: number; skippedNoEmail: number }
  parentLinks: { created: number; skippedNoPupil: number }
  teacherAssignments: { created: number; removed: number; unresolved: number }
  /** ILSA roster + pupil links (ADR 0006). Absent when the sync was skipped or
   *  threw. `fetched` is how many Hub returned: because listIlsas 404-tolerates,
   *  a Hub endpoint that isn't deployed reads here as zero, exactly like a
   *  school with no ILSAs — so the count is what tells those apart. */
  ilsas?: {
    /** Set when the reconcile threw — a failure and an empty roster must not
     *  render the same way. */
    failed?: true
    error?: string
    fetched: number
    created: number
    linked: number
    skippedNoEmail: number
    skippedNoPupil: number
    /** Hub sent no pupil id — malformed, not pending. */
    skippedNoPupilId: number
    /** Their Connect account exists under another role, which is left alone —
     *  so they cannot act as an ILSA. Reported because counting them as
     *  `linked` would read as success. */
    /** Who Hub actually sent. An ILSA absent from here appears in no other
     *  counter, because none of them see anyone who never reached the loop. */
    fetchedEmails?: string[]
    /** The Hub user id recorded for each — the only thing that shows Connect and
     *  the partner caller disagreeing about who someone is. */
    fetchedHubUserIds?: Array<{ email: string; hubUserId: string | null }>
    /** Provisioned but still unable to message, checked after the fact with the
     *  same rule the partner routes use. The only line here that reports an
     *  outcome rather than a step. */
    unresolvable?: Array<{ email: string; hubUserId: string; why: string }>
    verified?: number
    /** Resolving, but to the wrong child — worse than a refusal, and invisible
     *  to any check that only asks whether resolution succeeds. */
    wrongPupil?: Array<{ email: string; hubLinked: string; resolvedTo: string }>
    withoutHubUserIdEmails?: string[]
    roleConflict: number
    /** Who those conflicts are and which role each is under — the role is what
     *  decides whether this is a real person with another job at the school or
     *  an artefact to correct. */
    roleConflicts?: Array<{ email: string; role: string }>
    /** Accounts holding a different hubUserId from the one Hub sends. The claim
     *  is refused (correctly) — but they cannot be resolved, so the sync
     *  reporting them as linked was reporting a dead end as a success. */
    idMismatch?: Array<{ email: string; held: string; expected: string }>
    /** Mismatches repaired automatically because the held value was provably
     *  this ILSA's Hub record id — an artefact of an older bug here. */
    repairedLegacyId?: Array<{ email: string; was: string }>
    /** Provisioned, but Hub has no hubUserId for them yet (null until first
     *  sign-in), so they cannot be resolved as a messaging actor until a later
     *  sync picks it up. */
    withoutHubUserId: number
    linksActive: number
    linksDeactivated: number
  } | null
}
export interface HubSyncStatus {
  lastSyncedAt: string | null
}

export const hub = {
  // Trigger a roster sync; returns the summary plus the resulting last-synced
  // timestamp (ISO string, or null if the sync didn't persist one).
  sync: () =>
    fetchApi<{ summary: HubSyncSummary; lastSyncedAt: string | null }>('/api/admin/hub-sync', {
      method: 'POST',
    }),
  syncStatus: () => fetchApi<HubSyncStatus>('/api/admin/hub-sync/status'),
}

export default {
  auth,
  hub,
  contactChanges,
  suggestions,
  messages,
  forms,
  providers,
  providerPortalAdmin,
  dashboard,
  clubs,
  transport,
  adminNotices,
  timetable,
  events,
  schedule,
  termDates,
  weeklyMessage,
  knowledge,
  pulse,
  users,
  classes,
  yearGroups,
  policies,
  files,
  staff,
  schools,
  auditLogs,
  notifications,
  deviceTokens,
  parentInvitations,
  students,
  links,
  groups,
  eca,
  consultations,
  analytics,
  testAccounts,
  emergencyAlerts,
  schoolServices,
  inbox,
  search,
  cafeteria,
  attendance,
  schoolSettings,
  thisWeek,
  inclusion,
}
