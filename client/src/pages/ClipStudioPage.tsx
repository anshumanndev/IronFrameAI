import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Scissors, Download, RotateCcw, Clock } from 'lucide-react';
import { ASPECT_RATIOS, type AspectRatio } from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDuration } from '../lib/api';
import {
  Button,
  Card,
  EmptyState,
  FileUploader,
  Input,
  LoadingState,
  ProgressDisplay,
  Select,
  Textarea,
  VideoPreview,
} from '../components/ui/primitives';

interface MediaAssetRow {
  id: string;
  name: string;
  asset_type: string;
  mime_type: string;
  duration_sec: number | null;
  width: number | null;
  height: number | null;
}

interface JobRow {
  id: string;
  job_type: string;
  status: string;
  progress: number;
  error_message: string | null;
  output_asset_id: string | null;
  created_at: string;
}

export const ClipStudioPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedProjectId = searchParams.get('projectId') || '';

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const { data: projectsData, isLoading: loadingProjects } = useQuery({
    queryKey: ['projects-clip', activeWorkspace?.id],
    queryFn: () => apiFetch<{ projects: Array<{ id: string; title: string }> }>('/projects'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: assetsData } = useQuery({
    queryKey: ['assets-clip', activeWorkspace?.id],
    queryFn: () => apiFetch<{ assets: MediaAssetRow[] }>('/assets'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: jobsData } = useQuery({
    queryKey: ['jobs-clip', activeWorkspace?.id, selectedProjectId],
    queryFn: () =>
      apiFetch<{ jobs: JobRow[] }>(
        `/jobs${selectedProjectId ? `?projectId=${selectedProjectId}` : ''}`,
      ),
    enabled: Boolean(activeWorkspace && selectedProjectId),
    refetchInterval: 2000,
  });

  const [sourceAssetId, setSourceAssetId] = useState('');
  const [audioAssetId, setAudioAssetId] = useState('');
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(15);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [fitMode, setFitMode] = useState<'CROP' | 'BLUR_PAD' | 'BLACK_PAD'>('CROP');
  const [subtitleText, setSubtitleText] = useState('');
  const [audioVolume, setAudioVolume] = useState(0.35);
  const [muteSourceAudio, setMuteSourceAudio] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!selectedProjectId && projectsData?.projects[0]) {
      setSearchParams({ projectId: projectsData.projects[0].id }, { replace: true });
    }
  }, [selectedProjectId, projectsData, setSearchParams]);

  const videoAssets = (assetsData?.assets || []).filter((a) =>
    a.mime_type.startsWith('video/'),
  );
  const audioAssets = (assetsData?.assets || []).filter((a) =>
    a.mime_type.startsWith('audio/'),
  );
  const selectedSource = videoAssets.find((a) => a.id === sourceAssetId);

  useEffect(() => {
    if (!sourceAssetId && videoAssets[0]) {
      setSourceAssetId(videoAssets[0].id);
      if (videoAssets[0].duration_sec) {
        setEndSec(Math.min(15, Math.max(1, Math.floor(videoAssets[0].duration_sec))));
      }
    }
  }, [videoAssets, sourceAssetId]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (selectedProjectId) fd.append('projectId', selectedProjectId);
      const res = await apiFetch<{ asset: MediaAssetRow }>('/assets/upload', {
        method: 'POST',
        body: fd,
      });
      qc.invalidateQueries({ queryKey: ['assets-clip'] });
      if (res.asset.mime_type.startsWith('video/')) {
        setSourceAssetId(res.asset.id);
        if (res.asset.duration_sec) {
          setStartSec(0);
          setEndSec(Math.min(30, Math.max(1, Math.floor(res.asset.duration_sec))));
        }
      }
      pushToast('success', 'Media uploaded', `${res.asset.name} ready for clipping.`);
    } catch (err) {
      pushToast('error', 'Upload failed', err instanceof ApiError ? err.message : '');
    } finally {
      setUploading(false);
    }
  };

  const sourceDur = selectedSource?.duration_sec ?? null;
  const clipDur = endSec - startSec;
  const invalidTiming =
    startSec < 0 ||
    endSec <= startSec ||
    (sourceDur !== null && endSec > sourceDur + 0.5);

  const handleExportClip = async () => {
    if (!selectedProjectId || !sourceAssetId || invalidTiming) return;
    setSubmitting(true);
    try {
      await apiFetch('/jobs/clip', {
        method: 'POST',
        body: JSON.stringify({
          projectId: selectedProjectId,
          sourceAssetId,
          startSec,
          endSec,
          aspectRatio,
          fitMode,
          subtitleText,
          audioAssetId: audioAssetId || null,
          audioVolume,
          muteSourceAudio,
        }),
      });
      qc.invalidateQueries({ queryKey: ['jobs-clip'] });
      pushToast('success', 'FFmpeg job queued', 'Worker is rendering your clip.');
    } catch (err) {
      pushToast('error', 'Could not queue clip job', err instanceof ApiError ? err.message : '');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (jobId: string) => {
    try {
      await apiFetch(`/jobs/${jobId}/retry`, { method: 'POST' });
      qc.invalidateQueries({ queryKey: ['jobs-clip'] });
      pushToast('info', 'Job re-queued');
    } catch (err) {
      pushToast('error', 'Retry failed', err instanceof ApiError ? err.message : '');
    }
  };

  if (loadingProjects) return <LoadingState label="Loading Clip Studio..." />;

  const projects = projectsData?.projects || [];
  if (projects.length === 0) {
    return (
      <EmptyState
        title="No Projects Available"
        description="Create a project first so your exported clips and FFmpeg jobs are tracked under a project."
      />
    );
  }

  const canEdit = activeWorkspace?.role !== 'REVIEWER';
  const latestSucceeded = (jobsData?.jobs || []).find(
    (j) => j.status === 'SUCCEEDED' && j.output_asset_id,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Clip Studio</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Trim authorised footage, reframe to 9:16 vertical, add subtitles/audio, and export MP4
          </p>
        </div>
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
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left/Center: Source Selector, Video Preview, Timeline Controls */}
        <div className="xl:col-span-7 space-y-4">
          <Card padding="md" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <Select
                label="Authorised Source Footage"
                value={sourceAssetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSourceAssetId(id);
                  const found = videoAssets.find((v) => v.id === id);
                  if (found?.duration_sec) {
                    setStartSec(0);
                    setEndSec(Math.min(30, Math.max(1, Math.floor(found.duration_sec))));
                  }
                }}
              >
                <option value="">Select uploaded video...</option>
                {videoAssets.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({formatDuration(v.duration_sec)})
                  </option>
                ))}
              </Select>
              {canEdit && (
                <FileUploader
                  accept="video/*"
                  label="Upload source video"
                  hint="MP4, MOV, WebM (owned/authorised footage only)"
                  uploading={uploading}
                  onFileSelected={handleUpload}
                />
              )}
            </div>

            {selectedSource ? (
              <>
                <div className="aspect-video bg-black rounded-lg overflow-hidden border border-[#2B2B2B]">
                  <video
                    ref={videoRef}
                    key={selectedSource.id}
                    src={`/api/v1/assets/${selectedSource.id}/stream`}
                    controls
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>

                {/* Timestamp Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <Input
                      label="Start Time (sec)"
                      type="number"
                      step="0.5"
                      min={0}
                      value={startSec}
                      onChange={(e) => setStartSec(Number(e.target.value))}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          setStartSec(Number(videoRef.current.currentTime.toFixed(1)));
                        }
                      }}
                      className="mt-1 text-[11px] text-[#E03131] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" /> Set from playhead
                    </button>
                  </div>
                  <div>
                    <Input
                      label="End Time (sec)"
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={endSec}
                      onChange={(e) => setEndSec(Number(e.target.value))}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          setEndSec(Number(videoRef.current.currentTime.toFixed(1)));
                        }
                      }}
                      className="mt-1 text-[11px] text-[#E03131] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Clock className="w-3 h-3" /> Set from playhead
                    </button>
                  </div>
                  <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-2.5 flex flex-col justify-center">
                    <span className="text-[11px] text-[#71717A]">Source Duration</span>
                    <span className="text-sm font-semibold text-[#F5F5F5] tabular-nums">
                      {formatDuration(sourceDur)}
                    </span>
                  </div>
                  <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-2.5 flex flex-col justify-center">
                    <span className="text-[11px] text-[#71717A]">Selected Clip</span>
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        invalidTiming ? 'text-[#D64545]' : 'text-[#22A06B]'
                      }`}
                    >
                      {clipDur > 0 ? `${clipDur.toFixed(1)}s` : 'Invalid'}
                    </span>
                  </div>
                </div>

                {invalidTiming && (
                  <p className="text-xs text-[#D64545]">
                    Invalid timestamps: End time must be greater than Start time and within the
                    source video duration ({sourceDur ?? '?'}s).
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title="No Source Footage Selected"
                description="Upload an MP4/MOV/WebM video you own or are authorised to process to start clipping."
              />
            )}
          </Card>

          {/* Latest Rendered Export Preview */}
          {latestSucceeded?.output_asset_id && (
            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#F5F5F5]">Latest Rendered Export</h2>
                <a
                  href={`/api/v1/assets/${latestSucceeded.output_asset_id}/download`}
                  className="inline-flex items-center gap-1.5 text-xs text-[#E03131] hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP4
                </a>
              </div>
              <div className="max-h-[420px] aspect-[9/16] mx-auto bg-black rounded-lg overflow-hidden border border-[#2B2B2B]">
                <VideoPreview assetId={latestSucceeded.output_asset_id} />
              </div>
            </Card>
          )}
        </div>

        {/* Right: Framing, Subtitles, Audio & Queue */}
        <div className="xl:col-span-5 space-y-4">
          <Card padding="md" className="space-y-4">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">Export & Reframing Settings</h2>
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Output Aspect Ratio"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              >
                {ASPECT_RATIOS.map((ar) => (
                  <option key={ar} value={ar}>
                    {ar === '9:16'
                      ? '9:16 (Reels / Shorts)'
                      : ar === '16:9'
                        ? '16:9 (Landscape)'
                        : '1:1 (Square)'}
                  </option>
                ))}
              </Select>
              <Select
                label="Reframe Mode"
                value={fitMode}
                onChange={(e) => setFitMode(e.target.value as 'CROP' | 'BLUR_PAD' | 'BLACK_PAD')}
              >
                <option value="CROP">Center Crop (Fill)</option>
                <option value="BLUR_PAD">Blur Fill Background</option>
                <option value="BLACK_PAD">Letterbox / Black Pad</option>
              </Select>
            </div>

            <Textarea
              label="Subtitles (Plain lines or SRT timestamps)"
              value={subtitleText}
              onChange={(e) => setSubtitleText(e.target.value)}
              rows={4}
              placeholder={'Line 1: Wait for the counter hook...\nLine 2: Watch his lead foot pivot.'}
              hint="Plain lines are automatically spaced across the clip duration, or paste full SRT cues."
            />

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Background Audio (Optional)"
                value={audioAssetId}
                onChange={(e) => setAudioAssetId(e.target.value)}
              >
                <option value="">None</option>
                {audioAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Audio Mix Volume (0 - 2)"
                type="number"
                step="0.05"
                min={0}
                max={2}
                value={audioVolume}
                onChange={(e) => setAudioVolume(Number(e.target.value))}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
              <input
                type="checkbox"
                checked={muteSourceAudio}
                onChange={(e) => setMuteSourceAudio(e.target.checked)}
                className="accent-[#E03131]"
              />
              Mute original source audio track
            </label>

            {canEdit && (
              <Button
                variant="primary"
                className="w-full"
                loading={submitting}
                disabled={!selectedSource || invalidTiming}
                onClick={handleExportClip}
              >
                <Scissors className="w-4 h-4" />
                Render & Export Clip ({aspectRatio})
              </Button>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">FFmpeg Processing Queue</h2>
            {(jobsData?.jobs || []).length === 0 ? (
              <p className="text-xs text-[#71717A]">No jobs queued for this project yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {(jobsData?.jobs || []).map((j) => (
                  <div
                    key={j.id}
                    className="p-3 rounded-lg bg-[#111111] border border-[#2B2B2B] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F5F5F5]">{j.job_type}</span>
                      <div className="flex items-center gap-2">
                        {j.status === 'FAILED' && canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRetry(j.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#E03131] hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> Retry
                          </button>
                        )}
                        {j.status === 'SUCCEEDED' && j.output_asset_id && (
                          <a
                            href={`/api/v1/assets/${j.output_asset_id}/download`}
                            className="inline-flex items-center gap-1 text-[11px] text-[#22A06B] hover:underline"
                          >
                            <Download className="w-3 h-3" /> MP4
                          </a>
                        )}
                      </div>
                    </div>
                    <ProgressDisplay
                      status={j.status}
                      progress={j.progress}
                      errorMessage={j.error_message}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
