import { NextFunction, Response } from 'express';
import { DbClient } from '../config/supabase';
import { AuthRequest } from '../middleware/auth';
import { IIntegration } from '../models';
import { integrationRepo, projectRepo, testCaseRepo } from '../repositories';
import {
  analyzePrTestImpact,
  getPullRequestChangedFiles,
  listRepoPullRequests,
  listUserRepos,
  verifyGithubToken
} from '../services/githubService';
import { AppError } from '../utils/appError';
import { decryptSecret, encryptSecret } from '../utils/crypto';

async function getUserGithubToken(
  db: DbClient,
  userId: string
): Promise<{ integration: IIntegration; token: string }> {
  const integration = await integrationRepo.findByUserProvider(db, userId, 'github', true, true);
  if (!integration || !integration.encryptedToken) {
    throw new AppError(
      'GitHub account is not connected. Connect a read-only GitHub Personal Access Token first.',
      400,
      'GITHUB_NOT_CONNECTED'
    );
  }
  return { integration, token: decryptSecret(integration.encryptedToken) };
}

export async function getGithubStatus(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const integration = await integrationRepo.findByUserProvider(req.supabase!, req.user!.id, 'github', false, false);
    res.json({
      success: true,
      data: {
        connected: Boolean(integration && integration.status === 'connected'),
        integration: integration || null
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function connectGithub(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token, label } = req.body;
    const ghUser = await verifyGithubToken(token);
    const encryptedToken = encryptSecret(token);

    const integration = await integrationRepo.upsertGithub(req.supabase!, {
      userId: req.user!.id,
      label: label || `GitHub (${ghUser.login})`,
      encryptedToken,
      metadata: {
        username: ghUser.login,
        name: ghUser.name,
        avatarUrl: ghUser.avatarUrl,
        selectedRepos: {}
      }
    });

    res.json({ success: true, data: { integration } });
  } catch (err) {
    next(err);
  }
}

export async function disconnectGithub(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await integrationRepo.deleteByUserProvider(req.supabase!, req.user!.id, 'github');
    res.json({ success: true, data: { message: 'GitHub integration disconnected' } });
  } catch (err) {
    next(err);
  }
}

export async function getRepositories(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token } = await getUserGithubToken(req.supabase!, req.user!.id);
    const repos = await listUserRepos(token);
    res.json({ success: true, data: { repositories: repos } });
  } catch (err) {
    next(err);
  }
}

export async function selectProjectRepository(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const { projectId, owner, repo } = req.body;
    const project = await projectRepo.findById(db, projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const { integration } = await getUserGithubToken(db, userId);
    const selectedRepos = { ...((integration.metadata.selectedRepos as Record<string, unknown>) || {}) };
    selectedRepos[projectId] = { owner, repo, selectedAt: new Date().toISOString() };

    const safe = await integrationRepo.updateMetadata(db, integration._id, userId, {
      ...integration.metadata,
      selectedRepos
    });

    res.json({ success: true, data: { integration: safe } });
  } catch (err) {
    next(err);
  }
}

export async function getPullRequests(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { owner, repo } = req.params;
    const { token } = await getUserGithubToken(req.supabase!, req.user!.id);
    const pullRequests = await listRepoPullRequests(token, owner, repo);
    res.json({ success: true, data: { pullRequests } });
  } catch (err) {
    next(err);
  }
}

export async function analyzePrImpact(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const { projectId, owner, repo, pullNumber } = req.body;
    const project = await projectRepo.findById(db, projectId, userId);
    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    const { token } = await getUserGithubToken(db, userId);
    const [changedFiles, { testCases: projectTestCases }] = await Promise.all([
      getPullRequestChangedFiles(token, owner, repo, pullNumber),
      testCaseRepo.list(db, { projectId: project._id, userId })
    ]);

    const impact = await analyzePrTestImpact({
      changedFiles,
      projectTestCases
    });

    res.json({
      success: true,
      data: {
        pullNumber,
        repository: `${owner}/${repo}`,
        changedFiles,
        impact
      }
    });
  } catch (err) {
    next(err);
  }
}
