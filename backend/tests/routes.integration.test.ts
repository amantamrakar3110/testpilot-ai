import crypto from 'crypto';
import dns from 'dns/promises';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app';
import * as supabaseConfig from '../src/config/supabase';
import {
  IAgentExecution,
  IBug,
  IIntegration,
  INotification,
  IProject,
  ITestCase,
  ITestPlan,
  ITestResult,
  ITestRun,
  IUser
} from '../src/models';
import {
  agentExecutionRepo,
  bugRepo,
  integrationRepo,
  notificationRepo,
  projectRepo,
  testCaseRepo,
  testPlanRepo,
  testResultRepo,
  testRunRepo,
  userRepo
} from '../src/repositories';
import { sanitizeEndpoints } from '../src/repositories/mappers';
import * as storageService from '../src/services/storageService';

describe('TestPilot AI Complete API Route & Authorization Tests (Supabase Repository Store)', () => {
  const app = createApp();

  let users: Record<string, IUser>;
  let projects: IProject[];
  let testPlans: ITestPlan[];
  let testCases: ITestCase[];
  let testRuns: ITestRun[];
  let testResults: ITestResult[];
  let bugs: IBug[];
  let agentExecutions: IAgentExecution[];
  let integrations: IIntegration[];
  let notifications: INotification[];

  const aliceId = '11111111-1111-1111-1111-111111111111';
  const bobId = '22222222-2222-2222-2222-222222222222';
  const aliceToken = 'sb-token-alice';
  const bobToken = 'sb-token-bob';

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.GEMINI_API_KEY;

    users = {
      [aliceId]: {
        id: aliceId,
        name: 'Alice QA',
        email: 'alice@testpilot.local',
        role: 'qa_engineer',
        jobTitle: 'QA Engineer',
        themePreference: 'dark',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      [bobId]: {
        id: bobId,
        name: 'Bob Dev',
        email: 'bob@testpilot.local',
        role: 'developer',
        jobTitle: 'Developer',
        themePreference: 'dark',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    };
    projects = [];
    testPlans = [];
    testCases = [];
    testRuns = [];
    testResults = [];
    bugs = [];
    agentExecutions = [];
    integrations = [];
    notifications = [];

    jest.spyOn(dns, 'lookup').mockImplementation((async (hostname: string) => {
      if (hostname === 'internal-rebind.example') {
        return [{ address: '10.0.0.5', family: 4 }];
      }
      return [{ address: '93.184.216.34', family: 4 }];
    }) as any);

    jest.spyOn(supabaseConfig, 'isSupabaseConfigured').mockReturnValue(true);
    jest.spyOn(supabaseConfig, 'hasSupabaseAdmin').mockReturnValue(false);
    jest.spyOn(supabaseConfig, 'checkSupabaseReadiness').mockResolvedValue({ connected: true });
    jest.spyOn(supabaseConfig, 'createSupabaseUserClient').mockImplementation(() => ({}) as any);
    jest.spyOn(supabaseConfig, 'createSupabaseAnonClient').mockImplementation(
      () =>
        ({
          auth: {
            getUser: async (token: string) => {
              if (token === aliceToken) {
                return { data: { user: { id: aliceId, email: users[aliceId].email, user_metadata: {} } }, error: null };
              }
              if (token === bobToken) {
                return { data: { user: { id: bobId, email: users[bobId].email, user_metadata: {} } }, error: null };
              }
              return { data: { user: null }, error: { message: 'Invalid token' } };
            },
            signOut: async () => ({ error: null })
          }
        }) as any
    );

    jest.spyOn(userRepo, 'findById').mockImplementation(async (_db, id) => users[id] || null);
    jest.spyOn(userRepo, 'updateProfile').mockImplementation(async (_db, id, patch) => {
      if (!users[id]) return null;
      users[id] = { ...users[id], ...patch, updatedAt: new Date() };
      return users[id];
    });

    jest.spyOn(projectRepo, 'list').mockImplementation(async (_db, p) => {
      const filtered = projects.filter(
        (x) => x.userId === p.userId && (!p.status || x.status === p.status) && (!p.environment || x.environment === p.environment)
      );
      return { projects: filtered.map((x) => ({ ...x, apiEndpoints: sanitizeEndpoints(x.apiEndpoints, false) })), total: filtered.length };
    });
    jest.spyOn(projectRepo, 'countByUser').mockImplementation(async (_db, userId) => projects.filter((p) => p.userId === userId).length);
    jest.spyOn(projectRepo, 'findById').mockImplementation(async (_db, id, userId, includeSecrets = false) => {
      const found = projects.find((p) => p._id === id && p.userId === userId);
      if (!found) return null;
      return { ...found, apiEndpoints: sanitizeEndpoints(found.apiEndpoints, includeSecrets) };
    });
    jest.spyOn(projectRepo, 'create').mockImplementation(async (_db, input) => {
      const doc: IProject = {
        _id: crypto.randomUUID(),
        userId: input.userId,
        name: input.name,
        websiteUrl: input.websiteUrl,
        description: input.description || '',
        environment: input.environment,
        authorizationConfirmed: input.authorizationConfirmed,
        authorizationConfirmedAt: input.authorizationConfirmedAt,
        status: 'active',
        apiEndpoints: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };
      projects.push(doc);
      return doc;
    });
    jest.spyOn(projectRepo, 'update').mockImplementation(async (_db, id, userId, patch) => {
      const idx = projects.findIndex((p) => p._id === id && p.userId === userId);
      if (idx < 0) return null;
      projects[idx] = { ...projects[idx], ...patch, updatedAt: new Date() };
      return { ...projects[idx], apiEndpoints: sanitizeEndpoints(projects[idx].apiEndpoints, false) };
    });
    jest.spyOn(projectRepo, 'delete').mockImplementation(async (_db, id, userId) => {
      const idx = projects.findIndex((p) => p._id === id && p.userId === userId);
      if (idx < 0) return false;
      projects.splice(idx, 1);
      testPlans = testPlans.filter((x) => x.projectId !== id);
      testCases = testCases.filter((x) => x.projectId !== id);
      testRuns = testRuns.filter((x) => (typeof x.projectId === 'string' ? x.projectId : x.projectId._id) !== id);
      testResults = testResults.filter((x) => x.projectId !== id);
      bugs = bugs.filter((x) => (typeof x.projectId === 'string' ? x.projectId : x.projectId._id) !== id);
      return true;
    });

    jest.spyOn(testPlanRepo, 'listByProject').mockImplementation(async (_db, pid, uid) =>
      testPlans.filter((p) => p.projectId === pid && p.userId === uid)
    );
    jest.spyOn(testPlanRepo, 'countByProject').mockImplementation(async (_db, pid, uid) =>
      testPlans.filter((p) => p.projectId === pid && p.userId === uid).length
    );
    jest.spyOn(testPlanRepo, 'updateStatus').mockImplementation(async (_db, id, uid, status) => {
      const found = testPlans.find((p) => p._id === id && p.userId === uid);
      if (!found) return null;
      found.status = status;
      return found;
    });

    jest.spyOn(testCaseRepo, 'list').mockImplementation(async (_db, p) => {
      const filtered = testCases.filter((tc) => tc.projectId === p.projectId && tc.userId === p.userId);
      return { testCases: filtered, total: filtered.length };
    });
    jest.spyOn(testCaseRepo, 'countByProject').mockImplementation(async (_db, pid) =>
      testCases.filter((tc) => tc.projectId === pid).length
    );
    jest.spyOn(testCaseRepo, 'countByUser').mockImplementation(async (_db, uid) =>
      testCases.filter((tc) => tc.userId === uid).length
    );
    jest.spyOn(testCaseRepo, 'countGroupedByProjectIds').mockResolvedValue(new Map());
    jest.spyOn(testCaseRepo, 'findById').mockImplementation(async (_db, id, uid) =>
      testCases.find((tc) => tc._id === id && tc.userId === uid) || null
    );
    jest.spyOn(testCaseRepo, 'create').mockImplementation(async (_db, input) => {
      const tc: ITestCase = {
        _id: crypto.randomUUID(),
        preconditions: [],
        testType: 'ui',
        category: 'positive',
        priority: 'medium',
        steps: [],
        approvalStatus: 'pending_review',
        source: 'manual',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...input
      };
      testCases.push(tc);
      return tc;
    });
    jest.spyOn(testCaseRepo, 'update').mockImplementation(async (_db, id, uid, patch) => {
      const idx = testCases.findIndex((tc) => tc._id === id && tc.userId === uid);
      if (idx < 0) return null;
      testCases[idx] = { ...testCases[idx], ...patch, updatedAt: new Date() };
      return testCases[idx];
    });
    jest.spyOn(testCaseRepo, 'bulkApprove').mockImplementation(async (_db, p) => {
      let count = 0;
      for (const tc of testCases) {
        if (tc.projectId === p.projectId && tc.userId === p.userId && tc.approvalStatus === 'pending_review') {
          tc.approvalStatus = 'approved';
          count++;
        }
      }
      return count;
    });

    jest.spyOn(testRunRepo, 'list').mockImplementation(async (_db, p) => {
      const filtered = testRuns.filter((r) => r.userId === p.userId);
      return { testRuns: filtered, total: filtered.length };
    });
    jest.spyOn(testRunRepo, 'listAllByUser').mockImplementation(async (_db, uid) => testRuns.filter((r) => r.userId === uid));
    jest.spyOn(testRunRepo, 'countByProject').mockImplementation(async (_db, pid, uid) =>
      testRuns.filter((r) => (typeof r.projectId === 'string' ? r.projectId : r.projectId._id) === pid && r.userId === uid).length
    );
    jest.spyOn(testRunRepo, 'findLatestByProject').mockResolvedValue(null);
    jest.spyOn(testRunRepo, 'findPreviousForProject').mockResolvedValue(null);
    jest.spyOn(testRunRepo, 'findById').mockImplementation(async (_db, id, uid) =>
      testRuns.find((r) => r._id === id && r.userId === uid) || null
    );
    jest.spyOn(testRunRepo, 'update').mockImplementation(async (_db, id, patch) => {
      const idx = testRuns.findIndex((r) => r._id === id);
      if (idx < 0) return null;
      testRuns[idx] = { ...testRuns[idx], ...patch, updatedAt: new Date() };
      return testRuns[idx];
    });

    jest.spyOn(testResultRepo, 'findByRun').mockImplementation(async (_db, runId, uid) =>
      testResults.filter((r) => r.testRunId === runId && r.userId === uid)
    );
    jest.spyOn(testResultRepo, 'findByProjectScreenshots').mockResolvedValue([]);
    jest.spyOn(testResultRepo, 'ownsScreenshot').mockResolvedValue(false);
    jest.spyOn(storageService, 'deleteScreenshotFiles').mockResolvedValue(undefined);

    jest.spyOn(bugRepo, 'list').mockImplementation(async (_db, p) => {
      const filtered = bugs.filter(
        (b) => b.userId === p.userId && (!p.status || b.status === p.status) && (!p.severity || b.severity === p.severity)
      );
      return { bugs: filtered, total: filtered.length };
    });
    jest.spyOn(bugRepo, 'findById').mockImplementation(async (_db, id, uid) =>
      bugs.find((b) => b._id === id && b.userId === uid) || null
    );
    jest.spyOn(bugRepo, 'listByRun').mockImplementation(async (_db, rid, uid) =>
      bugs.filter((b) => b.testRunId === rid && b.userId === uid)
    );
    jest.spyOn(bugRepo, 'listSeveritiesByUser').mockImplementation(async (_db, uid) =>
      bugs.filter((b) => b.userId === uid).map((b) => ({ severity: b.severity }))
    );
    jest.spyOn(bugRepo, 'countByProject').mockImplementation(async (_db, pid) =>
      bugs.filter((b) => (typeof b.projectId === 'string' ? b.projectId : b.projectId._id) === pid).length
    );
    jest.spyOn(bugRepo, 'countOpenByProject').mockResolvedValue(0);
    jest.spyOn(bugRepo, 'countOpenGroupedByProjectIds').mockResolvedValue(new Map());
    jest.spyOn(bugRepo, 'create').mockImplementation(async (_db, input) => {
      const b: IBug = {
        _id: crypto.randomUUID(),
        reproductionSteps: [],
        expectedBehavior: '',
        actualBehavior: '',
        severity: 'medium',
        priority: 'p2',
        status: 'open',
        screenshots: [],
        logReferences: [],
        source: 'manual',
        testResultIds: [],
        comments: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        ...input
      };
      bugs.push(b);
      return b;
    });
    jest.spyOn(bugRepo, 'update').mockImplementation(async (_db, id, uid, patch) => {
      const idx = bugs.findIndex((b) => b._id === id && b.userId === uid);
      if (idx < 0) return null;
      bugs[idx] = { ...bugs[idx], ...patch, updatedAt: new Date() };
      return bugs[idx];
    });

    jest.spyOn(agentExecutionRepo, 'list').mockImplementation(async (_db, p) => {
      const filtered = agentExecutions.filter((e) => e.userId === p.userId);
      return { executions: filtered, total: filtered.length };
    });
    jest.spyOn(agentExecutionRepo, 'findActiveForProject').mockResolvedValue(null);

    jest.spyOn(integrationRepo, 'findByUserProvider').mockImplementation(async (_db, uid, prov) =>
      integrations.find((i) => i.userId === uid && i.provider === prov) || null
    );

    jest.spyOn(notificationRepo, 'listRecent').mockImplementation(async (_db, uid) =>
      notifications.filter((n) => n.userId === uid)
    );
    jest.spyOn(notificationRepo, 'countUnread').mockImplementation(async (_db, uid) =>
      notifications.filter((n) => n.userId === uid && !n.read).length
    );
    jest.spyOn(notificationRepo, 'markRead').mockImplementation(async (_db, id, uid) => {
      const found = notifications.find((n) => n._id === id && n.userId === uid);
      if (!found) return null;
      found.read = true;
      return found;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('exercises all auth, project, SSRF, test case, execution, bug, report, PDF, GitHub, and notification APIs with strict ownership isolation', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('healthy');
    expect(health.body.data.features.supabaseConfigured).toBe(true);

    const ready = await request(app).get('/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.database).toBe('connected');

    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${aliceToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('alice@testpilot.local');

    const profRes = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ jobTitle: 'Principal SDET', themePreference: 'light' });
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.user.jobTitle).toBe('Principal SDET');

    const unauthProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'Bad', websiteUrl: 'https://example.com', authorizationConfirmed: false });
    expect(unauthProj.status).toBe(400);

    const ssrfProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Metadata SSRF',
        websiteUrl: 'http://169.254.169.254/latest/meta-data',
        authorizationConfirmed: true
      });
    expect(ssrfProj.status).toBe(403);

    const dnsRebindProj = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'DNS Rebind SSRF',
        websiteUrl: 'https://internal-rebind.example',
        authorizationConfirmed: true
      });
    expect(dnsRebindProj.status).toBe(403);

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Example App',
        websiteUrl: 'https://example.com',
        environment: 'staging',
        authorizationConfirmed: true
      });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.project._id;

    const updProj = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ environment: 'qa' });
    expect(updProj.status).toBe(200);
    expect(updProj.body.data.project.environment).toBe('qa');

    const bobGet = await request(app).get(`/api/projects/${projectId}`).set('Authorization', `Bearer ${bobToken}`);
    expect(bobGet.status).toBe(404);
    const bobDel = await request(app).delete(`/api/projects/${projectId}`).set('Authorization', `Bearer ${bobToken}`);
    expect(bobDel.status).toBe(404);

    const epRes = await request(app)
      .post(`/api/projects/${projectId}/api-endpoints`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Health API',
        method: 'GET',
        url: 'https://example.com/health',
        expectedStatus: 200,
        secretHeaderKey: 'X-Api-Key',
        secretHeaderValue: 'super_secret_999'
      });
    expect(epRes.status).toBe(201);
    expect(JSON.stringify(epRes.body)).not.toContain('super_secret_999');

    const epId = projects[0].apiEndpoints[0]._id!;
    const promoted = await request(app)
      .post(`/api/projects/${projectId}/api-endpoints/${epId}/promote`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(promoted.status).toBe(201);
    expect(promoted.body.data.testCase.testType).toBe('api');

    const plan: ITestPlan = {
      _id: crypto.randomUUID(),
      userId: aliceId,
      projectId,
      title: 'Smoke Plan',
      summary: 'Smoke',
      targetUrl: 'https://example.com',
      userJourneys: [],
      scenarios: [],
      status: 'draft',
      createdAt: new Date(),
      updatedAt: new Date()
    };
    testPlans.push(plan);

    const planApprove = await request(app)
      .patch(`/api/orchestrator/test-plans/${plan._id}/approval`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ status: 'approved' });
    expect(planApprove.status).toBe(200);
    expect(planApprove.body.data.testPlan.status).toBe('approved');

    const tcRes = await request(app)
      .post(`/api/projects/${projectId}/test-cases`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'Homepage renders',
        description: 'Verify H1',
        expectedResult: 'Visible',
        approvalStatus: 'pending_review',
        steps: [{ stepNumber: 1, action: 'navigate', inputValue: 'https://example.com', description: 'Open' }]
      });
    expect(tcRes.status).toBe(201);
    const tcId = tcRes.body.data.testCase._id;

    const bulkApprove = await request(app)
      .post(`/api/projects/${projectId}/test-cases/bulk-approve`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({});
    expect(bulkApprove.status).toBe(200);
    expect(bulkApprove.body.data.modifiedCount).toBe(1);

    const csvRes = await request(app)
      .get(`/api/projects/${projectId}/test-cases/export/csv`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('TC-002');

    const editTc = await request(app)
      .patch(`/api/test-cases/${tcId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ priority: 'critical' });
    expect(editTc.status).toBe(200);
    expect(editTc.body.data.testCase.priority).toBe('critical');

    testCases[1].pendingHealing = {
      stepNumber: 1,
      originalSelector: '#old-btn',
      suggestedSelector: '[data-testid="submit-btn"]',
      reason: 'Element ID changed',
      suggestedAt: new Date(),
      status: 'pending'
    };
    const healApprove = await request(app)
      .post(`/api/test-cases/${tcId}/self-heal`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ decision: 'approved' });
    expect(healApprove.status).toBe(200);
    expect(healApprove.body.data.testCase.pendingHealing.status).toBe('approved');

    const delEp = await request(app)
      .delete(`/api/projects/${projectId}/api-endpoints/${epId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(delEp.status).toBe(200);

    const execList = await request(app)
      .get('/api/orchestrator/executions')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(execList.status).toBe(200);

    const projPlans = await request(app)
      .get(`/api/orchestrator/projects/${projectId}/test-plans`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(projPlans.status).toBe(200);
    expect(projPlans.body.data.testPlans).toHaveLength(1);

    const run: ITestRun = {
      _id: crypto.randomUUID(),
      runCode: 'RUN-20261212-MOCK',
      userId: aliceId,
      projectId,
      triggerType: 'all_approved',
      status: 'completed',
      totalTests: 2,
      passedTests: 1,
      failedTests: 1,
      skippedTests: 0,
      durationMs: 1200,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    testRuns.push(run);

    const reportRes = await request(app)
      .get(`/api/reports/runs/${run._id}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.metrics.passPercentage).toBe(50);

    const pdfRes = await request(app)
      .get(`/api/reports/runs/${run._id}/pdf`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const runsList = await request(app).get('/api/runs').set('Authorization', `Bearer ${aliceToken}`);
    expect(runsList.status).toBe(200);
    const runDetail = await request(app).get(`/api/runs/${run._id}`).set('Authorization', `Bearer ${aliceToken}`);
    expect(runDetail.status).toBe(200);
    const stopRun = await request(app).post(`/api/runs/${run._id}/stop`).set('Authorization', `Bearer ${aliceToken}`);
    expect(stopRun.status).toBe(200);
    expect(stopRun.body.data.testRun.status).toBe('cancelled');

    const bugRes = await request(app)
      .post('/api/bugs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        projectId,
        title: 'Broken login submit',
        description: 'Submit button fails',
        severity: 'critical'
      });
    expect(bugRes.status).toBe(201);

    const bugComment = await request(app)
      .post(`/api/bugs/${bugRes.body.data.bug._id}/comments`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ text: 'Verified in Chromium' });
    expect(bugComment.status).toBe(201);

    const bugGet = await request(app)
      .get(`/api/bugs/${bugRes.body.data.bug._id}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(bugGet.status).toBe(200);

    const bugUpd = await request(app)
      .patch(`/api/bugs/${bugRes.body.data.bug._id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ status: 'resolved' });
    expect(bugUpd.status).toBe(200);
    expect(bugUpd.body.data.bug.status).toBe('resolved');

    const bugList = await request(app)
      .get('/api/bugs?status=resolved&severity=critical')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(bugList.status).toBe(200);
    expect(bugList.body.data.bugs).toHaveLength(1);

    const dashRes = await request(app).get('/api/dashboard').set('Authorization', `Bearer ${aliceToken}`);
    expect(dashRes.status).toBe(200);

    const notFound = await request(app).get('/api/unknown-endpoint').set('Authorization', `Bearer ${aliceToken}`);
    expect(notFound.status).toBe(404);

    const notif: INotification = {
      _id: crypto.randomUUID(),
      userId: aliceId,
      projectId,
      type: 'info',
      title: 'Run complete',
      message: 'Done',
      read: false,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    notifications.push(notif);

    const readNotif = await request(app)
      .patch(`/api/notifications/${notif._id}/read`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(readNotif.status).toBe(200);

    const ghStatus = await request(app).get('/api/github/status').set('Authorization', `Bearer ${aliceToken}`);
    expect(ghStatus.status).toBe(200);
    expect(ghStatus.body.data.connected).toBe(false);

    const discover = await request(app)
      .post(`/api/orchestrator/projects/${projectId}/discover`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(discover.status).toBe(503);
    expect(discover.body.error.code).toBe('GEMINI_NOT_CONFIGURED');

    const delProj = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(delProj.status).toBe(200);
    expect(testCases).toHaveLength(0);
    expect(bugs).toHaveLength(0);
  });
});
