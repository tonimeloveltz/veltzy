import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth.store'
import { getEventPipelineIds } from '@/services/events.service'

/** Ids dos pipelines ligados a eventos, para separar do funil comercial. */
export const useEventPipelineIds = () => {
  const companyId = useAuthStore((s) => s.company?.id)
  return useQuery({
    queryKey: ['event-pipeline-ids', companyId],
    queryFn: () => getEventPipelineIds(companyId!),
    enabled: !!companyId,
    staleTime: 60_000,
  })
}
