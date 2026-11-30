import { useState } from 'react'
import { useAuthStore } from '@/stores/auth.store'
import { DEFAULT_ICP } from '@/lib/outbound-search-progress'
import { QUICK_PROFILE, type SearchFormValue } from '@/lib/outbound-place'
import type { OutboundCampaign } from '@/types/outbound'

// Última campanha usada, por pessoa e empresa. localStorage pode falhar (aba privada): degrada para a mais recente.
const lastKey = (companyId: string | undefined) => `veltzy:outbound:last-campaign:${companyId ?? ''}`
const readLast = (companyId: string | undefined): string | null => {
  try { return localStorage.getItem(lastKey(companyId)) } catch { return null }
}
const writeLast = (companyId: string | undefined, id: string) => {
  try { localStorage.setItem(lastKey(companyId), id) } catch { /* sem persistência */ }
}

/** Estado do formulário de busca; o perfil efetivo cai na última campanha usada, na mais recente ou na busca rápida. */
export const useSearchForm = (campaigns: OutboundCampaign[] | undefined) => {
  const companyId = useAuthStore((s) => s.company?.id)
  const [value, setValue] = useState<Omit<SearchFormValue, 'profile'> & { profile: string | null }>({
    terms: '', location: '', qty: 60, radiusKm: 5, profile: null, icp: DEFAULT_ICP,
  })
  const last = readLast(companyId)
  const fallback = campaigns?.find((c) => c.id === last)?.id ?? campaigns?.[0]?.id ?? QUICK_PROFILE
  const effective: SearchFormValue = { ...value, profile: value.profile ?? fallback }

  const patch = (p: Partial<SearchFormValue>) => setValue((v) => ({ ...v, ...p }))
  const rememberCampaign = (id: string) => {
    writeLast(companyId, id)
    setValue((v) => ({ ...v, profile: id }))
  }
  return { value: effective, patch, rememberCampaign }
}
