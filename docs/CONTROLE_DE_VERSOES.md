# Controle de versões do Certifica Lattes

Atualizado em 05/12/2026 (America/Fortaleza).

## Onde está o código atual para continuar o trabalho

Repositório privado: https://github.com/vambertosouza/certifica-lattes

Ramo de trabalho recuperado: `recuperacao-versao-paga-correcoes-20261205`.

Revisão aberta: https://github.com/vambertosouza/certifica-lattes/pull/1

Este ramo é a referência para continuar a correção da versão paga enquanto o PR não for integrado. Contém `app/`, `shared/`, `worker/`, `worker/src/licencas.ts`, testes de venda, arquivos de configuração e lockfile. Depois da integração aprovada, a referência volta a ser main. Atualize este documento nessa ocasião.

## O que cada versão representa

| Referência | Identificação | Situação |
| --- | --- | --- |
| Código antigo na main na data da recuperação | commit `5f91838672c7bcb32452dcdf476e55d56c7b8958` | Sem venda, login ou créditos; não usar como fonte da versão paga |
| Fonte paga recuperada e primeiras correções | commit `5697d8f4a55ca8bf15981b913677d54ea5a6a1af` | Recuperação salva no GitHub; revisões posteriores estão no mesmo ramo |
| Cloudflare observado em 05/12/2026 | Worker `certifica-lattes`, implantação `b2f8d457`, versão informada `2.0.0-alpha.1` | Publicação ativa observada; código inclui licenças, créditos, sessões e webhook Kiwify |

O identificador curto da implantação foi observado no painel. O commit da fonte paga em produção não foi identificado. Os pacotes recuperados são compatíveis com a estrutura encontrada, mas a equivalência integral com produção não foi comprovada. As correções desta recuperação ainda não foram implantadas. Um mesmo número de versão já foi usado para pacotes diferentes; sempre registre também o SHA completo do commit.

## Como continuar e publicar

1. Abra o ramo recuperado acima; não comece de um ZIP antigo. Faça as alterações numa branch criada a partir dele (ou da main depois da integração).
2. Execute `npm ci`, `npm run verify:version`, `npm run typecheck`, `npm test` e `npm run build`.
3. Faça commit e push de todas as alterações antes de publicar. Registre o resultado de `git rev-parse HEAD` no PR.
4. Valide a versão paga em um Worker de teste, com bindings e segredos próprios. A configuração recebida aponta para produção: não a use sem adaptar nome, recursos e credenciais ao ambiente de teste.
5. Para publicar em produção, confira qual branch aciona o build automático e qual commit será enviado. No painel atual há ligação com o GitHub e histórico de deploys manuais; o comportamento automático precisa ser conferido antes da integração.
6. Depois do deploy validado, registre aqui a data, SHA completo do commit, ID completo da implantação no Cloudflare, resultado dos testes e versão anterior para reversão. Se houver edição emergencial no painel, copie a alteração de volta ao GitHub imediatamente.

O build da raiz executa uma conferência da versão e da presença do módulo de venda. `npm run deploy -w worker` faz a mesma conferência antes do deploy. Chamadas diretas a `wrangler deploy`, builds executados dentro de app ou edições no painel podem contornar essa conferência; siga os comandos da raiz e o registro acima.

## Dados e segredos

O GitHub guarda o código das licenças, não uma cópia das licenças de compradores. Os saldos, pedidos e sessões existentes permanecem no KV `LICENCAS` da publicação atual; o contador está em `USO`. Esta recuperação não exportou ou alterou esses dados. A revisão de créditos adiciona o binding `COFRE`: após implantada, as licenças passam a ser gravadas no Durable Object. Consulte LOGIN_E_CREDITOS.md antes de migrar ou reverter.

Chaves Anthropic, Kiwify, Resend, token administrativo e sal de IP permanecem nos segredos do Cloudflare. Não colocar `.dev.vars`, `.env`, estado `.wrangler`, tokens ou dados de compradores no Git. Esta cópia exclui configurações e estado locais recebidos no ZIP. O arquivo `.dev.vars.example` contém apenas exemplo de configuração.

## Arquivos recebidos

Os hashes abaixo identificam os anexos originais; não são os hashes da revisão corrigida. Os arquivos de configuração da raiz vieram do ZIP alpha.1 anterior e o lockfile foi reconciliado pelo npm.

| Arquivo original | SHA-256 |
| --- | --- |
| `app.zip` | `611f751e29699d29194efc700fe9f44ae11152e780a1c352a61fe801251330b4` |
| `shared.zip` | `c18e6518a4893545c75dce0853c13dd2b27a41b979857b917bd3a53fafa3ed6a` |
| `worker.zip` | `2b76a14ef3442e98aa5539c250e1a7553c180f63de71bc9143306b2333567bc9` |
| `licencas.ts` | `c161dea53f90d40e4cc5953ae9f089b5587f5cfc3d692bd96919909e857903d1` |

O manifesto de registro antigo e a documentação de INPI mantidos no repositório são históricos. Não renomear ou recalcular o pacote de registro original como se fosse esta revisão.

## Revisão de login e créditos

O patch recebido `login-e-creditos.patch` foi aplicado e revisado no mesmo ramo. O login por código é obrigatório no provedor de produção e o cofre serializa as operações de saldo e teste por chave. Foram reintegrados os recursos da main que a recuperação inicial havia deixado de fora. O teste grátis usa hash do IP, sem cookie; trocar de rede pode gerar nova cota. Consulte [Login, créditos e migração](LOGIN_E_CREDITOS.md).

Validação desta revisão: 92 testes aprovados, tipos conferidos e build aprovado. O servidor local do Wrangler não iniciou neste ambiente; não foi possível repetir o ensaio HTTP fornecido no relatório externo. Os testes adicionais da classe CofreDO usam armazenamento emulado, não workerd.

Antes de publicar, configurar e testar Resend, validar migração e concorrência num ambiente Cloudflare separado, revisar textos comerciais e de privacidade e validar exportações/OCR/Turnstile no navegador. O PR permanece rascunho e nenhuma publicação foi realizada.

## Ambiente separado

A preparação do Worker certifica-lattes-teste está descrita em [Ambiente de teste](AMBIENTE_DE_TESTE.md), usando configuração própria sem IDs de KV de produção. A preparação não significa que os testes no Cloudflare foram concluídos.

O ambiente simulado foi implantado e aberto no navegador. O domínio Resend está pending; a inclusão dos registros está bloqueada pela transição do Registro.br. Os IDs da primeira implantação e o ponto de retomada estão em AMBIENTE_DE_TESTE.md. Não confundir esta publicação de teste com atualização de produção.

## 2.0.0-alpha.1-previa1: só a pré-visualização de links (07/12/2026)

Branch `previa-de-links-sobre-producao-20261207`, a partir do commit `cbb0b50`, que ainda não tem login por código obrigatório nem o cofre (`COFRE`), como a publicação observada na Cloudflare (bindings: KV `LICENCAS` e `USO`). Única mudança funcional: tags Open Graph/Twitter Card em `app/index.html` e `app/public/og-image.png`. A equivalência integral com produção não foi comprovada.

## 3.0.0 com a revisão de login (16/12/2026)

Branch `certificar-3.0-paga-seguranca`: a 3.0 (PR #5) somada à revisão do PR #3. Nada foi publicado. Antes de publicar, seguir o corte em manutenção descrito em [Segurança](SEGURANCA_20261207.md).
