# CertificaR Acadêmico 3.0

Cinco seções: Início, Certificados → Lattes, Diagnóstico do Lattes, Gerar currículo e Apoio.
A leitura de certificados, o diagnóstico e a geração de currículo são feitos no aparelho. A leitura com IA
é opcional e só envia o documento depois de confirmação. Chave Pix, patrocinadores e contadores ficam em
`app/src/config.ts`, vazios até o autor definir.

Plataforma de apoio à interpretação e classificação de documentos acadêmicos para o Currículo Lattes.
Evolução do programa registrado no INPI sob o nº BR 51 2026 010520-0.

© 2026 Vamberto Oliveira de Souza. Todos os direitos reservados. Uso gratuito; é proibido copiar,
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

## Publicar no Cloudflare (Workers Builds, ligado ao GitHub)

Cada envio para o ramo `main` do GitHub publica sozinho. Configuração única, no painel do Cloudflare:

1. **Workers e Pages → Criar → Importar um repositório** e escolha `certifica-lattes`.
2. Nome do projeto: `certifica-lattes` (precisa ser igual ao `name` do `worker/wrangler.toml`).
3. Comando de build: `npm ci && npm run build`
4. Comando de deploy: `cd worker && npx wrangler deploy`
5. Diretório raiz: `/` (deixe o padrão).
6. Depois do primeiro deploy, em **Configurações → Variáveis e segredos**, adicione o segredo
   `ANTHROPIC_API_KEY` com a chave criada em console.anthropic.com e faça um novo deploy.
7. Na conta da Anthropic, defina o teto mensal de gasto (proposta inicial: US$ 10).

O contador de uso (KV `USO`) é criado automaticamente no primeiro deploy.

Opcional: proteção contra robôs com Cloudflare Turnstile. Crie o widget no painel, adicione o segredo
`TURNSTILE_SECRET` no Worker e a variável de build `VITE_TURNSTILE_SITEKEY` com a chave do site.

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
