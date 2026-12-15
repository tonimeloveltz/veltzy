import { useCompanyFeature, useCompanyFeatureStatus } from '@/hooks/use-company-feature'

/**
 * Fachada mantida para os consumidores existentes. A fonte é o catálogo do Hub
 * (companies.features); tenant_feature_flags não é mais lida.
 */
export const useFeatureFlag = (featureKey: string): boolean => useCompanyFeature(featureKey)

/**
 * Versão com estado de carregamento, para guards de rota: enquanto isLoading,
 * o consumidor NÃO deve barrar/redirecionar.
 */
export const useFeatureFlagStatus = (
  featureKey: string,
): { enabled: boolean; isLoading: boolean } => useCompanyFeatureStatus(featureKey)
