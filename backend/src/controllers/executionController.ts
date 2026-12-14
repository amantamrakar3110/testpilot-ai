import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import path from 'path';
import { runApiTestingAgent } from '../agents/apiTestingAgent';
import { AuthRequest } from '../middleware/auth';
import { ITestCase } from '../models';
import { cancelOrchestrationJob, dispatchOrchestrationJob } from '../orchestrator/orchestratorService';
import {
  agentExecutionRepo,
  projectRepo,
  testCaseRepo,
  testResultRepo,
  testRunRepo
} from '../repositories';
import { downloadScreenshotBuffer } from '../services/storageService';
import { AppError } from '../utils/appError';

export async function startTestRun(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const { triggerType, testCaseIds } = req.body as {
      triggerType: 'all_approved' | 'selected' | 'single';
      testCaseIds?: string[];
    };

    const selectedIds =
      (triggerType === 'selected' || triggerType === 'single') && Array.isArray(testCaseIds) && testCaseIds.length > 0
        ? testCaseIds
        : undefined;

    const casesToRun = await testCaseRepo.findApprovedForRun(db, {
      projectId: project._id,
      userId,
      testCaseIds: selectedIds
    });

    if (casesToRun.length === 0) {
      return next(
        new AppError(
          'No approved test cases found to execute. Please approve at least one test case first.',
          400,
          'NO_APPROVED_TESTS'
        )
      );
    }

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const runCode = `RUN-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const testRun = await testRunRepo.create(db, {
      runCode,
      userId,
      projectId: project._id,
      triggerType: triggerType || 'all_approved',
      status: 'queued',
      totalTests: casesToRun.length
    });

    try {
      const execution = await dispatchOrchestrationJob({
        db,
        accessToken: req.accessToken,
        userId,
        projectId: project._id,
        workflowType: 'test_execution',
        inputPayload: {
          testRunId: testRun._id,
          testCaseIds: casesToRun.map((c) => c._id)
        }
      });

      res.status(202).json({ success: true, data: { testRun, execution } });
    } catch (dispatchErr) {
      await testRunRepo.delete(db, testRun._id, userId);
      throw dispatchErr;
    }
  } catch (err) {
    next(err);
  }
}

export async function stopTestRun(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const testRun = await testRunRepo.findById(db, req.params.runId, userId);
    if (!testRun) return next(new AppError('Test run not found', 404, 'NOT_FOUND'));

    const projectId = typeof testRun.projectId === 'string' ? testRun.projectId : testRun.projectId._id;
    const linkedExecution = await agentExecutionRepo.findActiveForProject(db, projectId, userId, 'test_execution');

    if (linkedExecution) {
      await cancelOrchestrationJob(db, linkedExecution._id, userId);
    } else {
      await testRunRepo.update(db, testRun._id, {
        status: 'cancelled',
        completedAt: new Date()
      });
    }

    const updated = await testRunRepo.findById(db, testRun._id, userId);
    res.json({ success: true, data: { testRun: updated } });
  } catch (err) {
    next(err);
  }
}

export async function listTestRuns(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));

    const { testRuns, total } = await testRunRepo.list(req.supabase!, {
      userId: req.user!.id,
      projectId: req.params.projectId,
      page,
      limit
    });

    res.json({
      success: true,
      data: { testRuns, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
    });
  } catch (err) {
    next(err);
  }
}

export async function getTestRunDetails(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const testRun = await testRunRepo.findById(db, req.params.runId, userId, true);
    if (!testRun) return next(new AppError('Test run not found', 404, 'NOT_FOUND'));

    const results = await testResultRepo.findByRun(db, testRun._id, userId);
    res.json({ success: true, data: { testRun, results } });
  } catch (err) {
    next(err);
  }
}

export async function executeDirectApiEndpointTest(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const project = await projectRepo.findById(req.supabase!, req.params.projectId, req.user!.id, true);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const ep = project.apiEndpoints.find((e) => String(e._id) === req.params.endpointId);
    if (!ep) return next(new AppError('API endpoint not found', 404, 'NOT_FOUND'));

    const syntheticCase: ITestCase = {
      _id: 'adhoc',
      userId: req.user!.id,
      projectId: project._id,
      caseCode: 'API-ADHOC',
      title: ep.name,
      description: `API check for ${ep.method} ${ep.url}`,
      preconditions: [],
      testType: 'api',
      category: 'api_contract',
      priority: 'high',
      steps: [],
      expectedResult: `HTTP ${ep.expectedStatus}`,
      approvalStatus: 'approved',
      source: 'manual',
      apiConfig: {
        method: ep.method,
        url: ep.url,
        headers: ep.headers,
        queryParams: ep.queryParams,
        body: ep.body,
        expectedStatus: ep.expectedStatus,
        expectedBodyFields: ep.expectedBodyFields,
        maxResponseTimeMs: ep.maxResponseTimeMs
      },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await runApiTestingAgent(syntheticCase, project);
    res.json({ success: true, data: { result } });
  } catch (err) {
    next(err);
  }
}

export async function getScreenshotFile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const filename = path.basename(req.params.filename);

    const owned = await testResultRepo.ownsScreenshot(db, userId, filename);
    if (!owned) {
      return next(new AppError('Screenshot not found or access denied', 404, 'NOT_FOUND'));
    }

    const buffer = await downloadScreenshotBuffer({ db, userId, filename });
    if (!buffer) {
      return next(new AppError('Screenshot file missing in storage', 404, 'NOT_FOUND'));
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
