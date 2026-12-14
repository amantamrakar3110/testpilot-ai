import React, { useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState } from '../components/ui/Card';
import { SecureScreenshot } from '../components/ui/SecureScreenshot';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { Bug, Project, TestResult, TestRun } from '../types';

interface RunReportData {
  project: Project;
  testRun: TestRun;
  metrics: {
    totalTests: number;
    passedTests: number;
    failedTests: number;
    skippedTests: number;
    passPercentage: number;
    failurePercentage: number;
    durationMs: number;
    bugsDetected: number;
  };
  comparison: {
    previousRunCode: string;
    previousPassPercentage: number | null;
    passRateDelta: number | null;
  } | null;
  results: TestResult[];
  bugs: Bug[];
}

export const ReportsPage: React.FC = () => {
  const { showToast } = useToast();
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [report, setReport] = useState<RunReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/runs')
      .then((res) => {
        const list = res.data.data.testRuns as TestRun[];
        setRuns(list);
        if (list[0]) setSelectedRunId(list[0]._id);
      })
      .catch((err) => showToast('Failed to load runs', 'error', extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedRunId) return;
    api
      .get(`/reports/runs/${selectedRunId}`)
      .then((res) => setReport(res.data.data))
      .catch((err) => showToast('Failed to load report', 'error', extractErrorMessage(err)));
  }, [selectedRunId]);

  const handleDownloadPdf = async () => {
    if (!selectedRunId) return;
    try {
      const res = await api.get(`/reports/runs/${selectedRunId}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report?.testRun.runCode || 'report'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('PDF export failed', 'error', extractErrorMessage(err));
    }
  };

  if (loading) return <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />;

  if (runs.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Reports &amp; Analytics</h1>
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title="No reports available yet"
          description="Execute a test run on any project to inspect pass/fail metrics, run-over-run deltas, failure screenshots, and downloadable PDF reports."
        />
      </div>
    );
  }

  const pieData = report
    ? [
        { name: 'Passed', value: report.metrics.passedTests, color: '#10b981' },
        { name: 'Failed', value: report.metrics.failedTests, color: '#f43f5e' },
        { name: 'Skipped', value: report.metrics.skippedTests, color: '#f59e0b' }
      ].filter((d) => d.value > 0)
    : [];

  const failedScreenshots = report?.results.filter((r) => r.status === 'failed' && r.screenshots.length > 0) || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Test Execution Reports</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Compare runs, inspect failure evidence, and export PDF summaries
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono"
          >
            {runs.map((r) => (
              <option key={r._id} value={r._id}>
                {r.runCode} ({typeof r.projectId === 'object' ? r.projectId.name : 'Project'})
              </option>
            ))}
          </select>
          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      {report && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Pass Rate</p>
              <p className="text-2xl font-semibold text-emerald-500 mt-1">{report.metrics.passPercentage}%</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Failure Rate</p>
              <p className="text-2xl font-semibold text-rose-500 mt-1">{report.metrics.failurePercentage}%</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Total Executed</p>
              <p className="text-2xl font-semibold mt-1">{report.metrics.totalTests}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Duration</p>
              <p className="text-2xl font-semibold mt-1">{(report.metrics.durationMs / 1000).toFixed(2)}s</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Run Comparison</p>
              {report.comparison && report.comparison.passRateDelta !== null ? (
                <p
                  className={`text-lg font-semibold mt-1 ${
                    report.comparison.passRateDelta >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {report.comparison.passRateDelta >= 0 ? '+' : ''}
                  {report.comparison.passRateDelta}% vs {report.comparison.previousRunCode}
                </p>
              ) : (
                <p className="text-xs text-slate-400 mt-2">Baseline run</p>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-5">
              <h2 className="text-sm font-semibold mb-3">Outcome Breakdown</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold mb-3">Bugs Linked to This Run ({report.bugs.length})</h2>
              {report.bugs.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">Zero bugs detected in this test run.</p>
              ) : (
                <div className="space-y-2">
                  {report.bugs.map((b) => (
                    <div key={b._id} className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                      <span className="text-xs font-medium">
                        <span className="font-mono text-rose-500 mr-2">{b.bugCode}</span>
                        {b.title}
                      </span>
                      <Badge tone={statusTone(b.severity)}>{b.severity}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {failedScreenshots.length > 0 && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold mb-3">Failed Test Screenshots</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {failedScreenshots.map((res) => (
                  <div key={res._id} className="space-y-1.5">
                    <p className="text-xs font-medium">
                      <span className="font-mono text-rose-500">{res.caseCode}</span> — {res.title}
                    </p>
                    <SecureScreenshot filename={res.screenshots[0].filename} alt={res.title} />
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
};
