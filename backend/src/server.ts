import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { isSupabaseConfigured } from './config/supabase';
import { initOrchestrator, recoverStaleJobs } from './orchestrator/orchestratorService';
import { shutdownJobRunner } from './workers/jobRunner';

async function bootstrap() {
  await recoverStaleJobs();
  initOrchestrator();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`TestPilot AI Backend listening on port ${env.PORT}`, {
      env: env.NODE_ENV,
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(env.GEMINI_API_KEY)
    });
  });

  const gracefulShutdown = async (signal: string) => {
    logger.info(`Received ${signal}; shutting down gracefully`);
    server.close(async () => {
      await shutdownJobRunner();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start TestPilot AI server', {
    error: err instanceof Error ? err.message : 'Unknown startup error'
  });
  process.exit(1);
});
