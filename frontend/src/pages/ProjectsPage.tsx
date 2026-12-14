import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FolderKanban, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, statusTone } from '../components/ui/Badge';
import { Card, EmptyState, Modal } from '../components/ui/Card';
import { useToast } from '../contexts/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import { Project } from '../types';

export const ProjectsPage: React.FC = () => {
  const { showToast } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState<'staging' | 'development' | 'qa' | 'production'>('staging');
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const fetchProjects = async () => {
    setLoading(true);
    try {
      const res = await api.get('/projects');
      setProjects(res.data.data.projects);
    } catch (err) {
      showToast('Failed to load projects', 'error', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorizationConfirmed) {
      showToast('Authorization confirmation is required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/projects', {
        name,
        websiteUrl,
        description,
        environment,
        authorizationConfirmed
      });
      showToast('Project created successfully', 'success');
      setModalOpen(false);
      setName('');
      setWebsiteUrl('');
      setDescription('');
      setAuthorizationConfirmed(false);
      fetchProjects();
    } catch (err) {
      showToast('Could not create project', 'error', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string, projectName: string) => {
    if (!window.confirm(`Delete "${projectName}" and all its test plans, cases, runs, and bugs?`)) return;
    try {
      await api.delete(`/projects/${id}`);
      showToast('Project deleted', 'success');
      fetchProjects();
    } catch (err) {
      showToast('Failed to delete project', 'error', extractErrorMessage(err));
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;
    setSubmitting(true);
    try {
      await api.patch(`/projects/${editingProject._id}`, {
        name: editingProject.name,
        websiteUrl: editingProject.websiteUrl,
        description: editingProject.description,
        environment: editingProject.environment
      });
      showToast('Project updated', 'success');
      setEditingProject(null);
      fetchProjects();
    } catch (err) {
      showToast('Failed to update project', 'error', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Testing Projects</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Manage authorized web applications, staging environments, and test suites
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2"
        >
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-200/70 dark:bg-zinc-900 animate-pulse" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="w-6 h-6" />}
          title="No projects yet"
          description="Add an authorized staging, development, or production web application URL to begin autonomous AI analysis and testing."
          action={
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2"
            >
              <Plus className="w-4 h-4" />
              Add Website Project
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((p) => (
            <Card key={p._id} className="p-5 flex flex-col justify-between hover:border-indigo-500/50 transition-colors">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/projects/${p._id}`} className="font-semibold text-base hover:text-indigo-500 truncate">
                    {p.name}
                  </Link>
                  <Badge tone="purple">{p.environment}</Badge>
                </div>

                <a
                  href={p.websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400 hover:text-indigo-500 mt-1 truncate max-w-full"
                >
                  <span className="truncate">{p.websiteUrl}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>

                {p.description && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-2.5 line-clamp-2">{p.description}</p>
                )}

                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-zinc-800 text-center">
                  <div>
                    <p className="text-sm font-semibold tabular-nums">{p.stats?.testCasesCount ?? 0}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Test Cases</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold tabular-nums">{p.stats?.testRunsCount ?? 0}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Runs</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold tabular-nums text-rose-500">{p.stats?.openBugsCount ?? 0}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Open Bugs</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 dark:border-zinc-800">
                {p.stats?.latestRun ? (
                  <Badge tone={statusTone(p.stats.latestRun.status)}>Last: {p.stats.latestRun.status}</Badge>
                ) : (
                  <span className="text-[11px] text-slate-400">No runs yet</span>
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setEditingProject(p)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    title="Edit project"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(p._id, p.name)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete project"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <Link
                    to={`/projects/${p._id}`}
                    className="rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium px-3 py-1.5 hover:opacity-90"
                  >
                    Open Workspace
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create New Testing Project">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Project Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Storefront Staging"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Website URL (http/https)</label>
            <input
              type="url"
              required
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://staging.example.com"
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Testing Environment</label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as typeof environment)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            >
              <option value="staging">Staging</option>
              <option value="development">Development</option>
              <option value="qa">QA Environment</option>
              <option value="production">Production (Read-safe checks)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Critical checkout, auth, and product search journeys..."
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={authorizationConfirmed}
              onChange={(e) => setAuthorizationConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <span className="text-xs text-slate-600 dark:text-zinc-300">
              <ShieldCheck className="w-3.5 h-3.5 inline text-emerald-500 mr-1" />
              I confirm that I own this website or have explicit authorization to run automated QA tests against it.
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-zinc-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editingProject)} onClose={() => setEditingProject(null)} title="Edit Project">
        {editingProject && (
          <form onSubmit={handleEditSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium mb-1">Project Name</label>
              <input
                type="text"
                required
                value={editingProject.name}
                onChange={(e) => setEditingProject({ ...editingProject, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Website URL</label>
              <input
                type="url"
                required
                value={editingProject.websiteUrl}
                onChange={(e) => setEditingProject({ ...editingProject, websiteUrl: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Environment</label>
              <select
                value={editingProject.environment}
                onChange={(e) =>
                  setEditingProject({ ...editingProject, environment: e.target.value as Project['environment'] })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              >
                <option value="staging">Staging</option>
                <option value="development">Development</option>
                <option value="qa">QA Environment</option>
                <option value="production">Production</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={2}
                value={editingProject.description}
                onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
