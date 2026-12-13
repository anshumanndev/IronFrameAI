import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, Scissors, Sparkles, Check, ArrowRight, ArrowLeft } from 'lucide-react';
import {
  ASPECT_RATIOS,
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  LANGUAGES,
  LANGUAGE_LABELS,
  PLATFORM_LABELS,
  SCRIPT_STYLES,
  TARGET_PLATFORMS,
  type AspectRatio,
  type ContentCategory,
  type ContentLanguage,
  type ProductionMode,
  type ScriptStyle,
  type TargetPlatform,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  FileUploader,
  Input,
  Select,
  Textarea,
} from '../components/ui/primitives';

const STEPS = [
  'Mode & Details',
  'Concept or Source',
  'Script',
  'Scenes & Assets',
  'Audio & Output',
  'Launch Workspace',
];

export const CreateVideoPage: React.FC = () => {
  const { brands, activeBrandId, activeWorkspace } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<ProductionMode>('HYBRID');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [brandId, setBrandId] = useState(activeBrandId || brands[0]?.id || '');
  const [category, setCategory] = useState<ContentCategory>('BOXING_COMBAT');
  const [language, setLanguage] = useState<ContentLanguage>('ENGLISH');
  const [targetPlatform, setTargetPlatform] = useState<TargetPlatform>('INSTAGRAM_REELS');
  const [targetDurationSec, setTargetDurationSec] = useState(45);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');

  // Step 2 & 3
  const [style, setStyle] = useState<ScriptStyle>('CINEMATIC');
  const [hooks, setHooks] = useState<string[]>(['', '', '']);
  const [mainNarration, setMainNarration] = useState('');
  const [sceneTitles, setSceneTitles] = useState<string[]>([
    'Scene 1: Opening Hook',
    'Scene 2: Core Story / Breakdown',
    'Scene 3: Climax & Closing',
  ]);
  const [uploadedAssetId, setUploadedAssetId] = useState<string | null>(null);
  const [uploadedAssetName, setUploadedAssetName] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [creating, setCreating] = useState(false);

  if (activeWorkspace?.role === 'REVIEWER') {
    return (
      <Card padding="lg">
        <h1 className="text-lg font-semibold text-[#F5F5F5]">Create Video</h1>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Your role is Reviewer. Only Editors and Administrators can create new production projects.
        </p>
      </Card>
    );
  }

  const handleUploadSource = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (brandId) fd.append('brandId', brandId);
      const res = await apiFetch<{ asset: { id: string; name: string } }>('/assets/upload', {
        method: 'POST',
        body: fd,
      });
      setUploadedAssetId(res.asset.id);
      setUploadedAssetName(res.asset.name);
      pushToast('success', 'Source uploaded', `${res.asset.name} saved to Media Library.`);
    } catch (err) {
      pushToast('error', 'Upload failed', err instanceof ApiError ? err.message : 'Upload error');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerateDraft = async () => {
    if (!title.trim()) {
      pushToast('warning', 'Enter a title or topic first');
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await apiFetch<{
        generated: {
          hooks: string[];
          mainNarration: string;
          scenes: Array<{ title: string }>;
        };
      }>('/scripts/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic: `${title}. ${description}`.trim(),
          category,
          language,
          style,
          targetDurationSec,
        }),
      });
      setHooks([
        res.generated.hooks[0] || '',
        res.generated.hooks[1] || '',
        res.generated.hooks[2] || '',
      ]);
      setMainNarration(res.generated.mainNarration || '');
      if (res.generated.scenes.length > 0) {
        setSceneTitles(res.generated.scenes.map((s) => s.title));
      }
      pushToast('success', 'AI script draft generated', 'Review and edit before saving.');
    } catch (err) {
      pushToast(
        'warning',
        'AI provider unavailable',
        err instanceof ApiError
          ? err.message
          : 'Continue with manual script editing below.',
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleCreateProject = async (destination: 'detail' | 'clip' | 'ai-studio' | 'script') => {
    if (!title.trim()) {
      pushToast('error', 'Project title is required');
      setStep(0);
      return;
    }
    if (!Number.isInteger(targetDurationSec) || targetDurationSec < 5 || targetDurationSec > 600) {
      pushToast('error', 'Target duration must be between 5 and 600 seconds');
      setStep(0);
      return;
    }
    if (description.trim().length > 10000) {
      pushToast('error', 'Concept brief is too long', 'Keep it under 10,000 characters.');
      setStep(1);
      return;
    }
    setCreating(true);
    try {
      const { project } = await apiFetch<{ project: { id: string } }>('/projects', {
        method: 'POST',
        body: JSON.stringify({
          brandId: brandId || null,
          title: title.trim(),
          description: description.trim(),
          category,
          language,
          targetPlatform,
          targetDurationSec,
          productionMode: mode,
          aspectRatio,
        }),
      });

      if (uploadedAssetId) {
        await apiFetch(`/projects/${project.id}/assets`, {
          method: 'POST',
          body: JSON.stringify({ assetId: uploadedAssetId, usageRole: 'SOURCE' }),
        });
      }

      if (mainNarration.trim() || hooks.some((h) => h.trim())) {
        await apiFetch(`/scripts/project/${project.id}`, {
          method: 'POST',
          body: JSON.stringify({
            topic: title.trim(),
            style,
            language,
            targetDurationSec,
            hooks: hooks.filter((h) => h.trim()),
            mainNarration: mainNarration.trim(),
          }),
        });
      }

      if (mode !== 'CLIPPING' && sceneTitles.some((t) => t.trim())) {
        const cleanScenes = sceneTitles.filter((t) => t.trim());
        const perDur = Math.max(2, Math.round(targetDurationSec / Math.max(1, cleanScenes.length)));
        await apiFetch(`/scenes/project/${project.id}/batch`, {
          method: 'PUT',
          body: JSON.stringify({
            scenes: cleanScenes.map((st, idx) => ({
              title: st,
              durationSec: perDur,
              assetId: idx === 0 && uploadedAssetId ? uploadedAssetId : null,
            })),
          }),
        });
      }

      pushToast('success', 'Project created', 'Redirecting to your production workspace.');
      if (destination === 'clip') {
        navigate(`/clip-studio?projectId=${project.id}`);
      } else if (destination === 'ai-studio') {
        navigate(`/ai-video-studio?projectId=${project.id}`);
      } else if (destination === 'script') {
        navigate(`/script-studio?projectId=${project.id}`);
      } else {
        navigate(`/projects/${project.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.details?.[0];
        pushToast(
          'error',
          'Failed to create project',
          detail ? `${detail.path}: ${detail.message}` : err.message,
        );
      } else {
        pushToast('error', 'Failed to create project', 'An unexpected error occurred');
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">Create Video</h1>
        <p className="text-xs text-[#A1A1AA] mt-1">
          Choose a production mode and configure your short-form video project
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {STEPS.map((label, idx) => {
          const active = idx === step;
          const done = idx < step;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#E03131]/12 border-[#E03131] text-[#F5F5F5]'
                  : done
                    ? 'bg-[#181818] border-[#22A06B]/40 text-[#F5F5F5]'
                    : 'bg-[#111111] border-[#2B2B2B] text-[#71717A]'
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider flex items-center justify-between">
                <span>Step {idx + 1}</span>
                {done && <Check className="w-3 h-3 text-[#22A06B]" />}
              </div>
              <div className="text-xs font-medium truncate mt-0.5">{label}</div>
            </button>
          );
        })}
      </div>

      {/* Step Content */}
      <Card padding="lg" className="space-y-6">
        {step === 0 && (
          <>
            <div>
              <h2 className="text-sm font-semibold text-[#F5F5F5] mb-3">
                1. Select Production Mode
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {[
                  {
                    id: 'HYBRID' as ProductionMode,
                    title: 'Hybrid Production',
                    badge: 'Recommended',
                    icon: Layers,
                    desc: 'Combine uploaded footage, AI-assisted scripts, generated or uploaded scenes, voiceover, and FFmpeg assembly.',
                  },
                  {
                    id: 'CLIPPING' as ProductionMode,
                    title: 'Clipping Mode',
                    icon: Scissors,
                    desc: 'Extract vertical 9:16 Reels/Shorts from authorised long-form video with timestamps, crop/pad, and subtitles.',
                  },
                  {
                    id: 'AI_FACELESS' as ProductionMode,
                    title: 'AI Faceless Video',
                    icon: Sparkles,
                    desc: 'Build scene-by-scene storytelling from script, storyboard visuals, narration, and captions without camera footage.',
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  const selected = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#E03131]/10 border-[#E03131]'
                          : 'bg-[#111111] border-[#2B2B2B] hover:border-[#3f3f46]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <Icon className={`w-5 h-5 ${selected ? 'text-[#E03131]' : 'text-[#A1A1AA]'}`} />
                        {m.badge && <Badge tone="red">{m.badge}</Badge>}
                      </div>
                      <div className="text-sm font-semibold text-[#F5F5F5]">{m.title}</div>
                      <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Project Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Mike Tyson Peek-a-Boo Footwork Breakdown"
                required
              />
              <Select
                label="Brand / Channel"
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
              >
                <option value="">No specific brand</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Content Category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ContentCategory)}
              >
                {CONTENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
              <Select
                label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as ContentLanguage)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {LANGUAGE_LABELS[l]}
                  </option>
                ))}
              </Select>
              <Select
                label="Target Platform"
                value={targetPlatform}
                onChange={(e) => setTargetPlatform(e.target.value as TargetPlatform)}
              >
                {TARGET_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_LABELS[p]}
                  </option>
                ))}
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Target Duration (sec)"
                  type="number"
                  min={5}
                  max={600}
                  value={targetDurationSec}
                  onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                />
                <Select
                  label="Aspect Ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                >
                  {ASPECT_RATIOS.map((ar) => (
                    <option key={ar} value={ar}>
                      {ar}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">
              2. Concept Brief & Authorised Source Footage
            </h2>
            <Textarea
              label="Concept / Editing Instructions"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the angle, target emotion, key facts, or timestamps to focus on..."
              rows={4}
              maxLength={10000}
              hint={`${description.length.toLocaleString()} / 10,000 characters`}
            />
            <FileUploader
              label={
                uploadedAssetName
                  ? `Uploaded: ${uploadedAssetName} (click to replace)`
                  : 'Optional: Upload authorised source footage or visual asset now'
              }
              uploading={uploading}
              onFileSelected={handleUploadSource}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#F5F5F5]">3. Script & Hooks</h2>
                <p className="text-xs text-[#A1A1AA]">
                  Write manually or request AI assistance if a text provider is configured.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as ScriptStyle)}
                  className="w-40"
                >
                  {SCRIPT_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
                <Button variant="secondary" loading={generatingAi} onClick={handleGenerateDraft}>
                  <Sparkles className="w-3.5 h-3.5 text-[#E03131]" />
                  Generate Draft
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {hooks.map((h, i) => (
                <Input
                  key={i}
                  label={`Hook Option ${i + 1}`}
                  value={h}
                  onChange={(e) => {
                    const next = [...hooks];
                    next[i] = e.target.value;
                    setHooks(next);
                  }}
                  placeholder={`Opening hook ${i + 1}...`}
                />
              ))}
            </div>
            <Textarea
              label="Main Narration"
              value={mainNarration}
              onChange={(e) => setMainNarration(e.target.value)}
              rows={7}
              placeholder="Write or edit the spoken narration script..."
            />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#F5F5F5]">
                  4. Initial Scene Breakdown
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Define scenes for AI Video Studio / Hybrid Assembly (skipped if Clipping-only).
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSceneTitles((s) => [...s, `Scene ${s.length + 1}`])}
              >
                Add Scene
              </Button>
            </div>
            <div className="space-y-2.5">
              {sceneTitles.map((st, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-xs text-[#71717A] w-16 tabular-nums">
                    Scene {idx + 1}
                  </span>
                  <Input
                    value={st}
                    onChange={(e) => {
                      const next = [...sceneTitles];
                      next[idx] = e.target.value;
                      setSceneTitles(next);
                    }}
                    className="flex-1"
                  />
                  {sceneTitles.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSceneTitles((s) => s.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">5. Output & Summary</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
                <div className="text-[#71717A]">Mode</div>
                <div className="font-medium text-[#F5F5F5] mt-1">{mode}</div>
              </div>
              <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
                <div className="text-[#71717A]">Aspect Ratio</div>
                <div className="font-medium text-[#F5F5F5] mt-1">{aspectRatio}</div>
              </div>
              <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
                <div className="text-[#71717A]">Language</div>
                <div className="font-medium text-[#F5F5F5] mt-1">{LANGUAGE_LABELS[language]}</div>
              </div>
              <div className="bg-[#111111] border border-[#2B2B2B] rounded-lg p-3">
                <div className="text-[#71717A]">Target Duration</div>
                <div className="font-medium text-[#F5F5F5] mt-1 tabular-nums">
                  {targetDurationSec}s
                </div>
              </div>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Subtitles, voiceover/background audio mixing, and FFmpeg MP4 rendering happen in Clip
              Studio or AI Video Studio once the project is created.
            </p>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">
              6. Create Project & Open Studio
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Save this project to the workspace database and jump directly into the active tool.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                variant="primary"
                loading={creating}
                onClick={() =>
                  handleCreateProject(
                    mode === 'CLIPPING' ? 'clip' : mode === 'AI_FACELESS' ? 'ai-studio' : 'detail',
                  )
                }
              >
                Save & Open Recommended Studio
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                loading={creating}
                onClick={() => handleCreateProject('script')}
              >
                Save & Open AI Script Studio
              </Button>
              <Button
                variant="secondary"
                loading={creating}
                onClick={() => handleCreateProject('clip')}
              >
                Save & Open Clip Studio
              </Button>
              <Button
                variant="secondary"
                loading={creating}
                onClick={() => handleCreateProject('ai-studio')}
              >
                Save & Open AI Video Studio
              </Button>
            </div>
          </div>
        )}

        {/* Footer Step Controls */}
        <div className="flex items-center justify-between pt-4 border-t border-[#2B2B2B]">
          <Button
            variant="secondary"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Previous
          </Button>
          <div className="flex items-center gap-2">
            {step < STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>
                Next Step
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
};
