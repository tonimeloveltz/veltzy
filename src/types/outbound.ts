// Prospecção ativa (frente prospeccao-ia, Fase 1). Tabelas veltzy.outbound_* criadas
// pelo Hub (SPEC em prospecta/specs/prospeccao-ia/SPEC.md). Tipos manuais, no padrão
// de src/types/database.ts. Prefixo outbound_ porque prospect_* é do agente de grupos.

export type OutboundCampaignMode = 'supervised' | 'auto'
export type OutboundCampaignStatus = 'draft' | 'active' | 'paused' | 'archived'

export interface OutboundCampaign {
  id: string
  company_id: string
  name: string
  niches: string[]
  regions: string[]
  icp: string | null
  min_score: number
  daily_search_limit: number
  daily_company_limit: number
  mode: OutboundCampaignMode
  status: OutboundCampaignStatus
  target_pipeline_id: string | null
  /** profiles.id dos vendedores donos dos leads gerados (sem FK, uuid[]). */
  owner_user_ids: string[]
  created_by: string | null
  created_at: string
  updated_at: string
}

export type OutboundCompanyStage =
  | 'found'
  | 'qualified'
  | 'discarded'
  | 'contact_found'
  | 'no_contact'
  | 'approved'
  | 'contacted'
  | 'replied'
  | 'in_conversation'
  | 'meeting_booked'
  | 'lost'

export interface OutboundAddress {
  street?: string | null
  city?: string | null
  state?: string | null
  postal_code?: string | null
  full?: string | null
  [key: string]: unknown
}

export interface OutboundCompany {
  id: string
  company_id: string
  campaign_id: string
  place_id: string
  cnpj: string | null
  domain: string | null
  name: string
  category: string | null
  phone: string | null
  website: string | null
  address: OutboundAddress | null
  rating: number | null
  review_count: number | null
  raw: Record<string, unknown> | null
  site_excerpt: string | null
  score: number | null
  score_reason: string | null
  fit_signals: string[] | null
  stage: OutboundCompanyStage
  lead_id: string | null
  deal_id: string | null
  /** Busca que trouxe a empresa (Fase 1.5). null = empresas anteriores ("busca de teste"). */
  search_id: string | null
  /** Coordenadas do place (Fase 1.5c, gravadas pelo ingest). Fallback: raw.source.latitude/longitude. */
  lat?: number | null
  lon?: number | null
  discarded_reason: string | null
  created_at: string
  updated_at: string
}

export type OutboundEmailStatus = 'unverified' | 'valid' | 'risky' | 'invalid'

/** Fonte de cada campo do contato: { full_name: { source, at }, email: {...} }. */
export type OutboundContactSources = Record<string, { source: string; at?: string | null }>

export interface OutboundContact {
  id: string
  company_id: string
  outbound_company_id: string
  full_name: string | null
  role: string | null
  email: string | null
  email_status: OutboundEmailStatus
  phone: string | null
  sources: OutboundContactSources | null
  is_primary: boolean
  deleted_at: string | null
  anonymized_at: string | null
  created_at: string
  updated_at: string
}

export interface OutboundEvent {
  id: number
  company_id: string
  campaign_id: string | null
  outbound_company_id: string | null
  type: string
  payload: Record<string, unknown> | null
  cost_usd: number
  created_at: string
}

export interface OutboundApiToken {
  id: string
  company_id: string
  label: string | null
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

/** Retorno de veltzy.outbound_funnel_counts(campaign_id, from, to). */
export interface OutboundFunnelCounts {
  found: number
  qualified: number
  contact_found: number
  contacted: number
  replied: number
  in_conversation: number
  meeting_booked: number
  discarded: number
  cost_usd: number
}

export type OutboundSearchOrigin = 'manual' | 'scheduled'
export type OutboundSearchStatus =
  | 'queued' | 'running' | 'stopping' | 'stopped' | 'done' | 'failed' | 'blocked' | 'canceled'

/** veltzy.outbound_searches: cada busca no Prospecta (manual pelo Veltzy ou agendada pelo motor). */
export interface OutboundSearch {
  id: string
  company_id: string
  campaign_id: string
  niche: string
  region: string
  query: string
  origin: OutboundSearchOrigin
  status: OutboundSearchStatus
  /** auth.users.id de quem pediu (null na agendada). */
  requested_by: string | null
  prospecta_job_id: string | null
  places_found: number | null
  new_count: number | null
  duplicate_count: number | null
  error: string | null
  /** Modo geo (Fase 1.5c). Todos null = busca por texto. */
  location_label?: string | null
  lat?: number | null
  lon?: number | null
  radius_m?: number | null
  zoom?: number | null
  depth?: number | null
  max_time_seconds?: number | null
  lang?: string | null
  target_qty?: number | null
  /** Encontradas que já eram contatos no CRM (sem empresa criada). Fase 1.5d. */
  lead_count?: number | null
  /** Removida da lista "Suas buscas" pelo admin. */
  hidden_at?: string | null
  queued_at: string | null
  started_at: string | null
  finished_at: string | null
  created_at: string
  updated_at: string
}

export type OutboundSearchSummary = Pick<OutboundSearch, 'id' | 'query' | 'niche' | 'region' | 'origin' | 'created_at'>

export interface OutboundCompanyWithContacts extends OutboundCompany {
  contacts?: OutboundContact[]
  search?: OutboundSearchSummary | null
  campaign?: Pick<OutboundCampaign, 'id' | 'name'> | null
}

/** Empresa no contexto de uma busca (via outbound_search_results). is_new=false = já existia no tenant. */
export interface OutboundSearchCompany extends OutboundCompanyWithContacts {
  is_new: boolean
}

export interface OutboundCampaignInput {
  name: string
  niches: string[]
  regions: string[]
  icp: string | null
  min_score: number
  daily_search_limit: number
  daily_company_limit: number
  mode: OutboundCampaignMode
  status: OutboundCampaignStatus
  target_pipeline_id: string | null
  owner_user_ids: string[]
}
