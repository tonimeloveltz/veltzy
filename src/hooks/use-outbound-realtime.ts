import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth.store'

const OUTBOUND_QUERY_KEYS = ['outbound-funnel', 'outbound-companies', 'outbound-searches'] as const
const DEBOUNCE_MS = 1_000

/**
 * Realtime da prospecção ativa: só invalida as consultas (a contagem vem da RPC).
 * Com debounce de 1 s porque a ingestão chega em lote e dispara N INSERTs seguidos.
 */
export const useOutboundRealtime = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)

  useEffect(() => {
    if (!companyId) return

    let timer: ReturnType<typeof setTimeout> | null = null
    const scheduleInvalidate = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        OUTBOUND_QUERY_KEYS.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }))
      }, DEBOUNCE_MS)
    }

    const filter = `company_id=eq.${companyId}`
    const channel = supabase
      .channel(`outbound:${companyId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'veltzy', table: 'outbound_companies', filter }, scheduleInvalidate)
      .on('postgres_changes', { event: 'UPDATE', schema: 'veltzy', table: 'outbound_companies', filter }, scheduleInvalidate)
      .on('postgres_changes', { event: 'INSERT', schema: 'veltzy', table: 'outbound_events', filter }, scheduleInvalidate)
      .on('postgres_changes', { event: 'INSERT', schema: 'veltzy', table: 'outbound_searches', filter }, scheduleInvalidate)
      .on('postgres_changes', { event: 'UPDATE', schema: 'veltzy', table: 'outbound_searches', filter }, scheduleInvalidate)
      .on('postgres_changes', { event: 'INSERT', schema: 'veltzy', table: 'outbound_search_results', filter }, scheduleInvalidate)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`[Outbound Realtime] ${status}`)
        }
      })

    return () => {
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [companyId, queryClient])
}
