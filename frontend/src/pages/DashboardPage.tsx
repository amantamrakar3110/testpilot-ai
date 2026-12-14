import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bug as BugIcon,
  CheckCircle2,
  FolderKanban,
  ListChecks,
  MinusCircle,
  Plus,
  XCircle
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState } from '../components/ui/Card';
import { api, extractErrorMessage } from '../services/api';
import { AgentExecution, TestRun } from '../types';

interface DashboardData {
  kpis: {
    totalProjects: number;
    totalTestCases: number;
    testsPassed: number;
    testsFailed: number;
    testsSkipped: number;
    totalRuns: number;
    bugsDetected: number;
  };
  bugsBySeverity: { critical: number; high: number; medium: number; low: number };
  recentExecutions: TestRun[];
  projectStats: Array<{ projectName: string; passed: number; failed: number; skipped: number }>;
  executionTrends: Array<{ date: string; passed: number; failed: number; skipped: number }>;
  recentActivity: AgentExecution[];
}

export const DashboardPage: React.FC = () => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-6 text-sm text-rose-500">
        Failed to load dashboard metrics: {error}
      </Card>
    );
  }

  if (!data || data.kpis.totalProjects === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Real-time QA intelligence across your projects</p>
        </div>
        <EmptyState
          icon={<FolderKanban className="w-6 h-6" />}
          title="Welcome to TestPilot AI"
          description="You don't have any testing projects yet. Create your first authorized website project to launch AI analysis, generate test cases, and run automated Playwright suites."
          action={
            <Link
              to="/projects"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2"
            >
              <Plus className="w-4 h-4" />
              Create First Project
            </Link>
          }
        />
      </div>
    );
  }

  const kpiCards = [
    { label: 'Total Projects', value: data.kpis.totalProjects, icon: FolderKanban, color: 'text-indigo-500' },
    { label: 'Total Test Cases', value: data.kpis.totalTestCases, icon: ListChecks, color: 'text-sky-500' },
    { label: 'Tests Passed', value: data.kpis.testsPassed, icon: CheckCircle2, color: 'text-emerald-500' },
    { label: 'Tests Failed', value: data.kpis.testsFailed, icon: XCircle, color: 'text-rose-500' },
    { label: 'Tests Skipped', value: data.kpis.testsSkipped, icon: MinusCircle, color: 'text-amber-500' },
    { label: 'Bugs Detected', value: data.kpis.bugsDetected, icon: BugIcon, color: 'text-orange-500' }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Quality Overview</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Live metrics aggregated from MongoDB test runs and agent executions
          </p>
        </div>
        <Link
          to="/projects"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2"
        >
          <Plus className="w-4 h-4" />
          New Project
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpiCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">{item.label}</span>
                <Icon className={`w-4 h-4 ${item.color}`} />
              </div>
              <p className="text-2xl font-semibold mt-2 tabular-nums">{item.value}</p>
            </Card>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <h2 className="text-sm font-semibold mb-1">Test Execution Trends</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">Daily pass vs. failure counts</p>
          {data.executionTrends.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              No completed test runs yet. Run tests from a project to populate trends.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.executionTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.3} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="passed" stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.25} />
                  <Area type="monotone" dataKey="failed" stackId="1" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.25} />
                  <Area type="monotone" dataKey="skipped" stackId="1" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold mb-1">Project-wise Testing Statistics</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">Cumulative test outcomes by project</p>
          {data.projectStats.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              Execute tests on your projects to compare pass/fail statistics.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.projectStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.3} />
                  <XAxis dataKey="projectName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="passed" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Recent Runs & Recent AI Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent Test Executions</h2>
            <Link to="/executions" className="text-xs text-indigo-500 hover:underline">
              View all
            </Link>
          </div>
          {data.recentExecutions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No test executions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {data.recentExecutions.map((run) => (
                <Link
                  key={run._id}
                  to={`/executions/${run._id}`}
                  className="py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-zinc-800/40 px-2 rounded-lg"
                >
                  <div>
                    <p className="text-xs font-mono font-medium">{run.runCode}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {typeof run.projectId === 'object' ? run.projectId.name : 'Project'} •{' '}
                      {run.passedTests}/{run.totalTests} passed
                    </p>
                  </div>
                  <Badge tone={statusTone(run.status)}>{run.status}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent AI Agent Activity</h2>
            <Activity className="w-4 h-4 text-indigo-500" />
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No AI agent jobs triggered yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {data.recentActivity.map((job) => (
                <div key={job._id} className="py-2.5 flex items-center justify-between px-2">
                  <div>
                    <p className="text-xs font-medium">
                      {job.workflowType.replace(/_/g, ' ')} ({job.jobCode})
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {typeof job.projectId === 'object' ? job.projectId.name : ''} • {job.currentStage}
                    </p>
                  </div>
                  <Badge tone={statusTone(job.status)}>{job.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
