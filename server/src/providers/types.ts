import type {
  ContentCategory,
  ContentLanguage,
  ProviderCategory,
  ProviderState,
  ScriptStyle,
} from '@ironframe/shared';

export interface ProviderDescriptor {
  key: string;
  category: ProviderCategory;
  displayName: string;
  state: ProviderState;
  model: string;
  freeTierSupported: boolean;
  notes: string;
  missingEnvVars: string[];
}

export interface ScriptGenerationRequest {
  topic: string;
  category: ContentCategory;
  language: ContentLanguage;
  style: ScriptStyle;
  targetDurationSec: number;
  tone: string;
  audience: string;
  narrationSpeed: 'SLOW' | 'MEDIUM' | 'FAST';
  sectionOnly?:
    | 'hooks'
    | 'introLine'
    | 'mainNarration'
    | 'scenes'
    | 'closingStatement'
    | 'cta'
    | 'metadata';
  existingScriptContext?: string;
}

export interface GeneratedSceneDraft {
  title: string;
  visualDescription: string;
  narrationText: string;
  durationSec: number;
  backgroundSound: string;
}

export interface GeneratedScriptPayload {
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
  scenes: GeneratedSceneDraft[];
  providerKey: string;
  model: string;
}

export interface TextGenerationProvider {
  getDescriptor(): ProviderDescriptor;
  generateScript(req: ScriptGenerationRequest): Promise<GeneratedScriptPayload>;
}

export interface SpeechProvider {
  getDescriptor(): ProviderDescriptor;
}

export interface ImageGenerationProvider {
  getDescriptor(): ProviderDescriptor;
}

export interface VideoGenerationProvider {
  getDescriptor(): ProviderDescriptor;
}
