import { describe, expect, it } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('TestPilot AI Live Supabase Integration Probes', () => {
  it('returns healthy status and feature flags on /api/health', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('healthy');
    expect(typeof health.body.data.features.supabaseConfigured).toBe('boolean');
    expect(typeof health.body.data.features.geminiConfigured).toBe('boolean');
  });

  it('rejects unauthenticated requests to protected routes', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
