import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_POLICY } from './payroll.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(__dirname, '..', 'data')
fs.mkdirSync(dataDir, { recursive: true })

export const db = new Database(path.join(dataDir, 'kami.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS policy (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    shift_start TEXT NOT NULL,
    shift_end TEXT NOT NULL,
    unpaid_lunch_minutes INTEGER NOT NULL,
    late_grace_minutes INTEGER NOT NULL,
    early_grace_minutes INTEGER NOT NULL,
    ot_start TEXT NOT NULL,
    ot_increment_minutes INTEGER NOT NULL,
    ot_rounding TEXT NOT NULL,
    ot_min_qualifying_minutes INTEGER NOT NULL,
    unusual_ot_threshold_minutes INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    site TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance_records (
    id INTEGER PRIMARY KEY,
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    work_date TEXT NOT NULL,
    clock_in TEXT,
    clock_out TEXT,
    UNIQUE (employee_id, work_date)
  );

  CREATE TABLE IF NOT EXISTS reviews (
    record_id INTEGER PRIMARY KEY REFERENCES attendance_records(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('approved', 'adjusted', 'rejected')),
    adjusted_clock_in TEXT,
    adjusted_clock_out TEXT,
    excused_late INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    reviewed_by TEXT NOT NULL,
    reviewed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payroll_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_date TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    submitted_by TEXT NOT NULL,
    employee_count INTEGER NOT NULL,
    excluded_count INTEGER NOT NULL,
    total_payable_minutes INTEGER NOT NULL,
    total_ot_minutes INTEGER NOT NULL,
    total_late_minutes INTEGER NOT NULL,
    lines_json TEXT NOT NULL
  );
`)

export const WORK_DATE = '2026-12-22'

const SEED_EMPLOYEES = [
  { code: 'KWF-101', name: 'Maria Santos', role: 'Packhouse Associate', site: 'Harbor Point', clock_in: '09:07', clock_out: '18:45' },
  { code: 'KWF-102', name: 'John Reyes', role: 'Forklift Operator', site: 'Harbor Point', clock_in: '09:14', clock_out: '19:12' },
  { code: 'KWF-103', name: 'Anna Cruz', role: 'Quality Inspector', site: 'Cedar Ridge', clock_in: '08:55', clock_out: null },
  { code: 'KWF-104', name: 'Daniel Lim', role: 'Line Supervisor', site: 'Northgate', clock_in: '09:10', clock_out: '18:00' },
  { code: 'KWF-105', name: 'Grace Villanueva', role: 'Machine Operator', site: 'Northgate', clock_in: '09:11', clock_out: '18:01' },
  { code: 'KWF-106', name: 'Marco Mendoza', role: 'Maintenance Technician', site: 'Harbor Point', clock_in: '09:00', clock_out: '18:00' },
  { code: 'KWF-107', name: 'Sofia Delgado', role: 'Warehouse Associate', site: 'Cedar Ridge', clock_in: '09:00', clock_out: '21:05' },
  { code: 'KWF-108', name: "Liam O'Connor", role: 'Electrician', site: 'Harbor Point', clock_in: '09:00', clock_out: '18:29' },
  { code: 'KWF-109', name: 'Priya Nair', role: 'QA Inspector', site: 'Northgate', clock_in: '09:00', clock_out: '18:59' },
  { code: 'KWF-110', name: 'Ethan Brooks', role: 'Machine Operator', site: 'Cedar Ridge', clock_in: '09:00', clock_out: '19:00' },
  { code: 'KWF-111', name: 'Bea Navarro', role: 'Packhouse Associate', site: 'Northgate', clock_in: '09:04', clock_out: '17:40' },
  { code: 'KWF-112', name: 'Lucas Tan', role: 'Forklift Operator', site: 'Cedar Ridge', clock_in: '09:00', clock_out: '17:55' },
  { code: 'KWF-113', name: 'Camille Reyes', role: 'Warehouse Associate', site: 'Harbor Point', clock_in: '09:22', clock_out: '18:05' },
  { code: 'KWF-114', name: 'Noah Castillo', role: 'Maintenance Technician', site: 'Northgate', clock_in: '08:45', clock_out: '18:10' },
  { code: 'KWF-115', name: 'Hannah Park', role: 'Quality Inspector', site: 'Cedar Ridge', clock_in: null, clock_out: '18:00' },
  { code: 'KWF-116', name: 'Miguel Torres', role: 'Line Supervisor', site: 'Harbor Point', clock_in: '09:12', clock_out: '22:10' },
]

export function seed() {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM reviews').run()
    db.prepare('DELETE FROM payroll_runs').run()
    db.prepare('DELETE FROM attendance_records').run()
    db.prepare('DELETE FROM employees').run()
    db.prepare('DELETE FROM policy').run()

    db.prepare(
      `INSERT INTO policy (id, shift_start, shift_end, unpaid_lunch_minutes, late_grace_minutes, early_grace_minutes,
        ot_start, ot_increment_minutes, ot_rounding, ot_min_qualifying_minutes, unusual_ot_threshold_minutes)
       VALUES (1, @shift_start, @shift_end, @unpaid_lunch_minutes, @late_grace_minutes, @early_grace_minutes,
        @ot_start, @ot_increment_minutes, @ot_rounding, @ot_min_qualifying_minutes, @unusual_ot_threshold_minutes)`,
    ).run(DEFAULT_POLICY)

    const insertEmployee = db.prepare('INSERT INTO employees (id, code, name, role, site) VALUES (?, ?, ?, ?, ?)')
    const insertRecord = db.prepare(
      'INSERT INTO attendance_records (id, employee_id, work_date, clock_in, clock_out) VALUES (?, ?, ?, ?, ?)',
    )
    SEED_EMPLOYEES.forEach((employee, index) => {
      const id = index + 1
      insertEmployee.run(id, employee.code, employee.name, employee.role, employee.site)
      insertRecord.run(id, id, WORK_DATE, employee.clock_in, employee.clock_out)
    })
  })
  tx()
}

export function getPolicy() {
  const row = db.prepare('SELECT * FROM policy WHERE id = 1').get()
  if (!row) {
    db.prepare(
      `INSERT INTO policy (id, shift_start, shift_end, unpaid_lunch_minutes, late_grace_minutes, early_grace_minutes,
        ot_start, ot_increment_minutes, ot_rounding, ot_min_qualifying_minutes, unusual_ot_threshold_minutes)
       VALUES (1, @shift_start, @shift_end, @unpaid_lunch_minutes, @late_grace_minutes, @early_grace_minutes,
        @ot_start, @ot_increment_minutes, @ot_rounding, @ot_min_qualifying_minutes, @unusual_ot_threshold_minutes)`,
    ).run(DEFAULT_POLICY)
    return db.prepare('SELECT * FROM policy WHERE id = 1').get()
  }
  const { id, ...policy } = row
  return policy
}

export function listRecordRows() {
  return db
    .prepare(
      `SELECT r.id, r.work_date, r.clock_in, r.clock_out,
              e.id AS employee_id, e.code, e.name, e.role, e.site,
              rv.action AS review_action, rv.adjusted_clock_in, rv.adjusted_clock_out,
              rv.excused_late, rv.note, rv.reviewed_by, rv.reviewed_at
       FROM attendance_records r
       JOIN employees e ON e.id = r.employee_id
       LEFT JOIN reviews rv ON rv.record_id = r.id
       ORDER BY r.id`,
    )
    .all()
}

export function getRecordRow(id) {
  return db
    .prepare(
      `SELECT r.id, r.work_date, r.clock_in, r.clock_out,
              e.id AS employee_id, e.code, e.name, e.role, e.site,
              rv.action AS review_action, rv.adjusted_clock_in, rv.adjusted_clock_out,
              rv.excused_late, rv.note, rv.reviewed_by, rv.reviewed_at
       FROM attendance_records r
       JOIN employees e ON e.id = r.employee_id
       LEFT JOIN reviews rv ON rv.record_id = r.id
       WHERE r.id = ?`,
    )
    .get(id)
}

export function getLatestRun() {
  const row = db.prepare('SELECT * FROM payroll_runs ORDER BY id DESC LIMIT 1').get()
  if (!row) return null
  return { ...row, lines: JSON.parse(row.lines_json) }
}

seedIfEmpty()

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM employees').get().n
  if (count === 0) seed()
}
