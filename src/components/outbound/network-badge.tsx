import { Network } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useOutboundNetworks } from '@/hooks/use-outbound-companies'

interface NetworkBadgeProps {
  domain: string | null | undefined
  className?: string
}

/** "Mesma rede (N unidades)": outras empresas do tenant com o mesmo domínio. */
export const NetworkBadge = ({ domain, className }: NetworkBadgeProps) => {
  const unitsOf = useOutboundNetworks()
  const units = unitsOf(domain)
  if (units < 2) return null
  return (
    <span title={`${units} unidades com o site ${domain}`}
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground', className)}>
      <Network className="h-3 w-3" /> Mesma rede ({units} unidades)
    </span>
  )
}
