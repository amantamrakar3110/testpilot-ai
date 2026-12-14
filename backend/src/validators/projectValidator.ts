import { z } from 'zod';

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(120),
  websiteUrl: z.string().trim().url('Please provide a valid http/https website URL'),
  description: z.string().trim().max(1000).optional().default(''),
  environment: z.enum(['production', 'staging', 'development', 'qa']).default('staging'),
  authorizationConfirmed: z.literal(true, {
    error: 'You must confirm ownership or explicit authorization to test this website'
  })
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  websiteUrl: z.string().trim().url().optional(),
  description: z.string().trim().max(1000).optional(),
  environment: z.enum(['production', 'staging', 'development', 'qa']).optional(),
  status: z.enum(['active', 'archived']).optional(),
  authorizationConfirmed: z.boolean().optional()
});

export const apiEndpointSchema = z.object({
  name: z.string().trim().min(1).max(120),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  url: z.string().trim().url(),
  headers: z.record(z.string(), z.string()).optional().default({}),
  queryParams: z.record(z.string(), z.string()).optional().default({}),
  body: z.unknown().optional(),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  expectedBodyFields: z.array(z.string()).optional().default([]),
  maxResponseTimeMs: z.number().int().positive().max(60000).default(3000),
  secretHeaderKey: z.string().optional(),
  secretHeaderValue: z.string().optional()
});
