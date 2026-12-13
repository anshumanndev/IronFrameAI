import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clapperboard,
  AlertCircle,
  Download,
} from 'lucide-react';
import { ASPECT_RATIOS, type AspectRatio } from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FileUploader,
  IconButton,
  Input,
  LoadingState,
  ProgressDisplay,
  ProviderStatusBadge,
  Select,
  Textarea,
  VideoPreview,
} from '../components/ui/primitives';

interface SceneRow {
  id: string;
  sort_order: number;
  title: string;
  visual_description: string;
  narration_text: string;
  duration_sec: number;
  transition: 'NONE' | 'CUT' | 'FADE' | 'DISSOLVE';
  background_sound: string;
  asset_id: string | null;
  asset_name: string | null;
  asset_mime: string | null;
  status: string;
}

export const AIVideoStudioPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedProjectId = searchParams.get('projectId') || '';

  const { data: projectsData, isLoading } = useQuery({
    queryKey: ['projects-aistudio', activeWorkspace?.id],
    queryFn: () => apiFetch<{ projects: Array<{ id: string; title: string }> }>('/projects'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: detailData } = useQuery({
    queryKey: ['project-detail', selectedProjectId],
    queryFn: () =>
      apiFetch<{
        project: { id: string; title: string; aspect_ratio: AspectRatio };
        scenes: SceneRow[];
        jobs: Array<{
          id: string;
          job_type: string;
          status: string;
          progress: number;
          error_message: string | null;
          output_asset_id: string | null;
        }>;
      }>(`/projects/${selectedProjectId}`),
    enabled: Boolean(selectedProjectId),
    refetchInterval: 3000,
  });

  const { data: assetsData } = useQuery({
    queryKey: ['assets-aistudio', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        assets: Array<{ id: string; name: string; mime_type: string; asset_type: string }>;
      }>('/assets'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: providersData } = useQuery({
    queryKey: ['providers', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        providers: Array<{
          key: string;
          category: string;
          displayName: string;
          state: 'CONNECTED' | 'WAITING_FOR_CONFIG' | 'UNAVAILABLE' | 'QUOTA_LIMITED';
          notes: string;
        }>;
      }>('/providers'),
    enabled: Boolean(activeWorkspace),
  });

  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [voiceoverAssetId, setVoiceoverAssetId] = useState('');
  const [musicAssetId, setMusicAssetId] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [fitMode, setFitMode] = useState<'CROP' | 'BLUR_PAD' | 'BLACK_PAD'>('CROP');
  const [subtitleSrt, setSubtitleSrt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [assembling, setAssembling] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && projectsData?.projects[0]) {
      setSearchParams({ projectId: projectsData.projects[0].id }, { replace: true });
    }
  }, [selectedProjectId, projectsData, setSearchParams]);

  const scenes = detailData?.scenes || [];
  useEffect(() => {
    if (scenes.length > 0 && !scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(scenes[0].id);
    }
  }, [scenes, selectedSceneId]);

  const activeScene = scenes.find((s) => s.id === selectedSceneId) || null;
  const visualAssets = (assetsData?.assets || []).filter(
    (a) => a.mime_type.startsWith('image/') || a.mime_type.startsWith('video/'),
  );
  const audioAssets = (assetsData?.assets || []).filter((a) =>
    a.mime_type.startsWith('audio/'),
  );
  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const handleAddScene = async () => {
    if (!selectedProjectId) return;
    try {
      const res = await apiFetch<{ scene: SceneRow }>(`/scenes/project/${selectedProjectId}`, {
        method: 'POST',
        body: JSON.stringify({
          title: `Scene ${scenes.length + 1}`,
          durationSec: 5,
        }),
      });
      qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
      setSelectedSceneId(res.scene.id);
    } catch (err) {
      pushToast('error', 'Failed to add scene', err instanceof ApiError ? err.message : '');
    }
  };

  const handleUpdateScene = async (sceneId: string, patch: Record<string, unknown>) => {
    try {
      await apiFetch(`/scenes/${sceneId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
      pushToast('success', 'Scene updated');
    } catch (err) {
      pushToast('error', 'Update failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleDeleteScene = async (sceneId: string) => {
    try {
      await apiFetch(`/scenes/${sceneId}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
      pushToast('info', 'Scene deleted');
    } catch (err) {
      pushToast('error', 'Delete failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleReorder = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= scenes.length) return;
    const ids = scenes.map((s) => s.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    await apiFetch(`/scenes/project/${selectedProjectId}/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ orderedSceneIds: ids }),
    });
    qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
  };

  const handleUploadSceneAsset = async (file: File) => {
    if (!activeScene) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('projectId', selectedProjectId);
      const res = await apiFetch<{ asset: { id: string } }>('/assets/upload', {
        method: 'POST',
        body: fd,
      });
      await handleUpdateScene(activeScene.id, { assetId: res.asset.id });
      qc.invalidateQueries({ queryKey: ['assets-aistudio'] });
    } catch (err) {
      pushToast('error', 'Upload failed', err instanceof ApiError ? err.message : '');
    } finally {
      setUploading(false);
    }
  };

  const handleAssemble = async () => {
    if (!selectedProjectId) return;
    setAssembling(true);
    try {
      await apiFetch('/jobs/assemble', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProjectId,
          aspectRatio,
          fitMode,
          voiceoverAssetId: voiceoverAssetId || null,
          musicAssetId: musicAssetId || null,
          subtitleSrt:
            subtitleSrt ||
            scenes.map((s) => s.narration_text || s.title).filter(Boolean).join('\n'),
          burnSubtitles: true,
        }),
      });
      qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
      pushToast('success', 'Assembly job queued', 'FFmpeg worker is combining all scenes.');
    } catch (err) {
      pushToast('error', 'Assembly blocked', err instanceof ApiError ? err.message : '');
    } finally {
      setAssembling(false);
    }
  };

  if (isLoading) return <LoadingState label="Loading AI Video Studio..." />;

  const projects = projectsData?.projects || [];
  if (projects.length === 0) {
    return (
      <EmptyState
        title="No Projects Found"
        description="Create a project first to build a scene-by-scene storyboard and assemble your video."
      />
    );
  }

  const mediaProviders = (providersData?.providers || []).filter((p) =>
    ['SPEECH', 'IMAGE', 'VIDEO'].includes(p.category),
  );
  const latestExportJob = (detailData?.jobs || []).find(
    (j) => j.job_type === 'ASSEMBLE_SCENES' && j.status === 'SUCCEEDED' && j.output_asset_id,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">AI Video Studio</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Scene-by-scene storyboard, per-scene visual replacement, audio mixing & FFmpeg assembly
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Select
            value={selectedProjectId}
            onChange={(e) => setSearchParams({ projectId: e.target.value })}
            className="w-64"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          {canEdit && (
            <Button variant="secondary" onClick={handleAddScene}>
              <Plus className="w-4 h-4" />
              Add Scene
            </Button>
          )}
        </div>
      </div>

      {/* Modular AI Provider Status Strip */}
      <Card padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
          <AlertCircle className="w-4 h-4 text-[#D99A28]" />
          <span>
            Modular Provider Status (manual uploads always work when external AI providers are
            unconfigured):
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {mediaProviders.map((mp) => (
            <div key={mp.key} className="flex items-center gap-1.5 text-xs">
              <span className="text-[#A1A1AA]">{mp.category}:</span>
              <ProviderStatusBadge state={mp.state} />
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Storyboard Scene Cards */}
        <div className="xl:col-span-4 space-y-2.5">
          {scenes.length === 0 ? (
            <EmptyState
              title="No Scenes Yet"
              description="Add scenes to build your storyboard sequence."
              action={
                canEdit ? (
                  <Button variant="primary" onClick={handleAddScene}>
                    <Plus className="w-4 h-4" /> Add First Scene
                  </Button>
                ) : undefined
              }
            />
          ) : (
            scenes.map((sc, idx) => {
              const selected = sc.id === activeScene?.id;
              return (
                <div
                  key={sc.id}
                  onClick={() => setSelectedSceneId(sc.id)}
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#181818] border-[#E03131]'
                      : 'bg-[#111111] border-[#2B2B2B] hover:border-[#3f3f46]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#F5F5F5] truncate">
                      {idx + 1}. {sc.title}
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge tone={sc.asset_id ? 'green' : 'amber'}>
                        {sc.asset_id ? 'Ready' : 'Needs media'}
                      </Badge>
                      {canEdit && (
                        <>
                          <IconButton
                            label="Move up"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReorder(idx, -1);
                            }}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </IconButton>
                          <IconButton
                            label="Move down"
                            disabled={idx === scenes.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReorder(idx, 1);
                            }}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </IconButton>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] line-clamp-2 mt-1">
                    {sc.narration_text || sc.visual_description || 'No narration or visual prompt yet.'}
                  </p>
                  <div className="flex items-center justify-between mt-2 text-[11px] text-[#71717A] tabular-nums">
                    <span>{sc.duration_sec}s · {sc.transition}</span>
                    <span>{sc.asset_name || 'No asset attached'}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Center: Selected Scene Editor & Preview */}
        <div className="xl:col-span-5 space-y-4">
          {activeScene ? (
            <SceneEditorCard
              key={activeScene.id}
              scene={activeScene}
              visualAssets={visualAssets}
              canEdit={canEdit}
              uploading={uploading}
              onSave={(patch) => handleUpdateScene(activeScene.id, patch)}
              onDelete={() => handleDeleteScene(activeScene.id)}
              onUploadAsset={handleUploadSceneAsset}
            />
          ) : (
            <Card padding="lg">
              <p className="text-xs text-[#71717A]">Select a scene to edit its visuals and narration.</p>
            </Card>
          )}
        </div>

        {/* Right: Hybrid Assembly & Output */}
        <div className="xl:col-span-3 space-y-4">
          <Card padding="md" className="space-y-3.5">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Hybrid Video Assembly</h2>
            <Select
              label="Output Aspect Ratio"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
            >
              {ASPECT_RATIOS.map((ar) => (
                <option key={ar} value={ar}>
                  {ar}
                </option>
              ))}
            </Select>
            <Select
              label="Scene Scaling Mode"
              value={fitMode}
              onChange={(e) => setFitMode(e.target.value as 'CROP' | 'BLUR_PAD' | 'BLACK_PAD')}
            >
              <option value="CROP">Center Crop</option>
              <option value="BLUR_PAD">Blur Fill</option>
              <option value="BLACK_PAD">Black Pad</option>
            </Select>
            <Select
              label="Voiceover Audio (Optional)"
              value={voiceoverAssetId}
              onChange={(e) => setVoiceoverAssetId(e.target.value)}
            >
              <option value="">Use scene audio / none</option>
              {audioAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
            <Select
              label="Background Music (Optional)"
              value={musicAssetId}
              onChange={(e) => setMusicAssetId(e.target.value)}
            >
              <option value="">None</option>
              {audioAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
            <Textarea
              label="Burn-in Subtitles (SRT or lines)"
              value={subtitleSrt}
              onChange={(e) => setSubtitleSrt(e.target.value)}
              rows={3}
              placeholder="Leave blank to auto-use scene narration lines, or paste SRT..."
            />

            {canEdit && (
              <Button
                variant="primary"
                className="w-full"
                loading={assembling}
                disabled={scenes.length === 0}
                onClick={handleAssemble}
              >
                <Clapperboard className="w-4 h-4" />
                Assemble & Export MP4
              </Button>
            )}
          </Card>

          {(detailData?.jobs || []).slice(0, 3).map((j) => (
            <Card key={j.id} padding="sm" className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F5F5F5]">{j.job_type}</span>
                {j.status === 'SUCCEEDED' && j.output_asset_id && (
                  <a
                    href={`/api/v1/assets/${j.output_asset_id}/download`}
                    className="text-[#22A06B] hover:underline inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" /> MP4
                  </a>
                )}
              </div>
              <ProgressDisplay
                status={j.status}
                progress={j.progress}
                errorMessage={j.error_message}
              />
            </Card>
          ))}

          {latestExportJob?.output_asset_id && (
            <Card padding="sm" className="space-y-2">
              <div className="text-xs font-medium text-[#F5F5F5]">Assembled Preview</div>
              <div className="aspect-[9/16] bg-black rounded-lg overflow-hidden">
                <VideoPreview assetId={latestExportJob.output_asset_id} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

const SceneEditorCard: React.FC<{
  scene: SceneRow;
  visualAssets: Array<{ id: string; name: string; mime_type: string }>;
  canEdit: boolean;
  uploading: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => Promise<void>;
  onUploadAsset: (file: File) => Promise<void>;
}> = ({ scene, visualAssets, canEdit, uploading, onSave, onDelete, onUploadAsset }) => {
  const [title, setTitle] = useState(scene.title);
  const [visualDescription, setVisualDescription] = useState(scene.visual_description);
  const [narrationText, setNarrationText] = useState(scene.narration_text);
  const [durationSec, setDurationSec] = useState(scene.duration_sec);
  const [transition, setTransition] = useState(scene.transition);
  const [backgroundSound, setBackgroundSound] = useState(scene.background_sound);
  const [assetId, setAssetId] = useState(scene.asset_id || '');
  const [saving, setSaving] = useState(false);

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#F5F5F5]">Edit Scene</h2>
        {canEdit && (
          <IconButton label="Delete scene" onClick={onDelete}>
            <Trash2 className="w-4 h-4 text-[#D64545]" />
          </IconButton>
        )}
      </div>

      {scene.asset_id && scene.asset_mime ? (
        <div className="h-52 rounded-lg overflow-hidden border border-[#2B2B2B] bg-black">
          <VideoPreview assetId={scene.asset_id} mimeType={scene.asset_mime} />
        </div>
      ) : (
        <div className="h-36 rounded-lg border border-dashed border-[#2B2B2B] bg-[#111111] flex items-center justify-center text-xs text-[#71717A]">
          No visual attached to this scene yet
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          label="Attach Existing Media"
          value={assetId}
          disabled={!canEdit}
          onChange={(e) => setAssetId(e.target.value)}
        >
          <option value="">No visual asset</option>
          {visualAssets.map((va) => (
            <option key={va.id} value={va.id}>
              {va.name}
            </option>
          ))}
        </Select>
        {canEdit && (
          <FileUploader
            accept="video/*,image/*"
            label="Or upload scene visual"
            hint="Image or video clip"
            uploading={uploading}
            onFileSelected={onUploadAsset}
          />
        )}
      </div>

      <Input
        label="Scene Title"
        value={title}
        disabled={!canEdit}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Duration (sec)"
          type="number"
          step="0.5"
          min={0.5}
          value={durationSec}
          disabled={!canEdit}
          onChange={(e) => setDurationSec(Number(e.target.value))}
        />
        <Select
          label="Transition"
          value={transition}
          disabled={!canEdit}
          onChange={(e) => setTransition(e.target.value as SceneRow['transition'])}
        >
          <option value="CUT">Cut</option>
          <option value="FADE">Fade</option>
          <option value="DISSOLVE">Dissolve</option>
          <option value="NONE">None</option>
        </Select>
      </div>
      <Textarea
        label="Visual Direction"
        value={visualDescription}
        disabled={!canEdit}
        onChange={(e) => setVisualDescription(e.target.value)}
        rows={2}
      />
      <Textarea
        label="Scene Narration Text"
        value={narrationText}
        disabled={!canEdit}
        onChange={(e) => setNarrationText(e.target.value)}
        rows={3}
      />
      <Input
        label="Background Sound / SFX Note"
        value={backgroundSound}
        disabled={!canEdit}
        onChange={(e) => setBackgroundSound(e.target.value)}
      />

      {canEdit && (
        <Button
          variant="primary"
          className="w-full"
          loading={saving}
          onClick={async () => {
            setSaving(true);
            await onSave({
              title,
              visualDescription,
              narrationText,
              durationSec,
              transition,
              backgroundSound,
              assetId: assetId || null,
            });
            setSaving(false);
          }}
        >
          Save Scene Changes
        </Button>
      )}
    </Card>
  );
};
