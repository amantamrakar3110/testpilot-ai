import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { notificationRepo } from '../repositories';
import { AppError } from '../utils/appError';

export async function listNotifications(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const [notifications, unreadCount] = await Promise.all([
      notificationRepo.listRecent(db, userId, 30),
      notificationRepo.countUnread(db, userId)
    ]);
    res.json({ success: true, data: { notifications, unreadCount } });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const notification = await notificationRepo.markRead(req.supabase!, req.params.id, req.user!.id);
    if (!notification) {
      return next(new AppError('Notification not found', 404, 'NOT_FOUND'));
    }
    res.json({ success: true, data: { notification } });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await notificationRepo.markAllRead(req.supabase!, req.user!.id);
    res.json({ success: true, data: { message: 'All notifications marked as read' } });
  } catch (err) {
    next(err);
  }
}
