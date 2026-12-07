/**
 * The absence form a reminder opens, already filled in.
 *
 * "Is Ada at school today?" arrives when the morning register has a child
 * absent and nobody has told the school. Its tap lands on
 * /attendance?report=ABSENCE&student=<id>&date=YYYY-MM-DD, and the parent
 * should only have to pick a reason.
 *
 * The link arrives in a push payload, so nothing in it is trusted: the child
 * must be one of THIS parent's children, and the date must be a real date.
 * Anything else opens the page as normal — never a form for a child who isn't
 * theirs.
 */
export function absencePrefillFrom(
  search: URLSearchParams,
  childIds: string[],
): { studentId: string; date: string } | null {
  if (search.get('report') !== 'ABSENCE') return null
  const studentId = search.get('student') ?? ''
  const date = search.get('date') ?? ''
  if (!studentId || !childIds.includes(studentId)) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return null
  return { studentId, date }
}
