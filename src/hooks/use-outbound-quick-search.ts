import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'
import type { OutboundSearch } from '@/types/outbound'

export interface QuickSearchInput {
  niche: string
  region: string
  /** Campanha (perfil de cliente) existente; ausente = cria uma campanha na hora com `icp`. */
  campaignId?: string
  icp?: string
}

/**
 * Busca direta: usa a campanha escolhida ou cria uma "busca rápida" pausada
 * (status paused não gera buscas automáticas) e enfileira 1 busca manual.
 */
export const useOutboundQuickSearch = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  const userId = useAuthStore((s) => s.user?.id)
  const profileId = useAuthStore((s) => s.profile?.id)

  return useMutation({
    mutationFn: async (input: QuickSearchInput): Promise<OutboundSearch> => {
      // Checa a fila antes de criar campanha, para não deixar campanha órfã quando o banco recusar a 4ª busca.
      const open = await outboundService.countOpenOutboundSearches(companyId!)
      if (open >= outboundService.MAX_OPEN_SEARCHES) {
        throw new Error(`Já existem ${outboundService.MAX_OPEN_SEARCHES} buscas na fila ou em andamento. Aguarde uma terminar.`)
      }
      let campaignId = input.campaignId
      if (!campaignId) {
        const campaign = await outboundService.createOutboundCampaign(companyId!, profileId ?? null, {
          name: `${input.niche} · ${input.region}`,
          niches: [input.niche],
          regions: [input.region],
          icp: input.icp?.trim() || null,
          min_score: 60,
          daily_search_limit: 3,
          daily_company_limit: 100,
          mode: 'supervised',
          status: 'paused',
          target_pipeline_id: null,
          owner_user_ids: [],
        })
        campaignId = campaign.id
      }
      const [search] = await outboundService.createOutboundSearches(companyId!, userId!, campaignId, [
        { niche: input.niche, region: input.region },
      ])
      return search
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      queryClient.invalidateQueries({ queryKey: ['outbound-campaigns'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
