import { PostgrestError } from '@supabase/supabase-js';
import { AppError } from '../utils/appError';

export function throwIfDbError(error: PostgrestError | null, context?: string): void {
  if (!error) return;
  if (error.code === '23505') {
    throw new AppError('A record with these unique details already exists.', 409, 'DUPLICATE_RESOURCE');
  }
  if (error.code === '22P02') {
    throw new AppError('Invalid identifier format', 400, 'INVALID_ID');
  }
  if (error.code === '23503') {
    throw new AppError('Referenced resource does not exist', 400, 'REFERENCE_NOT_FOUND');
  }
  throw new AppError(
    context ? `${context}: ${error.message}` : error.message,
    500,
    'DATABASE_ERROR'
  );
}
