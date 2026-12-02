# FISCAL2CSV — Frontend

SPA em **Vue 3** para escritórios de contabilidade brasileiros. Converte **PDFs de DARF/DAS** e **extratos OFX** em **CSV pronto para o Domínio Contábil**, com classificação assistida de lançamentos e integração opcional com **Questor SYN**.

Backend: [ApiPdfCsv](../ApiPdfCsv)

---

## O que faz

| Entrada | Saída |
|--------|--------|
| PDF DARF/DAS (e similares) | `PGTO.csv` no layout Domínio |
| Extrato OFX | `EXTRATO.csv` / merge em `LANCAMENTOS.csv` |
| Conversão + regras Questor | Envio opcional ao Questor SYN |

Layout-alvo (conceitual): `Data; Débito; Crédito; Valor; Histórico; Centro de Custo`

Tributos suportados no mapeamento: INSS, IRPJ, CSLL, PIS, COFINS, ISS, IRRF, multa, Simples, entre outros.

---

## Funcionalidades

### Autenticação
- Login, cadastro, forgot/reset password
- Sessão via cookie JWT (`withCredentials`)
- Edição de perfil e exclusão de conta

### Plano de contas (`/codigo`)
- Débito/crédito por tipo de imposto
- Múltiplos **perfis** (criar, renomear, padrão, copiar, excluir)
- Aviso quando a configuração está incompleta

### Clientes (`/clientes`)
- CRUD (CNPJ, razão social, banco padrão)
- Painel de integração Questor por cliente

### Descrições OFX (`/descricoes`)
- Biblioteca descrição → débito/crédito por CNPJ/banco
- Sugestão, import/export CSV e cópia entre CNPJs

### Conversão (`/`)
- Drag-and-drop / multi-select (PDF e OFX)
- Lote (até 10 arquivos) com até 3 jobs concorrentes
- Fila com status, download individual e **Baixar todos (CSV único)**
- Campos opcionais de pró-labore no fluxo PDF
- Preview/edição do CSV
- Histórico local das conversões recentes

### Classificação OFX
- Fluxo guiado quando faltam mapeamentos
- Busca, filtros, regras em lote e overrides individuais
- Rascunhos em `sessionStorage`
- Listas grandes com virtualização (`@tanstack/vue-virtual`)

### Questor SYN
- Config da empresa, plano de contas, de-para e regras
- Pré-visualizar → conferência → confirmar → enviar → status

---

## Stack

| Área | Tecnologia |
|------|------------|
| UI | Vue 3.5 + `<script setup>` + TypeScript |
| Build | Vite 6 |
| Estado | Pinia |
| Rotas | Vue Router 4 (lazy load) |
| HTTP | Axios (`withCredentials`) |
| Virtualização | `@tanstack/vue-virtual` |
| Máscaras | maska (CNPJ, banco) |
| Qualidade | ESLint, Prettier, Vitest, `vue-tsc` |
| Deploy | Netlify SPA |

---

## Requisitos

- Node.js **20+**
- Backend [ApiPdfCsv](../ApiPdfCsv) em execução (padrão `http://localhost:5243`)

---

## Setup

```bash
cp .env.example .env
npm install
npm run dev
```

Acesse `http://localhost:5173` (Vite). Landing em `/landing`; login em `/access`.

---

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|----------|-------------|-----------|
| `VITE_API_BASE_URL` | sim | URL da API (ex.: `http://localhost:5243`) |
| `VITE_JOB_POLL_MAX_MS` | não | Timeout máximo de polling do job (default `600000` = 10 min) |
| `VITE_USE_SSE_JOB_STATUS` | não | `true` para acompanhar job via SSE (fallback para polling) |
| `VITE_DEV_EMAIL` | não | Credencial de dev no formulário de login |
| `VITE_DEV_PASSWORD` | não | Credencial de dev no formulário de login |

---

## Scripts

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Typecheck + build de produção |
| `npm run preview` | Preview do build |
| `npm run typecheck` | Verificação TypeScript |
| `npm run lint` | ESLint |
| `npm run test` | Testes Vitest |
| `npm run test:watch` | Vitest em watch |

---

## Rotas

| Path | Auth | Descrição |
|------|------|-----------|
| `/landing` | guest | Landing de marketing |
| `/access` | guest | Login |
| `/register` | guest | Cadastro |
| `/reset-password` | guest | Redefinição de senha |
| `/` | auth | Upload / fila de conversões |
| `/codigo` | auth | Plano de contas / impostos |
| `/clientes` | auth | Clientes + Questor |
| `/descricoes` | auth | Biblioteca de termos OFX |

---

## Fluxo principal

1. Login em `/access`
2. Configurar (ou escolher) perfil de plano de contas em `/codigo`
3. Enviar PDF/OFX em `/`
4. Se OFX tiver pendências → classificar → finalizar
5. Pré-visualizar, baixar CSV ou enviar ao Questor

Status de job: polling a cada ~1s em `/api/upload/status/{jobId}`, ou SSE em `/api/upload/status/{jobId}/stream` quando `VITE_USE_SSE_JOB_STATUS=true`.

---

## Estrutura

```text
src/
  application/      # commands + DTOs
  domain/           # modelos de resultado
  infrastructure/   # serviços HTTP (Auth, Upload, Questor, …)
  interfaces/       # views, UI, composables de upload/classificação
  stores/           # Pinia (auth)
  shared/           # http, utils, toasts, logging
  router/           # rotas + authGuard
  tests/            # Vitest
```

### Serviços principais

- `AuthService` — login, sessão, perfil
- `UploadService` — upload, status (poll/SSE), finalizar OFX
- `FileDownloadService` / `HistoryService` — download e merge
- `ImpostoService` / `PerfilService` — códigos e perfis
- `ClienteService` / `QuestorService` — clientes e integração ERP

---

## Deploy

Netlify SPA (`netlify.toml` redireciona `/*` → `index.html`).

Configure no painel:

- `VITE_API_BASE_URL` apontando para a API em produção
- demais `VITE_*` conforme necessário

A API precisa liberar a origem do frontend em CORS e usar cookies com `SameSite` adequado para cross-origin.

---

## Documentação relacionada

- Brief para LinkedIn / marketing: [`FISCAL2CSV-documento-linkedin.md`](./FISCAL2CSV-documento-linkedin.md)
- Backend: [`../ApiPdfCsv/README.md`](../ApiPdfCsv/README.md)
