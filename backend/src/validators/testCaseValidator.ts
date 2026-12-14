import { z } from 'zod';

export const testStepSchema = z.object({
  stepNumber: z.number().int().positive(),
  action: z.enum([
    'navigate',
    'click',
    'fill',
    'select',
    'press',
    'wait',
    'assert_visible',
    'assert_text',
    'assert_url',
    'assert_title'
  ]),
  targetSelector: z.string().optional(),
  fallbackSelector: z.string().optional(),
  inputValue: z.string().optional(),
  expectedValue: z.string().optional(),
  description: z.string().optional().default('')
});

export const createTestCaseSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(3).max(2000),
  preconditions: z.array(z.string()).optional().default([]),
  testType: z.enum(['ui', 'api']).default('ui'),
  category: z.enum(['positive', 'negative', 'boundary', 'form_validation', 'navigation', 'api_contract']).default('positive'),
  priority: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  steps: z.array(testStepSchema).optional().default([]),
  apiConfig: z
    .object({
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      url: z.string().url(),
      headers: z.record(z.string(), z.string()).optional(),
      queryParams: z.record(z.string(), z.string()).optional(),
      body: z.unknown().optional(),
      expectedStatus: z.number().int().min(100).max(599),
      expectedBodyFields: z.array(z.string()).optional(),
      maxResponseTimeMs: z.number().int().positive().optional()
    })
    .optional(),
  expectedResult: z.string().trim().min(3).max(1000),
  approvalStatus: z.enum(['pending_review', 'approved', 'rejected']).optional()
});

export const updateTestCaseSchema = createTestCaseSchema.partial();

export const approvalSchema = z.object({
  approvalStatus: z.enum(['approved', 'rejected', 'pending_review'])
});

export const runTestsSchema = z.object({
  triggerType: z.enum(['all_approved', 'selected', 'single']).default('all_approved'),
  testCaseIds: z.array(z.string()).optional()
});
