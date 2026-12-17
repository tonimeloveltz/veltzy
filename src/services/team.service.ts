import { supabase, veltzy } from '@/lib/supabase'
import { logAuditEvent } from '@/lib/audit'
import type { ProfileWithRole, CompanyInvite, AppRole } from '@/types/database'

export const getMembers = async (companyId: string): Promise<ProfileWithRole[]> => {
  const { data: profiles, error: profError } = await supabase
    .from('profiles')
    .select('*')
    .eq('company_id', companyId)
    .order('name')
  if (profError) throw profError

  const userIds = profiles.map((p) => p.user_id)
  const { data: roles, error: rolesError } = await supabase
    .from('user_roles')
    .select('*')
    .in('user_id', userIds)
  if (rolesError) throw rolesError

  return profiles.map((p) => ({
    ...p,
    user_roles: roles.filter((r) => r.user_id === p.user_id),
  }))
}

// Conflito que barra o convite antes de criar linha ou mandar email:
// 'member' a pessoa ja esta na equipe; 'pending' ja ha convite valido em aberto.
export type InviteConflict =
  | { kind: 'member' }
  | { kind: 'pending'; invite: CompanyInvite }

export class InviteConflictError extends Error {
  readonly conflict: InviteConflict

  constructor(conflict: InviteConflict) {
    super(conflict.kind === 'member' ? 'Este email ja faz parte da equipe.' : 'Ja existe um convite pendente para este email.')
    this.conflict = conflict
  }
}

// ilike sem curinga: casa o email ignorando maiusculas, sem que '_' ou '%'
// do endereco virem padrao.
const exactIlike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

const findInviteConflict = async (companyId: string, email: string): Promise<InviteConflict | null> => {
  const { data: member, error: memberError } = await supabase
    .from('profiles')
    .select('id')
    .eq('company_id', companyId)
    .ilike('email', exactIlike(email))
    .limit(1)
    .maybeSingle()
  if (memberError) throw memberError
  if (member) return { kind: 'member' }

  const { data: pending, error: pendingError } = await supabase
    .from('invitations')
    .select('*')
    .eq('company_id', companyId)
    .ilike('email', exactIlike(email))
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (pendingError) throw pendingError
  if (pending) return { kind: 'pending', invite: pending }

  return null
}

export const inviteMember = async (
  companyId: string,
  rawEmail: string,
  role: AppRole,
  invitedBy: string,
  options: { resend?: boolean } = {},
): Promise<CompanyInvite> => {
  const email = rawEmail.trim().toLowerCase()

  // Membro nunca recebe convite (aceitar trocaria o cargo atual). Convite
  // pendente so e substituido quando o admin pede Reenviar.
  const conflict = await findInviteConflict(companyId, email)
  if (conflict && (conflict.kind === 'member' || !options.resend)) {
    throw new InviteConflictError(conflict)
  }

  // Verificar limite de usuarios
  const { data: limits } = await supabase.rpc('check_company_limits', {
    p_company_id: companyId,
    p_type: 'users',
  })
  if (limits && !limits.allowed) {
    throw new Error(`Limite de ${limits.limit} usuarios atingido. Entre em contato para fazer upgrade.`)
  }

  // Revogar convites pendentes anteriores para o mesmo email na mesma empresa
  await supabase
    .from('invitations')
    .update({ status: 'revoked' })
    .eq('company_id', companyId)
    .ilike('email', exactIlike(email))
    .eq('status', 'pending')

  // Nome da empresa e desnormalizado no convite: a pagina de aceite le sem
  // sessao, e a policy publica da tabela nao alcanca o join com companies.
  const { data: company } = await supabase
    .from('companies')
    .select('name')
    .eq('id', companyId)
    .single()

  const { data, error } = await supabase
    .from('invitations')
    .insert({ company_id: companyId, email, role, invited_by: invitedBy, company_name: company?.name ?? null })
    .select()
    .single()
  if (error) throw error
  await logAuditEvent('invite_sent', { email, role, invite_id: data.id }, companyId)

  // Envia so o invite_id: a Edge Function le email/role/token/company_name da
  // linha de convite no banco e confere que ela e da empresa do admin (C5).
  const { error: emailError } = await supabase.functions.invoke('send-invite-email', {
    body: { invite_id: data.id },
  })

  if (emailError) {
    console.error('[Convite] Falha ao enviar email:', emailError)
    throw new Error('Convite criado, mas falha ao enviar email. Tente reenviar.')
  }

  return data
}

export const getInvites = async (companyId: string): Promise<CompanyInvite[]> => {
  const { data, error } = await supabase
    .from('invitations')
    .select('*')
    .eq('company_id', companyId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export const cancelInvite = async (inviteId: string): Promise<void> => {
  const { error } = await supabase
    .from('invitations')
    .update({ status: 'revoked' as const })
    .eq('id', inviteId)
  if (error) throw error
  await logAuditEvent('invite_revoked', { invite_id: inviteId })
}

export const updateMemberRole = async (companyId: string, userId: string, role: AppRole): Promise<void> => {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('user_id', userId)
    .eq('company_id', companyId)
    .single()
  if (!profile) throw new Error('Membro nao pertence a esta empresa')

  await supabase.from('user_roles').delete().eq('user_id', userId).neq('role', 'super_admin')
  const { error } = await supabase.from('user_roles').insert({ user_id: userId, role })
  if (error) throw error
  await logAuditEvent('role_changed', { target_user_id: userId, new_role: role }, companyId)
}

export const removeMember = async (companyId: string, targetUserId: string, reassignTo?: string): Promise<void> => {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('user_id', targetUserId)
    .eq('company_id', companyId)
    .single()
  if (!profile) throw new Error('Membro nao pertence a esta empresa')

  const { data: result, error } = await supabase.rpc('remove_user_from_company', {
    p_target_user_id: targetUserId,
    p_reassign_to: reassignTo ?? null,
  })
  if (error) throw error
  if (result && !result.success) throw new Error(result.error)
}

export const getMemberLeadsCount = async (companyId: string, profileId: string): Promise<number> => {
  const { count, error } = await veltzy()
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .eq('assigned_to', profileId)
  if (error) throw error
  return count ?? 0
}

export const resetMemberPassword = async (email: string): Promise<void> => {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/update-password`,
  })
  if (error) throw error
}

export const setFallbackLeadOwner = async (companyId: string, profileId: string | null): Promise<void> => {
  const { data: existing } = await veltzy()
    .from('system_settings')
    .select('value')
    .eq('company_id', companyId)
    .eq('key', 'business_rules')
    .single()

  const value = { ...(existing?.value as Record<string, unknown> ?? {}), fallback_lead_owner: profileId }
  const { error } = await veltzy()
    .from('system_settings')
    .update({ value })
    .eq('company_id', companyId)
    .eq('key', 'business_rules')
  if (error) throw error
}

export const getFallbackLeadOwner = async (companyId: string): Promise<string | null> => {
  const { data } = await veltzy()
    .from('system_settings')
    .select('value')
    .eq('company_id', companyId)
    .eq('key', 'business_rules')
    .single()
  return (data?.value as Record<string, unknown>)?.fallback_lead_owner as string | null ?? null
}
