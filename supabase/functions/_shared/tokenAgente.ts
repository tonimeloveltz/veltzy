// agentes-seguranca · L1: token emitido pelo servidor OAuth do Supabase (claim client_id) só serve ao
// conector lemya-mcp. Toda edge que autentica com getUser e depois age com privilégio recusa esse token.
// Mesmo helper no Hub (_shared/tokenAgente.ts). Só chamar DEPOIS do auth.getUser: não valida assinatura.

// Lê o payload do JWT sem validar a assinatura.
export function payloadDoJwt(token: string): Record<string, unknown> | null {
  const partes = token.split('.')
  if (partes.length !== 3) return null
  try {
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const p = JSON.parse(atob(pad))
    return p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : null
  } catch {
    return null
  }
}

// true = token de agente (client_id presente ou papel agente_mcp do hook).
export function ehTokenDeAgente(token: string): boolean {
  const p = payloadDoJwt(token)
  if (!p) return false
  const clientId = p.client_id
  return (typeof clientId === 'string' && clientId.trim() !== '') || p.role === 'agente_mcp'
}

// Veltzy: resposta padrão quando ehTokenDeAgente(token) for true.
export function respostaTokenDeAgente(headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: 'TOKEN_DE_AGENTE' }), {
    status: 401,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}
