import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { buildBugAnalystTools, runBugAnalystAgent } from '../src/agents/bugAnalystAgent';
import * as geminiClient from '../src/agents/geminiClient';
import { buildTestCaseGeneratorTools, runTestCaseGeneratorAgent } from '../src/agents/testCaseGeneratorAgent';
import { buildTestPlannerTools, runTestPlannerAgent } from '../src/agents/testPlannerAgent';
import { runUiTestingAgent } from '../src/agents/uiTestingAgent';
import { runWebsiteAnalysisAgent } from '../src/agents/websiteAnalysisAgent';
import { DbClient } from '../src/config/supabase';
import { IProject, ITestCase, ITestResult, ITestRun } from '../src/models';
import { bugRepo, testCaseRepo, testPlanRepo } from '../src/repositories';

const mockDb = {} as DbClient;

function makeProject(overrides: Partial<IProject> = {}): IProject {
  return {
    _id: '11111111-1111-1111-1111-111111111111',
    userId: '22222222-2222-2222-2222-222222222222',
    name: 'Shop Demo',
    websiteUrl: 'https://example.com',
    description: '',
    environment: 'staging',
    authorizationConfirmed: true,
    authorizationConfirmedAt: new Date(),
    status: 'active',
    apiEndpoints: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

describe('Five AI Agents, Gemini Tool Calling & Playwright Engine Integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enforces explicit GEMINI_NOT_CONFIGURED error when API key is missing', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    expect(geminiClient.isGeminiConfigured()).toBe(false);
    await expect(
      geminiClient.runStructuredAgent({
        name: 'Test Agent',
        instructions: 'Test',
        input: 'Test',
        outputSchema: {} as never
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'GEMINI_NOT_CONFIGURED'
    });
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  });

  it('provides callable Gemini tools on TestPlanner, TestCaseGenerator, and BugAnalyst agents', async () => {
    const project = makeProject({
      latestAnalysis: {
        status: 'completed',
        summary: 'E-commerce storefront',
        pagesDiscovered: [
          {
            url: 'https://example.com/login',
            path: '/login',
            title: 'Login',
            statusCode: 200,
            pageType: 'Authentication / Login',
            formsCount: 1,
            inputsCount: 2,
            buttonsCount: 1,
            linksCount: 4,
            forms: [
              {
                action: '/login',
                method: 'POST',
                fields: [{ name: 'email', type: 'email', required: true, selector: 'input[name="email"]' }]
              }
            ],
            interactiveElements: [{ tag: 'button', text: 'Sign In', selector: 'button[type="submit"]' }]
          }
        ],
        userJourneys: [],
        testableFunctionalities: ['User Login'],
        warnings: []
      }
    });

    jest.spyOn(testCaseRepo, 'list').mockResolvedValue({
      testCases: [
        {
          _id: 'tc-1',
          userId: project.userId,
          projectId: project._id,
          caseCode: 'TC-001',
          title: 'Existing smoke test',
          description: 'Smoke',
          preconditions: [],
          testType: 'ui',
          category: 'positive',
          priority: 'high',
          steps: [],
          expectedResult: 'Pass',
          approvalStatus: 'approved',
          source: 'manual',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ],
      total: 1
    });

    const plannerTools = buildTestPlannerTools(mockDb, project, project.userId);
    expect(plannerTools.map((t) => t.name)).toEqual(['get_discovered_page_details', 'get_existing_test_cases']);

    const pageDetailsJson = await plannerTools[0].execute({ pagePath: '/login' });
    expect(pageDetailsJson).toContain('input[name=\\"email\\"]');

    const existingJson = await plannerTools[1].execute({ limit: 10 });
    expect(existingJson).toContain('TC-001');

    const genTools = buildTestCaseGeneratorTools(project);
    expect(genTools.map((t) => t.name)).toEqual(['inspect_page_selectors', 'probe_live_selector']);
    const selectorsJson = await genTools[0].execute({ pagePath: '/login' });
    expect(selectorsJson).toContain('button[type=\\"submit\\"]');

    const failedResult: ITestResult = {
      _id: 'res-1',
      userId: project.userId,
      projectId: project._id,
      testRunId: 'run-1',
      testCaseId: 'tc-2',
      caseCode: 'TC-002',
      title: 'Login fails on empty password',
      testType: 'ui',
      status: 'failed',
      durationMs: 420,
      stepLogs: [{ stepNumber: 2, action: 'assert_visible', status: 'failed', message: 'Element missing', durationMs: 300 }],
      consoleErrors: ['Uncaught TypeError: cannot read properties of null'],
      networkFailures: [{ url: 'https://example.com/api/login', method: 'POST', status: 500, errorText: 'Server Error' }],
      screenshots: [{ label: 'Fail', filename: 'fail.png', capturedAt: new Date() }],
      errorSummary: 'Step 2 failed',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    jest.spyOn(bugRepo, 'findOpenByKeyword').mockResolvedValue([
      {
        _id: 'bug-1',
        bugCode: 'BUG-001',
        userId: project.userId,
        projectId: project._id,
        testResultIds: [],
        title: 'Login 500 error',
        description: 'Error',
        reproductionSteps: [],
        expectedBehavior: '200',
        actualBehavior: '500',
        severity: 'critical',
        priority: 'p0',
        status: 'open',
        screenshots: [],
        logReferences: [],
        signatureHash: 'abc',
        source: 'ai_detected',
        comments: [],
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);

    const bugTools = buildBugAnalystTools(mockDb, project, [failedResult]);
    expect(bugTools.map((t) => t.name)).toEqual(['search_existing_open_bugs', 'get_failure_diagnostics']);
    const diagJson = await bugTools[1].execute({ caseCode: 'TC-002' });
    expect(diagJson).toContain('Uncaught TypeError');
  });

  it('executes TestPlanner, TestCaseGenerator, and BugAnalyst structured pipelines cleanly', async () => {
    const project = makeProject({
      name: 'Portal',
      latestAnalysis: {
        status: 'completed',
        summary: 'Portal app',
        pagesDiscovered: [
          {
            url: 'https://example.com/',
            path: '/',
            title: 'Home',
            statusCode: 200,
            pageType: 'Homepage',
            formsCount: 0,
            inputsCount: 0,
            buttonsCount: 1,
            linksCount: 2,
            forms: [],
            interactiveElements: [{ tag: 'a', text: 'Docs', selector: 'a[href="/docs"]' }]
          }
        ],
        userJourneys: [],
        testableFunctionalities: ['Navigation'],
        warnings: []
      }
    });

    jest.spyOn(testPlanRepo, 'supersedeDrafts').mockResolvedValue(undefined);
    jest.spyOn(testPlanRepo, 'create').mockImplementation(async (_db, doc) => ({
      _id: 'plan-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      summary: doc.summary || '',
      status: doc.status || 'draft',
      ...doc
    }));
    jest.spyOn(testCaseRepo, 'countByProject').mockResolvedValue(0);
    jest.spyOn(testCaseRepo, 'create').mockImplementation(async (_db, doc) => ({
      _id: 'tc-new-1',
      preconditions: [],
      testType: 'ui',
      category: 'positive',
      priority: 'medium',
      steps: [],
      approvalStatus: 'pending_review',
      source: 'ai_generated',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...doc
    }));

    jest.spyOn(geminiClient, 'runStructuredAgent').mockImplementation(async ({ name }) => {
      if (name === 'Test Planner Agent') {
        return {
          title: 'Portal Smoke Plan',
          summary: 'Covers core navigation',
          userJourneys: [
            { name: 'Home Nav', description: 'Open home', priority: 'high', entryPath: '/', stepsOverview: ['Visit /'] }
          ],
          scenarios: [
            { scenarioId: 'SCN-01', title: 'Home loads', category: 'positive', priority: 'high', rationale: 'Core', targetPage: '/' }
          ]
        } as never;
      }
      return {
        testCases: [
          {
            title: 'Verify homepage H1',
            description: 'Check H1',
            preconditions: [],
            category: 'positive',
            priority: 'high',
            steps: [
              { stepNumber: 1, action: 'navigate', inputValue: 'https://example.com/', description: 'Go home' },
              { stepNumber: 2, action: 'assert_visible', targetSelector: 'h1', description: 'Verify H1' }
            ],
            expectedResult: 'H1 visible'
          }
        ]
      } as never;
    });

    const plan = await runTestPlannerAgent({ db: mockDb, project, userId: project.userId });
    expect(plan.title).toBe('Portal Smoke Plan');
    expect(plan.scenarios).toHaveLength(1);

    const cases = await runTestCaseGeneratorAgent({ db: mockDb, project, testPlan: plan, userId: project.userId });
    expect(cases).toHaveLength(1);
    expect(cases[0].caseCode).toBe('TC-001');
    expect(cases[0].approvalStatus).toBe('pending_review');
  });

  it('runs BugAnalyst deterministic fallback with duplicate detection and separates confirmed vs AI root cause', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const project = makeProject({ name: 'Portal' });
    const run: ITestRun = {
      _id: 'run-1',
      runCode: 'RUN-20261212-0001',
      userId: project.userId,
      projectId: project._id,
      triggerType: 'all_approved',
      status: 'completed',
      totalTests: 1,
      passedTests: 0,
      failedTests: 1,
      skippedTests: 0,
      durationMs: 800,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const failedResult: ITestResult = {
      _id: 'res-5',
      userId: project.userId,
      projectId: project._id,
      testRunId: run._id,
      testCaseId: 'tc-5',
      caseCode: 'TC-005',
      title: 'Checkout fails',
      testType: 'ui',
      status: 'failed',
      durationMs: 800,
      stepLogs: [{ stepNumber: 1, action: 'click', status: 'failed', message: 'Timeout', durationMs: 800 }],
      consoleErrors: [],
      networkFailures: [{ url: 'https://example.com/checkout', method: 'POST', status: 500, errorText: 'ISE' }],
      screenshots: [],
      errorSummary: 'Step 1 (click): Timeout',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    jest.spyOn(bugRepo, 'countByProject').mockResolvedValue(0);
    jest.spyOn(bugRepo, 'findOpenBySignature').mockResolvedValue(null);
    jest.spyOn(bugRepo, 'create').mockImplementation(async (_db, doc) => ({
      _id: 'bug-new-1',
      reproductionSteps: [],
      expectedBehavior: '',
      actualBehavior: '',
      severity: 'medium',
      priority: 'p2',
      status: 'open',
      screenshots: [],
      logReferences: [],
      source: 'ai_detected',
      testResultIds: [],
      comments: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...doc
    }));

    const bugs = await runBugAnalystAgent({
      db: mockDb,
      project,
      testRun: run,
      failedResults: [failedResult],
      userId: project.userId
    });
    expect(bugs).toHaveLength(1);
    expect(bugs[0].severity).toBe('high');
    expect(bugs[0].actualBehavior).toBe('Step 1 (click): Timeout');
    expect(bugs[0].aiSuggestedRootCause).toContain('Gemini API key is not configured');
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  });

  it('enforces SSRF checks in WebsiteAnalysisAgent and UI Testing Agent before browser launch', async () => {
    await expect(runWebsiteAnalysisAgent('http://127.0.0.1:8080')).rejects.toMatchObject({
      statusCode: 403,
      code: 'SSRF_BLOCKED'
    });

    const project = makeProject({
      name: 'Localhost Test',
      websiteUrl: 'http://127.0.0.1:8080',
      environment: 'development'
    });
    const tc: ITestCase = {
      _id: 'tc-10',
      userId: project.userId,
      projectId: project._id,
      caseCode: 'TC-010',
      title: 'Empty steps test',
      description: 'Should skip when steps empty',
      preconditions: [],
      testType: 'ui',
      category: 'positive',
      priority: 'medium',
      expectedResult: 'Skipped',
      steps: [],
      approvalStatus: 'approved',
      source: 'manual',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await expect(
      runUiTestingAgent({ testCase: tc, project, runCode: 'RUN-TEST' })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'SSRF_BLOCKED'
    });
  });
});
