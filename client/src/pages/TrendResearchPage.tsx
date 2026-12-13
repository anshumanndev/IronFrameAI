import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowUpRight, Sparkles, Info, Trash2 } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  TREND_STATUSES,
  type ContentCategory,
  type TrendStatus,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '../components/ui/primitives';

interface TrendRow {
  id: string;
  topic: string;
  description: string;
  source_platform: string;
  reference_url: string;
  category: ContentCategory;
  relevance_score: number;
  status: TrendStatus;
  discovered_at: string;
  created_by_name: string;
}

export const TrendResearchPage: React.FC = () => {
  const { activeWorkspace, activeBrandId } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // New trend form
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [sourcePlatform, setSourcePlatform] = useState('YouTube / Instagram');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [category, setCategory] = useState<ContentCategory>('BOXING_COMBAT');
  const [relevanceScore, setRelevanceScore] = useState(8);
  const [status, setStatus] = useState<TrendStatus>('HIGH_PRIORITY');
  const [saving, setSaving] = useState(false);

  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: ['trends', activeWorkspace?.id, statusFilter, search],
    queryFn: () => {
      const p = new URLSearchParams();
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (search.trim()) p.set('search', search.trim());
      return apiFetch<{ trends: TrendRow[] }>(`/trends?${p.toString()}`);
    },
    enabled: Boolean(activeWorkspace),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/trends', {
        method: 'POST',
        body: JSON.stringify({
          topic,
          description,
          sourcePlatform,
          referenceUrl,
          category,
          relevanceScore,
          status,
        }),
      });
      setModalOpen(false);
      setTopic('');
      setDescription('');
      setReferenceUrl('');
      qc.invalidateQueries({ queryKey: ['trends'] });
      pushToast('success', 'Trend saved');
    } catch (err) {
      pushToast('error', 'Failed to save trend', err instanceof ApiError ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (trendId: string) => {
    try {
      const res = await apiFetch<{ project: { id: string } }>(`/trends/${trendId}/convert`, {
        method: 'POST',
        body: JSON.stringify({ brandId: activeBrandId || null }),
      });
      qc.invalidateQueries({ queryKey: ['trends'] });
      pushToast('success', 'Converted to project');
      navigate(`/projects/${res.project.id}`);
    } catch (err) {
      pushToast('error', 'Conversion failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleStatusUpdate = async (trendId: string, nextStatus: TrendStatus) => {
    await apiFetch(`/trends/${trendId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    qc.invalidateQueries({ queryKey: ['trends'] });
  };

  const handleDelete = async (trendId: string) => {
    await apiFetch(`/trends/${trendId}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['trends'] });
    pushToast('info', 'Trend removed');
  };

  const trends = data?.trends || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
            Trend Research & Content Discovery
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Track manual content opportunities, internal relevance scores, and convert ideas into
            projects
          </p>
        </div>
        {canEdit && (
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" /> Save Trend / Idea
          </Button>
        )}
      </div>

      <Card padding="sm" className="flex items-center gap-2.5 text-xs text-[#A1A1AA]">
        <Info className="w-4 h-4 text-[#D99A28] shrink-0" />
        <span>
          Source notice: No external live social trend API is connected. Relevance scores represent
          your team&apos;s internal editorial assessment.
        </span>
      </Card>

      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search saved trends..."
          className="sm:w-72"
        />
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-56"
        >
          <option value="ALL">All Opportunity Stages</option>
          {TREND_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingState label="Loading saved trends..." />
      ) : trends.length === 0 ? (
        <EmptyState
          title="No Saved Trends Yet"
          description="Save promising formats, boxing storylines, fitness hooks, or AI storytelling concepts and convert them directly into projects."
          action={
            canEdit ? (
              <Button variant="primary" onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" /> Add First Trend
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {trends.map((t) => (
            <Card key={t.id} padding="md" className="flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <Badge
                    tone={
                      t.status === 'HIGH_PRIORITY'
                        ? 'red'
                        : t.status === 'READY_FOR_PRODUCTION' || t.status === 'PRODUCED'
                          ? 'green'
                          : 'neutral'
                    }
                  >
                    {t.status.replace(/_/g, ' ')}
                  </Badge>
                  <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                    Relevance {t.relevance_score}/10
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#F5F5F5]">{t.topic}</h3>
                <p className="text-xs text-[#A1A1AA] line-clamp-3">
                  {t.description || 'No description notes.'}
                </p>
                <div className="text-[11px] text-[#71717A] flex flex-wrap gap-2">
                  <span>{CATEGORY_LABELS[t.category]}</span>
                  <span>·</span>
                  <span>{t.source_platform}</span>
                  <span>·</span>
                  <span>{formatDateShort(t.discovered_at)}</span>
                </div>
                {t.reference_url && (
                  <a
                    href={t.reference_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#E03131] hover:underline"
                  >
                    Reference link <ArrowUpRight className="w-3 h-3" />
                  </a>
                )}
              </div>

              {canEdit && (
                <div className="pt-3 border-t border-[#2B2B2B] flex items-center justify-between gap-2">
                  <Select
                    value={t.status}
                    onChange={(e) => handleStatusUpdate(t.id, e.target.value as TrendStatus)}
                    className="h-8 text-xs flex-1"
                  >
                    {TREND_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </Select>
                  <Button variant="secondary" size="sm" onClick={() => handleConvert(t.id)}>
                    <Sparkles className="w-3 h-3 text-[#E03131]" /> To Project
                  </Button>
                  <IconButton label="Delete trend" onClick={() => handleDelete(t.id)}>
                    <Trash2 className="w-3.5 h-3.5 text-[#71717A] hover:text-[#D64545]" />
                  </IconButton>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Save Content Trend / Opportunity"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <Input
            label="Topic / Format"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Heavyweight counter-punch breakdown format"
            required
          />
          <Textarea
            label="Editorial Notes"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Source Platform"
              value={sourcePlatform}
              onChange={(e) => setSourcePlatform(e.target.value)}
              required
            />
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ContentCategory)}
            >
              {CONTENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </div>
          <Input
            label="Reference URL (Optional)"
            value={referenceUrl}
            onChange={(e) => setReferenceUrl(e.target.value)}
            placeholder="https://..."
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Internal Relevance (1-10)"
              type="number"
              min={1}
              max={10}
              value={relevanceScore}
              onChange={(e) => setRelevanceScore(Number(e.target.value))}
            />
            <Select
              label="Initial Classification"
              value={status}
              onChange={(e) => setStatus(e.target.value as TrendStatus)}
            >
              {TREND_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Trend
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
