import { veltzy as db } from '@/lib/supabase'
import type { WhatsAppDisconnection } from '@/types/whatsapp-disconnection'

/**
 * Quedas de WhatsApp ainda abertas da empresa. A tabela e aberta/fechada pelo
 * gatilho do Hub em evolution_instances/waha_instances; aqui so leitura.
 */
export const getOpenWhatsAppDisconnections = async (
  companyId: string,
): Promise<WhatsAppDisconnection[]> => {
  const { data, error } = await db()
    .from('whatsapp_disconnections')
    .select('id, provider, instance_ref, display_name, phone_number, opened_at')
    .eq('company_id', companyId)
    .is('resolved_at', null)
    .order('opened_at')

  if (error) throw error
  return (data ?? []) as WhatsAppDisconnection[]
}
