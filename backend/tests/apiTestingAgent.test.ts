import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { runApiTestingAgent } from '../src/agents/apiTestingAgent';
import { ITestCase } from '../src/models';

describe('API Testing Agent SSRF Redirect Guard', () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/redirect-ssrf') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, secret: 'sk-1234567890abcdef' }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        port = (server.address() as { port: number }).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('blocks SSRF redirects to internal/metadata targets even if initial URL is allowed', async () => {
    const tc: ITestCase = {
      _id: 'tc-api-001',
      userId: 'user-1',
      projectId: 'proj-1',
      caseCode: 'API-001',
      title: 'Redirect SSRF test',
      description: 'Test redirect blocking',
      preconditions: [],
      testType: 'api',
      category: 'api_contract',
      priority: 'high',
      steps: [],
      expectedResult: 'Blocked',
      approvalStatus: 'approved',
      source: 'manual',
      apiConfig: {
        method: 'GET',
        url: `http://127.0.0.1:${port}/redirect-ssrf`,
        expectedStatus: 200
      },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const result = await runApiTestingAgent(tc);
    expect(result.status).toBe('failed');
    expect(result.errorSummary).toMatch(/SSRF|Localhost|blocked/i);
  });
});
