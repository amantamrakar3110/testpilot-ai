# Technical Architecture: TestPilot AI

**Last Architectural Review:** 2026-12-12  
**Status:** Production MVP Blueprint (Updated with Security, Scalability & Gap Remediations)

---

## 1. System Overview
TestPilot AI uses a modular client-server architecture with isolated background workers for browser automation and multi-agent AI orchestration.

```
+-------------------------------------------------------------------+
|                   React 18 + Vite + TypeScript                    |
|  Tailwind CSS | Recharts | Axios | Protected Routes | Dark/Light  |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST JSON + JWT
                                  v
+-------------------------------------------------------------------+
|                  Node.js + Express + TypeScript                   |
|  Helmet | CORS | Rate Limit | Zod Validation | Auth Middleware    |
|  Health (/api/health) & Readiness (/api/ready) Probes             |
+-------+-------------------------+-------------------------+-------+
        |                         |                         |
        v                         v                         v
+---------------+       +-------------------+      +----------------+
|  MongoDB      |       | AI Orchestrator   |      | Background     |
|  (Mongoose)   |       | & 5 AI Agents     |      | Job Runner     |
|  10+ Models   |       | (@openai/agents + |      | BullMQ + Redis |
|  Scoped Data  |       |  Zod JSON Output) |      | (Pub/Sub Cancel|
+---------------+       +---------+---------+      |  or In-Process)|
                                  |                +-------+--------+
                                  +------------+-----------+
                                               |
                                               v
                               +-------------------------------+
                               | Playwright Chromium Sandbox   |
                               | Shared Browser / Run +        |
                               | Isolated Context / Test Case  |
                               | SSRF Guard | Timeouts | PNGs  |
                               +-------------------------------+
```

---

## 2. Backend Layering (`backend/src/`)
- **`config/`**:
  - `env.ts`: Zod-validated environment configuration with production guards for `JWT_SECRET` and `ENCRYPTION_KEY`.
  - `db.ts`: MongoDB connection lifecycle & graceful shutdown.
  - `logger.ts`: Structured JSON logger with automatic secret redaction (`Bearer`, `sk-`, `ghp_`, `github_pat_`, sensitive keys).
- **`middleware/`**:
  - `auth.ts`: JWT verification (`sub`, `email`, `tokenVersion`) against `User` record so password resets immediately revoke older tokens.
  - `validate.ts`: Zod request body/query validation.
  - `rateLimiter.ts`: General API limiter + stricter auth and execution limiters.
  - `errorHandler.ts`: Operational `AppError`, Mongoose error normalization, and stack-trace suppression in production.
- **`utils/`**:
  - `ssrfGuard.ts`: Validates URL protocol (`http:`/`https:`), blocks embedded credentials, private/reserved IPv4/IPv6 ranges, cloud metadata hostnames (`169.254.169.254`, `metadata.google.internal`), and verifies DNS resolution (`dns.lookup(..., { all: true })`).
  - `crypto.ts`: AES-256-GCM encryption/decryption for API credentials and GitHub PATs + SHA-256 hashing + secure token generation.
  - `pdfGenerator.ts`: Streams PDFKit execution reports containing real run metrics, results, and bugs.
- **`models/`**: 10 Mongoose schemas (`User`, `Project`, `TestPlan`, `TestCase`, `TestRun`, `TestResult`, `Bug`, `AgentExecution`, `Integration`, `Notification`).
- **`agents/`**:
  - `openaiClient.ts`: `@openai/agents` SDK wrapper enforcing Zod structured JSON outputs (`outputType`), prompt-injection hardening, and explicit `503 OPENAI_NOT_CONFIGURED` errors when `OPENAI_API_KEY` is missing.
  - `websiteAnalysisAgent.ts`: Playwright DOM/navigation/form/journey extractor + AI journey summarization.
  - `testPlannerAgent.ts`: Produces prioritized `TestPlan` scenarios from website analysis.
  - `testCaseGeneratorAgent.ts`: Produces positive, negative, boundary, and form-validation `TestCase` records (`approvalStatus: 'pending_review'`).
  - `uiTestingAgent.ts`: Deterministic Playwright executor with step execution, locator resolution + fallback, console/network capture, PNG screenshots, and controlled self-healing candidate probing.
  - `apiTestingAgent.ts`: SSRF-guarded HTTP runner supporting GET/POST/PUT/PATCH/DELETE, secret decryption & redaction, response-time SLA checks, status & nested JSON field checks.
  - `bugAnalystAgent.ts`: Groups failures, deduplicates by `signatureHash`, generates structured bug reports separating confirmed actual behavior from AI-suggested root cause.
- **`orchestrator/`**:
  - `orchestratorService.ts`: State machine managing pipelines (`website_analysis`, `test_planning`, `test_generation`, `full_discovery`, `test_execution`), per-project active-job locking, retries with backoff, cancellation, and user notifications.
- **`workers/`**:
  - `jobRunner.ts`: Supports BullMQ + Redis when `REDIS_URL` is configured, and falls back to an in-process async worker with `AbortController` cancellation for single-node MVP.

---

## 3. Security Architecture & Mitigations
1. **SSRF Protection & Redirect / DNS-Rebinding Hardening:**
   - Playwright contexts intercept all sub-requests (`context.route('**/*', ...)`) through `assertSafeExternalUrl`.
   - **Remediation Target:** `apiTestingAgent.ts` must disable automatic HTTP `3xx` redirects (`maxRedirects: 0`) or manually validate every redirect `Location` URL via `assertSafeExternalUrl`, and pin resolved external IPs at socket connection time to eliminate DNS rebinding TOCTOU windows.
2. **Authentication & Session Hygiene:**
   - Passwords hashed with `bcryptjs` (cost 12); reset tokens SHA-256 hashed with 30-minute TTL.
   - **Remediation Target:** Add `tokenVersion` on `User` and embed it in JWTs so password resets and explicit logouts invalidate prior tokens. Consider `httpOnly` cookie transport for higher XSS resistance in post-MVP hardening.
3. **Untrusted Content & AI Output Boundaries:**
   - Scraped DOM text/HTML is bounded in length and wrapped as untrusted JSON data inside LLM messages.
   - AI-suggested Playwright selectors in self-healing are validated deterministically against the live DOM and never mutate saved `TestCase` steps without explicit user approval.
4. **Secret & Artifact Hygiene:**
   - API secrets and GitHub PATs are AES-256-GCM encrypted at rest (`select: false` on schema fields) and scrubbed before logging or storing `bodyPreview`.
   - Screenshots are served strictly via authenticated, user-scoped `GET /api/screenshots/:filename` (`path.basename` + path traversal guard + `TestResult` ownership check).
   - **Remediation Target:** Cascade-delete screenshot files from disk when deleting projects, and support S3/MinIO object storage for multi-replica deployments.

---

## 4. Scalability & Reliability Architecture
1. **Playwright Browser Pooling per Run:**
   - **Current Bottleneck:** Launching Chromium once per test case adds 1–2s and ~200MB RAM overhead per test.
   - **Target Pattern:** Launch one `Browser` instance per `TestRun` (or worker pool slot) and allocate a fresh isolated `BrowserContext` per `TestCase` for cookie/storage/network isolation.
2. **Distributed Job Cancellation & Stale-Job Recovery:**
   - **Current Bottleneck:** `activeAbortControllers` in `jobRunner.ts` is process-local; server restarts mid-job leave `AgentExecution` stuck in `running`, blocking future runs via `DUPLICATE_JOB_IN_PROGRESS`.
   - **Target Pattern:** Run `recoverStaleJobs()` on server boot to fail abandoned `running`/`queued` jobs, and broadcast cancellations over Redis Pub/Sub (`testpilot:cancel:<executionId>`) when `REDIS_URL` is active.
3. **Document Growth & Pagination:**
   - Paginate `TestCase`, `TestRun`, and `AgentExecution` list endpoints (`page`, `limit`).
   - Bound `Project.latestAnalysis` size (or move full DOM element dumps to a dedicated `WebsiteAnalysis` collection) to stay well below MongoDB's 16MB BSON limit.
4. **Health & Readiness Endpoints:**
   - `/api/health` for liveness; `/api/ready` to verify MongoDB `readyState === 1` and optional Redis/Playwright availability.

---

## 5. Frontend Architecture (`frontend/src/`)
- **Routing:** `react-router-dom` v6 with `ProtectedRoute` and `PublicOnlyRoute`.
- **State & Contexts:** `AuthContext`, `ThemeContext` (dark-first + light mode), `ToastContext`.
- **API Layer:** Centralized `axios` instance (`services/api.ts`) with Bearer token injection and blob support for authenticated screenshots, CSVs, and PDFs.
- **Design System:** Tailwind CSS v4 tokens inspired by Linear/Vercel/Postman.
