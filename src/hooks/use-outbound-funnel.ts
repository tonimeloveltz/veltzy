import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'

export const useOutboundFunnel = (campaignId: string | null, from: string, to: string) => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['outbound-funnel', companyId, campaignId, from, to],
    queryFn: () => outboundService.getOutboundFunnelCounts(campaignId, from, to),
    enabled: !!companyId,
    staleTime: 10_000,
  })
}
