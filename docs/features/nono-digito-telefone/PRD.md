# PRD: Telefone com e sem o 9º dígito (VEL-92)

Card: https://linear.app/veltzgroup/issue/VEL-92

## Objetivo

Fazer o CRM reconhecer como o mesmo contato um celular brasileiro escrito com ou sem o 9º dígito, para que a resposta do WhatsApp (que chega sem o 9) caia no lead que já existe em vez de criar contato e negócio duplicados. De quebra, deixar o formulário "Novo Contato" aceitar o celular no formato antigo de 8 dígitos.

## O problema, com a causa

Relato do Caio (`solution-gifts-2`, 09 e 10/12/2026):

| Lead cadastrado | Resposta chegou como | Resultado |
|---|---|---|
| Cristielle `5533998352607` | `553398352607` | lead "Editora DNA - Cristielle" + negócio novo em Novo Lead |
| Janaina `5537999817007` | `553799817007` | lead "Janaína Agência Sonho de Cruzeiro" + negócio novo |

Causa no código:

1. **Inbound casa telefone exato.** `supabase/functions/_shared/lead-inbound-handler.ts:112-117` busca o lead com `.eq('phone', params.phone)`. `553398352607` não é igual a `5533998352607`, então o handler cai no insert da linha 554 e cria lead novo (e depois o negócio).
2. **A normalização não trata o 9.** `normalizePhoneBR` (`src/lib/phone.ts:20` e `supabase/functions/_shared/phone.ts:4`) só tira o 0 da frente e põe o 55. 10 e 11 dígitos locais viram 12 e 13, sem relação entre si.
3. **O formulário recusa o formato antigo de propósito.** `isValidPhoneBR` aceita celular só com 9 dígitos começando em 9 e fixo com 8 começando em 2-5. `(67) 9600-8095` (8 dígitos começando em 9) é recusado. Os testes `src/lib/phone.test.ts:39-45` afirmam isso de forma deliberada (`1181716210`, `1163334444`, `1193334444` são `false`).

## Por que o número chega sem o 9

Contas de WhatsApp criadas antes do 9º dígito continuam registradas com o número antigo de 8 dígitos. Fora de SP, RJ e ES (DDDs 11-19, 21, 22, 24, 27, 28) isso é o comum. O chatId do inbound é o registro real da conta, então ele chega sem o 9. Os dois DDDs do card (33 e 37) estão nessa faixa.

> "mobiles outside the 11-19 (São Paulo), 21, 22, 24 (Rio de Janeiro), and 27-28 (Espírito Santo) areas are usually displayed on WhatsApp with the old 8-digit number" e "+55 (35) 98763-4321" tem WhatsApp ID "+55 (35) 8763-4321".
> Fonte: https://www.zoko.io/learning-article/whatsapp-id-brazil-mexico

A regra da Anatel (Resolução 553/2010, cronograma até dez/2016) pôs o 9 em todos os celulares do país. Desde então, **todo celular tem 9 dígitos e começa em 9; todo fixo tem 8 e começa em 2-5**. Um número de 8 dígitos que começa em 6, 7, 8 ou 9 só pode ser celular no formato antigo, e a forma com 9 é "9" + esses 8 dígitos. Não há ambiguidade com fixo.
Fonte: https://tecnoblog.net/117184/anatel-brasil-nono-digito/

## O envio já funciona com o 9

O lado de saída **não** é o problema: o Caio enviou com o 9 e o cliente recebeu.

- **WAHA:** o Hub já resolve. `hub/supabase/functions/waha-send-message/index.ts:73-96` chama `GET /api/contacts/check-exists` e usa o chatId que a WAHA devolve ("celular antigo existe SEM o 9"). É o caminho recomendado pelo mantenedor da WAHA:
  > "You should use the GET /api/contacts/check-exists endpoint before sending a message to a new phone number to get the correct chatId." Resposta: `{"numberExists": true, "chatId": "123123123@c.us"}`
  > Fonte: https://github.com/devlikeapro/waha/issues/238
- **Evolution:** força o 9 depois do DDD por conta própria (issue fechada sem correção), então mandar com ou sem o 9 dá no mesmo.
  Fonte: https://github.com/evolution-foundation/evolution-api/issues/2062
- **Cloud API (Meta):** envia para o número como está. Mandar com o 9 para uma conta antiga pode falhar ("Number does not exist on WhatsApp", artigo da Zoko). Por isso **não convém reescrever o telefone que veio do inbound**: esse formato é o registro real da conta.

**O sentido contrário não está coberto.** O Hub só documenta "gravado com 9, conta sem 9" (`hub/supabase/functions/waha-send-message/chat-id.ts:3-7`). Um lead gravado **sem** o 9 para uma conta registrada **com** o 9 (conta criada depois de 2016) não tem garantia:
- WAHA: se o check-exists não achar a forma com 9, responde `numberExists: false` e o envio volta 422 "Numero sem WhatsApp" (falha visível, não silenciosa).
- Evolution: funciona, porque ela põe o 9 sozinha.
- Cloud API: envia para o número como está, então provavelmente falha.

Conclusão: **telefone digitado por pessoa (formulário, importação) deve ser gravado com o 9**, que é o sentido que o Hub já resolve e é o que o formulário obriga hoje.

## Arquivos afetados

**Helpers (cópia exata nos dois, regra já escrita em `_shared/phone.ts:16-17`):**
- `src/lib/phone.ts`: ganha `phoneVariantsBR`, aceita o celular antigo em `isValidPhoneBR` e ganha `addNinthDigitBR` (só no front, ver decisão 5).
- `supabase/functions/_shared/phone.ts`: ganha `phoneVariantsBR` e a mesma regra de `isValidPhoneBR`. **Não** ganha `addNinthDigitBR`: aqui o telefone vem do WhatsApp e deve ficar como chegou.
- `src/lib/phone.test.ts`: casos novos de variantes e de `addNinthDigitBR`; as linhas 39-45 invertem só para o celular antigo (8 dígitos começando em 6-9). `1113334444` (começa em 1) continua inválido.

**Busca de lead por telefone (trocar `.eq('phone', x)` por busca nas variantes):**
- `supabase/functions/_shared/lead-inbound-handler.ts:112-117`: o ponto do bug. Atende zapi-webhook, evolution-inbound, waha-inbound, cloud-api-inbound, source-webhook e prospect-group-inbound.
- `src/services/leads.service.ts:142` (`createLead`) e `:191` (`updateLead`): aplicar `addNinthDigitBR` depois do `normalizePhoneBR`. O UNIQUE `(company_id, phone)` não pega a variante, então checar antes pelas variantes e devolver "Já existe um lead com este telefone".
- `src/services/import-leads.service.ts:74` (`normalizePhone = normalizePhoneBR`): passa a aplicar `addNinthDigitBR` também, para a planilha gravar com o 9. `:198-209` (`checkDuplicates`): `.in('phone', phones)` passa a receber as variantes, e o mapa volta indexado pelo telefone da planilha.
- `supabase/functions/cadence-webhook/index.ts:43-49`: acha lead existente por telefone.
- `supabase/functions/_shared/prospect-create-lead-deal.ts:36-41`: find-or-create de lead.
- `supabase/functions/prospect-dm-send/index.ts:121` e `supabase/functions/prospect-group-inbound/index.ts:138`: **checam `marketing_opt_out`**. Com match exato, quem pediu para sair pode receber DM se o número veio na outra forma. Ver LGPD.

**Formulários (só herdam a mudança do helper, sem edição própria):**
- `src/components/contacts/new-contact-modal.tsx:33-36` e `src/components/pipeline/edit-lead-modal.tsx:46` usam `isValidPhoneBR` no zod.
- `formatPhoneBR` já mascara 10 dígitos como `(67) 9600-8095`; nada a mudar.

**Afetados de tabela (conferir, não editar):**
- `supabase/functions/_shared/events/register-core.ts:103` + `events/mobile-phone.ts`: evento exige celular com `local.length === 11`. Com a validação nova, `(67) 9600-8095` passa a dar erro `not_mobile` em vez de `invalid_phone`. Continua recusado, só muda o código do erro.
- `supabase/functions/_shared/events/form-validate.ts:88`: campo do tipo telefone em formulário de evento passaria a aceitar o celular antigo, e ele seria gravado **sem** o 9 (o `addNinthDigitBR` não existe nas edge functions). Não é o WhatsApp do inscrito (esse continua exigindo 11 dígitos), então não afeta envio. A Spec decide se vale aplicar o 9 aqui também ou deixar como está.

**Schema (Hub, `hub/supabase/migrations/00000000000000_baseline.sql:4508`):** `leads_company_id_phone_key UNIQUE (company_id, phone)`. Não muda.

## Padrões de implementação a seguir

Gerar as variantes a partir do telefone já normalizado (12 ou 13 dígitos com 55):

```ts
/**
 * Formas equivalentes de um celular BR: com e sem o 9º dígito.
 * Recebe telefone ja normalizado (normalizePhoneBR). Fixo e numero fora do padrao
 * devolvem so ele mesmo.
 *   '5533998352607' -> ['5533998352607', '553398352607']
 *   '553398352607'  -> ['553398352607', '5533998352607']
 *   '551133334444'  -> ['551133334444']   (fixo: comeca em 2-5)
 */
export const phoneVariantsBR = (normalized: string): string[] => {
  if (!normalized.startsWith('55')) return [normalized]
  const local = normalized.slice(2)
  const ddd = local.slice(0, 2)
  const sub = local.slice(2)
  if (sub.length === 9 && sub[0] === '9' && '6789'.includes(sub[1])) {
    return [normalized, `55${ddd}${sub.slice(1)}`]
  }
  if (sub.length === 8 && '6789'.includes(sub[0])) {
    return [normalized, `55${ddd}9${sub}`]
  }
  return [normalized]
}
```

Pôr o 9 no telefone digitado por pessoa (só `src/lib/phone.ts`), aplicado depois do `normalizePhoneBR`:

```ts
/**
 * Celular BR no formato antigo (8 digitos comecando em 6-9) ganha o 9º digito.
 * So para telefone digitado por pessoa: o que vem do WhatsApp fica como chegou.
 *   '556796008095'  -> '5567996008095'
 *   '5567996008095' -> '5567996008095'  (ja tem o 9)
 *   '551133334444'  -> '551133334444'   (fixo)
 */
export const addNinthDigitBR = (normalized: string): string => {
  if (normalized.length !== 12 || !normalized.startsWith('55')) return normalized
  const sub = normalized.slice(4)
  return '6789'.includes(sub[0]) ? `${normalized.slice(0, 4)}9${sub}` : normalized
}
```

Busca que aguenta as duas formas existirem (duplicata antiga): `.maybeSingle()` **dá erro** com 2 linhas, então ordenar e limitar:

```ts
const { data: lead } = await supabase
  .from('leads')
  .select('...')
  .eq('company_id', params.companyId)
  .in('phone', phoneVariantsBR(params.phone))
  .order('created_at', { ascending: true })
  .limit(1)
  .maybeSingle()
```

Mesmo padrão que o próprio projeto usa para o deal aberto em `cadence-webhook/index.ts:52-53` (`.order(...).limit(1).maybeSingle()`).

## Decisões técnicas

1. **Casar pelas variantes, sem reescrever o que já está gravado.** A comparação passa a olhar as duas formas. Lead criado pelo inbound guarda o número como chegou (é o registro real da conta, e a Cloud API envia para o número como está). Nenhuma migration em `leads`: reescrever a base para "sempre com 9" quebraria o envio pela Meta para contas antigas e bateria no UNIQUE onde já há duplicata.
2. **Com as duas formas no banco, vence o lead mais antigo** (`created_at` asc). É o que o vendedor cadastrou e onde está o histórico; o duplicado é o que o inbound criou depois.
3. **A variante só existe para celular** (8 dígitos começando em 6-9, ou 9 dígitos começando em 9 seguido de 6-9). Fixo (2-5) nunca ganha variante.
4. **`phoneVariantsBR` e `isValidPhoneBR` em cópia exata nos dois arquivos**, mantendo a regra já escrita em `_shared/phone.ts:16-17`. `normalizePhoneBR` também continua idêntico nos dois. A única diferença entre eles é `addNinthDigitBR`, que só existe no front (decisão 5).
5. **Formulário aceita 8 dígitos e grava com o 9** (decidido com a Leticia em 11/12/2026). `isValidPhoneBR` passa a aceitar o celular antigo (8 dígitos começando em 6-9), e o que a pessoa digita ou importa ganha o 9 antes de gravar: `(67) 9600-8095` vira `5567996008095`. Assim o envio fica exatamente como é hoje (o formulário já obriga o 9), sem o risco do sentido "gravado sem 9, conta com 9" descrito acima, e só sai o bloqueio de quem digita. Função separada (`addNinthDigitBR`) em vez de mudar `normalizePhoneBR`, porque o `normalizePhoneBR` também roda nas edge functions, onde o número do WhatsApp não pode ganhar o 9.

## LGPD

- **Base legal:** nenhuma coleta nova. O tenant é o controlador, o Veltzy é o operador, e o dado (telefone) já está na base com a mesma finalidade (atendimento do lead). Casar as duas formas evita registro duplicado e atende ao princípio da **qualidade dos dados** (art. 6º, V: exatidão e atualização).
- **Opt-out:** com match exato, um lead que pediu para não receber marketing (`marketing_opt_out`) pode receber DM de prospecção se o número vier na outra forma. Casar pelas variantes em `prospect-dm-send:121` e `prospect-group-inbound:138` fecha essa brecha e reforça o respeito à oposição do titular (art. 18, §2º). Por isso esses dois pontos entram no escopo.
- **Sem junção de registros:** juntar contatos já duplicados combinaria dados de dois registros e fica fora (ver abaixo). RLS não muda: nenhuma tabela ou policy nova, e toda busca continua filtrando por `company_id`.

## Fora de escopo

- **Juntar ou limpar os leads já duplicados** (Cristielle, Janaína e outros do `solution-gifts-2`). É escrita em produção, mexe em deals e mensagens de dois leads e pede OK passo a passo. Vai em card separado. Depois desta entrega, novas mensagens caem no lead mais antigo, e o duplicado para de crescer.
- **Reescrever `leads.phone` para um formato canônico** (decisão 1).
- **Mudar o envio** (`whatsapp-send` e as functions de envio do Hub). WAHA já resolve pelo check-exists; Cloud API usa o formato gravado.
- **`zapi-webhook/index.ts:31`** tem `normalizePhone` próprio, equivalente ao compartilhado. O match acontece no handler, então ele herda a correção sem ser editado.
- **Busca textual** (`leads.service.ts:112`, `deals.service.ts:62`, com `ilike`). Buscar "98352607" já acha as duas formas.
- **Ponto 3 do card** (Caio sem acesso ao "raio de empresas"): é permissão de conta, resolvida pela Andressa colocando ele como gestor.
