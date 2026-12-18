import { assertEquals } from 'jsr:@std/assert@1'
import { pickActiveProvider, pickSendProvider } from './active-provider.ts'

Deno.test('pickActiveProvider: zapi sem integracao + WAHA conectado -> waha', () => {
  assertEquals(pickActiveProvider('zapi', [{ provider: 'waha', status: 'connected' }], false), 'waha')
})

Deno.test('pickActiveProvider: nulo + Evolution conectada -> evolution', () => {
  assertEquals(pickActiveProvider(null, [{ provider: 'evolution', status: 'connected' }], false), 'evolution')
})

Deno.test('pickActiveProvider: zapi conectado nao troca', () => {
  assertEquals(pickActiveProvider('zapi', [{ provider: 'waha', status: 'connected' }], true), null)
})

Deno.test('pickActiveProvider: provider atual com numero conectado nao troca', () => {
  assertEquals(pickActiveProvider('evolution', [
    { provider: 'evolution', status: 'connected' },
    { provider: 'waha', status: 'connected' },
  ], false), null)
})

Deno.test('pickActiveProvider: atual caiu e outro esta conectado -> troca', () => {
  assertEquals(pickActiveProvider('evolution', [
    { provider: 'evolution', status: 'disconnected' },
    { provider: 'waha', status: 'connected' },
  ], false), 'waha')
})

Deno.test('pickActiveProvider: nenhum numero conectado nao troca', () => {
  assertEquals(pickActiveProvider('zapi', [{ provider: 'waha', status: 'qr_pending' }], false), null)
})

Deno.test('pickActiveProvider: varios conectados segue a preferencia', () => {
  assertEquals(pickActiveProvider('zapi', [
    { provider: 'evolution', status: 'connected' },
    { provider: 'waha', status: 'connected' },
    { provider: 'cloud_api', status: 'connected' },
  ], false), 'cloud_api')
})

Deno.test('pickSendProvider: contato sem marca usa o da empresa', () => {
  assertEquals(pickSendProvider(null, 'waha', false), 'waha')
})

Deno.test('pickSendProvider: marca evolution sem numero evolution na empresa -> provider da empresa', () => {
  assertEquals(pickSendProvider('evolution', 'waha', false), 'waha')
})

Deno.test('pickSendProvider: marca com numero ainda existente e respeitada', () => {
  assertEquals(pickSendProvider('cloud_api', 'waha', true), 'cloud_api')
})

Deno.test('pickSendProvider: marca zapi segue como esta', () => {
  assertEquals(pickSendProvider('zapi', 'waha', false), 'zapi')
})
