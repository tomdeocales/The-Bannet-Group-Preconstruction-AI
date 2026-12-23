import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, WORK_DATE, seed, getPolicy, listRecordRows, getRecordRow, getLatestRun } from './db.js'
import {
  TIME_RE,
  evaluateRecord,
  validatePolicy,
  EXCEPTION_SHORT,
} from './payroll.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const MANAGER = { name: 'R. Villanueva', role: 'Operations Manager' }
const app = express()
app.use(express.json({ limit: '64kb' }))

const wrap = (handler) => async (req, res) => {
  try {
    await handler(req, res)
  } catch (err) {
    console.error('[kami-workforce]', err)
    res.status(500).json({ error: 'Something went wrong on the server. Nothing was changed.' })
  }
}

function toReview(row) {
  if (!row.review_action) return null
  return {
    action: row.review_action,
    adjusted_clock_in: row.adjusted_clock_in,
    adjusted_clock_out: row.adjusted_clock_out,
    excused_late: !!row.excused_late,
    note: row.note,
    reviewed_by: row.reviewed_by,
    reviewed_at: row.reviewed_at,
  }
}

function joinRecord(row, policy) {
  const review = toReview(row)
  const calc = evaluateRecord(
    { clock_in: row.clock_in, clock_out: row.clock_out, review },
    policy,
  )
  return {
    id: row.id,
    work_date: row.work_date,
    employee: { id: row.employee_id, code: row.code, name: row.name, role: row.role, site: row.site },
    clock_in: row.clock_in,
    clock_out: row.clock_out,
    review,
    calc,
  }
}

function loadRecords(policy) {
  return listRecordRows().map((row) => joinRecord(row, policy))
}

function exceptionSummary(record) {
  const { calc, review } = record
  if (calc.status === 'clean') return '—'
  if (calc.status === 'rejected') return 'Rejected'
  if (calc.status === 'adjusted') {
    const parts = []
    const inChanged = review?.adjusted_clock_in && review.adjusted_clock_in !== record.clock_in
    const outChanged = review?.adjusted_clock_out && review.adjusted_clock_out !== record.clock_out
    if (inChanged || outChanged) parts.push('Time adjusted')
    if (review?.excused_late) parts.push('Late excused')
    return parts.length ? parts.join(' · ') : 'Adjusted'
  }
  const flags = calc.exceptions.map((ex) => EXCEPTION_SHORT[ex.code] ?? ex.label).join(', ')
  if (calc.status === 'approved') return `${flags} (approved)`
  return flags || '—'
}

function buildLiveRegister(records) {
  const rows = records
    .filter((record) => record.calc.status !== 'rejected')
    .map((record) => ({
      record_id: record.id,
      employee: record.employee,
      work_date: record.work_date,
      clock_in: record.calc.effective_clock_in,
      clock_out: record.calc.effective_clock_out,
      late_minutes: record.calc.late_minutes,
      early_minutes: record.calc.early_minutes,
      ot_minutes: record.calc.ot_minutes,
      payable_minutes: record.calc.payable_minutes,
      status: record.calc.status,
      exception_summary: exceptionSummary(record),
      note: record.review?.note ?? null,
      excused_late: record.calc.excused_late,
    }))

  const counted = rows.filter((row) => row.payable_minutes != null)
  return {
    rows,
    totals: {
      employee_count: counted.length,
      pending_count: rows.filter((row) => row.status === 'needs_review').length,
      excluded_count: records.filter((record) => record.calc.status === 'rejected').length,
      payable_minutes: counted.reduce((sum, row) => sum + row.payable_minutes, 0),
      ot_minutes: counted.reduce((sum, row) => sum + row.ot_minutes, 0),
      late_minutes: counted.reduce((sum, row) => sum + row.late_minutes, 0),
    },
  }
}

function buildSummary(records) {
  const counts = { clean: 0, needs_review: 0, approved: 0, adjusted: 0, rejected: 0 }
  const exceptionMap = new Map()
  let payableReady = 0
  let otMinutes = 0
  let lateMinutes = 0

  for (const record of records) {
    const { status, exceptions, payable_minutes, ot_minutes, late_minutes } = record.calc
    counts[status] += 1
    if (['clean', 'approved', 'adjusted'].includes(status) && payable_minutes != null) {
      payableReady += payable_minutes
      otMinutes += ot_minutes
      lateMinutes += late_minutes
    }
    if (status === 'needs_review') {
      for (const ex of exceptions) {
        const current = exceptionMap.get(ex.code) ?? { code: ex.code, label: ex.label, count: 0 }
        current.count += 1
        exceptionMap.set(ex.code, current)
      }
    }
  }

  return {
    total: records.length,
    counts,
    pending_count: counts.needs_review,
    ready_to_submit: counts.needs_review === 0,
    payable_ready_minutes: payableReady,
    ot_minutes: otMinutes,
    late_minutes: lateMinutes,
    exceptions_by_type: [...exceptionMap.values()],
  }
}

function buildState() {
  const policy = getPolicy()
  const records = loadRecords(policy)
  const summary = buildSummary(records)
  const live = buildLiveRegister(records)
  const run = getLatestRun()
  return {
    work_date: WORK_DATE,
    manager: MANAGER,
    sites: [...new Set(records.map((record) => record.employee.site))],
    policy,
    records,
    summary,
    payroll: {
      submitted: !!run,
      run: run
        ? {
            id: run.id,
            work_date: run.work_date,
            submitted_at: run.submitted_at,
            submitted_by: run.submitted_by,
            employee_count: run.employee_count,
            excluded_count: run.excluded_count,
            total_payable_minutes: run.total_payable_minutes,
            total_ot_minutes: run.total_ot_minutes,
            total_late_minutes: run.total_late_minutes,
            lines: run.lines,
          }
        : null,
      live,
    },
  }
}

function normalizePunch(value) {
  if (value == null || value === '') return { ok: true, value: null }
  if (typeof value !== 'string' || !TIME_RE.test(value)) return { ok: false }
  return { ok: true, value }
}

function ensureDraft(res) {
  if (getLatestRun()) {
    res.status(409).json({ error: 'Payroll has already been sent. Reopen the run to make changes.' })
    return false
  }
  return true
}

app.get('/api/health', (req, res) => res.json({ ok: true }))

app.get('/api/state', wrap((req, res) => {
  res.json(buildState())
}))

app.post('/api/preview', wrap((req, res) => {
  const policy = getPolicy()
  const inPunch = normalizePunch(req.body?.clock_in)
  const outPunch = normalizePunch(req.body?.clock_out)
  if (!inPunch.ok || !outPunch.ok) {
    res.status(400).json({ error: 'Times must use the HH:MM format.' })
    return
  }
  const excusedLate = !!req.body?.excused_late
  const calc = evaluateRecord(
    {
      clock_in: inPunch.value,
      clock_out: outPunch.value,
      review: excusedLate ? { action: 'adjusted', excused_late: true } : null,
    },
    policy,
  )
  res.json({ calc })
}))

app.patch('/api/records/:id', wrap((req, res) => {
  if (!ensureDraft(res)) return
  const id = Number(req.params.id)
  const row = getRecordRow(id)
  if (!row) {
    res.status(404).json({ error: 'Attendance record not found.' })
    return
  }
  const body = req.body ?? {}
  const updates = {}
  if ('clock_in' in body) {
    const inPunch = normalizePunch(body.clock_in)
    if (!inPunch.ok) {
      res.status(400).json({ error: 'Clock-in must use the HH:MM format.' })
      return
    }
    updates.clock_in = inPunch.value
  }
  if ('clock_out' in body) {
    const outPunch = normalizePunch(body.clock_out)
    if (!outPunch.ok) {
      res.status(400).json({ error: 'Clock-out must use the HH:MM format.' })
      return
    }
    updates.clock_out = outPunch.value
  }
  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'Nothing to update.' })
    return
  }

  const nextIn = 'clock_in' in updates ? updates.clock_in : row.clock_in
  const nextOut = 'clock_out' in updates ? updates.clock_out : row.clock_out

  const tx = db.transaction(() => {
    db.prepare('UPDATE attendance_records SET clock_in = ?, clock_out = ? WHERE id = ?').run(nextIn, nextOut, id)
    db.prepare('DELETE FROM reviews WHERE record_id = ?').run(id)
  })
  tx()

  res.json(buildState())
}))

app.post('/api/records/:id/review', wrap((req, res) => {
  if (!ensureDraft(res)) return
  const id = Number(req.params.id)
  const row = getRecordRow(id)
  if (!row) {
    res.status(404).json({ error: 'Attendance record not found.' })
    return
  }
  const action = req.body?.action
  if (!['approve', 'adjust', 'reject'].includes(action)) {
    res.status(400).json({ error: 'Action must be approve, adjust or reject.' })
    return
  }
  const policy = getPolicy()
  const rawRecord = joinRecord(row, policy)
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 600) : ''
  const reviewedAt = new Date().toISOString()

  const upsert = db.prepare(
    `INSERT INTO reviews (record_id, action, adjusted_clock_in, adjusted_clock_out, excused_late, note, reviewed_by, reviewed_at)
     VALUES (@record_id, @action, @adjusted_clock_in, @adjusted_clock_out, @excused_late, @note, @reviewed_by, @reviewed_at)
     ON CONFLICT(record_id) DO UPDATE SET
       action = excluded.action,
       adjusted_clock_in = excluded.adjusted_clock_in,
       adjusted_clock_out = excluded.adjusted_clock_out,
       excused_late = excluded.excused_late,
       note = excluded.note,
       reviewed_by = excluded.reviewed_by,
       reviewed_at = excluded.reviewed_at`,
  )

  if (action === 'approve') {
    if (rawRecord.calc.missing_clock_in || rawRecord.calc.missing_clock_out || rawRecord.calc.invalid_times) {
      res.status(400).json({ error: 'This day has a missing or invalid punch. Use Adjust to enter the correct time before approving.' })
      return
    }
    upsert.run({
      record_id: id,
      action: 'approved',
      adjusted_clock_in: null,
      adjusted_clock_out: null,
      excused_late: 0,
      note: note || null,
      reviewed_by: MANAGER.name,
      reviewed_at: reviewedAt,
    })
  } else if (action === 'adjust') {
    const inPunch = normalizePunch(req.body?.clock_in)
    const outPunch = normalizePunch(req.body?.clock_out)
    if (!inPunch.ok || !outPunch.ok) {
      res.status(400).json({ error: 'Times must use the HH:MM format.' })
      return
    }
    if (note.length < 3) {
      res.status(400).json({ error: 'Add a short note explaining the adjustment.' })
      return
    }
    const effectiveIn = inPunch.value ?? row.clock_in
    const effectiveOut = outPunch.value ?? row.clock_out
    const inMin = effectiveIn ? Number(effectiveIn.slice(0, 2)) * 60 + Number(effectiveIn.slice(3)) : null
    const outMin = effectiveOut ? Number(effectiveOut.slice(0, 2)) * 60 + Number(effectiveOut.slice(3)) : null
    if (inMin == null || outMin == null || outMin <= inMin) {
      res.status(400).json({ error: 'Adjusted times need a clock-in and a clock-out, with clock-out after clock-in.' })
      return
    }
    upsert.run({
      record_id: id,
      action: 'adjusted',
      adjusted_clock_in: inPunch.value,
      adjusted_clock_out: outPunch.value,
      excused_late: req.body?.excused_late ? 1 : 0,
      note,
      reviewed_by: MANAGER.name,
      reviewed_at: reviewedAt,
    })
  } else {
    if (note.length < 3) {
      res.status(400).json({ error: 'Add a short note explaining why the day is rejected.' })
      return
    }
    upsert.run({
      record_id: id,
      action: 'rejected',
      adjusted_clock_in: null,
      adjusted_clock_out: null,
      excused_late: 0,
      note,
      reviewed_by: MANAGER.name,
      reviewed_at: reviewedAt,
    })
  }

  res.json(buildState())
}))

app.delete('/api/records/:id/review', wrap((req, res) => {
  if (!ensureDraft(res)) return
  const id = Number(req.params.id)
  const row = getRecordRow(id)
  if (!row) {
    res.status(404).json({ error: 'Attendance record not found.' })
    return
  }
  db.prepare('DELETE FROM reviews WHERE record_id = ?').run(id)
  res.json(buildState())
}))

app.put('/api/policy', wrap((req, res) => {
  if (!ensureDraft(res)) return
  const result = validatePolicy(req.body ?? {})
  if (!result.ok) {
    res.status(400).json({ error: result.errors[0], errors: result.errors })
    return
  }
  const policy = result.policy
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE policy SET
        shift_start = @shift_start,
        shift_end = @shift_end,
        unpaid_lunch_minutes = @unpaid_lunch_minutes,
        late_grace_minutes = @late_grace_minutes,
        early_grace_minutes = @early_grace_minutes,
        ot_start = @ot_start,
        ot_increment_minutes = @ot_increment_minutes,
        ot_rounding = @ot_rounding,
        ot_min_qualifying_minutes = @ot_min_qualifying_minutes,
        unusual_ot_threshold_minutes = @unusual_ot_threshold_minutes
       WHERE id = 1`,
    ).run(policy)
    db.prepare('DELETE FROM reviews').run()
  })
  tx()
  res.json(buildState())
}))

app.post('/api/payroll/submit', wrap((req, res) => {
  if (getLatestRun()) {
    res.status(409).json({ error: 'This payroll register has already been sent.' })
    return
  }
  const policy = getPolicy()
  const records = loadRecords(policy)
  const live = buildLiveRegister(records)
  if (live.totals.pending_count > 0) {
    res.status(409).json({
      error: `${live.totals.pending_count} attendance exception${live.totals.pending_count === 1 ? '' : 's'} still need manager review before this register can be sent.`,
    })
    return
  }
  const submittedAt = new Date().toISOString()
  db.prepare(
    `INSERT INTO payroll_runs (work_date, submitted_at, submitted_by, employee_count, excluded_count,
      total_payable_minutes, total_ot_minutes, total_late_minutes, lines_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    WORK_DATE,
    submittedAt,
    MANAGER.name,
    live.totals.employee_count,
    live.totals.excluded_count,
    live.totals.payable_minutes,
    live.totals.ot_minutes,
    live.totals.late_minutes,
    JSON.stringify(live.rows),
  )
  res.json(buildState())
}))

app.post('/api/payroll/reopen', wrap((req, res) => {
  db.prepare('DELETE FROM payroll_runs').run()
  res.json(buildState())
}))

app.get('/api/payroll/export', wrap((req, res) => {
  const run = getLatestRun()
  if (!run) {
    res.status(409).json({ error: 'Send the register to KAMI Payroll before exporting it.' })
    return
  }
  const header = ['Employee', 'Employee ID', 'Site', 'Date', 'Clock In', 'Clock Out', 'Late (min)', 'OT (min)', 'Exception', 'Payable (hrs)']
  const escape = (value) => {
    const text = value == null ? '' : String(value)
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const lines = run.lines.map((line) =>
    [
      line.employee.name,
      line.employee.code,
      line.employee.site,
      line.work_date,
      line.clock_in ?? '',
      line.clock_out ?? '',
      line.late_minutes,
      line.ot_minutes,
      line.exception_summary,
      line.payable_minutes == null ? 'Pending' : (line.payable_minutes / 60).toFixed(2),
    ]
      .map(escape)
      .join(','),
  )
  const csv = [header.join(','), ...lines].join('\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="kami-payroll-${run.work_date}.csv"`)
  res.send(csv)
}))

app.post('/api/demo/reset', wrap((req, res) => {
  seed()
  res.json(buildState())
}))

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' })
})

const isProd = process.env.NODE_ENV === 'production'
if (!isProd) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    root,
    server: { middlewareMode: true },
    appType: 'custom',
  })
  app.use(vite.middlewares)
  app.use('*', async (req, res, next) => {
    if (req.method !== 'GET') return next()
    try {
      const template = fs.readFileSync(path.join(root, 'index.html'), 'utf-8')
      const html = await vite.transformIndexHtml(req.originalUrl, template)
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html)
    } catch (err) {
      vite.ssrFixStacktrace?.(err)
      next(err)
    }
  })
  app.use((err, req, res, next) => {
    console.error('[kami-workforce] dev html error', err)
    res.status(500).end(String(err?.message || err))
  })
} else {
  app.use(express.static(path.join(root, 'dist')))
  app.get('*', (req, res) => res.sendFile(path.join(root, 'dist', 'index.html')))
}

const port = Number(process.env.PORT || 5180)
app.listen(port, '0.0.0.0', () => {
  console.log(`[kami-workforce] prototype listening on http://localhost:${port}`)
})
