# Spec: Telefone com e sem o 9º dígito (VEL-92)

PRD: `docs/features/nono-digito-telefone/PRD.md`
Card: https://linear.app/veltzgroup/issue/VEL-92

## Resumo executivo

Toda busca de lead por telefone passa a casar o celular com e sem o 9º dígito, e o telefone digitado por pessoa (formulário e importação) passa a aceitar o formato antigo de 8 dígitos e é gravado com o 9.

## Pré-condições

- Branch nova a partir da develop atualizada, sem tracking: `git fetch origin && git checkout -b fix/nono-digito-telefone origin/develop --no-track`.
- `npx tsc -b`, `npm run build` e `npm run lint` passando na develop antes de começar (baseline do lint anotado para comparar no fim).
- Nenhuma migration. Nenhuma tabela, coluna, policy ou índice muda. O UNIQUE `leads_company_id_phone_key (company_id, phone)` continua como está.
- Nenhuma mudança no Hub.

## Regras que valem para a feature inteira

1. **Nunca reescrever telefone que já está no banco.** Nada de update em massa em `leads.phone`.
2. **Telefone que vem do WhatsApp fica como chegou.** `addNinthDigitBR` só é chamado em `src/` (formulário, criar, editar, importar). Nenhuma edge function chama.
3. **`.maybeSingle()` com `.in('phone', variantes)` sempre com `.order('created_at', { ascending: true }).limit(1)` antes.** Se as duas formas existirem (duplicata antiga), sem o limit o `maybeSingle` devolve erro e o lead vira `null`, que no inbound significa criar mais um lead.
4. **`phoneVariantsBR` e `isValidPhoneBR` iguais nos dois arquivos de phone** (`src/lib/phone.ts` e `supabase/functions/_shared/phone.ts`).

## Arquivos a criar

### `supabase/functions/_shared/phone.test.ts` (novo)

**Propósito:** testar `phoneVariantsBR` e a regra nova de `isValidPhoneBR` do lado Deno (o vitest não passa por `supabase/functions`).

**O que implementar:** os mesmos casos de `phoneVariantsBR` e de celular antigo listados em `src/lib/phone.test.ts` (seção abaixo), no formato Deno dos outros testes de `_shared`.

**Snippet de referência** (formato de `_shared/events/mobile-phone.test.ts`):

```ts
import { assertEquals } from 'jsr:@std/assert@1'
import { isValidPhoneBR, phoneVariantsBR } from './phone.ts'

Deno.test('phoneVariantsBR: celular com 9 devolve tambem a forma sem 9', () => {
  assertEquals(phoneVariantsBR('5533998352607'), ['5533998352607', '553398352607'])
})

Deno.test('phoneVariantsBR: celular sem 9 devolve tambem a forma com 9', () => {
  assertEquals(phoneVariantsBR('553398352607'), ['553398352607', '5533998352607'])
})

Deno.test('phoneVariantsBR: fixo, LID e instagram nao ganham variante', () => {
  assertEquals(phoneVariantsBR('551133334444'), ['551133334444'])
  assertEquals(phoneVariantsBR('123456789012345'), ['123456789012345'])
  assertEquals(phoneVariantsBR('ig_17841400000000000'), ['ig_17841400000000000'])
})

Deno.test('isValidPhoneBR: celular antigo de 8 digitos e valido', () => {
  assertEquals(isValidPhoneBR('6796008095'), true)
  assertEquals(isValidPhoneBR('556796008095'), true)
})
```

O import do `assertEquals` é o mesmo de `_shared/events/mobile-phone.test.ts`.

## Arquivos a modificar

### `src/lib/phone.ts`

**O que mudar:**

1. **`isValidPhoneBR`** (função perto do fim do arquivo): aceitar o celular antigo. Trocar o cálculo de `celular` e `fixo` por:

```ts
  const sub = local.slice(2)
  const celular = sub.length === 9 && sub[0] === '9'
  // Celular no formato antigo (antes do 9º digito): 8 digitos comecando em 6-9.
  // E como o WhatsApp registra contas antigas fora de SP/RJ/ES (VEL-92).
  const celularAntigo = sub.length === 8 && ['6', '7', '8', '9'].includes(sub[0])
  const fixo = sub.length === 8 && ['2', '3', '4', '5'].includes(sub[0])
  return celular || celularAntigo || fixo
```

   Atualizar o JSDoc de `isValidPhoneBR` com a linha `celular antigo: 8 digitos comecando em 6, 7, 8 ou 9`.

2. **`phoneVariantsBR`** (nova, logo depois de `normalizePhoneBR`):

```ts
/**
 * Formas equivalentes de um celular BR: com e sem o 9º digito (VEL-92).
 * Recebe o telefone como esta gravado (so digitos, com 55). Qualquer outra coisa
 * (fixo, LID do Meta, 'ig_...', vazio) volta sozinha, sem variante.
 *   '5533998352607' -> ['5533998352607', '553398352607']
 *   '553398352607'  -> ['553398352607', '5533998352607']
 *   '551133334444'  -> ['551133334444']
 */
export const phoneVariantsBR = (phone: string): string[] => {
  if (!/^55\d{10,11}$/.test(phone)) return [phone]
  const ddd = phone.slice(2, 4)
  const sub = phone.slice(4)
  if (sub.length === 9 && sub[0] === '9' && '6789'.includes(sub[1])) {
    return [phone, `55${ddd}${sub.slice(1)}`]
  }
  if (sub.length === 8 && '6789'.includes(sub[0])) {
    return [phone, `55${ddd}9${sub}`]
  }
  return [phone]
}
```

   Não chamar `normalizePhoneBR` dentro: ela tira os não-dígitos e transformaria `ig_...` em número.

3. **`addNinthDigitBR`** (nova, logo depois de `phoneVariantsBR`). Só existe neste arquivo:

```ts
/**
 * Poe o 9º digito em celular BR no formato antigo (8 digitos comecando em 6-9).
 * So para telefone digitado por pessoa (formulario, importacao): o que vem do
 * WhatsApp fica como chegou. Recebe o resultado de normalizePhoneBR.
 *   '556796008095'  -> '5567996008095'
 *   '5567996008095' -> '5567996008095'
 *   '551133334444'  -> '551133334444'
 */
export const addNinthDigitBR = (normalized: string): string => {
  if (!/^55\d{10}$/.test(normalized)) return normalized
  const sub = normalized.slice(4)
  return '6789'.includes(sub[0]) ? `${normalized.slice(0, 4)}9${sub}` : normalized
}
```

`normalizePhoneBR`, `formatPhoneBR`, `DDDS_VALIDOS`, `toLocalDigits` e `leadDisplayName` não mudam.

### `supabase/functions/_shared/phone.ts`

**O que mudar:**
- `isValidPhoneBR`: a mesma troca de `celular`/`celularAntigo`/`fixo` do item 1 acima, com o mesmo JSDoc.
- `phoneVariantsBR`: copiar a função e o JSDoc do item 2, idênticos.
- **Não** copiar `addNinthDigitBR`.
- No comentário das linhas 16-17 ("Copia EXATA de src/lib/phone.ts ..."), acrescentar `phoneVariantsBR` à lista e a frase: `addNinthDigitBR NAO vem para ca: telefone do WhatsApp fica como chegou.`

### `src/lib/phone.test.ts`

**O que mudar:**
- Import: `import { isValidPhoneBR, formatPhoneBR, phoneVariantsBR, addNinthDigitBR } from '@/lib/phone'`.
- `it('celular sem o 9 e invalido')` (linha ~38): **renomear** para `'celular antigo (8 digitos comecando em 6-9) e valido'` e trocar o expect para `expect(isValidPhoneBR('1181716210')).toBe(true)`. Acrescentar `expect(isValidPhoneBR('6796008095')).toBe(true)` (o caso da Jade).
- `it('fixo comecando fora de 2-5 e invalido')` (linhas ~42-46): `1163334444` e `1193334444` passam a ser `true` (são celular antigo). Reescrever o bloco como:

```ts
  it('8 digitos comecando em 0 ou 1 e invalido', () => {
    expect(isValidPhoneBR('1113334444')).toBe(false)
    expect(isValidPhoneBR('1103334444')).toBe(false)
  })

  it('8 digitos comecando em 6-9 e celular antigo, valido', () => {
    expect(isValidPhoneBR('1163334444')).toBe(true)
    expect(isValidPhoneBR('1193334444')).toBe(true)
  })
```

- Novo `describe('phoneVariantsBR')` com os casos: com 9 → `[com, sem]`; sem 9 → `[sem, com]`; fixo `551133334444` → só ele; `5511987654321` → `['5511987654321', '551187654321']`; LID de 15 dígitos → só ele; `'ig_17841400000000000'` → só ele; `''` → `['']`.
- Novo `describe('addNinthDigitBR')` com: `556796008095` → `5567996008095`; `5567996008095` → igual; `551133334444` → igual; `''` → `''`.

### `src/services/leads.service.ts`

**O que mudar:**

1. Import (linha 5): `import { normalizePhoneBR, addNinthDigitBR, phoneVariantsBR } from '@/lib/phone'`.
2. Helper novo, privado ao arquivo, logo acima de `createLead`:

```ts
/** Ja existe lead da empresa com este telefone, com ou sem o 9º digito (VEL-92)?
 *  O UNIQUE (company_id, phone) so pega a forma identica. */
const phoneTaken = async (companyId: string, phone: string, exceptLeadId?: string): Promise<boolean> => {
  let query = veltzy()
    .from('leads')
    .select('id')
    .eq('company_id', companyId)
    .in('phone', phoneVariantsBR(phone))
  if (exceptLeadId) query = query.neq('id', exceptLeadId)
  const { data } = await query.limit(1)
  return (data?.length ?? 0) > 0
}
```

3. `createLead` (linha ~142): trocar
   `if (normalized.phone) normalized.phone = normalizePhoneBR(normalized.phone)`
   por:

```ts
  if (normalized.phone) {
    normalized.phone = addNinthDigitBR(normalizePhoneBR(normalized.phone))
    if (await phoneTaken(companyId, normalized.phone)) {
      throw new Error('Já existe um lead com este telefone')
    }
  }
```

   O tratamento do erro `23505` depois do insert continua (corrida entre a checagem e o insert).

4. `updateLead` (linha ~191): trocar
   `if (payload.phone) payload.phone = normalizePhoneBR(payload.phone)`
   por:

```ts
  if (payload.phone) {
    payload.phone = addNinthDigitBR(normalizePhoneBR(payload.phone))
    if (await phoneTaken(companyId, payload.phone, leadId)) {
      throw new Error('Já existe um lead com este telefone')
    }
  }
```

   O `updateLead` hoje não trata `23505` (só o `createLead`, linha ~181). Não acrescentar: a checagem acima cobre o caso normal, e a corrida fica como está hoje.

### `src/services/import-leads.service.ts`

**O que mudar:**

1. Import (linha 4): `import { normalizePhoneBR, addNinthDigitBR, phoneVariantsBR } from '@/lib/phone'`.
2. Linha 74: `const normalizePhone = (value: string): string => addNinthDigitBR(normalizePhoneBR(value))`.
3. `checkDuplicates` (linhas ~198-209): buscar pelas variantes e devolver o mapa **indexado pelo telefone pedido** (o chamador na linha ~328 faz `existing.get(row.phone)`):

```ts
export const checkDuplicates = async (companyId: string, phones: string[]): Promise<Map<string, ExistingLead>> => {
  const variantsOf = new Map(phones.map((p) => [p, phoneVariantsBR(p)]))
  const allVariants = [...new Set([...variantsOf.values()].flat())]
  const { data } = await veltzy()
    .from('leads')
    .select('id, phone, name, email')
    .eq('company_id', companyId)
    .in('phone', allVariants)
    .order('created_at', { ascending: true })
  // Volta indexado pelo telefone da planilha. `data` vem do mais antigo para o mais
  // novo, entao o primeiro lead que casa com as variantes e o mais antigo.
  const map = new Map<string, ExistingLead>()
  for (const d of (data ?? []) as (ExistingLead & { phone: string })[]) {
    for (const [phone, variants] of variantsOf) {
      if (!map.has(phone) && variants.includes(d.phone)) {
        map.set(phone, { id: d.id, name: d.name, email: d.email })
      }
    }
  }
  return map
}
```

   `ExistingLead` não muda (o `created_at` só entra no `order`, não no `select`).

   Lote: são até 50 telefones (`BATCH_SIZE`), então até 100 variantes no `.in`. Cabe na URL.

### `supabase/functions/_shared/lead-inbound-handler.ts`

**O que mudar** (linhas 111-117, "1. Buscar lead existente"):

1. Import no topo: `import { phoneVariantsBR } from './phone.ts'`.
2. Trocar a busca por:

```ts
  // 1. Buscar lead existente. Casa o celular com e sem o 9º digito (VEL-92): o
  //    WhatsApp devolve conta antiga sem o 9 e o lead pode ter sido cadastrado com.
  //    Se as duas formas existirem (duplicata antiga), vale o lead mais antigo.
  let { data: lead } = await supabase
    .from('leads')
    .select('id, assigned_to, avatar_url, name, whatsapp_instance_name, cloud_api_number_id, whatsapp_provider, email, instagram_handle, company_name, tags')
    .eq('company_id', params.companyId)
    .in('phone', phoneVariantsBR(params.phone))
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
```

**Não mudar:** o insert de lead novo (linha ~554) continua gravando `phone: params.phone` como chegou. O `fetchAndUploadAvatar` (linha ~195) continua recebendo `params.phone`.

### `supabase/functions/cadence-webhook/index.ts`

**O que mudar** (linhas ~43-49):
- Import: `import { normalizePhoneBR, phoneVariantsBR } from '../_shared/phone.ts'`.
- Trocar `.eq('phone', phone)` por `.in('phone', phoneVariantsBR(phone)).order('created_at', { ascending: true }).limit(1)` mantendo o `.maybeSingle()`.

### `supabase/functions/_shared/prospect-create-lead-deal.ts`

**O que mudar** (linhas ~36-41, "1. Lead find-or-create"):
- Import: `import { phoneVariantsBR } from './phone.ts'`.
- Trocar `.eq('phone', input.phone)` por `.in('phone', phoneVariantsBR(input.phone)).order('created_at', { ascending: true }).limit(1)` mantendo o `.maybeSingle()`.
- O insert de lead novo continua com `input.phone` como veio.

### `supabase/functions/prospect-dm-send/index.ts`

**O que mudar** (linha ~121, checagem de `marketing_opt_out`):
- Import: `import { normalizePhoneBR, phoneVariantsBR } from '../_shared/phone.ts'`.
- Trocar a query por uma que olha **todas** as variantes e bloqueia se **qualquer** uma tiver opt-out (não só a mais antiga):

```ts
    const { data: variantLeads } = await supabase
      .from('leads').select('marketing_opt_out')
      .eq('company_id', companyId).in('phone', phoneVariantsBR(phone))
    if ((variantLeads ?? []).some((l) => l.marketing_opt_out === true)) return block('opt_out')
```

   Motivo (LGPD, art. 18 §2º): se a pessoa pediu para sair em qualquer um dos registros, vale para ela.

### `supabase/functions/prospect-group-inbound/index.ts`

**O que mudar** (linhas ~136-139, mesma checagem de opt-out):
- Import: acrescentar `phoneVariantsBR` ao import de `../_shared/phone.ts`.
- Mesmo padrão do item anterior:

```ts
        const { data: variantLeads } = await supabase
          .from('leads').select('marketing_opt_out')
          .eq('company_id', companyId).in('phone', phoneVariantsBR(author.phone))
        leadOptedOut = (variantLeads ?? []).some((l) => l.marketing_opt_out === true)
```

## Arquivos a NÃO tocar

- `src/components/contacts/new-contact-modal.tsx` e `src/components/pipeline/edit-lead-modal.tsx`: herdam a validação nova pelo `isValidPhoneBR` do zod e a gravação com 9 pelo service. Nenhuma linha muda.
- `src/components/ui/phone-input.tsx` e `formatPhoneBR`: já mascaram 10 dígitos como `(67) 9600-8095`.
- `supabase/functions/zapi-webhook/index.ts` (o `normalizePhone` próprio da linha 31): o match é no handler compartilhado.
- `waha-inbound`, `evolution-inbound`, `cloud-api-inbound`, `source-webhook`: só repassam o telefone para o handler. O guard de tamanho do `waha-inbound` (10 a 13 dígitos) continua certo.
- `supabase/functions/whatsapp-send/` e tudo no Hub: o envio não muda.
- `supabase/functions/_shared/events/mobile-phone.ts`, `register-core.ts` e `form-validate.ts`: ver "Efeito em eventos" abaixo. Decisão: deixar como está.
- `person_key` (`sha256(normalizePhoneBR(phone))`) em `prospect-dm-send` e `prospect-group-inbound`: a tabela `prospect_contacted` também tem o problema do 9, mas muda a chave de uma tabela com dados. Vai como observação no card, não nesta entrega.
- `src/services/leads.service.ts:112` e `src/services/deals.service.ts:62` (busca textual com `ilike`).
- Nenhum arquivo em `supabase/migrations/` (nem existe neste repo) e nada no Hub.

## Efeito em eventos (conferir, não editar)

- WhatsApp do inscrito (`register-core.ts:103`): `(67) 9600-8095` continua recusado, porque `isMobilePhoneBR` exige 11 dígitos. Só o código do erro muda de `invalid_phone` para `not_mobile` ("não é celular"). Aceitável: o fluxo de evento pede celular com 9.
- Campo do tipo telefone em formulário de evento (`form-validate.ts:88`): passa a aceitar o celular antigo, gravado sem o 9. Não é usado para envio. Deixar como está.
- `_shared/events/mobile-phone.test.ts` tem que continuar verde sem edição.

## Ordem de implementação

1. `src/lib/phone.ts` + `src/lib/phone.test.ts`. Rodar `npx vitest run src/lib/phone.test.ts`. Tudo depende dessas funções.
2. `supabase/functions/_shared/phone.ts` + `_shared/phone.test.ts` (cópia do passo 1). Rodar `npx --yes deno test supabase/functions/_shared/phone.test.ts supabase/functions/_shared/events/mobile-phone.test.ts`.
3. `lead-inbound-handler.ts`: o bug do card. Rodar `npx --yes deno test supabase/functions/_shared/lead-inbound-handler.test.ts`.
4. `leads.service.ts` e `import-leads.service.ts`. Rodar `npx vitest run src/services/import-leads.test.ts`.
5. `cadence-webhook`, `prospect-create-lead-deal`, `prospect-dm-send`, `prospect-group-inbound`.
6. `npx --yes deno check` nos arquivos de edge function alterados, depois `npx tsc -b`, `npm run build`, `npm run lint` (o lint cobre `supabase/functions`; comparar com o baseline da develop).

## Critérios de pronto

**Automáticos**
- [ ] `npx vitest run src/lib/phone.test.ts src/services/import-leads.test.ts` verde, com os casos novos de `phoneVariantsBR` e `addNinthDigitBR`.
- [ ] `npx --yes deno test` verde em `_shared/phone.test.ts`, `_shared/events/mobile-phone.test.ts` (sem edição) e `_shared/lead-inbound-handler.test.ts`.
- [ ] `npx --yes deno check` sem erro nas 6 edge functions/arquivos `_shared` alterados.
- [ ] `npx tsc -b` sem erro (não vale `tsc --noEmit`).
- [ ] `npm run build` verde.
- [ ] `npm run lint` sem erro novo em relação à develop.
- [ ] `grep -rn "addNinthDigitBR" supabase/functions` não acha nada.
- [ ] `grep -rn "phoneVariantsBR" supabase/functions src` acha as 7 chamadas: `leads.service` (1, no helper), `import-leads.service` (1), `lead-inbound-handler`, `cadence-webhook`, `prospect-create-lead-deal`, `prospect-dm-send`, `prospect-group-inbound` (1 cada), além das definições e testes.
- [ ] Diff sem nenhum arquivo da lista "NÃO tocar".

**No browser (local, apontando para o staging)**
- [ ] Novo Contato com `(67) 9600-8095` salva sem erro. Na tabela, o lead fica com `5567996008095` (com o 9).
- [ ] Novo Contato com `(67) 99600-8095` para o mesmo número mostra "Já existe um lead com este telefone".
- [ ] Novo Contato com `(11) 3333-4444` (fixo) continua salvando como `551133334444`.
- [ ] Novo Contato com `(11) 1333-4444` continua recusado com "Digite um telefone válido com DDD (celular ou fixo)".
- [ ] Editar um lead e trocar o telefone para a outra forma de um número que já pertence a outro lead mostra "Já existe um lead com este telefone". Salvar o próprio lead sem mexer no telefone não dá erro.
- [ ] Importar uma planilha com uma linha `6796008095` quando já existe `5567996008095` marca a linha como "Telefone já cadastrado" e não cria lead.

**Inbound no staging (depois do push na develop publicar as functions)**

Falsificável: precisa existir um lead na forma **oposta** à que o aparelho de teste manda.
- [ ] Com um lead do aparelho de teste gravado na outra forma do número (a Leticia faz o update no staging), mandar uma mensagem do aparelho para a sessão WAHA do staging. Resultado esperado: a mensagem aparece no lead que já existe, **nenhum** lead novo com o telefone do aparelho e **nenhum** negócio novo em "Novo Lead". Conferir com `select id, phone, created_at from veltzy.leads where company_id = '<empresa de teste>' and phone in ('<com 9>', '<sem 9>')`: uma linha só.
- [ ] Desfazer o update do lead de teste depois.

**Produção**
- [ ] Nada aqui. O VEL-92 só fecha depois da promoção para a main e de o Caio confirmar que uma resposta nova da Cristielle ou da Janaína caiu no lead original. Até lá, reportar como **aplicada**, não como resolvida.
- [ ] Card separado aberto para juntar os leads já duplicados no `solution-gifts-2` (fora do escopo, ver PRD).
