import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Info } from 'lucide-react';
import {
  CATEGORY_LABELS,
  PLATFORM_LABELS,
  TARGET_PLATFORMS,
  type TargetPlatform,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Input,
  LoadingState,
  Select,
} from '../components/ui/primitives';

interface AnalyticsResponse {
  production: {
    total_projects: number;
    completed_projects: number;
    pending_reviews: number;
    total_exports: number;
    avgProductionHours: number | null;
    byCategory: Array<{ category: string; count: number }>;
    byMember: Array<{ member_name: string; count: number }>;
    jobStats: Array<{ status: string; count: number }>;
  };
  social: {
    apiConnected: boolean;
    apiNotice: string;
    totals: {
      views: number;
      reach: number;
      likes: number;
      comments: number;
      shares: number;
      followerDelta: number;
      engagementRatePct: number;
    };
    records: Array<{
      id: string;
      platform: TargetPlatform;
      source_type: 'MANUAL' | 'API';
      period_label: string;
      views: number;
      reach: number;
      likes: number;
      comments: number;
      shares: number;
      avg_retention_pct: number;
      follower_delta: number;
      brand_name: string | null;
      recorded_by_name: string;
      retrieved_at: string;
    }>;
  };
}

export const AnalyticsPage: React.FC = () => {
  const { activeWorkspace, activeBrandId, brands } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [platform, setPlatform] = useState<TargetPlatform>('INSTAGRAM_REELS');
  const [periodLabel, setPeriodLabel] = useState('Week of Dec 2026');
  const [brandId, setBrandId] = useState(activeBrandId || '');
  const [views, setViews] = useState(0);
  const [reach, setReach] = useState(0);
  const [likes, setLikes] = useState(0);
  const [comments, setComments] = useState(0);
  const [shares, setShares] = useState(0);
  const [retention, setRetention] = useState(0);
  const [followerDelta, setFollowerDelta] = useState(0);
  const [saving, setSaving] = useState(false);

  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: ['analytics-summary', activeWorkspace?.id, activeBrandId],
    queryFn: () =>
      apiFetch<AnalyticsResponse>(
        `/analytics/summary${activeBrandId ? `?brandId=${activeBrandId}` : ''}`,
      ),
    enabled: Boolean(activeWorkspace),
  });

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/analytics/manual', {
        method: 'POST',
        body: JSON.stringify({
          brandId: brandId || null,
          platform,
          periodLabel,
          views,
          reach,
          likes,
          comments,
          shares,
          avgRetentionPct: retention,
          followerDelta,
        }),
      });
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['analytics-summary'] });
      pushToast('success', 'Manual performance entry saved');
    } catch (err) {
      pushToast('error', 'Save failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingState label="Computing workspace analytics..." />;

  const prod = data?.production;
  const social = data?.social;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Analytics</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Live database production metrics + explicitly labelled channel performance records
          </p>
        </div>
        {canEdit && (
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" /> Log Manual Social Metrics
          </Button>
        )}
      </div>

      {/* Production Analytics */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F5F5F5]">
          Production Analytics (Computed from PostgreSQL Records)
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Total Projects</div>
            <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
              {prod?.total_projects ?? 0}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Completed (Approved/Published)</div>
            <div className="text-2xl font-semibold text-[#22A06B] mt-1 tabular-nums">
              {prod?.completed_projects ?? 0}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Pending Reviews</div>
            <div className="text-2xl font-semibold text-[#D99A28] mt-1 tabular-nums">
              {prod?.pending_reviews ?? 0}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Avg Time to Export</div>
            <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
              {prod?.avgProductionHours !== null && prod?.avgProductionHours !== undefined
                ? `${prod.avgProductionHours}h`
                : '—'}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Output by Category
            </h3>
            {(prod?.byCategory || []).length === 0 ? (
              <p className="text-xs text-[#71717A]">No project records yet.</p>
            ) : (
              prod?.byCategory.map((c) => (
                <div key={c.category} className="flex items-center justify-between text-xs">
                  <span className="text-[#F5F5F5]">
                    {CATEGORY_LABELS[c.category as keyof typeof CATEGORY_LABELS] || c.category}
                  </span>
                  <span className="font-semibold text-[#F5F5F5] tabular-nums">{c.count}</span>
                </div>
              ))
            )}
          </Card>

          <Card padding="md" className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Output by Team Member
            </h3>
            {(prod?.byMember || []).length === 0 ? (
              <p className="text-xs text-[#71717A]">No project assignments yet.</p>
            ) : (
              prod?.byMember.map((m) => (
                <div key={m.member_name} className="flex items-center justify-between text-xs">
                  <span className="text-[#F5F5F5]">{m.member_name}</span>
                  <span className="font-semibold text-[#F5F5F5] tabular-nums">{m.count}</span>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>

      {/* Social Channel Analytics */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Social Media Performance</h2>
          <Badge tone={social?.apiConnected ? 'green' : 'amber'}>
            {social?.apiConnected ? 'API Connected' : 'Manual Entry Mode'}
          </Badge>
        </div>

        <Card padding="sm" className="flex items-center gap-2.5 text-xs text-[#A1A1AA]">
          <Info className="w-4 h-4 text-[#D99A28] shrink-0" />
          <span>{social?.apiNotice}</span>
        </Card>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Logged Views</div>
            <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
              {social?.totals.views.toLocaleString()}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Logged Reach</div>
            <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
              {social?.totals.reach.toLocaleString()}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Engagement Rate</div>
            <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
              {social?.totals.engagementRatePct}%
            </div>
          </Card>
          <Card padding="md">
            <div className="text-xs text-[#A1A1AA]">Follower Growth</div>
            <div className="text-2xl font-semibold text-[#22A06B] mt-1 tabular-nums">
              +{social?.totals.followerDelta.toLocaleString()}
            </div>
          </Card>
        </div>

        {(social?.records || []).length > 0 && (
          <Card padding="none" className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2B2B2B] bg-[#111111] text-[#A1A1AA]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Period</th>
                  <th className="px-4 py-2.5 font-medium">Platform</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                  <th className="px-4 py-2.5 font-medium">Views</th>
                  <th className="px-4 py-2.5 font-medium">Likes</th>
                  <th className="px-4 py-2.5 font-medium">Retention</th>
                  <th className="px-4 py-2.5 font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B2B2B]">
                {social?.records.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-[#F5F5F5] font-medium">{r.period_label}</td>
                    <td className="px-4 py-2.5 text-[#A1A1AA]">{PLATFORM_LABELS[r.platform]}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={r.source_type === 'API' ? 'green' : 'neutral'}>
                        {r.source_type}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[#F5F5F5]">
                      {r.views.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[#A1A1AA]">
                      {r.likes.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[#A1A1AA]">
                      {r.avg_retention_pct}%
                    </td>
                    <td className="px-4 py-2.5 text-[#71717A]">
                      {formatDateShort(r.retrieved_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Log Manual Social Performance"
      >
        <form onSubmit={handleSaveManual} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as TargetPlatform)}
            >
              {TARGET_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p]}
                </option>
              ))}
            </Select>
            <Input
              label="Reporting Period"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              required
            />
          </div>
          <Select label="Brand" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            <option value="">Workspace-wide</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Views"
              type="number"
              min={0}
              value={views}
              onChange={(e) => setViews(Number(e.target.value))}
            />
            <Input
              label="Reach"
              type="number"
              min={0}
              value={reach}
              onChange={(e) => setReach(Number(e.target.value))}
            />
            <Input
              label="Likes"
              type="number"
              min={0}
              value={likes}
              onChange={(e) => setLikes(Number(e.target.value))}
            />
            <Input
              label="Comments"
              type="number"
              min={0}
              value={comments}
              onChange={(e) => setComments(Number(e.target.value))}
            />
            <Input
              label="Shares"
              type="number"
              min={0}
              value={shares}
              onChange={(e) => setShares(Number(e.target.value))}
            />
            <Input
              label="Retention %"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={retention}
              onChange={(e) => setRetention(Number(e.target.value))}
            />
          </div>
          <Input
            label="Follower Delta"
            type="number"
            value={followerDelta}
            onChange={(e) => setFollowerDelta(Number(e.target.value))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Record
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
