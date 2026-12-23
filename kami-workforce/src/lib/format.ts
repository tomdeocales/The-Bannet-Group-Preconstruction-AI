export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

export function parseHM(value: string | null | undefined) {
  if (!value) return null
  const [h, m] = value.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

export function clockLabel(value: string | null | undefined) {
  if (!value) return '—'
  const [h, m] = value.split(':')
  return `${Number(h)}:${m}`
}

export function minutesToTime12(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const period = h >= 12 ? 'PM' : 'AM'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`
}

export function time12(value: string | null | undefined) {
  const minutes = parseHM(value)
  if (minutes == null) return '—'
  return minutesToTime12(minutes)
}

export function compactHours(minutes: number) {
  return String(Number((minutes / 60).toFixed(2)))
}

export function lateCutoffLabel(policy: { shift_start: string; late_grace_minutes: number }) {
  const start = parseHM(policy.shift_start) ?? 540
  return minutesToTime12(start + policy.late_grace_minutes)
}

export function minutesLabel(minutes: number) {
  return `${minutes} min`
}

export function decimalHours(minutes: number) {
  return (minutes / 60).toFixed(2)
}

export function payableLabel(minutes: number | null | undefined) {
  if (minutes == null) return 'Pending'
  return `${decimalHours(minutes)} hrs`
}

export function hoursDecimalLabel(minutes: number) {
  return `${decimalHours(minutes)} hrs`
}

export function formatWorkDate(dateStr: string) {
  const date = new Date(`${dateStr}T00:00:00`)
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatTimestamp(iso: string) {
  const date = new Date(iso)
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function policyRoundingLabel(policy: { ot_increment_minutes: number; ot_rounding: string }) {
  const verb = policy.ot_rounding === 'up' ? 'rounded up' : policy.ot_rounding === 'nearest' ? 'rounded to nearest' : 'rounded down'
  return `${verb} to ${policy.ot_increment_minutes} min`
}
