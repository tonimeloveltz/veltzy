import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useOutboundCampaigns } from '@/hooks/use-outbound-campaigns'
import { ALL_CAMPAIGNS, PERIOD_OPTIONS } from '@/lib/outbound-labels'


interface FunnelFiltersProps {
  campaignId: string
  onCampaignChange: (id: string) => void
  periodDays: number
  onPeriodChange: (days: number) => void
}

export const FunnelFilters = ({ campaignId, onCampaignChange, periodDays, onPeriodChange }: FunnelFiltersProps) => {
  const { data: campaigns } = useOutboundCampaigns()
  return (
    <div className="flex flex-wrap gap-3">
      <Select value={campaignId} onValueChange={onCampaignChange}>
        <SelectTrigger className="w-full sm:w-64"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_CAMPAIGNS}>Todas as campanhas</SelectItem>
          {campaigns?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={String(periodDays)} onValueChange={(v) => onPeriodChange(Number(v))}>
        <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
        <SelectContent>
          {PERIOD_OPTIONS.map((p) => <SelectItem key={p.days} value={String(p.days)}>{p.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}
