import { useAuthStore } from '@/stores/auth.store'

/**
 * Chaves do catálogo do Hub (public.product_features, product='veltzy') com
 * padrão LIGADO: ausente no jsonb = ligado; só `false` desliga.
 * As demais chaves têm padrão desligado: só `true` liga.
 * Núcleo (pipeline, inbox, contacts) não é consultado: sempre ligado.
 */
const DEFAULT_ON_KEYS = new Set<string>([
  'dashboard_enabled',
  'management_enabled',
  'deals_enabled',
  'tasks_enabled',
])

export const isCompanyFeatureOn = (
  features: Record<string, unknown> | null | undefined,
  key: string,
): boolean => {
  const value = features?.[key]
  return DEFAULT_ON_KEYS.has(key) ? value !== false : value === true
}

/** Estado da chave para a empresa ativa, lido de companies.features (auth store). */
export const useCompanyFeature = (key: string): boolean =>
  useAuthStore((s) =>
    isCompanyFeatureOn(s.company?.features as Record<string, unknown> | undefined, key),
  )

export const useCompanyFeatureStatus = (
  key: string,
): { enabled: boolean; isLoading: boolean } => {
  const enabled = useCompanyFeature(key)
  const isLoading = useAuthStore((s) => s.isLoading)
  return { enabled, isLoading }
}
