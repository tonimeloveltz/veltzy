import { assertEquals } from 'jsr:@std/assert@1'
import { bearerDe, podeAgirNaEmpresa, type Chamador } from './edge-auth.ts'
import { isCronAuthorized } from './cron-auth.ts'

const usuario = (companyId: string | null, superAdmin = false): Chamador =>
  ({ tipo: 'usuario', userId: 'u1', companyId, superAdmin })

Deno.test('serviço age em qualquer empresa', () => {
  assertEquals(podeAgirNaEmpresa({ tipo: 'servico' }, 'c1'), true)
})

Deno.test('usuário só age na própria empresa', () => {
  assertEquals(podeAgirNaEmpresa(usuario('c1'), 'c1'), true)
  assertEquals(podeAgirNaEmpresa(usuario('c1'), 'c2'), false)
  assertEquals(podeAgirNaEmpresa(usuario(null), 'c1'), false)
  assertEquals(podeAgirNaEmpresa(usuario('c1'), undefined), false)
})

Deno.test('super_admin age em qualquer empresa', () => {
  assertEquals(podeAgirNaEmpresa(usuario(null, true), 'c2'), true)
})

Deno.test('bearerDe extrai token', () => {
  const r = (h?: string) => new Request('http://x', { headers: h ? { Authorization: h } : {} })
  assertEquals(bearerDe(r('Bearer abc')), 'abc')
  assertEquals(bearerDe(r('Bearer ')), null)
  assertEquals(bearerDe(r('Basic abc')), null)
  assertEquals(bearerDe(r()), null)
})

Deno.test('isCronAuthorized: service_role ou x-cron-secret; anon e vazio não', () => {
  Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'srk')
  Deno.env.set('CRON_SECRET', 'cs')
  const r = (h: Record<string, string>) => new Request('http://x', { headers: h })
  assertEquals(isCronAuthorized(r({ Authorization: 'Bearer srk' })), true)
  assertEquals(isCronAuthorized(r({ 'x-cron-secret': 'cs' })), true)
  assertEquals(isCronAuthorized(r({ Authorization: 'Bearer anon' })), false)
  assertEquals(isCronAuthorized(r({})), false)
})
