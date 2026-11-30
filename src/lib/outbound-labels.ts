import type { OutboundCampaignStatus, OutboundCompanyStage, OutboundFunnelCounts } from '@/types/outbound'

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
