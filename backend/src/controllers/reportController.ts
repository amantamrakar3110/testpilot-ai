import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import {
  agentExecutionRepo,
  bugRepo,
  projectRepo,
  testCaseRepo,
  testResultRepo,
  testRunRepo
} from '../repositories';
import { AppError } from '../utils/appError';
import { streamTestRunPdfReport } from '../utils/pdfGenerator';

export async function getDashboardSummary(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;

    const [totalProjects, totalTestCases, allRuns, bugSeverities, recentAgentResp] = await Promise.all([
      projectRepo.countByUser(db, userId),
      testCaseRepo.countByUser(db, userId),
      testRunRepo.listAllByUser(db, userId),
      bugRepo.listSeveritiesByUser(db, userId),
      agentExecutionRepo.list(db, { userId, page: 1, limit: 8 })
    ]);

    const runTotals = { passed: 0, failed: 0, skipped: 0, totalRuns: allRuns.length };
    const projectStatsMap = new Map<
      string,
      { projectId: string; projectName: string; passed: number; failed: number; skipped: number; runs: number }
    >();
    const trendMap = new Map<string, { date: string; passed: number; failed: number; skipped: number }>();

    for (const run of allRuns) {
      runTotals.passed += run.passedTests;
      runTotals.failed += run.failedTests;
      runTotals.skipped += run.skippedTests;

      const pid = typeof run.projectId === 'string' ? run.projectId : run.projectId._id;
      const pName = typeof run.projectId === 'string' ? 'Project' : run.projectId.name;
      const pStat = projectStatsMap.get(pid) || {
        projectId: pid,
        projectName: pName,
        passed: 0,
        failed: 0,
        skipped: 0,
        runs: 0
      };
      pStat.passed += run.passedTests;
      pStat.failed += run.failedTests;
      pStat.skipped += run.skippedTests;
      pStat.runs += 1;
      projectStatsMap.set(pid, pStat);

      const dateKey = new Date(run.createdAt).toISOString().slice(0, 10);
      const tEntry = trendMap.get(dateKey) || { date: dateKey, passed: 0, failed: 0, skipped: 0 };
      tEntry.passed += run.passedTests;
      tEntry.failed += run.failedTests;
      tEntry.skipped += run.skippedTests;
      trendMap.set(dateKey, tEntry);
    }

    const bugsBySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const b of bugSeverities) {
      if (b.severity in bugsBySeverity) {
        bugsBySeverity[b.severity as keyof typeof bugsBySeverity] += 1;
      }
    }

    const executionTrends = Array.from(trendMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);

    res.json({
      success: true,
      data: {
        kpis: {
          totalProjects,
          totalTestCases,
          testsPassed: runTotals.passed,
          testsFailed: runTotals.failed,
          testsSkipped: runTotals.skipped,
          totalRuns: runTotals.totalRuns,
          bugsDetected: bugSeverities.length
        },
        bugsBySeverity,
        recentExecutions: allRuns.slice(0, 8),
        projectStats: Array.from(projectStatsMap.values()),
        executionTrends,
        recentActivity: recentAgentResp.executions
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function getRunReport(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const testRun = await testRunRepo.findById(db, req.params.runId, userId);
    if (!testRun) return next(new AppError('Test run not found', 404, 'NOT_FOUND'));

    const projectId = typeof testRun.projectId === 'string' ? testRun.projectId : testRun.projectId._id;

    const [project, results, bugs, previousRun] = await Promise.all([
      projectRepo.findById(db, projectId, userId),
      testResultRepo.findByRun(db, testRun._id, userId),
      bugRepo.listByRun(db, testRun._id, userId),
      testRunRepo.findPreviousForProject(db, projectId, userId, testRun.createdAt)
    ]);

    const total = testRun.totalTests || 0;
    const passPercentage = total > 0 ? Number(((testRun.passedTests / total) * 100).toFixed(1)) : 0;
    const failurePercentage = total > 0 ? Number(((testRun.failedTests / total) * 100).toFixed(1)) : 0;

    const prevTotal = previousRun?.totalTests || 0;
    const prevPassPct = prevTotal > 0 ? Number(((previousRun!.passedTests / prevTotal) * 100).toFixed(1)) : null;

    res.json({
      success: true,
      data: {
        project,
        testRun,
        metrics: {
          totalTests: total,
          passedTests: testRun.passedTests,
          failedTests: testRun.failedTests,
          skippedTests: testRun.skippedTests,
          passPercentage,
          failurePercentage,
          durationMs: testRun.durationMs,
          bugsDetected: bugs.length
        },
        comparison: previousRun
          ? {
              previousRunCode: previousRun.runCode,
              previousPassPercentage: prevPassPct,
              passRateDelta: prevPassPct !== null ? Number((passPercentage - prevPassPct).toFixed(1)) : null
            }
          : null,
        results,
        bugs
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadRunReportPdf(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.supabase!;
    const userId = req.user!.id;
    const testRun = await testRunRepo.findById(db, req.params.runId, userId);
    if (!testRun) return next(new AppError('Test run not found', 404, 'NOT_FOUND'));

    const projectId = typeof testRun.projectId === 'string' ? testRun.projectId : testRun.projectId._id;

    const [project, results, bugs] = await Promise.all([
      projectRepo.findById(db, projectId, userId),
      testResultRepo.findByRun(db, testRun._id, userId),
      bugRepo.listByRun(db, testRun._id, userId)
    ]);

    if (!project) return next(new AppError('Project not found', 404, 'PROJECT_NOT_FOUND'));

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${testRun.runCode}_report.pdf"`);

    streamTestRunPdfReport({ res, project, testRun, results, bugs });
  } catch (err) {
    next(err);
  }
}
