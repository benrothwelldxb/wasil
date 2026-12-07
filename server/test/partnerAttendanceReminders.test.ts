import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

// Desk's reconciled attendance board: a pupil absent on the Hub register with
// nothing reported gets their guardians a reminder. What must hold: the answer
// says per pupil who it reached BEFORE dispatch, a family is never reminded
// twice for one day, a parent who has already told us is never nagged, and the
// tap opens the absence form for that child.

const prismaMock = {
  partnerToken: { findUnique: vi.fn(), update: vi.fn() },
  user: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  school: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  student: { findMany: vi.fn() },
  attendanceRequest: { findMany: vi.fn() },
  attendanceReminder: { findUnique: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
  ilsaLink: { findFirst: vi.fn() },
}
vi.mock('../src/services/prisma', () => ({ default: prismaMock }))
vi.mock('../src/services/firebase', () => ({ sendPushNotification: vi.fn(), removeInvalidTokens: vi.fn() }))
const sendNotification = vi.fn(async () => {})
vi.mock('../src/services/notify', () => ({ sendNotification, resolveAudienceParentIds: vi.fn() }))
vi.mock('../src/services/htmlSanitizer', () => ({ sanitizeRichText: (s: string) => s }))
vi.mock('../src/services/storage', () => ({ uploadFile: vi.fn(), generateKey: vi.fn() }))
vi.mock('../src/services/uploadValidation', () => ({ checkUpload: vi.fn() }))
vi.mock('../src/services/hubStaffActor', () => ({ resolveHubStaffMembership: vi.fn(async () => null) }))
vi.mock('../src/services/dateTime', async (orig) => ({
  ...(await orig<typeof import('../src/services/dateTime')>()),
  todayInTimezone: () => '2026-12-07',
}))

const { default: partnerRoutes, attendanceReminderWords, absenceFormRoute } = await import('../src/routes/partner')

function makeApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/partner', partnerRoutes)
  return app
}
const auth = (r: request.Test) => r.set('Authorization', 'Bearer cpk_secret')
const RECEPTION = { id: 'u-reception', role: 'STAFF', schoolId: 'sch-1', name: 'Amal Qanda' }
const BODY = { school_id: 'hub-sch', hub_user_id: 'hu-1', date: '2026-12-07', hub_pupil_ids: ['hp-1'] }
const post = (body: unknown) => auth(request(makeApp()).post('/api/partner/attendance/reminders')).send(body as object)

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.partnerToken.findUnique.mockResolvedValue({ id: 'pt-1', name: 'desk', revokedAt: null })
  prismaMock.partnerToken.update.mockResolvedValue({})
  prismaMock.user.findUnique.mockResolvedValue(RECEPTION)
  prismaMock.school.findFirst.mockResolvedValue({ id: 'sch-1', timezone: 'Asia/Dubai' })
  prismaMock.student.findMany.mockResolvedValue([
    { id: 'stu-1', hubPupilId: 'hp-1', firstName: 'Ada', parentLinks: [{ userId: 'p-1' }, { userId: 'p-2' }] },
  ])
  prismaMock.user.findMany.mockResolvedValue([{ id: 'p-1' }, { id: 'p-2' }])
  prismaMock.attendanceRequest.findMany.mockResolvedValue([])
  prismaMock.attendanceReminder.findUnique.mockResolvedValue(null)
  prismaMock.attendanceReminder.create.mockResolvedValue({ id: 'rem-1' })
  prismaMock.auditLog.create.mockResolvedValue({})
})

describe('POST /api/partner/attendance/reminders', () => {
  it('reminds the guardians, counting parents, and opens the absence form for that child', async () => {
    const res = await post(BODY)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ results: [{ hub_pupil_id: 'hp-1', sent: true, recipients: 2 }] })
    expect(prismaMock.attendanceReminder.create.mock.calls[0][0].data).toMatchObject({
      schoolId: 'sch-1', studentId: 'stu-1', date: '2026-12-07', sentById: 'u-reception', recipients: 2,
    })
    expect(sendNotification).toHaveBeenCalledTimes(1)
    const call = sendNotification.mock.calls[0][0] as Record<string, any>
    expect(call.type).toBe('ATTENDANCE_REMINDER')
    expect(call.target).toMatchObject({ schoolId: 'sch-1', parentUserIds: ['p-1', 'p-2'] })
    expect(call.data.route).toBe('/attendance?report=ABSENCE&student=stu-1&date=2026-12-07')
    expect(call.title).toBe('Is Ada at school today?')
  })

  it('does not nag a parent who has already reported', async () => {
    prismaMock.attendanceRequest.findMany.mockResolvedValue([{ studentId: 'stu-1' }])
    const res = await post(BODY)
    expect(res.body.results[0]).toEqual({ hub_pupil_id: 'hp-1', sent: false, recipients: 0, suppressed: 'already_reported' })
    expect(sendNotification).not.toHaveBeenCalled()
    // Early pickup is not a report that the child is out at registration.
    expect(prismaMock.attendanceRequest.findMany.mock.calls[0][0].where.type).toEqual({ in: ['ABSENCE', 'LATE_ARRIVAL'] })
  })

  it('reminds a family once per day, including when two clicks race', async () => {
    prismaMock.attendanceReminder.findUnique.mockResolvedValueOnce({ id: 'rem-0' })
    let res = await post(BODY)
    expect(res.body.results[0].suppressed).toBe('already_reminded')

    prismaMock.attendanceReminder.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'P2002' }))
    res = await post(BODY)
    expect(res.body.results[0].suppressed).toBe('already_reminded')
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('says why nobody was reached: unknown pupil, no guardians', async () => {
    prismaMock.student.findMany.mockResolvedValue([
      { id: 'stu-2', hubPupilId: 'hp-2', firstName: 'Ben', parentLinks: [] },
    ])
    const res = await post({ ...BODY, hub_pupil_ids: ['hp-1', 'hp-2', 'hp-1'] })
    expect(res.body.results).toEqual([
      { hub_pupil_id: 'hp-1', sent: false, recipients: 0, suppressed: 'unknown_pupil' },
      { hub_pupil_id: 'hp-2', sent: false, recipients: 0, suppressed: 'no_guardians' },
    ])
    expect(prismaMock.attendanceReminder.create).not.toHaveBeenCalled()
  })

  it('refuses staff from another school, and an unknown actor', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ ...RECEPTION, schoolId: 'sch-other' })
    expect((await post(BODY)).body.error).toBe('forbidden')
    prismaMock.user.findUnique.mockResolvedValue(null)
    expect((await post(BODY)).body.error).toBe('actor_not_known')
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('only reminds about today, and validates the list', async () => {
    expect((await post({ ...BODY, date: '2026-12-06' })).body.error).toBe('date_not_today')
    expect((await post({ ...BODY, hub_pupil_ids: [] })).status).toBe(400)
    expect((await post({ ...BODY, hub_pupil_ids: Array.from({ length: 201 }, (_, i) => `hp-${i}`) })).status).toBe(400)
  })
})

describe('the reminder a parent reads', () => {
  it('names the child, uses no pronoun, and falls back gracefully', () => {
    expect(attendanceReminderWords('Ada').body).toBe(
      "Ada wasn't in class at registration this morning and we haven't heard from you. If Ada is absent today, tap to let the school know.",
    )
    expect(attendanceReminderWords(' ').title).toBe('Is your child at school today?')
    expect(absenceFormRoute('stu-1', '2026-12-07')).toBe('/attendance?report=ABSENCE&student=stu-1&date=2026-12-07')
  })
})
