import { assertEquals } from 'jsr:@std/assert@1'
import { ehTokenDeAgente, respostaTokenDeAgente } from './tokenAgente.ts'

const b64u = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const jwt = (p: Record<string, unknown>) => `${b64u({ alg: 'HS256' })}.${b64u(p)}.sig`

Deno.test('token com client_id é de agente', () => {
  assertEquals(ehTokenDeAgente(jwt({ role: 'authenticated', client_id: 'abc' })), true)
})
Deno.test('token com role agente_mcp é de agente', () => {
  assertEquals(ehTokenDeAgente(jwt({ role: 'agente_mcp' })), true)
})
Deno.test('sessão comum não é de agente', () => {
  assertEquals(ehTokenDeAgente(jwt({ role: 'authenticated', sub: 'u1' })), false)
  assertEquals(ehTokenDeAgente(jwt({ role: 'authenticated', client_id: '  ' })), false)
})
Deno.test('lixo não é de agente', () => {
  assertEquals(ehTokenDeAgente('abc'), false)
  assertEquals(ehTokenDeAgente('a.%%%.c'), false)
})
Deno.test('resposta 401 TOKEN_DE_AGENTE com cors', async () => {
  const r = respostaTokenDeAgente({ 'Access-Control-Allow-Origin': '*' })
  assertEquals(r.status, 401)
  assertEquals(r.headers.get('Access-Control-Allow-Origin'), '*')
  assertEquals((await r.json()).error, 'TOKEN_DE_AGENTE')
})
