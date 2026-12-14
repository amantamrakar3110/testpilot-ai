# Database Schema: TestPilot AI (MongoDB / Mongoose)

All collections include `createdAt` and `updatedAt` timestamps and compound indexes enforcing multi-tenant isolation (`userId` / `projectId`).

---

## 1. `users` (`User`)
- `_id`: ObjectId
- `name`: String (required, trimmed, max 100)
- `email`: String (required, unique, lowercase, indexed)
- `passwordHash`: String (required, `select: false`)
- `role`: String (`'developer' | 'qa_engineer' | 'qa_lead' | 'admin'`, default `'qa_engineer'`)
- `jobTitle`: String
- `themePreference`: String (`'dark' | 'light'`, default `'dark'`)
- `tokenVersion`: Number (default `0` — incremented on password reset/change to invalidate prior JWTs) *(Remediation Target)*
- `resetPasswordTokenHash`: String (`select: false`)
- `resetPasswordExpiresAt`: Date (`select: false`)

## 2. `projects` (`Project`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, required, indexed)
- `name`: String (required, max 120)
- `websiteUrl`: String (required)
- `description`: String (max 1000)
- `environment`: String (`'production' | 'staging' | 'development' | 'qa'`, default `'staging'`)
- `authorizationConfirmed`: Boolean (required, must be `true`)
- `authorizationConfirmedAt`: Date (required)
- `status`: String (`'active' | 'archived'`, default `'active'`, indexed)
- `latestAnalysis`: Bounded summary object (`status`, `analyzedAt`, `summary`, `pagesDiscovered[]`, `userJourneys[]`, `testableFunctionalities[]`, `warnings[]`). *Note: For high-scale crawls (>25 pages), migrate `pagesDiscovered` into a separate `websiteanalyses` collection to avoid the 16MB BSON limit.*
- `apiEndpoints`: Array of `{ _id, name, method, url, headers, queryParams, body, expectedStatus, expectedBodyFields, maxResponseTimeMs, encryptedSecret (select: false) }`
- **Indexes:** `{ userId: 1, createdAt: -1 }`

## 3. `testplans` (`TestPlan`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `agentExecutionId`: ObjectId (ref `AgentExecution`)
- `title`: String (required)
- `summary`: String
- `targetUrl`: String (required)
- `userJourneys`: Array of `{ name, description, priority, entryPath, stepsOverview[] }`
- `scenarios`: Array of `{ scenarioId, title, category, priority, rationale, targetPage }`
- `status`: String (`'draft' | 'approved' | 'superseded'`, default `'draft'`, indexed)
- **Indexes:** `{ userId: 1, projectId: 1, createdAt: -1 }`

## 4. `testcases` (`TestCase`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `testPlanId`: ObjectId (ref `TestPlan`)
- `caseCode`: String (e.g., `TC-001`)
- `title`: String (required)
- `description`: String (required)
- `preconditions`: Array of String
- `testType`: String (`'ui' | 'api'`, default `'ui'`, indexed)
- `category`: String (`'positive' | 'negative' | 'boundary' | 'form_validation' | 'navigation' | 'api_contract'`)
- `priority`: String (`'critical' | 'high' | 'medium' | 'low'`, default `'medium'`, indexed)
- `steps`: Array of `{ stepNumber, action, targetSelector, fallbackSelector, inputValue, expectedValue, description }`
- `apiConfig`: Optional `{ method, url, headers, queryParams, body, expectedStatus, expectedBodyFields, maxResponseTimeMs }`
- `expectedResult`: String (required)
- `approvalStatus`: String (`'pending_review' | 'approved' | 'rejected'`, default `'pending_review'`, indexed)
- `source`: String (`'ai_generated' | 'manual'`, default `'ai_generated'`)
- `pendingHealing`: Optional `{ stepNumber, originalSelector, suggestedSelector, reason, validatedInRunId, suggestedAt, status: 'pending' | 'approved' | 'rejected' }`
- **Indexes:** `{ projectId: 1, caseCode: 1 }` (unique), `{ userId: 1, projectId: 1, approvalStatus: 1 }`

## 5. `testruns` (`TestRun`)
- `_id`: ObjectId
- `runCode`: String (unique, e.g., `RUN-20261212-A1B2`, indexed)
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `triggerType`: String (`'all_approved' | 'selected' | 'single' | 'orchestrated'`)
- `status`: String (`'queued' | 'running' | 'completed' | 'failed' | 'cancelled'`, indexed)
- `totalTests`: Number
- `passedTests`: Number
- `failedTests`: Number
- `skippedTests`: Number
- `durationMs`: Number
- `startedAt`: Date
- `completedAt`: Date
- `errorMessage`: String
- **Indexes:** `{ userId: 1, createdAt: -1 }`, `{ projectId: 1, createdAt: -1 }`

## 6. `testresults` (`TestResult`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `testRunId`: ObjectId (ref `TestRun`, indexed)
- `testCaseId`: ObjectId (ref `TestCase`, indexed)
- `caseCode`: String
- `title`: String
- `testType`: String (`'ui' | 'api'`)
- `status`: String (`'passed' | 'failed' | 'skipped' | 'error'`, indexed)
- `durationMs`: Number
- `stepLogs`: Array of `{ stepNumber, action, status, message, durationMs }`
- `consoleErrors`: Array of String
- `networkFailures`: Array of `{ url, method, status, errorText }`
- `screenshots`: Array of `{ label, filename, capturedAt }`
- `apiResponse`: Optional `{ statusCode, responseTimeMs, bodyPreview, schemaValid }`
- `selfHealingProposal`: Optional `{ stepNumber, failedSelector, suggestedSelector, reason, validated, status }`
- `errorSummary`: String
- **Indexes:** `{ testRunId: 1, status: 1 }`, `{ userId: 1, 'screenshots.filename': 1 }`

## 7. `bugs` (`Bug`)
- `_id`: ObjectId
- `bugCode`: String (e.g., `BUG-001`)
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `testRunId`: ObjectId (ref `TestRun`)
- `testResultIds`: Array of ObjectId (ref `TestResult`)
- `title`: String (required)
- `description`: String (required)
- `reproductionSteps`: Array of String
- `expectedBehavior`: String
- `actualBehavior`: String (confirmed failure details)
- `aiSuggestedRootCause`: String (explicitly separated from confirmed failure)
- `severity`: String (`'critical' | 'high' | 'medium' | 'low'`, default `'medium'`, indexed)
- `priority`: String (`'p0' | 'p1' | 'p2' | 'p3'`, default `'p2'`)
- `status`: String (`'open' | 'in_progress' | 'resolved' | 'closed' | 'reopened'`, default `'open'`, indexed)
- `screenshots`: Array of String (filenames)
- `logReferences`: Array of String
- `signatureHash`: String (indexed for duplicate detection)
- `source`: String (`'ai_detected' | 'manual'`, default `'ai_detected'`)
- `comments`: Array of `{ authorId, authorName, text, createdAt }`
- **Indexes:** `{ projectId: 1, bugCode: 1 }` (unique), `{ userId: 1, status: 1, severity: 1 }`

## 8. `agentexecutions` (`AgentExecution`)
- `_id`: ObjectId
- `jobCode`: String (unique, indexed)
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, indexed)
- `workflowType`: String (`'full_discovery' | 'website_analysis' | 'test_planning' | 'test_generation' | 'test_execution' | 'bug_analysis' | 'github_impact'`)
- `currentStage`: String
- `progressPercent`: Number (0–100)
- `status`: String (`'queued' | 'running' | 'completed' | 'failed' | 'cancelled'`, indexed)
- `stages`: Array of `{ agentName, status, startedAt, completedAt, retryCount, outputSummary, errorMessage }`
- `inputPayload`: Mixed
- `outputPayload`: Mixed
- `errorMessage`: String
- `startedAt`: Date
- `completedAt`: Date
- **Indexes:** `{ projectId: 1, status: 1 }`, `{ userId: 1, createdAt: -1 }`

## 9. `integrations` (`Integration`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`, optional, indexed)
- `provider`: String (`'github' | 'api_credential'`, indexed)
- `label`: String
- `encryptedToken`: String (`select: false`)
- `metadata`: Mixed
- `status`: String (`'connected' | 'disconnected' | 'error'`)
- **Indexes:** `{ userId: 1, provider: 1 }`

## 10. `notifications` (`Notification`)
- `_id`: ObjectId
- `userId`: ObjectId (ref `User`, indexed)
- `projectId`: ObjectId (ref `Project`)
- `type`: String (`'info' | 'success' | 'warning' | 'error'`)
- `title`: String
- `message`: String
- `link`: String
- `read`: Boolean (default `false`, indexed)
- **Indexes:** `{ userId: 1, read: 1, createdAt: -1 }`
