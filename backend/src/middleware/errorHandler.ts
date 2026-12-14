import { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger';
import { AppError } from '../utils/appError';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      }
    });
    return;
  }

  const errorObj = err as { code?: string | number; message?: string };
  if (errorObj?.code === '23505') {
    res.status(409).json({
      success: false,
      error: { code: 'DUPLICATE_RESOURCE', message: 'A record with these unique details already exists.' }
    });
    return;
  }

  if (errorObj?.code === '22P02') {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid identifier format' }
    });
    return;
  }

  logger.error('Unhandled server error', {
    path: req.originalUrl,
    method: req.method,
    message: errorObj?.message || 'Unknown error'
  });

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : errorObj?.message || 'Internal server error'
    }
  });
}
