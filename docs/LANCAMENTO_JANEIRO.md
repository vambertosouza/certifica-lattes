# Lançamento do CertificaR Acadêmico (segunda-feira, 04/01/2027)

O CertificaR Acadêmico substitui o Certifica Lattes. Nada vai para produção antes da janela de lançamento.

## Manter como está
- Nomes internos: Workers `certifica-lattes` e `certifica-lattes-teste`, KV, Durable Object e o formato `certifica-lattes-analises` do JSON exportado. Renomear pode separar o app dos créditos, segredos e arquivos já existentes.
- A menção "Evolução do Certifica Lattes" e o registro INPI no rodapé.

## Antes da data
- [ ] Até 23/12: atualizar o Worker de teste com esta branch e conferir o e-mail com o nome novo.
- [ ] Até 30/12: concluir os itens abaixo e revisar o PR #7.
- [ ] Não enviar nada para a `main`: ela não tem o sistema de venda e o build automático poderia substituir a versão paga.
- [ ] Atualizar na Kiwify o nome do produto e os textos da página de venda.
- [ ] Desativar o webhook de teste na Kiwify.
- [ ] Separar uma conta de produção com créditos para a conferência.

Checklist completo e plano de volta: [VIRADA_E_ROLLBACK.md](VIRADA_E_ROLLBACK.md).

## No dia
1. Entrar em manutenção e anotar o saldo da conta de conferência.
2. Gerar o app com `VITE_TURNSTILE_SITEKEY` e publicar no Worker `certifica-lattes` com `worker/wrangler.toml`.
3. Conferir em `/api/saude` que aparece `"turnstile":true`. O segredo `TURNSTILE_SECRET` já está salvo em produção desde 23/12.
4. Entrar por código, fazer uma leitura e conferir que o saldo caiu exatamente 1.
5. Conferir o e-mail do código: entrega e nome do remetente.

## Atenção
- Compradores precisarão entrar de novo por código.
- Os créditos movimentados desde 20/12 estão no `CofreDO`. Voltar a uma versão anterior a essa data mostraria saldos desatualizados.
- Se for preciso voltar, usar o branch `rodape/simbolo-sem-nome` (a versão no ar em 24/12), como descrito em [VIRADA_E_ROLLBACK.md](VIRADA_E_ROLLBACK.md).
