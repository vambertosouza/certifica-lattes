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
