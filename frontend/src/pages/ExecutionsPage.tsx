import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Clock } from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState } from '../components/ui/Card';
import { api, extractErrorMessage } from '../services/api';
import { TestRun } from '../types';

export const ExecutionsPage: React.FC = () => {
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/runs')
      .then((res) => setRuns(res.data.data.testRuns))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Test Executions</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Track active and historical Playwright and API test runs
        </p>
      </div>

      {error && <Card className="p-4 text-xs text-rose-500">{error}</Card>}

      {runs.length === 0 ? (
        <EmptyState
          icon={<Activity className="w-6 h-6" />}
          title="No test runs yet"
          description="Open a project, approve test cases, and trigger a test run to inspect live execution logs and screenshots."
          action={
            <Link to="/projects" className="rounded-lg bg-indigo-600 text-white text-xs font-medium px-4 py-2">
              Go to Projects
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400 bg-slate-50/70 dark:bg-zinc-900">
                  <th className="py-3 px-4 font-medium">Run ID</th>
                  <th className="py-3 px-4 font-medium">Project</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Passed</th>
                  <th className="py-3 px-4 font-medium">Failed</th>
                  <th className="py-3 px-4 font-medium">Skipped</th>
                  <th className="py-3 px-4 font-medium">Duration</th>
                  <th className="py-3 px-4 font-medium">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                {runs.map((run) => (
                  <tr key={run._id} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                    <td className="py-3 px-4 font-mono font-semibold text-indigo-500">
                      <Link to={`/executions/${run._id}`} className="hover:underline">
                        {run.runCode}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      {typeof run.projectId === 'object' ? run.projectId.name : 'Project'}
                    </td>
                    <td className="py-3 px-4">
                      <Badge tone={statusTone(run.status)}>{run.status}</Badge>
                    </td>
                    <td className="py-3 px-4 text-emerald-500 font-medium">{run.passedTests}</td>
                    <td className="py-3 px-4 text-rose-500 font-medium">{run.failedTests}</td>
                    <td className="py-3 px-4 text-amber-500 font-medium">{run.skippedTests}</td>
                    <td className="py-3 px-4 text-slate-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {(run.durationMs / 1000).toFixed(2)}s
                    </td>
                    <td className="py-3 px-4 text-slate-500">{new Date(run.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
