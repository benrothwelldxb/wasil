import { Router, Request, Response } from 'express'
import multer from 'multer'
import prisma from '../services/prisma.js'
import { isAdmin, isAuthenticated } from '../middleware/auth.js'
import { logAudit } from '../services/audit.js'
import { uploadFile, generateKey, deleteFile, extractKeyFromUrl } from '../services/storage.js'
import { deleteReportsForStudents } from '../services/studentReportFiles.js'
import { parentVisibleReportWhere, isVisibleToParents } from '../services/studentReportRelease.js'

const router = Router()

// List students with search, filter by class, pagination
router.get('/', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { search, classId, page = '1', limit = '50' } = req.query

    const pageNum = parseInt(page as string, 10)
    const limitNum = Math.min(parseInt(limit as string, 10), 100)
    const skip = (pageNum - 1) * limitNum

    // Test Students and pupils who have left are both hidden from
    // staff-facing management lists — a leaver is no longer one of the school's
    // pupils, and the roster sync marks them from Hub's own word.
    const where: Record<string, unknown> = { schoolId: user.schoolId, isTest: false, leftAt: null }

    if (classId) {
      where.classId = classId
    }

    if (search) {
      const searchStr = search as string
      where.OR = [
        { firstName: { contains: searchStr, mode: 'insensitive' } },
        { lastName: { contains: searchStr, mode: 'insensitive' } },
        { externalId: { contains: searchStr, mode: 'insensitive' } },
      ]
    }

    const [students, total] = await Promise.all([
      prisma.student.findMany({
        where,
        include: {
          class: { select: { id: true, name: true } },
          _count: { select: { parentLinks: true } },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip,
        take: limitNum,
      }),
      prisma.student.count({ where }),
    ])

    res.json({
      students: students.map(s => ({
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        fullName: `${s.firstName} ${s.lastName}`,
        externalId: s.externalId,
        allergies: s.allergies ? (JSON.parse(s.allergies) as string[]) : [],
        medicalNotes: s.medicalNotes,
        classId: s.classId,
        className: s.class.name,
        parentCount: s._count.parentLinks,
        fromHub: s.hubPupilId != null,
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    })
  } catch (error) {
    console.error('Error fetching students:', error)
    res.status(500).json({ error: 'Failed to fetch students' })
  }
})

// Search students for autocomplete
router.get('/search', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { q, classId, limit = '20' } = req.query

    if (!q || (q as string).length < 2) {
      return res.json([])
    }

    const limitNum = Math.min(parseInt(limit as string, 10), 50)
    const searchStr = q as string

    const where: Record<string, unknown> = {
      schoolId: user.schoolId,
      isTest: false, // hide Test Students from staff autocomplete
      leftAt: null,  // and pupils who have left — not someone to pick today
      OR: [
        { firstName: { contains: searchStr, mode: 'insensitive' } },
        { lastName: { contains: searchStr, mode: 'insensitive' } },
        { externalId: { contains: searchStr, mode: 'insensitive' } },
      ],
    }

    if (classId) {
      where.classId = classId
    }

    const students = await prisma.student.findMany({
      where,
      include: {
        class: { select: { name: true } },
        _count: { select: { parentLinks: true } },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: limitNum,
    })

    res.json(
      students.map(s => ({
        id: s.id,
        fullName: `${s.firstName} ${s.lastName}`,
        className: s.class.name,
        hasParent: s._count.parentLinks > 0,
      }))
    )
  } catch (error) {
    console.error('Error searching students:', error)
    res.status(500).json({ error: 'Failed to search students' })
  }
})

// =====================
// Test Data Seeding (must be before /:id routes)
// =====================

import { seedTestData, clearTestData, getTestDataStats } from '../services/seed.js'

// Get test data statistics
router.get('/seed/stats', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const stats = await getTestDataStats(user.schoolId)
    res.json(stats)
  } catch (error) {
    console.error('Error getting seed stats:', error)
    res.status(500).json({ error: 'Failed to get seed statistics' })
  }
})

// Seed test students and parents
router.post('/seed', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { studentsPerClass = 10, includeEcaActivities = false, includeEcaSelections = false } = req.body

    const result = await seedTestData(user.schoolId, {
      studentsPerClass: Math.min(studentsPerClass, 30), // Cap at 30 per class
      includeEcaActivities,
      includeEcaSelections,
    })

    logAudit({
      req,
      action: 'CREATE',
      resourceType: 'STUDENT',
      resourceId: 'seed',
      metadata: { type: 'seed', ...result },
    })

    res.json(result)
  } catch (error: any) {
    console.error('Error seeding test data:', error)
    res.status(500).json({ error: error.message || 'Failed to seed test data' })
  }
})

// Clear test students and parents
router.delete('/seed', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const result = await clearTestData(user.schoolId)

    logAudit({
      req,
      action: 'DELETE',
      resourceType: 'STUDENT',
      resourceId: 'seed',
      metadata: { type: 'seed-clear', ...result },
    })

    res.json(result)
  } catch (error) {
    console.error('Error clearing test data:', error)
    res.status(500).json({ error: 'Failed to clear test data' })
  }
})

// ==========================================
// Student Report Cards
// ==========================================

const reportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true)
    else cb(new Error('Only PDF files are allowed'))
  },
})

/** What an admin sees beyond a parent: where a report came from, and whether
 *  parents can see it yet. `scheduledFor` is set only while it is hidden. */
function adminReportExtras(r: { title: string | null; sourceApp: string | null; publishAt: Date | null }) {
  return {
    title: r.title,
    sourceApp: r.sourceApp,
    scheduledFor: r.publishAt && !isVisibleToParents(r) ? r.publishAt.toISOString() : null,
  }
}

// Bulk upload report cards (admin) - matched by UPN filename
router.post('/reports/bulk', isAdmin, reportUpload.array('files', 200), async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const files = req.files as Express.Multer.File[]
    const { reportPeriod, academicYear, reportType } = req.body

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' })
    }

    // Get all students with externalId for this school (Test Students excluded —
    // report cards are never matched/uploaded to them).
    const students = await prisma.student.findMany({
      where: { schoolId: user.schoolId, externalId: { not: null }, isTest: false },
      select: { id: true, firstName: true, lastName: true, externalId: true },
    })

    const studentByUPN = new Map(students.map(s => [s.externalId!.toLowerCase(), s]))

    const matched: Array<{ studentId: string; studentName: string; fileName: string }> = []
    const unmatchedFiles: string[] = []

    for (const file of files) {
      // Smart UPN matching: search for any known UPN anywhere in the filename
      // Supports: "A123456789.pdf", "A123456789 Ben Report T1.pdf", "Report_A123456789_Term1.pdf"
      const filenameLower = file.originalname.replace(/\.pdf$/i, '').toLowerCase()
      let student: typeof students[number] | undefined

      // Try exact match first (whole filename minus .pdf)
      student = studentByUPN.get(filenameLower.trim())

      // If no exact match, search for any UPN within the filename
      if (!student) {
        for (const [upn, s] of studentByUPN) {
          if (filenameLower.includes(upn)) {
            student = s
            break
          }
        }
      }

      if (!student) {
        unmatchedFiles.push(file.originalname)
        continue
      }

      // Upload to R2
      const key = generateKey('report-cards', file.originalname)
      const fileUrl = await uploadFile(file.buffer, key, file.mimetype)

      // Create report record
      await prisma.studentReport.create({
        data: {
          studentId: student.id,
          schoolId: user.schoolId,
          fileName: file.originalname,
          fileUrl,
          fileSize: file.size,
          reportType: reportType || 'REPORT_CARD',
          reportPeriod: reportPeriod || null,
          academicYear: academicYear || null,
          uploadedById: user.id,
        },
      })

      matched.push({
        studentId: student.id,
        studentName: `${student.firstName} ${student.lastName}`,
        fileName: file.originalname,
      })
    }

    logAudit({ req, action: 'CREATE', resourceType: 'STUDENT' as any, resourceId: 'reports-bulk', metadata: { matched: matched.length, unmatched: unmatchedFiles.length } })

    res.json({
      matched: matched.length,
      unmatched: unmatchedFiles.length,
      unmatchedFiles,
      reports: matched,
    })
  } catch (error) {
    console.error('Error bulk uploading report cards:', error)
    res.status(500).json({ error: 'Failed to upload report cards' })
  }
})

// List all reports for the school (admin). Paginated — over multiple
// academic years this set can easily reach 10k+ rows.
router.get('/reports/all', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { page = '1', limit = '50', academicYear } = req.query
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1)
    const limitNum = Math.min(200, Math.max(1, parseInt(limit as string, 10) || 50))
    const skip = (pageNum - 1) * limitNum

    // Test Students never have report cards; exclude defensively so the staff
    // report roster stays clean.
    const where: Record<string, unknown> = { schoolId: user.schoolId, student: { isTest: false } }
    if (academicYear) where.academicYear = academicYear as string

    const [reports, total] = await Promise.all([
      prisma.studentReport.findMany({
        where,
        include: { student: { select: { firstName: true, lastName: true, class: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
      prisma.studentReport.count({ where }),
    ])

    res.json({
      reports: reports.map(r => ({
        id: r.id,
        studentId: r.studentId,
        studentName: `${r.student.firstName} ${r.student.lastName}`,
        className: r.student.class.name,
        fileName: r.fileName,
        fileUrl: r.fileUrl,
        fileSize: r.fileSize,
        reportType: r.reportType,
        reportPeriod: r.reportPeriod,
        academicYear: r.academicYear,
        ...adminReportExtras(r),
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    })
  } catch (error) {
    console.error('Error fetching all reports:', error)
    res.status(500).json({ error: 'Failed to fetch reports' })
  }
})

// Get my children's reports (parent)
router.get('/reports/my-children', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const user = req.user!

    // Get parent's student links — only the children whose reports the school
    // sends to this parent. A separated parent the school has switched off
    // (Hub's receivesReports) sees none of that child's reports, while still
    // seeing everything else about them.
    const links = await prisma.parentStudentLink.findMany({
      where: { userId: user.id, receivesReports: true },
      select: { studentId: true },
    })

    const studentIds = links.map(l => l.studentId)

    if (studentIds.length === 0) {
      return res.json([])
    }

    const reports = await prisma.studentReport.findMany({
      // A scheduled report does not exist for parents until its time.
      where: { studentId: { in: studentIds }, ...parentVisibleReportWhere() },
      include: { student: { select: { firstName: true, lastName: true, class: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    })

    res.json(reports.map(r => ({
      id: r.id,
      studentId: r.studentId,
      studentName: `${r.student.firstName} ${r.student.lastName}`,
      className: r.student.class.name,
      fileName: r.fileName,
      fileUrl: r.fileUrl,
      fileSize: r.fileSize,
      reportType: r.reportType,
      reportPeriod: r.reportPeriod,
      academicYear: r.academicYear,
      title: r.title,
      createdAt: r.createdAt.toISOString(),
      // When parents could first see it: a scheduled report is new on the day
      // it is released, not the day the sending app delivered it.
      releasedAt: (r.publishAt ?? r.createdAt).toISOString(),
    })))
  } catch (error) {
    console.error('Error fetching children reports:', error)
    res.status(500).json({ error: 'Failed to fetch reports' })
  }
})

// Delete a report (admin)
router.delete('/reports/:reportId', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { reportId } = req.params

    const report = await prisma.studentReport.findFirst({
      where: { id: reportId, schoolId: user.schoolId },
    })

    if (!report) {
      return res.status(404).json({ error: 'Report not found' })
    }

    // THE FILE GOES FIRST, THEN THE ROW. The order is the whole fix.
    //
    // This deleted the row and left the object. The key is a random uuid behind
    // a public URL, so it is not enumerable — but it stays fetchable forever by
    // anyone who ever held the link, and the case that matters is not tidiness.
    // It is a report uploaded against the WRONG CHILD: an admin deletes it, and
    // the wrong parent who already opened it keeps a working link to another
    // family's child indefinitely. Deleting the row removes the only record
    // that the file exists while leaving the file.
    //
    // NOT SWALLOWED. If the object cannot be removed, this fails and the row
    // survives, so the report is still listed and the delete can be retried.
    // Catching the error and carrying on would reproduce the original bug with
    // more steps: the pointer gone, the file live, and nobody any the wiser.
    // S3 DeleteObject succeeds on a key that is already absent, so a genuine
    // throw here is a real failure and not an idempotent re-delete.
    //
    // A null key is a legacy local path with no object to remove, which is a
    // completed deletion rather than a failed one.
    const key = extractKeyFromUrl(report.fileUrl)
    if (key) await deleteFile(key)

    await prisma.studentReport.delete({ where: { id: reportId } })

    logAudit({ req, action: 'DELETE', resourceType: 'STUDENT' as any, resourceId: reportId, metadata: { fileName: report.fileName } })

    res.json({ message: 'Report deleted' })
  } catch (error) {
    console.error('Error deleting report:', error)
    res.status(500).json({ error: 'Failed to delete report' })
  }
})

// Get single student
router.get('/:id', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { id } = req.params

    const student = await prisma.student.findFirst({
      where: { id, schoolId: user.schoolId },
      include: {
        class: { select: { id: true, name: true } },
        parentLinks: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    })

    if (!student) {
      return res.status(404).json({ error: 'Student not found' })
    }

    res.json({
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      fullName: `${student.firstName} ${student.lastName}`,
      externalId: student.externalId,
      allergies: student.allergies ? (JSON.parse(student.allergies) as string[]) : [],
      medicalNotes: student.medicalNotes,
      classId: student.classId,
      className: student.class.name,
      parentCount: student.parentLinks.length,
      parents: student.parentLinks.map(pl => ({
        id: pl.user.id,
        name: pl.user.name,
        email: pl.user.email,
        linkedAt: pl.createdAt,
      })),
    })
  } catch (error) {
    console.error('Error fetching student:', error)
    res.status(500).json({ error: 'Failed to fetch student' })
  }
})

// Get reports for a student (admin)
router.get('/:id/reports', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { id } = req.params

    const student = await prisma.student.findFirst({
      where: { id, schoolId: user.schoolId },
    })

    if (!student) {
      return res.status(404).json({ error: 'Student not found' })
    }

    const reports = await prisma.studentReport.findMany({
      where: { studentId: id },
      include: { student: { select: { firstName: true, lastName: true, class: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    })

    res.json(reports.map(r => ({
      id: r.id,
      studentId: r.studentId,
      studentName: `${r.student.firstName} ${r.student.lastName}`,
      className: r.student.class.name,
      fileName: r.fileName,
      fileUrl: r.fileUrl,
      fileSize: r.fileSize,
      reportType: r.reportType,
      reportPeriod: r.reportPeriod,
      academicYear: r.academicYear,
      ...adminReportExtras(r),
      createdAt: r.createdAt.toISOString(),
    })))
  } catch (error) {
    console.error('Error fetching student reports:', error)
    res.status(500).json({ error: 'Failed to fetch reports' })
  }
})

// Create single student
router.post('/', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { firstName, lastName, externalId, classId, allergies, medicalNotes } = req.body

    if (!firstName?.trim() || !lastName?.trim()) {
      return res.status(400).json({ error: 'First name and last name are required' })
    }

    if (!classId) {
      return res.status(400).json({ error: 'Class ID is required' })
    }

    // Validate class belongs to this school
    const cls = await prisma.class.findFirst({
      where: { id: classId, schoolId: user.schoolId },
    })

    if (!cls) {
      return res.status(400).json({ error: 'Invalid class ID' })
    }

    // Check for duplicate externalId in same school
    if (externalId?.trim()) {
      const existing = await prisma.student.findUnique({
        where: { schoolId_externalId: { schoolId: user.schoolId, externalId: externalId.trim() } },
      })
      if (existing) {
        return res.status(400).json({ error: 'A student with this external ID already exists' })
      }
    }

    const student = await prisma.student.create({
      data: {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        externalId: externalId?.trim() || null,
        allergies: Array.isArray(allergies) && allergies.length ? JSON.stringify(allergies) : null,
        medicalNotes: medicalNotes?.trim() || null,
        classId,
        schoolId: user.schoolId,
      },
      include: {
        class: { select: { id: true, name: true } },
      },
    })

    logAudit({
      req,
      action: 'CREATE',
      resourceType: 'STUDENT',
      resourceId: student.id,
      metadata: { firstName: student.firstName, lastName: student.lastName, className: cls.name },
    })

    res.status(201).json({
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      fullName: `${student.firstName} ${student.lastName}`,
      externalId: student.externalId,
      classId: student.classId,
      className: student.class.name,
      parentCount: 0,
    })
  } catch (error) {
    console.error('Error creating student:', error)
    res.status(500).json({ error: 'Failed to create student' })
  }
})

// Bulk import students from CSV
router.post('/bulk', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { students: studentsData } = req.body

    if (!Array.isArray(studentsData) || studentsData.length === 0) {
      return res.status(400).json({ error: 'Students array is required' })
    }

    // Get all unique class names
    const classNames = [...new Set(studentsData.map((s: { className: string }) => s.className).filter(Boolean))]
    const classes = await prisma.class.findMany({
      where: { schoolId: user.schoolId, name: { in: classNames } },
    })

    const classNameToId = new Map(classes.map(c => [c.name, c.id]))

    // Validate all class names exist
    const missingClasses = classNames.filter(name => !classNameToId.has(name))
    if (missingClasses.length > 0) {
      return res.status(400).json({
        error: 'Some class names not found',
        missingClasses,
      })
    }

    const created: Array<{ id: string; firstName: string; lastName: string; className: string }> = []
    const errors: string[] = []
    let skipped = 0

    for (const s of studentsData) {
      try {
        const firstName = s.firstName?.trim()
        const lastName = s.lastName?.trim()
        const className = s.className?.trim()
        const externalId = s.externalId?.trim() || null

        if (!firstName || !lastName) {
          errors.push(`Missing name: ${JSON.stringify(s)}`)
          skipped++
          continue
        }

        if (!className || !classNameToId.has(className)) {
          errors.push(`Invalid class "${className}" for ${firstName} ${lastName}`)
          skipped++
          continue
        }

        // Check for duplicate externalId
        if (externalId) {
          const existing = await prisma.student.findUnique({
            where: { schoolId_externalId: { schoolId: user.schoolId, externalId } },
          })
          if (existing) {
            errors.push(`Duplicate external ID "${externalId}" for ${firstName} ${lastName}`)
            skipped++
            continue
          }
        }

        const student = await prisma.student.create({
          data: {
            firstName,
            lastName,
            externalId,
            classId: classNameToId.get(className)!,
            schoolId: user.schoolId,
          },
        })

        created.push({
          id: student.id,
          firstName: student.firstName,
          lastName: student.lastName,
          className,
        })
      } catch (err) {
        console.error(`Error creating student:`, err)
        errors.push(`Failed to create ${s.firstName} ${s.lastName}`)
        skipped++
      }
    }

    logAudit({
      req,
      action: 'CREATE',
      resourceType: 'STUDENT',
      resourceId: 'bulk',
      metadata: { count: created.length },
    })

    res.status(201).json({
      created: created.length,
      skipped,
      students: created,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error) {
    console.error('Error bulk importing students:', error)
    res.status(500).json({ error: 'Failed to import students' })
  }
})

// Update student
router.put('/:id', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { id } = req.params
    const { firstName, lastName, externalId, classId, allergies, medicalNotes } = req.body

    const existing = await prisma.student.findFirst({
      where: { id, schoolId: user.schoolId },
    })

    if (!existing) {
      return res.status(404).json({ error: 'Student not found' })
    }

    // Validate class if provided
    if (classId) {
      const cls = await prisma.class.findFirst({
        where: { id: classId, schoolId: user.schoolId },
      })
      if (!cls) {
        return res.status(400).json({ error: 'Invalid class ID' })
      }
    }

    // Check for duplicate externalId
    if (externalId?.trim() && externalId.trim() !== existing.externalId) {
      const duplicate = await prisma.student.findUnique({
        where: { schoolId_externalId: { schoolId: user.schoolId, externalId: externalId.trim() } },
      })
      if (duplicate && duplicate.id !== id) {
        return res.status(400).json({ error: 'A student with this external ID already exists' })
      }
    }

    const student = await prisma.student.update({
      where: { id },
      data: {
        firstName: firstName?.trim() || existing.firstName,
        lastName: lastName?.trim() || existing.lastName,
        externalId: externalId !== undefined ? (externalId?.trim() || null) : existing.externalId,
        allergies: allergies !== undefined ? (Array.isArray(allergies) && allergies.length ? JSON.stringify(allergies) : null) : existing.allergies,
        medicalNotes: medicalNotes !== undefined ? (medicalNotes?.trim() || null) : existing.medicalNotes,
        classId: classId || existing.classId,
      },
      include: {
        class: { select: { id: true, name: true } },
        _count: { select: { parentLinks: true } },
      },
    })

    logAudit({
      req,
      action: 'UPDATE',
      resourceType: 'STUDENT',
      resourceId: student.id,
      metadata: { firstName: student.firstName, lastName: student.lastName },
    })

    res.json({
      id: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      fullName: `${student.firstName} ${student.lastName}`,
      externalId: student.externalId,
      classId: student.classId,
      className: student.class.name,
      parentCount: student._count.parentLinks,
    })
  } catch (error) {
    console.error('Error updating student:', error)
    res.status(500).json({ error: 'Failed to update student' })
  }
})

// Delete student (only if no parent links)
router.delete('/:id', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { id } = req.params

    const student = await prisma.student.findFirst({
      where: { id, schoolId: user.schoolId },
      include: {
        _count: { select: { parentLinks: true } },
      },
    })

    if (!student) {
      return res.status(404).json({ error: 'Student not found' })
    }

    // Reports go first: their files must be removed before the cascade can
    // drop the rows that point at them. Throws (and keeps the student) if a
    // file cannot be removed.
    await deleteReportsForStudents([id])

    // Remove related records first, then delete student
    await prisma.parentStudentLink.deleteMany({ where: { studentId: id } })
    await prisma.studentInvitationLink.deleteMany({ where: { studentId: id } })
    await prisma.studentGroupLink.deleteMany({ where: { studentId: id } })
    await prisma.consultationBooking.deleteMany({ where: { studentId: id } })
    await prisma.serviceRegistration.deleteMany({ where: { studentId: id } })
    await prisma.conversation.updateMany({ where: { studentId: id }, data: { studentId: null } })

    await prisma.student.delete({ where: { id } })

    logAudit({
      req,
      action: 'DELETE',
      resourceType: 'STUDENT',
      resourceId: id,
      metadata: { firstName: student.firstName, lastName: student.lastName },
    })

    res.json({ message: 'Student deleted successfully' })
  } catch (error: any) {
    console.error('Error deleting student:', error)
    const msg = error?.code === 'P2003' ? 'Cannot delete: student has linked records. Try removing related data first.' : 'Failed to delete student'
    res.status(500).json({ error: msg })
  }
})

// Bulk delete students
router.post('/bulk-delete', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { ids } = req.body as { ids: string[] }

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'No student IDs provided' })
    }

    // Verify all students belong to this school
    const students = await prisma.student.findMany({
      where: { id: { in: ids }, schoolId: user.schoolId },
      select: { id: true, firstName: true, lastName: true },
    })

    if (students.length === 0) {
      return res.status(404).json({ error: 'No matching students found' })
    }

    const validIds = students.map(s => s.id)

    // Reports first, files before rows; see deleteReportsForStudents.
    await deleteReportsForStudents(validIds)

    // Remove related records first
    await prisma.parentStudentLink.deleteMany({ where: { studentId: { in: validIds } } })
    await prisma.studentInvitationLink.deleteMany({ where: { studentId: { in: validIds } } })
    await prisma.studentGroupLink.deleteMany({ where: { studentId: { in: validIds } } })
    await prisma.consultationBooking.deleteMany({ where: { studentId: { in: validIds } } })
    await prisma.serviceRegistration.deleteMany({ where: { studentId: { in: validIds } } })
    await prisma.conversation.updateMany({ where: { studentId: { in: validIds } }, data: { studentId: null } })

    // Delete students
    const result = await prisma.student.deleteMany({
      where: { id: { in: validIds } },
    })

    logAudit({
      req,
      action: 'DELETE',
      resourceType: 'STUDENT',
      resourceId: 'bulk-delete',
      metadata: { count: result.count, names: students.map(s => `${s.firstName} ${s.lastName}`) },
    })

    res.json({ deleted: result.count })
  } catch (error: any) {
    console.error('Error bulk deleting students:', error)
    const msg = error?.code === 'P2003' ? 'Cannot delete: some students have linked records. Try removing related data first.' : 'Failed to delete students'
    res.status(500).json({ error: msg })
  }
})

// ==========================================
// Student Photos
// ==========================================

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per photo
})

// Upload single student photo
router.post('/:id/photo', isAdmin, photoUpload.single('photo'), async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { id } = req.params
    const file = req.file

    if (!file) return res.status(400).json({ error: 'Photo file is required' })
    if (!file.mimetype.startsWith('image/')) return res.status(400).json({ error: 'File must be an image' })

    const student = await prisma.student.findFirst({
      where: { id, schoolId: user.schoolId },
    })
    if (!student) return res.status(404).json({ error: 'Student not found' })

    const key = generateKey('student-photos', file.originalname)
    const photoUrl = await uploadFile(file.buffer, key, file.mimetype)

    await prisma.student.update({
      where: { id },
      data: { photoUrl },
    })

    res.json({ photoUrl })
  } catch (error) {
    console.error('Error uploading student photo:', error)
    res.status(500).json({ error: 'Failed to upload photo' })
  }
})

// Bulk upload photos (ZIP or multiple files matched by UPN/externalId filename)
router.post('/photos/bulk', isAdmin, photoUpload.array('photos', 200), async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const files = req.files as Express.Multer.File[]

    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No photo files provided' })
    }

    // Get all students in school with externalIds (Test Students excluded).
    const students = await prisma.student.findMany({
      where: { schoolId: user.schoolId, externalId: { not: null }, isTest: false },
      select: { id: true, externalId: true, firstName: true, lastName: true },
    })

    const externalIdMap = new Map(students.map(s => [s.externalId!, s]))
    // Also match by "firstName_lastName" pattern
    const nameMap = new Map(students.map(s => [`${s.firstName}_${s.lastName}`.toLowerCase(), s]))

    let matched = 0
    let unmatched = 0
    const unmatchedFiles: string[] = []

    for (const file of files) {
      if (!file.mimetype.startsWith('image/')) continue

      // Extract identifier from filename (without extension)
      const nameWithoutExt = file.originalname.replace(/\.[^.]+$/, '').trim()

      // Try matching by externalId (UPN) first, then by name
      let student = externalIdMap.get(nameWithoutExt)
      if (!student) {
        student = nameMap.get(nameWithoutExt.toLowerCase())
      }

      if (student) {
        const key = generateKey('student-photos', file.originalname)
        const photoUrl = await uploadFile(file.buffer, key, file.mimetype)
        await prisma.student.update({
          where: { id: student.id },
          data: { photoUrl },
        })
        matched++
      } else {
        unmatched++
        unmatchedFiles.push(file.originalname)
      }
    }

    logAudit({ req, action: 'UPDATE', resourceType: 'STUDENT', resourceId: 'bulk-photos', metadata: { matched, unmatched } })

    res.json({
      matched,
      unmatched,
      total: files.length,
      unmatchedFiles: unmatchedFiles.length > 0 ? unmatchedFiles : undefined,
    })
  } catch (error) {
    console.error('Error bulk uploading student photos:', error)
    res.status(500).json({ error: 'Failed to bulk upload photos' })
  }
})

// ==========================================
// Bulk Class Reassignment (New Academic Year)
// ==========================================

router.post('/bulk-reassign', isAdmin, async (req: Request, res: Response) => {
  try {
    const user = req.user!
    const { reassignments } = req.body as {
      reassignments: Array<{
        studentId?: string
        externalId?: string
        firstName?: string
        lastName?: string
        newClassName: string
      }>
    }

    if (!reassignments || !Array.isArray(reassignments) || reassignments.length === 0) {
      return res.status(400).json({ error: 'Reassignments array is required' })
    }

    // Pre-fetch classes
    const classNames = [...new Set(reassignments.map(r => r.newClassName).filter(Boolean))]
    const classes = await prisma.class.findMany({
      where: { schoolId: user.schoolId, name: { in: classNames } },
    })
    const classNameToId = new Map(classes.map(c => [c.name, c.id]))

    // Pre-fetch students (Test Students excluded from staff bulk reassignment).
    const allStudents = await prisma.student.findMany({
      where: { schoolId: user.schoolId, isTest: false },
      select: { id: true, firstName: true, lastName: true, externalId: true, classId: true },
    })
    const studentByExternalId = new Map(allStudents.filter(s => s.externalId).map(s => [s.externalId!, s]))
    const studentById = new Map(allStudents.map(s => [s.id, s]))

    let updated = 0
    let skipped = 0
    const errors: string[] = []

    for (const r of reassignments) {
      const newClassId = classNameToId.get(r.newClassName)
      if (!newClassId) {
        errors.push(`Class "${r.newClassName}" not found`)
        skipped++
        continue
      }

      // Find student by ID, externalId, or name
      let student = r.studentId ? studentById.get(r.studentId) : undefined
      if (!student && r.externalId) student = studentByExternalId.get(r.externalId)
      if (!student && r.firstName && r.lastName) {
        student = allStudents.find(s =>
          s.firstName.toLowerCase() === r.firstName!.toLowerCase() &&
          s.lastName.toLowerCase() === r.lastName!.toLowerCase()
        )
      }

      if (!student) {
        errors.push(`Student not found: ${r.externalId || `${r.firstName} ${r.lastName}` || r.studentId}`)
        skipped++
        continue
      }

      if (student.classId === newClassId) {
        skipped++ // Already in correct class
        continue
      }

      await prisma.student.update({
        where: { id: student.id },
        data: { classId: newClassId },
      })
      updated++
    }

    logAudit({ req, action: 'UPDATE', resourceType: 'STUDENT', resourceId: 'bulk-reassign', metadata: { updated, skipped } })

    res.json({
      updated,
      skipped,
      total: reassignments.length,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (error) {
    console.error('Error bulk reassigning students:', error)
    res.status(500).json({ error: 'Failed to reassign students' })
  }
})

export default router
