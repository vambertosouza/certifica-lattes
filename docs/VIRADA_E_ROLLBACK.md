# Virada de 04/01/2027: checklist e volta

Estado em 17/12/2026. "Teste" é o Worker `certifica-lattes-teste`. Branch publicada no teste em 17/12; migração de saldo do KV e chave nova validadas no teste (ver abaixo).

## ⚠️ BLOQUEANTE para a virada

- [ ] `TURNSTILE_SECRET` no Worker de produção. Sem ele, leitura e login são recusados.
- [x] Chave Anthropic nova em **produção e teste**, válida até **17/12/2027** (17/12).
- [ ] Em 04/01: **reativar os builds** do `certifica-lattes` (desativados em 17/12) ou publicar manualmente.
      Antes de reativar, a `main` precisa conter a 3.0.
- [ ] O comando de deploy tem `--var MANUTENCAO:1`: **a 3.0 nasce em manutenção**. Retirar só depois de conferir.

## Checklist

| Item | Estado | O que falta |
|---|---|---|
| Saldos dos compradores preservados | Validado no teste com saldo vindo só do KV | Na virada, conferir a conta de conferência |
| Código de e-mail ponta a ponta | Entrada por código concluída no teste com esta branch (17/12) | Conferir o nome do remetente |
| Chaves Anthropic | Renovadas separadamente até 17/12/2027; antiga (Certifica Lattes) removida | Renovar antes de 17/12/2027 |
| Turnstile real | Widget de produção com os domínios cadastrados | Salvar `TURNSTILE_SECRET` em produção logo após publicar; testar leitura e cadastro (ação `interesse`) |
| Leitura real com a chave Anthropic debitando crédito | Validada no teste (ver abaixo) e, segundo o responsável, na produção | Repetir na conferência da virada |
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

## Migração KV → 3.0 e chave nova no teste (17/12, horário de Recife)

Conta fictícia `vambertoadm+kvteste@gmail.com`, com licença criada só no KV de teste (7 créditos, 0 usados).

| Evidência | Resultado | Fonte |
|---|---|---|
| Saldo antes da leitura | 7 | responsável, na tela do app |
| Leitura com IA (um PDF, `POST /api/ler` às 22:03:24) | `ok`, plano `pago`, 1 página, `claude-haiku-5-5`, 6193/2863 tokens, 12,2 s, sem repasse | Observability do Worker de teste |
| Versão que atendeu | `a68d0c20`, criada pela troca do segredo `ANTHROPIC_API_KEY` às 21:45 | log e lista de implantações |
| Saldo depois | 6, sem recarregar a aba | responsável |
| Registro no KV depois da leitura | continuou 7 / 0: o débito foi para o `CofreDO` | painel do KV |
| Registro no KV apagado | app continuou mostrando 6 créditos ao ser reaberto | painel do KV e app |

Limpeza: removida só a chave `lic:08cf7262cc9dfa06328b83cef3cbd1eddd68558dd474ae62e8210b85f0277457`.
Mantidas as outras duas licenças e a sessão de login `sessao3:2dabb6c4…` da conta fictícia (expira sozinha).
A cópia no `CofreDO` foi preservada. Nada foi alterado na produção.

Limites: o conteúdo do Durable Object não é lido direto no painel (a prova é o saldo no app); o plano gratuito
guarda os logs por pouco tempo. A primeira migração em um Worker sem `COFRE` foi ensaiada à parte (abaixo).

## Se a virada falhar

**Conferido no painel em 17/12:** a produção (código de 07/12, versão `f49b3a46`; a ativa, `cf5dd6f7`, só trocou a
chave Anthropic) só tem os KV `LICENCAS` e `USO`,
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
