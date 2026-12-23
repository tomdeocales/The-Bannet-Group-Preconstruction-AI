import { useEffect, useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorText, InlineNote, Label, PageHeader, inputClass } from '@/components/bits'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { kamiApi } from '@/lib/api'
import { compactHours, lateCutoffLabel, parseHM, time12 } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { Policy } from '@/lib/types'

const CLIENT_DEFAULTS: Policy = {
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

const ASSUMPTIONS = [
  {
    lead: 'Standard day is 8.00 hrs.',
    text: ' 9:00 AM to 6:00 PM minus a fixed 1-hour unpaid lunch. Lunch punches are not tracked.',
  },
  {
    lead: 'On time means arriving at or before 9:10 AM.',
    text: ' Later than that, every minute from 9:00 AM is deducted — 9:14 is 14 min late, not 4.',
  },
  {
    lead: 'Early outs mirror the late rule.',
    text: ' A 10-min grace, then the whole gap before 6:00 PM is deducted and flagged. The brief is silent on early outs — this is our working assumption.',
  },
  {
    lead: '6:00–6:30 PM is a buffer.',
    text: ' It is neither extra pay nor overtime. Overtime only starts after 6:30 PM.',
  },
  {
    lead: 'OT is rounded down to 30-minute blocks.',
    text: ' Measured from 6:30 PM to clock-out, leftover minutes are forfeited — 42 min becomes 30 min, 15 min becomes 0.',
  },
  {
    lead: 'Early arrivals earn nothing extra.',
    text: ' Clocking in before 9:00 AM does not add credit or overtime.',
  },
  {
    lead: 'A missing or inverted punch holds the day as Pending.',
    text: ' There are no payable hours until a manager enters the missing time or rejects the day.',
  },
  {
    lead: 'Unusual OT means 2 hrs or more of rounded OT.',
    text: ' It is flagged for review and stays payable only once a manager approves it.',
  },
  {
    lead: 'One decision covers the whole day.',
    text: ' Approve accepts the computed hours; Adjust can fix times and/or excuse a late arrival (note required); Reject removes the day from the run with 0 payable hours (note required).',
  },
  {
    lead: 'Editing a punch resets that day’s decision.',
    text: ' The source inputs changed, so the manager review no longer applies.',
  },
  {
    lead: 'Hours are minutes ÷ 60, shown to 2 decimals.',
    text: ' 496 min becomes 8.27 hrs. Same-day shifts only — overnight shifts, rest days and holidays are out of scope for this prototype.',
  },
]

const QUESTIONS = [
  'Early departures: should they follow the same 10-min grace and full deduction as late arrivals, or unpaid minute-for-minute / half-day rules?',
  'Does 9:00 AM–6:00 PM apply to all ~500 employees, or do sites and roles have different shifts (night shift, part-time, split shifts)?',
  'Should time before 9:00 AM count as credit or overtime, or is it simply ignored?',
  'When a late arrival is excused, should the late minutes stay visible on the payroll file for audit, or disappear from the report?',
  'Missing punches that cannot be verified: zero the day, pay the standard 8 hrs, or move it to the next cutoff?',
  'Rest days, holidays and weekend work: how are they paid, and does overtime still start at 6:30 PM?',
  'Should manager adjustments sync back to KAMI timekeeping, or only flow forward to KAMI Payroll?',
  'Who can approve — site managers only, or HR/payroll as well? Does every exception need review, or only those over a threshold?',
  'If a punch is corrected after the register is sent, is the difference paid in the next cutoff, and how is it logged?',
]

const BOUNDARIES = [
  '9:10 AM → not late',
  '9:11 AM → 11 min late',
  '6:29 PM → no OT',
  '6:59 PM → 0 OT (29 min forfeited)',
  '7:00 PM → 30 min OT',
  '9:00 PM → 2.5 h OT, flagged',
]

function numberValue(raw: string) {
  return raw === '' ? 0 : Number(raw)
}

export default function RulesPage() {
  const { state, applyState } = useAppState()
  const [form, setForm] = useState<Policy | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    if (state) setForm(state.policy)
  }, [state?.policy])

  if (!state || !form) return null

  const dirty = JSON.stringify(form) !== JSON.stringify(state.policy)
  const locked = state.payroll.submitted
  const total = state.summary.total
  const standardMinutes = Math.max(
    0,
    (parseHM(form.shift_end) ?? 1080) - (parseHM(form.shift_start) ?? 540) - form.unpaid_lunch_minutes,
  )

  const set = <K extends keyof Policy>(key: K, value: Policy[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current))
    setError(null)
  }

  async function savePolicy() {
    if (!form) return
    setSaving(true)
    setError(null)
    try {
      const next = await kamiApi.savePolicy(form)
      applyState(next)
      toast.success(`Policy saved — ${total} records recalculated and manager reviews cleared`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the policy.')
    } finally {
      setSaving(false)
    }
  }

  async function resetDemo() {
    setResetting(true)
    try {
      const next = await kamiApi.resetDemo()
      applyState(next)
      setConfirmReset(false)
      toast.success('Demo data reset — back to the original 16 records and client rules')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reset the demo data.')
    } finally {
      setResetting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Client policy & prototype notes"
        title="Rules the prototype runs on."
        description="The client's timekeeping rules, the assumptions made where the brief is silent, and the questions to confirm before production. Policy values are editable so rule changes can be tested live."
      />

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm" aria-labelledby="policy-editor-heading">
        <div className="flex flex-col gap-2 border-b border-border px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="policy-editor-heading" className="text-sm font-bold tracking-tight text-foreground">
              Active policy
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Saving recalculates all {total} records and clears manager reviews, so every day is judged against the new rule.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setForm(CLIENT_DEFAULTS)
                setError(null)
              }}
              disabled={saving || JSON.stringify(form) === JSON.stringify(CLIENT_DEFAULTS)}
              title="Load the client's original rule values into the form"
            >
              Load client defaults
            </Button>
            <Button variant="outline" size="sm" onClick={() => setForm(state.policy)} disabled={!dirty || saving}>
              Discard
            </Button>
            <Button size="sm" onClick={savePolicy} disabled={!dirty || saving || locked}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save policy'}
            </Button>
          </div>
        </div>

        <div className="space-y-4 px-5 py-5">
          {locked && (
            <InlineNote>Payroll has been sent — reopen the run on the Payroll page to change the policy.</InlineNote>
          )}

          <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="shift-start">Shift start</Label>
              <input
                id="shift-start"
                type="time"
                value={form.shift_start}
                onChange={(event) => set('shift_start', event.target.value)}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">Scheduled start of the paid day.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shift-end">Shift end</Label>
              <input
                id="shift-end"
                type="time"
                value={form.shift_end}
                onChange={(event) => set('shift_end', event.target.value)}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">Scheduled end; leaving earlier is an early out.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lunch" hint="minutes">
                Unpaid lunch
              </Label>
              <input
                id="lunch"
                type="number"
                min={0}
                max={240}
                value={form.unpaid_lunch_minutes}
                onChange={(event) => set('unpaid_lunch_minutes', numberValue(event.target.value))}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">Fixed deduction from the shift length.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="late-grace" hint="minutes">
                Late grace
              </Label>
              <input
                id="late-grace"
                type="number"
                min={0}
                max={120}
                value={form.late_grace_minutes}
                onChange={(event) => set('late_grace_minutes', numberValue(event.target.value))}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">
                Arrivals after {lateCutoffLabel(form)} are late — then the full lateness is deducted.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="early-grace" hint="minutes">
                Early-out grace
              </Label>
              <input
                id="early-grace"
                type="number"
                min={0}
                max={120}
                value={form.early_grace_minutes}
                onChange={(event) => set('early_grace_minutes', numberValue(event.target.value))}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">Leaving earlier than {time12(form.shift_end)} minus this grace is deducted in full.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ot-start">Overtime starts</Label>
              <input
                id="ot-start"
                type="time"
                value={form.ot_start}
                onChange={(event) => set('ot_start', event.target.value)}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">Time worked before this is not overtime and not extra pay.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ot-rounding">OT rounding</Label>
              <select
                id="ot-rounding"
                value={form.ot_rounding}
                onChange={(event) => set('ot_rounding', event.target.value as Policy['ot_rounding'])}
                className={inputClass + ' appearance-none'}
              >
                <option value="down">Down to the nearest block</option>
                <option value="up">Up to the nearest block</option>
                <option value="nearest">Nearest block</option>
              </select>
              <p className="text-[11px] text-muted-foreground">The client&apos;s rule is down to 30-minute blocks.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ot-increment">OT block size</Label>
              <select
                id="ot-increment"
                value={form.ot_increment_minutes}
                onChange={(event) => set('ot_increment_minutes', Number(event.target.value))}
                className={inputClass + ' appearance-none'}
              >
                {[15, 30, 45, 60, 90, 120].map((value) => (
                  <option key={value} value={value}>
                    {value} minutes
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-muted-foreground">Increment used when rounding overtime.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ot-min" hint="minutes">
                Minimum qualifying OT
              </Label>
              <input
                id="ot-min"
                type="number"
                min={0}
                max={240}
                value={form.ot_min_qualifying_minutes}
                onChange={(event) => set('ot_min_qualifying_minutes', numberValue(event.target.value))}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">
                Raw OT below this earns nothing. 0 means any overtime after the start time qualifies.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="unusual-ot" hint="minutes">
                Unusual OT threshold
              </Label>
              <input
                id="unusual-ot"
                type="number"
                min={0}
                max={720}
                value={form.unusual_ot_threshold_minutes}
                onChange={(event) => set('unusual_ot_threshold_minutes', numberValue(event.target.value))}
                className={inputClass + ' font-mono tnum'}
              />
              <p className="text-[11px] text-muted-foreground">
                Rounded OT at or above {compactHours(form.unusual_ot_threshold_minutes)} h is flagged for manager review.
              </p>
            </div>
          </div>

          {error && <ErrorText>{error}</ErrorText>}
          {dirty && !error && (
            <p className="text-xs font-medium text-warning-ink">
              Unsaved changes — save to recalculate all {total} records{locked ? ' (reopen the payroll run first)' : ''}.
            </p>
          )}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="math-heading">
          <h2 id="math-heading" className="text-sm font-bold tracking-tight text-foreground">
            How the numbers are built
          </h2>
          <div className="mt-3 rounded-lg bg-primary px-4 py-3 font-mono text-[13px] font-medium text-primary-foreground">
            Payable = ({(standardMinutes / 60).toFixed(2)} − late − early out) + OT
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Late and early-out minutes are only deducted once the grace is exceeded — then the whole gap from the scheduled time is deducted.
            Overtime is measured from {time12(form.ot_start)} and rounded before it is added.
          </p>

          <ul className="mt-4 space-y-3 text-[13px] leading-relaxed">
            <li className="rounded-lg border border-border px-3.5 py-2.5">
              <span className="font-semibold text-foreground">Maria — 9:07 → 6:45 PM.</span>{' '}
              <span className="text-muted-foreground">
                7 min is inside the grace (not late); 15 min past 6:30 PM rounds down to 0 OT →{' '}
                <span className="font-mono font-semibold text-foreground">8.00 hrs</span>.
              </span>
            </li>
            <li className="rounded-lg border border-border px-3.5 py-2.5">
              <span className="font-semibold text-foreground">John — 9:14 → 7:12 PM.</span>{' '}
              <span className="text-muted-foreground">
                14 min late (past 9:10, so all 14 are deducted) and 42 min past 6:30 PM → 30 min OT → 7.77 + 0.50 ={' '}
                <span className="font-mono font-semibold text-foreground">8.27 hrs</span>.
              </span>
            </li>
            <li className="rounded-lg border border-border px-3.5 py-2.5">
              <span className="font-semibold text-foreground">Anna — 8:55 → no clock-out.</span>{' '}
              <span className="text-muted-foreground">
                Missing punch → <span className="font-semibold text-foreground">Pending</span> until a manager enters the time or rejects
                the day.
              </span>
            </li>
          </ul>

          <p className="mt-4 text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Boundary checks</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {BOUNDARIES.map((item) => (
              <span key={item} className="rounded-md bg-secondary px-2 py-1 font-mono text-[11px] text-secondary-foreground">
                {item}
              </span>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="assumptions-heading">
          <h2 id="assumptions-heading" className="text-sm font-bold tracking-tight text-foreground">
            Assumptions we made
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Where the brief leaves room to interpret, this is what the prototype assumes.</p>
          <ol className="mt-3.5 list-decimal space-y-2.5 pl-5 text-[13px] leading-relaxed text-muted-foreground marker:font-semibold marker:text-muted-foreground/70">
            {ASSUMPTIONS.map((item) => (
              <li key={item.lead}>
                <span className="font-semibold text-foreground">{item.lead}</span>
                {item.text}
              </li>
            ))}
          </ol>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="questions-heading">
          <h2 id="questions-heading" className="text-sm font-bold tracking-tight text-foreground">
            Questions for the client before production
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">What we would confirm in the next working session.</p>
          <ul className="mt-3.5 space-y-2.5 text-[13px] leading-relaxed text-muted-foreground">
            {QUESTIONS.map((question, index) => (
              <li key={question} className="flex gap-2.5">
                <span className="tnum mt-0.5 font-mono text-[11px] font-semibold text-primary/80">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{question}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="try-heading">
            <h2 id="try-heading" className="text-sm font-bold tracking-tight text-foreground">
              A five-minute test script
            </h2>
            <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-[13px] leading-relaxed text-muted-foreground marker:font-semibold marker:text-muted-foreground/70">
              <li>
                <span className="font-semibold text-foreground">Attendance:</span> change Maria&apos;s clock-out to 19:00 — OT becomes 30 min
                and payable jumps to 8.50 hrs.
              </li>
              <li>
                <span className="font-semibold text-foreground">Attendance:</span> set Daniel&apos;s clock-in to 9:09 — still inside the
                grace, still 8.00 hrs.
              </li>
              <li>
                <span className="font-semibold text-foreground">Exceptions:</span> Approve John (8.27 hrs), then Adjust Anna by entering a
                6:00 PM clock-out with a note — the day clears at 8.00 hrs.
              </li>
              <li>
                <span className="font-semibold text-foreground">Payroll:</span> once the queue is clear, Send to KAMI Payroll, download the
                CSV, and Reopen the run if you want to keep testing.
              </li>
              <li>
                <span className="font-semibold text-foreground">Rules:</span> set OT rounding to “Up” with a 15-min minimum qualifying OT —
                the interview-style rule change takes effect immediately.
              </li>
            </ol>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="about-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="about-heading" className="text-sm font-bold tracking-tight text-foreground">
                  About this prototype
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Single manager desk, no login, seeded demo data.</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset demo data
              </Button>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
              Express API with a SQLite database behind a React front end. Sixteen sample attendance records for{' '}
              <span className="font-semibold text-foreground">Tue, Dec 22, 2026</span> across three sites, the client&apos;s rules in a
              single policy record, manager decisions logged per day, and a locked payroll snapshot with CSV export. Resetting restores
              the original records, policy and empty review queue.
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDemo}
        busy={resetting}
        tone="danger"
        title="Reset the demo data?"
        description="All punch edits, manager decisions, policy changes and any sent payroll snapshot are discarded. The original 16 records and client rules are restored."
        confirmLabel="Reset demo data"
      />
    </div>
  )
}
