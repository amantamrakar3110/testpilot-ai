import { z } from 'zod';

export const createBugSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(4000),
  reproductionSteps: z.array(z.string()).optional().default([]),
  expectedBehavior: z.string().trim().max(1000).optional().default(''),
  actualBehavior: z.string().trim().max(1000).optional().default(''),
  severity: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  priority: z.enum(['p0', 'p1', 'p2', 'p3']).default('p2')
});

export const updateBugSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().min(5).max(4000).optional(),
  reproductionSteps: z.array(z.string()).optional(),
  expectedBehavior: z.string().trim().max(1000).optional(),
  actualBehavior: z.string().trim().max(1000).optional(),
  severity: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  priority: z.enum(['p0', 'p1', 'p2', 'p3']).optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed', 'reopened']).optional()
});

export const addBugCommentSchema = z.object({
  text: z.string().trim().min(1, 'Comment cannot be empty').max(2000)
});
