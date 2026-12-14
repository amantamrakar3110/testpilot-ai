import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Square, Terminal } from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { SecureScreenshot } from '../components/ui/SecureScreenshot';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { TestResult, TestRun } from '../types';

export const RunDetailPage: React.FC = () => {
  const { runId } = useParams<{ runId: string }>();
  const { showToast } = useToast();
  const [testRun, setTestRun] = useState<TestRun | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRun = useCallback(async () => {
    if (!runId) return;
    try {
      const res = await api.get(`/runs/${runId}`);
      setTestRun(res.data.data.testRun);
      setResults(res.data.data.results);
    } catch (err) {
      showToast('Failed to load test run', 'error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    loadRun();
  }, [loadRun]);

  useEffect(() => {
    if (!testRun || (testRun.status !== 'queued' && testRun.status !== 'running')) return;
    const timer = setInterval(loadRun, 2500);
    return () => clearInterval(timer);
  }, [testRun, loadRun]);

  const handleStop = async () => {
    try {
      await api.post(`/runs/${runId}/stop`);
      showToast('Stop execution requested', 'info');
      loadRun();
    } catch (err) {
      showToast('Could not stop run', 'error', extractErrorMessage(err));
    }
  };

  const handleDownloadPdf = async () => {
    try {
      const res = await api.get(`/reports/runs/${runId}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${testRun?.runCode || 'report'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('PDF download failed', 'error', extractErrorMessage(err));
    }
  };

  if (loading) return <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />;
  if (!testRun) return <Card className="p-6 text-sm text-rose-500">Test run not found.</Card>;

  const isRunning = testRun.status === 'queued' || testRun.status === 'running';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to="/executions" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-500 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" /> All Test Runs
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold font-mono tracking-tight">{testRun.runCode}</h1>
            <Badge tone={statusTone(testRun.status)}>{testRun.status}</Badge>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Duration: {(testRun.durationMs / 1000).toFixed(2)}s • Triggered: {new Date(testRun.createdAt).toLocaleString()}
          </p>
        </div>

        <div className="flex gap-2">
          {isRunning && (
            <button
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3.5 py-2 text-xs font-medium"
            >
              <Square className="w-3.5 h-3.5" /> Stop Execution
            </button>
          )}
          <button
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF Report
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Total Tests</p>
          <p className="text-2xl font-semibold mt-1">{testRun.totalTests}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-emerald-500">Passed</p>
          <p className="text-2xl font-semibold mt-1 text-emerald-500">{testRun.passedTests}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-rose-500">Failed</p>
          <p className="text-2xl font-semibold mt-1 text-rose-500">{testRun.failedTests}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-amber-500">Skipped</p>
          <p className="text-2xl font-semibold mt-1 text-amber-500">{testRun.skippedTests}</p>
        </Card>
      </div>

      {/* Results List */}
      <div className="space-y-4">
        {results.length === 0 ? (
          <Card className="p-6 text-center text-xs text-slate-500">
            {isRunning ? 'Playwright workers are executing tests... results will appear shortly.' : 'No test results recorded.'}
          </Card>
        ) : (
          results.map((r) => (
            <Card key={r._id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-indigo-500">{r.caseCode}</span>
                  <span className="text-sm font-semibold">{r.title}</span>
                  <Badge>{r.testType.toUpperCase()}</Badge>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{r.durationMs}ms</span>
                  <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                </div>
              </div>

              {r.errorSummary && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-400">
                  <strong>Failure:</strong> {r.errorSummary}
                </div>
              )}

              {/* Step logs */}
              <div className="space-y-1">
                {r.stepLogs.map((s, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-950"
                  >
                    <span className="font-mono">
                      {s.stepNumber}. [{s.action}] {s.message}
                    </span>
                    <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                  </div>
                ))}
              </div>

              {/* Console / Network errors */}
              {(r.consoleErrors.length > 0 || r.networkFailures.length > 0) && (
                <div className="p-3 rounded-lg bg-zinc-950 text-zinc-200 text-[11px] font-mono space-y-1">
                  <p className="text-zinc-400 flex items-center gap-1">
                    <Terminal className="w-3 h-3" /> Console &amp; Network Diagnostics
                  </p>
                  {r.consoleErrors.map((ce, i) => (
                    <p key={i} className="text-rose-400">
                      [console.error] {ce}
                    </p>
                  ))}
                  {r.networkFailures.map((nf, i) => (
                    <p key={i} className="text-amber-400">
                      [network] {nf.method} {nf.url} → {nf.status || nf.errorText}
                    </p>
                  ))}
                </div>
              )}

              {/* Screenshots */}
              {r.screenshots.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {r.screenshots.map((sc) => (
                    <div key={sc.filename}>
                      <p className="text-[11px] text-slate-500 mb-1">{sc.label}</p>
                      <SecureScreenshot filename={sc.filename} alt={sc.label} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ))
        )}
      </div>
    </div>
  );
};
