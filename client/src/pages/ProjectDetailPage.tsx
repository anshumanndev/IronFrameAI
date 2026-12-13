import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Scissors,
  FileText,
  Clapperboard,
  Send,
  CheckCircle2,
  XCircle,
  Download,
  Trash2,
} from 'lucide-react';
import {
  ALLOWED_PROJECT_TRANSITIONS,
  CATEGORY_LABELS,
  LANGUAGE_LABELS,
  PLATFORM_LABELS,
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatBytes, formatDateShort, formatDuration } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  LoadingState,
  Select,
  StatusIndicator,
  Tabs,
  Textarea,
  VideoPreview,
} from '../components/ui/primitives';

export const ProjectDetailPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'overview';
  const [tab, setTab] = useState(initialTab);
  const navigate = useNavigate();
  const { activeWorkspace } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [reviewSummary, setReviewSummary] = useState('');
  const [selectedExportId, setSelectedExportId] = useState('');
  const [decisionComment, setDecisionComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTab(searchParams.get('tab') || 'overview');
  }, [searchParams]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['project-detail', projectId],
    queryFn: () =>
      apiFetch<{
        project: {
          id: string;
          title: string;
          description: string;
          category: string;
          language: string;
          target_platform: string;
          target_duration_sec: number;
          production_mode: string;
          aspect_ratio: string;
          status: ProjectStatus;
          brand_name: string | null;
          assigned_to_name: string | null;
          created_by_name: string | null;
          updated_at: string;
        };
        currentScript: {
          version: number;
          hooks: string[];
          intro_line: string;
          main_narration: string;
          closing_statement: string;
          cta: string;
        } | null;
        scenes: Array<{
          id: string;
          title: string;
          duration_sec: number;
          narration_text: string;
          asset_name: string | null;
          status: string;
        }>;
        assets: Array<{
          id: string;
          name: string;
          asset_type: string;
          mime_type: string;
          file_size_bytes: number;
          usage_role: string;
        }>;
        exports: Array<{
          id: string;
          asset_id: string;
          version: number;
          aspect_ratio: string;
          duration_sec: number | null;
          file_size_bytes: number;
          asset_name: string;
          created_by_name: string;
          created_at: string;
        }>;
        reviews: Array<{
          id: string;
          decision: string;
          summary: string;
          submitted_by_name: string;
          reviewer_name: string | null;
          export_id: string | null;
          created_at: string;
          decided_at: string | null;
        }>;
      }>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });

  if (isLoading) return <LoadingState label="Loading project workspace..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Project Not Found"
        description="This project does not exist in the active workspace or you do not have access."
      />
    );
  }

  const { project, currentScript, scenes, assets, exports: projectExports, reviews } = data;
  const role = activeWorkspace?.role || 'REVIEWER';
  const canEdit = role === 'ADMIN' || role === 'EDITOR';
  const canReview = role === 'ADMIN' || role === 'REVIEWER';
  const allowedNext = (ALLOWED_PROJECT_TRANSITIONS[project.status] || []).filter((st) =>
    role === 'ADMIN' ? true : st !== 'APPROVED' && st !== 'CHANGES_REQUESTED',
  );

  const handleStatusChange = async (newStatus: string) => {
    try {
      await apiFetch(`/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      qc.invalidateQueries({ queryKey: ['project-detail', project.id] });
      pushToast('success', 'Status updated');
    } catch (err) {
      pushToast('error', 'Transition rejected', err instanceof ApiError ? err.message : '');
    }
  };

  const handleSubmitReview = async () => {
    setSubmittingReview(true);
    try {
      await apiFetch('/reviews/submit', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          exportId: selectedExportId || projectExports[0]?.id || null,
          summary: reviewSummary,
        }),
      });
      setReviewSummary('');
      qc.invalidateQueries({ queryKey: ['project-detail', project.id] });
      pushToast('success', 'Submitted for review');
    } catch (err) {
      pushToast('error', 'Submit failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleReviewDecision = async (
    reviewId: string,
    decision: 'APPROVED' | 'CHANGES_REQUESTED',
  ) => {
    try {
      await apiFetch(`/reviews/${reviewId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment: decisionComment }),
      });
      setDecisionComment('');
      qc.invalidateQueries({ queryKey: ['project-detail', project.id] });
      pushToast(
        decision === 'APPROVED' ? 'success' : 'warning',
        decision === 'APPROVED' ? 'Project approved' : 'Changes requested',
      );
    } catch (err) {
      pushToast('error', 'Action failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleDeleteProject = async () => {
    try {
      await apiFetch(`/projects/${project.id}`, { method: 'DELETE' });
      pushToast('info', 'Project deleted');
      navigate('/projects');
    } catch (err) {
      pushToast('error', 'Delete failed', err instanceof ApiError ? err.message : '');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
              {project.title}
            </h1>
            <StatusIndicator status={project.status} />
          </div>
          <div className="text-xs text-[#A1A1AA] flex flex-wrap items-center gap-2">
            <span>{CATEGORY_LABELS[project.category as keyof typeof CATEGORY_LABELS]}</span>
            <span>·</span>
            <span>{LANGUAGE_LABELS[project.language as keyof typeof LANGUAGE_LABELS]}</span>
            <span>·</span>
            <span>{PLATFORM_LABELS[project.target_platform as keyof typeof PLATFORM_LABELS]}</span>
            <span>·</span>
            <span>{project.aspect_ratio}</span>
            {project.brand_name && (
              <>
                <span>·</span>
                <span>Brand: {project.brand_name}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate(`/script-studio?projectId=${project.id}`)}
              >
                <FileText className="w-3.5 h-3.5" /> Script Studio
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate(`/clip-studio?projectId=${project.id}`)}
              >
                <Scissors className="w-3.5 h-3.5" /> Clip Studio
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate(`/ai-video-studio?projectId=${project.id}`)}
              >
                <Clapperboard className="w-3.5 h-3.5" /> AI Video Studio
              </Button>
              <Select
                value=""
                onChange={(e) => e.target.value && handleStatusChange(e.target.value)}
                className="w-44 h-8 text-xs"
              >
                <option value="">Move stage...</option>
                {allowedNext.map((st) => (
                  <option key={st} value={st}>
                    → {PROJECT_STATUS_LABELS[st]}
                  </option>
                ))}
              </Select>
            </>
          )}
          {role === 'ADMIN' && (
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </Button>
          )}
        </div>
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => {
          setTab(id);
          setSearchParams({ tab: id }, { replace: true });
        }}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'script', label: 'Script' },
          { id: 'scenes', label: 'Scenes', count: scenes.length },
          { id: 'assets', label: 'Assets', count: assets.length },
          { id: 'exports', label: 'Exports', count: projectExports.length },
          { id: 'reviews', label: 'Reviews', count: reviews.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card padding="md" className="lg:col-span-2 space-y-4">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Project Brief</h2>
            <p className="text-sm text-[#A1A1AA] whitespace-pre-wrap">
              {project.description || 'No brief or editing notes added yet.'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="bg-[#111111] rounded-lg p-3 text-xs">
                <div className="text-[#71717A]">Mode</div>
                <div className="font-medium text-[#F5F5F5] mt-1">{project.production_mode}</div>
              </div>
              <div className="bg-[#111111] rounded-lg p-3 text-xs">
                <div className="text-[#71717A]">Target Duration</div>
                <div className="font-medium text-[#F5F5F5] mt-1 tabular-nums">
                  {project.target_duration_sec}s
                </div>
              </div>
              <div className="bg-[#111111] rounded-lg p-3 text-xs">
                <div className="text-[#71717A]">Owner</div>
                <div className="font-medium text-[#F5F5F5] mt-1">
                  {project.assigned_to_name || project.created_by_name}
                </div>
              </div>
              <div className="bg-[#111111] rounded-lg p-3 text-xs">
                <div className="text-[#71717A]">Last Updated</div>
                <div className="font-medium text-[#F5F5F5] mt-1">
                  {formatDateShort(project.updated_at)}
                </div>
              </div>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Latest Export Preview</h2>
            {projectExports[0] ? (
              <>
                <div className="aspect-[9/16] max-h-80 mx-auto bg-black rounded-lg overflow-hidden border border-[#2B2B2B]">
                  <VideoPreview assetId={projectExports[0].asset_id} />
                </div>
                <a
                  href={`/api/v1/assets/${projectExports[0].asset_id}/download`}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-[#222222] hover:bg-[#2B2B2B] text-xs font-medium text-[#F5F5F5]"
                >
                  <Download className="w-3.5 h-3.5" /> Download Export v{projectExports[0].version}
                </a>
              </>
            ) : (
              <p className="text-xs text-[#71717A]">
                No MP4 exports generated yet. Render via Clip Studio or AI Video Studio.
              </p>
            )}
          </Card>
        </div>
      )}

      {tab === 'script' && (
        <Card padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">
              {currentScript ? `Current Script (v${currentScript.version})` : 'No Script Saved'}
            </h2>
            {canEdit && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/script-studio?projectId=${project.id}`)}
              >
                Open in Script Studio
              </Button>
            )}
          </div>
          {currentScript ? (
            <div className="space-y-3 text-sm">
              {currentScript.hooks?.length > 0 && (
                <div>
                  <div className="text-xs text-[#71717A] mb-1">Hooks</div>
                  <ul className="list-disc pl-5 text-[#F5F5F5] space-y-1">
                    {currentScript.hooks.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="text-xs text-[#71717A] mb-1">Main Narration</div>
                <p className="text-[#F5F5F5] whitespace-pre-wrap bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
                  {currentScript.main_narration || '—'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#71717A]">Write or generate a script in Script Studio.</p>
          )}
        </Card>
      )}

      {tab === 'scenes' && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Scenes ({scenes.length})</h2>
            {canEdit && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/ai-video-studio?projectId=${project.id}`)}
              >
                Edit Storyboard
              </Button>
            )}
          </div>
          {scenes.length === 0 ? (
            <p className="text-xs text-[#71717A]">No scenes added to this project yet.</p>
          ) : (
            <div className="divide-y divide-[#2B2B2B]">
              {scenes.map((s, i) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium text-[#F5F5F5]">
                      {i + 1}. {s.title}
                    </div>
                    <div className="text-[#A1A1AA] mt-0.5">{s.narration_text || '—'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone={s.asset_name ? 'green' : 'amber'}>
                      {s.asset_name || 'No asset'}
                    </Badge>
                    <span className="text-[#71717A] tabular-nums">{s.duration_sec}s</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'assets' && (
        <Card padding="md" className="space-y-3">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Linked Media Assets ({assets.length})
          </h2>
          {assets.length === 0 ? (
            <p className="text-xs text-[#71717A]">No assets attached to this project yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {assets.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-lg bg-[#111111] border border-[#2B2B2B] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#F5F5F5] truncate">{a.name}</div>
                    <div className="text-[#71717A]">
                      {a.asset_type} · {formatBytes(a.file_size_bytes)}
                    </div>
                  </div>
                  <a
                    href={`/api/v1/assets/${a.id}/download`}
                    className="text-[#E03131] hover:underline shrink-0"
                  >
                    Download
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'exports' && (
        <Card padding="md" className="space-y-4">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Rendered Exports ({projectExports.length})
          </h2>
          {projectExports.length === 0 ? (
            <p className="text-xs text-[#71717A]">
              No completed exports yet. Use Clip Studio or AI Video Studio to render an MP4.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projectExports.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3.5 rounded-xl bg-[#111111] border border-[#2B2B2B] space-y-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F5F5F5]">
                      Export v{ex.version} ({ex.aspect_ratio})
                    </span>
                    <span className="text-[#71717A] tabular-nums">
                      {formatDuration(ex.duration_sec)} · {formatBytes(ex.file_size_bytes)}
                    </span>
                  </div>
                  <div className="aspect-[9/16] max-h-72 mx-auto bg-black rounded-lg overflow-hidden">
                    <VideoPreview assetId={ex.asset_id} />
                  </div>
                  <a
                    href={`/api/v1/assets/${ex.asset_id}/download`}
                    className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[#222222] hover:bg-[#2B2B2B] text-xs font-medium text-[#F5F5F5]"
                  >
                    <Download className="w-3.5 h-3.5" /> Download MP4
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {canEdit && (
            <Card padding="md" className="space-y-3 h-fit">
              <h2 className="text-sm font-semibold text-[#F5F5F5]">Submit for Review</h2>
              <Select
                label="Export Version"
                value={selectedExportId}
                onChange={(e) => setSelectedExportId(e.target.value)}
              >
                <option value="">Latest export (if any)</option>
                {projectExports.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    Export v{ex.version} ({ex.aspect_ratio})
                  </option>
                ))}
              </Select>
              <Textarea
                label="Submission Notes"
                value={reviewSummary}
                onChange={(e) => setReviewSummary(e.target.value)}
                rows={3}
                placeholder="Notes for the reviewer (pacing, audio levels, captions)..."
              />
              <Button
                variant="primary"
                className="w-full"
                loading={submittingReview}
                onClick={handleSubmitReview}
              >
                <Send className="w-3.5 h-3.5" /> Submit for Approval
              </Button>
            </Card>
          )}

          <div className={canEdit ? 'lg:col-span-2 space-y-3' : 'lg:col-span-3 space-y-3'}>
            {reviews.length === 0 ? (
              <EmptyState
                title="No Reviews Submitted Yet"
                description="Once an export is ready, submit it for team review and approval."
              />
            ) : (
              reviews.map((rev) => (
                <Card key={rev.id} padding="md" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-[#F5F5F5]">
                        Submitted by {rev.submitted_by_name}
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        {formatDateShort(rev.created_at)}
                        {rev.reviewer_name ? ` · Reviewed by ${rev.reviewer_name}` : ''}
                      </div>
                    </div>
                    <Badge
                      tone={
                        rev.decision === 'APPROVED'
                          ? 'green'
                          : rev.decision === 'CHANGES_REQUESTED'
                            ? 'red'
                            : 'amber'
                      }
                    >
                      {rev.decision}
                    </Badge>
                  </div>
                  {rev.summary && <p className="text-xs text-[#A1A1AA]">{rev.summary}</p>}

                  {rev.decision === 'PENDING' && canReview && (
                    <div className="pt-2 border-t border-[#2B2B2B] space-y-2.5">
                      <Textarea
                        placeholder="Reviewer feedback or change notes..."
                        value={decisionComment}
                        onChange={(e) => setDecisionComment(e.target.value)}
                        rows={2}
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleReviewDecision(rev.id, 'APPROVED')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve Video
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleReviewDecision(rev.id, 'CHANGES_REQUESTED')}
                        >
                          <XCircle className="w-3.5 h-3.5" /> Request Changes
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDeleteProject}
        title="Delete Project"
        message={`Permanently delete "${project.title}" along with its scripts, scenes, and export history?`}
        confirmLabel="Delete Project"
      />
    </div>
  );
};
