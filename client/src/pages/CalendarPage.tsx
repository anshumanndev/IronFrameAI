import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import {
  CALENDAR_STATUSES,
  PLATFORM_LABELS,
  TARGET_PLATFORMS,
  type CalendarStatus,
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
  EmptyState,
  IconButton,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '../components/ui/primitives';

interface CalendarEntry {
  id: string;
  title: string;
  platform: TargetPlatform;
  planned_date: string;
  status: CalendarStatus;
  brand_name: string | null;
  project_title: string | null;
  assigned_to_name: string | null;
  caption: string;
  hashtags: string;
}

export const CalendarPage: React.FC = () => {
  const { activeWorkspace, brands, activeBrandId } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [view, setView] = useState<'month' | 'week' | 'list'>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<TargetPlatform>('INSTAGRAM_REELS');
  const [plannedDate, setPlannedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [brandId, setBrandId] = useState(activeBrandId || '');
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState<CalendarStatus>('PLANNED');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: ['calendar', activeWorkspace?.id, activeBrandId],
    queryFn: () =>
      apiFetch<{ entries: CalendarEntry[] }>(
        `/calendar${activeBrandId ? `?brandId=${activeBrandId}` : ''}`,
      ),
    enabled: Boolean(activeWorkspace),
  });

  const { data: projectsData } = useQuery({
    queryKey: ['projects-cal', activeWorkspace?.id],
    queryFn: () => apiFetch<{ projects: Array<{ id: string; title: string }> }>('/projects'),
    enabled: Boolean(activeWorkspace),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/calendar', {
        method: 'POST',
        body: JSON.stringify({
          title,
          platform,
          plannedDate,
          brandId: brandId || null,
          projectId: projectId || null,
          status,
          caption,
          hashtags,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setCaption('');
      setHashtags('');
      qc.invalidateQueries({ queryKey: ['calendar'] });
      pushToast('success', 'Scheduled on calendar');
    } catch (err) {
      pushToast('error', 'Schedule failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, next: CalendarStatus) => {
    await apiFetch(`/calendar/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    qc.invalidateQueries({ queryKey: ['calendar'] });
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/calendar/${id}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['calendar'] });
    pushToast('info', 'Entry removed');
  };

  const entries = data?.entries || [];

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string; dayNum: number } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const base = new Date(cursorDate);
    const start = new Date(base);
    start.setDate(base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return {
        dateStr: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      };
    });
  }, [cursorDate]);

  const entryByDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const e of entries) {
      const key = String(e.planned_date).slice(0, 10);
      const list = map.get(key) || [];
      list.push(e);
      map.set(key, list);
    }
    return map;
  }, [entries]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
            Content Calendar
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Plan publication dates, captions, and hashtags across brands and channels
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#111111] border border-[#2B2B2B] p-0.5">
            {(['month', 'week', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  view === v ? 'bg-[#222222] text-[#F5F5F5]' : 'text-[#A1A1AA]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          {canEdit && (
            <Button variant="primary" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Schedule Entry
            </Button>
          )}
        </div>
      </div>

      {view !== 'list' && (
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold text-[#F5F5F5]">
            {cursorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton
              label="Previous"
              onClick={() => {
                const d = new Date(cursorDate);
                d.setMonth(d.getMonth() - (view === 'month' ? 1 : 0));
                if (view === 'week') d.setDate(d.getDate() - 7);
                setCursorDate(d);
              }}
            >
              <ChevronLeft className="w-4 h-4" />
            </IconButton>
            <Button variant="secondary" size="sm" onClick={() => setCursorDate(new Date())}>
              Today
            </Button>
            <IconButton
              label="Next"
              onClick={() => {
                const d = new Date(cursorDate);
                d.setMonth(d.getMonth() + (view === 'month' ? 1 : 0));
                if (view === 'week') d.setDate(d.getDate() + 7);
                setCursorDate(d);
              }}
            >
              <ChevronRight className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingState label="Loading calendar..." />
      ) : view === 'month' ? (
        <Card padding="none" className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#2B2B2B] bg-[#111111] text-[11px] font-medium text-[#A1A1AA]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="px-2.5 py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#2B2B2B]">
            {monthDays.map((cell, idx) => (
              <div key={idx} className="min-h-[108px] p-2 bg-[#181818]/40">
                {cell && (
                  <>
                    <div className="text-[11px] text-[#71717A] tabular-nums mb-1">
                      {cell.dayNum}
                    </div>
                    <div className="space-y-1">
                      {(entryByDate.get(cell.dateStr) || []).map((ev) => (
                        <div
                          key={ev.id}
                          className="px-2 py-1 rounded bg-[#222222] border-l-2 border-[#E03131] text-[11px] truncate text-[#F5F5F5]"
                          title={`${ev.title} (${ev.status})`}
                        >
                          {ev.title}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </Card>
      ) : view === 'week' ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((wd) => (
            <Card key={wd.dateStr} padding="sm" className="min-h-[180px] space-y-2">
              <div className="text-xs font-semibold text-[#A1A1AA] border-b border-[#2B2B2B] pb-1.5">
                {wd.label}
              </div>
              {(entryByDate.get(wd.dateStr) || []).map((ev) => (
                <div
                  key={ev.id}
                  className="p-2 rounded bg-[#111111] border border-[#2B2B2B] text-xs space-y-1"
                >
                  <div className="font-medium text-[#F5F5F5]">{ev.title}</div>
                  <div className="text-[10px] text-[#71717A]">{PLATFORM_LABELS[ev.platform]}</div>
                </div>
              ))}
            </Card>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          title="No Planned Publications"
          description="Schedule planned short-form publications with captions, hashtags, and target dates."
        />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#2B2B2B] bg-[#111111] text-[#A1A1AA]">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Platform</th>
                <th className="px-4 py-3 font-medium">Brand</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {canEdit && <th className="px-4 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B2B2B]">
              {entries.map((e) => (
                <tr key={e.id} className="hover:bg-[#222222]/40">
                  <td className="px-4 py-3 text-[#A1A1AA] tabular-nums">
                    {formatDateShort(e.planned_date)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#F5F5F5]">{e.title}</div>
                    {e.hashtags && <div className="text-[11px] text-[#71717A]">{e.hashtags}</div>}
                  </td>
                  <td className="px-4 py-3 text-[#A1A1AA]">{PLATFORM_LABELS[e.platform]}</td>
                  <td className="px-4 py-3 text-[#A1A1AA]">{e.brand_name || '—'}</td>
                  <td className="px-4 py-3">
                    {canEdit ? (
                      <Select
                        value={e.status}
                        onChange={(ev) =>
                          handleStatusChange(e.id, ev.target.value as CalendarStatus)
                        }
                        className="h-7 text-xs w-36"
                      >
                        {CALENDAR_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone="neutral">{e.status}</Badge>
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <IconButton label="Delete entry" onClick={() => handleDelete(e.id)}>
                        <Trash2 className="w-3.5 h-3.5 text-[#71717A] hover:text-[#D64545]" />
                      </IconButton>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} title="Schedule Publication">
        <form onSubmit={handleCreate} className="space-y-3.5">
          <Input
            label="Video Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Planned Date"
              type="date"
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
              required
            />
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
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Brand" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
              <option value="">All / Unassigned</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
            <Select
              label="Linked Project (Optional)"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">None</option>
              {(projectsData?.projects || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </div>
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as CalendarStatus)}
          >
            {CALENDAR_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Textarea
            label="Caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
          />
          <Input
            label="Hashtags"
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            placeholder="#boxing #shorts"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Save Entry
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
