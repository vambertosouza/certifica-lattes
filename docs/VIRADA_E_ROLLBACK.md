# Virada de 04/01/2027: checklist e volta

Estado em 17/12/2026. "Teste" é o Worker `certifica-lattes-teste`. Branch publicada no teste em 17/12; saldo de 6 créditos preservado após a publicação.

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
sem `COFRE`. A 3.0 traz a primeira migração de Durable Object, e o Cloudflare não permite `rollback`
através dela. **Depois da virada não há volta pelo botão**; resta o plano abaixo, que precisa ser ensaiado no teste.

1. Publicar com `MANUTENCAO = "1"`: interrompe leituras, login e cadastros sem apagar nada.
2. Problema só nos eventos: `INTERESSE`, `AGENDA` e `INFORMATIVO` em "0" e publicar. Saída e exclusão continuam funcionando.
3. Problema no app novo: corrigir e publicar de novo, mantendo o `CofreDO`.
4. Voltar ao app antigo só com um pacote que continue declarando o `CofreDO` e leia os saldos dele.
   **Esse pacote ainda não existe.** Publicar o código antigo como está mostraria saldos desatualizados.
5. Nunca criar migração que apague a classe `CofreDO`: saldos e cadastros de interesse ficam nela.

Referência: <https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/>
