import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'
import type { OutboundSearch, OutboundSearchStatus } from '@/types/outbound'

const OPEN_STATUSES = new Set<OutboundSearchStatus>(['queued', 'running', 'stopping'])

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

const useSearchMutation = (fn: (companyId: string, id: string) => Promise<void>, okMessage: string) => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  return useMutation({
    mutationFn: (id: string) => fn(companyId!, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      toast.success(okMessage)
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useStopOutboundSearch = () =>
  useSearchMutation(outboundService.stopOutboundSearch, 'Parando a busca. O que já foi encontrado fica guardado.')

export const useHideOutboundSearch = () => useSearchMutation(outboundService.hideOutboundSearch, 'Busca removida da lista')

/** Repetir: nova busca manual com os mesmos parâmetros e a mesma campanha. */
export const useRepeatOutboundSearch = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  const userId = useAuthStore((s) => s.user?.id)
  return useMutation({
    mutationFn: (search: OutboundSearch) =>
      outboundService.createOutboundSearches(companyId!, userId!, search.campaign_id, [outboundService.comboFromSearch(search)]),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      toast.success('Busca repetida, está na fila')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useSearchCompanies = (searchId: string | undefined) => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    // Prefixo outbound-companies: o Realtime e as mutações de empresa já invalidam por ele.
    queryKey: ['outbound-companies', companyId, 'search-results', searchId],
    queryFn: () => outboundService.getSearchCompanies(companyId!, searchId!),
    enabled: !!companyId && !!searchId,
    staleTime: 5_000,
  })
}
