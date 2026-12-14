import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { isGeminiConfigured } from './agents/geminiClient';
import { env } from './config/env';
import { checkSupabaseReadiness, hasSupabaseAdmin, isSupabaseConfigured } from './config/supabase';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimiter';
import authRoutes from './routes/authRoutes';
import bugRoutes from './routes/bugRoutes';
import executionRoutes from './routes/executionRoutes';
import githubRoutes from './routes/githubRoutes';
import notificationRoutes from './routes/notificationRoutes';
import orchestratorRoutes from './routes/orchestratorRoutes';
import projectRoutes from './routes/projectRoutes';
import reportRoutes from './routes/reportRoutes';
import testCaseRoutes from './routes/testCaseRoutes';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );

  app.use(
    cors({
      origin: env.FRONTEND_URL.split(',').map((s) => s.trim()),
      credentials: true
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        service: 'TestPilot AI Backend',
        status: 'healthy',
        timestamp: new Date().toISOString(),
        features: {
          supabaseConfigured: isSupabaseConfigured(),
          supabaseAdminConfigured: hasSupabaseAdmin(),
          geminiConfigured: isGeminiConfigured(),
          redisConfigured: Boolean(env.REDIS_URL)
        }
      }
    });
  });

  app.get('/api/ready', async (_req, res) => {
    const readiness = await checkSupabaseReadiness();
    res.status(readiness.connected ? 200 : 503).json({
      success: readiness.connected,
      data: {
        database: readiness.connected ? 'connected' : 'disconnected',
        ...(readiness.detail ? { detail: readiness.detail } : {})
      }
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/orchestrator', orchestratorRoutes);
  app.use('/api', testCaseRoutes);
  app.use('/api', executionRoutes);
  app.use('/api/bugs', bugRoutes);
  app.use('/api', reportRoutes);
  app.use('/api/github', githubRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
