# TestPilot AI

> **Autonomous AI-Powered Software Testing Platform — Let AI test your software before your users do.**

TestPilot AI is a full-stack SaaS platform that helps developers and QA engineers inspect authorized web applications, plan test scenarios, generate positive/negative/boundary test cases, execute deterministic Playwright UI and API tests, diagnose failures, manage bugs, analyze GitHub PR impact, and export PDF/CSV reports.

---

## Key Capabilities

- **Authentication & Multi-Tenant Isolation:** Powered by **Supabase Auth** and **Postgres Row Level Security (RLS)** so users only access their own projects, test plans, runs, bugs, and screenshots.
- **Authorized Project Management:** Manage target web apps (`production`, `staging`, `development`, `qa`) with mandatory ownership/authorization confirmation.
- **Website Analysis Agent:** Playwright-powered DOM, navigation, form, and link inspector protected by a strict **SSRF Guard** (blocks private IPv4/IPv6 ranges, `localhost` by default, embedded credentials, and cloud metadata endpoints).
- **Five-Agent AI Architecture** *(Google Gemini via `@google/genai` + Zod structured outputs)*:
  1. **Test Planner Agent** — Builds prioritized user journeys and test scenarios from website analysis.
  2. **Test Case Generator Agent** — Produces positive, negative, boundary, and form-validation cases in `pending_review` state for human approval.
  3. **UI Testing Agent** — Deterministic Playwright Chromium runner capturing step logs, console errors, network failures, and PNG screenshots stored in a private Supabase Storage `screenshots` bucket.
  4. **API Testing Agent** — Executes SSRF-guarded `GET`/`POST`/`PUT`/`PATCH`/`DELETE` checks with AES-256-GCM encrypted secrets, response-time SLA assertions, and JSON field checks.
  5. **Bug Analyst & Report Agent** — Deduplicates failures and separates confirmed observed behavior from AI-suggested root causes.
- **Central AI Orchestrator & Job Runner:** Per-project duplicate-job locking, retry handling, cancellation, and notifications via **BullMQ + Redis** (with an automatic in-process async worker fallback when `REDIS_URL` is omitted).
- **Controlled Self-Healing Locators:** Suggests and deterministically validates alternative Playwright selectors on failure, requiring explicit user approval before updating saved test steps.
- **Bug Lifecycle, Reports & GitHub Integration:** Full bug tracking with comments, Recharts analytics dashboards, downloadable PDF reports (`pdfkit`), CSV test case export, and read-only GitHub PR changed-file impact analysis.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router v6, Recharts, Lucide React, Axios |
| **Backend** | Node.js 22+, Express 4, TypeScript, Helmet, CORS, Express Rate Limit, Zod, PDFKit |
| **AI & Automation** | Google Gemini (`@google/genai`), Playwright (Chromium) |
| **Database, Auth & Storage** | Supabase (`@supabase/supabase-js` — Postgres + RLS, Auth, Private Storage) |
| **Background Queue** | BullMQ + Redis (`ioredis`) with in-process async worker fallback |
| **Testing** | Jest + Supertest (backend), Vitest + Testing Library (frontend), Playwright Test (E2E) |
| **Deployment** | Docker, Docker Compose, Nginx |

---

## Project Structure

```text
testpilot-ai/
├── backend/
│   ├── src/
│   │   ├── agents/          # Website analysis, planner, generator, UI, API, bug analyst, Gemini client
│   │   ├── config/          # Zod env config, logger (with secret redaction), Supabase client
│   │   ├── controllers/     # REST API controllers
│   │   ├── middleware/      # Auth, Zod validation, rate limiting, error handling
│   │   ├── models/          # Domain types
│   │   ├── orchestrator/    # Multi-agent pipeline orchestration & job locking
│   │   ├── repositories/    # Supabase Postgres data access & mappers
│   │   ├── routes/          # Express route definitions
│   │   ├── utils/           # SSRF guard, AES-256-GCM crypto, PDF generator, AppError
│   │   ├── validators/      # Zod request schemas
│   │   └── workers/         # BullMQ + in-process job runner
│   └── tests/               # Jest unit & API integration tests
├── frontend/
│   └── src/
│       ├── components/      # Reusable UI components (Badge, Card, SecureScreenshot)
│       ├── contexts/        # Auth, Theme (dark/light), and Toast providers
│       ├── layouts/         # App shell & navigation
│       ├── pages/           # Dashboard, Projects, Executions, Bugs, Reports, GitHub, Settings, Auth
│       └── services/        # Axios API client
├── tests/e2e/               # Playwright end-to-end tests
├── docker/                  # Backend & Frontend Dockerfiles + Nginx config
├── docs/                    # PRD, Technical Architecture, Database Schema, Roadmap
├── docker-compose.yml
├── playwright.config.ts
└── .env.example
```

---

## Prerequisites

- **Node.js 22+** and **npm**
- **Supabase Project** (Postgres database, Auth enabled, and a private `screenshots` Storage bucket)
- **Playwright Chromium** (`npx playwright install chromium`)
- **Google Gemini API Key** (`GEMINI_API_KEY`) for AI agents *(deterministic Playwright inspection, manual UI tests, and API tests also run without a Gemini key)*
- *(Optional)* **Redis 7+** (`REDIS_URL`) for BullMQ background queues
- *(Optional)* **Docker & Docker Compose**

---

## Local Setup & Installation

### 1. Configure Environment Variables

Copy the example environment file and fill in your credentials:

```bash
cp .env.example .env
```

At minimum, configure:
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- `ENCRYPTION_KEY` (32+ random characters for AES-256-GCM encryption of API secrets and GitHub PATs)
- `GEMINI_API_KEY` (required for AI Test Planner, Test Case Generator, Self-Healing advisor, and AI Bug Analysis)

### 2. Install & Run Backend

```bash
cd backend
npm install
npx playwright install chromium
npm run dev
```

The backend API starts on `http://localhost:5000` (health check: `GET /api/health`, readiness: `GET /api/ready`).

### 3. Install & Run Frontend

```bash
cd frontend
npm install
npm run dev
```

The frontend starts on `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000`.

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `5000` | Backend HTTP port |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed CORS origin(s) |
| `SUPABASE_URL` | — | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | — | Supabase publishable/anon key (`SUPABASE_ANON_KEY` also supported) |
| `SUPABASE_SECRET_KEY` | — | Supabase secret/service-role key (`SUPABASE_SERVICE_ROLE_KEY` also supported) |
| `SUPABASE_STORAGE_BUCKET` | `screenshots` | Private Supabase Storage bucket for test screenshots |
| `ENCRYPTION_KEY` | — | 32+ char key for AES-256-GCM encryption (must be changed in production) |
| `GEMINI_API_KEY` | — | Google Gemini API key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID used by structured agents |
| `REDIS_URL` | *(empty)* | Optional Redis URL for BullMQ (`redis://localhost:6379`) |
| `PLAYWRIGHT_HEADLESS` | `true` | Run Chromium headlessly |
| `PLAYWRIGHT_TIMEOUT_MS` | `15000` | Default Playwright action/navigation timeout (ms) |
| `MAX_PAGES_TO_ANALYZE` | `8` | Max pages inspected per website analysis run |
| `ALLOW_LOCALHOST_TARGET` | `false` | Keep `false` in production; allows testing localhost URLs in local dev |
| `VITE_API_URL` | `/api` | Frontend API base path |
| `VITE_SUPABASE_URL` | — | Supabase URL exposed to Vite frontend |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | — | Supabase publishable key exposed to Vite frontend |

---

## Running Tests

### Backend Typecheck, Unit & Integration Tests
```bash
cd backend
npm run typecheck
npm test
```

### Frontend Typecheck & Component Tests
```bash
cd frontend
npm run typecheck
npm test
```

### Playwright End-to-End Tests
With both backend and frontend running:
```bash
npx playwright test tests/e2e/testpilot.spec.ts
```

---

## Docker Deployment

```bash
cp .env.example .env
# Set SUPABASE_*, VITE_SUPABASE_*, strong ENCRYPTION_KEY, and GEMINI_API_KEY in .env
docker compose up --build -d
```

- **Frontend (Nginx):** `http://localhost:8080`
- **Backend Health:** `http://localhost:5000/api/health`

---

## Security Highlights

- **SSRF Protection (`ssrfGuard.ts`):** Validates protocols (`http:` / `https:`), rejects embedded credentials, resolves DNS, and blocks private/loopback/link-local IPv4 & IPv6 ranges and cloud metadata hosts.
- **Secret Hygiene (`crypto.ts` & `logger.ts`):** API endpoint secrets and GitHub PATs are encrypted at rest with AES-256-GCM and redacted from logs.
- **Human-in-the-Loop AI:** AI-generated test cases default to `pending_review`, and self-healing locator suggestions require explicit user approval before modifying saved test steps.

---

## Documentation

- [Product Requirements Document (PRD)](./docs/PRD.md)
- [Technical Architecture](./docs/TECHNICAL_ARCHITECTURE.md)
- [Database Schema](./docs/DATABASE_SCHEMA.md)
- [Development Roadmap](./docs/DEVELOPMENT_ROADMAP.md)
