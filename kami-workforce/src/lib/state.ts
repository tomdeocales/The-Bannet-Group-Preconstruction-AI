import useSWR from 'swr'
import { fetchState } from './api'
import type { State } from './types'

export function useAppState() {
  const { data, error, isLoading, mutate } = useSWR<State>('kami-state', fetchState, {
    revalidateOnFocus: false,
  })

  const applyState = (next: State) => mutate(next, { revalidate: false })

  return { state: data, error, isLoading, applyState, refresh: () => mutate() }
}
