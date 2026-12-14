import { NextFunction, Request, Response } from 'express';
import { createSupabaseAnonClient, createSupabaseUserClient, DbClient } from '../config/supabase';
import { userRepo } from '../repositories';
import { AppError } from '../utils/appError';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
  accessToken?: string;
  supabase?: DbClient;
}

export async function authenticate(req: AuthRequest, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError('Invalid authorization token', 401, 'UNAUTHORIZED'));
    }

    const anonClient = createSupabaseAnonClient();
    const { data, error } = await anonClient.auth.getUser(token);
    if (error || !data.user) {
      return next(new AppError('Invalid or expired session token', 401, 'UNAUTHORIZED'));
    }

    const userClient = createSupabaseUserClient(token);
    let profile = await userRepo.findById(userClient, data.user.id);

    if (!profile) {
      const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
      profile = await userRepo.upsertProfile(userClient, {
        id: data.user.id,
        email: data.user.email || '',
        name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : (data.user.email || 'User').split('@')[0],
        role:
          typeof meta.role === 'string' && ['developer', 'qa_engineer', 'qa_lead', 'admin'].includes(meta.role)
            ? (meta.role as 'developer' | 'qa_engineer' | 'qa_lead' | 'admin')
            : 'qa_engineer',
        jobTitle: typeof meta.jobTitle === 'string' ? meta.jobTitle : 'QA Engineer'
      });
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      name: profile.name,
      role: profile.role
    };
    req.accessToken = token;
    req.supabase = userClient;
    next();
  } catch (err) {
    if (err instanceof AppError) {
      return next(err);
    }
    next(new AppError('Invalid or expired session token', 401, 'UNAUTHORIZED'));
  }
}
