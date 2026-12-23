import type { Calc, Policy, State } from './types'

async function request<T>(url: string, options?: { method?: string; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method: options?.method ?? 'GET',
    headers: options?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json') ? await response.json() : await response.text()
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'Request failed. Please try again.'
    throw new Error(message)
  }
  return payload as T
}

export const fetchState = () => request<State>('/api/state')

export const kamiApi = {
  updatePunch(id: number, body: { clock_in?: string | null; clock_out?: string | null }) {
    return request<State>(`/api/records/${id}`, { method: 'PATCH', body })
  },
  review(
    id: number,
    body: {
      action: 'approve' | 'adjust' | 'reject'
      clock_in?: string | null
      clock_out?: string | null
      excused_late?: boolean
      note?: string
    },
  ) {
    return request<State>(`/api/records/${id}/review`, { method: 'POST', body })
  },
  undoReview(id: number) {
    return request<State>(`/api/records/${id}/review`, { method: 'DELETE' })
  },
  savePolicy(policy: Policy) {
    return request<State>('/api/policy', { method: 'PUT', body: policy })
  },
  submitPayroll() {
    return request<State>('/api/payroll/submit', { method: 'POST' })
  },
  reopenPayroll() {
    return request<State>('/api/payroll/reopen', { method: 'POST' })
  },
  resetDemo() {
    return request<State>('/api/demo/reset', { method: 'POST' })
  },
  preview(body: { clock_in: string | null; clock_out: string | null; excused_late: boolean }) {
    return request<{ calc: Calc }>('/api/preview', { method: 'POST', body })
  },
}
