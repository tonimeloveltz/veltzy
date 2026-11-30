import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'

export const useOutboundCompanies = (filter: outboundService.OutboundCompaniesFilter, enabled = true) => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-companies', companyId, filter],
    queryFn: () => outboundService.getOutboundCompanies(companyId!, filter),
    enabled: !!companyId && enabled,
    staleTime: 10_000,
  })
}

export const useDiscardOutboundCompany = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      outboundService.discardOutboundCompany(companyId!, id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-companies'] })
      queryClient.invalidateQueries({ queryKey: ['outbound-funnel'] })
      toast.success('Empresa descartada')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useEraseOutboundContact = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (contactId: string) => outboundService.eraseOutboundContact(contactId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-companies'] })
      toast.success('Contato excluído e bloqueado para novos envios')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
