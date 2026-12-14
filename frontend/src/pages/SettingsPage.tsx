import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Server, User as UserIcon, XCircle } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { supabase } from '../lib/supabase';
import { api, extractErrorMessage } from '../services/api';

interface HealthStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
  redisConfigured: boolean;
}

export const SettingsPage: React.FC = () => {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  useEffect(() => {
    api
      .get('/health')
      .then((res) => setHealth(res.data.data.features))
      .catch(() => null);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch('/auth/profile', { name, jobTitle, themePreference: theme });
      setUser(res.data.data.user);
      showToast('Profile settings saved', 'success');
    } catch (err) {
      showToast('Could not update profile', 'error', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPass(true);
    try {
      const res = await api.post('/auth/change-password', { currentPassword, newPassword });
      if (res.data.data.token) {
        localStorage.setItem('tp_token', res.data.data.token);
      }
      if (supabase) {
        await supabase.auth.refreshSession().catch(() => undefined);
      }
      setCurrentPassword('');
      setNewPassword('');
      showToast('Password updated successfully', 'success');
    } catch (err) {
      showToast('Password change failed', 'error', extractErrorMessage(err));
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account &amp; Platform Settings</h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400">
          Manage your profile preferences and inspect backend integration readiness
        </p>
      </div>

      <Card className="p-6">
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <UserIcon className="w-4 h-4 text-indigo-500" /> Profile Settings
        </h2>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Role / Title</label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Theme Preference</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            >
              <option value="dark">Dark Mode (Default)</option>
              <option value="light">Light Mode</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium px-4 py-2"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-indigo-500" /> Security &amp; Password
        </h2>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">New Password (min 8 chars, letters + numbers)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={changingPass}
            className="rounded-lg border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-xs font-medium px-4 py-2"
          >
            {changingPass ? 'Updating...' : 'Change Password'}
          </button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-500" /> Server Integration Readiness
        </h2>
        {!health ? (
          <p className="text-xs text-slate-500">Checking backend integration status...</p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {[
              { label: 'Supabase Database & Auth (SUPABASE_URL)', ok: health.supabaseConfigured },
              { label: 'Supabase Admin Worker Key (SUPABASE_SECRET_KEY)', ok: health.supabaseAdminConfigured },
              { label: 'Google Gemini API (GEMINI_API_KEY)', ok: health.geminiConfigured },
              { label: 'Redis / BullMQ Queue (REDIS_URL - optional)', ok: health.redisConfigured }
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-zinc-800"
              >
                <span>{item.label}</span>
                {item.ok ? (
                  <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
                    <CheckCircle2 className="w-4 h-4" /> Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-500 font-medium">
                    <XCircle className="w-4 h-4" /> Not Configured
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
