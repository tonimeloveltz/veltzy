import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'
import type { OutboundCampaignInput } from '@/types/outbound'

export const useOutboundCampaigns = () => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-campaigns', companyId],
    queryFn: () => outboundService.getOutboundCampaigns(companyId!),
    enabled: !!companyId,
    staleTime: 15_000,
  })
}

export const useSaveOutboundCampaign = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  const profileId = useAuthStore((s) => s.profile?.id)
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: OutboundCampaignInput }) =>
      id
        ? outboundService.updateOutboundCampaign(companyId!, id, input)
        : outboundService.createOutboundCampaign(companyId!, profileId ?? null, input),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['outbound-campaigns'] })
      toast.success(vars.id ? 'Campanha atualizada' : 'Campanha criada')
    },
    onError: (err: Error) => toast.error(err.message),
  })
}

export const useUpdateOutboundCampaignIcp = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  return useMutation({
    mutationFn: ({ id, icp }: { id: string; icp: string }) => outboundService.updateOutboundCampaignIcp(companyId!, id, icp),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['outbound-campaigns'] }),
    onError: (err: Error) => toast.error(err.message),
  })
}
