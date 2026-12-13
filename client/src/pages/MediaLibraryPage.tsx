import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid, List, Download, Trash2, Film, Image as ImageIcon, Music, FileText } from 'lucide-react';
import { ASSET_TYPES, type AssetType } from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatBytes, formatDateShort, formatDuration } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  FileUploader,
  IconButton,
  Input,
  LoadingState,
  Select,
  VideoPreview,
} from '../components/ui/primitives';

interface AssetRecord {
  id: string;
  name: string;
  original_filename: string;
  asset_type: AssetType;
  mime_type: string;
  file_size_bytes: number;
  duration_sec: number | null;
  width: number | null;
  height: number | null;
  folder: string;
  tags: string[];
  rights_note: string;
  owner_name: string;
  brand_name: string | null;
  thumbnail_key: string | null;
  created_at: string;
  linked_projects: Array<{ projectId: string; title: string; role: string }>;
}

export const MediaLibraryPage: React.FC = () => {
  const { activeWorkspace, brands, activeBrandId } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [folder, setFolder] = useState('General');
  const [tagsInput, setTagsInput] = useState('');
  const [rightsNote, setRightsNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<AssetRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AssetRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const { data, isLoading } = useQuery({
    queryKey: ['media-assets', activeWorkspace?.id, typeFilter, activeBrandId, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (activeBrandId) params.set('brandId', activeBrandId);
      if (search.trim()) params.set('search', search.trim());
      return apiFetch<{ assets: AssetRecord[] }>(`/assets?${params.toString()}`);
    },
    enabled: Boolean(activeWorkspace),
  });

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', folder || 'General');
      fd.append('tags', tagsInput);
      fd.append('rightsNote', rightsNote);
      if (activeBrandId) fd.append('brandId', activeBrandId);
      const res = await apiFetch<{ asset: AssetRecord }>('/assets/upload', {
        method: 'POST',
        body: fd,
      });
      qc.invalidateQueries({ queryKey: ['media-assets'] });
      setSelectedAsset(res.asset);
      pushToast('success', 'Asset uploaded', `${res.asset.name} stored in private library.`);
    } catch (err) {
      pushToast('error', 'Upload failed', err instanceof ApiError ? err.message : '');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/assets/${confirmDelete.id}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['media-assets'] });
      if (selectedAsset?.id === confirmDelete.id) setSelectedAsset(null);
      setConfirmDelete(null);
      pushToast('info', 'Asset deleted');
    } catch (err) {
      pushToast('error', 'Delete failed', err instanceof ApiError ? err.message : '');
    } finally {
      setDeleting(false);
    }
  };

  const assets = data?.assets || [];

  const AssetIcon = ({ mime }: { mime: string }) => {
    if (mime.startsWith('video/')) return <Film className="w-5 h-5 text-[#A1A1AA]" />;
    if (mime.startsWith('image/')) return <ImageIcon className="w-5 h-5 text-[#A1A1AA]" />;
    if (mime.startsWith('audio/')) return <Music className="w-5 h-5 text-[#A1A1AA]" />;
    return <FileText className="w-5 h-5 text-[#A1A1AA]" />;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Media Library</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Private, workspace-isolated media assets · Accessed strictly via authenticated routes
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconButton label="Grid view" onClick={() => setView('grid')}>
            <LayoutGrid className={`w-4 h-4 ${view === 'grid' ? 'text-[#E03131]' : ''}`} />
          </IconButton>
          <IconButton label="List view" onClick={() => setView('list')}>
            <List className={`w-4 h-4 ${view === 'list' ? 'text-[#E03131]' : ''}`} />
          </IconButton>
        </div>
      </div>

      {/* Upload Box */}
      {canEdit && (
        <Card padding="md" className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Folder / Collection"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              placeholder="e.g. Boxing Footage"
            />
            <Input
              label="Tags (comma separated)"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="boxing, sparring, slowmo"
            />
            <Input
              label="Rights / Licence Note"
              value={rightsNote}
              onChange={(e) => setRightsNote(e.target.value)}
              placeholder="Original gym recording / Licensed stock"
            />
          </div>
          <FileUploader uploading={uploading} onFileSelected={handleUpload} />
        </Card>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search assets by name or tag..."
          className="sm:w-72"
        />
        <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="sm:w-52">
          <option value="ALL">All Asset Types</option>
          {ASSET_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingState label="Loading private media assets..." />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className={selectedAsset ? 'xl:col-span-8' : 'xl:col-span-12'}>
            {assets.length === 0 ? (
              <EmptyState
                title="No Media Assets Yet"
                description="Upload authorised video footage, images, voiceovers, music, or subtitle files to reuse across your projects."
              />
            ) : view === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {assets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAsset(a)}
                    className={`text-left bg-[#181818] border rounded-xl overflow-hidden transition-colors cursor-pointer ${
                      selectedAsset?.id === a.id
                        ? 'border-[#E03131]'
                        : 'border-[#2B2B2B] hover:border-[#3f3f46]'
                    }`}
                  >
                    <div className="h-36 bg-[#111111] flex items-center justify-center overflow-hidden relative">
                      {a.thumbnail_key ? (
                        <img
                          src={`/api/v1/assets/${a.id}/thumbnail`}
                          alt={a.name}
                          className="w-full h-full object-cover"
                        />
                      ) : a.mime_type.startsWith('image/') ? (
                        <img
                          src={`/api/v1/assets/${a.id}/stream`}
                          alt={a.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <AssetIcon mime={a.mime_type} />
                      )}
                      {a.duration_sec !== null && (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] text-white tabular-nums">
                          {formatDuration(a.duration_sec)}
                        </span>
                      )}
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="text-[13px] font-medium text-[#F5F5F5] truncate">{a.name}</div>
                      <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                        <span>{a.asset_type}</span>
                        <span className="tabular-nums">{formatBytes(a.file_size_bytes)}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <Card padding="none" className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#2B2B2B] text-[#A1A1AA] bg-[#111111]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Name</th>
                      <th className="px-4 py-2.5 font-medium">Type</th>
                      <th className="px-4 py-2.5 font-medium">Size</th>
                      <th className="px-4 py-2.5 font-medium">Duration</th>
                      <th className="px-4 py-2.5 font-medium">Uploaded By</th>
                      <th className="px-4 py-2.5 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B2B2B]">
                    {assets.map((a) => (
                      <tr
                        key={a.id}
                        onClick={() => setSelectedAsset(a)}
                        className="hover:bg-[#222222]/50 cursor-pointer"
                      >
                        <td className="px-4 py-2.5 font-medium text-[#F5F5F5]">{a.name}</td>
                        <td className="px-4 py-2.5 text-[#A1A1AA]">{a.asset_type}</td>
                        <td className="px-4 py-2.5 text-[#A1A1AA] tabular-nums">
                          {formatBytes(a.file_size_bytes)}
                        </td>
                        <td className="px-4 py-2.5 text-[#A1A1AA] tabular-nums">
                          {formatDuration(a.duration_sec)}
                        </td>
                        <td className="px-4 py-2.5 text-[#A1A1AA]">{a.owner_name}</td>
                        <td className="px-4 py-2.5 text-[#71717A]">
                          {formatDateShort(a.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>

          {/* Side Detail Panel */}
          {selectedAsset && (
            <Card padding="md" className="xl:col-span-4 space-y-4 h-fit">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#F5F5F5] truncate">
                    {selectedAsset.name}
                  </h2>
                  <p className="text-[11px] text-[#71717A] truncate">
                    {selectedAsset.original_filename}
                  </p>
                </div>
                <Badge tone="neutral">{selectedAsset.asset_type}</Badge>
              </div>

              {(selectedAsset.mime_type.startsWith('video/') ||
                selectedAsset.mime_type.startsWith('image/') ||
                selectedAsset.mime_type.startsWith('audio/')) && (
                <div className="max-h-64 rounded-lg overflow-hidden border border-[#2B2B2B] bg-black">
                  <VideoPreview assetId={selectedAsset.id} mimeType={selectedAsset.mime_type} />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#111111] rounded-lg p-2.5">
                  <div className="text-[#71717A]">Size</div>
                  <div className="text-[#F5F5F5] tabular-nums mt-0.5">
                    {formatBytes(selectedAsset.file_size_bytes)}
                  </div>
                </div>
                <div className="bg-[#111111] rounded-lg p-2.5">
                  <div className="text-[#71717A]">Dimensions / Dur</div>
                  <div className="text-[#F5F5F5] tabular-nums mt-0.5">
                    {selectedAsset.width && selectedAsset.height
                      ? `${selectedAsset.width}×${selectedAsset.height}`
                      : '—'}{' '}
                    · {formatDuration(selectedAsset.duration_sec)}
                  </div>
                </div>
              </div>

              {selectedAsset.rights_note && (
                <div className="text-xs text-[#A1A1AA] bg-[#111111] border border-[#2B2B2B] rounded-lg p-2.5">
                  Rights: {selectedAsset.rights_note}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <a
                  href={`/api/v1/assets/${selectedAsset.id}/download`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#222222] hover:bg-[#2B2B2B] border border-[#2B2B2B] text-xs font-medium text-[#F5F5F5]"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                {canEdit && (
                  <Button variant="danger" onClick={() => setConfirmDelete(selectedAsset)}>
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Media Asset"
        message={`Permanently delete "${confirmDelete?.name}" from private storage? This cannot be undone.`}
        confirmLabel="Delete Asset"
      />
    </div>
  );
};
