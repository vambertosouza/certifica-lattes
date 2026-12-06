# Ambiente Cloudflare de teste

Preparação em 05/12/2026. Worker: `certifica-lattes-teste`.

A configuração `worker/wrangler.staging.toml` usa IA simulada, desabilita o link de compra e provisiona KV novos, sem os IDs de USO/LICENCAS da produção. CofreDO é criado no namespace deste Worker. Não copiar segredos ou dados de compradores do Worker público.

No Cloudflare Workers Builds, selecionar o repositório `vambertosouza/certifica-lattes` e a branch `recuperacao-versao-paga-correcoes-20261205`.

- Nome do projeto: `certifica-lattes-teste`.
- Diretório raiz: `/`.
- Build: `npm ci && npm run build`.
- Deploy: `cd worker && npx wrangler deploy --config wrangler.staging.toml`.
- Previews de outras branches: desabilitados, para evitar compilar o código antigo por engano.

A criação inicial pelo painel pode começar na main. O deploy exige explicitamente wrangler.staging.toml, ausente na main antiga, e deve falhar antes de enviar código. Trocar a branch para a recuperada nas configurações do novo Worker e iniciar nova build. Nunca trocar o comando para usar wrangler.toml de produção como forma de resolver esse erro.

A configuração principal mantém VENDA=1 e não permite login sem código no teste remoto. Para testar a entrega real dos códigos, são necessários RESEND_API_KEY e EMAIL_REMETENTE verificado. Configurar também SAL_IP e tokens próprios ADMIN_TOKEN e KIWIFY_TOKEN neste Worker; não usar os segredos de produção. A configuração de e-mail ainda está pendente da conta/remetente do titular.

Esta configuração não é uma validação concluída. Registrar abaixo o commit e a implantação assim que o deploy terminar e o resultado de cada teste HTTP/da interface. A produção continua no Worker certifica-lattes.


## Estado da preparação

Em 05/12/2026 foi criado o Worker separado certifica-lattes-teste. A primeira build da main foi cancelada ainda na inicialização. A branch de build foi alterada e salva para recuperacao-versao-paga-correcoes-20261205, com comando de deploy que usa exclusivamente wrangler.staging.toml. O build do código corrigido e o provisionamento dos recursos ainda precisam concluir. A produção certifica-lattes não foi alterada.

O titular confirmou que ainda não configurou o Resend. Em produção foram observados EMAIL_REMETENTE vazio e ausência de RESEND_API_KEY e SAL_IP. Não implantar o login novo em produção antes da configuração e validação do envio de códigos.


## Primeira implantação de teste concluída

- Commit da build: `35c08044eddb643f690579842c5349d611c52eb2`.
- Build Cloudflare: `a967f744-f9ed-44a1-9eb5-34a50a8d06fc`.
- ID da versão implantada: `4a3d0906-0dd5-4e16-9ea6-586c8bfab490`.
- URL: https://certifica-lattes-teste.vambertoadm.workers.dev
- USO do teste: `8adc7b372e6446d888961fd152f0f5bf`.
- LICENCAS do teste: `f49b41f1246948c99f8611f2f9a50aa5`.
- Durable Object: `certifica-lattes-teste_CofreDO`, namespace `0024e5dd60c0429abceeffc7f8717c36`.

O log confirmou provisionamento de KV novos e deploy do Worker simulado. A interface abriu com três testes grátis, sem botão de compra real e com aviso de leitura simulada. A demonstração e a tela de conferência abriram. Uma solicitação de código para endereço fictício foi recusada com a mensagem de entrada temporariamente indisponível porque o envio ainda não está configurado. Não houve envio de documento pessoal ou consumo de créditos de produção.

A execução de pedidos HTTP pelo executor recebeu 403 nas URLs Workers.dev; essa rota de teste não foi utilizada. Não foram validados, nesta etapa, débitos pagos simultâneos, migração com dados reais, emissão/recebimento de código, sessão autenticada ou leitura de arquivo enviado no navegador. O ensaio de concorrência continua pendente de validação no ambiente remoto.

## Resend e DNS — ponto de retomada

O titular autorizou o uso do subdomínio acesso.certificaracademico.com.br, os três registros DNS abaixo, uma chave restrita ao envio por esse domínio e armazenamento no Worker de teste. A conta do Resend ficou acessível no navegador. O domínio foi cadastrado e está pending em https://resend.com/domains/2699b565-938a-4504-9980-6574dbe41566.

O domínio usa DNS do Registro.br. Foi habilitado o modo avançado para permitir os registros; a zona estava vazia. O Registro.br entrou em transição e bloqueou a inclusão com a mensagem "Domínio em transição. Por favor, aguarde alguns minutos e tente novamente." O painel também indicou aproximadamente duas horas para liberar delegação externa; não se trata de prazo confirmado para o Resend. Nenhum registro abaixo foi salvo até esta verificação.

| Tipo | Nome relativo a certificaracademico.com.br | Valor |
| --- | --- | --- |
| TXT | resend._domainkey.acesso | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDYIwzTmsJqDK1cdFsG7JrbcQCE7UwYoI/KO9OpyP9peUvpSLE5b1oMpAw2ZI104tI8GtGc6Z4hMw117WRqz3sNs+J1RKWDJ64eUsIgPo/NtoLweyv/bC3TtT5bdJthjDdKUa8gX7igDQER9ICFeQW90Y4R5SonFIU+RmB1opDq0wIDAQAB |
| CNAME | rsend.acesso | rsend-sae1.forge.rmta.net |
| CNAME | send.acesso | send.forge.rmta.net |

Os valores foram copiados da interface do Resend; o TXT é uma chave pública DKIM, não uma chave de API. Conferir novamente antes de aplicar se o domínio tiver sido recriado.

Ainda não foi criada chave do Resend: a lista de domínios para restringir a chave só mostrava All domains enquanto a verificação estava pendente. Não criar uma chave com escopo maior para contornar a espera. RESEND_API_KEY, EMAIL_REMETENTE e SAL_IP ainda não foram configurados neste Worker. O diálogo sem alterações do Cloudflare e o diálogo da chave foram cancelados.

Próximo passo: após o Registro.br liberar a edição, adicionar os três registros autorizados, verificar o domínio no Resend, criar uma chave Sending access restrita a acesso.certificaracademico.com.br, salvá-la como segredo RESEND_API_KEY do teste e configurar o remetente Certifica Lattes <login@acesso.certificaracademico.com.br>. Depois emitir e conferir códigos e executar testes de saldo/migração com dados fictícios. A produção continua intocada.
