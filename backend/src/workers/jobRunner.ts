import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';

export interface BackgroundJobPayload {
  executionId: string;
  projectId: string;
  userId: string;
  accessToken?: string;
}

type JobProcessor = (payload: BackgroundJobPayload, signal: AbortSignal) => Promise<void>;

const CANCEL_CHANNEL = 'testpilot:cancel';
const activeAbortControllers = new Map<string, AbortController>();
let bullQueue: Queue | null = null;
let bullWorker: Worker | null = null;
let pubClient: IORedis | null = null;
let subClient: IORedis | null = null;
let registeredProcessor: JobProcessor | null = null;

export function registerJobProcessor(processor: JobProcessor): void {
  registeredProcessor = processor;

  if (env.REDIS_URL && !bullQueue) {
    try {
      const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
      pubClient = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
      subClient = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

      subClient.subscribe(CANCEL_CHANNEL).catch(() => undefined);
      subClient.on('message', (channel, executionId) => {
        if (channel === CANCEL_CHANNEL) {
          const controller = activeAbortControllers.get(executionId);
          if (controller) controller.abort();
        }
      });

      bullQueue = new Queue('testpilot-jobs', { connection });
      bullWorker = new Worker(
        'testpilot-jobs',
        async (job) => {
          const payload = job.data as BackgroundJobPayload;
          const controller = new AbortController();
          activeAbortControllers.set(payload.executionId, controller);
          try {
            await processor(payload, controller.signal);
          } finally {
            activeAbortControllers.delete(payload.executionId);
          }
        },
        { connection, concurrency: 2 }
      );
      logger.info('BullMQ worker initialized with Redis and distributed cancellation');
    } catch (err) {
      logger.warn('Failed to initialize BullMQ/Redis; falling back to in-process async worker', {
        error: err instanceof Error ? err.message : 'Unknown error'
      });
      bullQueue = null;
    }
  }
}

export async function enqueueBackgroundJob(payload: BackgroundJobPayload): Promise<void> {
  if (bullQueue) {
    await bullQueue.add('orchestration-job', payload, {
      jobId: payload.executionId,
      removeOnComplete: true,
      removeOnFail: 20
    });
    return;
  }

  if (!registeredProcessor) {
    throw new Error('Background job processor is not registered');
  }

  const controller = new AbortController();
  activeAbortControllers.set(payload.executionId, controller);

  setImmediate(async () => {
    try {
      await registeredProcessor!(payload, controller.signal);
    } catch (err) {
      logger.error('In-process background job crashed', {
        executionId: payload.executionId,
        error: err instanceof Error ? err.message : 'Unknown error'
      });
    } finally {
      activeAbortControllers.delete(payload.executionId);
    }
  });
}

export function cancelActiveJob(executionId: string): boolean {
  if (pubClient) {
    pubClient.publish(CANCEL_CHANNEL, executionId).catch(() => undefined);
  }
  const controller = activeAbortControllers.get(executionId);
  if (controller) {
    controller.abort();
    return true;
  }
  return Boolean(pubClient);
}

export async function shutdownJobRunner(): Promise<void> {
  for (const controller of activeAbortControllers.values()) {
    controller.abort();
  }
  activeAbortControllers.clear();
  if (bullWorker) await bullWorker.close();
  if (bullQueue) await bullQueue.close();
  if (subClient) await subClient.quit();
  if (pubClient) await pubClient.quit();
}
