# Virada de 04/01/2027: checklist e volta

Atualizado em 24/12/2026; os ensaios abaixo são de 17/12. "Teste" é o Worker `certifica-lattes-teste`. Branch publicada no teste em 17/12; migração de saldo do KV e chave nova validadas no teste (ver abaixo).

## ⚠️ BLOQUEANTE para a virada

- [x] `TURNSTILE_SECRET` no Worker de produção (23/12). Não apagar: sem ele, a leitura e o cadastro de eventos são recusados (o login não depende dele).
- [ ] Gerar o app com `VITE_TURNSTILE_SITEKEY` do widget "Certifica Lattes - producao". Sem ela, a leitura é recusada.
- [ ] Incluir a correção do Turnstile (PR #11) na versão que vai ao ar.
- [x] Chave Anthropic nova em **produção e teste**, válida até **17/12/2027** (17/12).
- [ ] Em 04/01: **reativar os builds** do `certifica-lattes` (desativados para a `main`) ou publicar manualmente.
      Antes de publicar pela `main`, ela precisa conter a 3.0.
- [ ] O comando de deploy tem `--var MANUTENCAO:1`: **a 3.0 nasce em manutenção**. Retirar só depois de conferir.

## Checklist

| Item | Estado | O que falta |
|---|---|---|
| Saldos dos compradores preservados | Validado no teste com saldo vindo só do KV | Na virada, conferir a conta de conferência |
| Código de e-mail ponta a ponta | Entrada por código concluída no teste com esta branch (17/12) | Conferir o nome do remetente |
| Chaves Anthropic | Renovadas separadamente até 17/12/2027; antiga (Certifica Lattes) removida | Renovar antes de 17/12/2027 |
| Turnstile real | Widget de produção com os domínios cadastrados; chave secreta salva; leitura testada em produção (23/12) e na 3.0, no Worker de teste (24/12) | Testar no Worker de teste o cadastro (ação `interesse`) |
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

**Conferido em 24/12:** a produção já usa o `CofreDO`. A migração `v1` entrou na publicação de 20/12 (`304350b2`),
e a 3.0 declara essa mesma migração. Publicar a 3.0, portanto, **não é mais a primeira migração**.

| Publicação | Versão | O que é |
|---|---|---|
| 07/12 e 17/12 | `f49b3a46`, `cf5dd6f7` | Código antigo, só KV, **sem** `COFRE`. Não voltar para cá |
| 20/12 | `304350b2` | Primeira com `COFRE`. Leitura com IA falhava: faltavam as chaves do Turnstile |
| 23/12 | `9805c92b` | Commit `baa8922`: leitura corrigida e testada pelo responsável |
| 24/12 | `44748d74` | **No ar.** Branch `rodape/simbolo-sem-nome`, commit `b049bd7`: a anterior mais a correção da situação de "Nome do evento" no guia |

### O que acontece ao publicar a 3.0

- O `CofreDO` e os KV continuam os mesmos, com os saldos atuais. O KV não é alterado.
- Um saldo que ainda não foi movimentado desde 20/12 continua sendo lido do KV; na primeira escrita passa a valer a
  cópia no `CofreDO`. Daí em diante o KV fica desatualizado.
- Se o deploy falhar, a versão anterior continua ativa.
- Riscos: gerar o app sem `VITE_TURNSTILE_SITEKEY` faz as leituras serem recusadas; a manutenção também recusa o
  webhook da Kiwify, então conferir as vendas do período.

### Caminho de volta

1. `MANUTENCAO = "1"`: interrompe tudo em `/api/` (menos a saúde) sem apagar dados.
2. Problema no app novo: corrigir e publicar de novo sobre a 3.0.
3. Voltar ao Certifica Lattes: publicar de novo a versão que está no ar hoje, do branch `rodape/simbolo-sem-nome`
   (commit `b049bd7`), que declara o `CofreDO` e tem a leitura corrigida. Em um clone limpo desse branch:

   ```bash
   npm ci && VITE_TURNSTILE_SITEKEY=0x4AAAAAAGj4zGaSftvzSufi npm run build && npm run deploy -w worker
   ```

   Alternativa mais rápida, **não ensaiada**: na pasta `worker`, `npx wrangler rollback 44748d74-7256-420f-9259-c0d762558ced`.
   Não há migração nova entre essa versão e a 3.0, então o impedimento de 17/12 não deve se aplicar. O Cloudflare pode apagar versões com mais de 30 dias.
   Depois de voltar, conferir `/api/saude`, uma leitura e o saldo da conta de conferência.
   Não usar mais `seguranca/login-erros-limites-20261207`: não tem a correção da leitura.
   Os links de saída do cadastro de eventos deixam de funcionar nessa versão.
4. **Não** publicar versão sem `CofreDO` (as anteriores a 20/12): ela mostraria os saldos antigos do KV.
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

Os ensaios usaram `seguranca/login-erros-limites-20261207` na volta; a volta para `rodape/simbolo-sem-nome` não foi ensaiada.
Não coberto: Turnstile, login por e-mail, leitura com IA, domínio próprio e tráfego real.
As publicações do ensaio e a exclusão não tocaram a produção nem o Worker de teste.

## Builds do projeto de produção

**Desativados para a `main`** (conferido no painel em 24/12: Configurações > Build > "Desativar builds" ligada; o repositório
continua conectado). Envios para a `main` não iniciam builds. Reativar em 04/01 só se for publicar por ela.
A opção não alcança as outras branches: cada envio nelas ainda dispara um build, que falha sem mudar a produção.
Também não bloqueia publicações manuais pelo Wrangler.

- Ramificação de produção: `main` (versão 2.0.0, **sem venda**). Comando: `cd worker && npx wrangler deploy --var MANUTENCAO:1`.
  **Qualquer push na `main` publicaria a versão grátis sobre a paga** (a 2.0.0 ignora `MANUTENCAO`).
- Branches fora da `main` rodam `npx wrangler preview`, que falha por não haver bloco `previews` na configuração.
- Na virada, o `--var MANUTENCAO:1` faz a 3.0 subir em manutenção; retirar para abrir.
- Publicando manualmente, `npm run deploy -w worker` **não** entra em manutenção. Para isso, usar `cd worker && npx wrangler deploy --var MANUTENCAO:1`
  e, depois de conferir, publicar de novo sem a variável.

Referência: <https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/>
