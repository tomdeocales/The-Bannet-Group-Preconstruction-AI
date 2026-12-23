import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck, Download, Lock, Send, ShieldAlert, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Banner, PageHeader, StatCard, StatusPill } from '@/components/bits'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { kamiApi } from '@/lib/api'
import {
  clockLabel,
  cn,
  decimalHours,
  formatTimestamp,
  formatWorkDate,
  hoursDecimalLabel,
  payableLabel,
  policyRoundingLabel,
} from '@/lib/format'
import { useAppState } from '@/lib/state'

export default function PayrollPage() {
  const { state, applyState, refresh } = useAppState()
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [confirmReopen, setConfirmReopen] = useState(false)
  const [busy, setBusy] = useState<'submit' | 'reopen' | null>(null)

  if (!state) return null

  const { payroll, summary, policy, work_date } = state
  const run = payroll.submitted ? payroll.run : null
  const rows = run ? run.lines : payroll.live.rows
  const pending = payroll.live.totals.pending_count
  const totals = run
    ? {
        employee_count: run.employee_count,
        payable_minutes: run.total_payable_minutes,
        ot_minutes: run.total_ot_minutes,
        late_minutes: run.total_late_minutes,
        excluded_count: run.excluded_count,
      }
    : {
        employee_count: payroll.live.totals.employee_count,
        payable_minutes: payroll.live.totals.payable_minutes,
        ot_minutes: payroll.live.totals.ot_minutes,
        late_minutes: payroll.live.totals.late_minutes,
        excluded_count: payroll.live.totals.excluded_count,
      }
  const canSubmit = !run && pending === 0

  async function submit() {
    setBusy('submit')
    try {
      const next = await kamiApi.submitPayroll()
      applyState(next)
      setConfirmSubmit(false)
      toast.success('Register sent to KAMI Payroll — snapshot locked')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the register.')
      refresh()
    } finally {
      setBusy(null)
    }
  }

  async function reopen() {
    setBusy('reopen')
    try {
      const next = await kamiApi.reopenPayroll()
      applyState(next)
      setConfirmReopen(false)
      toast.success('Payroll run reopened — punches and reviews are editable again')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reopen the run.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={`Payroll output · ${formatWorkDate(work_date)}`}
        title="The final register for KAMI Payroll."
        description="Approved attendance results and the payable hours that will be handed to KAMI Payroll. Sending locks the day's records and saves an audit snapshot."
        actions={
          run ? (
            <>
              <a
                href="/api/payroll/export"
                download
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border bg-card px-3.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download CSV
              </a>
              <Button variant="outline" onClick={() => setConfirmReopen(true)}>
                <Undo2 className="h-4 w-4" aria-hidden="true" />
                Reopen run
              </Button>
            </>
          ) : (
            <Button onClick={() => setConfirmSubmit(true)} disabled={!canSubmit || pending > 0}>
              <Send className="h-4 w-4" aria-hidden="true" />
              Send to KAMI Payroll
            </Button>
          )
        }
      />

      {run && (
        <div className="mb-4">
          <Banner tone="success" icon={<BadgeCheck className="h-4 w-4" aria-hidden="true" />}>
            <span className="font-semibold">Sent to KAMI Payroll</span> on {formatTimestamp(run.submitted_at)} by {run.submitted_by}. This
            register is a locked snapshot of {run.employee_count} approved employee days
            {run.excluded_count > 0 ? ` (${run.excluded_count} rejected day${run.excluded_count === 1 ? '' : 's'} excluded)` : ''}.
          </Banner>
        </div>
      )}

      {!run && pending > 0 && (
        <div className="mb-4">
          <Banner
            tone="warning"
            icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
            action={
              <Link to="/exceptions">
                <Button variant="outline" size="sm">
                  Open review queue
                </Button>
              </Link>
            }
          >
            <span className="font-semibold">
              {pending} attendance {pending === 1 ? 'exception still needs' : 'exceptions still need'} manager review.
            </span>{' '}
            The register is a preview until every exception is resolved — totals include pending days at their computed hours.
          </Banner>
        </div>
      )}

      {!run && pending === 0 && (
        <div className="mb-4">
          <Banner tone="info" icon={<Lock className="h-4 w-4" aria-hidden="true" />}>
            All {summary.total} records are resolved: {summary.counts.clean} clean, {summary.counts.approved} approved,{' '}
            {summary.counts.adjusted} adjusted{summary.counts.rejected > 0 ? `, ${summary.counts.rejected} rejected` : ''}. Send when
            you&apos;re ready.
          </Banner>
        </div>
      )}

      <section aria-label="Register totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Register payable"
          value={`${decimalHours(totals.payable_minutes)} hrs`}
          mono
          tone="primary"
          hint={run ? 'Locked snapshot sent to payroll' : pending > 0 ? 'Preview — pending days included' : 'Ready to send to payroll'}
        />
        <StatCard
          label="Employees paid"
          value={totals.employee_count}
          hint={`of ${summary.total} records${totals.excluded_count > 0 ? ` · ${totals.excluded_count} rejected` : ''}`}
        />
        <StatCard
          label="Overtime credited"
          value={hoursDecimalLabel(totals.ot_minutes)}
          mono
          hint={`After the OT start, ${policyRoundingLabel(policy)}`}
        />
        <StatCard
          label="Late deducted"
          value={`${totals.late_minutes} min`}
          mono
          hint={`After the ${policy.late_grace_minutes}-min grace period`}
        />
      </section>

      <section className="mt-6 overflow-hidden rounded-xl border border-border bg-card shadow-sm" aria-label="Payroll register">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-foreground">Payroll register</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {run ? 'Snapshot sent to KAMI Payroll' : 'Draft preview · updates live with every edit and review'} · {rows.length} rows
            </p>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">Hours = minutes ÷ 60, shown to 2 decimals</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/60 text-left">
                <th scope="col" className="px-5 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Employee
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Clock in
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Clock out
                </th>
                <th scope="col" className="px-3 py-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Late
                </th>
                <th scope="col" className="px-3 py-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  OT
                </th>
                <th scope="col" className="px-3 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Exception
                </th>
                <th scope="col" className="px-3 py-3 text-right text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                  Payable
                </th>
                {!run && (
                  <th scope="col" className="px-5 py-3 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                    Status
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const isPending = row.status === 'needs_review'
                return (
                  <tr
                    key={row.record_id}
                    className={cn('transition-colors hover:bg-secondary/30', isPending && 'bg-warning/[0.05]')}
                  >
                    <td className="px-5 py-3">
                      <p className="font-semibold whitespace-nowrap text-foreground">{row.employee.name}</p>
                      <p className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground">{row.employee.site}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[13px] tnum">{clockLabel(row.clock_in)}</td>
                    <td className="px-3 py-3 font-mono text-[13px] tnum">{clockLabel(row.clock_out)}</td>
                    <td className="px-3 py-3 text-right font-mono text-[13px] whitespace-nowrap tnum">
                      {row.late_minutes > 0 ? `${row.late_minutes} min` : '0'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[13px] whitespace-nowrap tnum">
                      {row.ot_minutes > 0 ? `${row.ot_minutes} min` : '0'}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        title={row.note ?? undefined}
                        className={cn(
                          'text-[13px]',
                          row.exception_summary === '—' ? 'text-muted-foreground/70' : 'font-medium text-foreground',
                        )}
                      >
                        {row.exception_summary}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span
                        className={cn(
                          'font-mono text-[13px] font-semibold whitespace-nowrap tnum',
                          row.payable_minutes == null && 'font-normal text-warning-ink',
                        )}
                      >
                        {row.payable_minutes == null ? 'Pending' : `${decimalHours(row.payable_minutes)} hrs`}
                      </span>
                    </td>
                    {!run && (
                      <td className="px-5 py-3">
                        <StatusPill status={row.status} />
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-secondary/50">
                <td colSpan={3} className="px-5 py-3.5 text-[13px] font-bold text-foreground">
                  Register total · {totals.employee_count} employees
                </td>
                <td className="px-3 py-3.5 text-right font-mono text-[13px] font-semibold tnum">{totals.late_minutes} min</td>
                <td className="px-3 py-3.5 text-right font-mono text-[13px] font-semibold tnum">{totals.ot_minutes} min</td>
                <td className="px-3 py-3.5 text-[13px] text-muted-foreground">
                  {totals.excluded_count > 0 ? `${totals.excluded_count} rejected, excluded` : 'No rejected records'}
                </td>
                <td className="px-3 py-3.5 text-right font-mono text-sm font-bold tnum">
                  {decimalHours(totals.payable_minutes)} hrs
                </td>
                {!run && <td className="px-5 py-3.5" />}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {run && run.lines.some((line) => line.note) && (
        <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm" aria-labelledby="notes-heading">
          <h2 id="notes-heading" className="text-sm font-bold tracking-tight text-foreground">
            Manager notes on adjusted days
          </h2>
          <ul className="mt-3 space-y-2">
            {run.lines
              .filter((line) => line.note)
              .map((line) => (
                <li key={line.record_id} className="text-[13px] leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">{line.employee.name}</span> — “{line.note}”
                </li>
              ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={submit}
        busy={busy === 'submit'}
        title="Send this register to KAMI Payroll?"
        description="This locks all 16 attendance records and saves a snapshot of the approved hours. You can reopen the run later if a manager needs to change a decision."
        confirmLabel="Send to payroll"
      >
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <div className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Employees paid</dt>
            <dd className="tnum mt-1 font-mono text-base font-bold">{totals.employee_count}</dd>
          </div>
          <div className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Payable hours</dt>
            <dd className="tnum mt-1 font-mono text-base font-bold">{decimalHours(totals.payable_minutes)} hrs</dd>
          </div>
          <div className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Overtime credited</dt>
            <dd className="tnum mt-1 font-mono text-base font-bold">{hoursDecimalLabel(totals.ot_minutes)}</dd>
          </div>
          <div className="rounded-lg bg-secondary/60 p-3">
            <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Late deducted</dt>
            <dd className="tnum mt-1 font-mono text-base font-bold">{totals.late_minutes} min</dd>
          </div>
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmReopen}
        onClose={() => setConfirmReopen(false)}
        onConfirm={reopen}
        busy={busy === 'reopen'}
        tone="danger"
        title="Reopen this payroll run?"
        description="The sent snapshot is removed and every punch and review becomes editable again. You will need to send the register again before it reaches KAMI Payroll."
        confirmLabel="Reopen run"
      />
    </div>
  )
}
