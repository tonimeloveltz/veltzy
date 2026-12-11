import { describe, it, expect, vi, beforeEach } from 'vitest'

// checkDuplicates (VEL-92): busca o celular com e sem o 9º digito e, havendo mais
// de um lead, devolve o mais antigo. O banco ordena; aqui o mock registra a
// cadeia de chamadas e devolve as linhas ja na ordem que o banco devolveria.

let calls: Array<[string, unknown[]]> = []
let rows: Array<{ id: string; phone: string; name: string | null; email: string | null }> = []

vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = new Proxy({}, {
    get(_target, prop: string) {
      if (prop === 'then') {
        return (resolve: (v: unknown) => void) => resolve({ data: rows, error: null })
      }
      return (...args: unknown[]) => { calls.push([prop, args]); return chain }
    },
  })
  return { supabase: chain, veltzy: () => chain }
})

const { checkDuplicates } = await import('./import-leads.service')

describe('checkDuplicates', () => {
  beforeEach(() => {
    calls = []
    rows = []
  })

  it('busca pelas duas formas do celular e desempata created_at pelo id', async () => {
    await checkDuplicates('c1', ['5533998352607'])

    const inCall = calls.find(([m]) => m === 'in')
    expect(inCall?.[1]).toEqual(['phone', ['5533998352607', '553398352607']])

    const orders = calls.filter(([m]) => m === 'order').map(([, args]) => args[0])
    expect(orders).toEqual(['created_at', 'id'])
  })

  it('linha da planilha com 9 casa com o lead gravado sem 9', async () => {
    rows = [{ id: 'lead-sem-9', phone: '553398352607', name: 'Cristielle', email: null }]

    const map = await checkDuplicates('c1', ['5533998352607'])

    expect(map.get('5533998352607')?.id).toBe('lead-sem-9')
  })

  it('com as duas formas no banco, devolve o primeiro da ordem (o mais antigo)', async () => {
    rows = [
      { id: 'lead-antigo', phone: '5533998352607', name: 'Cristielle', email: null },
      { id: 'lead-duplicado', phone: '553398352607', name: 'Editora DNA - Cristielle', email: null },
    ]

    const map = await checkDuplicates('c1', ['5533998352607'])

    expect(map.get('5533998352607')?.id).toBe('lead-antigo')
  })

  it('fixo nao ganha variante e telefone sem lead nao entra no mapa', async () => {
    const map = await checkDuplicates('c1', ['551133334444'])

    const inCall = calls.find(([m]) => m === 'in')
    expect(inCall?.[1]).toEqual(['phone', ['551133334444']])
    expect(map.size).toBe(0)
  })
})
