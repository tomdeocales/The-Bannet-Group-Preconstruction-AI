import { NavLink } from 'react-router-dom'
import {
  CalendarClock,
  Check,
  Clock3,
  LayoutDashboard,
  Loader2,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn, formatWorkDate, initials } from '@/lib/format'
import type { State } from '@/lib/types'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  badgeKey?: 'pending'
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/attendance', label: 'Attendance', icon: CalendarClock },
  { to: '/exceptions', label: 'Exceptions', icon: ShieldAlert, badgeKey: 'pending' },
  { to: '/payroll', label: 'Payroll', icon: Wallet },
  { to: '/rules', label: 'Rules & notes', icon: SlidersHorizontal },
]

function BrandMark() {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
      <Clock3 className="h-4.5 w-4.5" aria-hidden="true" />
    </div>
  )
}

function BrandText() {
  return (
    <div className="min-w-0">
      <p className="text-[15px] leading-tight font-bold tracking-tight text-sidebar-foreground">KAMI Workforce</p>
      <p className="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Timekeeping → Payroll</p>
    </div>
  )
}

export function Sidebar({ state }: { state: State }) {
  const pending = state.summary.pending_count
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <div className="flex items-center gap-3 px-5 pt-6 pb-6">
        <BrandMark />
        <BrandText />
      </div>

      <p className="px-5 pb-2 text-[10px] font-bold tracking-[0.16em] text-muted-foreground/80 uppercase">Workflow</p>
      <nav aria-label="Main" className="flex-1 space-y-0.5 px-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const badge = item.badgeKey === 'pending' ? pending : 0
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                )
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
              {badge > 0 && (
                <span className="tnum ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-warning/30 px-1.5 py-0.5 text-[11px] font-bold text-warning-ink">
                  {badge}
                  <span className="sr-only"> waiting for review</span>
                </span>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="space-y-3 px-4 pb-5">
        <div className="flex items-center gap-3 rounded-lg border border-sidebar-border bg-card p-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
            {initials(state.manager.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-foreground">{state.manager.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{state.manager.role}</p>
          </div>
        </div>
        <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
          Prototype · Express + React + SQLite
        </p>
      </div>
    </aside>
  )
}

export function MobileNav({ state }: { state: State }) {
  const pending = state.summary.pending_count
  return (
    <div className="sticky top-0 z-30 border-b border-sidebar-border bg-sidebar lg:hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <BrandText />
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
            state.payroll.submitted ? 'bg-success/12 text-success-ink' : 'bg-secondary text-muted-foreground',
          )}
        >
          {state.payroll.submitted ? 'Sent' : 'Draft'}
        </span>
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const badge = item.badgeKey === 'pending' ? pending : 0
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors',
                  isActive ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
                )
              }
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
              {badge > 0 && <span className="tnum font-bold">· {badge}</span>}
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}

export function TopBar({ state }: { state: State }) {
  const submitted = state.payroll.submitted
  return (
    <div className="sticky top-0 z-20 hidden border-b border-border/80 bg-background/85 backdrop-blur lg:block">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground">
          Payroll cutoff · {formatWorkDate(state.work_date)}
        </p>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold',
              submitted ? 'bg-success/12 text-success-ink' : 'bg-secondary text-muted-foreground',
            )}
          >
            {submitted ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" aria-hidden="true" />
            )}
            {submitted ? 'Sent to payroll' : 'Draft register'}
          </span>
          <div className="flex items-center gap-2 border-l border-border pl-3">
            <div className="text-right leading-tight">
              <p className="text-xs font-semibold text-foreground">{state.manager.name}</p>
              <p className="text-[11px] text-muted-foreground">{state.manager.role}</p>
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
              {initials(state.manager.name)}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background">
      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">Loading attendance records…</p>
    </div>
  )
}

export function ErrorScreen({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-6 text-center">
      <p className="text-base font-semibold text-foreground">Could not load the prototype data</p>
      <p className="max-w-md text-sm text-muted-foreground">{message ?? 'The API did not respond. Try again.'}</p>
      <Button variant="outline" onClick={onRetry}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        Retry
      </Button>
    </div>
  )
}
