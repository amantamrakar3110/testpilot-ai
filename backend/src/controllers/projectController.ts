import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import {
  bugRepo,
  projectRepo,
  testCaseRepo,
  testPlanRepo,
  testResultRepo,
  testRunRepo
} from '../repositories';
import { deleteScreenshotFiles } from '../services/storageService';
import { AppError } from '../utils/appError';
import { encryptSecret } from '../utils/crypto';
import { assertSafeExternalUrl } from '../utils/ssrfGuard';

export async function listProjects(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    const { projects, total } = await projectRepo.list(db, {
      userId,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      environment: typeof req.query.environment === 'string' ? req.query.environment : undefined,
      page,
      limit
    });

    const projectIds = projects.map((p) => p._id);
    const [caseMap, bugMap, allRuns] = await Promise.all([
      testCaseRepo.countGroupedByProjectIds(db, projectIds),
      bugRepo.countOpenGroupedByProjectIds(db, projectIds),
      projectIds.length > 0 ? testRunRepo.listAllByUser(db, userId) : Promise.resolve([])
    ]);

    const runMap = new Map<string, { count: number; latestRun: (typeof allRuns)[number] | null }>();
    for (const run of allRuns) {
      const pid = typeof run.projectId === 'string' ? run.projectId : run.projectId._id;
      if (!projectIds.includes(pid)) continue;
      const prev = runMap.get(pid);
      if (!prev) {
        runMap.set(pid, { count: 1, latestRun: run });
      } else {
        prev.count += 1;
      }
    }

    const enriched = projects.map((p) => {
      const rInfo = runMap.get(p._id);
      return {
        ...p,
        stats: {
          testCasesCount: caseMap.get(p._id) || 0,
          openBugsCount: bugMap.get(p._id) || 0,
          testRunsCount: rInfo?.count || 0,
          latestRun: rInfo?.latestRun || null
        }
      };
    });

    res.json({
      success: true,
      data: {
        projects: enriched,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function createProject(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, websiteUrl, description, environment, authorizationConfirmed } = req.body;
    await assertSafeExternalUrl(websiteUrl);

    const project = await projectRepo.create(req.supabase!, {
      userId: req.user!.id,
      name,
      websiteUrl,
      description,
      environment,
      authorizationConfirmed,
      authorizationConfirmedAt: new Date()
    });

    res.status(201).json({ success: true, data: { project } });
  } catch (err) {
    next(err);
  }
}

export async function getProject(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.id, userId);
    if (!project) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    const [testPlansCount, testCasesCount, testRunsCount, openBugsCount, latestRun] = await Promise.all([
      testPlanRepo.countByProject(db, project._id, userId),
      testCaseRepo.countByProject(db, project._id),
      testRunRepo.countByProject(db, project._id, userId),
      bugRepo.countOpenByProject(db, project._id, userId),
      testRunRepo.findLatestByProject(db, project._id, userId)
    ]);

    res.json({
      success: true,
      data: {
        project,
        stats: { testPlansCount, testCasesCount, testRunsCount, openBugsCount, latestRun }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProject(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.body.websiteUrl) {
      await assertSafeExternalUrl(req.body.websiteUrl);
    }

    const project = await projectRepo.update(req.supabase!, req.params.id, req.user!.id, req.body);
    if (!project) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    res.json({ success: true, data: { project } });
  } catch (err) {
    next(err);
  }
}

export async function deleteProject(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.id, userId);
    if (!project) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    const filenames = await testResultRepo.findByProjectScreenshots(db, project._id, userId);
    const deleted = await projectRepo.delete(db, project._id, userId);
    if (!deleted) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    await deleteScreenshotFiles({ db, userId, filenames });

    res.json({ success: true, data: { message: 'Project and all associated testing data deleted' } });
  } catch (err) {
    next(err);
  }
}

export async function addApiEndpoint(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.id, userId, true);
    if (!project) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    await assertSafeExternalUrl(req.body.url);

    const { secretHeaderKey, secretHeaderValue, ...rest } = req.body;
    let encryptedSecret: string | undefined;
    if (secretHeaderKey && secretHeaderValue) {
      encryptedSecret = encryptSecret(JSON.stringify({ key: secretHeaderKey, value: secretHeaderValue }));
    }

    const nextEndpoints = [
      ...project.apiEndpoints,
      {
        _id: crypto.randomUUID(),
        ...rest,
        ...(encryptedSecret ? { encryptedSecret } : {})
      }
    ];

    const updated = await projectRepo.update(db, project._id, userId, { apiEndpoints: nextEndpoints });
    res.status(201).json({ success: true, data: { project: updated } });
  } catch (err) {
    next(err);
  }
}

export async function removeApiEndpoint(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.params.id, userId, true);
    if (!project) {
      return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));
    }

    const nextEndpoints = project.apiEndpoints.filter((ep) => String(ep._id) !== req.params.endpointId);
    const updated = await projectRepo.update(db, project._id, userId, { apiEndpoints: nextEndpoints });
    res.json({ success: true, data: { project: updated } });
  } catch (err) {
    next(err);
  }
}
