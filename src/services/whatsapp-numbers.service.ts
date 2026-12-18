import { supabase, veltzy } from '@/lib/supabase'

const NUMBERS_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-numbers-list`
const MANAGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-instance-manage`

export type WhatsAppProviderKind = 'cloud_api' | 'evolution' | 'waha'
export type WhatsAppNumberStatus = 'connected' | 'disconnected' | 'qr_pending' | 'pending' | 'error'

export interface WhatsAppNumberItem {
  provider: WhatsAppProviderKind
  providerLabel: string
  displayNumber: string | null
  status: WhatsAppNumberStatus
  /** session_name (waha) | instance_name (evolution) | phone_number_id (cloud_api) */
  ref: string
  /** identificador de roteamento (match_value de Origem->instancia): instance_name |
   *  session_name | instance_label (cloud_api). null = numero nao linkavel a funil. */
  routingId: string | null
  /** nome do funil roteado por Origem->instancia; null = vai pro padrao */
  funnelName: string | null
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${data.session?.access_token}`,
  }
}

export interface WhatsAppNumbersResult {
  numbers: WhatsAppNumberItem[]
  /** companies.active_whatsapp_provider apos o alinhamento automatico feito pelo servidor */
  activeProvider: string | null
}

/** Lista unificada dos numeros dos 3 providers (agregador com credencial de servidor, filtra company).
 *  O servidor tambem alinha o provider ativo da empresa com o que esta conectado. */
export async function listWhatsAppNumbersWithProvider(): Promise<WhatsAppNumbersResult> {
  const res = await fetch(NUMBERS_URL, { method: 'GET', headers: await getAuthHeaders() })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao carregar numeros de WhatsApp')
  }
  const body = await res.json() as { numbers?: WhatsAppNumberItem[]; activeProvider?: string | null }
  return { numbers: body.numbers ?? [], activeProvider: body.activeProvider ?? null }
}

export interface WahaSessionResult {
  session_name: string
  qr_code_base64: string | null
  status: string
}

/** Cria a sessao WAHA (via proxy provider=waha -> waha-instance-manage do Hub). Retorna QR. */
export async function createWahaSession(displayName?: string): Promise<WahaSessionResult> {
  const res = await fetch(MANAGE_URL, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ provider: 'waha', display_name: displayName || undefined }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao criar sessao WAHA')
  }
  return res.json() as Promise<WahaSessionResult>
}

/** Le QR + status da sessao WAHA (polling durante a conexao). */
export async function getWahaSession(sessionName: string): Promise<{ qr_code_base64: string | null; status: string }> {
  const res = await fetch(`${MANAGE_URL}?provider=waha&session_name=${encodeURIComponent(sessionName)}`, {
    method: 'GET',
    headers: await getAuthHeaders(),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao consultar sessao WAHA')
  }
  return res.json()
}

/** Desconecta um numero oficial: so marca como offboarded (envio e recebimento param
 *  no Veltzy; na Meta fica intacto e reconecta pelo Embedded Signup).
 *  Nunca apagar a linha: em prod o FK dos templates e ON DELETE CASCADE. */
export async function disconnectCloudApiNumber(companyId: string, phoneNumberId: string): Promise<void> {
  const { data, error } = await veltzy()
    .from('cloud_api_numbers')
    .update({ status: 'offboarded' })
    .eq('company_id', companyId)
    .eq('phone_number_id', phoneNumberId)
    .select('id')
  if (error) throw new Error(error.message)
  // RLS barra calado (so admin/manager escreve): conta as linhas aceitas.
  if (!data?.length) throw new Error('Sem permissao para desconectar este numero')
}

/** Desconecta um numero por provider (Evolution/WAHA). Cloud API usa disconnectCloudApiNumber. */
export async function disconnectNumber(provider: WhatsAppProviderKind, ref: string): Promise<void> {
  const idField = provider === 'waha' ? 'session_name' : 'instance_name'
  const res = await fetch(MANAGE_URL, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ provider, action: 'disconnect', [idField]: ref }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao desconectar numero')
  }
}

/** Reinicia a sessao WAHA (proxy PATCH action=reconnect) e devolve o QR pra reparear. */
export async function reconnectWahaSession(sessionName: string): Promise<{ qr_code_base64: string | null; status: string }> {
  const res = await fetch(MANAGE_URL, {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ provider: 'waha', action: 'reconnect', session_name: sessionName }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao reconectar sessao WAHA')
  }
  return res.json()
}

/** Deleta um numero desconectado por provider (Evolution/WAHA). Proxy exige status != connected. */
export async function deleteNumber(provider: WhatsAppProviderKind, ref: string): Promise<void> {
  const idField = provider === 'waha' ? 'session_name' : 'instance_name'
  const res = await fetch(MANAGE_URL, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ provider, [idField]: ref }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error ?? 'Erro ao deletar numero')
  }
}
