import { describe, it, expect } from 'vitest'
import type { StudentReport } from '@wasil/shared'
import { newReportsFor, reportLabel } from './newReports'

const rep = (id: string, releasedAt: string, extra: Partial<StudentReport> = {}): StudentReport => ({
  id, studentId: 's1', studentName: 'Ada Koy', className: 'Y3 Blue', fileName: 'r.pdf', fileUrl: 'https://x/r.pdf',
  fileSize: 1, reportType: 'REPORT_CARD', createdAt: '2026-11-01T00:00:00.000Z', releasedAt, ...extra,
})
const NOW = new Date('2026-12-08T08:00:00.000Z')

describe('which reports the dashboard puts in front of a parent', () => {
  it('shows reports released in the last 30 days, newest first', () => {
    const out = newReportsFor([
      rep('old', '2026-10-01T00:00:00.000Z'),
      rep('a', '2026-12-01T00:00:00.000Z'),
      rep('b', '2026-12-07T00:00:00.000Z'),
    ], null, NOW)
    expect(out.map((r) => r.id)).toEqual(['b', 'a'])
  })

  it('hides what the parent has seen, but a later report brings the card back', () => {
    const reports = [rep('a', '2026-12-01T00:00:00.000Z'), rep('b', '2026-12-07T00:00:00.000Z')]
    expect(newReportsFor(reports, '2026-12-07T00:00:00.000Z', NOW)).toEqual([])
    expect(newReportsFor(reports, '2026-12-01T00:00:00.000Z', NOW).map((r) => r.id)).toEqual(['b'])
  })

  it('never shows a report from the future', () => {
    expect(newReportsFor([rep('later', '2026-12-09T00:00:00.000Z')], null, NOW)).toEqual([])
  })

  it('labels a report by title, then period, then type', () => {
    expect(reportLabel(rep('a', '', { title: 'Autumn Report', reportPeriod: 'Term 1' }))).toBe('Autumn Report')
    expect(reportLabel(rep('a', '', { reportPeriod: 'Term 1' }))).toBe('Term 1')
    expect(reportLabel(rep('a', ''))).toBe('Report card')
  })
})
