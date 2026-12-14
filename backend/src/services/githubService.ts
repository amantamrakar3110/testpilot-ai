import axios from 'axios';
import { z } from 'zod';
import { isGeminiConfigured, runStructuredAgent } from '../agents/geminiClient';
import { ITestCase } from '../models';
import { AppError } from '../utils/appError';

const prImpactSchema = z.object({
  summary: z.string(),
  riskLevel: z.enum(['high', 'medium', 'low']),
  impactedTestCaseCodes: z.array(z.string()),
  recommendedRegressionAreas: z.array(z.string())
});

export async function verifyGithubToken(token: string): Promise<{ login: string; avatarUrl: string; name: string }> {
  const res = await axios.get('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TestPilot-AI'
    },
    timeout: 10000,
    validateStatus: () => true
  });

  if (res.status !== 200) {
    throw new AppError('GitHub rejected the token. Please check token scopes (repo:read) and validity.', 401, 'GITHUB_AUTH_FAILED');
  }

  return {
    login: res.data.login,
    avatarUrl: res.data.avatar_url,
    name: res.data.name || res.data.login
  };
}

export async function listUserRepos(token: string) {
  const res = await axios.get('https://api.github.com/user/repos?sort=updated&per_page=40', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TestPilot-AI'
    },
    timeout: 10000,
    validateStatus: () => true
  });

  if (res.status !== 200) {
    throw new AppError('Failed to fetch GitHub repositories', 502, 'GITHUB_API_ERROR');
  }

  return (res.data as Array<Record<string, unknown>>).map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    owner: (r.owner as { login: string })?.login,
    private: r.private,
    defaultBranch: r.default_branch,
    updatedAt: r.updated_at,
    htmlUrl: r.html_url
  }));
}

export async function listRepoPullRequests(token: string, owner: string, repo: string) {
  const res = await axios.get(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&per_page=20`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TestPilot-AI'
      },
      timeout: 10000,
      validateStatus: () => true
    }
  );

  if (res.status !== 200) {
    throw new AppError(`Failed to load pull requests for ${owner}/${repo}`, 502, 'GITHUB_API_ERROR');
  }

  return (res.data as Array<Record<string, unknown>>).map((pr) => ({
    number: pr.number,
    title: pr.title,
    state: pr.state,
    author: (pr.user as { login: string })?.login,
    headBranch: (pr.head as { ref: string })?.ref,
    baseBranch: (pr.base as { ref: string })?.ref,
    createdAt: pr.created_at,
    htmlUrl: pr.html_url
  }));
}

export async function getPullRequestChangedFiles(token: string, owner: string, repo: string, pullNumber: number) {
  const res = await axios.get(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}/files?per_page=100`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TestPilot-AI'
      },
      timeout: 10000,
      validateStatus: () => true
    }
  );

  if (res.status !== 200) {
    throw new AppError(`Failed to fetch changed files for PR #${pullNumber}`, 502, 'GITHUB_API_ERROR');
  }

  return (res.data as Array<Record<string, unknown>>).map((f) => ({
    filename: String(f.filename),
    status: String(f.status),
    additions: Number(f.additions || 0),
    deletions: Number(f.deletions || 0)
  }));
}

export async function analyzePrTestImpact(params: {
  changedFiles: Array<{ filename: string; status: string; additions: number; deletions: number }>;
  projectTestCases: ITestCase[];
  prTitle?: string;
}) {
  const { changedFiles, projectTestCases, prTitle } = params;

  if (isGeminiConfigured()) {
    const payload = JSON.stringify({
      prTitle: prTitle || 'Pull Request',
      changedFiles,
      existingTestCases: projectTestCases.map((tc) => ({
        caseCode: tc.caseCode,
        title: tc.title,
        category: tc.category,
        priority: tc.priority,
        description: tc.description
      }))
    });

    return runStructuredAgent({
      name: 'GitHub PR Impact Analyst',
      instructions:
        'You analyze read-only Pull Request changed files against existing QA test cases. Identify impacted test case codes and recommend regression areas.',
      input: `Assess test impact for this PR:\n${payload}`,
      outputSchema: prImpactSchema
    });
  }

  const tokens = new Set(
    changedFiles
      .flatMap((f) => f.filename.toLowerCase().split(/[\/._-]+/))
      .filter((t) => t.length >= 3)
  );

  const impacted = projectTestCases
    .filter((tc) => {
      const hay = `${tc.title} ${tc.description}`.toLowerCase();
      return Array.from(tokens).some((tok) => hay.includes(tok));
    })
    .map((tc) => tc.caseCode);

  return {
    summary: `Deterministic path-matching across ${changedFiles.length} changed file(s). Configure GEMINI_API_KEY for semantic AI impact analysis.`,
    riskLevel: changedFiles.length > 10 ? ('high' as const) : changedFiles.length > 3 ? ('medium' as const) : ('low' as const),
    impactedTestCaseCodes: impacted,
    recommendedRegressionAreas: changedFiles.slice(0, 6).map((f) => `Verify flows touching ${f.filename}`)
  };
}
