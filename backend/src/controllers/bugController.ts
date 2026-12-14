import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { bugRepo, projectRepo } from '../repositories';
import { AppError } from '../utils/appError';
import { sha256Hash } from '../utils/crypto';

export async function listBugs(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));

    const { bugs, total } = await bugRepo.list(req.supabase!, {
      userId: req.user!.id,
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      page,
      limit
    });

    res.json({
      success: true,
      data: {
        bugs,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function createBug(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const project = await projectRepo.findById(db, req.body.projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const existingCount = await bugRepo.countByProject(db, project._id);
    const bugCode = `BUG-${String(existingCount + 1).padStart(3, '0')}`;
    const signatureHash = sha256Hash(`${project._id}:${req.body.title.toLowerCase().trim()}`);

    const bug = await bugRepo.create(db, {
      ...req.body,
      bugCode,
      userId,
      projectId: project._id,
      signatureHash,
      source: 'manual',
      status: 'open'
    });

    res.status(201).json({ success: true, data: { bug } });
  } catch (err) {
    next(err);
  }
}

export async function getBug(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const bug = await bugRepo.findById(req.supabase!, req.params.id, req.user!.id);
    if (!bug) return next(new AppError('Bug not found', 404, 'NOT_FOUND'));

    res.json({ success: true, data: { bug } });
  } catch (err) {
    next(err);
  }
}

export async function updateBug(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const bug = await bugRepo.update(req.supabase!, req.params.id, req.user!.id, req.body);
    if (!bug) return next(new AppError('Bug not found', 404, 'NOT_FOUND'));
    res.json({ success: true, data: { bug } });
  } catch (err) {
    next(err);
  }
}

export async function addBugComment(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const bug = await bugRepo.findById(db, req.params.id, req.user!.id);
    if (!bug) return next(new AppError('Bug not found', 404, 'NOT_FOUND'));

    const updatedComments = [
      ...bug.comments,
      {
        _id: crypto.randomUUID(),
        authorId: req.user!.id,
        authorName: req.user!.name,
        text: req.body.text,
        createdAt: new Date().toISOString()
      }
    ];

    const updated = await bugRepo.update(db, bug._id, req.user!.id, { comments: updatedComments });
    res.status(201).json({ success: true, data: { bug: updated } });
  } catch (err) {
    next(err);
  }
}
