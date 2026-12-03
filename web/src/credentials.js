// One definition per credential type: the form fields it asks for, how they are checked,
// and the wording printed on the certificate. Form, bulk columns, templates and PDF all read from here.

// Fields every certificate has, whatever its type.
export const COMMON = [
  { k: 'studentName', label: 'Recipient name', ph: 'Priya S', req: true },
  { k: 'rollNo', label: 'Register / roll / employee no.', ph: '1BM22CS102' },
  { k: 'student', label: 'Recipient wallet address', ph: '0x00…', req: true, type: 'address' },
  { k: 'email', label: 'Recipient email (to send it)', ph: 'priya@example.com', type: 'email' },
]

const RESULT_CLASSES = ['First Class with Distinction', 'First Class', 'Second Class', 'Pass']
const EVENT_ROLES = ['Participant', 'Winner', 'First place', 'Second place', 'Third place', 'Special mention', 'Speaker', 'Organiser', 'Volunteer']
const HACK_RESULTS = ['Participant', 'Finalist', 'Winner', 'Runner-up', 'Special mention']

const nice = (d) => {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}
const span = (a, b) => (a && b ? `from ${nice(a)} to ${nice(b)}` : a ? `from ${nice(a)}` : '')
const join = (...xs) => xs.filter(Boolean).join('   ·   ')

export const TYPES = {
  Degree: {
    title: () => 'Degree Certificate',
    fields: [
      { k: 'programme', label: 'Degree', ph: 'Bachelor of Engineering', req: true },
      { k: 'branch', label: 'Branch / specialisation', ph: 'Computer Science' },
      { k: 'grade', label: 'CGPA', ph: '8.2', type: 'cgpa' },
      { k: 'result', label: 'Class', type: 'select', options: RESULT_CLASSES },
      { k: 'date', label: 'Date of award', type: 'date', req: true },
    ],
    lines: (f) => [
      `has been awarded the degree of ${f.programme}${f.branch ? ` in ${f.branch}` : ''}`,
      join(f.grade && `CGPA ${f.grade}`, f.result),
      `Awarded on ${nice(f.date)}`,
    ],
  },
  Marksheet: {
    title: () => 'Statement of Marks',
    fields: [
      { k: 'exam', label: 'Examination', ph: 'B.E. Semester 8', req: true },
      { k: 'programme', label: 'Programme', ph: 'Computer Science and Engineering' },
      { k: 'grade', label: 'SGPA / percentage', ph: '8.6', req: true },
      { k: 'result', label: 'Result', type: 'select', options: ['PASS', 'FAIL'], req: true },
      { k: 'date', label: 'Result date', type: 'date', req: true },
    ],
    lines: (f) => [
      `appeared for ${f.exam}${f.programme ? `, ${f.programme}` : ''}`,
      join(`Score ${f.grade}`, `Result: ${f.result}`),
      `Declared on ${nice(f.date)}`,
    ],
  },
  Internship: {
    title: () => 'Internship Certificate',
    fields: [
      { k: 'role', label: 'Internship role', ph: 'Software Engineering Intern', req: true },
      { k: 'organisation', label: 'Organisation / department', ph: 'Blockchain Lab', req: true },
      { k: 'start', label: 'Start date', type: 'date', req: true },
      { k: 'end', label: 'End date', type: 'date', req: true },
      { k: 'project', label: 'Project / work done', ph: 'Built a certificate verifier' },
      { k: 'mentor', label: 'Supervisor', ph: 'Dr. A. Rao' },
    ],
    lines: (f) => [
      `has successfully completed an internship as ${f.role} at ${f.organisation}`,
      span(f.start, f.end),
      f.project && `Project: ${f.project}`,
      f.mentor && `Supervised by ${f.mentor}`,
    ],
  },
  'Experience letter': {
    title: () => 'Experience Certificate',
    fields: [
      { k: 'designation', label: 'Designation', ph: 'Associate Software Engineer', req: true },
      { k: 'department', label: 'Department', ph: 'Engineering' },
      { k: 'start', label: 'Joined on', type: 'date', req: true },
      { k: 'end', label: 'Relieved on (blank = still working)', type: 'date' },
    ],
    lines: (f) => [
      `has worked with us as ${f.designation}${f.department ? `, ${f.department}` : ''}`,
      f.end ? span(f.start, f.end) : `since ${nice(f.start)}`,
    ],
  },
  'Event certificate': {
    title: (f) => (['Participant', 'Volunteer'].includes(f.achievement) ? 'Certificate of Participation' : 'Certificate of Achievement'),
    fields: [
      { k: 'event', label: 'Event name', ph: 'TechFest 2026', req: true },
      { k: 'achievement', label: 'Participation / position', type: 'select', options: EVENT_ROLES, req: true },
      { k: 'date', label: 'Event date', type: 'date', req: true },
      { k: 'venue', label: 'Venue', ph: 'Main Auditorium' },
    ],
    lines: (f) => [
      f.achievement === 'Participant' ? `participated in ${f.event}` : `is recognised as ${f.achievement} at ${f.event}`,
      `held on ${nice(f.date)}${f.venue ? ` at ${f.venue}` : ''}`,
    ],
  },
  Volunteering: {
    title: () => 'Certificate of Volunteering',
    fields: [
      { k: 'programme', label: 'Programme / cause', ph: 'NSS Blood Donation Drive', req: true },
      { k: 'role', label: 'Volunteer role', ph: 'Camp coordinator' },
      { k: 'hours', label: 'Hours contributed', type: 'number', ph: '40', req: true },
      { k: 'start', label: 'Start date', type: 'date' },
      { k: 'end', label: 'End date', type: 'date' },
    ],
    lines: (f) => [
      `has volunteered ${f.hours} hours${f.role ? ` as ${f.role}` : ''} with ${f.programme}`,
      span(f.start, f.end),
    ],
  },
  'Course / training': {
    title: () => 'Certificate of Completion',
    fields: [
      { k: 'course', label: 'Course name', ph: 'Full-Stack Web Development', req: true },
      { k: 'hours', label: 'Duration (hours)', type: 'number', ph: '60' },
      { k: 'score', label: 'Score / grade', ph: 'A' },
      { k: 'date', label: 'Completed on', type: 'date', req: true },
    ],
    lines: (f) => [
      `has successfully completed the course ${f.course}${f.hours ? ` (${f.hours} hours)` : ''}`,
      f.score && `Score: ${f.score}`,
      `Completed on ${nice(f.date)}`,
    ],
  },
  Hackathon: {
    title: (f) => (f.position === 'Participant' ? 'Certificate of Participation' : 'Certificate of Achievement'),
    fields: [
      { k: 'hackathon', label: 'Hackathon name', ph: 'CODERED 2026', req: true },
      { k: 'position', label: 'Result', type: 'select', options: HACK_RESULTS, req: true },
      { k: 'team', label: 'Team name', ph: 'Team Mouse' },
      { k: 'project', label: 'Project', ph: 'ProofLedger' },
      { k: 'date', label: 'Date', type: 'date', req: true },
    ],
    lines: (f) => [
      f.position === 'Participant' ? `participated in ${f.hackathon}` : `is ${f.position} of ${f.hackathon}`,
      join(f.team && `Team ${f.team}`, f.project && `Project: ${f.project}`),
      `held on ${nice(f.date)}`,
    ],
  },
  'Professional licence': {
    title: () => 'Professional Licence',
    fields: [
      { k: 'licence', label: 'Licence / registration', ph: 'Registered Nurse', req: true },
      { k: 'number', label: 'Licence number', ph: 'RN-2026-0142', req: true },
      { k: 'validFrom', label: 'Valid from', type: 'date', req: true },
      { k: 'validUntil', label: 'Valid until', type: 'date' },
    ],
    lines: (f) => [
      `is licensed as ${f.licence}`,
      `Licence no. ${f.number}`,
      f.validUntil ? `Valid ${span(f.validFrom, f.validUntil)}` : `Valid from ${nice(f.validFrom)}`,
    ],
  },
}

export const TYPE_NAMES = Object.keys(TYPES)
export const fieldsOf = (type) => [...COMMON, ...(TYPES[type]?.fields || [])]
export const blankFor = (type, keep = {}) =>
  Object.fromEntries(fieldsOf(type).map((f) => [f.k, keep[f.k] ?? (f.type === 'select' && f.req ? f.options[0] : '')]))

// ── column names for bulk files: camelCase key ↔ snake_case column, plus common aliases ──
export const colOf = (k) => (k === 'student' ? 'student_address' : k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()))
const ALIASES = {
  student_name: 'studentName', name: 'studentName', recipient_name: 'studentName', recipient: 'studentName',
  roll_no: 'rollNo', register_no: 'rollNo', usn: 'rollNo', employee_id: 'rollNo', id: 'rollNo',
  student_address: 'student', wallet: 'student', wallet_address: 'student', address: 'student',
  email: 'email', email_address: 'email',
  credential_type: 'credType', type: 'credType', certificate_type: 'credType',
}
export const keyOfColumn = (col, type) => {
  const c = String(col).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  if (ALIASES[c]) return ALIASES[c]
  const f = (TYPES[type]?.fields || []).find((x) => colOf(x.k) === c || x.k.toLowerCase() === c)
  return f ? f.k : null
}

/** Turns spreadsheet values into the forms we expect (dates → YYYY-MM-DD, trimmed text). */
export function normalise(value, field) {
  if (value == null) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  let v = String(value).trim()
  if (field?.type === 'date') {
    let m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/) // 15/06/2026 → day first, as used in India
    if (m) v = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    if (/^\d{5}$/.test(v)) v = new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).toISOString().slice(0, 10) // Excel serial date
  }
  if (field?.type === 'select') v = field.options.find((o) => o.toLowerCase() === v.toLowerCase()) || v
  return v
}

/** Returns a list of problems (empty = OK). isAddress is passed in so this file has no chain dependency. */
export function validate(f, isAddress) {
  const errs = []
  if (!TYPES[f.credType]) return [`unknown type "${f.credType}" (use one of: ${TYPE_NAMES.join(', ')})`]
  for (const fd of fieldsOf(f.credType)) {
    const v = (f[fd.k] ?? '').toString().trim()
    if (!v) {
      if (fd.req) errs.push(`${fd.label.toLowerCase()} missing`)
      continue
    }
    if (fd.type === 'address' && !isAddress(v)) errs.push('invalid wallet address')
    if (fd.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errs.push('invalid email')
    if (fd.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errs.push(`${fd.label.toLowerCase()} must be a date (YYYY-MM-DD)`)
    if (fd.type === 'cgpa' && !(Number(v) >= 0 && Number(v) <= 10)) errs.push('CGPA must be 0–10')
    if (fd.type === 'number' && !(Number(v) > 0)) errs.push(`${fd.label.toLowerCase()} must be a positive number`)
    if (fd.type === 'select' && !fd.options.includes(v)) errs.push(`${fd.label.toLowerCase()} must be one of: ${fd.options.join(', ')}`)
  }
  for (const [a, b] of [['start', 'end'], ['validFrom', 'validUntil']])
    if (f[a] && f[b] && f[b] < f[a]) errs.push('end date is before start date')
  return errs
}

/** Example rows for a type's bulk template. */
export function templateRows(type, addresses) {
  const names = ['Priya S', 'Ravi Kumar', 'Arjun M']
  return names.map((n, i) => {
    const row = { student_name: n, roll_no: `1BM22CS10${i + 1}`, student_address: addresses[i] || '0x00…', email: '' }
    for (const fd of TYPES[type].fields)
      row[colOf(fd.k)] = fd.type === 'select' ? fd.options[0] : fd.type === 'date' ? '2026-06-15' : fd.ph || ''
    return row
  })
}
