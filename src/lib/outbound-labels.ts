import type {
  OutboundCampaignStatus,
  OutboundCompanyStage,
  OutboundCompanyWithContacts,
  OutboundFunnelCounts,
  OutboundSearch,
  OutboundSearchStatus,
} from '@/types/outbound'

// Linguagem de negócio: nada de "ICP", "score", "pipeline" na tela.

export const campaignStatusLabel: Record<OutboundCampaignStatus, string> = {
  draft: 'Rascunho',
  active: 'Ativa',
  paused: 'Pausada',
  archived: 'Arquivada',
}

export const companyStageLabel: Record<OutboundCompanyStage, string> = {
  found: 'Encontrada',
  qualified: 'Qualificada',
  discarded: 'Descartada',
  contact_found: 'Com decisor',
  no_contact: 'Sem decisor',
  approved: 'Aprovada',
  contacted: 'Abordada',
  replied: 'Respondeu',
  in_conversation: 'Em conversa',
  meeting_booked: 'Reunião agendada',
  lost: 'Perdida',
}

export interface FunnelColumn {
  key: keyof Omit<OutboundFunnelCounts, 'cost_usd' | 'discarded'>
  label: string
  /** Etapas da lista de empresas que esta coluna abre ao clicar. */
  stages: OutboundCompanyStage[]
}

/** 7 colunas do funil (contagem cumulativa por evento, vinda da RPC). */
export const FUNNEL_COLUMNS: FunnelColumn[] = [
  { key: 'found', label: 'Encontradas', stages: [] },
  { key: 'qualified', label: 'Qualificadas', stages: ['qualified', 'contact_found', 'no_contact', 'approved'] },
  { key: 'contact_found', label: 'Com decisor', stages: ['contact_found', 'approved'] },
  { key: 'contacted', label: 'Abordadas', stages: ['contacted'] },
  { key: 'replied', label: 'Responderam', stages: ['replied'] },
  { key: 'in_conversation', label: 'Em conversa', stages: ['in_conversation'] },
  { key: 'meeting_booked', label: 'Agendadas', stages: ['meeting_booked'] },
]

export const formatUsd = (value: number): string =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })

/** "a, b\nc" → ['a','b','c'] sem vazios nem repetidos. */
export const parseList = (text: string): string[] =>
  [...new Set(text.split(/[\n,;]/).map((s) => s.trim()).filter(Boolean))]

export const ALL_CAMPAIGNS = 'all'
export const PERIOD_OPTIONS = [
  { days: 7, label: 'Últimos 7 dias' },
  { days: 30, label: 'Últimos 30 dias' },
  { days: 90, label: 'Últimos 90 dias' },
] as const

export const searchStatusTone: Record<OutboundSearchStatus, string> = {
  queued: 'bg-muted text-muted-foreground',
  running: 'bg-primary/15 text-primary',
  stopping: 'bg-accent text-accent-foreground',
  stopped: 'bg-secondary text-secondary-foreground',
  done: 'bg-secondary text-secondary-foreground',
  failed: 'bg-destructive/15 text-destructive',
  blocked: 'bg-accent text-accent-foreground',
  canceled: 'bg-muted text-muted-foreground',
}

/** "Na fila", "Buscando", "Concluída: 18 encontradas, 12 novas"... */
export const searchStatusText = (s: Pick<OutboundSearch, 'status' | 'places_found' | 'new_count'>): string => {
  switch (s.status) {
    case 'queued': return 'Na fila'
    case 'running': return 'Buscando'
    case 'stopping': return 'Parando'
    case 'stopped': {
      const found = s.places_found ?? 0
      return `Parada: ${found} ${found === 1 ? 'encontrada' : 'encontradas'}`
    }
    case 'done': {
      const found = s.places_found ?? 0
      const fresh = s.new_count ?? 0
      return `Concluída: ${found} ${found === 1 ? 'encontrada' : 'encontradas'}, ${fresh} ${fresh === 1 ? 'nova' : 'novas'}`
    }
    case 'failed': return 'Falhou'
    case 'blocked': return 'Pausada por segurança'
    case 'canceled': return 'Cancelada'
  }
}

export const formatDay = (iso: string): string =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** "Campanha X · dentista em Campinas · 30/11". Sem busca = empresas anteriores ao registro de buscas. */
export const companyOriginText = (c: Pick<OutboundCompanyWithContacts, 'campaign' | 'search'>): string => {
  const parts = [c.campaign?.name ?? 'Campanha removida']
  if (c.search) {
    parts.push(c.search.query, formatDay(c.search.created_at))
    if (c.search.origin === 'scheduled') parts.push('automática')
  } else {
    parts.push('busca de teste')
  }
  return parts.join(' · ')
}
