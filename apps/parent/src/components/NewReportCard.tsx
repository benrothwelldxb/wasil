import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText, X } from 'lucide-react'
import { useApi } from '@wasil/shared'
import * as api from '@wasil/shared'
import type { StudentReport } from '@wasil/shared'
import { newReportsFor, reportLabel } from '../utils/newReports'

/**
 * "Ada's report is here" — on the dashboard while a report is new.
 *
 * Reports were only under My Child → Reports in the side menu, which is fine
 * for finding last year's and poor for the one that arrived this morning: a
 * parent who swiped the notification away had nowhere obvious to look.
 *
 * Shown for 30 days after release, until the parent opens it from here or
 * dismisses it. Seen-ness is per device (like the calendar-changes strip) —
 * opening it on a phone does not clear it on a laptop, which costs one extra
 * tap at worst. One new report opens the file itself; several open the list.
 */
const SEEN_KEY = 'reportsSeenUpTo'

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

const firstName = (full: string) => full.trim().split(/\s+/)[0] || full

export function NewReportCard() {
  const { data } = useApi<StudentReport[]>(() => api.students.myChildrenReports(), [])
  const [seenUpTo, setSeenUpTo] = useState<string | null>(() => readSeen())

  const fresh = newReportsFor(data ?? [], seenUpTo)
  if (fresh.length === 0) return null

  const newest = fresh[0].releasedAt ?? fresh[0].createdAt
  const markSeen = () => {
    try {
      localStorage.setItem(SEEN_KEY, newest)
    } catch {
      // Storage unavailable: it still goes for this visit.
    }
    setSeenUpTo(newest)
  }

  const one = fresh.length === 1 ? fresh[0] : null
  const children = [...new Set(fresh.map((r) => firstName(r.studentName)))]
  const title = one
    ? `${firstName(one.studentName)}’s report is here`
    : `${fresh.length} new reports`
  const blurb = one
    ? `${reportLabel(one)}${one.className ? ` · ${one.className}` : ''}`
    : `For ${children.join(', ').replace(/, ([^,]*)$/, ' and $1')}`

  const body = (
    <>
      <div className="flex items-start gap-3 relative z-10 pr-8">
        <FileText className="w-6 h-6 text-white flex-shrink-0 mt-0.5" />
        <div className="min-w-0">
          <h3 className="text-[19px] font-extrabold text-white">{title}</h3>
          <p className="text-sm font-medium text-white/90 mt-0.5 truncate">{blurb}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-[10px] relative z-10">
        <span
          className="inline-flex items-center px-[14px] py-1.5 rounded-xl text-[13px] font-bold text-white"
          style={{ backgroundColor: 'rgba(255,255,255,0.22)' }}
        >
          {one ? 'Open report' : 'See reports'}
        </span>
      </div>
    </>
  )

  const cardClass = 'block rounded-[22px] p-5 relative overflow-hidden'
  const cardStyle = { background: 'linear-gradient(135deg, #C4506E, #8E3A5E)' }

  return (
    <div className="relative">
      {one ? (
        <a href={one.fileUrl} target="_blank" rel="noopener noreferrer" onClick={markSeen} className={cardClass} style={cardStyle}>
          {body}
        </a>
      ) : (
        <Link to="/report-cards" onClick={markSeen} className={cardClass} style={cardStyle}>
          {body}
        </Link>
      )}
      <button
        onClick={markSeen}
        className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full text-white/85 z-20"
        aria-label="Dismiss new report"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
