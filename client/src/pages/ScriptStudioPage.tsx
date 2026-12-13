import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Sparkles, RefreshCw, Plus } from 'lucide-react';
import {
  CONTENT_CATEGORIES,
  LANGUAGES,
  LANGUAGE_LABELS,
  SCRIPT_STYLES,
  type ContentCategory,
  type ContentLanguage,
  type ScriptStyle,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  ProviderStatusBadge,
  Select,
  Textarea,
} from '../components/ui/primitives';

export const ScriptStudioPage: React.FC = () => {
  const { activeWorkspace } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedProjectId = searchParams.get('projectId') || '';

  const { data: projectsData, isLoading: loadingProjects } = useQuery({
    queryKey: ['projects-list-mini', activeWorkspace?.id],
    queryFn: () => apiFetch<{ projects: Array<{ id: string; title: string; category: ContentCategory; language: ContentLanguage }> }>('/projects'),
    enabled: Boolean(activeWorkspace),
  });

  const { data: detailData, isLoading: loadingDetail } = useQuery({
    queryKey: ['project-detail', selectedProjectId],
    queryFn: () =>
      apiFetch<{
        project: { id: string; title: string; category: ContentCategory; language: ContentLanguage; target_duration_sec: number };
        currentScript: {
          version: number;
          topic: string;
          style: ScriptStyle;
          language: ContentLanguage;
          target_duration_sec: number;
          tone: string;
          audience: string;
          narration_speed: 'SLOW' | 'MEDIUM' | 'FAST';
          hooks: string[];
          intro_line: string;
          main_narration: string;
          visual_direction: string;
          sfx_notes: string;
          closing_statement: string;
          cta: string;
          suggested_title: string;
          caption: string;
          hashtags: string;
          ai_provider_used: string | null;
        } | null;
        scriptVersions: Array<{ id: string; version: number; created_at: string; created_by_name: string }>;
        scenes: Array<{ id: string; title: string; duration_sec: number }>;
      }>(`/projects/${selectedProjectId}`),
    enabled: Boolean(selectedProjectId),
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

  // Editable form state
  const [topic, setTopic] = useState('');
  const [style, setStyle] = useState<ScriptStyle>('CINEMATIC');
  const [language, setLanguage] = useState<ContentLanguage>('ENGLISH');
  const [durationSec, setDurationSec] = useState(45);
  const [tone, setTone] = useState('Authoritative & intense');
  const [audience, setAudience] = useState('Short-form combat & motivation viewers');
  const [speed, setSpeed] = useState<'SLOW' | 'MEDIUM' | 'FAST'>('MEDIUM');
  const [hooks, setHooks] = useState<string[]>(['', '', '']);
  const [introLine, setIntroLine] = useState('');
  const [mainNarration, setMainNarration] = useState('');
  const [visualDirection, setVisualDirection] = useState('');
  const [sfxNotes, setSfxNotes] = useState('');
  const [closingStatement, setClosingStatement] = useState('');
  const [cta, setCta] = useState('');
  const [suggestedTitle, setSuggestedTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [aiProviderUsed, setAiProviderUsed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Sync first project automatically
  useEffect(() => {
    if (!selectedProjectId && projectsData?.projects[0]) {
      setSearchParams({ projectId: projectsData.projects[0].id }, { replace: true });
    }
  }, [selectedProjectId, projectsData, setSearchParams]);

  // Populate editor from saved script
  useEffect(() => {
    if (!detailData) return;
    const s = detailData.currentScript;
    const p = detailData.project;
    if (s) {
      setTopic(s.topic || p.title);
      setStyle(s.style);
      setLanguage(s.language);
      setDurationSec(s.target_duration_sec);
      setTone(s.tone);
      setAudience(s.audience);
      setSpeed(s.narration_speed);
      const h = Array.isArray(s.hooks) ? s.hooks : [];
      setHooks([h[0] || '', h[1] || '', h[2] || '']);
      setIntroLine(s.intro_line || '');
      setMainNarration(s.main_narration || '');
      setVisualDirection(s.visual_direction || '');
      setSfxNotes(s.sfx_notes || '');
      setClosingStatement(s.closing_statement || '');
      setCta(s.cta || '');
      setSuggestedTitle(s.suggested_title || '');
      setCaption(s.caption || '');
      setHashtags(s.hashtags || '');
      setAiProviderUsed(s.ai_provider_used);
    } else {
      setTopic(p.title);
      setLanguage(p.language);
      setDurationSec(p.target_duration_sec);
      setHooks(['', '', '']);
      setIntroLine('');
      setMainNarration('');
      setVisualDirection('');
      setSfxNotes('');
      setClosingStatement('');
      setCta('');
      setSuggestedTitle('');
      setCaption('');
      setHashtags('');
      setAiProviderUsed(null);
    }
  }, [detailData]);

  const textProviders = (providersData?.providers || []).filter((p) => p.category === 'TEXT');
  const connectedTextProvider = textProviders.find((p) => p.state === 'CONNECTED');
  const canEdit = activeWorkspace?.role !== 'REVIEWER';

  const handleSave = async () => {
    if (!selectedProjectId) return;
    setSaving(true);
    try {
      await apiFetch(`/scripts/project/${selectedProjectId}`, {
        method: 'POST',
        body: JSON.stringify({
          topic,
          style,
          language,
          targetDurationSec: durationSec,
          tone,
          audience,
          narrationSpeed: speed,
          hooks: hooks.filter((h) => h.trim()),
          introLine,
          mainNarration,
          visualDirection,
          sfxNotes,
          closingStatement,
          cta,
          suggestedTitle,
          caption,
          hashtags,
          aiProviderUsed,
        }),
      });
      qc.invalidateQueries({ queryKey: ['project-detail', selectedProjectId] });
      pushToast('success', 'Script version saved', 'All changes persisted to project history.');
    } catch (err) {
      pushToast('error', 'Save failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerate = async (
    sectionOnly?: 'hooks' | 'introLine' | 'mainNarration' | 'closingStatement' | 'cta' | 'metadata',
  ) => {
    if (!topic.trim()) {
      pushToast('warning', 'Enter a script topic first');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch<{
        generated: {
          hooks: string[];
          introLine: string;
          mainNarration: string;
          visualDirection: string;
          sfxNotes: string;
          closingStatement: string;
          cta: string;
          suggestedTitle: string;
          caption: string;
          hashtags: string;
          providerKey: string;
          scenes: Array<{
            title: string;
            visualDescription: string;
            narrationText: string;
            durationSec: number;
            backgroundSound: string;
          }>;
        };
      }>('/scripts/generate', {
        method: 'POST',
        body: JSON.stringify({
          topic,
          category: detailData?.project.category || CONTENT_CATEGORIES[0],
          language,
          style,
          targetDurationSec: durationSec,
          tone,
          audience,
          narrationSpeed: speed,
          sectionOnly,
          existingScriptContext: mainNarration.slice(0, 3000),
        }),
      });

      const g = res.generated;
      if (!sectionOnly || sectionOnly === 'hooks') {
        setHooks([g.hooks[0] || '', g.hooks[1] || '', g.hooks[2] || '']);
      }
      if (!sectionOnly || sectionOnly === 'introLine') setIntroLine(g.introLine);
      if (!sectionOnly || sectionOnly === 'mainNarration') {
        setMainNarration(g.mainNarration);
        setVisualDirection(g.visualDirection);
        setSfxNotes(g.sfxNotes);
      }
      if (!sectionOnly || sectionOnly === 'closingStatement') setClosingStatement(g.closingStatement);
      if (!sectionOnly || sectionOnly === 'cta') setCta(g.cta);
      if (!sectionOnly || sectionOnly === 'metadata') {
        setSuggestedTitle(g.suggestedTitle);
        setCaption(g.caption);
        setHashtags(g.hashtags);
      }
      setAiProviderUsed(g.providerKey);
      pushToast('success', sectionOnly ? 'Section regenerated' : 'Full script generated');
    } catch (err) {
      pushToast('error', 'AI generation failed', err instanceof ApiError ? err.message : '');
    } finally {
      setGenerating(false);
    }
  };

  if (loadingProjects) return <LoadingState label="Loading Script Studio..." />;

  const projects = projectsData?.projects || [];
  if (projects.length === 0) {
    return (
      <EmptyState
        title="No Projects Available"
        description="Create a project first so your scripts and version history are attached to a production deliverable."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">AI Script Studio</h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Structured hooks, English / Hindi / Hinglish narration, visual cues, and version control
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
            <Button variant="primary" loading={saving} onClick={handleSave}>
              <Save className="w-4 h-4" />
              Save Version
            </Button>
          )}
        </div>
      </div>

      {loadingDetail ? (
        <LoadingState label="Loading project script..." />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Outline & Version History */}
          <Card padding="md" className="xl:col-span-3 space-y-5 h-fit">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
                Scene Outline ({detailData?.scenes.length || 0})
              </h2>
              {(detailData?.scenes || []).length === 0 ? (
                <p className="text-xs text-[#71717A]">
                  No scenes created yet. Add scenes in Project Detail or AI Video Studio.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {detailData?.scenes.map((sc, idx) => (
                    <div
                      key={sc.id}
                      className="px-2.5 py-2 rounded-lg bg-[#111111] border border-[#2B2B2B] flex items-center justify-between text-xs"
                    >
                      <span className="truncate text-[#F5F5F5]">
                        {idx + 1}. {sc.title}
                      </span>
                      <span className="text-[#71717A] tabular-nums ml-2">{sc.duration_sec}s</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[#2B2B2B] pt-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
                Saved Versions
              </h2>
              {(detailData?.scriptVersions || []).length === 0 ? (
                <p className="text-xs text-[#71717A]">No versions saved yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {detailData?.scriptVersions.map((v) => (
                    <div
                      key={v.id}
                      className="px-2.5 py-2 rounded-lg bg-[#111111] border border-[#2B2B2B] flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-medium text-[#F5F5F5] tabular-nums">
                          v{v.version}
                        </span>
                        <span className="text-[#71717A] ml-2">{v.created_by_name}</span>
                      </div>
                      <span className="text-[11px] text-[#71717A]">
                        {formatDateShort(v.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Center: Editable Script Workspace */}
          <Card padding="lg" className="xl:col-span-6 space-y-5">
            <Input
              label="Topic / Creative Brief"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={!canEdit}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-[#A1A1AA]">3 Opening Hooks</span>
                {canEdit && connectedTextProvider && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={generating}
                    onClick={() => handleGenerate('hooks')}
                  >
                    <RefreshCw className="w-3 h-3" /> Regenerate Hooks
                  </Button>
                )}
              </div>
              <div className="space-y-2">
                {hooks.map((h, i) => (
                  <Input
                    key={i}
                    value={h}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const next = [...hooks];
                      next[i] = e.target.value;
                      setHooks(next);
                    }}
                    placeholder={`Hook ${i + 1}`}
                  />
                ))}
              </div>
            </div>

            <Input
              label="Introductory Line"
              value={introLine}
              disabled={!canEdit}
              onChange={(e) => setIntroLine(e.target.value)}
            />

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-[#A1A1AA]">Main Narration</span>
                {canEdit && connectedTextProvider && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={generating}
                    onClick={() => handleGenerate('mainNarration')}
                  >
                    <RefreshCw className="w-3 h-3" /> Regenerate Narration
                  </Button>
                )}
              </div>
              <Textarea
                value={mainNarration}
                disabled={!canEdit}
                onChange={(e) => setMainNarration(e.target.value)}
                rows={8}
                placeholder="Write or edit the full voiceover script..."
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Textarea
                label="Suggested Visual Direction"
                value={visualDirection}
                disabled={!canEdit}
                onChange={(e) => setVisualDirection(e.target.value)}
                rows={4}
              />
              <Textarea
                label="Sound Effects & Audio Cues"
                value={sfxNotes}
                disabled={!canEdit}
                onChange={(e) => setSfxNotes(e.target.value)}
                rows={4}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Closing Statement"
                value={closingStatement}
                disabled={!canEdit}
                onChange={(e) => setClosingStatement(e.target.value)}
              />
              <Input
                label="Optional Call to Action"
                value={cta}
                disabled={!canEdit}
                onChange={(e) => setCta(e.target.value)}
              />
            </div>

            <div className="border-t border-[#2B2B2B] pt-4 space-y-3">
              <Input
                label="Suggested Video Title"
                value={suggestedTitle}
                disabled={!canEdit}
                onChange={(e) => setSuggestedTitle(e.target.value)}
              />
              <Textarea
                label="Social Caption"
                value={caption}
                disabled={!canEdit}
                onChange={(e) => setCaption(e.target.value)}
                rows={3}
              />
              <Input
                label="Hashtags"
                value={hashtags}
                disabled={!canEdit}
                onChange={(e) => setHashtags(e.target.value)}
              />
            </div>
          </Card>

          {/* Right: AI Assistance & Script Parameters */}
          <Card padding="md" className="xl:col-span-3 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F5F5F5]">Script Settings & AI</h2>
              {connectedTextProvider ? (
                <ProviderStatusBadge state="CONNECTED" />
              ) : (
                <ProviderStatusBadge state="WAITING_FOR_CONFIG" />
              )}
            </div>

            {!connectedTextProvider && (
              <div className="p-3 rounded-lg bg-[#111111] border border-[#2B2B2B] text-xs text-[#A1A1AA]">
                No AI text provider configured. Manual scriptwriting & versioning are fully
                operational. Configure <code className="text-[#F5F5F5]">GEMINI_API_KEY</code> or{' '}
                <code className="text-[#F5F5F5]">OPENAI_COMPAT_BASE_URL</code> in{' '}
                <code className="text-[#F5F5F5]">.env</code> to enable AI generation.
              </div>
            )}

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
              label="Script Style"
              value={style}
              onChange={(e) => setStyle(e.target.value as ScriptStyle)}
            >
              {SCRIPT_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>

            <Input
              label="Target Duration (sec)"
              type="number"
              min={10}
              max={300}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
            />

            <Select
              label="Narration Speed"
              value={speed}
              onChange={(e) => setSpeed(e.target.value as 'SLOW' | 'MEDIUM' | 'FAST')}
            >
              <option value="SLOW">Slow / Dramatic</option>
              <option value="MEDIUM">Medium / Conversational</option>
              <option value="FAST">Fast / High-Retention</option>
            </Select>

            <Input label="Tone" value={tone} onChange={(e) => setTone(e.target.value)} />
            <Input
              label="Target Audience"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />

            {canEdit && (
              <Button
                variant="primary"
                className="w-full"
                loading={generating}
                disabled={!connectedTextProvider}
                onClick={() => handleGenerate()}
              >
                <Sparkles className="w-4 h-4" />
                {connectedTextProvider ? 'Generate Complete Script' : 'AI Provider Not Configured'}
              </Button>
            )}

            {aiProviderUsed && (
              <div className="pt-2">
                <Badge tone="neutral">Last AI source: {aiProviderUsed}</Badge>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
