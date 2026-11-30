import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'

export const useOutboundApiTokens = () => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-api-tokens', companyId],
    queryFn: () => outboundService.getOutboundApiTokens(companyId!),
    enabled: !!companyId,
  })
}

export const useCreateOutboundApiToken = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (label: string) => outboundService.createOutboundApiToken(label),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['outbound-api-tokens'] }),
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useRevokeOutboundApiToken = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => outboundService.revokeOutboundApiToken(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-api-tokens'] })
      toast.success('Chave revogada')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
