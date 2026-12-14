# Product Requirements Document (PRD): TestPilot AI

**Version:** 1.1 (MVP + Architecture Review Refinements)  
**Tagline:** Let AI Test Your Software Before Your Users Do.

---

## 1. Executive Summary & Vision
**TestPilot AI** is an autonomous, AI-powered software testing SaaS platform designed for software developers, QA engineers, QA automation teams, and startups. Users submit an authorized web application URL (and optionally API endpoints or a GitHub repository), and a multi-agent AI pipeline analyzes the application surface, constructs structured test plans, generates positive/negative/boundary test cases, awaits human approval, executes deterministic Playwright browser tests and API assertions in isolated workers, performs root-cause bug analysis, and generates exportable reports.

### Core Principles
1. **Deterministic Verification:** AI proposes test plans, scenarios, and locators, while **Playwright** and strict HTTP/schema assertions determine actual pass/fail outcomes. An AI model never marks a test as passed on its own.
2. **Human-in-the-Loop Safety:** Generated test cases require explicit user review/approval before execution, and self-healing locator suggestions require explicit user approval before modifying saved tests.
3. **Security & Isolation First:** Every user is strictly scoped to their own projects and data. SSRF protection blocks internal IPs, localhost/loopback (unless explicitly enabled for local dev via env policy), redirects to internal endpoints, and cloud metadata endpoints. Website content and LLM outputs are treated as untrusted data.

---

## 2. Target Personas
- **Full-Stack / Indie Developer:** Wants rapid smoke, form-validation, and regression checks before shipping.
- **QA Engineer / SDET:** Wants structured test plans, negative/boundary test coverage, screenshot evidence, and exportable bug reports without boilerplate scripting.
- **Engineering Lead / Startup Founder:** Wants visibility into pass rates, failure trends, severity breakdowns, and PR-impacted test recommendations.

---

## 3. Functional Requirements

### 3.1 Authentication & Account Security
- User registration, login, logout, profile management (name, role, theme preference), and in-app password change.
- Forgot password & token-based password reset (with SHA-256 hashed reset tokens, expiration, and JWT `tokenVersion` revocation).
- `bcryptjs` password hashing, JWT authentication, and protected frontend/backend routes.
- Strict multi-tenant isolation: every query filters by authenticated `userId`.

### 3.2 Main Dashboard & Analytics
- Real-time MongoDB-backed KPIs: Total Projects, Total Test Cases, Tests Passed, Tests Failed, Tests Skipped, Bugs Detected.
- Interactive Recharts visualizations: Test Execution Trends, Project-wise Pass/Fail Breakdown, Bug Severity Distribution.
- Recent Test Executions & Recent Activity feed, plus dedicated empty state for new accounts.

### 3.3 Project Management
- Full CRUD for testing projects: Name, Website URL, Description, Environment (`production` | `staging` | `development` | `qa`), Edit Project details, Delete (with cascade cleanup including screenshot files), and mandatory **Ownership / Authorization Confirmation** checkbox.
- Per-project workspace tabs: Website Analysis & Test Plan, Test Cases (with Edit/Approve/Reject/Export CSV), API Testing, and Test Runs.

### 3.4 AI Website Analysis Agent
- Validates URL syntax and SSRF rules (DNS resolution check + private/link-local/metadata IP block).
- Launches isolated Playwright Chromium context to inspect pages, navigation links, forms, inputs, buttons, interactive controls, and user journeys.
- Outputs structured JSON site map, detected pages, interactive element inventory, and user journeys (without bypassing auth, CAPTCHAs, or paywalls).

### 3.5 Multi-Agent AI Architecture & Central Orchestrator
1. **Test Planner Agent:** Converts website analysis into prioritized test scenarios and a structured `TestPlan` (with user approval workflow).
2. **Test Case Generator Agent:** Generates detailed `TestCase` items (ID, title, description, preconditions, step-by-step actions, expected result, priority, category). Users can review, edit, approve, or reject before running.
3. **UI Testing Agent (Playwright):** Runs approved test cases deterministically in Chromium (reusing browser per run with isolated `BrowserContext` per test case); records step logs, console errors, network failures (4xx/5xx), duration, and failure/step screenshots.
4. **API Testing Agent:** Executes GET, POST, PUT, PATCH, DELETE requests with encrypted-at-rest credentials/headers, SSRF redirect protection, status codes, nested JSON field assertions, and response-time SLAs while redacting secrets from logs and reports. Can be run ad-hoc or saved as executable `TestCase` (`testType: 'api'`) items in Test Runs.
5. **Bug Analyst & Report Agent:** Analyzes failed executions, groups related/duplicate failures, drafts bug title, description, reproduction steps, expected vs. actual behavior, severity/priority, screenshot/log links, and clearly separates **Confirmed Failure Evidence** from **AI-Suggested Root Cause**.
- **Central Orchestrator:** Tracks `AgentExecution` state (`queued`, `running`, `completed`, `failed`, `cancelled`), prevents duplicate concurrent runs per project, recovers stale jobs after restart, handles retries with backoff, supports user cancellation (including Redis Pub/Sub across workers), and emits `Notification` updates.

### 3.6 Self-Healing Locator Workflow
- When a Playwright locator fails during UI test execution, the engine captures a sanitized DOM snapshot and failure context, invokes AI to suggest candidate locators, validates the candidate against the live page, and records a pending healing proposal. Users must explicitly **Approve** or **Reject** the locator update.

### 3.7 Test Execution, Bug Management, Reporting, & GitHub Integration
- **Test Execution:** Run all approved, selected, or individual test cases; stop active runs; view passed/failed/skipped counts, duration, screenshots, console & network logs.
- **Bug Management:** Full bug lifecycle (`Open`, `In Progress`, `Resolved`, `Closed`, `Reopened`), severities (`Critical`, `High`, `Medium`, `Low`), filters/search, screenshot attachments, internal comments, and manual bug creation.
- **Reports & Analytics:** Per-run reports, run-to-run comparison, failed screenshots gallery, **PDF report download**, and **CSV test case export**.
- **GitHub Integration (Read-Only MVP):** Connect encrypted Personal Access Token (PAT), list/select repositories, inspect open PR metadata and changed files, recommend impacted test cases/regression suites, and launch impacted tests directly. Never modifies or merges code.

---

## 4. Non-Functional Requirements
- **Security:** Helmet headers, CORS whitelist, Express rate limiting, Zod schema validation, SSRF IP/DNS/redirect validation, AES-256-GCM encryption for stored secrets, Playwright timeouts and context isolation.
- **UX:** Dark-first Linear/Vercel/Postman-inspired UI + polished Light mode, collapsible sidebar, toast notifications, loading skeletons, responsive layout.
- **Observability & Honest Fallbacks:** If `OPENAI_API_KEY`, `GITHUB_TOKEN`, or Redis is not configured, clear configuration guidance is returned—never fake AI success or mock external connections.
