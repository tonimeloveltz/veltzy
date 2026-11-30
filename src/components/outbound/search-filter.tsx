import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useOutboundSearches } from '@/hooks/use-outbound-searches'
import { NO_SEARCH } from '@/services/outbound.service'
import { formatDay } from '@/lib/outbound-labels'

export const ALL_SEARCHES = 'all'

interface SearchFilterProps {
  campaignId: string | null
  value: string
  onChange: (value: string) => void
}

/** Filtra a lista de empresas pela busca que as trouxe. */
export const SearchFilter = ({ campaignId, value, onChange }: SearchFilterProps) => {
  const { data: searches } = useOutboundSearches({ campaignId: campaignId ?? undefined, limit: 50 })
  const finished = (searches ?? []).filter((s) => s.status === 'done' || s.status === 'running')
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-72"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_SEARCHES}>Todas as buscas</SelectItem>
        {finished.map((s) => (
          <SelectItem key={s.id} value={s.id}>{s.query} · {formatDay(s.created_at)}{s.origin === 'scheduled' ? ' · automática' : ''}</SelectItem>
        ))}
        <SelectItem value={NO_SEARCH}>Busca de teste (antes do registro)</SelectItem>
      </SelectContent>
    </Select>
  )
}
