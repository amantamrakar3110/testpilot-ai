import axios from 'axios';
import { z } from 'zod';
import { redactSensitiveData } from '../config/logger';
import { DbClient } from '../config/supabase';
import { IProject, ITestCase } from '../models';
import { testCaseRepo } from '../repositories';
import { decryptSecret } from '../utils/crypto';
import { assertSafeExternalUrl } from '../utils/ssrfGuard';
import { defineTool, runStructuredAgent } from './geminiClient';

const generatedApiCasesSchema = z.object({
  apiTestCases: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      priority: z.enum(['critical', 'high', 'medium', 'low']),
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      url: z.string(),
      expectedStatus: z.number().int().min(100).max(599),
      expectedBodyFields: z.array(z.string()),
      maxResponseTimeMs: z.number().int().positive(),
      expectedResult: z.string()
    })
  )
});

export interface ApiExecutionResult {
  status: 'passed' | 'failed' | 'error';
  durationMs: number;
  stepLogs: Array<{
    stepNumber: number;
    action: string;
    status: 'passed' | 'failed';
    message: string;
    durationMs: number;
  }>;
  apiResponse?: {
    statusCode: number;
    responseTimeMs: number;
    bodyPreview: string;
    schemaValid: boolean;
  };
  errorSummary?: string;
}

export async function runApiTestingAgent(testCase: ITestCase, project?: IProject): Promise<ApiExecutionResult> {
  const start = Date.now();
  const cfg = testCase.apiConfig;
  if (!cfg || !cfg.url) {
    return {
      status: 'error',
      durationMs: Date.now() - start,
      stepLogs: [{ stepNumber: 1, action: 'api_request', status: 'failed', message: 'Missing apiConfig on test case', durationMs: 0 }],
      errorSummary: 'API test case has no apiConfig URL'
    };
  }

  try {
    await assertSafeExternalUrl(cfg.url);

    const headers: Record<string, string> = { ...(cfg.headers || {}) };
    if (project) {
      const matchingEndpoint = project.apiEndpoints.find((ep) => ep.url === cfg.url && ep.method === cfg.method);
      if (matchingEndpoint && matchingEndpoint.encryptedSecret) {
        try {
          const decrypted = JSON.parse(decryptSecret(matchingEndpoint.encryptedSecret)) as {
            key: string;
            value: string;
          };
          headers[decrypted.key] = decrypted.value;
        } catch {
          // Do not leak decryption internals
        }
      }
    }

    const reqStart = Date.now();
    let currentUrl = cfg.url;
    let response = await axios.request({
      method: cfg.method,
      url: currentUrl,
      headers,
      params: cfg.queryParams || {},
      data: cfg.body,
      timeout: cfg.maxResponseTimeMs || 10000,
      maxRedirects: 0,
      validateStatus: () => true
    });

    let redirectHops = 0;
    while ([301, 302, 303, 307, 308].includes(response.status) && response.headers.location && redirectHops < 5) {
      redirectHops++;
      const nextUrl = new URL(String(response.headers.location), currentUrl).href;
      await assertSafeExternalUrl(nextUrl);
      currentUrl = nextUrl;
      response = await axios.request({
        method: response.status === 303 ? 'GET' : cfg.method,
        url: currentUrl,
        headers,
        data: response.status === 303 ? undefined : cfg.body,
        timeout: cfg.maxResponseTimeMs || 10000,
        maxRedirects: 0,
        validateStatus: () => true
      });
    }
    const responseTimeMs = Date.now() - reqStart;

    const statusMatched = response.status === cfg.expectedStatus;
    const maxTime = cfg.maxResponseTimeMs || 10000;
    const timeOk = responseTimeMs <= maxTime;

    let schemaValid = true;
    const missingFields: string[] = [];
    if (cfg.expectedBodyFields && cfg.expectedBodyFields.length > 0) {
      if (response.data && typeof response.data === 'object') {
        for (const field of cfg.expectedBodyFields) {
          const parts = field.split('.');
          let curr: unknown = response.data;
          for (const part of parts) {
            if (curr && typeof curr === 'object' && part in (curr as Record<string, unknown>)) {
              curr = (curr as Record<string, unknown>)[part];
            } else {
              curr = undefined;
              break;
            }
          }
          if (curr === undefined) {
            schemaValid = false;
            missingFields.push(field);
          }
        }
      } else {
        schemaValid = false;
        missingFields.push(...cfg.expectedBodyFields);
      }
    }

    const redactedBody = redactSensitiveData(response.data);
    const bodyPreview = JSON.stringify(redactedBody ?? '').slice(0, 1000);

    const passed = statusMatched && timeOk && schemaValid;
    const failures: string[] = [];
    if (!statusMatched) failures.push(`Expected HTTP ${cfg.expectedStatus}, got ${response.status}`);
    if (!timeOk) failures.push(`Response time ${responseTimeMs}ms exceeded ${maxTime}ms SLA`);
    if (!schemaValid) failures.push(`Missing expected response fields: ${missingFields.join(', ')}`);

    return {
      status: passed ? 'passed' : 'failed',
      durationMs: Date.now() - start,
      stepLogs: [
        {
          stepNumber: 1,
          action: `${cfg.method} ${cfg.url}`,
          status: statusMatched ? 'passed' : 'failed',
          message: `Received HTTP ${response.status} in ${responseTimeMs}ms (expected ${cfg.expectedStatus})`,
          durationMs: responseTimeMs
        },
        {
          stepNumber: 2,
          action: 'validate_response_schema',
          status: schemaValid && timeOk ? 'passed' : 'failed',
          message: passed ? 'All response assertions satisfied' : failures.join('; '),
          durationMs: 0
        }
      ],
      apiResponse: {
        statusCode: response.status,
        responseTimeMs,
        bodyPreview,
        schemaValid
      },
      ...(passed ? {} : { errorSummary: failures.join('; ') })
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'API execution failed';
    return {
      status: 'failed',
      durationMs: Date.now() - start,
      stepLogs: [
        {
          stepNumber: 1,
          action: `${cfg.method} ${cfg.url}`,
          status: 'failed',
          message: String(redactSensitiveData(msg)),
          durationMs: Date.now() - start
        }
      ],
      errorSummary: String(redactSensitiveData(msg))
    };
  }
}

export async function runAiApiTestCaseGeneratorAgent(params: {
  db: DbClient;
  project: IProject;
  userId: string;
}): Promise<ITestCase[]> {
  const { db, project, userId } = params;
  if (!project.apiEndpoints || project.apiEndpoints.length === 0) {
    return [];
  }

  const probeAuthorizedEndpoint = defineTool({
    name: 'probe_authorized_endpoint',
    description:
      'Execute an SSRF-guarded HTTP GET/POST/PUT/PATCH/DELETE probe against a configured project endpoint and return redacted status, latency, and JSON top-level keys.',
    parameters: z.object({
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      url: z.string()
    }),
    execute: async ({ method, url }) => {
      try {
        await assertSafeExternalUrl(url);
        const res = await axios.request({
          method,
          url,
          timeout: 8000,
          maxRedirects: 0,
          validateStatus: () => true
        });
        const keys =
          res.data && typeof res.data === 'object' && !Array.isArray(res.data)
            ? Object.keys(res.data as Record<string, unknown>).slice(0, 20)
            : [];
        return JSON.stringify({
          statusCode: res.status,
          topLevelJsonKeys: keys,
          bodyPreview: JSON.stringify(redactSensitiveData(res.data) ?? '').slice(0, 400)
        });
      } catch (err) {
        return JSON.stringify({ error: err instanceof Error ? err.message : 'Probe failed' });
      }
    }
  });

  const endpointsDigest = JSON.stringify(
    project.apiEndpoints.map((ep) => ({
      name: ep.name,
      method: ep.method,
      url: ep.url,
      expectedStatus: ep.expectedStatus,
      expectedBodyFields: ep.expectedBodyFields,
      maxResponseTimeMs: ep.maxResponseTimeMs
    }))
  );

  const aiResult = await runStructuredAgent({
    name: 'API Testing Agent',
    instructions: [
      'You are an API QA Automation Architect.',
      'Inspect the authorized project API endpoints, optionally probe safe GET endpoints via `probe_authorized_endpoint`, and produce positive and negative/contract API test cases.',
      'Never include raw secret tokens in generated output.'
    ].join('\n'),
    input: `Generate API contract & SLA test cases for these endpoints:\n${endpointsDigest}`,
    outputSchema: generatedApiCasesSchema,
    tools: [probeAuthorizedEndpoint],
    maxTurns: 8
  });

  const existingCount = await testCaseRepo.countByProject(db, project._id);
  const created: ITestCase[] = [];

  for (let i = 0; i < aiResult.apiTestCases.length; i++) {
    const tc = aiResult.apiTestCases[i];
    const caseCode = `TC-${String(existingCount + i + 1).padStart(3, '0')}`;
    const doc = await testCaseRepo.create(db, {
      userId,
      projectId: project._id,
      caseCode,
      title: tc.title,
      description: tc.description,
      preconditions: ['Authorized API endpoint is reachable'],
      testType: 'api',
      category: 'api_contract',
      priority: tc.priority,
      steps: [],
      apiConfig: {
        method: tc.method,
        url: tc.url,
        expectedStatus: tc.expectedStatus,
        expectedBodyFields: tc.expectedBodyFields,
        maxResponseTimeMs: tc.maxResponseTimeMs
      },
      expectedResult: tc.expectedResult,
      approvalStatus: 'pending_review',
      source: 'ai_generated'
    });
    created.push(doc);
  }

  return created;
}
