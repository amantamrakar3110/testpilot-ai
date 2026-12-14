import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitBranch, GitPullRequest, Link2, Play, Sparkles, Unplug } from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState } from '../components/ui/Card';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { Project } from '../types';

interface RepoItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
}

interface PrItem {
  number: number;
  title: string;
  author: string;
  headBranch: string;
  baseBranch: string;
  htmlUrl: string;
}

interface ImpactResult {
  pullNumber: number;
  repository: string;
  changedFiles: Array<{ filename: string; status: string; additions: number; deletions: number }>;
  impact: {
    summary: string;
    riskLevel: string;
    impactedTestCaseCodes: string[];
    recommendedRegressionAreas: string[];
  };
}

export const GithubPage: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [connected, setConnected] = useState(false);
  const [username, setUsername] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<RepoItem | null>(null);
  const [prs, setPrs] = useState<PrItem[]>([]);
  const [impactResult, setImpactResult] = useState<ImpactResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzingPr, setAnalyzingPr] = useState<number | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const [statusRes, projRes] = await Promise.all([api.get('/github/status'), api.get('/projects')]);
      const isConn = statusRes.data.data.connected;
      setConnected(isConn);
      setUsername(statusRes.data.data.integration?.metadata?.username || '');
      const projs = projRes.data.data.projects as Project[];
      setProjects(projs);
      if (projs[0] && !selectedProjectId) setSelectedProjectId(projs[0]._id);

      if (isConn) {
        const reposRes = await api.get('/github/repos');
        setRepos(reposRes.data.data.repositories);
      }
    } catch (err) {
      showToast('Failed to check GitHub status', 'error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/github/connect', { token: tokenInput });
      showToast('GitHub connected (read-only)', 'success');
      setTokenInput('');
      loadStatus();
    } catch (err) {
      showToast('GitHub connection failed', 'error', extractErrorMessage(err));
    }
  };

  const handleDisconnect = async () => {
    await api.delete('/github/disconnect');
    setConnected(false);
    setRepos([]);
    setPrs([]);
    showToast('GitHub disconnected', 'info');
  };

  const handleSelectRepo = async (repo: RepoItem) => {
    setSelectedRepo(repo);
    setImpactResult(null);
    try {
      if (selectedProjectId) {
        await api.post('/github/select-repo', {
          projectId: selectedProjectId,
          owner: repo.owner,
          repo: repo.name
        });
      }
      const res = await api.get(`/github/repos/${repo.owner}/${repo.name}/pulls`);
      setPrs(res.data.data.pullRequests);
    } catch (err) {
      showToast('Failed to load Pull Requests', 'error', extractErrorMessage(err));
    }
  };

  const handleAnalyzePr = async (pullNumber: number) => {
    if (!selectedProjectId || !selectedRepo) {
      showToast('Select a TestPilot project first', 'error');
      return;
    }
    setAnalyzingPr(pullNumber);
    try {
      const res = await api.post('/github/analyze-pr', {
        projectId: selectedProjectId,
        owner: selectedRepo.owner,
        repo: selectedRepo.name,
        pullNumber
      });
      setImpactResult(res.data.data);
      showToast(`PR #${pullNumber} impact analysis complete`, 'success');
    } catch (err) {
      showToast('PR impact analysis failed', 'error', extractErrorMessage(err));
    } finally {
      setAnalyzingPr(null);
    }
  };

  const handleRunImpactedTests = async () => {
    if (!selectedProjectId || !impactResult) return;
    try {
      const tcRes = await api.get(`/projects/${selectedProjectId}/test-cases`);
      const cases = tcRes.data.data.testCases as Array<{ _id: string; caseCode: string; approvalStatus: string }>;
      const matchingIds = cases
        .filter(
          (tc) =>
            tc.approvalStatus === 'approved' &&
            impactResult.impact.impactedTestCaseCodes.includes(tc.caseCode)
        )
        .map((tc) => tc._id);

      if (matchingIds.length === 0) {
        showToast('No approved impacted test cases matched this PR', 'info');
        return;
      }

      const runRes = await api.post(`/projects/${selectedProjectId}/runs`, {
        triggerType: 'selected',
        testCaseIds: matchingIds
      });
      showToast(`Started regression run ${runRes.data.data.testRun.runCode}`, 'success');
      navigate(`/executions/${runRes.data.data.testRun._id}`);
    } catch (err) {
      showToast('Failed to start impacted test run', 'error', extractErrorMessage(err));
    }
  };

  if (loading) return <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">GitHub Integration (Read-Only)</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Detect PR file changes and recommend impacted regression tests without modifying your code
          </p>
        </div>
        {connected && (
          <div className="flex items-center gap-3">
            <Badge tone="success">Connected as @{username}</Badge>
            <button
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-3 py-1.5 text-xs hover:text-rose-500"
            >
              <Unplug className="w-3.5 h-3.5" /> Disconnect
            </button>
          </div>
        )}
      </div>

      {!connected ? (
        <Card className="p-6 max-w-xl">
          <h2 className="text-sm font-semibold mb-1 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-500" /> Connect GitHub Personal Access Token
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">
            Your token is encrypted with AES-256-GCM at rest and used strictly for read-only repository, PR, and changed-file inspection.
          </p>
          <form onSubmit={handleConnect} className="space-y-3">
            <input
              type="password"
              required
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="ghp_... or github_pat_..."
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm font-mono"
            />
            <button type="submit" className="rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium px-4 py-2">
              Connect GitHub Account
            </button>
          </form>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target TestPilot Project</label>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs"
              >
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Repositories</h3>
            <div className="max-h-96 overflow-y-auto space-y-1.5">
              {repos.map((r) => (
                <button
                  key={r.id}
                  onClick={() => handleSelectRepo(r)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                    selectedRepo?.id === r.id
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-500'
                      : 'border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <p className="font-medium truncate">{r.fullName}</p>
                  <p className="text-[11px] text-slate-500">Branch: {r.defaultBranch}</p>
                </button>
              ))}
            </div>
          </Card>

          <div className="lg:col-span-2 space-y-4">
            {!selectedRepo ? (
              <EmptyState
                icon={<Link2 className="w-6 h-6" />}
                title="Select a repository"
                description="Choose a repository on the left to inspect open Pull Requests and changed files."
              />
            ) : (
              <>
                <Card className="p-5">
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <GitPullRequest className="w-4 h-4 text-indigo-500" /> Open Pull Requests in {selectedRepo.fullName}
                  </h3>
                  {prs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No open pull requests in this repository.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {prs.map((pr) => (
                        <div
                          key={pr.number}
                          className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-semibold">
                              #{pr.number} {pr.title}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {pr.headBranch} → {pr.baseBranch} by @{pr.author}
                            </p>
                          </div>
                          <button
                            onClick={() => handleAnalyzePr(pr.number)}
                            disabled={analyzingPr === pr.number}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {analyzingPr === pr.number ? 'Analyzing...' : 'Analyze Test Impact'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {impactResult && (
                  <Card className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">
                        PR #{impactResult.pullNumber} Impact &amp; Regression Plan
                      </h3>
                      <Badge tone={statusTone(impactResult.impact.riskLevel)}>
                        Risk: {impactResult.impact.riskLevel}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-zinc-300">{impactResult.impact.summary}</p>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold">Impacted Existing Test Cases:</p>
                        {impactResult.impact.impactedTestCaseCodes.length > 0 && (
                          <button
                            onClick={handleRunImpactedTests}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-medium"
                          >
                            <Play className="w-3 h-3" /> Run Impacted Tests
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {impactResult.impact.impactedTestCaseCodes.length === 0 ? (
                          <span className="text-xs text-slate-500">No existing test case codes directly matched.</span>
                        ) : (
                          impactResult.impact.impactedTestCaseCodes.map((code) => (
                            <Badge key={code} tone="purple">
                              {code}
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold mb-1">Recommended Regression Areas:</p>
                      <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-zinc-300 space-y-1">
                        {impactResult.impact.recommendedRegressionAreas.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold mb-1">Changed Files ({impactResult.changedFiles.length}):</p>
                      <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-[11px]">
                        {impactResult.changedFiles.map((f) => (
                          <div key={f.filename} className="flex justify-between px-2 py-1 rounded bg-slate-50 dark:bg-zinc-950">
                            <span>{f.filename}</span>
                            <span className="text-slate-500">
                              +{f.additions} / -{f.deletions}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
