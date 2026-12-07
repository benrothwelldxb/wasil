import { describe, it, expect } from 'vitest'
import { absencePrefillFrom } from './absencePrefill'

const q = (s: string) => new URLSearchParams(s)

describe('the absence form a reminder opens', () => {
  it('fills in the child and the day', () => {
    expect(absencePrefillFrom(q('report=ABSENCE&student=stu-1&date=2026-12-07'), ['stu-1', 'stu-2']))
      .toEqual({ studentId: 'stu-1', date: '2026-12-07' })
  })

  it('never opens a form for a child who is not this parent\'s', () => {
    expect(absencePrefillFrom(q('report=ABSENCE&student=stu-9&date=2026-12-07'), ['stu-1'])).toBeNull()
  })

  it('opens the page as normal when the link is not a reminder or is malformed', () => {
    expect(absencePrefillFrom(q(''), ['stu-1'])).toBeNull()
    expect(absencePrefillFrom(q('report=LATE_ARRIVAL&student=stu-1&date=2026-12-07'), ['stu-1'])).toBeNull()
    expect(absencePrefillFrom(q('report=ABSENCE&student=stu-1&date=tomorrow'), ['stu-1'])).toBeNull()
    expect(absencePrefillFrom(q('report=ABSENCE&student=stu-1&date=2026-13-45'), ['stu-1'])).toBeNull()
  })
})
