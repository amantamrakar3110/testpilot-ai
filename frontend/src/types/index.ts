export interface User {
  id: string;
  name: string;
  email: string;
  role: 'developer' | 'qa_engineer' | 'qa_lead' | 'admin';
  jobTitle?: string;
  themePreference: 'dark' | 'light';
  createdAt: string;
}

export interface AnalyzedPage {
  url: string;
  path: string;
  title: string;
  statusCode: number;
  pageType: string;
  formsCount: number;
  inputsCount: number;
  buttonsCount: number;
  linksCount: number;
  forms: Array<{
    action: string;
    method: string;
    fields: Array<{ name: string; type: string; placeholder?: string; required?: boolean; selector: string }>;
  }>;
  interactiveElements: Array<{
    tag: string;
    text: string;
    selector: string;
    role?: string;
    href?: string;
  }>;
}

export interface ApiEndpointSpec {
  _id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body?: unknown;
  expectedStatus: number;
  expectedBodyFields: string[];
  maxResponseTimeMs: number;
}

export interface Project {
  _id: string;
  name: string;
  websiteUrl: string;
  description: string;
  environment: 'production' | 'staging' | 'development' | 'qa';
  authorizationConfirmed: boolean;
  status: 'active' | 'archived';
  latestAnalysis?: {
    status: 'idle' | 'completed' | 'failed';
    analyzedAt?: string;
    summary?: string;
    pagesDiscovered: AnalyzedPage[];
    userJourneys: Array<{
      name: string;
      description: string;
      priority: 'critical' | 'high' | 'medium' | 'low';
      pagesInvolved: string[];
    }>;
    testableFunctionalities: string[];
    warnings: string[];
  };
  apiEndpoints: ApiEndpointSpec[];
  stats?: {
    testCasesCount: number;
    openBugsCount: number;
    testRunsCount: number;
    latestRun?: TestRun | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface TestPlan {
  _id: string;
  projectId: string;
  title: string;
  summary: string;
  targetUrl: string;
  userJourneys: Array<{
    name: string;
    description: string;
    priority: string;
    entryPath: string;
    stepsOverview: string[];
  }>;
  scenarios: Array<{
    scenarioId: string;
    title: string;
    category: string;
    priority: string;
    rationale: string;
    targetPage: string;
  }>;
  status: string;
  createdAt: string;
}

export interface TestStep {
  stepNumber: number;
  action: 'navigate' | 'click' | 'fill' | 'select' | 'press' | 'wait' | 'assert_visible' | 'assert_text' | 'assert_url' | 'assert_title';
  targetSelector?: string;
  fallbackSelector?: string;
  inputValue?: string;
  expectedValue?: string;
  description: string;
}

export interface TestCase {
  _id: string;
  projectId: string;
  caseCode: string;
  title: string;
  description: string;
  preconditions: string[];
  testType: 'ui' | 'api';
  category: 'positive' | 'negative' | 'boundary' | 'form_validation' | 'navigation' | 'api_contract';
  priority: 'critical' | 'high' | 'medium' | 'low';
  steps: TestStep[];
  apiConfig?: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    url: string;
    expectedStatus: number;
    expectedBodyFields?: string[];
    maxResponseTimeMs?: number;
  };
  expectedResult: string;
  approvalStatus: 'pending_review' | 'approved' | 'rejected';
  source: 'ai_generated' | 'manual';
  pendingHealing?: {
    stepNumber: number;
    originalSelector: string;
    suggestedSelector: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
  };
  createdAt: string;
}

export interface TestRun {
  _id: string;
  runCode: string;
  projectId: string | { _id: string; name: string; environment?: string; websiteUrl?: string };
  triggerType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  durationMs: number;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface TestResult {
  _id: string;
  testRunId: string;
  testCaseId: string;
  caseCode: string;
  title: string;
  testType: 'ui' | 'api';
  status: 'passed' | 'failed' | 'skipped' | 'error';
  durationMs: number;
  stepLogs: Array<{
    stepNumber: number;
    action: string;
    status: 'passed' | 'failed' | 'skipped';
    message: string;
    durationMs: number;
  }>;
  consoleErrors: string[];
  networkFailures: Array<{ url: string; method: string; status?: number; errorText: string }>;
  screenshots: Array<{ label: string; filename: string; capturedAt: string }>;
  apiResponse?: { statusCode: number; responseTimeMs: number; bodyPreview: string; schemaValid: boolean };
  selfHealingProposal?: {
    stepNumber: number;
    failedSelector: string;
    suggestedSelector: string;
    reason: string;
    validated: boolean;
    status: string;
  };
  errorSummary?: string;
}

export interface Bug {
  _id: string;
  bugCode: string;
  projectId: string | { _id: string; name: string; environment?: string; websiteUrl?: string };
  testRunId?: string | { _id: string; runCode: string };
  title: string;
  description: string;
  reproductionSteps: string[];
  expectedBehavior: string;
  actualBehavior: string;
  aiSuggestedRootCause?: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  priority: 'p0' | 'p1' | 'p2' | 'p3';
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | 'reopened';
  screenshots: string[];
  logReferences: string[];
  source: 'ai_detected' | 'manual';
  comments: Array<{ _id?: string; authorName: string; text: string; createdAt: string }>;
  createdAt: string;
}

export interface AgentExecution {
  _id: string;
  jobCode: string;
  projectId: string | { _id: string; name: string };
  workflowType: string;
  currentStage: string;
  progressPercent: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  stages: Array<{
    agentName: string;
    status: string;
    outputSummary?: string;
    errorMessage?: string;
  }>;
  errorMessage?: string;
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}
