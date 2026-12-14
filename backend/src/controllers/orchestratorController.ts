import { NextFunction, Response } from 'express';
import { isGeminiConfigured } from '../agents/geminiClient';
import { AuthRequest } from '../middleware/auth';
import { cancelOrchestrationJob, dispatchOrchestrationJob } from '../orchestrator/orchestratorService';
import { agentExecutionRepo, projectRepo, testPlanRepo } from '../repositories';
import { AppError } from '../utils/appError';

async function verifyProjectOwnership(req: AuthRequest) {
  const project = await projectRepo.findById(req.supabase!, req.params.projectId, req.user!.id);
  if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  return project;
}

export async function triggerWebsiteAnalysis(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const project = await verifyProjectOwnership(req);
    const execution = await dispatchOrchestrationJob({
      db: req.supabase!,
      accessToken: req.accessToken,
      userId: req.user!.id,
      projectId: project._id,
      workflowType: 'website_analysis'
    });
    res.status(202).json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function triggerFullDiscovery(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const project = await verifyProjectOwnership(req);
    if (!isGeminiConfigured()) {
      return next(
        new AppError(
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in .env to run the multi-agent Test Planner and Test Case Generator.',
          503,
          'GEMINI_NOT_CONFIGURED'
        )
      );
    }
    const execution = await dispatchOrchestrationJob({
      db: req.supabase!,
      accessToken: req.accessToken,
      userId: req.user!.id,
      projectId: project._id,
      workflowType: 'full_discovery'
    });
    res.status(202).json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function triggerTestPlanning(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const project = await verifyProjectOwnership(req);
    if (!isGeminiConfigured()) {
      return next(new AppError('GEMINI_API_KEY is not configured.', 503, 'GEMINI_NOT_CONFIGURED'));
    }
    const execution = await dispatchOrchestrationJob({
      db: req.supabase!,
      accessToken: req.accessToken,
      userId: req.user!.id,
      projectId: project._id,
      workflowType: 'test_planning'
    });
    res.status(202).json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function triggerTestGeneration(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const project = await verifyProjectOwnership(req);
    if (!isGeminiConfigured()) {
      return next(new AppError('GEMINI_API_KEY is not configured.', 503, 'GEMINI_NOT_CONFIGURED'));
    }
    const execution = await dispatchOrchestrationJob({
      db: req.supabase!,
      accessToken: req.accessToken,
      userId: req.user!.id,
      projectId: project._id,
      workflowType: 'test_generation',
      inputPayload: { testPlanId: req.body?.testPlanId }
    });
    res.status(202).json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function listAgentExecutions(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

    const { executions, total } = await agentExecutionRepo.list(req.supabase!, {
      userId: req.user!.id,
      projectId: req.params.projectId,
      page,
      limit
    });

    res.json({
      success: true,
      data: {
        executions,
        aiConfigured: isGeminiConfigured(),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function getAgentExecution(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const execution = await agentExecutionRepo.findById(req.supabase!, req.params.executionId, req.user!.id);
    if (!execution) return next(new AppError('Agent execution not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function cancelExecution(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const execution = await cancelOrchestrationJob(req.supabase!, req.params.executionId, req.user!.id);
    res.json({ success: true, data: { execution } });
  } catch (err) {
    next(err);
  }
}

export async function listTestPlans(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await verifyProjectOwnership(req);
    const plans = await testPlanRepo.listByProject(req.supabase!, req.params.projectId, req.user!.id);
    res.json({ success: true, data: { testPlans: plans } });
  } catch (err) {
    next(err);
  }
}

export async function updateTestPlanStatus(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const status = req.body?.status;
    if (!['draft', 'approved', 'superseded'].includes(status)) {
      return next(new AppError('Invalid status. Must be draft, approved, or superseded', 400, 'VALIDATION_ERROR'));
    }
    const plan = await testPlanRepo.updateStatus(req.supabase!, req.params.id, req.user!.id, status);
    if (!plan) return next(new AppError('Test plan not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { testPlan: plan } });
  } catch (err) {
    next(err);
  }
}
