import { useNavigate } from 'react-router-dom'
import { WifiOff, X } from 'lucide-react'
import { useWhatsAppDisconnections } from '@/hooks/use-whatsapp-disconnections'
import { useDismissedDisconnections } from '@/hooks/use-dismissed-disconnections'
import { formatPhoneBR } from '@/lib/phone'
import type { WhatsAppDisconnection } from '@/types/whatsapp-disconnection'

const INTEGRATIONS_PATH = '/admin?tab=integracoes'

const bannerText = (items: WhatsAppDisconnection[]): string => {
  if (items.length > 1) {
    return `${items.length} números de WhatsApp desconectados. Clique para reconectar.`
  }
  const [item] = items
  const name = item.display_name || item.instance_ref
  const phone = item.phone_number ? ` (${formatPhoneBR(item.phone_number)})` : ''
  return `WhatsApp desconectado: ${name}${phone}. Clique para reconectar.`
}

/** Faixa no topo para admin enquanto houver instancia de WhatsApp desconectada. */
const WhatsAppDisconnectedBanner = () => {
  const navigate = useNavigate()
  const { data: open = [] } = useWhatsAppDisconnections()
  const openIds = open.map((d) => d.id)
  const { dismissed, dismiss } = useDismissedDisconnections()

  const hasUndismissed = open.some((d) => !dismissed.includes(d.id))

  return (
    <div aria-live="polite">
      {hasUndismissed && (
        <div className="flex items-center bg-destructive text-destructive-foreground">
          <button
            type="button"
            onClick={() => navigate(INTEGRATIONS_PATH)}
            className="flex min-w-0 flex-1 items-center gap-2 px-4 py-2 text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{bannerText(open)}</span>
          </button>
          <button
            type="button"
            onClick={() => dismiss(openIds)}
            aria-label="Fechar aviso"
            className="mr-2 shrink-0 rounded p-1 hover:bg-destructive-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}

export { WhatsAppDisconnectedBanner }
