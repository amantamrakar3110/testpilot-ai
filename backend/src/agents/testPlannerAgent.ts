import { z } from 'zod';
import { DbClient } from '../config/supabase';
import { IProject, ITestPlan } from '../models';
import { testCaseRepo, testPlanRepo } from '../repositories';
import { defineTool, runStructuredAgent } from './geminiClient';

const testPlanOutputSchema = z.object({
  title: z.string(),
  summary: z.string(),
  userJourneys: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      priority: z.enum(['critical', 'high', 'medium', 'low']),
      entryPath: z.string(),
      stepsOverview: z.array(z.string())
    })
  ),
  scenarios: z.array(
    z.object({
      scenarioId: z.string(),
      title: z.string(),
      category: z.enum(['positive', 'negative', 'boundary', 'form_validation', 'navigation', 'api_contract']),
      priority: z.enum(['critical', 'high', 'medium', 'low']),
      rationale: z.string(),
      targetPage: z.string()
    })
  )
});

export function buildTestPlannerTools(db: DbClient, project: IProject, userId: string) {
  const getDiscoveredPageDetails = defineTool({
    name: 'get_discovered_page_details',
    description: 'Inspect forms, input fields, and interactive elements for a specific discovered page path.',
    parameters: z.object({
      pagePath: z.string().describe('URL path such as "/" or "/login"')
    }),
    execute: async ({ pagePath }) => {
      const pages = project.latestAnalysis?.pagesDiscovered || [];
      const found = pages.find((p) => p.path === pagePath) || pages.find((p) => p.url.includes(pagePath));
      if (!found) {
        return JSON.stringify({ found: false, availablePaths: pages.map((p) => p.path) });
      }
      return JSON.stringify({
        found: true,
        url: found.url,
        title: found.title,
        pageType: found.pageType,
        forms: found.forms,
        interactiveElements: found.interactiveElements
      });
    }
  });

  const getExistingTestCases = defineTool({
    name: 'get_existing_test_cases',
    description: 'Fetch existing test cases in this project to avoid generating duplicate test scenarios.',
    parameters: z.object({
      limit: z.number().int().min(1).max(50).optional().default(25)
    }),
    execute: async ({ limit }) => {
      const { testCases } = await testCaseRepo.list(db, {
        projectId: project._id,
        userId,
        page: 1,
        limit
      });
      return JSON.stringify({
        count: testCases.length,
        testCases: testCases.map((tc) => ({
          caseCode: tc.caseCode,
          title: tc.title,
          category: tc.category,
          priority: tc.priority,
          testType: tc.testType,
          approvalStatus: tc.approvalStatus
        }))
      });
    }
  });

  return [getDiscoveredPageDetails, getExistingTestCases] as const;
}

export async function runTestPlannerAgent(params: {
  db: DbClient;
  project: IProject;
  userId: string;
  agentExecutionId?: string;
}): Promise<ITestPlan> {
  const { db, project, userId, agentExecutionId } = params;
  const analysis = project.latestAnalysis;
  if (!analysis || analysis.pagesDiscovered.length === 0) {
    throw new Error('Website analysis must be completed before running the Test Planner Agent.');
  }

  const analysisOverview = JSON.stringify({
    projectName: project.name,
    websiteUrl: project.websiteUrl,
    environment: project.environment,
    summary: analysis.summary,
    pagesSummary: analysis.pagesDiscovered.map((p) => ({
      path: p.path,
      title: p.title,
      pageType: p.pageType,
      formsCount: p.formsCount,
      buttonsCount: p.buttonsCount
    })),
    userJourneys: analysis.userJourneys,
    testableFunctionalities: analysis.testableFunctionalities
  });

  const tools = buildTestPlannerTools(db, project, userId);

  const planOutput = await runStructuredAgent({
    name: 'Test Planner Agent',
    instructions: [
      'You are a Principal QA Automation Architect.',
      'Use your tools to inspect discovered page details (forms, fields, interactive elements) and check existing test cases before finalizing the Test Plan.',
      'Build a prioritized Test Plan covering core user journeys, positive flows, negative/error paths, boundary inputs, and form validation scenarios.',
      'Use concise scenarioIds like SCN-01, SCN-02, etc.'
    ].join('\n'),
    input: `Create a structured testing plan for:\n${analysisOverview}`,
    outputSchema: testPlanOutputSchema,
    tools,
    maxTurns: 10
  });

  await testPlanRepo.supersedeDrafts(db, project._id, userId);

  const testPlan = await testPlanRepo.create(db, {
    userId,
    projectId: project._id,
    agentExecutionId,
    title: planOutput.title,
    summary: planOutput.summary,
    targetUrl: project.websiteUrl,
    userJourneys: planOutput.userJourneys,
    scenarios: planOutput.scenarios,
    status: 'draft'
  });

  return testPlan;
}
