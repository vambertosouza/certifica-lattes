# CertificaR Acadêmico 3.0

Cinco seções: Início, Certificados → Lattes, Diagnóstico do Lattes, Gerar currículo e Apoio.
A leitura de certificados, o diagnóstico e a geração de currículo são feitos no aparelho. A leitura com IA
é opcional e só envia o documento depois de confirmação. Chave Pix, patrocinadores e contadores ficam em
`app/src/config.ts`, vazios até o autor definir.

**Versão paga recuperada:** este ramo contém app, shared, worker e o módulo de licenças/créditos. Consulte [Controle de versões e publicação](docs/CONTROLE_DE_VERSOES.md) antes de editar ou publicar. A versão em produção deve ser identificada também pelo commit e pela implantação, não apenas pelo número 2.0.0-alpha.1.

Plataforma de apoio à interpretação e classificação de documentos acadêmicos para o Currículo Lattes.
Evolução do programa registrado no INPI sob o nº BR 51 2026 010520-0.

© 2026 Vamberto Oliveira de Souza. Todos os direitos reservados. Preenchimento manual gratuito; leitura por IA com teste e créditos pagos. É proibido copiar,
modificar ou redistribuir este código sem autorização do autor.

Versão: **3.0.0** · Base de regras: **2.0.0**

## Como o projeto está organizado

| Pasta | O que tem |
| --- | --- |
| `shared/` | Lógica comum: campos, base de regras versionada (`src/rules/regras-v2.0.0.json`), travas de proteção, instruções da IA, normalização da resposta, duplicidade, guia, CSV e JSON. Com testes. |
| `worker/` | Serviço no Cloudflare: serve o app e a rota `POST /api/ler`, com limite de uso, repasse Haiku → Sonnet e registro técnico sem dados pessoais. Com testes. |
| `app/` | Aplicação no navegador (Vite + TypeScript, PWA): telas, leitura de PDF, OCR (Tesseract.js, servido pelo próprio app), exportações. |
| `v1-baseline/` | Código da versão 1.0.0, como referência (SHA-256 `bfb5ae8a…2ad5d`). |
| `docs/` | Documento do projeto. |

## Comandos

```
npm install          # instala as dependências
npm test             # roda os 50 testes
npm run typecheck    # confere os tipos
npm run build        # gera o app em app/dist
```

Para testar no computador sem chave de API (leitura simulada):

```
cp worker/.dev.vars.example worker/.dev.vars
npm run build && cd worker && npx wrangler dev
# abra http://localhost:8787
```

## Publicar no Cloudflare (uma vez)

1. `cd worker && npx wrangler login` (abre o navegador para entrar na conta Cloudflare).
2. Crie o contador de uso: `npx wrangler kv namespace create USO` e cole o `id` no `wrangler.toml`, no bloco `[[kv_namespaces]]` (tire o `#` das linhas).
3. Guarde os segredos (cada comando pede o valor):
   - `npx wrangler secret put ANTHROPIC_API_KEY` (chave criada em console.anthropic.com)
   - `npx wrangler secret put SAL_IP` (qualquer texto longo e aleatório)
4. `cd .. && npm run build && cd worker && npx wrangler deploy`.
5. Na conta da Anthropic, defina o teto mensal de gasto (proposta inicial: US$ 10).

Opcional: proteção contra robôs com Cloudflare Turnstile. Crie o widget no painel, guarde a chave secreta
com `npx wrangler secret put TURNSTILE_SECRET` e gere o app com `VITE_TURNSTILE_SITEKEY=<chave do site> npm run build`.

## Configurações do serviço (`worker/wrangler.toml`)

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `MODELO_PADRAO` | `claude-haiku-5-5` | Modelo da primeira leitura |
| `MODELO_REPASSE` | `claude-sonnet-5-5` | Modelo usado quando a confiança vem baixa |
| `LIMITE_DIARIO` | `20` | Leituras por pessoa por dia |
| `LIMITE_GLOBAL_DIARIO` | `500` | Leituras no total por dia |
| `PROVEDOR` | `anthropic` | `simulado` liga a leitura de teste, sem IA |

## Privacidade

- Os arquivos ficam no navegador. O serviço recebe páginas e texto só durante a leitura e não os grava.
- O registro técnico guarda data, modelo, tokens, tempo, número de páginas e versão das regras. Não guarda nome, texto nem IP.
- O limite de uso identifica a pessoa por um hash do IP com sal secreto; o IP não é gravado.
- O OCR roda no aparelho do usuário.


## Cópia recuperada da versão paga — 05/12/2026

As pastas app, shared e worker foram recuperadas dos arquivos fornecidos pelo titular. Identificam a versão 2.0.0-alpha.1 e contêm login, créditos e webhook da Kiwify. Os arquivos de configuração da raiz foram reaproveitados do pacote alpha.1 anterior e o lockfile foi reconciliado pelo npm. Esta recuperação não comprova identidade byte a byte com todos os arquivos em produção.

Os comandos de desenvolvimento e validação acima continuam válidos. O código de referência v1-baseline, o manifesto de registro e a documentação histórica não foram regenerados; não representam o hash desta recuperação.

A venda exige VENDA=1, os bindings USO e LICENCAS, LINK_COMPRA e o segredo KIWIFY_TOKEN. CREDITOS_PADRAO e KIWIFY_PRODUTOS configuram os pacotes. Na fonte recuperada, o código de acesso por e-mail dependia de RESEND_API_KEY e EMAIL_REMETENTE; sem ambos, ela permitia entrada só pelo e-mail da compra. Esse era o comportamento da fonte recuperada; a revisão de login abaixo passa a exigir código em produção.

Correções incluídas: neutralização de fórmulas no CSV; jsPDF 4.2.1 e AutoTable 5.0.9; cabeçalhos para os arquivos estáticos, com CSP em modo somente relatório. As respostas de API geradas pelo Worker não recebem cabeçalhos pelo arquivo app/public/_headers.

Validação local: conferência de tipos aprovada; 73 testes aprovados; build de produção concluído; geração de PDF com dois exemplos e extração de texto aprovadas; auditoria npm das dependências de produção sem alertas em 05/12/2026. A exportação no navegador, o OCR, o Turnstile e os cabeçalhos em produção ainda precisam de verificação em ambiente de teste.

As primeiras correções de exportação não tratavam concorrência ou login; a revisão abaixo acrescenta essas proteções. A política de testes gratuitos não foi alterada. Não foi publicada no Cloudflare. Antes de integrar à main, confira o deploy automático e valide a versão paga em ambiente separado.

## Login com código e débito atômico (aplicar antes de publicar)

1. Configure o envio de e-mail **antes** do deploy: segredo `RESEND_API_KEY` e variável `EMAIL_REMETENTE` (domínio verificado no Resend). Sem os dois, ninguém entra na conta. `ACESSO_SEM_CODIGO=1` só funciona com `PROVEDOR=simulado` para testes locais; é ignorado no provedor de produção.
2. Confirme que o segredo `SAL_IP` existe.
3. As sessões antigas deixam de valer: cada comprador precisa entrar de novo.
4. O `wrangler.toml` cria o Durable Object `CofreDO` (binding `COFRE`). Os saldos são lidos do KV `LICENCAS` até a primeira escrita; depois vale o Durable Object. Voltar à versão anterior faria o app ler saldos antigos do KV.
5. Nesta seção, o que se diz acima sobre concorrência e autenticação só por e-mail fica substituído.


Os recursos da main (indicadores do piloto, rastreabilidade, mensagens de erro da Anthropic e repasse por indisponibilidade do modelo) foram reintegrados. Veja [Login, créditos e migração](docs/LOGIN_E_CREDITOS.md) para resultados, limites da validação e preparação do ambiente de teste. O teste grátis é contado pelo hash do IP, sem cookie; uma mudança de rede pode gerar nova cota. Nenhuma publicação foi feita.
