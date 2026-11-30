import { veltzy } from '@/lib/supabase'
import type {
  OutboundApiToken,
  OutboundCampaign,
  OutboundCampaignInput,
  OutboundCompanyStage,
  OutboundCompanyWithContacts,
  OutboundFunnelCounts,
  OutboundSearch,
} from '@/types/outbound'

// Prospecção ativa (frente prospeccao-ia). Tabelas e RPCs criadas pelo Hub no schema veltzy.
// Token, exclusão a pedido do titular e contagem do funil passam por RPC (SECURITY DEFINER),
// nunca por escrita direta do client.

export const getOutboundCampaigns = async (companyId: string): Promise<OutboundCampaign[]> => {
  const { data, error } = await veltzy()
    .from('outbound_campaigns')
    .select('*')
    .eq('company_id', companyId)
    .neq('status', 'archived')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as OutboundCampaign[]
}

export const createOutboundCampaign = async (
  companyId: string,
  createdBy: string | null,
  input: OutboundCampaignInput,
): Promise<OutboundCampaign> => {
  const { data, error } = await veltzy()
    .from('outbound_campaigns')
    .insert({ ...input, company_id: companyId, created_by: createdBy })
    .select()
    .single()
  if (error) throw error
  return data as OutboundCampaign
}

export const updateOutboundCampaign = async (
  companyId: string,
  id: string,
  input: Partial<OutboundCampaignInput>,
): Promise<OutboundCampaign> => {
  const { data, error } = await veltzy()
    .from('outbound_campaigns')
    .update(input)
    .eq('company_id', companyId)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as OutboundCampaign
}

export interface OutboundCompaniesFilter {
  campaignId?: string
  /** id da busca; NO_SEARCH filtra as empresas sem busca (anteriores à Fase 1.5). */
  searchId?: string
  stages?: OutboundCompanyStage[]
  from?: string
  to?: string
  limit?: number
}

export const getOutboundCompanies = async (
  companyId: string,
  filter: OutboundCompaniesFilter,
): Promise<OutboundCompanyWithContacts[]> => {
  let q = veltzy()
    .from('outbound_companies')
    .select('*, contacts:outbound_contacts(*), search:outbound_searches(id, query, niche, region, origin, created_at), campaign:outbound_campaigns(id, name)')
    .eq('company_id', companyId)
    .order('updated_at', { ascending: false })
    .limit(filter.limit ?? 200)
  if (filter.campaignId) q = q.eq('campaign_id', filter.campaignId)
  if (filter.searchId === NO_SEARCH) q = q.is('search_id', null)
  else if (filter.searchId) q = q.eq('search_id', filter.searchId)
  if (filter.stages?.length) q = q.in('stage', filter.stages)
  if (filter.from) q = q.gte('created_at', filter.from)
  if (filter.to) q = q.lte('created_at', filter.to)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as OutboundCompanyWithContacts[]
}

export const NO_SEARCH = 'none'

/** Máximo de buscas manuais abertas (queued|running) por empresa; o Hub reforça no banco. */
export const MAX_OPEN_SEARCHES = 3

export interface OutboundSearchesFilter {
  campaignId?: string
  limit?: number
}

export const getOutboundSearches = async (
  companyId: string,
  filter: OutboundSearchesFilter,
): Promise<OutboundSearch[]> => {
  let q = veltzy()
    .from('outbound_searches')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(filter.limit ?? 20)
  if (filter.campaignId) q = q.eq('campaign_id', filter.campaignId)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as OutboundSearch[]
}

export const countOpenOutboundSearches = async (companyId: string): Promise<number> => {
  const { count, error } = await veltzy()
    .from('outbound_searches')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .in('status', ['queued', 'running'])
  if (error) throw error
  return count ?? 0
}

/** Parâmetros do modo geo (igual à UI do Prospecta). Ausentes = busca por texto. */
export interface SearchGeo {
  location_label: string | null
  lat: number
  lon: number
  radius_m: number
  zoom: number
}

export interface SearchCombo {
  niche: string
  region: string
  geo?: SearchGeo | null
  depth?: number
  max_time_seconds?: number
  target_qty?: number
}

/** Enfileira buscas manuais. RLS exige status queued, origin manual e requested_by = auth.uid(). */
export const createOutboundSearches = async (
  companyId: string,
  userId: string,
  campaignId: string,
  combos: SearchCombo[],
): Promise<OutboundSearch[]> => {
  const rows = combos.map(({ niche, region, geo, depth, max_time_seconds, target_qty }) => ({
    company_id: companyId,
    campaign_id: campaignId,
    niche,
    region,
    query: `${niche} em ${region}`,
    origin: 'manual' as const,
    status: 'queued' as const,
    requested_by: userId,
    lang: 'pt',
    ...(depth ? { depth } : {}),
    ...(max_time_seconds ? { max_time_seconds } : {}),
    ...(target_qty ? { target_qty } : {}),
    ...(geo ?? {}),
  }))
  const { data, error } = await veltzy().from('outbound_searches').insert(rows).select()
  if (error) throw error
  return (data ?? []) as OutboundSearch[]
}

/** Só queued → canceled (RLS). Busca já em andamento não cancela. */
export const cancelOutboundSearch = async (companyId: string, id: string): Promise<void> => {
  const { error } = await veltzy()
    .from('outbound_searches')
    .update({ status: 'canceled' })
    .eq('company_id', companyId)
    .eq('id', id)
    .eq('status', 'queued')
  if (error) throw error
}

export const discardOutboundCompany = async (
  companyId: string,
  id: string,
  reason: string,
): Promise<void> => {
  const { error } = await veltzy()
    .from('outbound_companies')
    .update({ stage: 'discarded', discarded_reason: reason })
    .eq('company_id', companyId)
    .eq('id', id)
  if (error) throw error
}

export const eraseOutboundContact = async (contactId: string): Promise<void> => {
  const { error } = await veltzy().rpc('outbound_contact_erase', { p_contact_id: contactId })
  if (error) throw error
}

const EMPTY_FUNNEL: OutboundFunnelCounts = {
  found: 0,
  qualified: 0,
  contact_found: 0,
  contacted: 0,
  replied: 0,
  in_conversation: 0,
  meeting_booked: 0,
  discarded: 0,
  cost_usd: 0,
}

export const getOutboundFunnelCounts = async (
  campaignId: string | null,
  from: string,
  to: string,
): Promise<OutboundFunnelCounts> => {
  const { data, error } = await veltzy().rpc('outbound_funnel_counts', {
    p_campaign_id: campaignId,
    p_from: from,
    p_to: to,
  })
  if (error) throw error
  // bigint/numeric podem chegar como string; normaliza para number.
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null
  const counts = { ...EMPTY_FUNNEL }
  for (const key of Object.keys(EMPTY_FUNNEL) as (keyof OutboundFunnelCounts)[]) {
    const n = Number(row?.[key] ?? 0)
    counts[key] = Number.isFinite(n) ? n : 0
  }
  return counts
}

export const getOutboundApiTokens = async (companyId: string): Promise<OutboundApiToken[]> => {
  const { data, error } = await veltzy()
    .from('outbound_api_tokens')
    .select('id, company_id, label, last_used_at, revoked_at, created_at')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as OutboundApiToken[]
}

/** Devolve o token puro uma única vez (a RPC grava só o sha256). */
export const createOutboundApiToken = async (label: string): Promise<string> => {
  const { data, error } = await veltzy().rpc('outbound_token_create', { p_label: label })
  if (error) throw error
  return String(data)
}

export const revokeOutboundApiToken = async (id: string): Promise<void> => {
  const { error } = await veltzy().rpc('outbound_token_revoke', { p_id: id })
  if (error) throw error
}
