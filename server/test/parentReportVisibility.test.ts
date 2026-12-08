import { describe, it, expect, vi } from 'vitest'
import express from 'express'
import request from 'supertest'

/** A scheduled report does not exist for parents until its publishAt (CP-1). */
const prismaMock = {
  parentStudentLink: { findMany: vi.fn(async () => [{ studentId: 'stu-maya' }]) },
  studentReport: { findMany: vi.fn(async () => []) },
}
vi.mock('../src/services/prisma', () => ({ default: prismaMock }))
vi.mock('../src/services/storage', () => ({ uploadFile: vi.fn(), generateKey: vi.fn(), deleteFile: vi.fn(), extractKeyFromUrl: vi.fn() }))
vi.mock('../src/services/notify', () => ({ sendNotification: vi.fn() }))
vi.mock('../src/services/audit', () => ({ logAudit: vi.fn() }))
vi.mock('../src/middleware/auth', () => ({
  isAuthenticated: (req: any, _res: any, next: any) => { req.user = { id: 'parent-1', schoolId: 'school-1' }; next() },
  isAdmin: (_req: any, res: any) => res.status(403).end(),
}))

const { default: studentRoutes } = await import('../src/routes/students')

describe("a parent's reports list", () => {
  it('leaves out reports scheduled for later', async () => {
    const app = express()
    app.use('/api/students', studentRoutes)
    const res = await request(app).get('/api/students/reports/my-children')
    expect(res.status).toBe(200)
    const where = prismaMock.studentReport.findMany.mock.calls[0][0].where
    expect(where.studentId).toEqual({ in: ['stu-maya'] })
    expect(where.OR).toEqual([{ publishAt: null }, { publishAt: { lte: expect.any(Date) } }])
  })

  // The dashboard's "new report" card counts from release, not delivery: a
  // report Passport sent a week early is new on the day parents can see it.
  it('dates each report from when parents could first see it', async () => {
    const base = {
      studentId: 'stu-maya', fileName: 'r.pdf', fileUrl: 'u', fileSize: 1, reportType: 'REPORT_CARD',
      reportPeriod: null, academicYear: null, title: null,
      student: { firstName: 'Maya', lastName: 'K', class: { name: 'Y2' } },
    }
    prismaMock.studentReport.findMany.mockResolvedValueOnce([
      { ...base, id: 'sched', createdAt: new Date('2026-12-01T00:00:00Z'), publishAt: new Date('2026-12-07T05:00:00Z') },
      { ...base, id: 'now', createdAt: new Date('2026-12-02T00:00:00Z'), publishAt: null },
    ] as never)
    const app = express()
    app.use('/api/students', studentRoutes)
    const res = await request(app).get('/api/students/reports/my-children')
    expect(res.body.map((r: { releasedAt: string }) => r.releasedAt)).toEqual([
      '2026-12-07T05:00:00.000Z', '2026-12-02T00:00:00.000Z',
    ])
  })
})
