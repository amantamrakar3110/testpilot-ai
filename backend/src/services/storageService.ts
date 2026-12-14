import path from 'path';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { DbClient } from '../config/supabase';

function buildObjectPath(userId: string, filename: string): string {
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${userId}/${safeName}`;
}

export async function uploadScreenshotBuffer(params: {
  db: DbClient;
  userId: string;
  filename: string;
  buffer: Buffer;
}): Promise<string> {
  const objectPath = buildObjectPath(params.userId, params.filename);
  const { error } = await params.db.storage.from(env.SUPABASE_STORAGE_BUCKET).upload(objectPath, params.buffer, {
    contentType: 'image/png',
    upsert: true
  });

  if (error) {
    logger.warn('Failed to upload screenshot to Supabase Storage', {
      objectPath,
      error: error.message
    });
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return path.basename(objectPath);
}

export async function downloadScreenshotBuffer(params: {
  db: DbClient;
  userId: string;
  filename: string;
}): Promise<Buffer | null> {
  const objectPath = buildObjectPath(params.userId, params.filename);
  const { data, error } = await params.db.storage.from(env.SUPABASE_STORAGE_BUCKET).download(objectPath);
  if (error || !data) {
    return null;
  }
  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function deleteScreenshotFiles(params: {
  db: DbClient;
  userId: string;
  filenames: string[];
}): Promise<void> {
  if (params.filenames.length === 0) return;
  const paths = params.filenames.map((f) => buildObjectPath(params.userId, f));
  const { error } = await params.db.storage.from(env.SUPABASE_STORAGE_BUCKET).remove(paths);
  if (error) {
    logger.warn('Best-effort screenshot cleanup failed', { error: error.message });
  }
}
