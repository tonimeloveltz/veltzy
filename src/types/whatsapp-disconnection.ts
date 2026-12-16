/** Queda aberta de instancia WhatsApp (veltzy.whatsapp_disconnections, resolved_at nulo). */
export interface WhatsAppDisconnection {
  id: string
  provider: 'evolution' | 'waha'
  instance_ref: string
  display_name: string | null
  phone_number: string | null
  opened_at: string
}
