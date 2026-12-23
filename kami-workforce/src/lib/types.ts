export type ExceptionCode = 'late' | 'early_out' | 'missing_in' | 'missing_out' | 'invalid' | 'unusual_ot'

export interface ExceptionFlag {
  code: ExceptionCode
  label: string
  detail: string
}

export type RecordStatus = 'clean' | 'needs_review' | 'approved' | 'adjusted' | 'rejected'

export interface Employee {
  id: number
  code: string
  name: string
  role: string
  site: string
}

export interface Review {
  action: 'approved' | 'adjusted' | 'rejected'
  adjusted_clock_in: string | null
  adjusted_clock_out: string | null
  excused_late: boolean
  note: string | null
  reviewed_by: string
  reviewed_at: string
}

export interface Calc {
  status: RecordStatus
  effective_clock_in: string | null
  effective_clock_out: string | null
  late_minutes: number
  early_minutes: number
  ot_raw_minutes: number
  ot_minutes: number
  ot_forfeited_minutes: number
  standard_minutes: number
  payable_minutes: number | null
  missing_clock_in: boolean
  missing_clock_out: boolean
  invalid_times: boolean
  excused_late: boolean
  exceptions: ExceptionFlag[]
}

export interface AttendanceRecord {
  id: number
  work_date: string
  employee: Employee
  clock_in: string | null
  clock_out: string | null
  review: Review | null
  calc: Calc
}

export interface Policy {
  shift_start: string
  shift_end: string
  unpaid_lunch_minutes: number
  late_grace_minutes: number
  early_grace_minutes: number
  ot_start: string
  ot_increment_minutes: number
  ot_rounding: 'down' | 'up' | 'nearest'
  ot_min_qualifying_minutes: number
  unusual_ot_threshold_minutes: number
}

export interface PayrollLine {
  record_id: number
  employee: Employee
  work_date: string
  clock_in: string | null
  clock_out: string | null
  late_minutes: number
  early_minutes: number
  ot_minutes: number
  payable_minutes: number | null
  status: RecordStatus
  exception_summary: string
  note: string | null
  excused_late: boolean
}

export interface PayrollRun {
  id: number
  work_date: string
  submitted_at: string
  submitted_by: string
  employee_count: number
  excluded_count: number
  total_payable_minutes: number
  total_ot_minutes: number
  total_late_minutes: number
  lines: PayrollLine[]
}

export interface Totals {
  employee_count: number
  pending_count: number
  excluded_count: number
  payable_minutes: number
  ot_minutes: number
  late_minutes: number
}

export interface State {
  work_date: string
  manager: { name: string; role: string }
  sites: string[]
  policy: Policy
  records: AttendanceRecord[]
  summary: {
    total: number
    counts: Record<RecordStatus, number>
    pending_count: number
    ready_to_submit: boolean
    payable_ready_minutes: number
    ot_minutes: number
    late_minutes: number
    exceptions_by_type: { code: ExceptionCode; label: string; count: number }[]
  }
  payroll: {
    submitted: boolean
    run: PayrollRun | null
    live: { rows: PayrollLine[]; totals: Totals }
  }
}
