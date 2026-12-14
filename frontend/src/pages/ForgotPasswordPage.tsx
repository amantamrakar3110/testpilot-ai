import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { api, extractErrorMessage } from '../services/api';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResultMsg('');
    setSubmitting(true);
    try {
      if (supabase) {
        const { error: sbErr } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`
        });
        if (sbErr) throw sbErr;
        setResultMsg('If an account matches this email, Supabase password reset instructions have been sent.');
      } else {
        const res = await api.post('/auth/forgot-password', { email });
        setResultMsg(res.data.data.message);
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-7 shadow-xl">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Reset your password</h1>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 mb-5">
          Enter your registered email address to receive a Supabase password recovery link.
        </p>

        {error && (
          <div className="mb-4 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs text-rose-700 dark:text-rose-400">
            {error}
          </div>
        )}
        {resultMsg && (
          <div className="mb-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
            <p>{resultMsg}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm py-2.5"
          >
            {submitting ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>

        <div className="mt-5 flex justify-between text-xs text-slate-500 dark:text-zinc-400">
          <Link to="/login" className="text-indigo-500 hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};
