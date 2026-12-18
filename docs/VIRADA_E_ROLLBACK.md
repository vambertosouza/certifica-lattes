# Virada de 04/01/2027: checklist e volta

Estado em 17/12/2026. "Teste" é o Worker `certifica-lattes-teste`. Branch publicada no teste em 17/12; saldo de 6 créditos preservado após a publicação.

## ⚠️ BLOQUEANTE para a virada

- [ ] `TURNSTILE_SECRET` no Worker de produção. Sem ele, leitura e login são recusados.
- [ ] Chave Anthropic nova em **produção e teste**, antes de **19/12**.
- [ ] Em 04/01: **reativar os builds** do `certifica-lattes` (desativados em 17/12) ou publicar manualmente.
      Antes de reativar, a `main` precisa conter a 3.0.
- [ ] O comando de deploy tem `--var MANUTENCAO:1`: **a 3.0 nasce em manutenção**. Retirar só depois de conferir.

## Checklist

| Item | Estado | O que falta |
|---|---|---|
| Saldos dos compradores preservados | Só conferido no código (o cofre lê o KV antigo) | Validar no teste com um saldo vindo do KV; na virada, conferir a conta de conferência |
| Código de e-mail ponta a ponta | Funcionou no teste em build anterior | Repetir com esta branch e conferir o nome do remetente |
| Chave Anthropic de produção | Expira em 19/12 (aviso da Anthropic); a validade não pode ser alterada | Criar chave nova e trocar o segredo antes disso, mesmo antes da virada |
| Turnstile real | Widget de produção com os domínios cadastrados | Salvar `TURNSTILE_SECRET` em produção logo após publicar; testar leitura e cadastro (ação `interesse`) |
| Leitura real com a chave Anthropic debitando crédito | Funcionou no teste em build anterior | Repetir com esta branch; conferir a chave do Worker de produção |
| Aba de rede: o que sai do aparelho por fluxo | Não feito no teste | Registrar: leitura local, leitura com IA, login, cadastro de eventos |
| Aviso onde a IA recebe dados | Existe: confirmação antes de cada envio | Nada |
| Textos do modelo pago | Busca no código: só "3 leituras grátis" com créditos | Conferir a página de venda na Kiwify |
| Contadores | Ocultos (`CONTADORES = null`) | Nada |
| Patrocinadores | Nenhum fictício; a aba Apoio mostra espaços vazios | Decidir se os espaços vazios ficam |
| Eventos desligados em produção | `INTERESSE`, `AGENDA` e `INFORMATIVO` em "0"; testado localmente | Conferir que a aba não aparece |
| Política de privacidade do cadastro | Rascunho, marcado como tal no app | Revisão sua (e jurídica, se quiser) antes de ligar |

## Ligar a etapa 1 depois

1. Mudar `INTERESSE = "1"` em `worker/wrangler.toml` e publicar.
2. `AGENDA` e `INFORMATIVO` continuam em "0" até haver curadoria e base.

Curadoria e medição são por API, com `Authorization: Bearer <ADMIN_TOKEN>` (ainda não há tela):
`GET /api/admin/interesse`, `GET|POST /api/admin/eventos`, `POST /api/admin/informativo` (sem `"enviar": true` só simula).

## Ensaio do plano B no teste (17/12)

Com `--var MANUTENCAO:1`: `/api/saude` mostrou manutenção e leitura desligada; saldo, leitura, código de acesso,
eventos e métrica responderam 503. Republicado sem a variável: leitura ativa e saldo de 6 créditos, como antes.
Não ensaiado: a primeira migração em um Worker sem `COFRE`, com saldos vindos só do KV.

## Se a virada falhar

**Conferido no painel em 17/12:** a produção (versão `f49b3a46`, de 07/12) só tem os KV `LICENCAS` e `USO`,
sem `COFRE`. O Cloudflare não permite `rollback` através da primeira migração de Durable Object:
**depois da virada não há volta pelo botão**.

### O que acontece no primeiro deploy

- São criados a classe/namespace `CofreDO` (migração `v1`) e os bindings novos. O KV não é alterado nem copiado.
- Cada saldo é lido do KV na primeira consulta; na primeira escrita passa a valer a cópia no `CofreDO`.
  Daí em diante o KV fica desatualizado.
- Se o deploy falhar, a versão anterior continua ativa.
- Riscos: `TURNSTILE_SECRET` ainda não existe em produção (leitura e login seriam recusados); escrita recente no KV
  pode demorar a propagar; a manutenção também recusa o webhook da Kiwify, então conferir as vendas do período.

### Caminho de volta

1. `MANUTENCAO = "1"`: interrompe tudo em `/api/` (menos a saúde) sem apagar dados.
2. Problema no app novo: corrigir e publicar de novo sobre a 3.0.
3. Voltar à tela antiga: publicar `seguranca/login-erros-limites-20261207`, que declara o `CofreDO`.
   Os links de saída do cadastro de eventos deixam de funcionar nessa versão.
4. **Não** publicar versão sem `CofreDO`: ela mostraria os saldos antigos do KV.
5. Nunca criar migração que apague a classe `CofreDO`.

### Ensaio local (workerd, 17/12; não é o Cloudflare real)

| Passo | Código | Saldo |
|---|---|---|
| 1. Compra de 50 sem DO | `previa-de-links-sobre-producao-20261207` | 50 no KV |
| 2. Primeira leitura com DO, +1 | esta branch | 51 |
| 3. Volta com DO, +1 | `seguranca/login-erros-limites-20261207` | 52 |
| 4. Sem DO de novo, +1 | código do passo 1 | 51 (perdeu o que estava no DO) |

### Ensaio no Cloudflare (17/12, Worker descartável, já apagado)

| Passo | Bindings / código | Resultado |
|---|---|---|
| 1. Compra de 50 | pago anterior, só KV | 50 gravados no KV |
| 2. Publicar a 3.0 (primeira migração `v1`) | `COFRE` criado, mesmo KV | leu 50, +1 = **51**; KV continuou com 50 |
| 3. Publicar `seguranca/login-erros-limites-20261207` | mesmo `CofreDO` | leu 51, +1 = **52** |

Não coberto: Turnstile, login por e-mail, leitura com IA, domínio próprio e tráfego real.
As publicações do ensaio e a exclusão não tocaram a produção nem o Worker de teste.

## Builds do projeto de produção

**Desativados em 17/12.** Reativar em 04/01 (ver itens bloqueantes).

- Ramificação de produção: `main` (versão 2.0.0, **sem venda**). Comando: `cd worker && npx wrangler deploy --var MANUTENCAO:1`.
  **Qualquer push na `main` publicaria a versão grátis sobre a paga** (a 2.0.0 ignora `MANUTENCAO`).
- Branches fora da `main` rodam `npx wrangler preview`, que falha por não haver bloco `previews` na configuração.
- Na virada, o `--var MANUTENCAO:1` faz a 3.0 subir em manutenção; retirar para abrir.

Referência: <https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/>
