// User & Auth types
export type Role = 'PARENT' | 'STAFF' | 'ADMIN' | 'SUPER_ADMIN'

export interface User {
  id: string
  email: string
  name: string
  role: Role
  schoolId: string
  avatarUrl?: string
  preferredLanguage?: string
  twoFactorEnabled?: boolean
  twoFactorRequired?: boolean
  children?: Child[]
  studentLinks?: ParentStudentLinkInfo[]
  school?: School
}

// Language types
export interface SupportedLanguage {
  code: string
  name: string
}

export interface Child {
  id: string
  name: string
  classId: string
  className: string
  teacherName?: string | null
}

// School types
export interface School {
  id: string
  name: string
  shortName: string
  city: string
  academicYear: string
  brandColor: string
  accentColor: string
  tagline?: string
  logoUrl?: string
  logoIconUrl?: string
  paymentUrl?: string
  principalName?: string
  principalTitle?: string
  archived?: boolean
}

export interface SchoolWithCount extends School {
  _count?: { users: number; students?: number; classes?: number; messages?: number }
  parentCount?: number
  staffCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface SchoolStats {
  parentCount: number
  staffCount: number
  adminCount: number
  studentCount: number
  classCount: number
  messageCount: number
  formCount: number
  ecaTermCount: number
  activeAllocations: number
  latestActivity: string | null
  recentAuditLogs: Array<{
    id: string
    userName: string
    action: string
    resourceType: string
    resourceId: string
    metadata: Record<string, unknown> | null
    createdAt: string
  }>
}

export interface SystemStats {
  totalSchools: number
  totalUsers: number
  totalParents: number
  totalStudents: number
  totalMessages: number
  totalForms: number
  messagesThisMonth: number
  schoolsThisMonth: number
  mostActiveSchools: Array<{
    schoolId: string
    name: string
    messageCount: number
  }>
}

export interface SchoolUser {
  id: string
  email: string
  name: string
  role: Role
  avatarUrl?: string
  createdAt?: string
  updatedAt?: string
}

export interface CreateSchoolData {
  name: string
  shortName?: string
  city?: string
  academicYear?: string
  brandColor?: string
  accentColor?: string
  tagline?: string
  logoUrl?: string
  logoIconUrl?: string
  paymentUrl?: string
}

export interface CreateAdminData {
  email: string
  name: string
  role: 'ADMIN' | 'STAFF'
}

export interface CreateAdminResponse extends SchoolUser {
  tempPassword: string
  note: string
}

// Year Group types
export interface YearGroup {
  id: string
  name: string
  order: number
  schoolId: string
  classCount?: number
  /** True when this row was ingested from Hub (hubYearGroupId set). Admin only. */
  fromHub?: boolean
}

// Class types
export interface Class {
  id: string
  name: string
  colorBg: string
  colorText: string
  schoolId: string
  yearGroupId?: string
  yearGroup?: { id: string; name: string; order: number } | null
}

// Message types
export interface ActionRequired {
  type: 'consent' | 'payment' | 'rsvp'
  label: string
  dueDate: string
  amount?: string
}

export interface MessageAttachment {
  id: string
  messageId: string
  fileName: string
  fileUrl: string
  fileType: string
  fileSize: number
  createdAt: string
}

/** A "What's new" entry, as the parent app is sent it (in the parent's language). */
export interface ParentRelease {
  id: string
  date: string
  title: string
  blurb: string
  icon: 'pin' | 'eye-off' | 'sparkles'
  href?: string
  cta?: string
}

export interface Message {
  id: string
  title: string
  content: string
  targetClass: string
  classId?: string
  yearGroupId?: string
  groupId?: string
  schoolId: string
  senderId: string
  senderName: string
  actionType?: string
  actionLabel?: string
  actionDueDate?: string
  actionAmount?: string
  isPinned?: boolean
  isUrgent?: boolean
  /** Opt-in: only these posts show parents an Acknowledge button. */
  requiresAcknowledgment?: boolean
  scheduledAt?: string
  isScheduled?: boolean
  expiresAt?: string
  /** Admin list only: past its end date, so parents no longer see it. */
  isExpired?: boolean
  /** Admin list only: taken down in a tidy-up. Hidden from parents, kept. */
  archivedAt?: string | null
  formId?: string
  form?: Form & { userResponse?: FormResponseData | null; responseCount?: number; managedBy?: string | null }
  attachments?: MessageAttachment[]
  acknowledged?: boolean
  acknowledgmentCount?: number
  /** This parent has had the post on screen (parent reads only). */
  seen?: boolean
  /** This parent hid it from their own feed (parent reads only). */
  hidden?: boolean
  /** This parent may hide it: it asks nothing more of them (parent reads only). */
  canHide?: boolean
  createdAt: string
}

/** Who has seen a post. Counted in children: a child is reached once any
 *  linked parent has seen it. "Seen" = on screen, or acknowledged. */
export interface PostReachParent {
  id: string
  name: string
  seenAt: string | null
  acknowledgedAt: string | null
}

export interface PostReach {
  scheduled: boolean
  audienceKnown: boolean
  children: { total: number; seen: number; noParentOnConnect: number }
  parents: { total: number; seen: number }
  rows: Array<{ studentId: string; name: string; className: string; seen: boolean; parents: PostReachParent[] }>
  otherViewers: PostReachParent[]
  trackingSince: string | null
}

export interface MessageAcknowledgment {
  id: string
  messageId: string
  userId: string
  createdAt: string
}

// Form types
// 'checkbox' is ONE box, answered with a boolean. 'checkboxes' is a group,
// answered with an array of the chosen option labels. Different answer shapes,
// so they are different types rather than one type with a flag.
export type FormFieldType = 'text' | 'textarea' | 'checkbox' | 'checkboxes' | 'select' | 'number' | 'date' | 'signature' | 'pupil_choice'

export interface FormFieldCondition {
  fieldId: string    // which field to check
  operator: 'equals' | 'not_equals' | 'is_checked' | 'is_not_checked'
  value?: string     // for equals/not_equals
}

export interface FormField {
  id: string
  type: FormFieldType
  label: string
  placeholder?: string
  required: boolean
  removable: boolean
  options?: string[]
  validation?: { min?: number; max?: number }
  page?: number                  // page number (0-indexed), undefined = page 0
  condition?: FormFieldCondition // show only when condition is met
  partnerType?: string           // the publishing app's own type, on a partner form
  labelAr?: string               // the author's Arabic label, for a parent reading in Arabic
  optionsAr?: string[]           // Arabic for `options`, by position; the answer stays the English option
  /** A pupil choice (C14), as a parent receives it: the pupils to choose from,
   *  labelled "Jade W.". The answer is `value`, a Hub pupil id. */
  pupilOptions?: Array<{ value: string; label: string }>
}

export type FormType = 'permission-consent' | 'trip-consent' | 'payment-request' | 'medical-info' | 'general-info' | 'quick-poll'
export type FormStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED'

export interface Form {
  id: string
  title: string
  description?: string
  type: FormType
  status: FormStatus
  fields: FormField[]
  targetClass: string
  classIds: string[]
  yearGroupIds: string[]
  schoolId: string
  expiresAt?: string
  createdAt: string
  updatedAt: string
  userResponse?: FormResponseData | null
  /** Answered once per CHILD (a trip consent form). `children` lists the
   *  parent's children it asks about, each with its answer so far, given by
   *  either guardian. `userResponse` is set only once every child has one. */
  perChild?: boolean
  children?: FormChildState[]
  /** On a per-child consent form, the id of the yes/no question that is the
   *  consent. One guardian's Yes stands, and each parent may change their own
   *  answer before the deadline. Null or absent on every other form. */
  consentField?: string | null
}

export interface FormChildState {
  studentId: string
  name: string
  /** The child's Hub pupil id, so a pupil choice can leave the child out. */
  hubPupilId?: string | null
  response: {
    id: string
    answers: Record<string, unknown>
    answeredBy: string
    createdAt: string
    updatedAt: string
  } | null
  /** This parent's own answer, on a consent form only. Never the other
   *  guardian's. */
  yourAnswer?: {
    answers: Record<string, unknown>
    updatedAt: string
  } | null
}

export interface FormResponseData {
  id: string
  formId: string
  userId: string
  studentId?: string | null
  answers: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface FormListResponse {
  forms: Form[]
}

export interface FormWithResponses extends Form {
  responses: Array<{
    id: string
    answers: Record<string, unknown>
    userName: string
    userEmail: string
    createdAt: string
  }>
  responseCount: number
  /** Names of the pupils chosen in a pupil choice (C14), keyed by Hub pupil id. */
  pupilNames?: Record<string, string>
}

export interface FormFieldStat {
  label: string
  type: string
  // checkbox
  checkedCount?: number
  uncheckedCount?: number
  // select
  optionCounts?: Record<string, number>
  // number
  average?: number
  min?: number
  max?: number
  // text / textarea / date / signature
  filledCount?: number
  emptyCount?: number
}

export interface FormAnalytics {
  totalResponses: number
  totalTargeted: number
  completionRate: number
  fieldStats: Record<string, FormFieldStat>
}

// Event types
// One targeted class or year-group for a multi-target event. Zero targets +
// targetClass 'Whole School' means whole-school.
export interface EventTarget {
  classId?: string | null
  yearGroupId?: string | null
}

export interface Event {
  id: string
  title: string
  description?: string
  date: string
  time?: string
  location?: string
  targetClass: string
  classId?: string
  yearGroupId?: string
  groupId?: string
  // Multi-target visibility (classes / year-groups this event is shown to).
  targets?: EventTarget[]
  // Wasil Hub calendar link. When set, the event is mirrored read-only from Hub
  // and must be edited in Hub, not Connect. `source` is the convenience flag.
  hubCalendarEventId?: string | null
  /** Set when this event's date, time or location moved recently and the
   *  change is still worth surfacing. Null once it has aged out — an event that
   *  moved last term is just an event. */
  changedAt?: string | null
  previousDate?: string | null
  previousTime?: string | null
  previousLocation?: string | null
  // Teacher event proposals (Phase B). A proposal (proposalStatus set) is visible
  // only to staff, never to parents, until Hub approves it — then it syncs back,
  // proposalStatus clears to null and source becomes 'hub'. On rejection Hub's
  // webhook sets proposalStatus 'REJECTED' + proposalReviewNote (the reason).
  proposalStatus?: 'PENDING' | 'REJECTED' | null
  proposalReviewNote?: string | null
  hubProposalId?: string | null
  submittedByUserId?: string | null
  // Present only on proposal-list responses: 'ON_CALENDAR' once approved+synced,
  // else the raw proposalStatus ('PENDING' | 'REJECTED').
  state?: 'PENDING' | 'REJECTED' | 'ON_CALENDAR' | null
  source?: 'hub' | 'connect' | 'proposal'
  schoolId: string
  requiresRsvp: boolean
  parentEventId?: string | null
  recurrenceType?: string | null
  recurringCount?: number
  googleCalendarUrl?: string
  createdAt: string
  userRsvp?: EventRsvpStatus
}

export type EventRsvpStatus = 'attending' | 'not_attending' | 'maybe'

export interface EventRsvp {
  id: string
  eventId: string
  userId: string
  status: EventRsvpStatus
  createdAt: string
}

// Term Date types
export type TermDateType = 'term-start' | 'term-end' | 'half-term' | 'public-holiday' | 'induction'

export interface TermDate {
  id: string
  term: number
  termName: string
  label: string
  sublabel?: string
  date: string
  endDate?: string
  type: TermDateType
  color: string
  academicYear?: string | null
  schoolId: string
  /** True when this row was mirrored from a Wasil Hub academic term — read-only
   * in Connect (edit/delete in Hub). Manual rows are undefined/false. */
  fromHub?: boolean
}

// Schedule types
export interface ScheduleItem {
  id: string
  targetClass: string
  classId?: string
  yearGroupId?: string
  schoolId: string
  isRecurring: boolean
  dayOfWeek?: number
  active: boolean
  date?: string
  type: string
  label: string
  description?: string
  icon?: string
  createdAt: string
}

// Per-school, admin-editable reminder wording for Hub-timetabled subjects.
// Matched case-insensitively by subject name against Hub's "today" blocks.
export interface SubjectReminder {
  id: string
  subject: string
  emoji: string
  reminder: string
  active: boolean
  createdAt: string
  updatedAt: string
}

// Weekly Message types
export interface WeeklyMessage {
  id: string
  title: string
  content: string
  weekOf: string
  isCurrent: boolean
  imageUrl?: string | null
  scheduledAt?: string | null
  schoolId: string
  heartCount: number
  hasHearted?: boolean
  createdAt: string
  /** When parents could first SEE it — not when it was written. An update
   *  typed on Thursday and scheduled for Monday is new on Monday. Resolved
   *  server-side so the app has one answer to compare against. */
  publishedAt?: string
  /** The school chose to email this one as well as notify. Admin payload. */
  emailToParents?: boolean
}

export interface WeeklyMessageHeart {
  id: string
  messageId: string
  userId: string
  createdAt: string
}

// Knowledge Base types
export interface KnowledgeCategory {
  id: string
  name: string
  icon: string
  color: string
  order: number
  schoolId: string
  articles: KnowledgeArticle[]
}

export interface KnowledgeArticle {
  id: string
  title: string
  content: string
  categoryId: string
  updatedAt: string
  createdAt: string
}

// Pulse Survey types
export type PulseSurveyStatus = 'DRAFT' | 'OPEN' | 'CLOSED'

/** A ready-made survey. Applying one fills the create form; the survey it
 *  produces is ordinary and carries no link back to the template. */
export interface PulseTemplate {
  key: string
  name: string
  blurb: string
  coreQuestionKeys: string[]
  customQuestions: Array<{ text: string; type: 'LIKERT_5' | 'TEXT_OPTIONAL' }>
  additionalQuestionKey?: string
  /** GROUP and YEAR_GROUPS carry no id — the template knows the SHAPE of the
   *  audience, never which group, so the form asks rather than guessing. */
  audienceType: 'SCHOOL' | 'GROUP' | 'YEAR_GROUPS'
}

export interface PulseCustomQuestion {
  id: string
  text: string
  type: 'LIKERT_5' | 'TEXT_OPTIONAL'
}

export interface PulseSurvey {
  id: string
  halfTermName: string
  status: PulseSurveyStatus
  opensAt: string
  closesAt: string
  schoolId: string
  additionalQuestionKey?: string | null
  customQuestions?: PulseCustomQuestion[] | null
  questions: PulseQuestion[]
  userResponse?: PulseResponse
  responseCount?: number
  /** Which of the seven core questions this survey asks, by stable key.
   *  Absent on a survey created before the selection existed — read as all. */
  coreQuestionKeys?: string[]
  /** Who it goes to, and therefore what the response rate is measured
   *  against. SCHOOL is the old behaviour and the default. */
  audienceType?: 'SCHOOL' | 'GROUP' | 'YEAR_GROUPS'
  audienceGroupId?: string | null
  audienceYearGroupIds?: string[]
}

export interface PulseComparison {
  id: string
  halfTermName: string
  responseCount: number
  coreAverages: Record<string, number | null>
}

export interface PulseQuestion {
  id: string
  stableKey: string
  text: string
  type: 'LIKERT_5' | 'TEXT_OPTIONAL'
  order: number
}

export interface PulseResponse {
  id: string
  pulseId: string
  userId: string
  answers: Record<string, number | string>
  createdAt: string
}

export interface PulseOptionalQuestion {
  key: string
  text: string
  type: 'LIKERT_5' | 'TEXT_OPTIONAL'
}

export interface PulseQuestionStat {
  question: string
  type: 'LIKERT_5' | 'TEXT_OPTIONAL'
  average?: number
  distribution?: { 1: number; 2: number; 3: number; 4: number; 5: number }
  responses?: string[]
}

export interface PulseAnalytics {
  responseCount: number
  totalParents: number
  responseRate: number
  questionStats: Record<string, PulseQuestionStat>
}

// Audit Log types
export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE'

export type AuditResourceType =
  | 'MESSAGE' | 'SURVEY' | 'EVENT' | 'WEEKLY_MESSAGE' | 'TERM_DATE'
  | 'PULSE_SURVEY' | 'YEAR_GROUP' | 'CLASS' | 'STAFF' | 'STUDENT' | 'POLICY'
  | 'FILE' | 'FOLDER' | 'SCHEDULE_ITEM' | 'KNOWLEDGE_CATEGORY'
  | 'KNOWLEDGE_ARTICLE' | 'SCHOOL' | 'FORM' | 'PARENT_INVITATION'
  | 'GROUP' | 'GROUP_CATEGORY' | 'ECA_TERM' | 'ECA_ACTIVITY' | 'ECA_ALLOCATION'

export interface AuditLogChange {
  from: unknown
  to: unknown
}

export interface AuditLog {
  id: string
  userId: string
  userName: string
  action: AuditAction
  resourceType: AuditResourceType
  resourceId: string
  metadata: Record<string, unknown> | null
  changes: Record<string, AuditLogChange> | null
  ipAddress: string | null
  createdAt: string
}

export interface AuditLogListResponse {
  logs: AuditLog[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

// Parent Invitation types
export type InvitationStatus = 'PENDING' | 'REDEEMED' | 'EXPIRED' | 'REVOKED'

export interface ChildInvitationLink {
  childName: string
  className: string
  classId: string
}

export interface StudentInvitationLink {
  studentId: string
  studentName: string
  className: string
}

export interface ParentInvitation {
  id: string
  accessCode: string
  magicToken?: string
  parentEmail?: string
  parentName?: string
  children: ChildInvitationLink[]
  students?: StudentInvitationLink[]
  status: InvitationStatus
  expiresAt?: string
  redeemedAt?: string
  redeemedByUser?: {
    id: string
    name: string
    email: string
  }
  createdBy?: {
    id: string
    name: string
  }
  createdAt: string
  schoolName?: string
  qrCodeUrl?: string
  registrationUrl?: string
  magicLinkUrl?: string
}

export interface ParentInvitationListResponse {
  invitations: ParentInvitation[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface InvitationValidationResponse {
  valid: boolean
  invitationId: string
  school: {
    id: string
    name: string
    logoUrl?: string
    brandColor?: string
  }
  children: Array<{
    childName: string
    className: string
  }>
  students?: Array<{
    studentId: string
    studentName: string
    className: string
  }>
  parentName?: string
  parentEmail?: string
}

export interface InvitationRedeemResponse {
  success: boolean
  school: {
    id: string
    name: string
  }
  children: Array<{
    childName: string
    className: string
  }>
  students?: Array<{
    studentId: string
    studentName: string
    className: string
  }>
}

export interface BulkInvitationResult {
  created: number
  skipped: number
  invitations: Array<{
    parentEmail: string
    accessCode: string
    childCount: number
  }>
  errors?: string[]
}

// Notification types
export type DeviceTokenPlatform = 'ios' | 'android' | 'web'

export interface Notification {
  id: string
  type: string
  title: string
  body: string
  resourceType?: string | null
  resourceId?: string | null
  data?: Record<string, unknown> | null
  read: boolean
  createdAt: string
}

export interface NotificationListResponse {
  notifications: Notification[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

// Class color mapping
export interface ClassColors {
  [className: string]: {
    bg: string
    text: string
  }
}

// Student types
export interface Student {
  id: string
  firstName: string
  lastName: string
  fullName: string
  externalId?: string
  photoUrl?: string | null
  allergies?: string[]
  medicalNotes?: string | null
  classId: string
  className: string
  parentCount: number
  /** True when this row was ingested from Hub (hubPupilId set). Admin only. */
  fromHub?: boolean
}

export interface StudentReport {
  id: string
  studentId: string
  studentName: string
  className: string
  fileName: string
  fileUrl: string
  fileSize: number
  reportType: string
  reportPeriod?: string | null
  academicYear?: string | null
  /** Set on a report delivered by another Wasil app; shown in place of the period. */
  title?: string | null
  /** Admin views only: the app that delivered it ("little-things"), null for an upload. */
  sourceApp?: string | null
  /** Admin views only: set while the report is hidden from parents until this time. */
  scheduledFor?: string | null
  createdAt: string
  /** Parent view: when it became visible (publishAt, else createdAt). */
  releasedAt?: string
}

export interface StudentSearchResult {
  id: string
  fullName: string
  className: string
  hasParent: boolean
}

export interface ParentStudentLinkInfo {
  studentId: string
  studentName: string
  className: string
  teacherName?: string | null
}

// Parent-app weekly child timetable — Mon–Fri of a week for one child, sourced
// live (read-only) from Wasil Hub. `hubAvailable:false` (empty `days`) means the
// school hasn't published a timetable / isn't Hub-linked yet.
export interface ChildTimetableBlock {
  /** Stable per-block id (React key). */
  id: string
  /** Start time, HH:MM. */
  start: string
  /** End time, HH:MM. */
  end: string
  /** Block label, e.g. "Arabic A&B" (also shown for non-lesson blocks). */
  label: string
  /** Lesson subject + optional Hub colour; null for arrival/registration/break. */
  subject: { name: string; color: string | null } | null
  /** The block's teacher, when present. */
  teacher: { firstName: string; lastName: string } | null
  /** Room, when assigned. */
  room: string | null
  /** True for specialist blocks (Swimming, PE). */
  specialist: boolean
  /** Hub's block type, e.g. "LESSON" | "SPECIALIST" | "REGISTRATION". */
  blockType: string
  /** The eligibility STREAM this lesson belongs to when the school tags
   * restricted subjects in Hub ("ISLAMIC", "ARABIC_A", …); null = the whole
   * class. The week is already resolved to this child, so it's for display
   * (an icon, a label), never for filtering. */
  audience?: string | null
}
export interface ChildTimetableDay {
  /** 1=Mon … 5=Fri. */
  weekday: number
  /** The day, YYYY-MM-DD. */
  date: string
  blocks: ChildTimetableBlock[]
}
export interface ChildTimetableWeek {
  studentId: string
  studentName: string
  className: string
  /** Monday of the week shown, YYYY-MM-DD (school timezone). */
  weekOf: string
  /** True when at least one weekday was answered by Hub. */
  hubAvailable: boolean
  days: ChildTimetableDay[]
  /** True when the viewed week falls entirely outside every teaching period
   * (holiday / half-term break). Best-effort: false if the calendar structure
   * couldn't be read. */
  outOfTerm: boolean
  /** When lessons next resume (YYYY-MM-DD), or null. Only meaningful when
   * `outOfTerm` is true. */
  resumeDate: string | null
  /** True when the week was resolved to THIS child's eligibility — i.e. the
   * school streams a subject (Islamic, Arabic A) and we know the child's flags,
   * so each slot already shows the one lesson they take. False means the week is
   * unstreamed (or the flags couldn't be read), and a slot may still show the
   * shared lesson for the whole class. */
  streamResolved: boolean
}

export interface StudentListResponse {
  students: Student[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface BulkStudentResult {
  created: number
  skipped: number
  errors?: string[]
  students: Array<{ id: string; firstName: string; lastName: string; className: string }>
}

// External Link types
export interface LinkCategory {
  id: string
  name: string
  order: number
  links?: ExternalLink[]
  createdAt?: string
}

export interface ExternalLink {
  id: string
  title: string
  description?: string | null
  url: string
  icon?: string | null
  imageUrl?: string | null
  order: number
  active?: boolean
  categoryId?: string | null
  createdAt?: string
}

export interface LinksResponse {
  categories: Array<LinkCategory & { links: ExternalLink[] }>
  uncategorized: ExternalLink[]
}

export interface LinksAllResponse {
  categories: LinkCategory[]
  links: ExternalLink[]
}

// Group/Team types
export interface GroupCategory {
  id: string
  name: string
  icon?: string | null
  color?: string | null
  order: number
  groupCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface Group {
  id: string
  name: string
  description?: string | null
  categoryId?: string | null
  category?: {
    id: string
    name: string
    icon?: string | null
    color?: string | null
  } | null
  schoolId: string
  isActive: boolean
  memberCount?: number
  staffCount?: number
  createdAt: string
  updatedAt?: string
}

export interface GroupMember {
  id: string
  studentId: string
  studentName: string
  firstName: string
  lastName: string
  classId: string
  className: string
  role?: string | null
  joinedAt: string
}

export interface GroupStaffAssignment {
  id: string
  userId: string
  userName: string
  userEmail: string
  userRole: string
  canMessage: boolean
  canManage: boolean
  createdAt: string
}

export interface GroupMemberListResponse {
  members: GroupMember[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface ParentGroupInfo {
  id: string
  name: string
  description?: string | null
  category?: {
    id: string
    name: string
    icon?: string | null
    color?: string | null
  } | null
  children: Array<{
    studentId: string
    studentName: string
  }>
}

// Analytics Types
export interface AnalyticsOverview {
  totalParents: number
  activeParents: number
  adoptionRate: number
  totalStudents: number
  totalMessages: number
  messageReadRate: number
  formsCompletionRate: number
  eventsRsvpRate: number
  ecaParticipationRate: number
  pulseAverageRating: number
  pulseResponseRate: number
}

export interface AnalyticsMessage {
  id: string
  title: string
  sentAt: string
  targetClass: string
  totalRecipients: number
  acknowledged: number
  readRate: number
  hasForm: boolean
  formResponses: number
  formCompletionRate: number
}

export interface AnalyticsMessagesResponse {
  messages: AnalyticsMessage[]
}

export interface EngagementWeek {
  week: string
  label: string
  activeUsers: number
  messagesRead: number
  formsCompleted: number
}

export interface EngagementTrendResponse {
  weeks: EngagementWeek[]
}

export interface EcaPopularActivity {
  name: string
  demand: number
  capacity: number
}

export interface EcaStatsResponse {
  totalActivities: number
  totalAllocations: number
  firstChoiceRate: number
  averageActivitiesPerStudent: number
  mostPopular: EcaPopularActivity[]
}

// Launch-analytics suite (admin-only, school-scoped)

// GET /api/analytics/launch
export interface LaunchFunnel {
  totalParents: number
  invited: number       // welcomeSentAt not null
  activated: number     // ever signed in (lastSeenAt, or RefreshToken/LoginCode history)
  active7: number       // lastSeenAt within 7 days
  active30: number      // lastSeenAt within 30 days
}
export interface LaunchPushAdoption {
  count: number         // distinct parents with a DeviceToken
  pct: number           // 0–100
}
export interface LaunchUsage {
  messagesSent: number
  inboxThreads: number
  rsvps: number
  formsSent: number
  attendanceRequests: number
  pulseResponses: number
}
export interface LaunchAnalytics {
  funnel: LaunchFunnel
  activationRate: number   // activated / totalParents, 0–100
  pushAdoption: LaunchPushAdoption
  usage: LaunchUsage
}

// GET /api/analytics/active-trend?days=30
export interface ActiveTrendPoint {
  date: string          // YYYY-MM-DD (UTC day)
  activeUsers: number   // distinct parents active that day
}
export interface ActiveTrendResponse {
  points: ActiveTrendPoint[]
  wau: number           // distinct active parents in the last 7 days
  mau: number           // distinct active parents in the last 30 days
}

// GET /api/analytics/feature-usage
export interface FeatureUsageInbox {
  threads: number
  parentMessages: number
  threadsWithStaffReply: number
  replyRate: number     // threadsWithStaffReply / threads, 0–100
}
export interface FeatureUsagePosts {
  sent: number
  readRate: number      // parent acks / (posts × parents), capped 100
}
export interface FeatureUsageEvents {
  count: number
  rsvps: number
  rsvpRate: number      // rsvps / (rsvp-required events × parents), capped 100
}
export interface FeatureUsageForms {
  sent: number
  completionRate: number // responses / (forms × parents), capped 100
}
export interface FeatureUsageAttendance {
  parentRequests: number
}
export interface FeatureUsagePulse {
  sent: number
  responseRate: number  // responses / (surveys × parents), capped 100
  avgScore: number      // mean of 1–5 numeric answers
}
export interface FeatureUsageResponse {
  inbox: FeatureUsageInbox
  posts: FeatureUsagePosts
  events: FeatureUsageEvents
  forms: FeatureUsageForms
  attendance: FeatureUsageAttendance
  pulse: FeatureUsagePulse
}

// GET /api/analytics/by-class
export interface ClassEngagementRow {
  id: string
  name: string
  totalParents: number
  activatedParents: number
  activePct: number     // activatedParents / totalParents, 0–100
}
export interface ByClassResponse {
  classes: ClassEngagementRow[]
}

// GET /api/analytics/not-activated
export interface NotActivatedParent {
  userId: string
  name: string
  email: string
  className: string | null  // first linked child's class, or null if unlinked
}
export interface NotActivatedResponse {
  parents: NotActivatedParent[]
}

export interface UnreachableFamilyChild {
  studentId: string
  studentName: string
  className: string | null
}
/**
 * A household where NO guardian has ever signed in — the families worth
 * chasing. A family that connected one of two guardians is reachable and is
 * deliberately absent.
 */
export interface UnreachableFamiliesResponse {
  families: Array<{
    guardians: Array<{ userId: string; name: string; email: string }>
    children: UnreachableFamilyChild[]
  }>
  /** Children with no guardian account at all — nobody to chase until someone
   *  creates or links one, which is different work from the above. */
  noGuardianAccount: UnreachableFamilyChild[]
  summary: {
    unreachableFamilies: number
    childrenAffected: number
    childrenWithNoGuardianAccount: number
    /** Households with at least one guardian account, for the denominator. */
    totalFamilies: number
  }
}

// "Test Student" backdoor accounts (admin-only, school-scoped). One Test Parent
// + Test Student per class; the parent signs in with TEST_LOGIN_CODE and sees
// the real, live parent app for that class.
export interface TestAccountInfo {
  classId: string
  className: string
  email: string
  studentName?: string
}
export interface TestAccountsProvisionResponse {
  provisioned: Array<{ classId: string; className: string; email: string }>
  loginCode: 'set' | 'NOT SET'
}
export interface TestAccountsListResponse {
  testAccounts: TestAccountInfo[]
}
export interface TestAccountsDeleteResponse {
  removedParents: number
  removedStudents: number
}

// School Services Types
export type ServiceStatus = 'DRAFT' | 'PUBLISHED' | 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED' | 'ACTIVE' | 'ARCHIVED'
export type RegistrationStatus = 'PENDING' | 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED'
export type PaymentStatus = 'UNPAID' | 'PAID' | 'PARTIAL' | 'WAIVED'

export interface SchoolService {
  id: string
  schoolId: string
  name: string
  description?: string | null
  details?: string | null
  days: string[] // parsed from JSON
  startTime: string
  endTime: string
  costPerSession?: number | null
  costPerWeek?: number | null
  costPerTerm?: number | null
  costDescription?: string | null
  costIsFrom?: boolean
  currency?: string
  paymentMethod?: string | null  // "ONLINE", "CASH_ONLY", "FREE"
  paymentUrl?: string | null     // Custom payment link
  capacity?: number | null
  eligibleClasses?: string[] | null
  eligibleYears?: string[] | null
  status: ServiceStatus
  registrationOpens?: string | null
  registrationCloses?: string | null
  serviceStarts?: string | null
  serviceEnds?: string | null
  location?: string | null
  /** Where parents collect afterwards, when that differs from where it runs. */
  collectionLocation?: string | null
  staffName?: string | null
  imageUrl?: string | null
  sortOrder: number
  /** Promoted on the parent dashboard. `featuredUntil` (ISO) expires the promo
   * on its own; null means until it's switched off. */
  featuredOnDashboard?: boolean
  featuredUntil?: string | null
  registeredCount?: number
  createdAt: string
  updatedAt: string
}

export interface SchoolServiceWithStats extends SchoolService {
  registrations?: ServiceRegistration[]
  registeredCount: number
  confirmedCount?: number
  pendingCount?: number
  waitlistedCount?: number
  paidCount?: number
  unpaidCount?: number
}

export interface ServiceRegistration {
  id: string
  serviceId: string
  parentId: string
  studentId: string
  studentName: string
  className: string
  days: string[] // parsed from JSON
  status: RegistrationStatus
  paymentStatus: PaymentStatus
  notes?: string | null
  startDate?: string | null
  createdAt: string
  updatedAt: string
  parentName?: string
  parentEmail?: string
  serviceName?: string
  // Service detail carried alongside a parent's own registration, so the
  // "you're enrolled" card can answer when, where and how much without a
  // second fetch per registration.
  startTime?: string
  endTime?: string
  location?: string | null
  /** Where to collect the child afterwards. Only shown once CONFIRMED. */
  collectionLocation?: string | null
  staffName?: string | null
  costDescription?: string | null
  costPerSession?: number | null
  currency?: string
  paymentMethod?: string | null
  paymentUrl?: string | null
}

export interface ServiceRegistrationCreate {
  serviceId: string
  studentId: string
  studentName: string
  className: string
  days: string[]
  notes?: string
  startDate?: string
}

// Notification Preference Types
export interface NotificationPreferences {
  posts: boolean
  directMessages: boolean
  emergencyAlerts: boolean
  forms: boolean
  events: boolean
  weeklyUpdates: boolean
  pulseSurveys: boolean
  ecaUpdates: boolean
  consultations: boolean
  schoolServices: boolean
  scheduleReminders: boolean
  reports: boolean
}

// Cafeteria Types
export interface CafeteriaMenu {
  id: string
  weekOf: string
  title?: string | null
  imageUrl?: string | null
  orderUrl?: string | null
  isPublished: boolean
  itemCount?: number
  items?: CafeteriaMenuItem[]
  createdAt?: string
}

export interface CafeteriaMenuItem {
  id: string
  dayOfWeek: number
  dayName: string
  mealType: string
  name: string
  description?: string | null
  dietaryTags: string[]
  allergens: string[]
  calories?: number | null
  protein?: number | null
  carbs?: number | null
  fat?: number | null
  price?: number | null
  isDefault: boolean
  order?: number
}

// Cafe Menu Types (permanent / always-available items)
export interface CafeteriaCategory {
  id: string
  name: string
  order: number
  isActive: boolean
  items: CafeMenuItem[]
}

export interface CafeMenuItem {
  id: string
  categoryId: string
  name: string
  description?: string | null
  price?: number | null
  dietaryTags: string[]
  allergens: string[]
  calories?: number | null
  isAvailable: boolean
  order: number
}

// Inbox / Two-Way Messaging Types
export interface SchoolContactInfo {
  id: string
  name: string
  description?: string | null
  icon?: string | null
  assignedUserId: string
  assignedUserName: string
  assignedUserEmail?: string
  warnBeforeMessaging?: boolean
  warningMessage?: string | null
  /** Shown above the fold in the parent app rather than inside the collapsed
   *  "Other staff" section — Reception is the case this exists for. */
  alwaysVisible?: boolean
  order: number
  archived: boolean
  createdAt: string
}

export interface ConversationListItem {
  id: string
  staffId?: string
  staffName: string
  staffAvatarUrl?: string | null
  parentId?: string
  parentName?: string
  parentAvatarUrl?: string | null
  studentId?: string | null
  studentName?: string | null
  className?: string | null
  schoolContactId?: string | null
  schoolContactName?: string | null
  schoolContactIcon?: string | null
  lastMessageAt: string
  lastMessageText?: string | null
  unreadCount: number
  muted?: boolean
  // True when this thread was shared with the requester as a co-guardian (they
  // are an added participant, not the primary parent). Absent on own threads.
  shared?: boolean
  createdAt: string
}

export interface MessageReaction {
  id: string
  messageId: string
  userId: string
  emoji: string
  createdAt: string
}

export interface ConversationMessageItem {
  id: string
  senderId: string
  senderName: string
  content: string
  readAt: string | null
  /**
   * Staff view only: whether this reached the parent's phone as a notification.
   * 'SENT' = Apple/Google accepted it; 'NO_DEVICE' = they have no phone set up,
   * so nothing alerted them; null/absent = no claim. Never means "read".
   */
  pushOutcome?: 'SENT' | 'NO_DEVICE' | null
  deleted?: boolean
  deletedAt?: string | null
  replyTo?: {
    id: string
    content: string
    senderName: string
    deleted?: boolean
  } | null
  reactions?: Record<string, { count: number; reacted: boolean }>
  createdAt: string
  attachments: ConversationAttachmentItem[]
}

export interface ConversationAttachmentItem {
  id: string
  fileName: string
  fileUrl: string
  fileType: string
  fileSize: number
}

export interface MessageSearchResult {
  id: string
  senderId: string
  senderName: string
  content: string
  createdAt: string
}

export interface ConversationDetail {
  id: string
  parentId: string
  parentName: string
  parentAvatarUrl?: string | null
  staffId: string
  staffName: string
  staffAvatarUrl?: string | null
  studentId?: string | null
  studentName?: string | null
  className?: string | null
  schoolContactId?: string | null
  schoolContactName?: string | null
  schoolContactIcon?: string | null
  lastMessageAt: string
  createdAt: string
  muted?: boolean
  // Additional people on the thread: co-guardians (role 'PARENT') and CC'd staff
  // (role 'STAFF'). `shared` = the requester is an added guardian, not the owner.
  participants?: Array<{ userId: string; name: string; role?: 'PARENT' | 'STAFF' }>
  shared?: boolean
  messages: ConversationMessageItem[]
}

// Co-guardian thread sharing (Phase 1). Returned by GET and POST
// /api/inbox/conversations/:id/guardians. `student` is null when the thread is
// not about a specific child (sharing not applicable ⇒ `addable` is empty).
// `addable` lists the student's OTHER linked guardians eligible to be added;
// `participants` lists the guardians currently shared with.
export interface ConversationGuardiansResponse {
  student: { id: string; name: string } | null
  addable: Array<{ userId: string; name: string }>
  participants: Array<{ userId: string; name: string }>
}

// Staff CC (Phase 2). Returned by GET and POST /api/inbox/conversations/:id/staff
// (primary parent only). `participants` = the STAFF members currently CC'd on the
// thread; `addable` = staff the parent may still add (their contactable staff set
// minus the primary teacher and anyone already on the thread).
export interface ConversationStaffResponse {
  addable: Array<{ userId: string; name: string }>
  participants: Array<{ userId: string; name: string }>
}

export interface AvailableContactsResponse {
  teachers: Array<{
    id: string
    name: string
    avatarUrl: string | null
    classes: Array<{ id: string; name: string }>
    /** The sub-line to show under the name. Absent for a class teacher (the app
     * falls back to "Class Teacher"); for a specialist read off the class
     * timetable it's what they teach, e.g. "PE · Swimming". */
    roleLabel?: string
  }>
  schoolContacts: Array<{
    id: string
    name: string
    description?: string | null
    icon?: string | null
    assignedUserId: string
    assignedUserName: string
    warnBeforeMessaging?: boolean
    warningMessage?: string | null
    /** Above the fold, or inside the collapsed "Other staff" section. */
    alwaysVisible?: boolean
  }>
  /** The Learning Support Assistants linked to THIS parent's own children. An
   *  ILSA is 1:1 with one pupil and engaged by that pupil's parent (ADR 0006),
   *  so a guardian sees only their own child's — and `studentId` says which
   *  child, which the thread endpoint also requires. */
  ilsas?: Array<{
    id: string
    name: string
    avatarUrl: string | null
    roleLabel: string
    studentId: string
    studentName: string | null
  }>
  children: Array<{
    studentId: string
    studentName: string
    classId: string
    className: string
  }>
}

// Report Upload Result types
export interface ReportUploadResult {
  matched: number
  unmatched: number
  unmatchedFiles: string[]
  reports: Array<{ studentName: string; fileName: string }>
}

// Attendance Types
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
export type AttendanceRequestType = 'ABSENCE' | 'EARLY_PICKUP' | 'LATE_ARRIVAL'
export type RequestApprovalStatus = 'PENDING' | 'APPROVED' | 'DECLINED'

export interface AttendanceRecord {
  id: string
  studentId: string
  studentName: string
  className: string
  date: string
  status: AttendanceStatus
  notes?: string | null
  markedBy?: string | null
  createdAt: string
}

export interface AttendanceRequest {
  id: string
  studentId: string
  studentName: string
  className: string
  parentId: string
  parentName: string
  type: AttendanceRequestType
  startDate: string
  endDate?: string | null
  reason: string
  notes?: string | null
  time?: string | null
  status: RequestApprovalStatus
  reviewedBy?: string | null
  reviewNotes?: string | null
  reviewedAt?: string | null
  createdAt: string
}

export interface AttendanceOverview {
  totalStudents: number
  presentToday: number
  absentToday: number
  lateToday: number
  excusedToday: number
  attendanceRate: number
  classes: Array<{
    classId: string
    className: string
    total: number
    present: number
    absent: number
    late: number
    unmarked: number
  }>
}

export interface AttendanceAnalytics {
  todayRate: number
  weekRate: number
  monthRate: number
  totalRecords: number
  byReason: Record<string, number>
  mostAbsent: Array<{ studentName: string; className: string; absences: number }>
}

export interface ChildAttendanceSummary {
  studentId: string
  studentName: string
  className: string
  present: number
  absent: number
  late: number
  excused: number
  recentRecords: AttendanceRecord[]
  /** The school MIS's own attendance figure, 0–100, mirrored from Hub. `null`
   *  means no figure — Hub holds none for this pupil, or Connect's token lacks
   *  the `pupils:attendance` scope. It is never 0%. */
  attendancePercentage?: number | null
  /** YYYY-MM-DD — the date the figure DESCRIBES, not when it was uploaded and
   *  not freshness. Shown wherever the percentage is: a human uploads the MIS
   *  export, so the figure can be weeks old and a bare number implies today. */
  attendanceAsOf?: string | null
}

// ECA Types
export * from './eca'

// Emergency Alert Types
export type AlertType = 'LOCKDOWN' | 'WEATHER' | 'EARLY_DISMISSAL' | 'MEDICAL' | 'SECURITY' | 'GENERAL'
export type AlertSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM'
export type AlertStatus = 'ACTIVE' | 'RESOLVED'
export type DeliveryChannel = 'PUSH' | 'SMS' | 'WHATSAPP' | 'EMAIL'
export type DeliveryStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED'

export interface EmergencyAlert {
  id: string
  title: string
  message: string
  type: AlertType
  severity: AlertSeverity
  status: AlertStatus
  sendPush: boolean
  sendSms: boolean
  sendWhatsapp: boolean
  sendEmail: boolean
  targetClass?: string | null
  sentAt: string
  resolvedAt?: string | null
  resolvedBy?: string | null
  createdBy: string
  isDrill?: boolean
  drillName?: string | null
  requireAck?: boolean
  acknowledged?: boolean
  acknowledgedAt?: string | null
  ackCount?: number
  totalDeliveries?: number
  deliveryStats?: Record<string, { sent: number; delivered: number; failed: number; pending: number }>
  parentCount?: number
  createdAt: string
}

export interface EmergencyAlertCreateData {
  title: string
  message: string
  type?: AlertType
  severity?: AlertSeverity
  targetClass?: string
  sendPush?: boolean
  sendSms?: boolean
  sendWhatsapp?: boolean
  sendEmail?: boolean
  isDrill?: boolean
  drillName?: string
  requireAck?: boolean
}

// Consultation Types
export type ConsultationStatus = 'DRAFT' | 'PUBLISHED' | 'BOOKING_OPEN' | 'BOOKING_CLOSED' | 'COMPLETED'

export interface ConsultationEvent {
  id: string
  schoolId: string
  title: string
  description?: string | null
  date: string
  endDate?: string | null
  status: ConsultationStatus
  slotDuration: number
  /** When the evening runs. Set on the event, inherited by every teacher added
   *  — the times belong to the evening, not to each teacher. Null on events
   *  created before this existed. */
  defaultStartTime?: string | null
  defaultEndTime?: string | null
  breakDuration: number
  targetClass?: string | null
  teachers?: ConsultationTeacher[]
  /** When each year group may begin booking. Empty or absent means the evening
   *  opens to everybody at once, which is what every event did before waves.
   *  Admin detail only — a parent gets `bookingOpensAt`, already resolved. */
  bookingWindows?: Array<{ id: string; yearGroupId: string; yearGroupName: string; opensAt: string }>
  /** When THIS family may begin booking, where the evening opens in waves.
   *  Null means now — including every evening with no waves at all. Resolved
   *  by the server, because the rule for a family spanning two year groups
   *  (their earliest window applies to all their children) is the kind of
   *  thing two implementations would disagree about. Parent detail only. */
  bookingOpensAt?: string | null
  /** The year group whose wave they are waiting on, for the message. */
  bookingOpensForYearGroup?: string | null
  /** False when Connect could not work out which teachers teach this family's
   *  children at all — no class links, no published timetable. The app must
   *  then show EVERY teacher and not claim to have filtered: a parent shown
   *  too many can still book correctly, one shown none cannot book at all. */
  teachersResolvedForFamily?: boolean
  /** The school's IANA timezone, so an opening time can be shown in the clock
   *  the SCHOOL meant. A parent abroad rendering it in their own zone has been
   *  told something true and useless: "14:00" matches nothing the school has
   *  said to them, and they cannot check it against the letter or the app.
   *  Also the clock the cancellation cut-off is measured on — two hours before
   *  the appointment AT THE SCHOOL. Parent detail only. */
  schoolTimezone?: string | null
  /** Whether a Google Meet link can actually be created — i.e. whether the
   *  school has connected a Google Calendar. False means do not offer Meet:
   *  the booking would succeed with no way to attend it. Parent detail only. */
  googleMeetAvailable?: boolean
  createdAt: string
  updatedAt: string
}

/** How a consultation happens. PARENT_CHOICE is a teacher-level setting only:
 *  it means "in person or Google Meet, the parent picks", and is never the
 *  effective type of a booking — the booking carries what was chosen. */
export type ConsultationLocationType = 'IN_PERSON' | 'GOOGLE_MEET' | 'ZOOM' | 'TEAMS' | 'CUSTOM' | 'PARENT_CHOICE'

export interface ConsultationAvailabilityWindow {
  id: string
  consultationTeacherId: string
  date: string
  startTime: string
  endTime: string
  createdAt?: string
}

export interface ConsultationTeacher {
  id: string
  consultationId: string
  teacherId: string
  teacherName: string
  teacherRole?: string
  teacherPosition?: string | null
  assignedClasses?: string[]
  location?: string | null
  locationType?: ConsultationLocationType
  startTime: string
  endTime: string
  availabilityWindows?: ConsultationAvailabilityWindow[]
  slots?: ConsultationSlot[]
  /** Which of THIS parent's children this teacher teaches. Empty means "not
   *  one of yours, as far as we can tell" — shown behind a toggle rather than
   *  hidden, because a head of year or a specialist is a legitimate booking.
   *  Parent payload only; absent for admins. */
  forStudentIds?: string[]
}

export interface ConsultationSlot {
  id: string
  consultationTeacherId: string
  startTime: string
  endTime: string
  date?: string | null
  isBreak: boolean
  isCustom?: boolean
  booking?: ConsultationBooking | null
}

export interface ConsultationBooking {
  id: string
  slotId: string
  parentId: string
  parentName?: string
  studentId: string
  studentName: string
  notes?: string | null
  /** What this parent chose, where the teacher offered either. Null means the
   *  teacher's own setting applies — every booking made before the choice
   *  existed, and every teacher who does not offer one. */
  locationType?: string | null
  meetingLink?: string | null
  createdAt: string
  // Enriched fields for display
  teacherName?: string
  teacherLocation?: string | null
  slotStartTime?: string
  slotEndTime?: string
  consultationTitle?: string
  consultationDate?: string
}

// ── School Settings (module toggles + attendance digest) ────────────────────
export type SchoolModuleFlag =
  | 'inboxEnabled'
  | 'postsEnabled'
  | 'emergencyAlertsEnabled'
  | 'formsEnabled'
  | 'eventsEnabled'
  | 'weeklyUpdatesEnabled'
  | 'pulseEnabled'
  | 'attendanceEnabled'
  | 'ecaEnabled'
  | 'clubsEnabled'
  | 'consultationsEnabled'
  | 'schoolServicesEnabled'
  | 'lunchMenuEnabled'
  | 'termDatesEnabled'
  | 'scheduleEnabled'
  | 'transportEnabled'
  // Off by default: a suggestion box is a commitment to read and answer
  // things, not a feature a school should find already running.
  | 'suggestionsEnabled'
  | 'policiesEnabled'
  | 'filesEnabled'
  | 'linksEnabled'
  | 'knowledgeBaseEnabled'
  // Cross-app integrations — default OFF, and enforced on the route rather
  // than only in the navigation.
  | 'activeScheduleEnabled'
  | 'sendInclusionEnabled'
  | 'activeIntentsEnabled'
  // Wasil Beyond (school trips). Default OFF and enforced on the server: the
  // partner token's writes and parents' view of what it sent.
  | 'beyondEnabled'

export type SchoolModuleFlags = Record<SchoolModuleFlag, boolean>

export interface SchoolSettings extends SchoolModuleFlags {
  id: string
  name: string
  timezone: string
  attendanceDigestEnabled: boolean
  attendanceDigestTime: string | null // HH:MM
  contactConfirmDays: number // days between contact-details prompts; 0 disables
  /** Whether parents see the school's own attendance percentage (mirrored from
   *  Hub). Off by default — publishing a child's attendance to their parents is
   *  a decision a school makes. Independent of `attendanceEnabled`, which gates
   *  absence requests. */
  attendanceFigureVisibleToParents: boolean
  /** Where a parent goes to sign up for a school-run activity. Connect shows
   *  the programme and does not run the choice, so without this the Activities
   *  screen is a list a parent can read and not join. */
  activitiesSignUpUrl: string | null
  // The three middle items of the parent app's bottom tab bar (Home + these 3 +
  // More). Ordered catalog keys (see PARENT_BOTTOM_NAV_CATALOG). null = default.
  bottomNavItems: BottomNavKey[] | null
}

// ── Parent bottom-nav configuration ─────────────────────────────────────────
// The admin picks which three destinations sit in the parent app's bottom tab
// bar (Home and More are fixed). One catalog, shared by the admin picker and the
// parent bar, so the two never drift. `moduleFlag` gates availability: a single
// flag, or an array meaning "available if ANY is on" (e.g. Resources aggregates
// four modules). Keep keys stable — they're persisted on School.bottomNavItems.
export type BottomNavKey =
  | 'events' | 'posts' | 'termDates' | 'principalUpdates' | 'attendance' | 'timetable'
  | 'activities' | 'consultations' | 'schoolServices' | 'lunchMenu' | 'clubs'
  | 'messages' | 'resources'

export interface ParentNavCatalogItem {
  key: BottomNavKey
  path: string
  label: string // short label for the bar / admin picker (English default)
  moduleFlag: SchoolModuleFlag | SchoolModuleFlag[]
}

export const PARENT_BOTTOM_NAV_CATALOG: ParentNavCatalogItem[] = [
  { key: 'events', path: '/events', label: 'Calendar', moduleFlag: 'eventsEnabled' },
  { key: 'posts', path: '/posts', label: 'Posts', moduleFlag: 'postsEnabled' },
  { key: 'termDates', path: '/term-dates', label: 'Term Dates', moduleFlag: 'termDatesEnabled' },
  { key: 'principalUpdates', path: '/principal-updates', label: 'Updates', moduleFlag: 'weeklyUpdatesEnabled' },
  { key: 'attendance', path: '/attendance', label: 'Attendance', moduleFlag: 'attendanceEnabled' },
  { key: 'timetable', path: '/timetable', label: 'Timetable', moduleFlag: 'scheduleEnabled' },
  { key: 'activities', path: '/activities', label: 'Activities', moduleFlag: 'ecaEnabled' },
  { key: 'consultations', path: '/consultations', label: 'Consult', moduleFlag: 'consultationsEnabled' },
  { key: 'schoolServices', path: '/school-services', label: 'Services', moduleFlag: 'schoolServicesEnabled' },
  { key: 'lunchMenu', path: '/lunch-menu', label: 'Lunch', moduleFlag: 'lunchMenuEnabled' },
  { key: 'clubs', path: '/clubs', label: 'Clubs', moduleFlag: 'clubsEnabled' },
  { key: 'messages', path: '/inbox', label: 'Messages', moduleFlag: 'inboxEnabled' },
  { key: 'resources', path: '/resources', label: 'Resources', moduleFlag: ['policiesEnabled', 'filesEnabled', 'linksEnabled', 'knowledgeBaseEnabled'] },
]

/** The default three middle items when a school hasn't customised its bottom nav. */
export const DEFAULT_BOTTOM_NAV_KEYS: BottomNavKey[] = ['events', 'activities', 'resources']

/** All catalog keys — the server's validation allowlist mirror. */
export const BOTTOM_NAV_KEYS: BottomNavKey[] = PARENT_BOTTOM_NAV_CATALOG.map((i) => i.key)

/** Is a catalog item available given the school's module flags? A single flag
 * must be on; an array (aggregate hub like Resources) needs ANY one on. */
export function isNavItemAvailable(item: ParentNavCatalogItem, flags: SchoolModuleFlags): boolean {
  const f = item.moduleFlag
  return Array.isArray(f) ? f.some((k) => !!flags[k]) : !!flags[f]
}

export interface ContactPrompt {
  needsConfirmation: boolean
  /** Why it is due: never answered, no UAE number (asked every 14 days), a new
   *  term, or the school's day count when it has no term dates. */
  reason?: 'never' | 'no_uae_number' | 'new_term' | 'interval' | null
  phone: string | null
  /** False when the school cannot ring this as a UAE number (or there is none). */
  phoneReachable?: boolean
  email?: string | null
  /** An email change this parent asked for that the school hasn't made yet. */
  pendingEmail?: string | null
  /** Legacy; always 0. */
  daysOverdue: number
}

/** Who has answered "are your details up to date?" this round. Headline in
 *  children (covered once any parent confirmed); adults alongside. */
export interface ContactConfirmationSummary {
  enabled: boolean
  termStart: string | null
  children: { total: number; confirmed: number; noUaeNumber: number }
  parents: { total: number; confirmed: number; outstanding: number; outstandingNeverSignedIn: number }
  outstanding: Array<{
    id: string
    name: string
    email: string
    phone: string | null
    phoneReachable: boolean
    lastConfirmedAt: string | null
    signedIn: boolean
    children: Array<{ name: string; className: string | null }>
  }>
  noUaeChildren: Array<{ name: string; className: string | null; parents: string[] }>
  /** Push reach: children with at least one parent whose phone/browser is registered. */
  notifications: { childrenCovered: number; parentsOn: number; parentsOff: number; parentsOffNeverSignedIn: number }
  noNotifications: Array<{
    id: string
    name: string
    email: string
    signedIn: boolean
    children: Array<{ name: string; className: string | null }>
  }>
}

/** A parent's correction to their phone or email, waiting for the office to
 *  put it into the school's records (admin "Contact updates"). */
export interface ContactChangeRequestItem {
  id: string
  field: 'PHONE' | 'EMAIL'
  oldValue: string | null
  newValue: string
  requestedAt: string
  exportedAt: string | null
  resolvedAt: string | null
  resolvedBy: string | null
  parent: {
    name: string
    email: string
    hubGuardianId: string | null
    children: Array<{ name: string; className: string | null }>
  }
}

export type SchoolSettingsUpdate = Partial<Omit<SchoolSettings, 'id' | 'name'>>

// ── Attendance Digest ───────────────────────────────────────────────────────
export interface AttendanceDigestRow {
  studentName: string
  className: string
  status: 'ABSENT' | 'LATE' | 'EXCUSED'
  notes: string | null
}

export interface AttendanceDigest {
  schoolName: string
  date: string
  formattedDate: string
  absent: AttendanceDigestRow[]
  late: AttendanceDigestRow[]
  excused: AttendanceDigestRow[]
  totalStudents: number
  totalMarked: number
}
