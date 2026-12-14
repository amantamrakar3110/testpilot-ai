import React, { useCallback, useEffect, useState } from 'react';
import { Bug as BugIcon, MessageSquare, Plus, Search } from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState, Modal } from '../components/ui/Card';
import { SecureScreenshot } from '../components/ui/SecureScreenshot';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { Bug, Project } from '../types';

export const BugsPage: React.FC = () => {
  const { showToast } = useToast();
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  const [projectId, setProjectId] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const [selectedBug, setSelectedBug] = useState<Bug | null>(null);
  const [commentText, setCommentText] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newSeverity, setNewSeverity] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [newExpected, setNewExpected] = useState('');
  const [newActual, setNewActual] = useState('');

  const fetchBugs = useCallback(async () => {
    setLoading(true);
    try {
      const [bugsRes, projRes] = await Promise.all([
        api.get('/bugs', {
          params: {
            ...(projectId ? { projectId } : {}),
            ...(severity ? { severity } : {}),
            ...(status ? { status } : {}),
            ...(search ? { search } : {})
          }
        }),
        api.get('/projects')
      ]);
      setBugs(bugsRes.data.data.bugs);
      setProjects(projRes.data.data.projects);
      if (!newProjectId && projRes.data.data.projects[0]) {
        setNewProjectId(projRes.data.data.projects[0]._id);
      }
    } catch (err) {
      showToast('Failed to load bugs', 'error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId, severity, status, search]);

  useEffect(() => {
    fetchBugs();
  }, [fetchBugs]);

  const handleStatusChange = async (bugId: string, nextStatus: Bug['status']) => {
    try {
      const res = await api.patch(`/bugs/${bugId}`, { status: nextStatus });
      showToast(`Bug status updated to ${nextStatus}`, 'success');
      setSelectedBug(res.data.data.bug);
      fetchBugs();
    } catch (err) {
      showToast('Failed to update bug', 'error', extractErrorMessage(err));
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBug || !commentText.trim()) return;
    try {
      const res = await api.post(`/bugs/${selectedBug._id}/comments`, { text: commentText });
      setSelectedBug(res.data.data.bug);
      setCommentText('');
      showToast('Comment added', 'success');
    } catch (err) {
      showToast('Failed to add comment', 'error', extractErrorMessage(err));
    }
  };

  const handleCreateBug = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/bugs', {
        projectId: newProjectId,
        title: newTitle,
        description: newDesc,
        severity: newSeverity,
        expectedBehavior: newExpected,
        actualBehavior: newActual
      });
      showToast('Bug reported manually', 'success');
      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      fetchBugs();
    } catch (err) {
      showToast('Failed to create bug', 'error', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bug Management</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            AI-triaged test failures and manually logged defects
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          disabled={projects.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 text-xs font-medium disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Log Manual Bug
        </button>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-52">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by bug ID, title, or description..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
          />
        </div>
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1.5 text-xs"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1.5 text-xs"
        >
          <option value="">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
          <option value="reopened">Reopened</option>
        </select>
      </Card>

      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />
      ) : bugs.length === 0 ? (
        <EmptyState
          icon={<BugIcon className="w-6 h-6" />}
          title="No bugs match your filter"
          description="Failed Playwright or API test executions automatically appear here, or you can log a bug manually."
        />
      ) : (
        <div className="space-y-3">
          {bugs.map((b) => (
            <Card
              key={b._id}
              className="p-4 cursor-pointer hover:border-indigo-500/50 transition-colors"
            >
              <div onClick={() => setSelectedBug(b)} className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-rose-500">{b.bugCode}</span>
                    <span className="text-sm font-semibold">{b.title}</span>
                    <Badge tone={statusTone(b.severity)}>{b.severity}</Badge>
                    <Badge tone={statusTone(b.status)}>{b.status.replace('_', ' ')}</Badge>
                    <Badge>{b.source === 'ai_detected' ? 'AI Detected' : 'Manual'}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 line-clamp-2">{b.description}</p>
                </div>
                <span className="text-[11px] text-slate-500">
                  {typeof b.projectId === 'object' ? b.projectId.name : ''} • {new Date(b.createdAt).toLocaleDateString()}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Bug Detail Modal */}
      <Modal
        open={Boolean(selectedBug)}
        onClose={() => setSelectedBug(null)}
        title={selectedBug ? `${selectedBug.bugCode}: ${selectedBug.title}` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedBug && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Badge tone={statusTone(selectedBug.severity)}>Severity: {selectedBug.severity}</Badge>
                <Badge>Priority: {selectedBug.priority.toUpperCase()}</Badge>
              </div>
              <select
                value={selectedBug.status}
                onChange={(e) => handleStatusChange(selectedBug._id, e.target.value as Bug['status'])}
                className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1 text-xs font-medium"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
                <option value="reopened">Reopened</option>
              </select>
            </div>

            <div>
              <p className="font-semibold text-slate-900 dark:text-zinc-100 mb-1">Description</p>
              <p className="text-slate-600 dark:text-zinc-300">{selectedBug.description}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
                <p className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1">Expected Behavior</p>
                <p>{selectedBug.expectedBehavior || 'Not specified'}</p>
              </div>
              <div className="p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
                <p className="font-semibold text-rose-600 dark:text-rose-400 mb-1">Confirmed Actual Behavior</p>
                <p>{selectedBug.actualBehavior || 'Not specified'}</p>
              </div>
            </div>

            {selectedBug.aiSuggestedRootCause && (
              <div className="p-3 rounded-lg bg-indigo-500/5 border border-indigo-500/20">
                <p className="font-semibold text-indigo-500 mb-1">AI-Suggested Root Cause (Advisory)</p>
                <p>{selectedBug.aiSuggestedRootCause}</p>
              </div>
            )}

            {selectedBug.reproductionSteps.length > 0 && (
              <div>
                <p className="font-semibold mb-1">Reproduction Steps</p>
                <ul className="space-y-1 list-disc pl-5 text-slate-600 dark:text-zinc-300">
                  {selectedBug.reproductionSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </div>
            )}

            {selectedBug.screenshots.length > 0 && (
              <div>
                <p className="font-semibold mb-1">Attached Evidence Screenshots</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedBug.screenshots.map((sc) => (
                    <SecureScreenshot key={sc} filename={sc} />
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
              <p className="font-semibold mb-2 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" /> Internal Comments ({selectedBug.comments.length})
              </p>
              <div className="space-y-2 mb-3">
                {selectedBug.comments.map((c, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950">
                    <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                      <span className="font-medium text-slate-800 dark:text-zinc-200">{c.authorName}</span>
                      <span>{new Date(c.createdAt).toLocaleString()}</span>
                    </div>
                    <p>{c.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add a triage note or engineering comment..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1.5 text-xs"
                />
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium">
                  Comment
                </button>
              </form>
            </div>
          </div>
        )}
      </Modal>

      {/* Manual Bug Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Log Manual Bug">
        <form onSubmit={handleCreateBug} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Project</label>
            <select
              value={newProjectId}
              onChange={(e) => setNewProjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            >
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Bug Title</label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Severity</label>
            <select
              value={newSeverity}
              onChange={(e) => setNewSeverity(e.target.value as typeof newSeverity)}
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
              required
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newExpected}
              onChange={(e) => setNewExpected(e.target.value)}
              placeholder="Expected behavior"
              className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newActual}
              onChange={(e) => setNewActual(e.target.value)}
              placeholder="Actual behavior"
              className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-zinc-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white">
              Create Bug
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
