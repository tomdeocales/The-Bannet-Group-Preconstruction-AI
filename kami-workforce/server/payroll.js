export const DEFAULT_POLICY = {
  shift_start: '09:00',
  shift_end: '18:00',
  unpaid_lunch_minutes: 60,
  late_grace_minutes: 10,
  early_grace_minutes: 10,
  ot_start: '18:30',
  ot_increment_minutes: 30,
  ot_rounding: 'down',
  ot_min_qualifying_minutes: 0,
  unusual_ot_threshold_minutes: 120,
}

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export function parseTime(value) {
  if (typeof value !== 'string' || !TIME_RE.test(value)) return null
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

export function formatTime12(value) {
  const min = parseTime(value)
  if (min == null) return '—'
  const h = Math.floor(min / 60)
  const m = min % 60
  const period = h >= 12 ? 'PM' : 'AM'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`
}

export function formatHours(minutes) {
  return `${(minutes / 60).toFixed(2)} hrs`
}

function roundOt(rawMinutes, increment, mode) {
  if (rawMinutes <= 0) return 0
  if (mode === 'up') return Math.ceil(rawMinutes / increment) * increment
  if (mode === 'nearest') return Math.round(rawMinutes / increment) * increment
  return Math.floor(rawMinutes / increment) * increment
}

export const EXCEPTION_LABELS = {
  late: 'Late arrival',
  early_out: 'Early out',
  missing_in: 'Missing clock-in',
  missing_out: 'Missing clock-out',
  invalid: 'Invalid times',
  unusual_ot: 'Unusual OT',
}

export const EXCEPTION_SHORT = {
  late: 'Late',
  early_out: 'Early out',
  missing_in: 'Missing in',
  missing_out: 'Missing out',
  invalid: 'Invalid times',
  unusual_ot: 'Unusual OT',
}

export function evaluateRecord(record, policy) {
  const review = record.review ?? null
  const rejected = review?.action === 'rejected'
  const hasDecision = !!review && !rejected

  let effectiveIn = record.clock_in ?? null
  let effectiveOut = record.clock_out ?? null
  if (hasDecision) {
    if (review.adjusted_clock_in) effectiveIn = review.adjusted_clock_in
    if (review.adjusted_clock_out) effectiveOut = review.adjusted_clock_out
  }
  const excusedLate = hasDecision && !!review.excused_late

  const shiftStart = parseTime(policy.shift_start) ?? 540
  const shiftEnd = parseTime(policy.shift_end) ?? 1080
  const otStart = parseTime(policy.ot_start) ?? 1110
  const standardMinutes = Math.max(0, shiftEnd - shiftStart - policy.unpaid_lunch_minutes)
  const lateThreshold = shiftStart + policy.late_grace_minutes

  const inMin = parseTime(effectiveIn)
  const outMin = parseTime(effectiveOut)
  const missingIn = inMin === null
  const missingOut = outMin === null
  const invalid = !missingIn && !missingOut && outMin <= inMin

  const exceptions = []
  let lateMinutes = 0
  let earlyMinutes = 0
  let otRawMinutes = 0
  let otMinutes = 0

  if (missingIn) {
    exceptions.push({ code: 'missing_in', label: EXCEPTION_LABELS.missing_in, detail: 'No clock-in punch on record.' })
  }
  if (missingOut) {
    exceptions.push({ code: 'missing_out', label: EXCEPTION_LABELS.missing_out, detail: 'No clock-out punch on record.' })
  }
  if (invalid) {
    exceptions.push({ code: 'invalid', label: EXCEPTION_LABELS.invalid, detail: 'Clock-out must be after clock-in.' })
  }

  if (!missingIn && !missingOut && !invalid) {
    if (!excusedLate && inMin > lateThreshold) {
      lateMinutes = inMin - shiftStart
      exceptions.push({
        code: 'late',
        label: EXCEPTION_LABELS.late,
        detail: `${lateMinutes} min after ${formatTime12(policy.shift_start)} — past the ${policy.late_grace_minutes}-min grace, so the full lateness is deducted.`,
      })
    }

    if (outMin < shiftEnd) {
      const earlyRaw = shiftEnd - outMin
      if (earlyRaw > policy.early_grace_minutes) {
        earlyMinutes = earlyRaw
        exceptions.push({
          code: 'early_out',
          label: EXCEPTION_LABELS.early_out,
          detail: `Left ${earlyRaw} min before ${formatTime12(policy.shift_end)} — past the ${policy.early_grace_minutes}-min grace, so the full time is deducted.`,
        })
      }
    }

    otRawMinutes = Math.max(0, outMin - otStart)
    if (otRawMinutes > 0 && otRawMinutes >= Math.max(1, policy.ot_min_qualifying_minutes)) {
      otMinutes = roundOt(otRawMinutes, policy.ot_increment_minutes, policy.ot_rounding)
    }

    if (otMinutes > 0 && otMinutes >= policy.unusual_ot_threshold_minutes) {
      exceptions.push({
        code: 'unusual_ot',
        label: EXCEPTION_LABELS.unusual_ot,
        detail: `${formatHours(otMinutes)} credited — reaches the ${policy.unusual_ot_threshold_minutes}-min unusual-OT review threshold.`,
      })
    }
  }

  let status
  if (rejected) status = 'rejected'
  else if (missingIn || missingOut || invalid) status = 'needs_review'
  else if (review?.action === 'adjusted') status = 'adjusted'
  else if (review?.action === 'approved') status = 'approved'
  else if (exceptions.length === 0) status = 'clean'
  else status = 'needs_review'

  const timeValid = !missingIn && !missingOut && !invalid
  let payableMinutes = null
  if (timeValid && !rejected) {
    payableMinutes = Math.max(0, standardMinutes - lateMinutes - earlyMinutes) + otMinutes
  }

  if (rejected) {
    lateMinutes = 0
    earlyMinutes = 0
    otMinutes = 0
  }

  return {
    status,
    effective_clock_in: effectiveIn,
    effective_clock_out: effectiveOut,
    late_minutes: lateMinutes,
    early_minutes: earlyMinutes,
    ot_raw_minutes: otRawMinutes,
    ot_minutes: otMinutes,
    ot_forfeited_minutes: rejected ? 0 : Math.max(0, otRawMinutes - otMinutes),
    standard_minutes: standardMinutes,
    payable_minutes: payableMinutes,
    missing_clock_in: missingIn,
    missing_clock_out: missingOut,
    invalid_times: invalid,
    excused_late: excusedLate,
    exceptions,
  }
}

export function validatePolicy(input) {
  const errors = []
  const merged = { ...DEFAULT_POLICY, ...input }
  const policy = {}

  for (const key of ['shift_start', 'shift_end', 'ot_start']) {
    const value = merged[key]
    if (typeof value !== 'string' || !TIME_RE.test(value)) {
      errors.push(`${key} must be a HH:MM time.`)
    } else {
      policy[key] = value
    }
  }

  const intFields = [
    ['unpaid_lunch_minutes', 0, 240, 'Unpaid lunch'],
    ['late_grace_minutes', 0, 120, 'Late grace'],
    ['early_grace_minutes', 0, 120, 'Early-out grace'],
    ['ot_increment_minutes', 5, 240, 'OT rounding increment'],
    ['ot_min_qualifying_minutes', 0, 240, 'Minimum qualifying OT'],
    ['unusual_ot_threshold_minutes', 0, 720, 'Unusual OT threshold'],
  ]
  for (const [key, min, max, label] of intFields) {
    const value = Number(merged[key])
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${label} must be a whole number between ${min} and ${max} minutes.`)
    } else {
      policy[key] = value
    }
  }

  if (!['down', 'up', 'nearest'].includes(merged.ot_rounding)) {
    errors.push('OT rounding must be down, up or nearest.')
  } else {
    policy.ot_rounding = merged.ot_rounding
  }

  if (errors.length === 0) {
    const start = parseTime(policy.shift_start)
    const end = parseTime(policy.shift_end)
    const ot = parseTime(policy.ot_start)
    if (end <= start) errors.push('Shift end must be after shift start.')
    if (end - start <= policy.unpaid_lunch_minutes) errors.push('Shift length must exceed the unpaid lunch.')
    if (ot < end) errors.push('Overtime can only start at or after shift end.')
  }

  return { ok: errors.length === 0, policy, errors }
}
