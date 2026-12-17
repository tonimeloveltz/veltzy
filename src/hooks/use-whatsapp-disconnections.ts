import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth.store'
import { useRoles } from '@/hooks/use-roles'
import { getOpenWhatsAppDisconnections } from '@/services/whatsapp-disconnections.service'

/** Quedas abertas de WhatsApp da empresa. So consulta para admin/super_admin. */
export const useWhatsAppDisconnections = () => {
  const companyId = useAuthStore((s) => s.company?.id)
  const { isAdmin } = useRoles()

  return useQuery({
    queryKey: ['whatsapp-disconnections', companyId],
    queryFn: () => getOpenWhatsAppDisconnections(companyId!),
    enabled: isAdmin && !!companyId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}
