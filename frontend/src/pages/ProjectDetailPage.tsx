import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bot,
  Check,
  CheckCheck,
  Download,
  Globe,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState, Modal } from '../components/ui/Card';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { AgentExecution, Project, TestCase, TestPlan, TestRun } from '../types';

type Tab = 'analysis' | 'cases' | 'api' | 'runs';

export const ProjectDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [tab, setTab] = useState<Tab>('analysis');
  const [project, setProject] = useState<Project | null>(null);
  const [testPlans, setTestPlans] = useState<TestPlan[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testRuns, setTestRuns] = useState<TestRun[]>([]);
  const [executions, setExecutions] = useState<AgentExecution[]>([]);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Manual test case modal
  const [tcModalOpen, setTcModalOpen] = useState(false);
  const [newTcTitle, setNewTcTitle] = useState('');
  const [newTcDesc, setNewTcDesc] = useState('');
  const [newTcExpected, setNewTcExpected] = useState('');
  const [newTcPriority, setNewTcPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [newTcCategory, setNewTcCategory] = useState<'positive' | 'negative' | 'boundary' | 'form_validation' | 'navigation'>('positive');
  const [newTcTargetUrl, setNewTcTargetUrl] = useState('');
  const [newTcAssertText, setNewTcAssertText] = useState('');
  const [editingTc, setEditingTc] = useState<TestCase | null>(null);

  // API Endpoint modal
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [epName, setEpName] = useState('');
  const [epMethod, setEpMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  const [epUrl, setEpUrl] = useState('');
  const [epExpectedStatus, setEpExpectedStatus] = useState(200);
  const [epExpectedFields, setEpExpectedFields] = useState('');
  const [epBody, setEpBody] = useState('');
  const [epSecretKey, setEpSecretKey] = useState('');
  const [epSecretVal, setEpSecretVal] = useState('');
  const [apiTestResult, setApiTestResult] = useState<Record<string, unknown> | null>(null);

  const loadAll = useCallback(async () => {
    if (!id) return;
    try {
      const [projRes, plansRes, casesRes, runsRes, execRes] = await Promise.all([
        api.get(`/projects/${id}`),
        api.get(`/orchestrator/projects/${id}/test-plans`),
        api.get(`/projects/${id}/test-cases`),
        api.get(`/projects/${id}/runs`),
        api.get(`/orchestrator/projects/${id}/executions`)
      ]);
      setProject(projRes.data.data.project);
      setTestPlans(plansRes.data.data.testPlans);
      setTestCases(casesRes.data.data.testCases);
      setTestRuns(runsRes.data.data.testRuns);
      setExecutions(execRes.data.data.executions);
      setAiConfigured(execRes.data.data.aiConfigured);
      if (!newTcTargetUrl && projRes.data.data.project?.websiteUrl) {
        setNewTcTargetUrl(projRes.data.data.project.websiteUrl);
      }
    } catch (err) {
      showToast('Failed to load project workspace', 'error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeJob = executions.find((e) => e.status === 'queued' || e.status === 'running');

  useEffect(() => {
    if (!activeJob) return;
    const timer = setInterval(loadAll, 2500);
    return () => clearInterval(timer);
  }, [activeJob, loadAll]);

  const triggerJob = async (endpoint: string, label: string) => {
    try {
      await api.post(`/orchestrator/projects/${id}/${endpoint}`);
      showToast(`${label} started`, 'info');
      loadAll();
    } catch (err) {
      showToast(`Could not start ${label}`, 'error', extractErrorMessage(err));
    }
  };

  const handleCancelJob = async (executionId: string) => {
    try {
      await api.post(`/orchestrator/executions/${executionId}/cancel`);
      showToast('Job cancellation requested', 'info');
      loadAll();
    } catch (err) {
      showToast('Cancel failed', 'error', extractErrorMessage(err));
    }
  };

  const handleApproval = async (caseId: string, approvalStatus: 'approved' | 'rejected') => {
    try {
      await api.patch(`/test-cases/${caseId}/approval`, { approvalStatus });
      showToast(`Test case ${approvalStatus}`, 'success');
      loadAll();
    } catch (err) {
      showToast('Failed to update status', 'error', extractErrorMessage(err));
    }
  };

  const handleBulkApprove = async () => {
    try {
      const res = await api.post(`/projects/${id}/test-cases/bulk-approve`, {
        testCaseIds: selectedCaseIds.length > 0 ? selectedCaseIds : undefined
      });
      showToast(`Approved ${res.data.data.modifiedCount} test case(s)`, 'success');
      setSelectedCaseIds([]);
      loadAll();
    } catch (err) {
      showToast('Bulk approve failed', 'error', extractErrorMessage(err));
    }
  };

  const handleResolveHealing = async (caseId: string, decision: 'approved' | 'rejected') => {
    try {
      await api.post(`/test-cases/${caseId}/self-heal`, { decision });
      showToast(`Self-healing locator ${decision}`, 'success');
      loadAll();
    } catch (err) {
      showToast('Failed to process self-healing', 'error', extractErrorMessage(err));
    }
  };

  const handleRunTests = async (triggerType: 'all_approved' | 'selected' | 'single', ids?: string[]) => {
    try {
      const res = await api.post(`/projects/${id}/runs`, { triggerType, testCaseIds: ids });
      showToast(`Test Run ${res.data.data.testRun.runCode} started`, 'success');
      navigate(`/executions/${res.data.data.testRun._id}`);
    } catch (err) {
      showToast('Could not start test run', 'error', extractErrorMessage(err));
    }
  };

  const handleCreateManualCase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/projects/${id}/test-cases`, {
        title: newTcTitle,
        description: newTcDesc,
        expectedResult: newTcExpected,
        priority: newTcPriority,
        category: newTcCategory,
        testType: 'ui',
        approvalStatus: 'approved',
        steps: [
          {
            stepNumber: 1,
            action: 'navigate',
            inputValue: newTcTargetUrl || project?.websiteUrl,
            description: 'Open target page'
          },
          ...(newTcAssertText
            ? [
                {
                  stepNumber: 2,
                  action: 'assert_text',
                  targetSelector: 'body',
                  expectedValue: newTcAssertText,
                  description: `Verify page contains "${newTcAssertText}"`
                }
              ]
            : [
                {
                  stepNumber: 2,
                  action: 'assert_visible',
                  targetSelector: 'body',
                  description: 'Verify page body renders'
                }
              ])
        ]
      });
      showToast('Manual test case created', 'success');
      setTcModalOpen(false);
      setNewTcTitle('');
      setNewTcDesc('');
      setNewTcExpected('');
      setNewTcAssertText('');
      loadAll();
    } catch (err) {
      showToast('Failed to create test case', 'error', extractErrorMessage(err));
    }
  };

  const handleAddApiEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      let parsedBody: unknown = undefined;
      if (epBody.trim()) parsedBody = JSON.parse(epBody);
      await api.post(`/projects/${id}/api-endpoints`, {
        name: epName,
        method: epMethod,
        url: epUrl,
        expectedStatus: Number(epExpectedStatus),
        expectedBodyFields: epExpectedFields
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        body: parsedBody,
        ...(epSecretKey && epSecretVal ? { secretHeaderKey: epSecretKey, secretHeaderValue: epSecretVal } : {})
      });
      showToast('API endpoint added', 'success');
      setApiModalOpen(false);
      setEpName('');
      setEpUrl('');
      setEpBody('');
      setEpSecretKey('');
      setEpSecretVal('');
      loadAll();
    } catch (err) {
      showToast('Failed to add API endpoint', 'error', extractErrorMessage(err));
    }
  };

  const handleRunApiEndpoint = async (endpointId: string) => {
    try {
      const res = await api.post(`/projects/${id}/api-endpoints/${endpointId}/run`);
      setApiTestResult(res.data.data.result);
      showToast(`API test ${res.data.data.result.status}`, res.data.data.result.status === 'passed' ? 'success' : 'error');
    } catch (err) {
      showToast('API test failed', 'error', extractErrorMessage(err));
    }
  };

  const handlePromoteEndpoint = async (endpointId: string) => {
    try {
      await api.post(`/projects/${id}/api-endpoints/${endpointId}/promote`);
      showToast('Saved endpoint as an approved API Test Case', 'success');
      loadAll();
    } catch (err) {
      showToast('Could not save as test case', 'error', extractErrorMessage(err));
    }
  };

  const handleApprovePlan = async (planId: string) => {
    try {
      await api.patch(`/orchestrator/test-plans/${planId}/approval`, { status: 'approved' });
      showToast('Test plan approved', 'success');
      loadAll();
    } catch (err) {
      showToast('Failed to approve plan', 'error', extractErrorMessage(err));
    }
  };

  const handleEditTcSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTc) return;
    try {
      await api.patch(`/test-cases/${editingTc._id}`, {
        title: editingTc.title,
        description: editingTc.description,
        priority: editingTc.priority,
        expectedResult: editingTc.expectedResult
      });
      showToast('Test case updated', 'success');
      setEditingTc(null);
      loadAll();
    } catch (err) {
      showToast('Failed to update test case', 'error', extractErrorMessage(err));
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await api.get(`/projects/${id}/test-cases/export/csv`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project?.name || 'project'}_test_cases.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('CSV export failed', 'error', extractErrorMessage(err));
    }
  };

  if (loading) return <div className="h-64 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />;
  if (!project) return <Card className="p-6 text-sm text-rose-500">Project not found.</Card>;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
            <Badge tone="purple">{project.environment}</Badge>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" />
            {project.websiteUrl}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => triggerJob('analyze', 'Website Analysis')}
            disabled={Boolean(activeJob)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5 text-sky-500" />
            Analyze Site
          </button>
          <button
            onClick={() => triggerJob('discover', 'Full AI Discovery Pipeline')}
            disabled={Boolean(activeJob)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Run AI Discovery Pipeline
          </button>
          <button
            onClick={() => handleRunTests('all_approved')}
            disabled={Boolean(activeJob)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Run Approved Tests
          </button>
        </div>
      </div>

      {!aiConfigured && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <strong>GEMINI_API_KEY is not configured:</strong> Deterministic Playwright Website Analysis, manual UI tests, and API endpoint testing work directly. Configure <code>GEMINI_API_KEY</code> in backend <code>.env</code> to enable AI Test Planning, Test Case Generation, and AI Root-Cause Synthesis.
        </div>
      )}

      {/* Active Orchestrator Banner */}
      {activeJob && (
        <Card className="p-4 border-indigo-500/40 bg-indigo-50/40 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-4 mb-2">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-500 animate-pulse" />
              <span className="text-xs font-semibold">
                AI Orchestrator Active ({activeJob.jobCode}): {activeJob.currentStage}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono">{activeJob.progressPercent}%</span>
              <button
                onClick={() => handleCancelJob(activeJob._id)}
                className="inline-flex items-center gap-1 text-xs text-rose-500 hover:underline"
              >
                <Square className="w-3 h-3" /> Cancel
              </button>
            </div>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden mb-3">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${activeJob.progressPercent}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {activeJob.stages.map((s) => (
              <Badge key={s.agentName} tone={statusTone(s.status)}>
                {s.agentName}: {s.status}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 dark:border-zinc-800 overflow-x-auto">
        {[
          { key: 'analysis', label: 'Website Analysis & Plan' },
          { key: 'cases', label: `Test Cases (${testCases.length})` },
          { key: 'api', label: `API Testing (${project.apiEndpoints.length})` },
          { key: 'runs', label: `Test Runs (${testRuns.length})` }
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as Tab)}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === t.key
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Website Analysis & Test Plan */}
      {tab === 'analysis' && (
        <div className="space-y-6">
          {!project.latestAnalysis ? (
            <EmptyState
              icon={<Globe className="w-6 h-6" />}
              title="Website not analyzed yet"
              description="Run Website Analysis (or the full AI Discovery Pipeline) to inspect accessible pages, forms, buttons, and user journeys."
            />
          ) : (
            <>
              <Card className="p-5">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-sm font-semibold">Website Analysis Summary</h2>
                  <span className="text-[11px] text-slate-500">
                    {project.latestAnalysis.analyzedAt
                      ? new Date(project.latestAnalysis.analyzedAt).toLocaleString()
                      : ''}
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-zinc-300">{project.latestAnalysis.summary}</p>
                {project.latestAnalysis.warnings?.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {project.latestAnalysis.warnings.map((w, idx) => (
                      <p key={idx} className="text-xs text-amber-500">
                        • {w}
                      </p>
                    ))}
                  </div>
                )}
              </Card>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-5">
                  <h3 className="text-sm font-semibold mb-3">
                    Discovered Pages ({project.latestAnalysis.pagesDiscovered.length})
                  </h3>
                  <div className="space-y-2.5">
                    {project.latestAnalysis.pagesDiscovered.map((page) => (
                      <div
                        key={page.url}
                        className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">{page.title}</span>
                          <Badge tone="info">{page.pageType}</Badge>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">{page.path}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          HTTP {page.statusCode} • {page.formsCount} forms • {page.inputsCount} inputs • {page.buttonsCount} buttons
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="p-5">
                  <h3 className="text-sm font-semibold mb-3">Identified User Journeys</h3>
                  <div className="space-y-2.5">
                    {project.latestAnalysis.userJourneys.map((j, idx) => (
                      <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">{j.name}</span>
                          <Badge tone={statusTone(j.priority)}>{j.priority}</Badge>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">{j.description}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          )}

          {testPlans.length > 0 && (
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">Latest AI Test Plan: {testPlans[0].title}</h3>
                    <Badge tone={statusTone(testPlans[0].status)}>{testPlans[0].status}</Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{testPlans[0].summary}</p>
                </div>
                <div className="flex gap-2">
                  {testPlans[0].status !== 'approved' && (
                    <button
                      onClick={() => handleApprovePlan(testPlans[0]._id)}
                      className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-medium hover:bg-emerald-500"
                    >
                      Approve Plan
                    </button>
                  )}
                  <button
                    onClick={() => triggerJob('generate-cases', 'Test Case Generation')}
                    disabled={Boolean(activeJob)}
                    className="rounded-lg border border-indigo-500/40 text-indigo-500 px-3 py-1.5 text-xs font-medium hover:bg-indigo-500/10"
                  >
                    Generate Cases from Plan
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                {testPlans[0].scenarios.map((s) => (
                  <div key={s.scenarioId} className="p-3 rounded-lg border border-slate-200 dark:border-zinc-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-indigo-500">{s.scenarioId}</span>
                      <div className="flex gap-1.5">
                        <Badge>{s.category}</Badge>
                        <Badge tone={statusTone(s.priority)}>{s.priority}</Badge>
                      </div>
                    </div>
                    <p className="text-xs font-medium mt-1">{s.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">{s.rationale}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: Test Cases */}
      {tab === 'cases' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setTcModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Add Manual Case
              </button>
              <button
                onClick={handleBulkApprove}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-500" />
                {selectedCaseIds.length > 0 ? `Approve Selected (${selectedCaseIds.length})` : 'Approve All Pending'}
              </button>
              {selectedCaseIds.length > 0 && (
                <button
                  onClick={() => handleRunTests('selected', selectedCaseIds)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-medium"
                >
                  <Play className="w-3.5 h-3.5" /> Run Selected ({selectedCaseIds.length})
                </button>
              )}
            </div>
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          {testCases.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-6 h-6" />}
              title="No test cases yet"
              description="Run the AI Discovery Pipeline or create a manual Playwright test case."
            />
          ) : (
            <div className="space-y-3">
              {testCases.map((tc) => (
                <Card key={tc._id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedCaseIds.includes(tc._id)}
                        onChange={(e) =>
                          setSelectedCaseIds((prev) =>
                            e.target.checked ? [...prev, tc._id] : prev.filter((item) => item !== tc._id)
                          )
                        }
                        className="mt-1 rounded border-slate-300"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-indigo-500">{tc.caseCode}</span>
                          <span className="text-sm font-semibold">{tc.title}</span>
                          <Badge>{tc.category}</Badge>
                          <Badge tone={statusTone(tc.priority)}>{tc.priority}</Badge>
                          <Badge tone={statusTone(tc.approvalStatus)}>{tc.approvalStatus}</Badge>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">{tc.description}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          <strong>Expected:</strong> {tc.expectedResult}
                        </p>

                        {tc.steps.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {tc.steps.map((s) => (
                              <span
                                key={s.stepNumber}
                                className="text-[11px] font-mono bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 rounded"
                              >
                                {s.stepNumber}. {s.action} {s.targetSelector || s.inputValue || ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setEditingTc(tc)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-indigo-500 hover:bg-indigo-500/10"
                        title="Edit test case"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {tc.approvalStatus !== 'approved' && (
                        <button
                          onClick={() => handleApproval(tc._id, 'approved')}
                          className="p-1.5 rounded-md bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20"
                          title="Approve test case"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      {tc.approvalStatus !== 'rejected' && (
                        <button
                          onClick={() => handleApproval(tc._id, 'rejected')}
                          className="p-1.5 rounded-md bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                          title="Reject test case"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      {tc.approvalStatus === 'approved' && (
                        <button
                          onClick={() => handleRunTests('single', [tc._id])}
                          className="p-1.5 rounded-md bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20"
                          title="Run this test case"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Self-healing approval prompt */}
                  {tc.pendingHealing && tc.pendingHealing.status === 'pending' && (
                    <div className="mt-3 p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs">
                        <p className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <Wrench className="w-3.5 h-3.5" /> Self-Healing Locator Proposed (Step {tc.pendingHealing.stepNumber})
                        </p>
                        <p className="font-mono text-[11px] mt-1">
                          <span className="line-through text-rose-500">{tc.pendingHealing.originalSelector}</span> →{' '}
                          <span className="text-emerald-600 dark:text-emerald-400">{tc.pendingHealing.suggestedSelector}</span>
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-0.5">{tc.pendingHealing.reason}</p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleResolveHealing(tc._id, 'approved')}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium"
                        >
                          Approve Update
                        </button>
                        <button
                          onClick={() => handleResolveHealing(tc._id, 'rejected')}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: API Testing */}
      {tab === 'api' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Postman-compatible endpoint validation with encrypted header secrets and SSRF enforcement.
            </p>
            <button
              onClick={() => setApiModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add API Endpoint
            </button>
          </div>

          {project.apiEndpoints.length === 0 ? (
            <EmptyState
              icon={<Terminal className="w-6 h-6" />}
              title="No API endpoints configured"
              description="Add REST endpoints (GET, POST, PUT, PATCH, DELETE) to validate status codes, response times, and JSON schemas."
            />
          ) : (
            <div className="space-y-3">
              {project.apiEndpoints.map((ep) => (
                <Card key={ep._id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone="purple">{ep.method}</Badge>
                      <span className="text-sm font-medium">{ep.name}</span>
                    </div>
                    <p className="text-xs font-mono text-slate-500 mt-1">{ep.url}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Expect HTTP {ep.expectedStatus} • SLA &le; {ep.maxResponseTimeMs}ms
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handlePromoteEndpoint(ep._id)}
                      className="rounded-lg border border-slate-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      Save as Test Case
                    </button>
                    <button
                      onClick={() => handleRunApiEndpoint(ep._id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-medium"
                    >
                      <Play className="w-3.5 h-3.5" /> Execute
                    </button>
                    <button
                      onClick={async () => {
                        await api.delete(`/projects/${id}/api-endpoints/${ep._id}`);
                        loadAll();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {apiTestResult && (
            <Card className="p-4">
              <h4 className="text-xs font-semibold mb-2">Latest API Execution Result</h4>
              <pre className="text-[11px] font-mono bg-slate-950 text-zinc-200 p-3 rounded-lg overflow-x-auto">
                {JSON.stringify(apiTestResult, null, 2)}
              </pre>
            </Card>
          )}
        </div>
      )}

      {/* TAB 4: Project Runs */}
      {tab === 'runs' && (
        <div className="space-y-3">
          {testRuns.length === 0 ? (
            <EmptyState
              icon={<Play className="w-6 h-6" />}
              title="No test runs yet"
              description="Approve test cases and click 'Run Approved Tests' to execute them with Playwright."
            />
          ) : (
            testRuns.map((run) => (
              <Link key={run._id} to={`/executions/${run._id}`} className="block">
                <Card className="p-4 flex items-center justify-between hover:border-indigo-500/50 transition-colors">
                  <div>
                    <p className="text-sm font-mono font-semibold">{run.runCode}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {new Date(run.createdAt).toLocaleString()} • Passed {run.passedTests} / Failed {run.failedTests} / Skipped {run.skippedTests}
                    </p>
                  </div>
                  <Badge tone={statusTone(run.status)}>{run.status}</Badge>
                </Card>
              </Link>
            ))
          )}
        </div>
      )}

      {/* Manual UI Test Case Modal */}
      <Modal open={tcModalOpen} onClose={() => setTcModalOpen(false)} title="Create Manual UI Test Case">
        <form onSubmit={handleCreateManualCase} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Test Case Title</label>
            <input
              type="text"
              required
              value={newTcTitle}
              onChange={(e) => setNewTcTitle(e.target.value)}
              placeholder="Verify homepage headline renders"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={newTcCategory}
                onChange={(e) => setNewTcCategory(e.target.value as typeof newTcCategory)}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              >
                <option value="positive">Positive</option>
                <option value="negative">Negative</option>
                <option value="boundary">Boundary</option>
                <option value="form_validation">Form Validation</option>
                <option value="navigation">Navigation</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={newTcPriority}
                onChange={(e) => setNewTcPriority(e.target.value as typeof newTcPriority)}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              required
              rows={2}
              value={newTcDesc}
              onChange={(e) => setNewTcDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Target URL</label>
            <input
              type="url"
              required
              value={newTcTargetUrl}
              onChange={(e) => setNewTcTargetUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Expected Visible Text on Page (Optional)</label>
            <input
              type="text"
              value={newTcAssertText}
              onChange={(e) => setNewTcAssertText(e.target.value)}
              placeholder="e.g. Example Domain"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Expected Result Summary</label>
            <input
              type="text"
              required
              value={newTcExpected}
              onChange={(e) => setNewTcExpected(e.target.value)}
              placeholder="Page loads cleanly and expected text is displayed"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTcModalOpen(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-zinc-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white">
              Save & Approve
            </button>
          </div>
        </form>
      </Modal>

      {/* Add API Endpoint Modal */}
      <Modal open={apiModalOpen} onClose={() => setApiModalOpen(false)} title="Add API Endpoint Test">
        <form onSubmit={handleAddApiEndpoint} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Endpoint Name</label>
            <input
              type="text"
              required
              value={epName}
              onChange={(e) => setEpName(e.target.value)}
              placeholder="Health Check API"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select
              value={epMethod}
              onChange={(e) => setEpMethod(e.target.value as typeof epMethod)}
              className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>
            <input
              type="url"
              required
              value={epUrl}
              onChange={(e) => setEpUrl(e.target.value)}
              placeholder="https://api.example.com/health"
              className="col-span-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Expected HTTP Status</label>
              <input
                type="number"
                value={epExpectedStatus}
                onChange={(e) => setEpExpectedStatus(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expected JSON Fields (comma-separated)</label>
              <input
                type="text"
                value={epExpectedFields}
                onChange={(e) => setEpExpectedFields(e.target.value)}
                placeholder="status, data.id"
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">JSON Request Body (Optional)</label>
            <textarea
              rows={2}
              value={epBody}
              onChange={(e) => setEpBody(e.target.value)}
              placeholder='{"key": "value"}'
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={epSecretKey}
              onChange={(e) => setEpSecretKey(e.target.value)}
              placeholder="Secret Header (e.g. Authorization)"
              className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs"
            />
            <input
              type="password"
              value={epSecretVal}
              onChange={(e) => setEpSecretVal(e.target.value)}
              placeholder="Secret Value (encrypted at rest)"
              className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApiModalOpen(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-zinc-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white">
              Save Endpoint
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Test Case Modal */}
      <Modal open={Boolean(editingTc)} onClose={() => setEditingTc(null)} title={`Edit ${editingTc?.caseCode || 'Test Case'}`}>
        {editingTc && (
          <form onSubmit={handleEditTcSave} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">Title</label>
              <input
                type="text"
                required
                value={editingTc.title}
                onChange={(e) => setEditingTc({ ...editingTc, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={editingTc.priority}
                onChange={(e) => setEditingTc({ ...editingTc, priority: e.target.value as TestCase['priority'] })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={2}
                required
                value={editingTc.description}
                onChange={(e) => setEditingTc({ ...editingTc, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expected Result</label>
              <input
                type="text"
                required
                value={editingTc.expectedResult}
                onChange={(e) => setEditingTc({ ...editingTc, expectedResult: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingTc(null)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-zinc-700">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white">
                Save Changes
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
