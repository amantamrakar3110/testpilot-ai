import crypto from 'crypto';
import { Browser } from 'playwright';
import { runAiApiTestCaseGeneratorAgent, runApiTestingAgent } from '../agents/apiTestingAgent';
import { launchIsolatedBrowser } from '../agents/browserLauncher';
import { runBugAnalystAgent } from '../agents/bugAnalystAgent';
import { isGeminiConfigured } from '../agents/geminiClient';
import { runTestCaseGeneratorAgent } from '../agents/testCaseGeneratorAgent';
import { runTestPlannerAgent } from '../agents/testPlannerAgent';
import { runUiTestingAgent } from '../agents/uiTestingAgent';
import { runWebsiteAnalysisAgent } from '../agents/websiteAnalysisAgent';
import { logger } from '../config/logger';
import {
  createSupabaseUserClient,
  DbClient,
  getSupabaseAdminClient,
  hasSupabaseAdmin
} from '../config/supabase';
import { IAgentExecution, IAgentStage } from '../models';
import {
  agentExecutionRepo,
  notificationRepo,
  projectRepo,
  testCaseRepo,
  testPlanRepo,
  testResultRepo,
  testRunRepo
} from '../repositories';
import { AppError } from '../utils/appError';
import { BackgroundJobPayload, cancelActiveJob, enqueueBackgroundJob, registerJobProcessor } from '../workers/jobRunner';

async function withRetries<T>(fn: () => Promise<T>, maxRetries = 1, onRetry?: (attempt: number) => void): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (err instanceof AppError && [400, 401, 403, 404, 499, 503].includes(err.statusCode)) {
        throw err;
      }
      if (attempt < maxRetries) {
        onRetry?.(attempt + 1);
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

function buildInitialStages(workflowType: IAgentExecution['workflowType']): IAgentStage[] {
  switch (workflowType) {
    case 'website_analysis':
      return [{ agentName: 'Website Analysis Agent', status: 'pending', retryCount: 0 }];
    case 'test_planning':
      return [{ agentName: 'Test Planner Agent', status: 'pending', retryCount: 0 }];
    case 'test_generation':
      return [{ agentName: 'Test Case Generator Agent', status: 'pending', retryCount: 0 }];
    case 'full_discovery':
      return [
        { agentName: 'Website Analysis Agent', status: 'pending', retryCount: 0 },
        { agentName: 'Test Planner Agent', status: 'pending', retryCount: 0 },
        { agentName: 'Test Case Generator Agent', status: 'pending', retryCount: 0 }
      ];
    case 'test_execution':
      return [
        { agentName: 'UI & API Testing Agents', status: 'pending', retryCount: 0 },
        { agentName: 'Bug Analyst & Report Agent', status: 'pending', retryCount: 0 }
      ];
    default:
      return [{ agentName: workflowType, status: 'pending', retryCount: 0 }];
  }
}

function resolveWorkerDb(payload: BackgroundJobPayload): DbClient {
  if (hasSupabaseAdmin()) {
    return getSupabaseAdminClient();
  }
  if (payload.accessToken) {
    return createSupabaseUserClient(payload.accessToken);
  }
  return getSupabaseAdminClient();
}

async function processJob(payload: BackgroundJobPayload, signal: AbortSignal): Promise<void> {
  const db = resolveWorkerDb(payload);
  const execution = await agentExecutionRepo.findById(db, payload.executionId);
  if (!execution || execution.status === 'cancelled') return;

  const stages = [...execution.stages];
  await agentExecutionRepo.update(db, execution._id, {
    status: 'running',
    startedAt: new Date()
  });

  const project = await projectRepo.findById(db, payload.projectId, payload.userId, true);
  if (!project) {
    await agentExecutionRepo.update(db, execution._id, {
      status: 'failed',
      errorMessage: 'Project not found',
      completedAt: new Date()
    });
    return;
  }

  const updateStage = async (index: number, patch: Partial<IAgentStage>, progressPercent: number, currentStage: string) => {
    if (stages[index]) {
      Object.assign(stages[index], patch);
    }
    await agentExecutionRepo.update(db, execution._id, {
      stages,
      progressPercent,
      currentStage
    });
  };

  let outputPayload: unknown = execution.outputPayload;

  try {
    if (execution.workflowType === 'website_analysis' || execution.workflowType === 'full_discovery') {
      await updateStage(0, { status: 'running', startedAt: new Date().toISOString() }, 15, 'Website Analysis Agent');
      const analysis = await withRetries(
        () => runWebsiteAnalysisAgent(project.websiteUrl, signal),
        1,
        (retryCount) => {
          if (stages[0]) stages[0].retryCount = retryCount;
        }
      );

      project.latestAnalysis = analysis;
      await projectRepo.update(db, project._id, payload.userId, { latestAnalysis: analysis });

      await updateStage(
        0,
        {
          status: 'completed',
          completedAt: new Date().toISOString(),
          outputSummary: `Discovered ${analysis.pagesDiscovered.length} pages and ${analysis.userJourneys.length} journeys`
        },
        execution.workflowType === 'website_analysis' ? 100 : 38,
        execution.workflowType === 'website_analysis' ? 'Completed' : 'Test Planner Agent'
      );

      if (execution.workflowType === 'full_discovery') {
        if (signal.aborted) throw new AppError('Cancelled by user', 499, 'JOB_CANCELLED');
        if (!isGeminiConfigured()) {
          throw new AppError(
            'Website analysis succeeded, but GEMINI_API_KEY is not configured for Test Planner and Test Case Generator agents.',
            503,
            'GEMINI_NOT_CONFIGURED'
          );
        }

        await updateStage(1, { status: 'running', startedAt: new Date().toISOString() }, 50, 'Test Planner Agent');
        const plan = await withRetries(() =>
          runTestPlannerAgent({ db, project, userId: payload.userId, agentExecutionId: execution._id })
        );
        await updateStage(
          1,
          {
            status: 'completed',
            completedAt: new Date().toISOString(),
            outputSummary: `Created Test Plan "${plan.title}" with ${plan.scenarios.length} scenarios`
          },
          70,
          'Test Case Generator Agent'
        );

        if (signal.aborted) throw new AppError('Cancelled by user', 499, 'JOB_CANCELLED');
        await updateStage(2, { status: 'running', startedAt: new Date().toISOString() }, 80, 'Test Case Generator Agent');
        const uiCases = await withRetries(() =>
          runTestCaseGeneratorAgent({ db, project, testPlan: plan, userId: payload.userId })
        );
        const apiCases =
          project.apiEndpoints && project.apiEndpoints.length > 0
            ? await withRetries(() => runAiApiTestCaseGeneratorAgent({ db, project, userId: payload.userId }))
            : [];
        const totalGenerated = uiCases.length + apiCases.length;
        await updateStage(
          2,
          {
            status: 'completed',
            completedAt: new Date().toISOString(),
            outputSummary: `Generated ${totalGenerated} test cases (${uiCases.length} UI, ${apiCases.length} API) awaiting review`
          },
          100,
          'Completed'
        );
        outputPayload = { testPlanId: plan._id, generatedCount: totalGenerated };
      }
    } else if (execution.workflowType === 'test_planning') {
      await updateStage(0, { status: 'running', startedAt: new Date().toISOString() }, 40, 'Test Planner Agent');
      const plan = await withRetries(() =>
        runTestPlannerAgent({ db, project, userId: payload.userId, agentExecutionId: execution._id })
      );
      await updateStage(
        0,
        {
          status: 'completed',
          completedAt: new Date().toISOString(),
          outputSummary: `Created plan with ${plan.scenarios.length} scenarios`
        },
        100,
        'Completed'
      );
      outputPayload = { testPlanId: plan._id };
    } else if (execution.workflowType === 'test_generation') {
      const input = (execution.inputPayload || {}) as { testPlanId?: string };
      const plan = input.testPlanId
        ? await testPlanRepo.findById(db, input.testPlanId, project._id, payload.userId)
        : await testPlanRepo.findLatestByProject(db, project._id, payload.userId);
      if (!plan) {
        throw new AppError('No Test Plan found for this project. Run Test Planner first.', 400, 'TEST_PLAN_REQUIRED');
      }
      await updateStage(0, { status: 'running', startedAt: new Date().toISOString() }, 45, 'Test Case Generator Agent');
      const cases = await withRetries(() =>
        runTestCaseGeneratorAgent({ db, project, testPlan: plan, userId: payload.userId })
      );
      await updateStage(
        0,
        { status: 'completed', completedAt: new Date().toISOString(), outputSummary: `Generated ${cases.length} test cases` },
        100,
        'Completed'
      );
      outputPayload = { generatedCount: cases.length };
    } else if (execution.workflowType === 'test_execution') {
      const input = (execution.inputPayload || {}) as { testRunId: string; testCaseIds: string[] };
      let testRun = await testRunRepo.findById(db, input.testRunId, payload.userId);
      if (!testRun) throw new AppError('TestRun record not found', 404, 'NOT_FOUND');

      const runStartedAt = new Date();
      testRun = (await testRunRepo.update(db, testRun._id, {
        status: 'running',
        startedAt: runStartedAt
      }))!;

      await updateStage(0, { status: 'running', startedAt: new Date().toISOString() }, 20, 'UI & API Testing Agents');

      const testCases = await testCaseRepo.findByIds(db, input.testCaseIds, project._id, payload.userId);

      let passed = 0;
      let failed = 0;
      let skipped = 0;
      const failedResults = [];
      let runCancelled = false;

      const hasUiTests = testCases.some((tc) => tc.testType !== 'api');
      let sharedBrowser: Browser | undefined;
      if (hasUiTests) {
        sharedBrowser = await launchIsolatedBrowser();
      }

      try {
        for (let i = 0; i < testCases.length; i++) {
          const tc = testCases[i];
          if (signal.aborted) {
            skipped += testCases.length - i;
            runCancelled = true;
            break;
          }

          const resultData =
            tc.testType === 'api'
              ? await runApiTestingAgent(tc, project)
              : await runUiTestingAgent({
                  db,
                  testCase: tc,
                  project,
                  runCode: testRun.runCode,
                  abortSignal: signal,
                  sharedBrowser
                });

          if (resultData.status === 'passed') passed++;
          else if (resultData.status === 'skipped') skipped++;
          else failed++;

          const savedResult = await testResultRepo.create(db, {
            userId: payload.userId,
            projectId: project._id,
            testRunId: testRun._id,
            testCaseId: tc._id,
            caseCode: tc.caseCode,
            title: tc.title,
            testType: tc.testType,
            status: resultData.status,
            durationMs: resultData.durationMs,
            stepLogs: resultData.stepLogs,
            consoleErrors: 'consoleErrors' in resultData ? resultData.consoleErrors : [],
            networkFailures: 'networkFailures' in resultData ? resultData.networkFailures : [],
            screenshots: 'screenshots' in resultData ? resultData.screenshots : [],
            apiResponse: 'apiResponse' in resultData ? resultData.apiResponse : undefined,
            selfHealingProposal: 'selfHealingProposal' in resultData ? resultData.selfHealingProposal : undefined,
            errorSummary: resultData.errorSummary
          });

          if ('selfHealingProposal' in resultData && resultData.selfHealingProposal) {
            await testCaseRepo.update(db, tc._id, payload.userId, {
              pendingHealing: {
                stepNumber: resultData.selfHealingProposal.stepNumber,
                originalSelector: resultData.selfHealingProposal.failedSelector,
                suggestedSelector: resultData.selfHealingProposal.suggestedSelector,
                reason: resultData.selfHealingProposal.reason,
                validatedInRunId: testRun._id,
                suggestedAt: new Date().toISOString(),
                status: 'pending'
              }
            });
          }

          if (resultData.status === 'failed' || resultData.status === 'error') {
            failedResults.push(savedResult);
          }

          const pct = Math.min(75, 20 + Math.round(((i + 1) / Math.max(1, testCases.length)) * 55));
          await agentExecutionRepo.update(db, execution._id, { progressPercent: pct });
        }
      } finally {
        if (sharedBrowser) {
          await sharedBrowser.close();
        }
      }

      const completedAt = new Date();
      testRun = (await testRunRepo.update(db, testRun._id, {
        passedTests: passed,
        failedTests: failed,
        skippedTests: skipped,
        completedAt,
        durationMs: completedAt.getTime() - runStartedAt.getTime(),
        status: runCancelled ? 'cancelled' : 'completed'
      }))!;

      await updateStage(
        0,
        {
          status: signal.aborted ? 'cancelled' : 'completed',
          completedAt: new Date().toISOString(),
          outputSummary: `Passed: ${passed}, Failed: ${failed}, Skipped: ${skipped}`
        },
        80,
        'Bug Analyst & Report Agent'
      );

      if (!signal.aborted && failedResults.length > 0) {
        await updateStage(1, { status: 'running', startedAt: new Date().toISOString() }, 88, 'Bug Analyst & Report Agent');
        const bugs = await runBugAnalystAgent({
          db,
          project,
          testRun,
          failedResults,
          userId: payload.userId
        });
        await updateStage(
          1,
          {
            status: 'completed',
            completedAt: new Date().toISOString(),
            outputSummary: `Processed ${failedResults.length} failure(s) into ${bugs.length} bug report(s)`
          },
          100,
          'Completed'
        );
      } else {
        await updateStage(
          1,
          { status: 'skipped', completedAt: new Date().toISOString(), outputSummary: 'No failures to analyze' },
          100,
          'Completed'
        );
      }

      outputPayload = { testRunId: testRun._id, passed, failed, skipped };
    }

    const finalStatus = signal.aborted ? 'cancelled' : 'completed';
    const finalStage = signal.aborted ? 'Cancelled' : 'Completed';
    await agentExecutionRepo.update(db, execution._id, {
      status: finalStatus,
      progressPercent: signal.aborted ? execution.progressPercent : 100,
      currentStage: finalStage,
      outputPayload,
      completedAt: new Date()
    });

    await notificationRepo.create(db, {
      userId: payload.userId,
      projectId: project._id,
      type: finalStatus === 'completed' ? 'success' : 'warning',
      title: `${project.name}: ${execution.workflowType.replace(/_/g, ' ')} ${finalStatus}`,
      message: `Job ${execution.jobCode} finished (${finalStage}).`,
      link: `/projects/${project._id}`
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Orchestration failed';
    const isCancel = signal.aborted || (err instanceof AppError && err.code === 'JOB_CANCELLED');

    for (const s of stages) {
      if (s.status === 'running') {
        s.status = isCancel ? 'cancelled' : 'failed';
        s.errorMessage = msg;
        s.completedAt = new Date().toISOString();
      }
    }

    await agentExecutionRepo.update(db, execution._id, {
      status: isCancel ? 'cancelled' : 'failed',
      errorMessage: msg,
      stages,
      completedAt: new Date()
    });

    if (execution.workflowType === 'test_execution') {
      const input = (execution.inputPayload || {}) as { testRunId?: string };
      if (input.testRunId) {
        await testRunRepo.update(db, input.testRunId, {
          status: isCancel ? 'cancelled' : 'failed',
          errorMessage: msg,
          completedAt: new Date()
        });
      }
    }

    await notificationRepo.create(db, {
      userId: payload.userId,
      projectId: project._id,
      type: isCancel ? 'warning' : 'error',
      title: `${project.name}: Job ${isCancel ? 'cancelled' : 'failed'}`,
      message: msg,
      link: `/projects/${project._id}`
    });

    logger.error('Agent orchestration job failed', { jobCode: execution.jobCode, msg });
  }
}

export async function recoverStaleJobs(): Promise<void> {
  if (!hasSupabaseAdmin()) {
    logger.warn('SUPABASE_SECRET_KEY not configured; skipping startup stale-job recovery');
    return;
  }
  const db = getSupabaseAdminClient();
  const now = new Date();
  const [executionsRecovered, runsRecovered] = await Promise.all([
    agentExecutionRepo.recoverStaleExecutions(db, now),
    testRunRepo.recoverStaleRuns(db, now)
  ]);

  if (executionsRecovered > 0 || runsRecovered > 0) {
    logger.warn('Recovered stale background jobs after restart', {
      executionsRecovered,
      runsRecovered
    });
  }
}

export function initOrchestrator(): void {
  registerJobProcessor(processJob);
}

export async function dispatchOrchestrationJob(params: {
  db: DbClient;
  accessToken?: string;
  userId: string;
  projectId: string;
  workflowType: IAgentExecution['workflowType'];
  inputPayload?: unknown;
}): Promise<IAgentExecution> {
  const existingRunning = await agentExecutionRepo.findActiveForProject(params.db, params.projectId, params.userId);
  if (existingRunning) {
    throw new AppError(
      `A workflow job (${existingRunning.jobCode}) is already ${existingRunning.status} for this project. Cancel it or wait for completion.`,
      409,
      'DUPLICATE_JOB_IN_PROGRESS'
    );
  }

  const jobCode = `JOB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const execution = await agentExecutionRepo.create(params.db, {
    jobCode,
    userId: params.userId,
    projectId: params.projectId,
    workflowType: params.workflowType,
    currentStage: 'queued',
    progressPercent: 5,
    status: 'queued',
    stages: buildInitialStages(params.workflowType),
    inputPayload: params.inputPayload
  });

  await enqueueBackgroundJob({
    executionId: execution._id,
    projectId: params.projectId,
    userId: params.userId,
    accessToken: params.accessToken
  });

  return execution;
}

export async function cancelOrchestrationJob(
  db: DbClient,
  executionId: string,
  userId: string
): Promise<IAgentExecution> {
  const execution = await agentExecutionRepo.findById(db, executionId, userId);
  if (!execution) {
    throw new AppError('Agent execution job not found', 404, 'NOT_FOUND');
  }
  if (execution.status === 'completed' || execution.status === 'failed' || execution.status === 'cancelled') {
    throw new AppError(`Job is already ${execution.status}`, 400, 'INVALID_JOB_STATE');
  }

  cancelActiveJob(execution._id);
  const updated = await agentExecutionRepo.update(db, execution._id, {
    status: 'cancelled',
    currentStage: 'Cancelled by user',
    completedAt: new Date()
  });

  if (execution.workflowType === 'test_execution') {
    const input = (execution.inputPayload || {}) as { testRunId?: string };
    if (input.testRunId) {
      await testRunRepo.update(db, input.testRunId, {
        status: 'cancelled',
        completedAt: new Date(),
        errorMessage: 'Cancelled by user'
      });
    }
  }

  return updated || execution;
}
