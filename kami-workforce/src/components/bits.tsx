import type { ReactNode } from 'react'
import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/format'
import type { ExceptionFlag, RecordStatus } from '@/lib/types'

const STATUS_META: Record<RecordStatus, { label: string; className: string; dot: string }> = {
  clean: { label: 'Clean', className: 'bg-success/10 text-success-ink', dot: 'bg-success' },
  needs_review: { label: 'Needs review', className: 'bg-warning/25 text-warning-ink', dot: 'bg-warning' },
  approved: { label: 'Approved', className: 'bg-primary/10 text-primary', dot: 'bg-primary' },
  adjusted: { label: 'Adjusted', className: 'bg-primary/10 text-primary', dot: 'bg-primary' },
  rejected: { label: 'Rejected', className: 'bg-destructive/10 text-destructive', dot: 'bg-destructive' },
}

export function StatusPill({ status, className }: { status: RecordStatus; className?: string }) {
  const meta = STATUS_META[status]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold',
        meta.className,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {meta.label}
    </span>
  )
}

export function ExceptionChip({ flag }: { flag: ExceptionFlag }) {
  return (
    <span
      title={flag.detail}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/35 bg-warning/15 px-1.5 py-0.5 text-[11px] font-semibold text-warning-ink"
    >
      <TriangleAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
      {flag.label}
    </span>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  mono,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'default' | 'warning' | 'success' | 'primary'
  mono?: boolean
}) {
  const valueTone =
    tone === 'warning'
      ? 'text-warning-ink'
      : tone === 'success'
        ? 'text-success-ink'
        : tone === 'primary'
          ? 'text-primary'
          : 'text-foreground'
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{label}</p>
        {icon && <span className="text-muted-foreground/70">{icon}</span>}
      </div>
      <p className={cn('mt-2 text-[28px] leading-none font-bold tracking-tight', mono && 'font-mono tnum', valueTone)}>
        {value}
      </p>
      {hint && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-5 pt-6 pb-7 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl space-y-2">
        <p className="text-[11px] font-bold tracking-[0.14em] text-primary/80 uppercase">{eyebrow}</p>
        <h1 className="text-[27px] leading-[1.1] font-bold tracking-tight text-balance sm:text-[32px]">{title}</h1>
        {description && <p className="max-w-xl text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

const BANNER_TONES = {
  success: 'border-success/30 bg-success/8 text-success-ink',
  warning: 'border-warning/45 bg-warning/12 text-warning-ink',
  info: 'border-primary/20 bg-primary/6 text-primary',
  neutral: 'border-border bg-secondary/60 text-muted-foreground',
}

export function Banner({
  tone,
  icon,
  children,
  action,
}: {
  tone: 'success' | 'warning' | 'info' | 'neutral'
  icon?: ReactNode
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border px-4 py-3 text-[13px] leading-relaxed sm:flex-row sm:items-center sm:justify-between',
        BANNER_TONES[tone],
      )}
    >
      <div className="flex items-start gap-2.5">
        {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
        <div>{children}</div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

export function InlineNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/80" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-[13px] leading-relaxed font-medium text-destructive" role="alert">
      <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

export function Label({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-foreground">
        {children}
      </label>
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

export const inputClass =
  'h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60'

export const timeInputClass =
  'h-8 w-[7rem] rounded-md border border-input bg-card px-2 font-mono text-[13px] tnum text-foreground shadow-sm transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60'
