import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, LayoutGrid, List, Copy, Archive } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  LANGUAGE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  LoadingState,
  Select,
  StatusIndicator,
} from '../components/ui/primitives';

interface ProjectListRow {
  id: string;
  title: string;
  description: string;
  category: string;
  language: string;
  status: string;
  brand_name: string | null;
  assigned_to_name: string | null;
  scene_count: number;
  export_count: number;
  updated_at: string;
}

export const ProjectsPage: React.FC = () => {
  const { activeWorkspace, brands, activeBrandId } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  const [view, setView] = useState<'list' | 'cards'>('list');
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('');

  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: [
      'projects-list',
      activeWorkspace?.id,
      search,
      statusFilter,
      activeBrandId,
      categoryFilter,
    ],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search.trim()) p.set('search', search.trim());
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (activeBrandId) p.set('brandId', activeBrandId);
      if (categoryFilter) p.set('category', categoryFilter);
      return apiFetch<{ projects: ProjectListRow[] }>(`/projects?${p.toString()}`);
    },
    enabled: Boolean(activeWorkspace),
  });

  const handleDuplicate = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    try {
      await apiFetch(`/projects/${projectId}/duplicate`, { method: 'POST' });
      qc.invalidateQueries({ queryKey: ['projects-list'] });
      pushToast('success', 'Project duplicated');
    } catch (err) {
      pushToast('error', 'Duplicate failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleArchive = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    try {
      await apiFetch(`/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ARCHIVED' }),
      });
      qc.invalidateQueries({ queryKey: ['projects-list'] });
      pushToast('info', 'Project archived');
    } catch (err) {
      pushToast('error', 'Archive failed', err instanceof ApiError ? err.message : '');
    }
  };

  const projects = data?.projects || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Projects</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Track scripts, scenes, media assets, FFmpeg exports, and review approvals
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconButton label="List view" onClick={() => setView('list')}>
            <List className={`w-4 h-4 ${view === 'list' ? 'text-[#E03131]' : ''}`} />
          </IconButton>
          <IconButton label="Card view" onClick={() => setView('cards')}>
            <LayoutGrid className={`w-4 h-4 ${view === 'cards' ? 'text-[#E03131]' : ''}`} />
          </IconButton>
          {canEdit && (
            <Button variant="primary" onClick={() => navigate('/create')}>
              <Plus className="w-4 h-4" />
              New Project
            </Button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search projects..."
        />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="ALL">All Active Statuses</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROJECT_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All Categories</option>
          {CONTENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingState label="Loading workspace projects..." />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No Matching Projects"
          description={
            brands.length === 0
              ? 'No projects match your current filters.'
              : 'Create a project to begin scripting, clipping, or assembling a short-form video.'
          }
          action={
            canEdit ? (
              <Button variant="primary" onClick={() => navigate('/create')}>
                <Plus className="w-4 h-4" /> Create Video Project
              </Button>
            ) : undefined
          }
        />
      ) : view === 'list' ? (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#2B2B2B] bg-[#111111] text-[#A1A1AA]">
              <tr>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Brand</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Language</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                {canEdit && <th className="px-4 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B2B2B]">
              {projects.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => navigate(`/projects/${p.id}`)}
                  className="hover:bg-[#222222]/50 cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#F5F5F5]">{p.title}</div>
                    <div className="text-[11px] text-[#71717A] tabular-nums">
                      {p.scene_count} scenes · {p.export_count} exports
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#A1A1AA]">{p.brand_name || '—'}</td>
                  <td className="px-4 py-3 text-[#A1A1AA]">
                    {CATEGORY_LABELS[p.category as keyof typeof CATEGORY_LABELS] || p.category}
                  </td>
                  <td className="px-4 py-3 text-[#A1A1AA]">
                    {LANGUAGE_LABELS[p.language as keyof typeof LANGUAGE_LABELS] || p.language}
                  </td>
                  <td className="px-4 py-3">
                    <StatusIndicator status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-[#A1A1AA]">{p.assigned_to_name || '—'}</td>
                  <td className="px-4 py-3 text-[#71717A] tabular-nums">
                    {formatDateShort(p.updated_at)}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <IconButton
                          label="Duplicate project"
                          onClick={(e) => handleDuplicate(e, p.id)}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </IconButton>
                        <IconButton
                          label="Archive project"
                          onClick={(e) => handleArchive(e, p.id)}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </IconButton>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Card
              key={p.id}
              padding="md"
              className="hover:border-[#3f3f46] transition-colors cursor-pointer flex flex-col justify-between gap-3"
            >
              <div onClick={() => navigate(`/projects/${p.id}`)} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F5F5F5]">{p.title}</h3>
                  <StatusIndicator status={p.status} />
                </div>
                <p className="text-xs text-[#A1A1AA] line-clamp-2">
                  {p.description || 'No description provided.'}
                </p>
              </div>
              <div
                onClick={() => navigate(`/projects/${p.id}`)}
                className="flex items-center justify-between text-[11px] text-[#71717A] pt-2 border-t border-[#2B2B2B]"
              >
                <span>{p.brand_name || 'Unassigned brand'}</span>
                <span className="tabular-nums">{formatDateShort(p.updated_at)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
