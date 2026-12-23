import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Lock, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Banner, InlineNote, PageHeader, StatusPill } from '@/components/bits'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { AdjustDialog, RejectDialog } from '@/components/review-dialogs'
import { Button } from '@/components/ui/button'
import { kamiApi } from '@/lib/api'
import { clockLabel, formatTimestamp, payableLabel } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { AttendanceRecord } from '@/lib/types'

function computedLine(record: AttendanceRecord) {
  const { calc } = record
  const parts = [`Late ${calc.late_minutes > 0 ? `${calc.late_minutes} min` : '—'}`]
  if (calc.early_minutes > 0) parts.push(`Early out ${calc.early_minutes} min`)
  parts.push(`OT ${calc.ot_minutes > 0 ? `${calc.ot_minutes} min` : '—'}`)
  parts.push(`Payable ${payableLabel(calc.payable_minutes)}`)
  return parts.join(' · ')
}

function resolutionTitle(record: AttendanceRecord) {
  const { review, calc } = record
  if (!review) return '—'
  if (review.action === 'rejected') return 'Excluded from this payroll run'
  if (review.action === 'approved') {
    const flags = calc.exceptions.map((flag) => flag.label).join(', ')
    return flags ? `Accepted computed result — ${flags}` : 'Accepted computed result'
  }
  const parts = [`Effective ${clockLabel(calc.effective_clock_in)} → ${clockLabel(calc.effective_clock_out)}`]
  if (review.excused_late) parts.push('late excused')
  return parts.join(' · ')
}

export default function ExceptionsPage() {
  const { state, applyState, refresh } = useAppState()
  const [adjusting, setAdjusting] = useState<AttendanceRecord | null>(null)
  const [rejecting, setRejecting] = useState<AttendanceRecord | null>(null)
  const [undoing, setUndoing] = useState<AttendanceRecord | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)

  if (!state) return null

  const locked = state.payroll.submitted
  const pending = state.records.filter((record) => record.calc.status === 'needs_review')
  const resolved = state.records
    .filter((record) => !!record.review)
    .sort((a, b) => (b.review?.reviewed_at ?? '').localeCompare(a.review?.reviewed_at ?? ''))

  async function approve(record: AttendanceRecord) {
    setBusyId(record.id)
    try {
      const next = await kamiApi.review(record.id, { action: 'approve' })
      applyState(next)
      const updated = next.records.find((item) => item.id === record.id)
      toast.success(`Approved — ${record.employee.name}, ${payableLabel(updated?.calc.payable_minutes)} held for the register`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not approve this record.')
      refresh()
    } finally {
      setBusyId(null)
    }
  }

  async function undo() {
    if (!undoing) return
    setUndoBusy(true)
    try {
      const next = await kamiApi.undoReview(undoing.id)
      applyState(next)
      toast.success(`${undoing.employee.name}: review cleared — back in the queue`)
      setUndoing(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not clear this review.')
    } finally {
      setUndoBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Manager review · ${state.manager.name}`}
        title="Resolve every exception before payroll."
        description="Late arrivals, early departures, missing punches and unusual overtime all wait here. Approve the computed result, adjust the day, or reject it."
      />

      {locked && (
        <div className="mb-4">
          <Banner
            tone="info"
            icon={<Lock className="h-4 w-4" aria-hidden="true" />}
            action={
              <Link to="/payroll">
                <Button variant="outline" size="sm">
                  Go to payroll
                </Button>
              </Link>
            }
          >
            This register has been sent to KAMI Payroll. Reopen the run on the Payroll page to change a review.
          </Banner>
        </div>
      )}

      <div className="mb-5">
        <InlineNote>
          A decision applies to the whole day. <span className="font-semibold text-foreground">Approve</span> accepts the computed
          hours, <span className="font-semibold text-foreground">Adjust</span> can fix times or excuse a late arrival with a note, and{' '}
          <span className="font-semibold text-foreground">Reject</span> removes the day from the run.
        </InlineNote>
      </div>

      <section aria-labelledby="pending-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="pending-heading" className="text-sm font-bold tracking-tight text-foreground">
            Waiting on review
            <span className="tnum ml-2 font-mono text-xs font-semibold text-muted-foreground">{pending.length}</span>
          </h2>
          {pending.length > 0 && (
            <span className="text-xs text-muted-foreground">Oldest first · sorted by employee record</span>
          )}
        </div>

        {pending.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-6 py-12 text-center shadow-sm">
            <CircleCheck className="h-8 w-8 text-success" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">All exceptions are resolved</p>
            <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Nothing is blocking the register. Check the calculated hours and send them on to KAMI Payroll when you&apos;re ready.
            </p>
            <Link to="/payroll" className="mt-1">
              <Button size="sm" variant="outline">
                Open payroll register
              </Button>
            </Link>
          </div>
        ) : (
          pending.map((record) => {
            const { calc, employee, review } = record
            const missingPunch = calc.missing_clock_in || calc.missing_clock_out || calc.invalid_times
            const busy = busyId === record.id
            const priorAdjust = review?.action === 'adjusted' ? review : null
            return (
              <article
                key={record.id}
                className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="text-[15px] font-bold tracking-tight text-foreground">{employee.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {employee.code} · {employee.role} · {employee.site}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] tnum">
                      <span className="font-semibold text-foreground">
                        {clockLabel(calc.effective_clock_in)} <span className="text-muted-foreground">→</span>{' '}
                        {calc.effective_clock_out ? clockLabel(calc.effective_clock_out) : 'no clock-out'}
                      </span>
                      <span className="text-xs text-muted-foreground">{computedLine(record)}</span>
                    </div>

                    <ul className="space-y-1.5">
                      {calc.exceptions.map((flag) => (
                        <li key={flag.code} className="flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
                          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-ink" aria-hidden="true" />
                          <span>
                            <span className="font-semibold text-foreground">{flag.label}.</span> {flag.detail}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {priorAdjust && (
                      <p className="text-xs text-muted-foreground">
                        Currently adjusted by {priorAdjust.reviewed_by}
                        {priorAdjust.note ? ` — “${priorAdjust.note}”` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row lg:items-center">
                    <Button
                      onClick={() => approve(record)}
                      disabled={locked || busy || missingPunch}
                      title={
                        missingPunch
                          ? 'Enter the missing time with Adjust before approving'
                          : 'Accept the computed hours for this day'
                      }
                    >
                      {busy ? 'Approving…' : 'Approve'}
                    </Button>
                    <Button variant="outline" onClick={() => setAdjusting(record)} disabled={locked || busy}>
                      Adjust
                    </Button>
                    <Button variant="danger" onClick={() => setRejecting(record)} disabled={locked || busy}>
                      Reject
                    </Button>
                  </div>
                </div>

                {missingPunch && (
                  <p className="mt-3 rounded-lg bg-warning/12 px-3 py-2 text-xs leading-relaxed text-warning-ink">
                    This day has an incomplete punch, so there are no payable hours yet. Use <span className="font-semibold">Adjust</span> to
                    enter the missing time, or <span className="font-semibold">Reject</span> the day.
                  </p>
                )}
              </article>
            )
          })
        )}
      </section>

      <section aria-labelledby="resolved-heading" className="mt-9">
        <div className="flex items-center justify-between gap-3">
          <h2 id="resolved-heading" className="text-sm font-bold tracking-tight text-foreground">
            Resolved
            <span className="tnum ml-2 font-mono text-xs font-semibold text-muted-foreground">{resolved.length}</span>
          </h2>
        </div>

        {resolved.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground">
            No decisions yet. Approved, adjusted and rejected records will be logged here with the manager&apos;s note.
          </p>
        ) : (
          <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/60 text-left">
                    <th scope="col" className="px-5 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      Employee
                    </th>
                    <th scope="col" className="px-3 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      Outcome
                    </th>
                    <th scope="col" className="px-3 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      Decision
                    </th>
                    <th scope="col" className="px-3 py-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      Payable
                    </th>
                    <th scope="col" className="px-5 py-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {resolved.map((record) => {
                    const { review, calc, employee } = record
                    return (
                      <tr key={record.id} className="align-top">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold whitespace-nowrap text-foreground">{employee.name}</p>
                          <p className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground">{employee.site}</p>
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusPill status={calc.status} />
                        </td>
                        <td className="max-w-[340px] px-3 py-3.5">
                          <p className="text-[13px] leading-relaxed text-foreground">{resolutionTitle(record)}</p>
                          {review?.note && (
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground italic">“{review.note}”</p>
                          )}
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {review?.reviewed_by} · {review ? formatTimestamp(review.reviewed_at) : ''}
                          </p>
                        </td>
                        <td className="px-3 py-3.5 text-right">
                          <span className="font-mono text-[13px] font-semibold tnum">
                            {calc.status === 'rejected' ? '—' : payableLabel(calc.payable_minutes)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={locked}
                            onClick={() => setUndoing(record)}
                            aria-label={`Undo review for ${employee.name}`}
                          >
                            Undo
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <AdjustDialog record={adjusting} onClose={() => setAdjusting(null)} />
      <RejectDialog record={rejecting} onClose={() => setRejecting(null)} />
      <ConfirmDialog
        open={!!undoing}
        onClose={() => setUndoing(null)}
        onConfirm={undo}
        busy={undoBusy}
        title={undoing ? `Clear ${undoing.employee.name}'s review?` : 'Clear review?'}
        description="The day returns to the review queue with its original punches and computed hours."
        confirmLabel="Clear review"
        tone="danger"
      >
        {undoing && undoing.review?.note && (
          <p className="rounded-lg bg-secondary/70 p-3 text-[13px] text-muted-foreground italic">“{undoing.review.note}”</p>
        )}
      </ConfirmDialog>
    </div>
  )
}
