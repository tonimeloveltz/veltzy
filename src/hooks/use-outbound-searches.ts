import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'
import type { OutboundSearchStatus } from '@/types/outbound'

const OPEN_STATUSES = new Set<OutboundSearchStatus>(['queued', 'running'])

export const useOutboundSearches = (filter: outboundService.OutboundSearchesFilter) => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-searches', companyId, filter],
    queryFn: () => outboundService.getOutboundSearches(companyId!, filter),
    enabled: !!companyId,
    staleTime: 10_000,
    // Rede de segurança se o Realtime cair: enquanto houver busca aberta, consulta a cada 30 s.
    refetchInterval: (query) => (query.state.data?.some((s) => OPEN_STATUSES.has(s.status)) ? 30_000 : false),
  })
}

export const useOpenOutboundSearchesCount = (enabled: boolean) => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-searches', companyId, 'open-count'],
    queryFn: () => outboundService.countOpenOutboundSearches(companyId!),
    enabled: !!companyId && enabled,
    staleTime: 0,
  })
}

export const useCreateOutboundSearches = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  const userId = useAuthStore((s) => s.user?.id)
  return useMutation({
    mutationFn: ({ campaignId, combos }: { campaignId: string; combos: outboundService.SearchCombo[] }) =>
      outboundService.createOutboundSearches(companyId!, userId!, campaignId, combos),
    onSuccess: (rows) => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      toast.success(rows.length === 1 ? 'Busca na fila' : `${rows.length} buscas na fila`)
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useCancelOutboundSearch = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  return useMutation({
    mutationFn: (id: string) => outboundService.cancelOutboundSearch(companyId!, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      toast.success('Busca cancelada')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
