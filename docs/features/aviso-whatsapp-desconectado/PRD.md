# PRD: Aviso de WhatsApp desconectado

Pedido da Leticia em 16/12/2026.

## Problema

Quando uma instância de WhatsApp da empresa cai, o Veltzy não avisa ninguém. O admin só descobre quando um vendedor reclama que as mensagens pararam, ou quando um lead some. O suporte do Veltzy também não fica sabendo, então não consegue agir antes do cliente.

Hoje existe só a `check-whatsapp-health`, que cobre o Z-API legado (`oauth_integrations`) e grava uma notificação a cada execução enquanto a conexão estiver caída. Evolution e WAHA, que são os providers em uso, não têm aviso nenhum.

## Objetivo

1. O admin da empresa vê uma faixa fixa no topo do app enquanto alguma instância de WhatsApp estiver desconectada. Clicar na faixa leva para **Admin > Integrações**, onde ele reconecta.
2. O suporte do Veltzy recebe um e-mail quando uma instância fica desconectada por 5 minutos, e outro quando ela volta.

## Decisões tomadas com a Leticia (16/12/2026)

1. **Formato:** faixa fixa no topo, em todas as telas, enquanto durar a queda. Some sozinha quando reconectar. Tem botão de fechar (pedido na aprovação, 16/12): fechar esconde a faixa para aquele usuário até surgir uma queda nova.
2. **Quem vê:** só admin e super_admin. Gestor e vendedor não veem (não conseguem resolver e não acessam Admin).
3. **E-mail:** só depois de 5 minutos desconectado. O e-mail de reconexão só sai se o de queda saiu. Queda que volta em menos de 5 minutos não gera e-mail nenhum.

## Escopo

- Providers: **Evolution** (`public.evolution_instances`) e **WAHA** (`public.waha_instances`, só `product = 'veltzy'`).
- "Desconectado" = a instância estava `connected` e passou para `disconnected`, `error` ou `qr_pending`. Volta a `connected` encerra a queda.
- Destinatário do e-mail: o e-mail de suporte do Veltzy (`SUPPORT_EMAIL` de `src/lib/support.ts`), configurado como segredo da edge function.

## Fora de escopo

- Z-API legado e Cloud API (Cloud API não tem estado de conexão; ver comentário em `check-whatsapp-health`).
- Mudar ou desligar a notificação atual da `check-whatsapp-health` (é Z-API; fica como está).
- E-mail para o admin da empresa cliente.
- Checagem ativa de saúde (polling na Evolution/WAHA). Confiamos no status que o Hub grava pelos webhooks. O Lemya tem uma edge de saúde só para WAHA Lemya; estender para o Veltzy é follow-up.

## Usuários e fluxo

**Admin:** a instância "Comercial" cai. Em até 1 minuto aparece no topo de qualquer tela: "WhatsApp desconectado: Comercial (11 99999-0000). Clique para reconectar." Ele clica, cai em Admin > Integrações, lê o QR code. A faixa some em até 1 minuto.

**Suporte Veltzy:** 5 minutos depois da queda chega "[Veltzy] WhatsApp desconectado: Empresa X, Comercial". Quando o admin reconecta, chega "[Veltzy] WhatsApp reconectado: Empresa X, Comercial (ficou 23 min fora)".

## LGPD

- Dados tratados: nome da empresa, nome e número da instância de WhatsApp da empresa, horários de queda e volta. Nenhum dado de lead ou de conversa.
- Base legal: execução de contrato (art. 7º, V): manter o canal contratado funcionando e dar suporte.
- O e-mail vai só para o suporte interno do Veltzy, por Brevo (operador já usado nos convites).
- A tabela de quedas fica sob RLS por empresa. Retenção: registros encerrados há mais de 90 dias são apagados por cron.

## Critérios de sucesso

- Queda de Evolution ou WAHA aparece para o admin em até 1 minuto e some em até 1 minuto depois da volta.
- Gestor e vendedor nunca veem a faixa.
- Um e-mail por queda que durou 5 minutos ou mais, um por volta correspondente, sem duplicar.
- Falha no aviso nunca derruba o webhook do Hub.
