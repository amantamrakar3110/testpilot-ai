export interface IUser {
  id: string;
  name: string;
  email: string;
  role: 'developer' | 'qa_engineer' | 'qa_lead' | 'admin';
  jobTitle?: string;
  themePreference: 'dark' | 'light';
  createdAt: Date;
  updatedAt: Date;
}

export interface IAnalyzedPage {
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

export interface IApiEndpointSpec {
  _id?: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body?: unknown;
  expectedStatus: number;
  expectedBodyFields: string[];
  maxResponseTimeMs: number;
  encryptedSecret?: string;
}

export interface IProject {
  _id: string;
  userId: string;
  name: string;
  websiteUrl: string;
  description: string;
  environment: 'production' | 'staging' | 'development' | 'qa';
  authorizationConfirmed: boolean;
  authorizationConfirmedAt: Date;
  status: 'active' | 'archived';
  latestAnalysis?: {
    status: 'idle' | 'completed' | 'failed';
    analyzedAt?: Date | string;
    summary?: string;
    pagesDiscovered: IAnalyzedPage[];
    userJourneys: Array<{
      name: string;
      description: string;
      priority: 'critical' | 'high' | 'medium' | 'low';
      pagesInvolved: string[];
    }>;
    testableFunctionalities: string[];
    warnings: string[];
  };
  apiEndpoints: IApiEndpointSpec[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ITestPlan {
  _id: string;
  userId: string;
  projectId: string;
  agentExecutionId?: string;
  title: string;
  summary: string;
  targetUrl: string;
  userJourneys: Array<{
    name: string;
    description: string;
    priority: 'critical' | 'high' | 'medium' | 'low';
    entryPath: string;
    stepsOverview: string[];
  }>;
  scenarios: Array<{
    scenarioId: string;
    title: string;
    category: 'positive' | 'negative' | 'boundary' | 'form_validation' | 'navigation' | 'api_contract';
    priority: 'critical' | 'high' | 'medium' | 'low';
    rationale: string;
    targetPage: string;
  }>;
  status: 'draft' | 'approved' | 'superseded';
  createdAt: Date;
  updatedAt: Date;
}

export interface ITestStep {
  stepNumber: number;
  action:
    | 'navigate'
    | 'click'
    | 'fill'
    | 'select'
    | 'press'
    | 'wait'
    | 'assert_visible'
    | 'assert_text'
    | 'assert_url'
    | 'assert_title';
  targetSelector?: string;
  fallbackSelector?: string;
  inputValue?: string;
  expectedValue?: string;
  description: string;
}

export interface ITestCase {
  _id: string;
  userId: string;
  projectId: string;
  testPlanId?: string;
  caseCode: string;
  title: string;
  description: string;
  preconditions: string[];
  testType: 'ui' | 'api';
  category: 'positive' | 'negative' | 'boundary' | 'form_validation' | 'navigation' | 'api_contract';
  priority: 'critical' | 'high' | 'medium' | 'low';
  steps: ITestStep[];
  apiConfig?: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    url: string;
    headers?: Record<string, string>;
    queryParams?: Record<string, string>;
    body?: unknown;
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
    validatedInRunId?: string;
    suggestedAt: Date | string;
    status: 'pending' | 'approved' | 'rejected';
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface ITestRun {
  _id: string;
  runCode: string;
  userId: string;
  projectId: string | { _id: string; name: string; environment?: string; websiteUrl?: string };
  triggerType: 'all_approved' | 'selected' | 'single' | 'orchestrated';
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  durationMs: number;
  startedAt?: Date;
  completedAt?: Date;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ITestResult {
  _id: string;
  userId: string;
  projectId: string;
  testRunId: string;
  testCaseId?: string;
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
  networkFailures: Array<{
    url: string;
    method: string;
    status?: number;
    errorText: string;
  }>;
  screenshots: Array<{
    label: string;
    filename: string;
    capturedAt: Date | string;
  }>;
  apiResponse?: {
    statusCode: number;
    responseTimeMs: number;
    bodyPreview: string;
    schemaValid: boolean;
  };
  selfHealingProposal?: {
    stepNumber: number;
    failedSelector: string;
    suggestedSelector: string;
    reason: string;
    validated: boolean;
    status: 'pending' | 'approved' | 'rejected';
  };
  errorSummary?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IBugComment {
  _id?: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: Date | string;
}

export interface IBug {
  _id: string;
  bugCode: string;
  userId: string;
  projectId: string | { _id: string; name: string; environment?: string; websiteUrl?: string };
  testRunId?: string | { _id: string; runCode: string; createdAt?: Date };
  testResultIds: string[];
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
  signatureHash: string;
  source: 'ai_detected' | 'manual';
  comments: IBugComment[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IAgentStage {
  agentName: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'skipped';
  startedAt?: Date | string;
  completedAt?: Date | string;
  retryCount: number;
  outputSummary?: string;
  errorMessage?: string;
}

export interface IAgentExecution {
  _id: string;
  jobCode: string;
  userId: string;
  projectId: string | { _id: string; name: string };
  workflowType:
    | 'full_discovery'
    | 'website_analysis'
    | 'test_planning'
    | 'test_generation'
    | 'test_execution'
    | 'bug_analysis'
    | 'github_impact';
  currentStage: string;
  progressPercent: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  stages: IAgentStage[];
  inputPayload?: unknown;
  outputPayload?: unknown;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IIntegration {
  _id: string;
  userId: string;
  projectId?: string;
  provider: 'github' | 'api_credential';
  label: string;
  encryptedToken?: string;
  metadata: Record<string, unknown>;
  status: 'connected' | 'disconnected' | 'error';
  createdAt: Date;
  updatedAt: Date;
}

export interface INotification {
  _id: string;
  userId: string;
  projectId?: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: Date;
  updatedAt: Date;
}
