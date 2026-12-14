# Development Roadmap: TestPilot AI

## Completed MVP Phases (1–8)
- **Phase 1:** Workspace inspection, environment discovery (Node v22.14.0, npm 10.9.2), modular folder scaffolding.
- **Phase 2:** Initial `PRD.md`, `TECHNICAL_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, and `DEVELOPMENT_ROADMAP.md`.
- **Phase 3:** Express + TypeScript backend, Zod env/request validation, Helmet/CORS/rate-limiting, 10 Mongoose models, JWT auth, password reset, and Notifications.
- **Phase 4:** Project CRUD with ownership confirmation, SSRF URL/IP/DNS guard, Playwright Website Analysis Agent.
- **Phase 5:** Deterministic Playwright UI Testing Agent, Self-Healing proposal workflow, Postman-style API Testing Agent with AES-256-GCM secrets.
- **Phase 6:** Five AI Agents (`@openai/agents` + Zod structured outputs) and Central Orchestrator with duplicate-job prevention, retries, and cancellation.
- **Phase 7:** Bug Management lifecycle + comments, Dashboard MongoDB aggregations, PDFKit run reports, CSV export, authenticated screenshot streaming.
- **Phase 8:** Read-only GitHub PAT integration, repo selection, open PR & changed-file inspection, and PR test-impact analysis.

---

## Architecture Review Remediation Backlog (Before Verification & Deployment)

### Security Remediations
1. **SSRF Redirect & DNS-Rebinding Guard (`apiTestingAgent.ts`):** Disable Axios automatic `3xx` redirects (`maxRedirects: 0`) or run a manual redirect-validation loop through `assertSafeExternalUrl`.
2. **JWT Invalidation on Password Reset (`User.ts`, `auth.ts`, `authController.ts`):** Add `tokenVersion` to `User` and JWT payload; increment on password reset/change.
3. **Orphan Cleanup (`projectController.ts`, `executionController.ts`):**
   - Clean up screenshot PNG files from `SCREENSHOT_DIR` and project-scoped `Integration` records when deleting a project.
   - Dispatch orchestration job *before* or atomically with `TestRun` creation so a `409 DUPLICATE_JOB_IN_PROGRESS` error never leaves a dangling `queued` `TestRun`.

### Scalability & Reliability Remediations
4. **Shared Playwright Browser per Run (`uiTestingAgent.ts`, `orchestratorService.ts`):** Reuse one Chromium `Browser` instance across all test cases in a `TestRun` while creating a fresh isolated `BrowserContext` per test case.
5. **Startup Stale-Job Reconciliation (`orchestratorService.ts`, `server.ts`):** Mark abandoned `queued`/`running` `AgentExecution` and `TestRun` records as `failed` on server startup so projects do not remain locked after crashes/restarts.
6. **Distributed Cancellation (`jobRunner.ts`):** Add Redis Pub/Sub cancellation channel when `REDIS_URL` is configured so API and Worker replicas coordinate cancellation.
7. **Pagination & Readiness Probe:** Add pagination to `listTestCases` / `listTestRuns` / `listAgentExecutions`, and add `GET /api/ready` checking MongoDB `readyState === 1`.

### Functional & UI Gap Remediations
8. **Project & Test Case Editing UI:** Add Edit Project modal in `ProjectsPage.tsx` / `ProjectDetailPage.tsx` and Edit Test Case modal in `ProjectDetailPage.tsx`.
9. **Save API Endpoint as Test Case & TestPlan Approval:** Allow converting an `apiEndpoint` into an approved `testType: 'api'` `TestCase`, and add `PATCH /api/test-plans/:id/approval` + UI button.
10. **Change Password & GitHub Run Impacted Tests:** Add authenticated Change Password form in `SettingsPage.tsx` and a "Run Impacted Tests" button in `GithubPage.tsx`.
11. **Playwright E2E Config & Dedicated Docker Worker:** Add root `playwright.config.ts` and an optional `worker` profile in `docker-compose.yml`.

---

## Final Verification & Deployment (Phases 9–10)
- Install npm packages (with network access), install Playwright Chromium, run `tsc --noEmit`, run backend & frontend Vitest suites, fix any failures, and verify end-to-end workflows.
