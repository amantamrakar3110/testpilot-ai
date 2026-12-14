import { z } from 'zod';

export const connectGithubSchema = z.object({
  token: z.string().trim().min(10, 'Valid GitHub Personal Access Token is required'),
  label: z.string().trim().max(80).optional().default('GitHub Integration')
});

export const selectGithubRepoSchema = z.object({
  projectId: z.string().min(1),
  owner: z.string().trim().min(1),
  repo: z.string().trim().min(1)
});

export const analyzePrImpactSchema = z.object({
  projectId: z.string().min(1),
  owner: z.string().trim().min(1),
  repo: z.string().trim().min(1),
  pullNumber: z.number().int().positive()
});
