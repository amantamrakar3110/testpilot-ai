import { NextFunction, Response } from 'express';
import { env } from '../config/env';
import { createSupabaseAnonClient, createSupabaseUserClient, getSupabaseAdminClient, hasSupabaseAdmin } from '../config/supabase';
import { AuthRequest } from '../middleware/auth';
import { userRepo } from '../repositories';
import { AppError } from '../utils/appError';

export async function register(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, email, password, role, jobTitle } = req.body;
    const anon = createSupabaseAnonClient();

    const { data, error } = await anon.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          role: role || 'qa_engineer',
          jobTitle: jobTitle || 'QA Engineer',
          themePreference: 'dark'
        }
      }
    });

    if (error) {
      const status = error.message.toLowerCase().includes('already') ? 409 : 400;
      return next(new AppError(error.message, status, status === 409 ? 'EMAIL_EXISTS' : 'AUTH_REGISTER_FAILED'));
    }

    if (!data.user) {
      return next(new AppError('Registration failed', 400, 'AUTH_REGISTER_FAILED'));
    }

    let profile = null;
    if (data.session?.access_token) {
      const userClient = createSupabaseUserClient(data.session.access_token);
      profile = await userRepo.upsertProfile(userClient, {
        id: data.user.id,
        name,
        email: data.user.email || email,
        role: role || 'qa_engineer',
        jobTitle: jobTitle || 'QA Engineer',
        themePreference: 'dark'
      });
    } else if (hasSupabaseAdmin()) {
      const admin = getSupabaseAdminClient();
      profile = await userRepo.upsertProfile(admin, {
        id: data.user.id,
        name,
        email: data.user.email || email,
        role: role || 'qa_engineer',
        jobTitle: jobTitle || 'QA Engineer',
        themePreference: 'dark'
      });
    }

    res.status(201).json({
      success: true,
      data: {
        token: data.session?.access_token ?? null,
        refreshToken: data.session?.refresh_token ?? null,
        emailConfirmationRequired: !data.session,
        user: profile || {
          id: data.user.id,
          name,
          email: data.user.email || email,
          role: role || 'qa_engineer',
          jobTitle: jobTitle || 'QA Engineer',
          themePreference: 'dark',
          createdAt: new Date()
        }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body;
    const anon = createSupabaseAnonClient();
    const { data, error } = await anon.auth.signInWithPassword({ email, password });

    if (error || !data.session || !data.user) {
      return next(new AppError(error?.message || 'Invalid email or password', 401, 'INVALID_CREDENTIALS'));
    }

    const userClient = createSupabaseUserClient(data.session.access_token);
    let profile = await userRepo.findById(userClient, data.user.id);
    if (!profile) {
      const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
      profile = await userRepo.upsertProfile(userClient, {
        id: data.user.id,
        name: typeof meta.name === 'string' && meta.name ? meta.name : email.split('@')[0],
        email: data.user.email || email,
        role: 'qa_engineer',
        jobTitle: typeof meta.jobTitle === 'string' ? meta.jobTitle : 'QA Engineer'
      });
    }

    res.json({
      success: true,
      data: {
        token: data.session.access_token,
        refreshToken: data.session.refresh_token,
        user: profile
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (hasSupabaseAdmin() && req.accessToken) {
      const admin = getSupabaseAdminClient();
      await admin.auth.admin.signOut(req.accessToken, 'global').catch(() => undefined);
    } else if (req.supabase) {
      await req.supabase.auth.signOut().catch(() => undefined);
    }
    res.json({
      success: true,
      data: { message: 'Logged out successfully' }
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await userRepo.findById(req.supabase!, req.user!.id);
    if (!user) {
      return next(new AppError('User not found', 404, 'NOT_FOUND'));
    }
    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, jobTitle, themePreference } = req.body;
    const user = await userRepo.updateProfile(req.supabase!, req.user!.id, {
      name,
      jobTitle,
      themePreference
    });
    if (!user) {
      return next(new AppError('User not found', 404, 'NOT_FOUND'));
    }
    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { currentPassword, newPassword } = req.body;
    const anon = createSupabaseAnonClient();
    const { data: verifyData, error: verifyErr } = await anon.auth.signInWithPassword({
      email: req.user!.email,
      password: currentPassword
    });

    if (verifyErr || !verifyData.session) {
      return next(new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS'));
    }

    const verifiedClient = createSupabaseUserClient(verifyData.session.access_token);
    const { error: updateErr } = await verifiedClient.auth.updateUser({ password: newPassword });
    if (updateErr) {
      return next(new AppError(updateErr.message, 400, 'PASSWORD_UPDATE_FAILED'));
    }

    const { data: freshLogin } = await anon.auth.signInWithPassword({
      email: req.user!.email,
      password: newPassword
    });

    res.json({
      success: true,
      data: {
        message: 'Password changed successfully.',
        token: freshLogin.session?.access_token ?? verifyData.session.access_token
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email } = req.body;
    const anon = createSupabaseAnonClient();
    const redirectTo = `${env.FRONTEND_URL.split(',')[0].trim()}/reset-password`;
    const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      return next(new AppError(error.message, 400, 'RESET_PASSWORD_FAILED'));
    }

    res.json({
      success: true,
      data: {
        message: 'If an account matches this email, Supabase password reset instructions have been sent.',
        emailDeliveryConfigured: true
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { token, password } = req.body;
    const userClient = createSupabaseUserClient(token);
    const { error } = await userClient.auth.updateUser({ password });
    if (error) {
      return next(new AppError(error.message || 'Invalid or expired password reset token', 400, 'INVALID_RESET_TOKEN'));
    }

    res.json({
      success: true,
      data: { message: 'Password updated successfully. You may now sign in.' }
    });
  } catch (err) {
    next(err);
  }
}
