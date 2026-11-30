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

type Base = Omit<SearchFormValue, 'profile' | 'icp'>

/**
 * Estado do formulário de busca. Perfil efetivo: escolha > última usada > mais recente > busca rápida.
 * O texto do perfil é por campanha: edição local até a próxima busca, que salva na campanha.
 */
export const useSearchForm = (campaigns: OutboundCampaign[] | undefined) => {
  const companyId = useAuthStore((s) => s.company?.id)
  const [base, setBase] = useState<Base>({ terms: '', location: '', qty: 60, radiusKm: 5, pinned: null })
  const [picked, setPicked] = useState<string | null>(null)
  const [icpEdits, setIcpEdits] = useState<Record<string, string>>({})

  const last = readLast(companyId)
  const profile = picked ?? campaigns?.find((c) => c.id === last)?.id ?? campaigns?.[0]?.id ?? QUICK_PROFILE
  const campaign = campaigns?.find((c) => c.id === profile)
  const savedIcp = profile === QUICK_PROFILE ? DEFAULT_ICP : campaign?.icp ?? ''
  const icp = icpEdits[profile] ?? savedIcp
  const icpChanged = profile !== QUICK_PROFILE && icpEdits[profile] !== undefined && icpEdits[profile].trim() !== (campaign?.icp ?? '').trim()

  const value: SearchFormValue = { ...base, profile, icp }

  const patch = (p: Partial<SearchFormValue>) => {
    const { profile: nextProfile, icp: nextIcp, ...rest } = p
    if (nextProfile !== undefined) setPicked(nextProfile)
    if (nextIcp !== undefined) setIcpEdits((e) => ({ ...e, [nextProfile ?? profile]: nextIcp }))
    if (Object.keys(rest).length) {
      // Digitar no campo Onde troca o centro escolhido no mapa pelo texto.
      setBase((b) => ({ ...b, ...rest, ...(rest.location !== undefined && rest.pinned === undefined ? { pinned: null } : {}) }))
    }
  }

  /** Depois da busca: lembra a campanha e descarta a edição do perfil (já salva nela). */
  const afterSearch = (campaignId: string) => {
    writeLast(companyId, campaignId)
    setPicked(campaignId)
    setIcpEdits((e) => {
      const next = { ...e }
      delete next[profile]
      delete next[campaignId]
      return next
    })
  }

  return { value, patch, afterSearch, icpChanged }
}
