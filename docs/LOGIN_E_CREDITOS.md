# Login, créditos e migração

Revisão em 05/12/2026, no ramo do PR 1. O arquivo login-e-creditos.patch fornecido pelo titular é a base desta alteração. Nada foi publicado no Cloudflare.

## Comportamento

- Produção exige o código enviado para o e-mail da compra. Sem RESEND_API_KEY e EMAIL_REMETENTE, o serviço retorna indisponibilidade; não volta automaticamente à entrada por e-mail. A opção ACESSO_SEM_CODIGO só é aceita no provedor simulado local.
- Limite de cinco emissões de código por e-mail em 24 h, além da espera de 60 s entre emissões e cinco tentativas de conferência por código. A resposta de solicitação é genérica para e-mails com ou sem compra. Isso não comprova ausência de canais de enumeração por tempo de resposta.
- Sessões antigas com prefixo sessao deixam de ser aceitas; novas usam sessao2. O token continua no navegador: esta alteração não migra a sessão para cookie HttpOnly.
- O Durable Object CofreDO serializa por comprador as alterações de saldo, webhook, códigos e operações administrativas. As reservas grátis são serializadas por hash do IP.
- Um estorno recebido antes da aprovação fica registrado para impedir crédito posterior do mesmo pedido. Reembolso e chargeback têm precedência sobre indicação paid no mesmo evento.
- O limite global de consumo continua no KV e não se torna estritamente atômico com esta mudança. Mantenha o limite de gastos da conta da Anthropic.

## Correção sobre teste grátis

A fonte paga recebida e o patch contam o teste pelo hash do IP com SAL_IP. Não usam cookie para essa cota. Mudar de rede pode gerar três novas leituras. O relatório anterior que atribuía a renovação à ausência de cookie não serve como evidência desse comportamento. Esta mudança não acrescenta limite por navegador ou por pessoa autenticada.

## Recursos preservados

Foram reintegrados da main: painel de indicadores do piloto, tempos e leitura original no JSON, identificação dos erros da Anthropic, limpeza de espaços da chave e uso do modelo reserva quando o principal não está disponível. Permanecem a venda, login, créditos e correções de CSV/PDF/cabeçalhos.

## Validação e limites

- O patch isolado passou nos 78 testes desta cópia.
- Com reintegração e verificações adicionais: 92 testes aprovados, incluindo 25 débitos para saldo de cinco, 15 reservas para limite três, recriação da instância do cofre conservando dados, código consumido sem reaparecer do KV e rejeição de sessões antigas.
- Esses novos testes exercitam a classe CofreDO com armazenamento emulado. Não equivalem a executar a migração ou a concorrência no Cloudflare.
- Tipos e build aprovados. O empacotamento do Worker com wrangler deploy --dry-run concluiu sem publicar; isso não valida migração no Cloudflare. O ensaio HTTP relatado pelo revisor externo não foi reproduzido aqui: wrangler dev --local encerrou ao tentar enumerar interfaces de rede (uv_interface_addresses). Nenhum teste usou saldos reais.

## Teste local e ambiente Cloudflare separado

`worker/wrangler.local.toml` contém somente valores fictícios e IDs de KV fictícios. Use `cd worker && npx wrangler dev --local --config wrangler.local.toml`. Não publique com esse arquivo. Ele habilita o provedor simulado e a entrada por e-mail apenas para os testes locais.

Antes do ambiente Cloudflare de teste, crie um Worker com outro nome, KV USO e LICENCAS novos, e seu próprio namespace de Durable Object. Adapte os bindings ao ambiente de teste; a configuração wrangler.toml principal aponta para recursos reais. Use segredo Kiwify de teste/eventos fictícios, conta de e-mail de teste e nenhum dado real de comprador. Não aplicar migrações diretamente em produção para experimentar.

Configure RESEND_API_KEY, EMAIL_REMETENTE com remetente verificado e SAL_IP. Confirme o recebimento, código errado, expiração, uso único, reenvio limitado, sessão antiga recusada, compra duplicada, estorno antecipado, saldo simultâneo e devolução em falha. Teste a interface e exportações no navegador. A validação e configuração do Resend ainda não foram feitas.

## Migração e reversão

O binding COFRE aponta para CofreDO e a migração v1 usa armazenamento SQLite. Até a primeira escrita de cada chave, o cofre lê o valor legado do KV LICENCAS; depois o Durable Object é a fonte daquela chave. Valores removidos ou expirados não devem reaparecer do KV. As sessões continuam no KV, com o prefixo novo.

Planeje uma pausa controlada de escritas e preserve um backup antes do corte. Não mantenha a versão antiga gravando em KV simultaneamente à nova versão gravando no cofre. Verifique dados legados recentes antes da primeira escrita, porque o KV é eventualmente consistente. Ainda é necessário ensaiar a migração em ambiente Cloudflare separado.

Depois que o cofre receber escritas, reimplantar a versão antiga não é uma reversão segura: ela voltaria aos saldos antigos do KV. A reversão precisa manter a leitura do cofre ou reconciliar/exportar os dados antes de voltar. Não há ferramenta de migração inversa incluída.

SHA-256 do patch original recebido: `04e94abb57a3ec6fea088e1d82182ca67fab4c92f95b4a5ec0d683a8936839e3`. A revisão no GitHub inclui ajustes adicionais descritos acima.
