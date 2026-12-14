import {
  IAgentExecution,
  IApiEndpointSpec,
  IBug,
  IIntegration,
  INotification,
  IProject,
  ITestCase,
  ITestPlan,
  ITestResult,
  ITestRun,
  IUser
} from '../models';

type Row = Record<string, any>;

function toDate(val: unknown): Date {
  return val instanceof Date ? val : new Date(String(val));
}

function toOptDate(val: unknown): Date | undefined {
  return val ? toDate(val) : undefined;
}

export function mapUser(row: Row): IUser {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    role: row.role,
    jobTitle: row.job_title ?? undefined,
    themePreference: row.theme_preference ?? 'dark',
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function sanitizeEndpoints(endpoints: IApiEndpointSpec[] = [], includeSecrets = false): IApiEndpointSpec[] {
  return endpoints.map((ep) => {
    if (includeSecrets) return { ...ep };
    const { encryptedSecret: _ignored, ...safe } = ep;
    return safe;
  });
}

export function mapProject(row: Row, includeSecrets = false): IProject {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    name: row.name,
    websiteUrl: row.website_url,
    description: row.description ?? '',
    environment: row.environment,
    authorizationConfirmed: Boolean(row.authorization_confirmed),
    authorizationConfirmedAt: toDate(row.authorization_confirmed_at),
    status: row.status,
    latestAnalysis: row.latest_analysis ?? undefined,
    apiEndpoints: sanitizeEndpoints((row.api_endpoints as IApiEndpointSpec[]) || [], includeSecrets),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapTestPlan(row: Row): ITestPlan {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    projectId: String(row.project_id),
    agentExecutionId: row.agent_execution_id ? String(row.agent_execution_id) : undefined,
    title: row.title,
    summary: row.summary ?? '',
    targetUrl: row.target_url,
    userJourneys: row.user_journeys || [],
    scenarios: row.scenarios || [],
    status: row.status,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapTestCase(row: Row): ITestCase {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    projectId: String(row.project_id),
    testPlanId: row.test_plan_id ? String(row.test_plan_id) : undefined,
    caseCode: row.case_code,
    title: row.title,
    description: row.description,
    preconditions: row.preconditions || [],
    testType: row.test_type,
    category: row.category,
    priority: row.priority,
    steps: row.steps || [],
    apiConfig: row.api_config ?? undefined,
    expectedResult: row.expected_result,
    approvalStatus: row.approval_status,
    source: row.source,
    pendingHealing: row.pending_healing ?? undefined,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapTestRun(row: Row): ITestRun {
  const proj = row.projects;
  return {
    _id: String(row.id),
    runCode: row.run_code,
    userId: String(row.user_id),
    projectId: proj
      ? {
          _id: String(proj.id),
          name: proj.name,
          environment: proj.environment,
          websiteUrl: proj.website_url
        }
      : String(row.project_id),
    triggerType: row.trigger_type,
    status: row.status,
    totalTests: Number(row.total_tests || 0),
    passedTests: Number(row.passed_tests || 0),
    failedTests: Number(row.failed_tests || 0),
    skippedTests: Number(row.skipped_tests || 0),
    durationMs: Number(row.duration_ms || 0),
    startedAt: toOptDate(row.started_at),
    completedAt: toOptDate(row.completed_at),
    errorMessage: row.error_message ?? undefined,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapTestResult(row: Row): ITestResult {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    projectId: String(row.project_id),
    testRunId: String(row.test_run_id),
    testCaseId: row.test_case_id ? String(row.test_case_id) : undefined,
    caseCode: row.case_code,
    title: row.title,
    testType: row.test_type,
    status: row.status,
    durationMs: Number(row.duration_ms || 0),
    stepLogs: row.step_logs || [],
    consoleErrors: row.console_errors || [],
    networkFailures: row.network_failures || [],
    screenshots: row.screenshots || [],
    apiResponse: row.api_response ?? undefined,
    selfHealingProposal: row.self_healing_proposal ?? undefined,
    errorSummary: row.error_summary ?? undefined,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapBug(row: Row): IBug {
  const proj = row.projects;
  const run = row.test_runs;
  return {
    _id: String(row.id),
    bugCode: row.bug_code,
    userId: String(row.user_id),
    projectId: proj
      ? {
          _id: String(proj.id),
          name: proj.name,
          environment: proj.environment,
          websiteUrl: proj.website_url
        }
      : String(row.project_id),
    testRunId: run
      ? {
          _id: String(run.id),
          runCode: run.run_code,
          createdAt: toOptDate(run.created_at)
        }
      : row.test_run_id
      ? String(row.test_run_id)
      : undefined,
    testResultIds: row.test_result_ids || [],
    title: row.title,
    description: row.description,
    reproductionSteps: row.reproduction_steps || [],
    expectedBehavior: row.expected_behavior ?? '',
    actualBehavior: row.actual_behavior ?? '',
    aiSuggestedRootCause: row.ai_suggested_root_cause ?? undefined,
    severity: row.severity,
    priority: row.priority,
    status: row.status,
    screenshots: row.screenshots || [],
    logReferences: row.log_references || [],
    signatureHash: row.signature_hash ?? '',
    source: row.source,
    comments: row.comments || [],
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapAgentExecution(row: Row): IAgentExecution {
  const proj = row.projects;
  return {
    _id: String(row.id),
    jobCode: row.job_code,
    userId: String(row.user_id),
    projectId: proj ? { _id: String(proj.id), name: proj.name } : String(row.project_id),
    workflowType: row.workflow_type,
    currentStage: row.current_stage,
    progressPercent: Number(row.progress_percent || 0),
    status: row.status,
    stages: row.stages || [],
    inputPayload: row.input_payload ?? undefined,
    outputPayload: row.output_payload ?? undefined,
    errorMessage: row.error_message ?? undefined,
    startedAt: toOptDate(row.started_at),
    completedAt: toOptDate(row.completed_at),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapIntegration(row: Row, includeSecret = false): IIntegration {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    projectId: row.project_id ? String(row.project_id) : undefined,
    provider: row.provider,
    label: row.label ?? '',
    ...(includeSecret && row.encrypted_token ? { encryptedToken: row.encrypted_token } : {}),
    metadata: row.metadata || {},
    status: row.status,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}

export function mapNotification(row: Row): INotification {
  return {
    _id: String(row.id),
    userId: String(row.user_id),
    projectId: row.project_id ? String(row.project_id) : undefined,
    type: row.type,
    title: row.title,
    message: row.message,
    link: row.link ?? undefined,
    read: Boolean(row.read),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at)
  };
}
