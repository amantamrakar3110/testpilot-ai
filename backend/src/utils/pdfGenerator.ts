import PDFDocument from 'pdfkit';
import { IBug, IProject, ITestResult, ITestRun } from '../models';

export function streamTestRunPdfReport(params: {
  res: NodeJS.WritableStream;
  project: IProject;
  testRun: ITestRun;
  results: ITestResult[];
  bugs: IBug[];
}): void {
  const { res, project, testRun, results, bugs } = params;
  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  doc.pipe(res);

  doc.fontSize(20).fillColor('#0F172A').text('TestPilot AI - Automated Test Execution Report');
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#475569').text(`Generated: ${new Date().toISOString()}`);
  doc.moveDown(1);

  // Project & Run Metadata
  doc.fontSize(13).fillColor('#0F172A').text('Execution Overview');
  doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#CBD5E1');
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor('#1E293B');
  doc.text(`Project: ${project.name} (${project.environment})`);
  doc.text(`Target URL: ${project.websiteUrl}`);
  doc.text(`Run ID: ${testRun.runCode}`);
  doc.text(`Status: ${testRun.status.toUpperCase()}`);
  doc.text(`Duration: ${(testRun.durationMs / 1000).toFixed(2)}s`);
  doc.moveDown(0.8);

  const total = testRun.totalTests || 0;
  const passPct = total > 0 ? ((testRun.passedTests / total) * 100).toFixed(1) : '0.0';
  const failPct = total > 0 ? ((testRun.failedTests / total) * 100).toFixed(1) : '0.0';

  doc.fontSize(13).fillColor('#0F172A').text('Summary Metrics');
  doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#CBD5E1');
  doc.moveDown(0.5);
  doc.fontSize(10).fillColor('#1E293B');
  doc.text(
    `Total Tests: ${total}   |   Passed: ${testRun.passedTests} (${passPct}%)   |   Failed: ${testRun.failedTests} (${failPct}%)   |   Skipped: ${testRun.skippedTests}`
  );
  doc.text(`Bugs Linked to Run: ${bugs.length}`);
  doc.moveDown(1);

  // Test Results
  doc.fontSize(13).fillColor('#0F172A').text('Test Case Results');
  doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#CBD5E1');
  doc.moveDown(0.5);

  for (const r of results) {
    if (doc.y > 740) doc.addPage();
    const color = r.status === 'passed' ? '#15803D' : r.status === 'failed' ? '#B91C1C' : '#B45309';
    doc.fontSize(10).fillColor(color).text(`[${r.status.toUpperCase()}] ${r.caseCode} - ${r.title} (${r.durationMs}ms)`);
    if (r.errorSummary) {
      doc.fontSize(9).fillColor('#475569').text(`   Error: ${r.errorSummary}`);
    }
    doc.moveDown(0.3);
  }

  if (bugs.length > 0) {
    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#0F172A').text('Detected Bugs');
    doc.moveTo(45, doc.y + 2).lineTo(550, doc.y + 2).stroke('#CBD5E1');
    doc.moveDown(0.5);
    for (const b of bugs) {
      if (doc.y > 730) doc.addPage();
      doc.fontSize(10).fillColor('#0F172A').text(`${b.bugCode} [${b.severity.toUpperCase()}] ${b.title}`);
      doc.fontSize(9).fillColor('#334155').text(`   Confirmed Actual: ${b.actualBehavior}`);
      if (b.aiSuggestedRootCause) {
        doc.fontSize(9).fillColor('#64748B').text(`   ${b.aiSuggestedRootCause}`);
      }
      doc.moveDown(0.4);
    }
  }

  doc.end();
}
