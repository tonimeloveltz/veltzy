import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth.store'
import { supabase, veltzy } from '@/lib/supabase'
import type { WhatsAppProviderType } from '@/types/database'

interface WhatsAppStatusResult {
  provider: WhatsAppProviderType
  connected: boolean
}

export const useWhatsAppStatus = () => {
  const companyId = useAuthStore((s) => s.company?.id)

  return useQuery({
    queryKey: ['whatsapp-status', companyId],
    queryFn: async (): Promise<WhatsAppStatusResult> => {
      const { data: company } = await supabase
        .from('companies')
        .select('active_whatsapp_provider')
        .eq('id', companyId!)
        .single()

      const provider = (company?.active_whatsapp_provider ?? 'zapi') as WhatsAppProviderType

      if (provider === 'evolution') {
        return { provider: 'evolution', connected: true }
      }

      if (provider === 'cloud_api') {
        // Deriva de existir >=1 numero Cloud API ativo (V3), nao mais fixo true.
        // cloud_api_numbers vive no schema veltzy.
        const { data } = await veltzy()
          .from('cloud_api_numbers')
          .select('id')
          .eq('company_id', companyId!)
          .eq('status', 'active')
          .limit(1)
          .maybeSingle()

        return { provider: 'cloud_api', connected: !!data }
      }

      if (provider === 'waha') {
        // Deriva de existir >=1 instancia WAHA connected (espelha o cloud_api).
        // waha_instances vive no schema PUBLIC (usa `supabase`, nao `veltzy()`);
        // a RLS ja e company-scoped, entao o read direto do frontend funciona.
        const { data } = await supabase
          .from('waha_instances')
          .select('id')
          .eq('company_id', companyId!)
          .eq('product', 'veltzy') // sessao WAHA do Lemya na mesma empresa nao conta
          .eq('status', 'connected')
          .limit(1)
          .maybeSingle()

        return { provider: 'waha', connected: !!data }
      }

      const { data } = await supabase
        .from('oauth_integrations')
        .select('status')
        .eq('provider', 'zapi')
        .eq('company_id', companyId!)
        .maybeSingle()

      return {
        provider: 'zapi',
        connected: data?.status === 'connected',
      }
    },
    enabled: !!companyId,
    refetchInterval: 1000 * 60 * 2,
  })
}
