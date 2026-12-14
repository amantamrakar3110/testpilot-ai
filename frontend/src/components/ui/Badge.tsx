import React from 'react';

type Tone = 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'purple';

const TONE_MAP: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900',
  danger: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-400 dark:border-rose-900',
  warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-900',
  info: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-400 dark:border-sky-900',
  purple: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-400 dark:border-indigo-900'
};

export const Badge: React.FC<{ children: React.ReactNode; tone?: Tone; className?: string }> = ({
  children,
  tone = 'neutral',
  className = ''
}) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${TONE_MAP[tone]} ${className}`}
  >
    {children}
  </span>
);

export function statusTone(status: string): Tone {
  switch (status.toLowerCase()) {
    case 'passed':
    case 'completed':
    case 'approved':
    case 'resolved':
    case 'closed':
    case 'connected':
      return 'success';
    case 'failed':
    case 'error':
    case 'rejected':
    case 'critical':
    case 'open':
    case 'reopened':
      return 'danger';
    case 'running':
    case 'in_progress':
    case 'high':
      return 'warning';
    case 'queued':
    case 'pending_review':
    case 'pending':
    case 'medium':
      return 'info';
    default:
      return 'neutral';
  }
}
