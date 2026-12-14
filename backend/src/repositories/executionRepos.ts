import { DbClient } from '../config/supabase';
import {
  IAgentExecution,
  IAgentStage,
  IBug,
  IBugComment,
  ITestCase,
  ITestPlan,
  ITestResult,
  ITestRun
} from '../models';
import { throwIfDbError } from './dbError';
import { mapAgentExecution, mapBug, mapTestCase, mapTestPlan, mapTestResult, mapTestRun } from './mappers';

export const testPlanRepo = {
  async listByProject(db: DbClient, projectId: string, userId: string): Promise<ITestPlan[]> {
    const { data, error } = await db
      .from('test_plans')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    throwIfDbError(error, 'Failed to list test plans');
    return (data || []).map(mapTestPlan);
  },

  async countByProject(db: DbClient, projectId: string, userId: string): Promise<number> {
    const { count, error } = await db
      .from('test_plans')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId)
      .eq('user_id', userId);
    throwIfDbError(error, 'Failed to count test plans');
    return count ?? 0;
  },

  async findById(db: DbClient, id: string, projectId: string, userId: string): Promise<ITestPlan | null> {
    const { data, error } = await db
      .from('test_plans')
      .select('*')
      .eq('id', id)
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError(error, 'Failed to find test plan');
    return data ? mapTestPlan(data) : null;
  },

  async findLatestByProject(db: DbClient, projectId: string, userId: string): Promise<ITestPlan | null> {
    const { data, error } = await db
      .from('test_plans')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    throwIfDbError(error, 'Failed to find latest test plan');
    return data ? mapTestPlan(data) : null;
  },

  async supersedeDrafts(db: DbClient, projectId: string, userId: string): Promise<void> {
    const { error } = await db
      .from('test_plans')
      .update({ status: 'superseded' })
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .eq('status', 'draft');
    throwIfDbError(error, 'Failed to supersede draft test plans');
  },

  async create(
    db: DbClient,
    input: {
      userId: string;
      projectId: string;
      agentExecutionId?: string;
      title: string;
      summary?: string;
      targetUrl: string;
      userJourneys: ITestPlan['userJourneys'];
      scenarios: ITestPlan['scenarios'];
      status?: ITestPlan['status'];
    }
  ): Promise<ITestPlan> {
    const { data, error } = await db
      .from('test_plans')
      .insert({
        user_id: input.userId,
        project_id: input.projectId,
        agent_execution_id: input.agentExecutionId ?? null,
        title: input.title,
        summary: input.summary ?? '',
        target_url: input.targetUrl,
        user_journeys: input.userJourneys || [],
        scenarios: input.scenarios || [],
        status: input.status || 'draft'
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create test plan');
    return mapTestPlan(data);
  },

  async updateStatus(
    db: DbClient,
    id: string,
    userId: string,
    status: ITestPlan['status']
  ): Promise<ITestPlan | null> {
    const { data, error } = await db
      .from('test_plans')
      .update({ status })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to update test plan status');
    return data ? mapTestPlan(data) : null;
  }
};

export const testCaseRepo = {
  async list(
    db: DbClient,
    params: {
      projectId: string;
      userId: string;
      approvalStatus?: string;
      testType?: string;
      priority?: string;
      page?: number;
      limit?: number;
    }
  ): Promise<{ testCases: ITestCase[]; total: number }> {
    let query = db
      .from('test_cases')
      .select('*', { count: 'exact' })
      .eq('project_id', params.projectId)
      .eq('user_id', params.userId)
      .order('case_code', { ascending: true });

    if (params.approvalStatus) query = query.eq('approval_status', params.approvalStatus);
    if (params.testType) query = query.eq('test_type', params.testType);
    if (params.priority) query = query.eq('priority', params.priority);

    if (params.page && params.limit) {
      const from = (params.page - 1) * params.limit;
      query = query.range(from, from + params.limit - 1);
    }

    const { data, error, count } = await query;
    throwIfDbError(error, 'Failed to list test cases');
    return {
      testCases: (data || []).map(mapTestCase),
      total: count ?? 0
    };
  },

  async findById(db: DbClient, id: string, userId: string): Promise<ITestCase | null> {
    const { data, error } = await db
      .from('test_cases')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError(error, 'Failed to find test case');
    return data ? mapTestCase(data) : null;
  },

  async findApprovedForRun(
    db: DbClient,
    params: { projectId: string; userId: string; testCaseIds?: string[] }
  ): Promise<ITestCase[]> {
    let query = db
      .from('test_cases')
      .select('*')
      .eq('project_id', params.projectId)
      .eq('user_id', params.userId)
      .eq('approval_status', 'approved')
      .order('case_code', { ascending: true });

    if (params.testCaseIds && params.testCaseIds.length > 0) {
      query = query.in('id', params.testCaseIds);
    }

    const { data, error } = await query;
    throwIfDbError(error, 'Failed to load approved test cases');
    return (data || []).map(mapTestCase);
  },

  async findByIds(db: DbClient, ids: string[], projectId: string, userId: string): Promise<ITestCase[]> {
    if (ids.length === 0) return [];
    const { data, error } = await db
      .from('test_cases')
      .select('*')
      .in('id', ids)
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .order('case_code', { ascending: true });
    throwIfDbError(error, 'Failed to load test cases by IDs');
    return (data || []).map(mapTestCase);
  },

  async countByProject(db: DbClient, projectId: string): Promise<number> {
    const { count, error } = await db
      .from('test_cases')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId);
    throwIfDbError(error, 'Failed to count test cases');
    return count ?? 0;
  },

  async countByUser(db: DbClient, userId: string): Promise<number> {
    const { count, error } = await db
      .from('test_cases')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    throwIfDbError(error, 'Failed to count user test cases');
    return count ?? 0;
  },

  async countGroupedByProjectIds(db: DbClient, projectIds: string[]): Promise<Map<string, number>> {
    if (projectIds.length === 0) return new Map();
    const { data, error } = await db.from('test_cases').select('project_id').in('project_id', projectIds);
    throwIfDbError(error, 'Failed to aggregate test case counts');
    const counts = new Map<string, number>();
    for (const row of data || []) {
      const pid = String(row.project_id);
      counts.set(pid, (counts.get(pid) || 0) + 1);
    }
    return counts;
  },

  async create(
    db: DbClient,
    input: {
      userId: string;
      projectId: string;
      testPlanId?: string;
      caseCode: string;
      title: string;
      description: string;
      preconditions?: string[];
      testType?: ITestCase['testType'];
      category?: ITestCase['category'];
      priority?: ITestCase['priority'];
      steps?: ITestCase['steps'];
      apiConfig?: ITestCase['apiConfig'];
      expectedResult: string;
      approvalStatus?: ITestCase['approvalStatus'];
      source?: ITestCase['source'];
    }
  ): Promise<ITestCase> {
    const { data, error } = await db
      .from('test_cases')
      .insert({
        user_id: input.userId,
        project_id: input.projectId,
        test_plan_id: input.testPlanId ?? null,
        case_code: input.caseCode,
        title: input.title,
        description: input.description,
        preconditions: input.preconditions || [],
        test_type: input.testType || 'ui',
        category: input.category || 'positive',
        priority: input.priority || 'medium',
        steps: input.steps || [],
        api_config: input.apiConfig ?? null,
        expected_result: input.expectedResult,
        approval_status: input.approvalStatus || 'pending_review',
        source: input.source || 'ai_generated'
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create test case');
    return mapTestCase(data);
  },

  async update(
    db: DbClient,
    id: string,
    userId: string,
    patch: Partial<{
      title: string;
      description: string;
      preconditions: string[];
      testType: ITestCase['testType'];
      category: ITestCase['category'];
      priority: ITestCase['priority'];
      steps: ITestCase['steps'];
      apiConfig: ITestCase['apiConfig'];
      expectedResult: string;
      approvalStatus: ITestCase['approvalStatus'];
      pendingHealing: ITestCase['pendingHealing'];
    }>
  ): Promise<ITestCase | null> {
    const updates: Record<string, unknown> = {};
    if (patch.title !== undefined) updates.title = patch.title;
    if (patch.description !== undefined) updates.description = patch.description;
    if (patch.preconditions !== undefined) updates.preconditions = patch.preconditions;
    if (patch.testType !== undefined) updates.test_type = patch.testType;
    if (patch.category !== undefined) updates.category = patch.category;
    if (patch.priority !== undefined) updates.priority = patch.priority;
    if (patch.steps !== undefined) updates.steps = patch.steps;
    if (patch.apiConfig !== undefined) updates.api_config = patch.apiConfig;
    if (patch.expectedResult !== undefined) updates.expected_result = patch.expectedResult;
    if (patch.approvalStatus !== undefined) updates.approval_status = patch.approvalStatus;
    if (patch.pendingHealing !== undefined) updates.pending_healing = patch.pendingHealing;

    const { data, error } = await db
      .from('test_cases')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to update test case');
    return data ? mapTestCase(data) : null;
  },

  async bulkApprove(
    db: DbClient,
    params: { projectId: string; userId: string; testCaseIds?: string[] }
  ): Promise<number> {
    let query = db
      .from('test_cases')
      .update({ approval_status: 'approved' })
      .eq('project_id', params.projectId)
      .eq('user_id', params.userId);

    if (params.testCaseIds && params.testCaseIds.length > 0) {
      query = query.in('id', params.testCaseIds);
    } else {
      query = query.eq('approval_status', 'pending_review');
    }

    const { data, error } = await query.select('id');
    throwIfDbError(error, 'Failed to bulk approve test cases');
    return data?.length ?? 0;
  },

  async delete(db: DbClient, id: string, userId: string): Promise<boolean> {
    const { data, error } = await db
      .from('test_cases')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    throwIfDbError(error, 'Failed to delete test case');
    return Boolean(data);
  }
};

export const testRunRepo = {
  async list(
    db: DbClient,
    params: { userId: string; projectId?: string; page: number; limit: number }
  ): Promise<{ testRuns: ITestRun[]; total: number }> {
    const from = (params.page - 1) * params.limit;
    const to = from + params.limit - 1;

    let query = db
      .from('test_runs')
      .select('*, projects(id, name, environment, website_url)', { count: 'exact' })
      .eq('user_id', params.userId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.projectId) query = query.eq('project_id', params.projectId);

    const { data, error, count } = await query;
    throwIfDbError(error, 'Failed to list test runs');
    return {
      testRuns: (data || []).map(mapTestRun),
      total: count ?? 0
    };
  },

  async listAllByUser(db: DbClient, userId: string): Promise<ITestRun[]> {
    const { data, error } = await db
      .from('test_runs')
      .select('*, projects(id, name, environment, website_url)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    throwIfDbError(error, 'Failed to list user test runs');
    return (data || []).map(mapTestRun);
  },

  async findById(db: DbClient, runId: string, userId: string, includeProject = false): Promise<ITestRun | null> {
    const selectCols = includeProject ? '*, projects(id, name, environment, website_url)' : '*';
    const { data, error } = await db
      .from('test_runs')
      .select(selectCols)
      .eq('id', runId)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError(error, 'Failed to load test run');
    return data ? mapTestRun(data) : null;
  },

  async findLatestByProject(db: DbClient, projectId: string, userId: string): Promise<ITestRun | null> {
    const { data, error } = await db
      .from('test_runs')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    throwIfDbError(error, 'Failed to load latest test run');
    return data ? mapTestRun(data) : null;
  },

  async countByProject(db: DbClient, projectId: string, userId: string): Promise<number> {
    const { count, error } = await db
      .from('test_runs')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId)
      .eq('user_id', userId);
    throwIfDbError(error, 'Failed to count test runs');
    return count ?? 0;
  },

  async findPreviousForProject(
    db: DbClient,
    projectId: string,
    userId: string,
    beforeDate: Date
  ): Promise<ITestRun | null> {
    const { data, error } = await db
      .from('test_runs')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .lt('created_at', beforeDate.toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    throwIfDbError(error, 'Failed to load previous test run');
    return data ? mapTestRun(data) : null;
  },

  async create(
    db: DbClient,
    input: {
      runCode: string;
      userId: string;
      projectId: string;
      triggerType: ITestRun['triggerType'];
      status: ITestRun['status'];
      totalTests: number;
    }
  ): Promise<ITestRun> {
    const { data, error } = await db
      .from('test_runs')
      .insert({
        run_code: input.runCode,
        user_id: input.userId,
        project_id: input.projectId,
        trigger_type: input.triggerType,
        status: input.status,
        total_tests: input.totalTests
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create test run');
    return mapTestRun(data);
  },

  async update(
    db: DbClient,
    runId: string,
    patch: Partial<{
      status: ITestRun['status'];
      passedTests: number;
      failedTests: number;
      skippedTests: number;
      durationMs: number;
      startedAt: Date;
      completedAt: Date;
      errorMessage: string;
    }>
  ): Promise<ITestRun | null> {
    const updates: Record<string, unknown> = {};
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.passedTests !== undefined) updates.passed_tests = patch.passedTests;
    if (patch.failedTests !== undefined) updates.failed_tests = patch.failedTests;
    if (patch.skippedTests !== undefined) updates.skipped_tests = patch.skippedTests;
    if (patch.durationMs !== undefined) updates.duration_ms = patch.durationMs;
    if (patch.startedAt !== undefined) updates.started_at = patch.startedAt.toISOString();
    if (patch.completedAt !== undefined) updates.completed_at = patch.completedAt.toISOString();
    if (patch.errorMessage !== undefined) updates.error_message = patch.errorMessage;

    const { data, error } = await db.from('test_runs').update(updates).eq('id', runId).select('*').maybeSingle();
    throwIfDbError(error, 'Failed to update test run');
    return data ? mapTestRun(data) : null;
  },

  async delete(db: DbClient, runId: string, userId: string): Promise<void> {
    const { error } = await db.from('test_runs').delete().eq('id', runId).eq('user_id', userId);
    throwIfDbError(error, 'Failed to delete test run');
  },

  async recoverStaleRuns(db: DbClient, now: Date): Promise<number> {
    const { data, error } = await db
      .from('test_runs')
      .update({
        status: 'failed',
        error_message: 'Test run was interrupted by server shutdown or restart.',
        completed_at: now.toISOString()
      })
      .in('status', ['queued', 'running'])
      .select('id');
    throwIfDbError(error, 'Failed to recover stale test runs');
    return data?.length ?? 0;
  }
};

export const testResultRepo = {
  async findByRun(db: DbClient, testRunId: string, userId: string): Promise<ITestResult[]> {
    const { data, error } = await db
      .from('test_results')
      .select('*')
      .eq('test_run_id', testRunId)
      .eq('user_id', userId)
      .order('case_code', { ascending: true });
    throwIfDbError(error, 'Failed to list test results');
    return (data || []).map(mapTestResult);
  },

  async findByProjectScreenshots(db: DbClient, projectId: string, userId: string): Promise<string[]> {
    const { data, error } = await db
      .from('test_results')
      .select('screenshots')
      .eq('project_id', projectId)
      .eq('user_id', userId);
    throwIfDbError(error, 'Failed to collect project screenshots');
    const filenames: string[] = [];
    for (const row of data || []) {
      const shots = (row.screenshots as Array<{ filename?: string }>) || [];
      for (const s of shots) {
        if (s.filename) filenames.push(s.filename);
      }
    }
    return filenames;
  },

  async ownsScreenshot(db: DbClient, userId: string, filename: string): Promise<boolean> {
    const { data, error } = await db
      .from('test_results')
      .select('id')
      .eq('user_id', userId)
      .contains('screenshots', JSON.stringify([{ filename }]))
      .limit(1);
    throwIfDbError(error, 'Failed to verify screenshot ownership');
    return (data?.length ?? 0) > 0;
  },

  async create(
    db: DbClient,
    input: {
      userId: string;
      projectId: string;
      testRunId: string;
      testCaseId: string;
      caseCode: string;
      title: string;
      testType: ITestResult['testType'];
      status: ITestResult['status'];
      durationMs: number;
      stepLogs: ITestResult['stepLogs'];
      consoleErrors: string[];
      networkFailures: ITestResult['networkFailures'];
      screenshots: ITestResult['screenshots'];
      apiResponse?: ITestResult['apiResponse'];
      selfHealingProposal?: ITestResult['selfHealingProposal'];
      errorSummary?: string;
    }
  ): Promise<ITestResult> {
    const { data, error } = await db
      .from('test_results')
      .insert({
        user_id: input.userId,
        project_id: input.projectId,
        test_run_id: input.testRunId,
        test_case_id: input.testCaseId,
        case_code: input.caseCode,
        title: input.title,
        test_type: input.testType,
        status: input.status,
        duration_ms: input.durationMs,
        step_logs: input.stepLogs || [],
        console_errors: input.consoleErrors || [],
        network_failures: input.networkFailures || [],
        screenshots: input.screenshots || [],
        api_response: input.apiResponse ?? null,
        self_healing_proposal: input.selfHealingProposal ?? null,
        error_summary: input.errorSummary ?? null
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to save test result');
    return mapTestResult(data);
  }
};

export const bugRepo = {
  async list(
    db: DbClient,
    params: {
      userId: string;
      projectId?: string;
      severity?: string;
      status?: string;
      search?: string;
      page: number;
      limit: number;
    }
  ): Promise<{ bugs: IBug[]; total: number }> {
    const from = (params.page - 1) * params.limit;
    const to = from + params.limit - 1;

    let query = db
      .from('bugs')
      .select('*, projects(id, name, environment, website_url)', { count: 'exact' })
      .eq('user_id', params.userId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.projectId) query = query.eq('project_id', params.projectId);
    if (params.severity) query = query.eq('severity', params.severity);
    if (params.status) query = query.eq('status', params.status);
    if (params.search) {
      const safe = params.search.replace(/[,%()]/g, ' ').trim();
      if (safe) {
        query = query.or(`title.ilike.%${safe}%,bug_code.ilike.%${safe}%,description.ilike.%${safe}%`);
      }
    }

    const { data, error, count } = await query;
    throwIfDbError(error, 'Failed to list bugs');
    return {
      bugs: (data || []).map(mapBug),
      total: count ?? 0
    };
  },

  async findById(db: DbClient, id: string, userId: string): Promise<IBug | null> {
    const { data, error } = await db
      .from('bugs')
      .select('*, projects(id, name, environment, website_url), test_runs(id, run_code, created_at)')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError(error, 'Failed to load bug');
    return data ? mapBug(data) : null;
  },

  async listByRun(db: DbClient, testRunId: string, userId: string): Promise<IBug[]> {
    const { data, error } = await db
      .from('bugs')
      .select('*')
      .eq('test_run_id', testRunId)
      .eq('user_id', userId)
      .order('severity', { ascending: true });
    throwIfDbError(error, 'Failed to list bugs for test run');
    return (data || []).map(mapBug);
  },

  async listSeveritiesByUser(db: DbClient, userId: string): Promise<Array<{ severity: string }>> {
    const { data, error } = await db.from('bugs').select('severity').eq('user_id', userId);
    throwIfDbError(error, 'Failed to aggregate bug severities');
    return (data || []) as Array<{ severity: string }>;
  },

  async countByProject(db: DbClient, projectId: string): Promise<number> {
    const { count, error } = await db
      .from('bugs')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId);
    throwIfDbError(error, 'Failed to count project bugs');
    return count ?? 0;
  },

  async countOpenByProject(db: DbClient, projectId: string, userId: string): Promise<number> {
    const { count, error } = await db
      .from('bugs')
      .select('id', { count: 'exact', head: true })
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .in('status', ['open', 'in_progress', 'reopened']);
    throwIfDbError(error, 'Failed to count open bugs');
    return count ?? 0;
  },

  async countOpenGroupedByProjectIds(db: DbClient, projectIds: string[]): Promise<Map<string, number>> {
    if (projectIds.length === 0) return new Map();
    const { data, error } = await db
      .from('bugs')
      .select('project_id')
      .in('project_id', projectIds)
      .in('status', ['open', 'in_progress', 'reopened']);
    throwIfDbError(error, 'Failed to aggregate open bugs');
    const counts = new Map<string, number>();
    for (const row of data || []) {
      const pid = String(row.project_id);
      counts.set(pid, (counts.get(pid) || 0) + 1);
    }
    return counts;
  },

  async findOpenByKeyword(db: DbClient, projectId: string, keyword?: string): Promise<IBug[]> {
    let query = db
      .from('bugs')
      .select('*')
      .eq('project_id', projectId)
      .in('status', ['open', 'in_progress', 'reopened'])
      .limit(20);
    if (keyword) {
      const safe = keyword.replace(/[,%()]/g, ' ').trim();
      if (safe) query = query.ilike('title', `%${safe}%`);
    }
    const { data, error } = await query;
    throwIfDbError(error, 'Failed to search open bugs');
    return (data || []).map(mapBug);
  },

  async findOpenBySignature(db: DbClient, projectId: string, signatureHash: string): Promise<IBug | null> {
    const { data, error } = await db
      .from('bugs')
      .select('*')
      .eq('project_id', projectId)
      .eq('signature_hash', signatureHash)
      .in('status', ['open', 'in_progress', 'reopened'])
      .limit(1)
      .maybeSingle();
    throwIfDbError(error, 'Failed to check duplicate bug signature');
    return data ? mapBug(data) : null;
  },

  async create(
    db: DbClient,
    input: {
      bugCode: string;
      userId: string;
      projectId: string;
      testRunId?: string;
      testResultIds?: string[];
      title: string;
      description: string;
      reproductionSteps?: string[];
      expectedBehavior?: string;
      actualBehavior?: string;
      aiSuggestedRootCause?: string;
      severity?: IBug['severity'];
      priority?: IBug['priority'];
      status?: IBug['status'];
      screenshots?: string[];
      logReferences?: string[];
      signatureHash: string;
      source?: IBug['source'];
    }
  ): Promise<IBug> {
    const { data, error } = await db
      .from('bugs')
      .insert({
        bug_code: input.bugCode,
        user_id: input.userId,
        project_id: input.projectId,
        test_run_id: input.testRunId ?? null,
        test_result_ids: input.testResultIds || [],
        title: input.title,
        description: input.description,
        reproduction_steps: input.reproductionSteps || [],
        expected_behavior: input.expectedBehavior || '',
        actual_behavior: input.actualBehavior || '',
        ai_suggested_root_cause: input.aiSuggestedRootCause ?? null,
        severity: input.severity || 'medium',
        priority: input.priority || 'p2',
        status: input.status || 'open',
        screenshots: input.screenshots || [],
        log_references: input.logReferences || [],
        signature_hash: input.signatureHash,
        source: input.source || 'ai_detected',
        comments: []
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create bug');
    return mapBug(data);
  },

  async update(
    db: DbClient,
    id: string,
    userId: string,
    patch: Partial<{
      title: string;
      description: string;
      reproductionSteps: string[];
      expectedBehavior: string;
      actualBehavior: string;
      severity: IBug['severity'];
      priority: IBug['priority'];
      status: IBug['status'];
      testResultIds: string[];
      screenshots: string[];
      comments: IBugComment[];
    }>
  ): Promise<IBug | null> {
    const updates: Record<string, unknown> = {};
    if (patch.title !== undefined) updates.title = patch.title;
    if (patch.description !== undefined) updates.description = patch.description;
    if (patch.reproductionSteps !== undefined) updates.reproduction_steps = patch.reproductionSteps;
    if (patch.expectedBehavior !== undefined) updates.expected_behavior = patch.expectedBehavior;
    if (patch.actualBehavior !== undefined) updates.actual_behavior = patch.actualBehavior;
    if (patch.severity !== undefined) updates.severity = patch.severity;
    if (patch.priority !== undefined) updates.priority = patch.priority;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.testResultIds !== undefined) updates.test_result_ids = patch.testResultIds;
    if (patch.screenshots !== undefined) updates.screenshots = patch.screenshots;
    if (patch.comments !== undefined) updates.comments = patch.comments;

    const { data, error } = await db
      .from('bugs')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to update bug');
    return data ? mapBug(data) : null;
  }
};

export const agentExecutionRepo = {
  async list(
    db: DbClient,
    params: { userId: string; projectId?: string; page: number; limit: number }
  ): Promise<{ executions: IAgentExecution[]; total: number }> {
    const from = (params.page - 1) * params.limit;
    const to = from + params.limit - 1;

    let query = db
      .from('agent_executions')
      .select('*, projects(id, name)', { count: 'exact' })
      .eq('user_id', params.userId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.projectId) query = query.eq('project_id', params.projectId);

    const { data, error, count } = await query;
    throwIfDbError(error, 'Failed to list agent executions');
    return {
      executions: (data || []).map(mapAgentExecution),
      total: count ?? 0
    };
  },

  async findById(db: DbClient, id: string, userId?: string): Promise<IAgentExecution | null> {
    let query = db.from('agent_executions').select('*').eq('id', id);
    if (userId) query = query.eq('user_id', userId);
    const { data, error } = await query.maybeSingle();
    throwIfDbError(error, 'Failed to load agent execution');
    return data ? mapAgentExecution(data) : null;
  },

  async findActiveForProject(
    db: DbClient,
    projectId: string,
    userId: string,
    workflowType?: IAgentExecution['workflowType']
  ): Promise<IAgentExecution | null> {
    let query = db
      .from('agent_executions')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .in('status', ['queued', 'running']);
    if (workflowType) query = query.eq('workflow_type', workflowType);

    const { data, error } = await query.limit(1).maybeSingle();
    throwIfDbError(error, 'Failed to check active agent jobs');
    return data ? mapAgentExecution(data) : null;
  },

  async create(
    db: DbClient,
    input: {
      jobCode: string;
      userId: string;
      projectId: string;
      workflowType: IAgentExecution['workflowType'];
      currentStage: string;
      progressPercent: number;
      status: IAgentExecution['status'];
      stages: IAgentStage[];
      inputPayload?: unknown;
    }
  ): Promise<IAgentExecution> {
    const { data, error } = await db
      .from('agent_executions')
      .insert({
        job_code: input.jobCode,
        user_id: input.userId,
        project_id: input.projectId,
        workflow_type: input.workflowType,
        current_stage: input.currentStage,
        progress_percent: input.progressPercent,
        status: input.status,
        stages: input.stages,
        input_payload: input.inputPayload ?? null
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create agent execution');
    return mapAgentExecution(data);
  },

  async update(
    db: DbClient,
    id: string,
    patch: Partial<{
      currentStage: string;
      progressPercent: number;
      status: IAgentExecution['status'];
      stages: IAgentStage[];
      outputPayload: unknown;
      errorMessage: string;
      startedAt: Date;
      completedAt: Date;
    }>
  ): Promise<IAgentExecution | null> {
    const updates: Record<string, unknown> = {};
    if (patch.currentStage !== undefined) updates.current_stage = patch.currentStage;
    if (patch.progressPercent !== undefined) updates.progress_percent = patch.progressPercent;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.stages !== undefined) updates.stages = patch.stages;
    if (patch.outputPayload !== undefined) updates.output_payload = patch.outputPayload;
    if (patch.errorMessage !== undefined) updates.error_message = patch.errorMessage;
    if (patch.startedAt !== undefined) updates.started_at = patch.startedAt.toISOString();
    if (patch.completedAt !== undefined) updates.completed_at = patch.completedAt.toISOString();

    const { data, error } = await db.from('agent_executions').update(updates).eq('id', id).select('*').maybeSingle();
    throwIfDbError(error, 'Failed to update agent execution');
    return data ? mapAgentExecution(data) : null;
  },

  async recoverStaleExecutions(db: DbClient, now: Date): Promise<number> {
    const { data, error } = await db
      .from('agent_executions')
      .update({
        status: 'failed',
        current_stage: 'Interrupted by server restart',
        error_message: 'Job was interrupted by server shutdown or restart before completion.',
        completed_at: now.toISOString()
      })
      .in('status', ['queued', 'running'])
      .select('id');
    throwIfDbError(error, 'Failed to recover stale agent executions');
    return data?.length ?? 0;
  }
};
