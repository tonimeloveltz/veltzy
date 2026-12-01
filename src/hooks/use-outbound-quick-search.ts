import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth.store'
import * as outboundService from '@/services/outbound.service'
import type { OutboundSearch } from '@/types/outbound'

export interface QuickSearchInput {
  /** Um ou mais termos ("dentista, ortodontista"): uma busca por termo, até o limite de buscas abertas. */
  niches: string[]
  region: string
  /** Campanha (perfil de cliente) existente; ausente = cria uma campanha na hora com `icp`. */
  campaignId?: string
  icp?: string
  /** Com campanha existente: o texto do perfil foi editado e deve ser salvo nela antes da busca. */
  icpChanged?: boolean
  geo?: outboundService.SearchGeo | null
  depth: number
  maxTimeSeconds: number
  targetQty: number
}

/**
 * Busca direta: usa a campanha escolhida ou cria uma "busca rápida" pausada
 * (paused não gera buscas automáticas) e enfileira as buscas manuais.
 */
export const useOutboundQuickSearch = () => {
  const queryClient = useQueryClient()
  const companyId = useAuthStore((s) => s.company?.id)
  const userId = useAuthStore((s) => s.user?.id)
  const profileId = useAuthStore((s) => s.profile?.id)

  return useMutation({
    mutationFn: async (input: QuickSearchInput): Promise<OutboundSearch[]> => {
      // Checa a fila antes de criar campanha, para não deixar campanha órfã quando o banco recusar.
      const open = await outboundService.countOpenOutboundSearches(companyId!)
      const slots = outboundService.MAX_OPEN_SEARCHES - open
      if (slots <= 0) {
        throw new Error(`Já existem ${outboundService.MAX_OPEN_SEARCHES} buscas na fila ou em andamento. Aguarde uma terminar.`)
      }
      const niches = input.niches.slice(0, slots)
      if (niches.length < input.niches.length) {
        toast.info(`Cabem ${slots} buscas agora; ${input.niches.length - niches.length} ficaram de fora.`)
      }
      let campaignId = input.campaignId
      if (!campaignId) {
        const campaign = await outboundService.createOutboundCampaign(companyId!, profileId ?? null, {
          name: `${niches.join(', ')} em ${input.region.split(',')[0].trim()}`,
          niches,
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
      } else if (input.icpChanged && input.icp?.trim()) {
        await outboundService.updateOutboundCampaignIcp(companyId!, campaignId, input.icp.trim())
      }
      return outboundService.createOutboundSearches(
        companyId!,
        userId!,
        campaignId,
        niches.map((niche) => ({
          niche,
          region: input.region,
          geo: input.geo,
          depth: input.depth,
          max_time_seconds: input.maxTimeSeconds,
          target_qty: input.targetQty,
        })),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outbound-searches'] })
      queryClient.invalidateQueries({ queryKey: ['outbound-campaigns'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })
}
