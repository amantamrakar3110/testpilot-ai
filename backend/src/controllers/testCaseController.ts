import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { projectRepo, testCaseRepo } from '../repositories';
import { AppError } from '../utils/appError';

function escapeCsvCell(value: string): string {
  const s = value.replace(/"/g, '""');
  return /[",\n\r]/.test(s) ? `"${s}"` : s;
}

export async function listTestCases(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    const { testCases, total } = await testCaseRepo.list(db, {
      projectId: project._id,
      userId,
      approvalStatus: typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus : undefined,
      testType: typeof req.query.testType === 'string' ? req.query.testType : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      page,
      limit
    });

    res.json({
      success: true,
      data: {
        testCases,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function createTestCase(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const existingCount = await testCaseRepo.countByProject(db, project._id);
    const caseCode = `TC-${String(existingCount + 1).padStart(3, '0')}`;

    const testCase = await testCaseRepo.create(db, {
      ...req.body,
      userId,
      projectId: project._id,
      caseCode,
      source: 'manual',
      approvalStatus: req.body.approvalStatus || 'approved'
    });

    res.status(201).json({ success: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
}

export async function updateTestCase(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const testCase = await testCaseRepo.update(req.supabase!, req.params.id, req.user!.id, req.body);
    if (!testCase) return next(new AppError('Test case not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
}

export async function updateTestCaseApproval(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const testCase = await testCaseRepo.update(req.supabase!, req.params.id, req.user!.id, {
      approvalStatus: req.body.approvalStatus
    });
    if (!testCase) return next(new AppError('Test case not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
}

export async function bulkApproveTestCases(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const modifiedCount = await testCaseRepo.bulkApprove(db, {
      projectId: project._id,
      userId,
      testCaseIds: Array.isArray(req.body.testCaseIds) ? req.body.testCaseIds : undefined
    });

    res.json({ success: true, data: { modifiedCount } });
  } catch (err) {
    next(err);
  }
}

export async function resolveSelfHealingProposal(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { decision } = req.body as { decision: 'approved' | 'rejected' };
    if (decision !== 'approved' && decision !== 'rejected') {
      return next(new AppError('Decision must be "approved" or "rejected"', 400, 'VALIDATION_ERROR'));
    }

    const db = req.supabase!;
    const testCase = await testCaseRepo.findById(db, req.params.id, req.user!.id);
    if (!testCase) return next(new AppError('Test case not found', 404, 'NOT_FOUND'));
    if (!testCase.pendingHealing || testCase.pendingHealing.status !== 'pending') {
      return next(new AppError('No pending self-healing proposal on this test case', 400, 'NO_PENDING_HEALING'));
    }

    const updatedSteps = [...testCase.steps];
    const updatedHealing = { ...testCase.pendingHealing };

    if (decision === 'approved') {
      const targetStep = updatedSteps.find((s) => s.stepNumber === updatedHealing.stepNumber);
      if (targetStep) {
        targetStep.fallbackSelector = targetStep.targetSelector;
        targetStep.targetSelector = updatedHealing.suggestedSelector;
      }
      updatedHealing.status = 'approved';
    } else {
      updatedHealing.status = 'rejected';
    }

    const updated = await testCaseRepo.update(db, testCase._id, req.user!.id, {
      steps: updatedSteps,
      pendingHealing: updatedHealing
    });

    res.json({ success: true, data: { testCase: updated } });
  } catch (err) {
    next(err);
  }
}

export async function deleteTestCase(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const deleted = await testCaseRepo.delete(req.supabase!, req.params.id, req.user!.id);
    if (!deleted) return next(new AppError('Test case not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { message: 'Test case deleted' } });
  } catch (err) {
    next(err);
  }
}

export async function promoteApiEndpointToTestCase(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const ep = project.apiEndpoints.find((e) => String(e._id) === req.params.endpointId);
    if (!ep) return next(new AppError('API endpoint not found', 404, 'NOT_FOUND'));

    const existingCount = await testCaseRepo.countByProject(db, project._id);
    const caseCode = `TC-${String(existingCount + 1).padStart(3, '0')}`;

    const testCase = await testCaseRepo.create(db, {
      userId,
      projectId: project._id,
      caseCode,
      title: `API: ${ep.name} (${ep.method})`,
      description: `Automated API validation for ${ep.method} ${ep.url}`,
      preconditions: ['Target API endpoint is reachable and authorized'],
      testType: 'api',
      category: 'api_contract',
      priority: 'high',
      steps: [],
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
      expectedResult: `Returns HTTP ${ep.expectedStatus} within ${ep.maxResponseTimeMs}ms`,
      approvalStatus: 'approved',
      source: 'manual'
    });

    res.status(201).json({ success: true, data: { testCase } });
  } catch (err) {
    next(err);
  }
}

export async function exportTestCasesCsv(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const { testCases: cases } = await testCaseRepo.list(db, { projectId: project._id, userId });
    const header = [
      'Case ID',
      'Title',
      'Type',
      'Category',
      'Priority',
      'Approval Status',
      'Preconditions',
      'Steps',
      'Expected Result'
    ].join(',');

    const rows = cases.map((tc) =>
      [
        tc.caseCode,
        tc.title,
        tc.testType,
        tc.category,
        tc.priority,
        tc.approvalStatus,
        tc.preconditions.join(' | '),
        tc.steps.map((s) => `${s.stepNumber}. ${s.action} ${s.targetSelector || ''} ${s.inputValue || ''}`.trim()).join(' ; '),
        tc.expectedResult
      ]
        .map((cell) => escapeCsvCell(String(cell || '')))
        .join(',')
    );

    const csv = [header, ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_test_cases.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}
