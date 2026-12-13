import { z } from 'zod';

// ============================================================================
// Roles & Permissions
// ============================================================================
export const ROLES = ['ADMIN', 'EDITOR', 'REVIEWER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrator',
  EDITOR: 'Editor',
  REVIEWER: 'Reviewer',
};

// ============================================================================
// Content Categories, Languages, Platforms & Formats
// ============================================================================
export const CONTENT_CATEGORIES = [
  'BOXING_COMBAT',
  'FITNESS_LIFESTYLE',
  'AI_TRENDS',
  'STORYTELLING_ENTERTAINMENT',
] as const;
export type ContentCategory = (typeof CONTENT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ContentCategory, string> = {
  BOXING_COMBAT: 'Boxing & Combat Sports',
  FITNESS_LIFESTYLE: 'Fitness & Lifestyle',
  AI_TRENDS: 'AI Trends & Viral',
  STORYTELLING_ENTERTAINMENT: 'Storytelling & Entertainment',
};

export const LANGUAGES = ['ENGLISH', 'HINDI', 'HINGLISH'] as const;
export type ContentLanguage = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<ContentLanguage, string> = {
  ENGLISH: 'English',
  HINDI: 'Hindi',
  HINGLISH: 'Hinglish',
};

export const TARGET_PLATFORMS = [
  'INSTAGRAM_REELS',
  'YOUTUBE_SHORTS',
  'TIKTOK',
  'MULTI_PLATFORM',
] as const;
export type TargetPlatform = (typeof TARGET_PLATFORMS)[number];

export const PLATFORM_LABELS: Record<TargetPlatform, string> = {
  INSTAGRAM_REELS: 'Instagram Reels',
  YOUTUBE_SHORTS: 'YouTube Shorts',
  TIKTOK: 'TikTok',
  MULTI_PLATFORM: 'Multi-Platform',
};

export const PRODUCTION_MODES = ['HYBRID', 'CLIPPING', 'AI_FACELESS'] as const;
export type ProductionMode = (typeof PRODUCTION_MODES)[number];

export const ASPECT_RATIOS = ['9:16', '16:9', '1:1'] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

// ============================================================================
// Project Status Lifecycle
// ============================================================================
export const PROJECT_STATUSES = [
  'IDEA',
  'RESEARCH',
  'DRAFT',
  'IN_PRODUCTION',
  'PROCESSING',
  'EDITING',
  'AWAITING_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  IDEA: 'Idea',
  RESEARCH: 'Research',
  DRAFT: 'Draft',
  IN_PRODUCTION: 'In Production',
  PROCESSING: 'Processing',
  EDITING: 'Editing',
  AWAITING_REVIEW: 'Awaiting Review',
  CHANGES_REQUESTED: 'Changes Requested',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  ARCHIVED: 'Archived',
};

// Pipeline stages shown on dashboard
export const PIPELINE_STAGES: { key: ProjectStatus; label: string }[] = [
  { key: 'IDEA', label: 'Idea' },
  { key: 'RESEARCH', label: 'Research' },
  { key: 'DRAFT', label: 'Script' },
  { key: 'IN_PRODUCTION', label: 'Assets' },
  { key: 'PROCESSING', label: 'Generation' },
  { key: 'EDITING', label: 'Editing' },
  { key: 'AWAITING_REVIEW', label: 'Review' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'PUBLISHED', label: 'Published' },
];

// Validated server-side transitions
export const ALLOWED_PROJECT_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  IDEA: ['RESEARCH', 'DRAFT', 'IN_PRODUCTION', 'ARCHIVED'],
  RESEARCH: ['IDEA', 'DRAFT', 'IN_PRODUCTION', 'ARCHIVED'],
  DRAFT: ['RESEARCH', 'IN_PRODUCTION', 'EDITING', 'PROCESSING', 'AWAITING_REVIEW', 'ARCHIVED'],
  IN_PRODUCTION: ['DRAFT', 'PROCESSING', 'EDITING', 'AWAITING_REVIEW', 'ARCHIVED'],
  PROCESSING: ['IN_PRODUCTION', 'EDITING', 'AWAITING_REVIEW', 'DRAFT', 'ARCHIVED'],
  EDITING: ['IN_PRODUCTION', 'PROCESSING', 'AWAITING_REVIEW', 'ARCHIVED'],
  AWAITING_REVIEW: ['APPROVED', 'CHANGES_REQUESTED', 'EDITING', 'ARCHIVED'],
  CHANGES_REQUESTED: ['EDITING', 'IN_PRODUCTION', 'PROCESSING', 'AWAITING_REVIEW', 'ARCHIVED'],
  APPROVED: ['PUBLISHED', 'EDITING', 'ARCHIVED'],
  PUBLISHED: ['ARCHIVED', 'APPROVED'],
  ARCHIVED: ['DRAFT', 'IDEA'],
};

// ============================================================================
// Script Styles & Scene Statuses
// ============================================================================
export const SCRIPT_STYLES = [
  'CINEMATIC',
  'DOCUMENTARY',
  'MOTIVATIONAL',
  'EDUCATIONAL',
  'SUSPENSE',
  'STORYTELLING',
  'CONVERSATIONAL',
  'VIRAL_SHORT_FORM',
] as const;
export type ScriptStyle = (typeof SCRIPT_STYLES)[number];

export const SCENE_STATUSES = ['PENDING', 'ASSET_READY', 'GENERATED', 'FAILED'] as const;
export type SceneStatus = (typeof SCENE_STATUSES)[number];

export const ASSET_TYPES = [
  'VIDEO_FOOTAGE',
  'GENERATED_VIDEO',
  'IMAGE',
  'AUDIO',
  'VOICEOVER',
  'MUSIC',
  'SFX',
  'SUBTITLE',
  'SCRIPT',
  'THUMBNAIL',
  'BRAND_ASSET',
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export const JOB_TYPES = ['CLIP_TRIM', 'ASSEMBLE_SCENES', 'TRANSCODE', 'THUMBNAIL'] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const REVIEW_DECISIONS = ['PENDING', 'APPROVED', 'CHANGES_REQUESTED'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const TREND_STATUSES = [
  'HIGH_PRIORITY',
  'UNDER_RESEARCH',
  'READY_FOR_PRODUCTION',
  'PRODUCED',
  'REJECTED',
] as const;
export type TrendStatus = (typeof TREND_STATUSES)[number];

export const CALENDAR_STATUSES = ['PLANNED', 'IN_PROGRESS', 'READY', 'PUBLISHED', 'CANCELLED'] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

export const PROVIDER_CATEGORIES = ['TEXT', 'SPEECH', 'IMAGE', 'VIDEO'] as const;
export type ProviderCategory = (typeof PROVIDER_CATEGORIES)[number];

export const PROVIDER_STATES = [
  'CONNECTED',
  'WAITING_FOR_CONFIG',
  'UNAVAILABLE',
  'QUOTA_LIMITED',
] as const;
export type ProviderState = (typeof PROVIDER_STATES)[number];

// ============================================================================
// Zod Validation Schemas
// ============================================================================
export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6).max(128),
});

export const BootstrapAdminSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(2).max(80),
  brandName: z.string().trim().min(2).max(80),
});

export const CreateProjectSchema = z.object({
  brandId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(10000).optional().default(''),
  category: z.enum(CONTENT_CATEGORIES).default('BOXING_COMBAT'),
  language: z.enum(LANGUAGES).default('ENGLISH'),
  targetPlatform: z.enum(TARGET_PLATFORMS).default('INSTAGRAM_REELS'),
  targetDurationSec: z.number().int().min(5).max(600).default(45),
  productionMode: z.enum(PRODUCTION_MODES).default('HYBRID'),
  aspectRatio: z.enum(ASPECT_RATIOS).default('9:16'),
  assignedToId: z.string().uuid().optional().nullable(),
  sourceTrendId: z.string().uuid().optional().nullable(),
});

export const UpdateProjectSchema = CreateProjectSchema.partial().extend({
  status: z.enum(PROJECT_STATUSES).optional(),
  editingNotes: z.string().max(4000).optional(),
});

export const SaveScriptSchema = z.object({
  topic: z.string().trim().max(300).optional().default(''),
  style: z.enum(SCRIPT_STYLES).default('CINEMATIC'),
  language: z.enum(LANGUAGES).default('ENGLISH'),
  targetDurationSec: z.number().int().min(5).max(600).default(45),
  tone: z.string().trim().max(80).optional().default('Authoritative & intense'),
  audience: z.string().trim().max(120).optional().default('Short-form viewers'),
  narrationSpeed: z.enum(['SLOW', 'MEDIUM', 'FAST']).optional().default('MEDIUM'),
  hooks: z.array(z.string().max(500)).max(5).default([]),
  introLine: z.string().max(1000).default(''),
  mainNarration: z.string().max(15000).default(''),
  visualDirection: z.string().max(5000).default(''),
  sfxNotes: z.string().max(3000).default(''),
  closingStatement: z.string().max(1000).default(''),
  cta: z.string().max(500).default(''),
  suggestedTitle: z.string().max(200).default(''),
  caption: z.string().max(2200).default(''),
  hashtags: z.string().max(500).default(''),
  aiProviderUsed: z.string().max(80).optional().nullable(),
});

export const CreateSceneSchema = z.object({
  title: z.string().trim().min(1).max(140),
  visualDescription: z.string().max(2000).default(''),
  narrationText: z.string().max(3000).default(''),
  durationSec: z.number().min(0.5).max(300).default(5),
  transition: z.enum(['NONE', 'CUT', 'FADE', 'DISSOLVE']).default('CUT'),
  backgroundSound: z.string().max(200).default(''),
  assetId: z.string().uuid().optional().nullable(),
  audioAssetId: z.string().uuid().optional().nullable(),
  status: z.enum(SCENE_STATUSES).optional().default('PENDING'),
});

export const CreateClipJobSchema = z.object({
  projectId: z.string().uuid(),
  sourceAssetId: z.string().uuid(),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  aspectRatio: z.enum(ASPECT_RATIOS).default('9:16'),
  fitMode: z.enum(['CROP', 'BLUR_PAD', 'BLACK_PAD']).default('CROP'),
  subtitleText: z.string().max(15000).optional().default(''),
  audioAssetId: z.string().uuid().optional().nullable(),
  audioVolume: z.number().min(0).max(2).optional().default(0.35),
  muteSourceAudio: z.boolean().optional().default(false),
  hookOverlayText: z.string().max(120).optional().default(''),
});

export const CreateAssembleJobSchema = z.object({
  projectId: z.string().uuid(),
  aspectRatio: z.enum(ASPECT_RATIOS).default('9:16'),
  fitMode: z.enum(['CROP', 'BLUR_PAD', 'BLACK_PAD']).default('CROP'),
  voiceoverAssetId: z.string().uuid().optional().nullable(),
  musicAssetId: z.string().uuid().optional().nullable(),
  musicVolume: z.number().min(0).max(2).optional().default(0.25),
  subtitleSrt: z.string().max(25000).optional().default(''),
  burnSubtitles: z.boolean().optional().default(true),
  sceneIds: z.array(z.string().uuid()).optional(),
});

export const CreateTrendSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  description: z.string().max(3000).default(''),
  sourcePlatform: z.string().trim().min(1).max(80),
  referenceUrl: z.string().trim().max(500).optional().default(''),
  category: z.enum(CONTENT_CATEGORIES).default('BOXING_COMBAT'),
  relevanceScore: z.number().int().min(1).max(10).default(7),
  status: z.enum(TREND_STATUSES).default('UNDER_RESEARCH'),
  discoveredAt: z.string().optional(),
});

export const CreateCalendarSchema = z.object({
  brandId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(160),
  platform: z.enum(TARGET_PLATFORMS).default('INSTAGRAM_REELS'),
  plannedDate: z.string(),
  assignedToId: z.string().uuid().optional().nullable(),
  status: z.enum(CALENDAR_STATUSES).default('PLANNED'),
  caption: z.string().max(2200).default(''),
  hashtags: z.string().max(500).default(''),
});

export const CreateManualAnalyticsSchema = z.object({
  brandId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  platform: z.enum(TARGET_PLATFORMS),
  periodLabel: z.string().trim().min(2).max(80),
  views: z.number().int().min(0).default(0),
  reach: z.number().int().min(0).default(0),
  likes: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  avgRetentionPct: z.number().min(0).max(100).default(0),
  followerDelta: z.number().int().default(0),
  notes: z.string().max(500).optional().default(''),
});
