# Revisão de segurança — 07/12/2026

Base: `a68819d396cf4271f3f4f4c125ea782b37ed5464`, branch recuperada da versão paga. A main antiga não contém o fluxo comercial.

## Alterações desta revisão

- Erros da Anthropic passam a responder uma mensagem genérica e UUID de ocorrência. A resposta não inclui `detalhe` nem códigos que revelem saldo, credencial ou modelo indisponível. Logs contêm apenas classificação interna, status HTTP e metadados conhecidos; mensagens arbitrárias do provedor e do documento não são registradas.
- A cota diária passa por um CofreDO por dia, inclusive para compradores. O débito da licença é devolvido se o teto global recusar o pedido. O teto conta tentativas aceitas, mesmo quando a IA falha. Isto complementa o teto monetário da Anthropic, não o substitui.
- Bindings de Rate Limiting: 10 pedidos/minuto para leitura e 5/minuto para cada rota de entrada e código. Contas usam chave estável entre sessões; anônimos usam IP pseudonimizado. Produção e teste usam namespaces diferentes. Esses bindings são aproximados por localidade; a cota financeira diária usa serialização em Durable Object.
- Turnstile verifica `success`, hostname e action `ler` no servidor. Produção e teste remoto exigem segredo e binding de rate limit; ausência de configuração bloqueia a leitura. O frontend envia a action `ler`.
- Cabeçalhos de proteção, incluindo CSP efetiva, são aplicados pelo Worker a HTML, recursos e respostas de API. `run_worker_first = true` impede que assets contornem esse wrapper. `_headers` mantém a proteção estática equivalente. Workers OCR/PDF, blobs e WebAssembly são permitidos; scripts inline e eval JavaScript continuam bloqueados. Frontend e API usam a mesma origem nesta configuração.
- Leitura de corpos em fluxo limita bytes antes de alocar o pedido inteiro, inclusive sem Content-Length.
- Códigos passam a expirar em 5 minutos, com prazo absoluto que tentativas erradas não renovam. O limite de 5 tentativas e 5 emissões diárias por comprador é preservado.
- Sessões passam a durar 7 dias e usam o prefixo `sessao3:`: sessões anteriores exigirão novo login. Tokens continuam em localStorage nesta etapa; a migração para cookie HttpOnly/CSRF fica para uma revisão própria.
- `/api/saude` inclui um identificador de build fornecido explicitamente ou o ID da versão Cloudflare quando o binding de metadados estiver disponível.

## Configurações já aplicadas no painel

- Anthropic: proprietário autorizou US$ 20/mês. Limite salvo e confirmado no workspace Default, único workspace listado. O limite da organização permanece separado; outras utilizações fora desse workspace não estão cobertas por este registro. Não foram alteradas recargas ou notificações. Não foi induzido gasto para testar bloqueio.
- Turnstile: widget gerenciado `Certifica Lattes - teste`, restrito a `certifica-lattes-teste.vambertoadm.workers.dev`, sem pré-liberação.
- Segredo `TURNSTILE_SECRET` salvo no Worker `certifica-lattes-teste`; chave pública `VITE_TURNSTILE_SITEKEY` salva nas variáveis de build desse Worker. Nenhuma chave secreta foi escrita no repositório.

## Validação

Foram aprovados 108 testes, checagem TypeScript e build do app, além do empacotamento dry-run do Worker de teste na revisão inicial. Os testes incluem concorrência de leituras pagas contra teto global, restituição dos débitos recusados, mensagens e logs sem conteúdo privado, expiração absoluta do código, sessões legadas, rate limit antes da leitura do corpo e validação Turnstile com hostname/action incorretos. Reexecutar após qualquer alteração posterior.

Limites: os testes de armazenamento usam emulação. O `wrangler dev` falhou ao enumerar interfaces de rede (`uv_interface_addresses`), de modo que não se trata de validação completa em workerd. A CLI de publicação não está autenticada; o deploy remoto deve ocorrer pelo Workers Builds já conectado ao GitHub.

## Publicação de teste e critérios para produção

1. Salvar a revisão em uma branch própria e abrir PR contra a branch recuperada; manter o PR da recuperação para main como rascunho até concluir a migração.
2. No Worker de teste, usar essa branch e manter deploy exclusivamente com `wrangler.staging.toml`. Não alterar os recursos nem os IDs do Worker público.
3. Depois do build, confirmar versão/commit implantados, cabeçalhos e `/api/saude` com `turnstile: true` e `ativacao: codigo`.
4. Testar login real por código com conta de teste autorizada, expiração e uso único. Dados de compradores não devem ser copiados para teste.
5. Testar um documento fictício no navegador: PDF, OCR e exportações, sem violação da CSP. Não automatizar solução de CAPTCHA; se houver desafio interativo, o titular deve concluí-lo.
6. Validar concorrência com provedor simulado e verificar créditos e limite global. Fazer testes de rate limit sem esgotar cotas de produção.
7. Antes da produção, configurar e verificar Resend/remetente, SAL_IP, Turnstile e sitekey próprios de produção. O remetente principal está vazio no arquivo atual; não publicar assim. O teto monetário já foi configurado, mas confirmar que a chave usada pertence ao workspace protegido.
8. Planejar corte controlado de escritas ao migrar do KV para CofreDO. Depois da migração, reverter para a versão antiga que só lê KV pode recuperar saldos desatualizados. A reversão deve preservar o cofre ou reconciliar os dados; não existe migração inversa automática neste patch.

Produção: nenhuma implantação desta revisão foi realizada no momento deste registro. O widget e a configuração de teste, isoladamente, não comprovam a validação completa do fluxo.


## Preparação da publicação remota

PR de segurança: https://github.com/vambertosouza/certifica-lattes/pull/3. Código validado no commit `19488f81aca6ce806c937267410d46ee20cbe0ff`.

A branch do Workers Builds de `certifica-lattes-teste` foi alterada para `seguranca/login-erros-limites-20261207`, mantendo o deploy com `wrangler.staging.toml` e os recursos próprios do teste. A variável pública de build e o segredo Turnstile foram salvos. Este registro aciona o build dessa branch; sua conclusão e o teste funcional devem ser conferidos antes de considerar a revisão implantada. O Worker público não foi alterado.
