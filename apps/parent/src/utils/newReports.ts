import type { StudentReport } from '@wasil/shared'

/** How long a released report counts as "new" on the dashboard. */
export const NEW_REPORT_DAYS = 30

/**
 * The reports the dashboard should put in front of a parent: released in the
 * last NEW_REPORT_DAYS, and after the newest one they have already opened or
 * dismissed from the dashboard. Newest first.
 *
 * Remembering the newest release seen, not a list of ids, is the same rule as
 * the calendar-changes strip: a later report brings the card back, and the
 * ones already seen don't return with it.
 */
export function newReportsFor(
  reports: StudentReport[],
  seenUpTo: string | null,
  now: Date = new Date(),
): StudentReport[] {
  const cutoff = now.getTime() - NEW_REPORT_DAYS * 24 * 60 * 60 * 1000
  return reports
    .map((r) => ({ r, at: r.releasedAt ?? r.createdAt }))
    .filter(({ at }) => {
      const t = Date.parse(at)
      return !Number.isNaN(t) && t >= cutoff && t <= now.getTime() && (!seenUpTo || at > seenUpTo)
    })
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .map(({ r }) => r)
}

/** "Term 1 Report", whatever the sending app gave it to work with. */
export function reportLabel(r: StudentReport): string {
  return r.title || r.reportPeriod || (r.reportType === 'REPORT_CARD' ? 'Report card' : 'Report')
}
