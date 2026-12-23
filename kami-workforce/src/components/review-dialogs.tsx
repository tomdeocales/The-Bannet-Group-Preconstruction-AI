import { useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorText, Label, inputClass } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { kamiApi } from '@/lib/api'
import { clockLabel, decimalHours, payableLabel, time12 } from '@/lib/format'
import { useAppState } from '@/lib/state'
import type { AttendanceRecord, Calc } from '@/lib/types'

interface DialogProps {
  record: AttendanceRecord | null
  onClose: () => void
}

function PreviewPanel({ preview, error }: { preview: Calc | null; error: string | null }) {
  if (error) return <ErrorText>{error}</ErrorText>
  if (!preview) {
    return <p className="text-[13px] text-muted-foreground">Recalculating…</p>
  }
  const cells = [
    { label: 'Late', value: preview.late_minutes > 0 ? `${preview.late_minutes} min` : '0 min', warn: preview.late_minutes > 0 },
    { label: 'Early out', value: preview.early_minutes > 0 ? `${preview.early_minutes} min` : '0 min', warn: preview.early_minutes > 0 },
    { label: 'OT credited', value: preview.ot_minutes > 0 ? `${preview.ot_minutes} min` : '0 min', warn: false },
    {
      label: 'Payable',
      value: preview.payable_minutes == null ? 'Pending' : `${decimalHours(preview.payable_minutes)} hrs`,
      warn: preview.payable_minutes == null,
      strong: true,
    },
  ]
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cells.map((cell) => (
          <div key={cell.label}>
            <p className="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">{cell.label}</p>
            <p
              className={[
                'tnum mt-1 font-mono text-sm',
                cell.strong ? 'font-bold' : 'font-semibold',
                cell.warn ? 'text-warning-ink' : 'text-foreground',
              ].join(' ')}
            >
              {cell.value}
            </p>
          </div>
        ))}
      </div>

      {preview.effective_clock_in && preview.effective_clock_out && !preview.invalid_times && (
        <p className="tnum font-mono text-[11px] text-muted-foreground">
          {time12(preview.effective_clock_in)} → {time12(preview.effective_clock_out)}
          {preview.ot_raw_minutes > 0
            ? ` · ${preview.ot_raw_minutes} min after OT start → ${preview.ot_minutes} min credited`
            : ''}
          {preview.ot_forfeited_minutes > 0 ? ` (${preview.ot_forfeited_minutes} min forfeited)` : ''}
        </p>
      )}

      {preview.exceptions.length > 0 && (
        <ul className="space-y-1">
          {preview.exceptions.map((flag) => (
            <li key={flag.code} className="flex items-start gap-1.5 text-[12px] leading-relaxed text-warning-ink">
              <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold">{flag.label}.</span> {flag.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
      {preview.exceptions.length === 0 && preview.payable_minutes != null && (
        <p className="text-[12px] font-medium text-success-ink">No exceptions remain — this day will pass cleanly.</p>
      )}
    </div>
  )
}

export function AdjustDialog({ record, onClose }: DialogProps) {
  const { applyState } = useAppState()
  const [clockIn, setClockIn] = useState('')
  const [clockOut, setClockOut] = useState('')
  const [excusedLate, setExcusedLate] = useState(false)
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState<Calc | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!record) return
    const prior = record.review?.action === 'adjusted' ? record.review : null
    setClockIn(prior?.adjusted_clock_in ?? record.clock_in ?? '')
    setClockOut(prior?.adjusted_clock_out ?? record.clock_out ?? '')
    setExcusedLate(!!prior?.excused_late)
    setNote('')
    setError(null)
    setPreview(null)
    setPreviewError(null)
  }, [record])

  useEffect(() => {
    if (!record) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const result = await kamiApi.preview({
          clock_in: clockIn || null,
          clock_out: clockOut || null,
          excused_late: excusedLate,
        })
        if (!cancelled) {
          setPreview(result.calc)
          setPreviewError(null)
        }
      } catch (err) {
        if (!cancelled) setPreviewError(err instanceof Error ? err.message : 'Could not preview this change.')
      }
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [record, clockIn, clockOut, excusedLate])

  async function save() {
    if (!record) return
    setSaving(true)
    setError(null)
    try {
      const next = await kamiApi.review(record.id, {
        action: 'adjust',
        clock_in: clockIn || null,
        clock_out: clockOut || null,
        excused_late: excusedLate,
        note,
      })
      applyState(next)
      const updated = next.records.find((item) => item.id === record.id)
      toast.success(`${record.employee.name} adjusted — ${payableLabel(updated?.calc.payable_minutes)} held for the register`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the adjustment.')
    } finally {
      setSaving(false)
    }
  }

  if (!record) return null

  return (
    <Dialog
      open={!!record}
      onClose={onClose}
      wide
      title={`Adjust ${record.employee.name}'s day`}
      description={`${record.employee.code} · ${record.employee.role} · ${record.employee.site}. Recorded punches: ${clockLabel(record.clock_in)} → ${clockLabel(record.clock_out)}.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save adjustment'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="adjust-in">Clock in</Label>
            <input
              id="adjust-in"
              type="time"
              value={clockIn}
              onChange={(event) => setClockIn(event.target.value)}
              className={inputClass + ' font-mono tnum'}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adjust-out">Clock out</Label>
            <input
              id="adjust-out"
              type="time"
              value={clockOut}
              onChange={(event) => setClockOut(event.target.value)}
              className={inputClass + ' font-mono tnum'}
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-card p-3">
          <input
            type="checkbox"
            checked={excusedLate}
            onChange={(event) => setExcusedLate(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--color-primary)]"
          />
          <span>
            <span className="block text-[13px] font-semibold text-foreground">Excuse the late arrival</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
              Waives the late deduction for this day without changing the recorded punch.
            </span>
          </span>
        </label>

        <div className="rounded-lg border border-border bg-secondary/50 p-4">
          <p className="mb-3 text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">Recalculated result</p>
          <PreviewPanel preview={preview} error={previewError} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="adjust-note">Manager note (required)</Label>
          <textarea
            id="adjust-note"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Verified with site supervisor — employee was on the floor at 9:05 AM."
            className={inputClass + ' h-auto py-2 leading-relaxed'}
          />
        </div>

        {error && <ErrorText>{error}</ErrorText>}
      </div>
    </Dialog>
  )
}

export function RejectDialog({ record, onClose }: DialogProps) {
  const { applyState } = useAppState()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setNote('')
    setError(null)
  }, [record])

  async function save() {
    if (!record) return
    setSaving(true)
    setError(null)
    try {
      const next = await kamiApi.review(record.id, { action: 'reject', note })
      applyState(next)
      toast.success(`${record.employee.name}'s day rejected — excluded from this payroll run`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject this record.')
    } finally {
      setSaving(false)
    }
  }

  if (!record) return null

  return (
    <Dialog
      open={!!record}
      onClose={onClose}
      title={`Reject ${record.employee.name}'s day?`}
      description="The day is removed from this payroll run with 0 payable hours. The record stays on file and the rejection is logged under the manager's name."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={save} disabled={saving}>
            {saving ? 'Rejecting…' : 'Reject day'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="reject-note">Reason (required)</Label>
          <textarea
            id="reject-note"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Duplicate punch — employee did not report to site this day."
            className={inputClass + ' h-auto py-2 leading-relaxed'}
          />
        </div>
        {error && <ErrorText>{error}</ErrorText>}
      </div>
    </Dialog>
  )
}
