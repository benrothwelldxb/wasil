import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageCard, SwipeToHide } from '../components/messages'
import { CalendarChangesStrip } from '../components/CalendarChangesStrip'
import { NewReportCard } from '../components/NewReportCard'
import { AvailabilityQuestions } from '../components/schedule/AvailabilityQuestions'
import { FixtureDay } from '../components/schedule/FixtureDay'
import { PulseBanner, PulseSurveyModal } from '../components/pulse'
// ScheduleWidget no longer used — schedule items shown inline in child cards
import { useAuth } from '@wasil/shared'
import { useTheme } from '@wasil/shared'
import { useApi, useMutation, stripMarkdown } from '@wasil/shared'
import { RichBody } from '../components/RichBody'
import * as api from '@wasil/shared'
import type { Message, PulseSurvey, WeeklyMessage, ScheduleItem, Class, ParentEcaAllocations, EcaTerm, EmergencyAlert, Event, TimetableTodayChild, SchoolSettings, DashboardFeature, ConsultationSummary } from '@wasil/shared'
import { Clock, Sparkles, MapPin, ChevronRight, Calendar, Shield, Cloud, AlertTriangle, Heart, Siren, X, Check, ClipboardList } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { Link, useNavigate } from 'react-router-dom'
import { withAnswer, formProgress } from '../utils/perChildForm'

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-gray-100 p-4 space-y-3">
      <div className="flex items-center space-x-3">
        {/* Avatar circle */}
        <div className="skeleton-pulse w-10 h-10 rounded-full flex-shrink-0" />
        <div className="flex-1 space-y-2">
          {/* Title line */}
          <div className="skeleton-pulse h-4 w-3/4 rounded" />
          {/* Subtitle line */}
          <div className="skeleton-pulse h-3 w-1/2 rounded" />
        </div>
      </div>
      {/* Body text lines */}
      <div className="space-y-2">
        <div className="skeleton-pulse h-3 w-full rounded" />
        <div className="skeleton-pulse h-3 w-5/6 rounded" />
      </div>
      {/* Button */}
      <div className="skeleton-pulse h-8 w-28 rounded-lg" />
    </div>
  )
}

/**
 * Parents' evening, on the home screen.
 *
 * Three states, and each one is a different sentence because each is a
 * different situation for the reader:
 *
 *   waiting  their wave has not opened. This is the state that did not exist
 *            anywhere before — a parent with a later wave had no way to learn
 *            when their turn came except by opening the page and checking.
 *   open     they can book and have children left to book for. Says how many,
 *            because "2 of 3 booked" is the difference between finished and
 *            nearly finished, and a parent who thinks they are finished stops.
 *   booked   everyone has a slot. Kept rather than hidden: the card vanishing
 *            the moment you finish reads as something going wrong, and the
 *            time is worth carrying anyway.
 *
 * Times are the SCHOOL's clock, with the reader's own added only when they
 * differ — the same rule as the consultations page, for the same reason: a
 * parent abroad seeing "14:00" has been told something true and useless.
 */
function ConsultationCard({ summary }: { summary: ConsultationSummary }) {
  const opensAt = summary.opensAt
  const when = opensAt ? formatOpensAtIn(opensAt, summary.schoolTimezone) : null
  const elsewhere = opensAt ? localEquivalentOf(opensAt, summary.schoolTimezone) : null

  const remaining = Math.max(0, summary.children - summary.booked)

  return (
    <Link
      to="/consultations"
      className="block rounded-[22px] p-5 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #C4885B, #C45B7C)' }}
    >
      <h3 className="text-[19px] font-extrabold text-white relative z-10">{summary.title}</h3>

      {summary.state === 'waiting' && (
        <p className="text-sm font-medium text-white/90 relative z-10 mt-0.5">
          Booking opens {when}
          {elsewhere ? ' school time' : ''}
          {summary.opensForYearGroup ? ` for ${summary.opensForYearGroup}` : ''}.
          {elsewhere ? ` That is ${elsewhere} where you are.` : ''}
        </p>
      )}

      {summary.state === 'open' && (
        <p className="text-sm font-medium text-white/90 relative z-10 mt-0.5">
          {summary.booked > 0
            ? `${summary.booked} of ${summary.children} booked — ${remaining} still to choose.`
            : 'Booking is open. Choose a time with your child’s teacher.'}
        </p>
      )}

      {summary.state === 'booked' && (
        <p className="text-sm font-medium text-white/90 relative z-10 mt-0.5">
          {summary.nextAppointment
            ? `Booked — ${summary.nextAppointment.startTime} on ${summary.nextAppointment.date}.`
            : 'Booked.'}
        </p>
      )}

      <div className="flex items-center gap-2 mt-[10px] relative z-10 flex-wrap">
        <span
          className="inline-flex items-center px-[14px] py-1.5 rounded-xl text-[13px] font-bold text-white"
          style={{ backgroundColor: 'rgba(255,255,255,0.22)' }}
        >
          {summary.state === 'waiting'
            ? 'See the times'
            : summary.state === 'booked'
              ? 'View your booking'
              : 'Book a time'}
        </span>
      </div>
    </Link>
  )
}

/** "today at 18:00" / "tomorrow at 18:00" / "on Friday 25 September at 18:00",
 *  on the SCHOOL's clock and its calendar day. Same rule as the consultations
 *  page; a parent eight hours ahead should not be told "tomorrow" about an
 *  evening the school considers today. */
function formatOpensAtIn(iso: string, tz: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  const dayIn = (x: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(x)
  const target = dayIn(d)
  const today = dayIn(new Date())
  if (target === today) return `today at ${time}`
  const [y, m, day] = today.split('-').map(Number)
  const tomorrow = new Date(Date.UTC(y, m - 1, day + 1)).toISOString().slice(0, 10)
  if (target === tomorrow) return `tomorrow at ${time}`
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(d)
  return `on ${date} at ${time}`
}

/** The reader's own clock, only when it is a different answer. */
function localEquivalentOf(iso: string, schoolTz: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  let deviceTz: string | undefined
  try {
    deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return null
  }
  if (!deviceTz || deviceTz === schoolTz) return null
  const fmt = (zone: string) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)
  const here = fmt(deviceTz)
  return here === fmt(schoolTz) ? null : here
}

export function ParentDashboard() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const theme = useTheme()

  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all')
  const [showWeeklyMessageModal, setShowWeeklyMessageModal] = useState(false)
  const [showPulseSurvey, setShowPulseSurvey] = useState(false)
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem('dismissedAlerts')
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch { return new Set() }
  })

  const [acknowledgedAlertMap, setAcknowledgedAlertMap] = useState<Record<string, string>>({})
  const [acknowledgingAlerts, setAcknowledgingAlerts] = useState<Set<string>>(new Set())

  const dismissAlert = (alertId: string) => {
    setDismissedAlerts(prev => {
      const next = new Set(prev)
      next.add(alertId)
      localStorage.setItem('dismissedAlerts', JSON.stringify([...next]))
      return next
    })
  }

  const getDevicePlatform = (): string => {
    try {
      const platform = Capacitor.getPlatform()
      return platform // 'web', 'ios', 'android'
    } catch {
      return 'web'
    }
  }

  const handleAcknowledgeAlert = async (alertId: string) => {
    setAcknowledgingAlerts(prev => new Set(prev).add(alertId))
    try {
      const result = await api.emergencyAlerts.acknowledge(alertId, getDevicePlatform())
      setAcknowledgedAlertMap(prev => ({ ...prev, [alertId]: result.acknowledgedAt }))
    } catch {
      // Silently fail — user can retry
    } finally {
      setAcknowledgingAlerts(prev => {
        const next = new Set(prev)
        next.delete(alertId)
        return next
      })
    }
  }

  // Fetch data
  const { data: messages, isLoading: messagesLoading, setData: setMessages } = useApi<Message[]>(
    () => api.messages.list(),
    []
  )
  const { data: weeklyMessageData, setData: setWeeklyMessage } = useApi<WeeklyMessage | null>(
    () => api.weeklyMessage.getCurrent(),
    []
  )
  const { data: pulseData, setData: setPulseData, refetch: refetchPulse } = useApi<PulseSurvey[]>(
    () => api.pulse.list(),
    []
  )
  const { data: scheduleData } = useApi<ScheduleItem[]>(
    () => api.schedule.list(),
    []
  )
  const { data: timetableToday } = useApi<TimetableTodayChild[]>(
    () => api.timetable.today(),
    []
  )
  // What the school has chosen to promote. Empty is the normal state, so this
  // never occupies space it hasn't earned.
  // One row, not the full consultation list — see the summary endpoint. The
  // dashboard is the only place a parent who never opens the side menu will
  // learn that booking has opened at all.
  const { data: consultationSummary } = useApi<{ consultation: ConsultationSummary | null }>(
    () => api.consultations.parent.summary(),
    []
  )

  const { data: featureData } = useApi<{ features: DashboardFeature[] }>(
    () => api.dashboard.features(),
    []
  )
  const features = featureData?.features ?? []
  const { data: allClasses } = useApi<Class[]>(
    () => api.classes.list(),
    []
  )
  const { data: ecaAllocations } = useApi<ParentEcaAllocations[]>(
    () => api.eca.parent.getAllocations(),
    []
  )
  // Poll emergency alerts every 30s without flickering
  const [activeAlerts, setActiveAlerts] = useState<EmergencyAlert[] | null>(null)
  const fetchAlerts = useCallback(async () => {
    try {
      const alerts = await api.emergencyAlerts.active()
      setActiveAlerts(prev => {
        const prevJson = JSON.stringify(prev)
        const newJson = JSON.stringify(alerts)
        return prevJson === newJson ? prev : alerts
      })
    } catch { /* silent */ }
  }, [])
  useEffect(() => {
    fetchAlerts()
    const interval = setInterval(fetchAlerts, 30000)
    return () => clearInterval(interval)
  }, [fetchAlerts])
  const { data: events } = useApi<Event[]>(
    () => api.events.list(),
    []
  )

  // Load school feature toggles. If settings haven't loaded (or the fetch
  // fails), default to true so widgets stay visible until we know otherwise.
  const { data: schoolSettings } = useApi<SchoolSettings>(
    () => api.schoolSettings.get(),
    []
  )
  const isEnabled = (flag: keyof SchoolSettings) =>
    schoolSettings ? !!schoolSettings[flag] : true

  // Build class color map from actual class data
  const classColorMap = useMemo(() => {
    const map: Record<string, { bg: string; hex: string }> = {}
    const CLASS_COLOR_HEX: Record<string, string> = {
      'bg-gray-600': '#4B5563', 'bg-blue-600': '#2563EB', 'bg-red-600': '#DC2626',
      'bg-green-600': '#16A34A', 'bg-purple-600': '#9333EA', 'bg-amber-500': '#F59E0B',
      'bg-teal-600': '#0D9488', 'bg-pink-600': '#DB2777', 'bg-orange-600': '#EA580C',
      'bg-indigo-600': '#4F46E5', 'bg-blue-500': '#3b82f6',
    }
    allClasses?.forEach(c => {
      const hex = CLASS_COLOR_HEX[c.colorBg] || '#4B5563'
      map[c.name] = { bg: c.colorBg, hex }
    })
    return map
  }, [allClasses])

  // Mutations
  const { mutate: acknowledgeMessage } = useMutation(api.messages.acknowledge)
  const { mutate: toggleHeart } = useMutation(api.weeklyMessage.toggleHeart)

  /**
   * WHERE the weekly update sits, and for how long.
   *
   * It lived at the bottom, below every message — which is where a school's
   * most considered piece of writing was least likely to be read. A parent
   * opening the app on Monday morning saw today's timetable, three posts and a
   * promoted service before the thing the principal spent an hour on.
   *
   * So a NEW one goes near the top, and after a few days it returns to its
   * usual place rather than competing with today for ever. Three days covers
   * the weekend either side of a Friday update, which is when most of them go
   * out; beyond that it is no longer news and the dashboard should be about
   * today again.
   *
   * Measured from when parents could first SEE it, not when it was written —
   * one scheduled on Thursday for Monday is new on Monday.
   */
  const WEEKLY_UPDATE_PROMINENT_DAYS = 3
  const weeklyUpdateSlot: 'top' | 'bottom' = (() => {
    const when = weeklyMessageData?.publishedAt ?? weeklyMessageData?.createdAt
    if (!when) return 'bottom'
    const published = new Date(when)
    if (Number.isNaN(published.getTime())) return 'bottom'
    const ageMs = Date.now() - published.getTime()
    // A future date (a scheduled update a parent cannot see yet) is not new —
    // it is not there at all, and negative arithmetic would read as brand new.
    if (ageMs < 0) return 'bottom'
    return ageMs <= WEEKLY_UPDATE_PROMINENT_DAYS * 24 * 60 * 60 * 1000 ? 'top' : 'bottom'
  })()

  const weeklyUpdate = (isEnabled('weeklyUpdatesEnabled') && weeklyMessageData) ? (
        <div
          className="rounded-[22px] overflow-hidden"
          style={{
            background: 'linear-gradient(145deg, #FFF7F9, #FFF0F3)',
            border: '1.5px solid rgba(196,80,110,0.12)',
            position: 'relative',
          }}
        >
          {/* Decorative accent */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '3px',
            background: 'linear-gradient(90deg, #C4506E, #E8785B)',
            borderRadius: '22px 22px 0 0',
          }} />
          <div className="p-5 pt-6">
            <p className="text-[11px] font-bold uppercase tracking-widest mb-3" style={{ color: '#C4506E' }}>
              From the Principal
            </p>
            <div className="flex items-center gap-3 mb-3">
              <div
                className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-white text-sm font-extrabold flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #C4506E, #D97A93)' }}
              >
                {weeklyMessageData.title
                  ? weeklyMessageData.title.split(' ').map((n: string) => n[0]).join('').slice(0, 2)
                  : 'P'}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[16px] font-bold truncate" style={{ color: '#2D2225' }}>
                  {weeklyMessageData.title || "Weekly Update"}
                </h3>
                <p className="text-[12px] font-semibold" style={{ color: '#A8929A' }}>
                  {t('principal.weekOf', { date: new Date(weeklyMessageData.weekOf).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'long',
                  }) })}
                </p>
              </div>
            </div>
            <p className="text-[14px] leading-relaxed font-medium" style={{ color: '#7A6469' }}>
              {stripMarkdown(weeklyMessageData.content || '').substring(0, 160)}...
            </p>
            <div className="flex items-center justify-between mt-4 pt-3" style={{ borderTop: '1px solid rgba(196,80,110,0.08)' }}>
              <button
                onClick={() => handleToggleHeart(weeklyMessageData.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl"
                style={{
                  background: weeklyMessageData.hasHearted ? 'rgba(224,85,119,0.1)' : 'transparent',
                  color: weeklyMessageData.hasHearted ? '#E05577' : '#A8929A',
                  fontSize: '14px',
                  fontWeight: 700,
                  border: 'none',
                }}
              >
                <span className="text-[20px]">{weeklyMessageData.hasHearted ? '\u2764\uFE0F' : '\u{1FA77}'}</span>
                <span>{weeklyMessageData.heartCount}</span>
              </button>
              <button
                onClick={() => setShowWeeklyMessageModal(true)}
                className="flex items-center gap-1 text-[13px] font-bold"
                style={{ color: '#C4506E', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                Read full update
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
  ) : null


  // Get user's children's classes
  const userClasses = useMemo(() => {
    const classes = user?.children?.map((c) => c.className) || []
    return [...new Set(classes)]
  }, [user])

  // Filter options including "All Messages" and "Whole School"
  const filterOptions = ['all', 'Whole School', ...userClasses]

  // Filter messages by selected class
  const filteredMessages = useMemo(() => {
    if (!messages) return []
    if (selectedClassFilter === 'all') return messages
    if (selectedClassFilter === 'Whole School') {
      return messages.filter((m) => m.targetClass === 'Whole School')
    }
    return messages.filter(
      (m) => m.targetClass === selectedClassFilter || m.targetClass === 'Whole School'
    )
  }, [messages, selectedClassFilter])

  // Get the open pulse survey (show even if completed to display thank you message)
  const openPulse = useMemo(() => {
    return pulseData?.find((p) => p.status === 'OPEN')
  }, [pulseData])

  // Get today's schedule items (recurring for today's day + one-off for today's date)
  const todayString = new Date().toISOString().split('T')[0]
  const todayDayOfWeek = new Date().getDay()
  const todaysSchedule = useMemo(() => {
    if (!scheduleData) return []
    return scheduleData.filter((item) => {
      if (item.isRecurring && item.dayOfWeek === todayDayOfWeek) {
        return true
      }
      if (!item.isRecurring && item.date === todayString) {
        return true
      }
      return false
    })
  }, [scheduleData, todayDayOfWeek, todayString])

  // Get today's ECA activities
  const todaysEcaActivities = useMemo(() => {
    if (!ecaAllocations) return []
    const activities: Array<{
      studentName: string
      activityName: string
      timeSlot: string
      location?: string | null
      startTime?: string | null
      endTime?: string | null
    }> = []
    ecaAllocations.forEach(student => {
      student.allocations
        .filter(a => a.status === 'CONFIRMED' && a.dayOfWeek === todayDayOfWeek)
        .forEach(a => {
          activities.push({
            studentName: student.studentName,
            activityName: a.activityName,
            timeSlot: a.timeSlot === 'BEFORE_SCHOOL' ? 'Before School' : 'After School',
            location: a.location,
            startTime: a.startTime,
            endTime: a.endTime,
          })
        })
    })
    return activities.sort((a, b) => {
      if (a.timeSlot === 'Before School' && b.timeSlot !== 'Before School') return -1
      if (a.timeSlot !== 'Before School' && b.timeSlot === 'Before School') return 1
      return 0
    })
  }, [ecaAllocations, todayDayOfWeek])

  // Urgency summary: count outstanding forms nearing deadline across all messages
  const urgencySummary = useMemo(() => {
    if (!messages) return null
    const now = new Date()
    let count = 0
    for (const msg of messages) {
      // Outstanding means something left to answer — for a per-child form, a
      // child still waiting (see utils/perChildForm).
      if (!msg.form || !formProgress(msg.form).awaitingAnswer) continue
      if (!msg.form.expiresAt) continue
      const expires = new Date(msg.form.expiresAt)
      const diffDays = Math.ceil((expires.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      if (diffDays >= 0 && diffDays <= 3) count++
    }
    return count > 0 ? count : null
  }, [messages])

  // Events happening TODAY (school calendar — now Hub-sourced). Surfaced on the
  // "today" strip, taking over the role the retired one-off schedule items had.
  const todaysEvents = useMemo(() => {
    if (!events) return []
    return events
      .filter(e => e.date === todayString)
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
  }, [events, todayString])

  // Upcoming events — the rest of this week, excluding today (today has its own
  // block above, so we don't show the same event twice).
  const upcomingThisWeek = useMemo(() => {
    if (!events) return []
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    // End of this week (Sunday)
    const endOfWeek = new Date(now)
    endOfWeek.setDate(endOfWeek.getDate() + (7 - endOfWeek.getDay()))
    endOfWeek.setHours(23, 59, 59, 999)

    return events
      .filter(e => {
        const eventDate = new Date(e.date + 'T00:00:00')
        return eventDate > now && eventDate <= endOfWeek
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 3) // Show max 3
  }, [events])

  const formatEventDay = (dateStr: string) => {
    const date = new Date(dateStr + 'T00:00:00')
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const eventDay = new Date(date)
    eventDay.setHours(0, 0, 0, 0)
    const diffDays = Math.round((eventDay.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Tomorrow'
    return date.toLocaleDateString('en-GB', { weekday: 'long' })
  }

  const handleAcknowledge = async (messageId: string) => {
    await acknowledgeMessage(messageId)
    setMessages((prev) =>
      prev?.map((m) =>
        m.id === messageId
          ? { ...m, acknowledged: true, acknowledgmentCount: (m.acknowledgmentCount || 0) + 1 }
          : m
      ) || null
    )
  }

  // Unpinning is for this parent only. Applied straight away and put back if
  // the server refuses, so the card moves the moment it is tapped.
  const byFeedOrder = (a: Message, b: Message) =>
    Number(!!b.isPinned) - Number(!!a.isPinned) ||
    Number(!!b.isUrgent) - Number(!!a.isUrgent) ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()

  const handleUnpin = async (messageId: string) => {
    const setPinned = (pinned: boolean) =>
      setMessages(prev => prev?.map(m => (m.id === messageId ? { ...m, isPinned: pinned } : m)).sort(byFeedOrder) || null)
    setPinned(false)
    try {
      await api.messages.unpinForMe(messageId)
    } catch {
      setPinned(true)
    }
  }

  // Hiding is for this parent only, and never final: the card goes at once,
  // an Undo bar stays for a few seconds, and the post is on the Posts page
  // after that, marked hidden, with "Show in feed" on it.
  const [undo, setUndo] = useState<{ message: Message; failed: boolean } | null>(null)
  const pendingHide = useRef<Promise<unknown> | null>(null)
  const undoTimer = useRef<number | null>(null)

  const armUndoTimer = () => {
    if (undoTimer.current) window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000)
  }
  useEffect(() => () => { if (undoTimer.current) window.clearTimeout(undoTimer.current) }, [])

  const putBack = (message: Message) =>
    setMessages(prev => (prev ? [...prev.filter(m => m.id !== message.id), message].sort(byFeedOrder) : prev))

  const handleHide = (messageId: string) => {
    const message = messages?.find(m => m.id === messageId)
    if (!message) return
    setMessages(prev => prev?.filter(m => m.id !== messageId) || null)
    setUndo({ message, failed: false })
    armUndoTimer()
    const request = api.messages.hideForMe(messageId)
    pendingHide.current = request
    request.catch(() => {
      // Already undone: the post is back and there is nothing to report.
      if (pendingHide.current !== request) return
      // Refused (it started asking something) or offline: it comes back, and
      // the bar says so rather than leaving a parent thinking it went.
      putBack(message)
      setUndo({ message, failed: true })
      armUndoTimer()
    })
  }

  const handleUndoHide = async () => {
    if (!undo) return
    const { message } = undo
    setUndo(null)
    putBack(message)
    // Wait for the hide to land first, so the show cannot arrive before it.
    const hide = pendingHide.current
    pendingHide.current = null
    await hide?.catch(() => {})
    try {
      await api.messages.showForMe(message.id)
    } catch {
      // The post is back on screen; on the next load it would be hidden again.
      // The Posts page still has it, with "Show in feed".
    }
  }

  const handleFormResponse = async (formId: string, answers: Record<string, unknown>, studentId?: string) => {
    try {
      const result = await api.forms.respond(formId, answers, studentId)
      // Per-child: only this child is marked answered (see utils/perChildForm).
      setMessages(prev =>
        prev?.map(m =>
          m.form && m.form.id === formId ? { ...m, form: withAnswer(m.form, result, studentId) } : m
        ) || null
      )
    } catch {
      console.error('Failed to submit response')
    }
  }

  const handleToggleHeart = async (messageId: string) => {
    const result = await toggleHeart(messageId)
    setWeeklyMessage((prev) =>
      prev
        ? {
            ...prev,
            hasHearted: result.hearted,
            heartCount: result.hearted ? prev.heartCount + 1 : prev.heartCount - 1,
          }
        : null
    )
  }

  const getFilterLabel = (filter: string) => {
    if (filter === 'all') return t('dashboard.allMessages', 'All Messages')
    if (filter === 'Whole School') return t('messages.wholeSchool')
    return filter
  }

  const getAlertIcon = (alertType: string) => {
    switch (alertType) {
      case 'LOCKDOWN': return Shield
      case 'WEATHER': return Cloud
      case 'EARLY_DISMISSAL': return Clock
      case 'MEDICAL': return Heart
      case 'SECURITY': return Siren
      default: return AlertTriangle
    }
  }

  const getAlertBg = (severity: string) => {
    switch (severity) {
      case 'CRITICAL': return '#DC2626'
      case 'HIGH': return '#EA580C'
      case 'MEDIUM': return '#F59E0B'
      default: return '#DC2626'
    }
  }

  const getTimeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime()
    const minutes = Math.floor(diff / 60000)
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
  }

  // Group today's activities by child for the child-centric cards
  const childCards = useMemo(() => {
    // Prefer studentLinks (newer model), fall back to legacy children
    const studentLinks = user?.studentLinks || []
    const children = user?.children || []
    const allChildren: Array<{ id: string; name: string; className: string; teacherName?: string }> = []
    const seenNames = new Set<string>()
    // studentLinks first (newer model)
    studentLinks.forEach(l => {
      const name = l.studentName.trim()
      if (!seenNames.has(name)) {
        seenNames.add(name)
        allChildren.push({ id: l.studentId, name, className: l.className, teacherName: l.teacherName || undefined })
      }
    })
    // then legacy children, skipping duplicates by name
    children.forEach(c => {
      const name = c.name.trim()
      if (!seenNames.has(name)) {
        seenNames.add(name)
        allChildren.push({ id: c.id, name, className: c.className, teacherName: (c as any).teacherName })
      }
    })
    return allChildren.map(child => ({
      ...child,
      activities: todaysEcaActivities.filter(a => a.studentName === child.name),
      schedule: todaysSchedule.filter(item => {
        // Match schedule items to this child's class
        return !item.targetClass || item.targetClass === child.className || item.targetClass === 'Whole School'
      }),
      timetableItems: timetableToday?.find(c => c.studentId === child.id)?.items ?? [],
    }))
  }, [user, todaysEcaActivities, todaysSchedule, timetableToday])

  const CHILD_COLORS = [
    'linear-gradient(135deg, #5B8EC4, #7BA8D9)',
    'linear-gradient(135deg, #5BA97B, #7BC49A)',
    'linear-gradient(135deg, #C4506E, #D97A93)',
    'linear-gradient(135deg, #E8A54B, #F0C078)',
  ]

  const ACTIVITY_EMOJIS: Record<string, string> = {
    swimming: '\u{1F3CA}', football: '\u26BD', art: '\u{1F3A8}', drama: '\u{1F3AD}',
    music: '\u{1F3B5}', coding: '\u{1F4BB}', chess: '\u265F\uFE0F', gymnastics: '\u{1F938}',
    cricket: '\u{1F3CF}', tennis: '\u{1F3BE}', basketball: '\u{1F3C0}', dance: '\u{1F483}',
    choir: '\u{1F3A4}', science: '\u{1F52C}', reading: '\u{1F4DA}', yoga: '\u{1F9D8}',
  }

  const getActivityEmoji = (name: string) => {
    const lower = name.toLowerCase()
    for (const [key, emoji] of Object.entries(ACTIVITY_EMOJIS)) {
      if (lower.includes(key)) return emoji
    }
    return '\u2B50'
  }

  // Greeting based on time of day
  const hour = new Date().getHours()
  const greetingText = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const firstName = user?.name?.split(' ')[0] || ''

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="space-y-5">
      {/* Admin notices sit outside the feed, so without this a parent has no
          reason to look. Deliberately a nudge and not a summary — the whole
          point is that the content stays behind a tap. */}
      <AdminNoticesBar />

      {/* Emergency Alert Banners */}
      {isEnabled('emergencyAlertsEnabled') && activeAlerts && activeAlerts.length > 0 && activeAlerts.filter(a => !dismissedAlerts.has(a.id)).map(alert => {
        const AlertIcon = getAlertIcon(alert.type)
        const isResolved = alert.status === 'RESOLVED'
        const isDrill = !!alert.isDrill
        const isAcknowledged = alert.acknowledged || !!acknowledgedAlertMap[alert.id]
        const acknowledgedTime = acknowledgedAlertMap[alert.id] || alert.acknowledgedAt
        const bgColor = isResolved ? '#EDFAF2' : isDrill ? '#EFF6FF' : getAlertBg(alert.severity)
        const isCritical = alert.severity === 'CRITICAL' && !isResolved && !isDrill
        const drillTextColor = '#1E40AF'
        const drillBorderColor = '#BFDBFE'

        return (
          <div
            key={alert.id}
            className="rounded-[22px] p-4"
            style={{
              backgroundColor: bgColor,
              border: isResolved ? '1.5px solid rgba(91,169,123,0.25)' : isDrill ? `1.5px solid ${drillBorderColor}` : 'none',
              boxShadow: isResolved ? 'none' : isDrill ? '0 4px 20px rgba(30,64,175,0.08)' : '0 4px 20px rgba(0,0,0,0.12)',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 mt-0.5">
                {isCritical && (
                  <span className="relative flex h-3 w-3 mb-1 mx-auto">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
                  </span>
                )}
                <AlertIcon className="h-6 w-6" style={{ color: isResolved ? '#5BA97B' : isDrill ? drillTextColor : '#FFFFFF' }} />
              </div>
              <div className="flex-1 min-w-0">
                {isResolved && (
                  <button
                    onClick={() => dismissAlert(alert.id)}
                    className="float-right ml-2 w-7 h-7 rounded-full flex items-center justify-center hover:bg-black/5 transition-colors"
                    aria-label="Dismiss alert"
                  >
                    <X className="w-4 h-4" style={{ color: '#A8929A' }} />
                  </button>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  {isResolved && (
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase tracking-wide"
                      style={{ backgroundColor: 'rgba(91,169,123,0.15)', color: '#5BA97B' }}
                    >
                      Resolved
                    </span>
                  )}
                  {isDrill && !isResolved && (
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase tracking-wide"
                      style={{ backgroundColor: 'rgba(30,64,175,0.12)', color: drillTextColor }}
                    >
                      Drill
                    </span>
                  )}
                  <h3
                    className="font-extrabold text-lg"
                    style={{ color: isResolved ? '#2D2225' : isDrill ? drillTextColor : '#FFFFFF' }}
                  >
                    {alert.title}
                  </h3>
                </div>
                {isDrill && alert.drillName && !isResolved && (
                  <p className="text-sm font-bold mt-0.5" style={{ color: drillTextColor }}>
                    {alert.drillName}
                  </p>
                )}
                {isResolved ? (
                  <>
                    <p className="mt-1 text-sm leading-relaxed font-medium" style={{ color: '#5BA97B' }}>
                      This situation has been resolved. No further action is required.
                    </p>
                    <p className="text-xs mt-2 font-semibold" style={{ color: '#A8929A' }}>
                      {alert.type.replace('_', ' ')} &middot; Resolved {alert.resolvedAt ? getTimeAgo(alert.resolvedAt) : ''}
                    </p>
                  </>
                ) : isDrill ? (
                  <>
                    <p className="mt-1 text-sm leading-relaxed" style={{ color: drillTextColor, opacity: 0.85 }}>{alert.message}</p>
                    <p className="mt-1.5 text-xs leading-relaxed font-medium italic" style={{ color: drillTextColor, opacity: 0.7 }}>
                      This is a practice alert to test emergency communications
                    </p>
                    <p className="text-xs mt-2 font-semibold" style={{ color: drillTextColor, opacity: 0.55 }}>
                      {alert.type.replace('_', ' ')} &middot; Sent {getTimeAgo(alert.sentAt)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-white/90 mt-1 text-sm leading-relaxed">{alert.message}</p>
                    <p className="text-white/60 text-xs mt-2 font-semibold">
                      {alert.type.replace('_', ' ')} &middot; Sent {getTimeAgo(alert.sentAt)}
                    </p>
                  </>
                )}
                {/* Acknowledgment section */}
                {!isResolved && alert.requireAck && (
                  <div className="mt-3">
                    {isAcknowledged ? (
                      <div className="flex items-center gap-1.5">
                        <Check className="w-4 h-4" style={{ color: isDrill ? drillTextColor : '#FFFFFF' }} />
                        <span className="text-xs font-semibold" style={{ color: isDrill ? drillTextColor : 'rgba(255,255,255,0.8)' }}>
                          Acknowledged at {acknowledgedTime ? new Date(acknowledgedTime).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'just now'}
                        </span>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleAcknowledgeAlert(alert.id)}
                        disabled={acknowledgingAlerts.has(alert.id)}
                        className="px-4 py-2 rounded-xl text-sm font-bold transition-opacity disabled:opacity-60"
                        style={{
                          backgroundColor: '#FFFFFF',
                          color: isDrill ? drillTextColor : getAlertBg(alert.severity),
                        }}
                      >
                        {acknowledgingAlerts.has(alert.id)
                          ? 'Sending...'
                          : isDrill
                            ? 'Confirm Receipt'
                            : 'I Acknowledge This Alert'
                        }
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })}

      {/* Warm Greeting */}
      <div>
        {theme.logoUrl ? (
          <img
            src={theme.logoUrl}
            alt={theme.schoolName}
            style={{ height: '44px', borderRadius: '12px', objectFit: 'contain' }}
            onError={(e) => {
              e.currentTarget.onerror = null
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #C4506E, #E8785B)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: '20px',
              fontWeight: 800,
            }}
          >
            {theme.shortName?.charAt(0) || 'W'}
          </div>
        )}
        <h1 className="text-[28px] font-extrabold leading-tight mt-2" style={{ color: '#2D2225' }}>
          {greetingText}, {firstName} 👋
        </h1>
        <p className="text-[15px] font-medium mt-1" style={{ color: '#7A6469' }}>{todayFormatted}</p>
      </div>

      {/* A child's fixture today (or tomorrow, from the afternoon before), and
          any update the school has sent about one. Directly under the greeting:
          on match day, where to be and when is the first thing a parent needs.
          Only emergency alerts sit above it. Renders nothing otherwise. */}
      {isEnabled('activeScheduleEnabled') && <FixtureDay />}

      {/* A new weekly update, above everything the school did not write. It
          drops back to its usual place at the bottom after a few days — see
          `weeklyUpdateSlot`. */}
      {weeklyUpdateSlot === 'top' && weeklyUpdate}

      {/* Urgency Summary Banner */}
      {isEnabled('formsEnabled') && urgencySummary && (
        <div
          className="rounded-[22px] px-5 py-4 flex items-center gap-4"
          style={{ backgroundColor: '#FFF7EC', border: '1.5px solid rgba(232,165,75,0.25)' }}
        >
          <div
            className="w-[42px] h-[42px] rounded-[14px] flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'rgba(232,165,75,0.15)' }}
          >
            <span className="text-[22px]">&#9888;&#65039;</span>
          </div>
          <div>
            <h4 className="text-[15px] font-bold" style={{ color: '#8B5E0F' }}>
              {urgencySummary} form{urgencySummary > 1 ? 's' : ''} need{urgencySummary === 1 ? 's' : ''} your attention
            </h4>
            <p className="text-[13px] font-medium" style={{ color: '#B07A1B' }}>
              {t('dashboard.formsUrgent', { count: urgencySummary, defaultValue: `Due within 3 days` })}
            </p>
          </div>
        </div>
      )}

      {/* "Can they play?" A question the school is waiting on, so it sits with
          the other things that need a parent, not only on This Week. Renders
          nothing when no question is open. */}
      {isEnabled('activeScheduleEnabled') && <AvailabilityQuestions />}

      {/* Today at school — today's calendar events (Hub-sourced) */}
      {isEnabled('eventsEnabled') && todaysEvents.length > 0 && (
        <div className="bg-white rounded-[22px] overflow-hidden" style={{ border: '1.5px solid #F0E4E6' }}>
          <div className="p-[18px]">
            <p className="text-xs font-bold uppercase tracking-wider mb-[14px]" style={{ color: '#A8929A' }}>
              {t('dashboard.todayAtSchool', 'Today at school')}
            </p>
            <div className="space-y-2">
              {todaysEvents.map(event => (
                <div
                  key={event.id}
                  className="rounded-[16px] p-[14px] flex items-center gap-3"
                  style={{ backgroundColor: '#FFF8F4' }}
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                    style={{ backgroundColor: '#EDF4FC' }}
                  >
                    {'\u{1F4C5}'}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-[15px] font-bold truncate" style={{ color: '#2D2225' }}>{event.title}</h4>
                    {(event.time || event.location) && (
                      <p className="text-[13px] font-medium" style={{ color: '#7A6469' }}>
                        {[event.time, event.location].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Upcoming Events This Week */}
      {isEnabled('eventsEnabled') && upcomingThisWeek.length > 0 && (
        <Link
          to="/events"
          className="block overflow-hidden"
          style={{
            borderRadius: '22px',
            background: 'linear-gradient(135deg, #5B8EC4, #7BA8D9)',
            padding: '20px',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: '-15px',
              right: '-15px',
              width: '90px',
              height: '90px',
              borderRadius: '45px',
              background: 'rgba(255,255,255,0.08)',
            }}
          />
          <p
            className="text-[11px] font-bold uppercase tracking-widest mb-2"
            style={{ color: 'rgba(255,255,255,0.6)' }}
          >
            Coming up this week
          </p>
          <div className="space-y-2">
            {upcomingThisWeek.map((event, idx) => (
              <div key={event.id} className="flex items-center gap-3" style={{ position: 'relative', zIndex: 1 }}>
                <div
                  className="flex-shrink-0 text-center"
                  style={{
                    minWidth: '44px',
                    padding: '4px 8px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(255,255,255,0.18)',
                  }}
                >
                  <p className="text-[11px] font-bold text-white/70">{formatEventDay(event.date)}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-bold text-white truncate">{event.title}</p>
                  {event.time && (
                    <p className="text-[12px] font-medium text-white/70">{event.time}{event.location ? ` · ${event.location}` : ''}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
          {upcomingThisWeek.length === 1 && (
            <p className="text-[13px] font-semibold text-white/60 mt-2" style={{ position: 'relative', zIndex: 1 }}>
              Tap to view all events →
            </p>
          )}
        </Link>
      )}

      {/* Your Family's Day — Child-centric cards */}
      {(() => {
        const ecaOn = isEnabled('ecaEnabled')
        const scheduleOn = isEnabled('scheduleEnabled')
        if (childCards.length === 0) return null

        const hasAnythingToday = (c: (typeof childCards)[number]) =>
          (ecaOn && c.activities.length > 0) ||
          (scheduleOn && (c.timetableItems.length > 0 || c.schedule.length > 0))

        const heading = (
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#A8929A' }}>
            {t('dashboard.familyDay', "Your family's day")}
          </p>
        )

        // Nobody has anything: one line, rather than a stack of identical empty
        // cards. The section still renders at all, which is the point of the
        // change — a parent can see the app knows about every one of their
        // children, on a day when none of them needs to bring a thing.
        if (!childCards.some(hasAnythingToday)) {
          return (
            <>
              {heading}
              <div
                className="bg-white rounded-[22px] p-[18px] text-[13px] font-medium"
                style={{ border: '1.5px solid #F0E4E6', color: '#7A6469' }}
              >
                {t('dashboard.nothingToBringAnyone', 'Nothing to bring for anyone today')}
              </div>
            </>
          )
        }

        return (
        <>
          {heading}
          {childCards.map((child, idx) => {
            // EVERY child gets a card, including one whose day is empty. Cards
            // used to render only for a child with something on, which made a
            // three-child family show as two with nothing on screen to say why
            // — and for a class whose timetable Hub doesn't carry, that is
            // every day rather than a one-off.
            const empty = !hasAnythingToday(child)
            return (
              <div
                key={child.id}
                className="bg-white rounded-[22px] overflow-hidden"
                style={{ border: '1.5px solid #F0E4E6' }}
              >
                <div className="p-[18px]">
                  <div className="flex items-center gap-[14px] mb-[14px]">
                    <div
                      className="w-12 h-12 rounded-[16px] flex items-center justify-center text-white text-xl font-extrabold flex-shrink-0"
                      style={{ background: CHILD_COLORS[idx % CHILD_COLORS.length] }}
                    >
                      {child.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold" style={{ color: '#2D2225' }}>{child.name}</h3>
                      <span className="text-[13px] font-semibold" style={{ color: '#7A6469' }}>
                        {child.className}{child.teacherName ? ` \u00B7 ${child.teacherName}` : ''}
                      </span>
                    </div>
                  </div>
                  {/* Activities */}
                  {ecaOn && child.activities.map((activity, aIdx) => (
                    <div
                      key={aIdx}
                      className="rounded-[16px] p-[14px] flex items-center gap-3 mb-2"
                      style={{ backgroundColor: '#FFF8F4' }}
                    >
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                        style={{ backgroundColor: idx % 2 === 0 ? '#EDF4FC' : '#EDFAF2' }}
                      >
                        {getActivityEmoji(activity.activityName)}
                      </div>
                      <div>
                        <h4 className="text-[15px] font-bold" style={{ color: '#2D2225' }}>{activity.activityName}</h4>
                        <p className="text-[13px] font-medium" style={{ color: '#7A6469' }}>
                          {activity.startTime && activity.endTime
                            ? `${activity.startTime} - ${activity.endTime}`
                            : activity.timeSlot
                          }
                          {activity.location ? ` \u00B7 ${activity.location}` : ''}
                        </p>
                        <span
                          className="inline-block mt-1 px-[10px] py-[3px] rounded-lg text-[11px] font-bold uppercase tracking-wide"
                          style={{
                            backgroundColor: idx % 2 === 0 ? '#EDF4FC' : '#EDFAF2',
                            color: idx % 2 === 0 ? '#5B8EC4' : '#5BA97B',
                          }}
                        >
                          {activity.timeSlot}
                        </span>
                      </div>
                    </div>
                  ))}
                  {/* Timetable reminders (Hub-sourced) take priority over the legacy schedule when present */}
                  {scheduleOn && (child.timetableItems.length > 0 ? (
                    child.timetableItems.map((item, tIdx) => (
                      <div
                        key={`t-${tIdx}`}
                        className="rounded-[16px] p-[14px] flex items-center gap-3 mb-2"
                        style={{ backgroundColor: '#FFF8F4' }}
                      >
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                          style={{ backgroundColor: '#EDF4FC' }}
                        >
                          {item.emoji}
                        </div>
                        <div>
                          <h4 className="text-[15px] font-bold" style={{ color: '#2D2225' }}>{item.subject}</h4>
                          <p className="text-[13px] font-medium" style={{ color: '#7A6469' }}>
                            {item.reminder}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    /* Legacy schedule items — shown only when this child has no Hub timetable today */
                    child.schedule.map((item, sIdx) => (
                      <div
                        key={`s-${sIdx}`}
                        className="rounded-[16px] p-[14px] flex items-center gap-3 mb-2"
                        style={{ backgroundColor: '#FFF8F4' }}
                      >
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                          style={{ backgroundColor: '#EDF4FC' }}
                        >
                          {item.icon || '\u{1F4CB}'}
                        </div>
                        <div>
                          <h4 className="text-[15px] font-bold" style={{ color: '#2D2225' }}>{item.label}</h4>
                          <p className="text-[13px] font-medium" style={{ color: '#7A6469' }}>
                            {item.description || ''}
                          </p>
                        </div>
                      </div>
                    ))
                  ))}
                  {/* Deliberately "nothing to BRING", not "nothing on": these
                      items are reminder-gated (GET /timetable/today returns only
                      subjects with an active SubjectReminder), so a child with a
                      full day of Maths and English has no items at all. Saying
                      "nothing scheduled" would tell a parent their child has no
                      lessons. */}
                  {empty && (
                    <div
                      className="rounded-[16px] p-[14px] text-[13px] font-medium"
                      style={{ backgroundColor: '#FFF8F4', color: '#7A6469' }}
                    >
                      {t('dashboard.nothingToBring', 'Nothing to bring today')}
                    </div>
                  )}
                  {scheduleOn && (
                    <Link
                      to="/timetable"
                      className="flex items-center justify-center gap-1.5 mt-1 py-2 rounded-[14px] text-[13px] font-bold"
                      style={{ backgroundColor: '#FFF0F3', color: '#C4506E' }}
                    >
                      {t('dashboard.viewTimetable', 'View full timetable')} &rarr;
                    </Link>
                  )}
                </div>
              </div>
            )
          })}
        </>
        )
      })()}

      {/* Parents' evening. Above the promoted features because it is time-bound
          and they are not: a wave that opens at 18:00 is the one thing on this
          screen that stops being actionable.

          Nothing announced any of this before. A staggered opening rewarded
          whoever happened to have the app open at the right minute, and the
          parents who most need a fair shot at a slot were told nothing at all. */}
      {consultationSummary?.consultation && (
        <ConsultationCard summary={consultationSummary.consultation} />
      )}

      {/* A report released in the last 30 days that this parent hasn't opened
          from here. The side menu is where last year's live; this one should
          not need finding. */}
      <NewReportCard />

      {/* What the school is promoting. Deliberately a list of neutral cards
          rather than another hardcoded banner: services, and later activities
          and events, all reach parents through this one slot. Filtered
          server-side to what this parent's children are eligible for. */}
      {features.length > 0 && (
        <div className="space-y-3">
          {features.map((f) => (
            <Link
              key={f.id}
              to={f.href}
              className="block rounded-[22px] p-5 relative overflow-hidden"
              style={{ background: 'linear-gradient(135deg, #5B6EC4, #7C5BC4)' }}
            >
              <h3 className="text-[19px] font-extrabold text-white relative z-10">{f.title}</h3>
              {f.blurb && (
                <p className="text-sm font-medium text-white/90 relative z-10 mt-0.5">{f.blurb}</p>
              )}
              <div className="flex items-center gap-2 mt-[10px] relative z-10 flex-wrap">
                <span
                  className="inline-flex items-center px-[14px] py-1.5 rounded-xl text-[13px] font-bold text-white"
                  style={{ backgroundColor: 'rgba(255,255,255,0.22)' }}
                >
                  {f.ctaLabel}
                </span>
                {f.meta && <span className="text-[13px] font-semibold text-white/85">{f.meta}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* A calendar event moved. Small and dismissable by design: worth
          finding, not worth interrupting anyone for. */}
      <CalendarChangesStrip />

      {/* Parent Pulse Banner */}
      {isEnabled('pulseEnabled') && openPulse && (
        <PulseBanner
          pulse={openPulse}
          onStartSurvey={() => setShowPulseSurvey(true)}
        />
      )}

      {/* Messages Section */}
      {isEnabled('postsEnabled') && (
        <>
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: '#A8929A' }}>
            {t('messages.recentMessages', 'Recent messages')}
          </p>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-2">
            {filterOptions.map((filter) => (
              <button
                key={filter}
                onClick={() => setSelectedClassFilter(filter)}
                className="px-4 py-2 rounded-full text-sm font-bold transition-colors"
                style={
                  selectedClassFilter === filter
                    ? { backgroundColor: '#C4506E', color: '#FFFFFF' }
                    : { backgroundColor: '#FFFFFF', color: '#7A6469', border: '1.5px solid #F0E4E6' }
                }
              >
                {getFilterLabel(filter)}
              </button>
            ))}
          </div>

          {/* Message Cards */}
          <div className="space-y-4">
            {messagesLoading ? (
              <>
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </>
            ) : filteredMessages.length > 0 ? (
              filteredMessages.map((message) => (
                <SwipeToHide
                  key={message.id}
                  enabled={!!message.canHide}
                  onHide={() => handleHide(message.id)}
                >
                  <MessageCard
                    message={message}
                    onAcknowledge={handleAcknowledge}
                    onUnpin={handleUnpin}
                    onHide={handleHide}
                    onFormRespond={handleFormResponse}
                    classColors={classColorMap}
                  />
                </SwipeToHide>
              ))
            ) : (
              <p className="text-center py-8 font-medium" style={{ color: '#A8929A' }}>
                {t('dashboard.noMessages')}
              </p>
            )}

            {/* The dashboard shows what's current; older posts are still there,
                on their own page. Always offered, even when the feed is empty —
                an empty dashboard is exactly when a parent wonders where
                everything went. */}
            <Link
              to="/posts"
              className="flex items-center justify-center gap-1.5 w-full py-3 text-[13px] font-bold"
              style={{ color: '#7A6469' }}
            >
              {t('dashboard.olderPosts', 'Older posts')}
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </>
      )}

      {/* The weekly update, rendered in ONE of two places — see `weeklyUpdate`
          below for which and why. */}
      {weeklyUpdateSlot === 'bottom' && weeklyUpdate}

      {/* Weekly Message Modal */}
      {showWeeklyMessageModal && weeklyMessageData && (
        <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-[22px] max-w-2xl w-full max-h-[80vh] overflow-auto" style={{ border: '1.5px solid #F0E4E6' }}>
            <div className="p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-xl font-extrabold" style={{ color: '#2D2225' }}>
                    {weeklyMessageData.title}
                  </h3>
                  <p className="text-sm font-medium" style={{ color: '#7A6469' }}>
                    {t('principal.weekOf', { date: new Date(weeklyMessageData.weekOf).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    }) })}
                  </p>
                </div>
                <button
                  onClick={() => setShowWeeklyMessageModal(false)}
                  className="text-2xl w-10 h-10 flex items-center justify-center rounded-xl"
                  style={{ color: '#A8929A' }}
                >
                  &times;
                </button>
              </div>
              <div className="prose prose-sm max-w-none text-[15px] leading-relaxed" style={{ color: '#4A3A40' }}>
                <RichBody content={weeklyMessageData.content} />
              </div>
              <div className="mt-6 pt-4 flex items-center justify-between" style={{ borderTop: '1px solid #F0E4E6' }}>
                <button
                  onClick={() => handleToggleHeart(weeklyMessageData.id)}
                  className="flex items-center gap-2"
                  style={{
                    color: weeklyMessageData.hasHearted ? '#E05577' : '#A8929A',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '15px',
                    fontWeight: 700,
                  }}
                >
                  <span className="text-2xl">{weeklyMessageData.hasHearted ? '\u2764\uFE0F' : '\u{1F90D}'}</span>
                  <span>{weeklyMessageData.heartCount}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pulse Survey Modal */}
      {showPulseSurvey && openPulse && (
        <PulseSurveyModal
          pulse={openPulse}
          onClose={() => setShowPulseSurvey(false)}
          onComplete={() => {
            setShowPulseSurvey(false)
            refetchPulse()
          }}
        />
      )}

      {/* Just hidden: the quick way back from an accidental swipe. Sits above
          the tab bar. */}
      {undo && (
        <div
          role="status"
          className="fixed left-4 right-4 z-[60] flex items-center gap-3 px-4 py-3 shadow-lg"
          style={{
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)',
            borderRadius: '16px',
            backgroundColor: '#2D2225',
            color: '#FFFFFF',
          }}
        >
          <span className="flex-1 text-sm font-semibold">
            {undo.failed ? t('messages.hideFailed', "Couldn't hide that post") : t('messages.hidden', 'Post hidden')}
          </span>
          {!undo.failed && (
            <button
              type="button"
              onClick={handleUndoHide}
              className="text-sm font-extrabold px-2 py-1"
              style={{ color: '#F4B6C6' }}
            >
              {t('messages.undo', 'Undo')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * "You have notices to read." Nothing more.
 *
 * The count comes from notices newer than the parent's last visit to the
 * section; opening it clears the bar. Silent when there is nothing new and
 * silent when the count fails to load — a bar that cries wolf because a request
 * timed out is worse than no bar.
 */
function AdminNoticesBar() {
  const navigate = useNavigate()
  const { data } = useApi<{ count: number }>(() => api.adminNotices.unseenCount(), [])
  const count = data?.count ?? 0
  if (count === 0) return null

  return (
    <button
      onClick={() => navigate('/admin-notices')}
      className="w-full flex items-center gap-3 rounded-[22px] px-4 py-3 text-left"
      style={{ background: '#F3ECF6', border: '1px solid #E3D5E8' }}
    >
      <span
        className="flex items-center justify-center rounded-full flex-none"
        style={{ width: 34, height: 34, background: '#fff' }}
      >
        <ClipboardList size={17} color="#6A5570" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: '#3D2F42' }}>
          {count === 1 ? 'You have a new admin notice' : `You have ${count} new admin notices`}
        </span>
        <span className="block text-xs" style={{ color: '#6A5570' }}>
          From the clinic, accounts and other departments — tap to read.
        </span>
      </span>
      <ChevronRight size={18} color="#6A5570" className="flex-none" />
    </button>
  )
}
