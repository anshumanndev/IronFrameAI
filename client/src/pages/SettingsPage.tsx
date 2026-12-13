import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Server, Shield, Cpu, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  Input,
  LoadingState,
  ProviderStatusBadge,
} from '../components/ui/primitives';

export const SettingsPage: React.FC = () => {
  const { user, activeWorkspace, refreshSession } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const isAdmin = activeWorkspace?.role === 'ADMIN';

  const [name, setName] = useState(user?.name || '');
  const [prefs, setPrefs] = useState(
    user?.notificationPrefs || { inApp: true, jobUpdates: true, reviewRequests: true },
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const { data: providersData, isLoading: loadingProviders } = useQuery({
    queryKey: ['providers', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        providers: Array<{
          key: string;
          category: string;
          displayName: string;
          state: 'CONNECTED' | 'WAITING_FOR_CONFIG' | 'UNAVAILABLE' | 'QUOTA_LIMITED';
          model: string;
          freeTierSupported: boolean;
          notes: string;
          missingEnvVars: string[];
          isEnabled: boolean;
        }>;
      }>('/providers'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: healthData } = useQuery({
    queryKey: ['system-health'],
    queryFn: () =>
      apiFetch<{
        status: string;
        database: string;
        storageWritable: boolean;
        ffprobeAvailable: boolean;
        workerQueue: { queuedJobs: number; runningJobs: number };
      }>('/health'),
    refetchInterval: 10000,
  });

  const { data: auditData } = useQuery({
    queryKey: ['audit-logs', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        logs: Array<{
          id: string;
          action: string;
          target_type: string;
          actor_name: string | null;
          created_at: string;
        }>;
      }>('/team/audit-logs'),
    enabled: Boolean(activeWorkspace && isAdmin),
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, notificationPrefs: prefs }),
      });
      await refreshSession();
      pushToast('success', 'Profile saved');
    } catch (err) {
      pushToast('error', 'Save failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleProvider = async (key: string, currentEnabled: boolean, model: string) => {
    try {
      await apiFetch(`/providers/${key}`, {
        method: 'PUT',
        body: JSON.stringify({ isEnabled: !currentEnabled, defaultModel: model }),
      });
      qc.invalidateQueries({ queryKey: ['providers'] });
      pushToast('success', 'Provider preference updated');
    } catch (err) {
      pushToast('error', 'Update failed', err instanceof ApiError ? err.message : '');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Settings</h1>
        <p className="text-xs text-[#A1A1AA] mt-0.5">
          Account preferences, modular AI provider status, FFmpeg infrastructure health, and audit
          logs
        </p>
      </div>

      {/* Profile */}
      <Card padding="md">
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">User Profile & Notifications</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Display Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input label="Email" value={user?.email || ''} disabled />
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-[#A1A1AA]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.inApp}
                onChange={(e) => setPrefs((p) => ({ ...p, inApp: e.target.checked }))}
                className="accent-[#E03131]"
              />
              In-app notifications
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.jobUpdates}
                onChange={(e) => setPrefs((p) => ({ ...p, jobUpdates: e.target.checked }))}
                className="accent-[#E03131]"
              />
              FFmpeg job completion alerts
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.reviewRequests}
                onChange={(e) => setPrefs((p) => ({ ...p, reviewRequests: e.target.checked }))}
                className="accent-[#E03131]"
              />
              Review & approval alerts
            </label>
          </div>
          <Button type="submit" variant="primary" size="sm" loading={savingProfile}>
            <Save className="w-3.5 h-3.5" /> Save Profile
          </Button>
        </form>
      </Card>

      {/* AI Providers */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#E03131]" />
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Modular AI Provider Registry (Server-Side)
          </h2>
        </div>
        <p className="text-xs text-[#A1A1AA]">
          API secrets live strictly in server environment variables (never in browser storage or
          client bundles). Manual workflows stay fully operational when providers are unconfigured.
        </p>

        {loadingProviders ? (
          <LoadingState label="Checking provider adapters..." />
        ) : (
          <div className="space-y-2.5">
            {(providersData?.providers || []).map((p) => (
              <div
                key={p.key}
                className="p-3.5 rounded-lg bg-[#111111] border border-[#2B2B2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#F5F5F5]">{p.displayName}</span>
                    <Badge tone="neutral">{p.category}</Badge>
                    <ProviderStatusBadge state={p.state} />
                    {p.freeTierSupported && <Badge tone="green">Free-tier compatible</Badge>}
                  </div>
                  <p className="text-[11px] text-[#A1A1AA]">{p.notes}</p>
                  {p.missingEnvVars.length > 0 && (
                    <div className="text-[11px] text-[#71717A] font-mono">
                      Missing env: {p.missingEnvVars.join(', ')}
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleToggleProvider(p.key, p.isEnabled, p.model)}
                  >
                    {p.isEnabled ? 'Enabled' : 'Disabled'}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Infrastructure Health */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-[#E03131]" />
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Infrastructure & Worker Health</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
            <div className="text-[#71717A]">PostgreSQL</div>
            <div className="font-medium text-[#22A06B] mt-1">{healthData?.database || '—'}</div>
          </div>
          <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
            <div className="text-[#71717A]">Private Storage</div>
            <div className="font-medium text-[#F5F5F5] mt-1">
              {healthData?.storageWritable ? 'Writable' : 'Unavailable'}
            </div>
          </div>
          <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
            <div className="text-[#71717A]">FFprobe Binary</div>
            <div className="font-medium text-[#F5F5F5] mt-1">
              {healthData?.ffprobeAvailable ? 'Available' : 'Missing'}
            </div>
          </div>
          <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
            <div className="text-[#71717A]">Worker Queue</div>
            <div className="font-medium text-[#F5F5F5] mt-1 tabular-nums">
              {healthData?.workerQueue.queuedJobs ?? 0} queued ·{' '}
              {healthData?.workerQueue.runningJobs ?? 0} running
            </div>
          </div>
        </div>
      </Card>

      {/* Audit Logs */}
      {isAdmin && (
        <Card padding="none" className="overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2B2B2B] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#E03131]" />
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Administrative Audit Log</h2>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#2B2B2B] text-xs">
            {(auditData?.logs || []).length === 0 ? (
              <div className="p-4 text-[#71717A]">No audit events recorded yet.</div>
            ) : (
              auditData?.logs.map((log) => (
                <div key={log.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[#F5F5F5]">{log.action}</span>
                    <span className="text-[#71717A] ml-2">
                      ({log.target_type}) by {log.actor_name || 'System'}
                    </span>
                  </div>
                  <span className="text-[#71717A] tabular-nums">
                    {formatDateShort(log.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      )}
    </div>
  );
};
