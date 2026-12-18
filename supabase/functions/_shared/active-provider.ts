/**
 * Provedor de WhatsApp ativo da empresa (companies.active_whatsapp_provider).
 *
 * Conectar um numero (WAHA/Evolution no onboarding ou em Integracoes) nao trocava esse campo:
 * ele nasce 'zapi' e so o Hub mexia, a mao. Resultado: numero conectado, inbox recebendo,
 * mas aviso de "desconectado" e envio saindo pelo provider errado.
 *
 * Regra: se o provider marcado nao tem nenhum numero conectado e outro provider tem,
 * passa a ser esse. Nunca troca um provider que esta funcionando.
 */

export type ActiveProvider = 'zapi' | 'evolution' | 'cloud_api' | 'waha'

export interface ProviderNumberState {
  provider: 'cloud_api' | 'evolution' | 'waha'
  status: string
}

// Ordem de preferencia quando mais de um provider tem numero conectado.
const PREFERENCE: ProviderNumberState['provider'][] = ['cloud_api', 'waha', 'evolution']

/** Devolve o provider para o qual trocar, ou null quando nao ha o que mudar. */
export function pickActiveProvider(
  current: string | null,
  numbers: ProviderNumberState[],
  zapiConnected: boolean,
): ActiveProvider | null {
  const connected = new Set(numbers.filter((n) => n.status === 'connected').map((n) => n.provider))
  const currentOk = current === 'zapi' || current === null
    ? zapiConnected
    : connected.has(current as ProviderNumberState['provider'])
  if (currentOk) return null
  return PREFERENCE.find((p) => connected.has(p)) ?? null
}
