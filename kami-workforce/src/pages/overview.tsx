import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CircleCheck,
  ShieldAlert,
  Timer,
  Users,
  Wallet,
} from 'lucide-react'
import { Banner, ExceptionChip, PageHeader, StatCard } from '@/components/bits'
import { Button } from '@/components/ui/button'
import {
  clockLabel,
  compactHours,
  decimalHours,
  formatTimestamp,
  formatWorkDate,
  hoursDecimalLabel,
  lateCutoffLabel,
  payableLabel,
  policyRoundingLabel,
  time12,
} from '@/lib/format'
import { useAppState } from '@/lib/state'

export default function OverviewPage() {
  const { state } = useAppState()
  if (!state) return null

  const { summary, payroll, records, policy, work_date, sites } = state
  const run = payroll.submitted ? payroll.run : null
  const pendingRecords = records.filter((record) => record.calc.status === 'needs_review')
  const pending = pendingRecords.length
  const settledCount = summary.counts.clean + summary.counts.approved + summary.counts.adjusted
  const readyHours = decimalHours(summary.payable_ready_minutes)

  const steps = [
    {
      icon: CalendarClock,
      title: 'Attendance input',
      metric: `${summary.total} records · ${sites.length} sites`,
      to: '/attendance',
      linkLabel: 'Edit times',
    },
    {
      icon: Timer,
      title: 'Rule processing',
      metric: `Grace ${policy.late_grace_minutes} min · OT after ${time12(policy.ot_start)} · ${policyRoundingLabel(policy)}`,
      to: '/rules',
      linkLabel: 'Review rules',
    },
    {
      icon: ShieldAlert,
      title: 'Manager review',
      metric: pending > 0 ? `${pending} exception${pending === 1 ? '' : 's'} waiting` : 'All exceptions resolved',
      to: '/exceptions',
      linkLabel: 'Open queue',
    },
    {
      icon: Wallet,
      title: 'Payroll output',
      metric: run
        ? `Sent · ${hoursDecimalLabel(run.total_payable_minutes)}`
        : pending > 0
          ? `${readyHours} hrs confirmed so far`
          : `${readyHours} hrs ready to send`,
      to: '/payroll',
      linkLabel: 'View register',
    },
  ]

  return (
    <div>
      <PageHeader
        eyebrow={`Payroll cutoff · ${formatWorkDate(work_date)} · Day shift`}
        title="From clock-out to approved payroll."
        description="One workday across three sites. Review attendance exceptions, apply the client's pay rules, then hand the final payable hours to KAMI Payroll."
      />

      {run && (
        <div className="mb-5">
          <Banner
            tone="success"
            icon={<BadgeCheck className="h-4 w-4" aria-hidden="true" />}
            action={
              <Link to="/payroll">
                <Button variant="outline" size="sm">
                  View register
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            }
          >
            <span className="font-semibold">Register sent to KAMI Payroll.</span> {formatTimestamp(run.submitted_at)} by{' '}
            {run.submitted_by} — {run.employee_count} employees, {hoursDecimalLabel(run.total_payable_minutes)} payable.
          </Banner>
        </div>
      )}

      <section aria-label="Today at a glance" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Employees on shift"
          value={summary.total}
          hint={`Across ${sites.join(', ')}`}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Clean days"
          value={summary.counts.clean}
          hint="Passed the rules — no review needed"
          tone="success"
          icon={<CircleCheck className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Needs review"
          value={pending}
          hint={pending > 0 ? 'Blocks the register until resolved' : 'Review queue is clear'}
          tone={pending > 0 ? 'warning' : 'success'}
          icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Payable hours"
          value={`${readyHours} hrs`}
          hint={`Confirmed for ${settledCount} of ${summary.total} employees`}
          mono
          tone="primary"
          icon={<Wallet className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      <section aria-label="Workflow" className="mt-6 overflow-hidden rounded-xl border border-border bg-border shadow-sm">
        <div className="grid gap-px sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => {
            const Icon = step.icon
            return (
              <div key={step.title} className="flex flex-col gap-3 bg-card p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground/80">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <Icon className="h-4 w-4 text-muted-foreground/70" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-bold tracking-tight text-foreground">{step.title}</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{step.metric}</p>
                </div>
                <Link
                  to={step.to}
                  className="mt-auto inline-flex w-fit items-center gap-1 text-xs font-bold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {step.linkLabel}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-span-3" aria-labelledby="waiting-heading">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 id="waiting-heading" className="text-sm font-bold tracking-tight">
                Waiting on review
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Managers must approve, adjust or reject these before the register can go to payroll.
              </p>
            </div>
            {pending > 0 && (
              <span className="tnum shrink-0 rounded-full bg-warning/25 px-2.5 py-1 text-xs font-bold text-warning-ink">
                {pending}
              </span>
            )}
          </div>

          {pending === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <CircleCheck className="h-8 w-8 text-success" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">Queue is clear</p>
              <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
                Every exception has been resolved. The payable register is ready to send to KAMI Payroll.
              </p>
              <Link to="/payroll" className="mt-2">
                <Button size="sm" variant="outline">
                  Review payroll register
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {pendingRecords.slice(0, 5).map((record) => {
                  const { calc, employee } = record
                  return (
                    <li
                      key={record.id}
                      className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <p className="text-sm font-semibold text-foreground">{employee.name}</p>
                          <p className="text-xs text-muted-foreground">{employee.site}</p>
                        </div>
                        <p className="tnum mt-0.5 font-mono text-xs text-muted-foreground">
                          {clockLabel(calc.effective_clock_in)} → {calc.effective_clock_out ? clockLabel(calc.effective_clock_out) : 'no clock-out'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {calc.exceptions.map((flag) => (
                          <ExceptionChip key={flag.code} flag={flag} />
                        ))}
                        <span className="tnum ml-1 font-mono text-xs font-semibold text-foreground">
                          {payableLabel(calc.payable_minutes)}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <div className="flex items-center justify-between gap-3 border-t border-border bg-secondary/40 px-5 py-3">
                <p className="text-xs text-muted-foreground">
                  {pending > 5 ? `+ ${pending - 5} more in the review queue` : 'Each review takes one decision per day.'}
                </p>
                <Link
                  to="/exceptions"
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary underline-offset-4 hover:underline"
                >
                  Open review queue
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm lg:col-span-2" aria-labelledby="policy-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="policy-heading" className="text-sm font-bold tracking-tight">
              Active policy
            </h2>
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Client rules</span>
          </div>
          <dl className="mt-4 space-y-3 text-[13px]">
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Shift</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">
                {time12(policy.shift_start)} – {time12(policy.shift_end)}, {compactHours(policy.unpaid_lunch_minutes)} hr unpaid lunch
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Late arrival</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">
                After {lateCutoffLabel(policy)} → full lateness deducted from {time12(policy.shift_start)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Overtime</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">
                Counts after {time12(policy.ot_start)}, {policyRoundingLabel(policy)}
                {policy.ot_min_qualifying_minutes > 0 ? `, min ${policy.ot_min_qualifying_minutes} min to qualify` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Early out</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">
                Past {policy.early_grace_minutes} min grace → full time deducted
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Unusual OT</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">
                {compactHours(policy.unusual_ot_threshold_minutes)} h or more → manager review
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">Missing punch</dt>
              <dd className="mt-0.5 leading-relaxed text-foreground">Day held as Pending until a manager resolves it</dd>
            </div>
          </dl>
          <div className="mt-5 border-t border-border pt-3">
            <Link
              to="/rules"
              className="inline-flex items-center gap-1 text-xs font-bold text-primary underline-offset-4 hover:underline"
            >
              Edit rules, assumptions & questions
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
