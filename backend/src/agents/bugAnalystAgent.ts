import { z } from 'zod';
import { DbClient } from '../config/supabase';
import { IBug, IProject, ITestResult, ITestRun } from '../models';
import { bugRepo } from '../repositories';
import { sha256Hash } from '../utils/crypto';
import { defineTool, isGeminiConfigured, runStructuredAgent } from './geminiClient';

const bugAnalysisSchema = z.object({
  bugs: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      reproductionSteps: z.array(z.string()),
      expectedBehavior: z.string(),
      actualBehavior: z.string(),
      aiSuggestedRootCause: z.string(),
      severity: z.enum(['critical', 'high', 'medium', 'low']),
      priority: z.enum(['p0', 'p1', 'p2', 'p3']),
      relatedCaseCodes: z.array(z.string())
    })
  )
});

export function buildBugAnalystTools(db: DbClient, project: IProject, failedResults: ITestResult[]) {
  const searchExistingOpenBugs = defineTool({
    name: 'search_existing_open_bugs',
    description: 'Search existing open/in-progress/reopened bugs in this project to detect duplicates before filing a new bug.',
    parameters: z.object({
      keyword: z.string().optional().describe('Optional keyword to match in existing bug titles')
    }),
    execute: async ({ keyword }) => {
      const existing = await bugRepo.findOpenByKeyword(db, project._id, keyword);
      return JSON.stringify({
        count: existing.length,
        bugs: existing.map((b) => ({
          bugCode: b.bugCode,
          title: b.title,
          severity: b.severity,
          status: b.status,
          actualBehavior: b.actualBehavior
        }))
      });
    }
  });

  const getFailureDiagnostics = defineTool({
    name: 'get_failure_diagnostics',
    description: 'Retrieve full step logs, console errors, network failures, and API response details for a failed test case code.',
    parameters: z.object({
      caseCode: z.string().describe('Test case code such as TC-001')
    }),
    execute: async ({ caseCode }) => {
      const found = failedResults.find((r) => r.caseCode === caseCode);
      if (!found) return JSON.stringify({ found: false });
      return JSON.stringify({
        found: true,
        caseCode: found.caseCode,
        title: found.title,
        errorSummary: found.errorSummary,
        stepLogs: found.stepLogs,
        consoleErrors: found.consoleErrors,
        networkFailures: found.networkFailures,
        apiResponse: found.apiResponse,
        screenshots: found.screenshots.map((s) => s.filename)
      });
    }
  });

  return [searchExistingOpenBugs, getFailureDiagnostics] as const;
}

export async function runBugAnalystAgent(params: {
  db: DbClient;
  project: IProject;
  testRun: ITestRun;
  failedResults: ITestResult[];
  userId: string;
}): Promise<IBug[]> {
  const { db, project, testRun, failedResults, userId } = params;
  if (failedResults.length === 0) return [];

  const createdOrUpdatedBugs: IBug[] = [];
  const existingBugCount = await bugRepo.countByProject(db, project._id);
  let nextBugNum = existingBugCount + 1;

  if (isGeminiConfigured()) {
    const failureDigest = JSON.stringify({
      projectName: project.name,
      websiteUrl: project.websiteUrl,
      runCode: testRun.runCode,
      failedTests: failedResults.map((r) => ({
        caseCode: r.caseCode,
        title: r.title,
        testType: r.testType,
        errorSummary: r.errorSummary,
        consoleErrors: r.consoleErrors.slice(0, 5),
        networkFailures: r.networkFailures.slice(0, 5),
        failedSteps: r.stepLogs.filter((s) => s.status === 'failed')
      }))
    });

    const aiAnalysis = await runStructuredAgent({
      name: 'Bug Analyst & Report Agent',
      instructions: [
        'You are a Senior QA Bug Triage Analyst.',
        'Use `search_existing_open_bugs` to check for duplicate bugs and `get_failure_diagnostics` to inspect full step/console/network evidence before grouping failures into bug reports.',
        'CRITICAL RULE: Clearly separate confirmed failure facts (actualBehavior) from speculative diagnosis (aiSuggestedRootCause). Prefix aiSuggestedRootCause with "AI Hypothesis (requires verification): ".',
        'Assign realistic severity (critical/high/medium/low) and priority (p0/p1/p2/p3).'
      ].join('\n'),
      input: `Analyze these deterministic test execution failures and generate structured bug reports:\n${failureDigest}`,
      outputSchema: bugAnalysisSchema,
      tools: buildBugAnalystTools(db, project, failedResults),
      maxTurns: 10
    });

    for (const draft of aiAnalysis.bugs) {
      const matchedResults = failedResults.filter((r) => draft.relatedCaseCodes.includes(r.caseCode));
      const linkedResults = matchedResults.length > 0 ? matchedResults : [failedResults[0]];
      const signatureHash = sha256Hash(`${project._id}:${draft.title.toLowerCase().trim()}`);

      const existingDuplicate = await bugRepo.findOpenBySignature(db, project._id, signatureHash);
      const screenshots = linkedResults.flatMap((r) => r.screenshots.map((s) => s.filename));
      const logRefs = linkedResults.flatMap((r) => [
        ...r.consoleErrors.slice(0, 3),
        ...r.networkFailures.slice(0, 3).map((n) => `${n.method} ${n.url} -> ${n.status || n.errorText}`)
      ]);

      if (existingDuplicate) {
        const mergedResults = Array.from(new Set([...existingDuplicate.testResultIds, ...linkedResults.map((r) => r._id)]));
        const mergedShots = Array.from(new Set([...existingDuplicate.screenshots, ...screenshots]));
        const updated = await bugRepo.update(db, existingDuplicate._id, userId, {
          testResultIds: mergedResults,
          screenshots: mergedShots
        });
        createdOrUpdatedBugs.push(updated || existingDuplicate);
        continue;
      }

      const bugCode = `BUG-${String(nextBugNum++).padStart(3, '0')}`;
      const bug = await bugRepo.create(db, {
        bugCode,
        userId,
        projectId: project._id,
        testRunId: testRun._id,
        testResultIds: linkedResults.map((r) => r._id),
        title: draft.title,
        description: draft.description,
        reproductionSteps: draft.reproductionSteps,
        expectedBehavior: draft.expectedBehavior,
        actualBehavior: draft.actualBehavior,
        aiSuggestedRootCause: draft.aiSuggestedRootCause,
        severity: draft.severity,
        priority: draft.priority,
        status: 'open',
        screenshots,
        logReferences: logRefs,
        signatureHash,
        source: 'ai_detected'
      });
      createdOrUpdatedBugs.push(bug);
    }

    return createdOrUpdatedBugs;
  }

  for (const res of failedResults) {
    const title = `Failure in ${res.caseCode}: ${res.title}`;
    const signatureHash = sha256Hash(`${project._id}:${res.caseCode}:${res.errorSummary || 'fail'}`);

    const existingDuplicate = await bugRepo.findOpenBySignature(db, project._id, signatureHash);
    if (existingDuplicate) {
      createdOrUpdatedBugs.push(existingDuplicate);
      continue;
    }

    const bugCode = `BUG-${String(nextBugNum++).padStart(3, '0')}`;
    const bug = await bugRepo.create(db, {
      bugCode,
      userId,
      projectId: project._id,
      testRunId: testRun._id,
      testResultIds: [res._id],
      title,
      description: `Automated test case ${res.caseCode} failed during run ${testRun.runCode}.`,
      reproductionSteps: res.stepLogs.map((s) => `${s.stepNumber}. ${s.action}: ${s.message}`),
      expectedBehavior: 'All test assertions pass without error.',
      actualBehavior: res.errorSummary || 'Test step assertion failed.',
      aiSuggestedRootCause: 'Gemini API key is not configured; AI root-cause diagnosis skipped.',
      severity: res.networkFailures.some((n) => (n.status ?? 0) >= 500) ? 'high' : 'medium',
      priority: 'p2',
      status: 'open',
      screenshots: res.screenshots.map((s) => s.filename),
      logReferences: [
        ...res.consoleErrors.slice(0, 3),
        ...res.networkFailures.slice(0, 3).map((n) => `${n.method} ${n.url} -> ${n.status || n.errorText}`)
      ],
      signatureHash,
      source: 'ai_detected'
    });
    createdOrUpdatedBugs.push(bug);
  }

  return createdOrUpdatedBugs;
}
