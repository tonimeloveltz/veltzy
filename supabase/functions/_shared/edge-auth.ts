// edges-seguranca · item 1: edges que rodam com service_role e são chamadas tanto
// server-to-server (lead-inbound-handler, com Bearer service_role) quanto pelo front
// (supabase.functions.invoke, com o JWT do usuário). Antes não checavam nada
// (verify_jwt = false). Agora:
//   - serviço: isCronAuthorized (Bearer service_role ou x-cron-secret) → passa;
//   - usuário: JWT válido (auth.getUser), não pode ser token de agente, e só age
//     na própria empresa (profiles.company_id) ou é super_admin.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isCronAuthorized } from './cron-auth.ts'
import { ehTokenDeAgente } from './tokenAgente.ts'

export type Chamador =
  | { tipo: 'servico' }
  | { tipo: 'usuario'; userId: string; companyId: string | null; superAdmin: boolean }

export function bearerDe(req: Request): string | null {
  const h = req.headers.get('Authorization')
  if (!h || !h.startsWith('Bearer ')) return null
  const t = h.slice(7).trim()
  return t === '' ? null : t
}

// Identifica quem chama. null = não autenticado (responder 401).
export async function identificarChamador(
  req: Request,
  admin: SupabaseClient,
): Promise<Chamador | null> {
  if (isCronAuthorized(req)) return { tipo: 'servico' }

  const token = bearerDe(req)
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  const user = data?.user
  if (error || !user) return null
  if (ehTokenDeAgente(token)) return null

  const { data: profile } = await admin
    .from('profiles').select('company_id').eq('user_id', user.id).maybeSingle()
  const { data: roles } = await admin
    .from('user_roles').select('role').eq('user_id', user.id)
  const superAdmin = (roles ?? []).some((r: { role: string }) => r.role === 'super_admin')

  return {
    tipo: 'usuario',
    userId: user.id,
    companyId: (profile?.company_id as string | null) ?? null,
    superAdmin,
  }
}

// Regra pura: o chamador pode agir na empresa alvo?
export function podeAgirNaEmpresa(chamador: Chamador, companyId: string | null | undefined): boolean {
  if (chamador.tipo === 'servico') return true
  if (chamador.superAdmin) return true
  return !!companyId && chamador.companyId === companyId
}

export function naoAutorizado(corsHeaders: Record<string, string>, status = 401, error = 'Unauthorized'): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
