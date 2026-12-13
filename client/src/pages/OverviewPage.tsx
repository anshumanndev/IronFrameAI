import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Plus,
  Upload,
  FileText,
  Scissors,
  TrendingUp,
  FolderOpen,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { CATEGORY_LABELS, LANGUAGE_LABELS } from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, formatDateShort } from '../lib/api';
import {
  Button,
  Card,
  EmptyState,
  LoadingState,
  ProgressDisplay,
  StatusIndicator,
} from '../components/ui/primitives';

interface DashboardSummary {
  metrics: {
    totalProjects: number;
    inProduction: number;
    processing: number;
    awaitingReview: number;
    approved: number;
    published: number;
    drafts: number;
    completedExports: number;
  };
  pipeline: Array<{ stage: string; label: string; count: number }>;
  recentProjects: Array<{
    id: string;
    title: string;
    category: string;
    language: string;
    status: string;
    updated_at: string;
    brand_name: string | null;
    assigned_to_name: string | null;
  }>;
  recentJobs: Array<{
    id: string;
    project_id: string;
    project_title: string;
    job_type: string;
    status: string;
    progress: number;
    error_message: string | null;
  }>;
  pendingReviews: Array<{
    id: string;
    project_id: string;
    project_title: string;
    submitted_by_name: string;
    created_at: string;
  }>;
}

export const OverviewPage: React.FC = () => {
  const { activeWorkspace, activeBrandId } = useAuth();
  const navigate = useNavigate();
  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-summary', activeWorkspace?.id, activeBrandId],
    queryFn: () =>
      apiFetch<DashboardSummary>(
        `/projects/dashboard/summary${activeBrandId ? `?brandId=${activeBrandId}` : ''}`,
      ),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 6000,
  });

  if (isLoading) return <LoadingState label="Loading production command centre..." />;

  const metrics = data?.metrics;
  const isFreshInstall = !metrics || (metrics.totalProjects === 0 && (data?.recentJobs.length || 0) === 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
            Production Control Room
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-1">
            {activeWorkspace?.name} · Real-time production status backed by workspace records
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" onClick={() => navigate('/media')}>
              <Upload className="w-4 h-4" />
              Upload Media
            </Button>
            <Button variant="primary" onClick={() => navigate('/create')}>
              <Plus className="w-4 h-4" />
              Create Video
            </Button>
          </div>
        )}
      </div>

      {/* KPI Metric Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card padding="md">
          <div className="text-xs text-[#A1A1AA]">Active Projects</div>
          <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
            {metrics?.totalProjects ?? 0}
          </div>
          <div className="text-[11px] text-[#71717A] mt-1 tabular-nums">
            {metrics?.drafts ?? 0} drafts · {metrics?.published ?? 0} published
          </div>
        </Card>
        <Card padding="md">
          <div className="text-xs text-[#A1A1AA]">In Production</div>
          <div className="text-2xl font-semibold text-[#F5F5F5] mt-1 tabular-nums">
            {metrics?.inProduction ?? 0}
          </div>
          <div className="text-[11px] text-[#71717A] mt-1 tabular-nums">
            {metrics?.processing ?? 0} currently processing
          </div>
        </Card>
        <Card padding="md">
          <div className="text-xs text-[#A1A1AA]">Awaiting Review</div>
          <div className="text-2xl font-semibold text-[#D99A28] mt-1 tabular-nums">
            {metrics?.awaitingReview ?? 0}
          </div>
          <div className="text-[11px] text-[#71717A] mt-1 tabular-nums">
            {metrics?.approved ?? 0} approved ready to publish
          </div>
        </Card>
        <Card padding="md">
          <div className="text-xs text-[#A1A1AA]">Completed Exports</div>
          <div className="text-2xl font-semibold text-[#22A06B] mt-1 tabular-nums">
            {metrics?.completedExports ?? 0}
          </div>
          <div className="text-[11px] text-[#71717A] mt-1">Rendered MP4 deliverables</div>
        </Card>
      </div>

      {/* Quick Actions */}
      {canEdit && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: 'New Video', icon: Plus, to: '/create' },
            { label: 'New Script', icon: FileText, to: '/script-studio' },
            { label: 'Clip Footage', icon: Scissors, to: '/clip-studio' },
            { label: 'AI Video Studio', icon: Layers, to: '/ai-video-studio' },
            { label: 'Explore Trends', icon: TrendingUp, to: '/trends' },
            { label: 'Media Library', icon: FolderOpen, to: '/media' },
          ].map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={() => navigate(qa.to)}
                className="flex items-center gap-2.5 px-3 py-2.5 bg-[#111111] hover:bg-[#181818] border border-[#2B2B2B] rounded-lg text-xs font-medium text-[#F5F5F5] transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#E03131] shrink-0" />
                <span className="truncate">{qa.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Production Pipeline Distribution */}
      <Card padding="md">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Production Pipeline</h2>
          <span className="text-[11px] text-[#71717A]">
            Idea → Research → Script → Assets → Generation → Editing → Review → Approved → Published
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
          {(data?.pipeline || []).map((st) => (
            <div
              key={st.stage}
              className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-2.5 text-center"
            >
              <div className="text-lg font-semibold text-[#F5F5F5] tabular-nums">{st.count}</div>
              <div className="text-[11px] text-[#A1A1AA] truncate mt-0.5">{st.label}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Main Content Area or Fresh Install Onboarding */}
      {isFreshInstall ? (
        <EmptyState
          title="Welcome to IRONFRAME AI — Start Your First Production"
          description="No projects exist in this workspace yet. Create your first short-form video project using Hybrid, Clipping, or AI Faceless mode, or upload authorised source footage to the Media Library."
          action={
            canEdit ? (
              <div className="flex items-center gap-2.5">
                <Button variant="primary" onClick={() => navigate('/create')}>
                  <Plus className="w-4 h-4" />
                  Create First Project
                </Button>
                <Button variant="secondary" onClick={() => navigate('/media')}>
                  Upload Source Footage
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Recent Projects */}
          <Card padding="none" className="xl:col-span-2 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#2B2B2B] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F5F5F5]">Recent Projects</h2>
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] hover:text-[#F5F5F5] cursor-pointer"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-[#2B2B2B]">
              {(data?.recentProjects || []).map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => navigate(`/projects/${proj.id}`)}
                  className="w-full text-left px-4 py-3 hover:bg-[#222222]/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#F5F5F5] truncate">
                      {proj.title}
                    </div>
                    <div className="text-[11px] text-[#71717A] mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{CATEGORY_LABELS[proj.category as keyof typeof CATEGORY_LABELS] || proj.category}</span>
                      <span>·</span>
                      <span>{LANGUAGE_LABELS[proj.language as keyof typeof LANGUAGE_LABELS] || proj.language}</span>
                      {proj.brand_name && (
                        <>
                          <span>·</span>
                          <span>{proj.brand_name}</span>
                        </>
                      )}
                      {proj.assigned_to_name && (
                        <>
                          <span>·</span>
                          <span>Owner: {proj.assigned_to_name}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusIndicator status={proj.status} />
                    <span className="text-[11px] text-[#71717A] tabular-nums">
                      {formatDateShort(proj.updated_at)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {/* Right Column: Processing Jobs & Pending Reviews */}
          <div className="space-y-5">
            <Card padding="none" className="overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#2B2B2B] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F5F5F5]">Processing Jobs</h2>
                <span className="text-[11px] text-[#71717A]">FFmpeg Worker</span>
              </div>
              <div className="p-4 space-y-3">
                {(data?.recentJobs || []).length === 0 ? (
                  <p className="text-xs text-[#71717A]">No FFmpeg processing jobs queued yet.</p>
                ) : (
                  (data?.recentJobs || []).map((job) => (
                    <div
                      key={job.id}
                      onClick={() => navigate(`/projects/${job.project_id}?tab=exports`)}
                      className="p-2.5 rounded-lg bg-[#111111] border border-[#2B2B2B] hover:border-[#3f3f46] cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#F5F5F5] truncate">
                          {job.project_title}
                        </span>
                        <span className="text-[11px] text-[#71717A]">{job.job_type}</span>
                      </div>
                      <ProgressDisplay
                        status={job.status}
                        progress={job.progress}
                        errorMessage={job.error_message}
                      />
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card padding="none" className="overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#2B2B2B]">
                <h2 className="text-sm font-semibold text-[#F5F5F5]">Pending Review Tasks</h2>
              </div>
              <div className="p-4 space-y-2.5">
                {(data?.pendingReviews || []).length === 0 ? (
                  <p className="text-xs text-[#71717A]">No videos currently awaiting review.</p>
                ) : (
                  (data?.pendingReviews || []).map((rev) => (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => navigate(`/projects/${rev.project_id}?tab=reviews`)}
                      className="w-full text-left p-2.5 rounded-lg bg-[#111111] border border-[#2B2B2B] hover:border-[#D99A28]/50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#F5F5F5] truncate">
                        {rev.project_title}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] mt-0.5">
                        Submitted by {rev.submitted_by_name} · {formatDateShort(rev.created_at)}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
