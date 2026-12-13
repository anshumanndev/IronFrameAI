import { env } from '../config/env.js';
import { GeminiTextAdapter } from './gemini.adapter.js';
import { OpenAICompatibleTextAdapter } from './openaiCompatible.adapter.js';
import type { ProviderDescriptor, TextGenerationProvider } from './types.js';

const textProviders: Record<string, TextGenerationProvider> = {
  gemini: new GeminiTextAdapter(),
  openai_compat: new OpenAICompatibleTextAdapter(),
};

export function listAllProviderDescriptors(): ProviderDescriptor[] {
  const ttsConfigured = Boolean(env.TTS_PROVIDER && env.TTS_API_KEY);
  const imageConfigured = Boolean(env.IMAGE_PROVIDER && env.IMAGE_API_KEY);

  return [
    ...Object.values(textProviders).map((p) => p.getDescriptor()),
    {
      key: 'tts_adapter',
      category: 'SPEECH',
      displayName: env.TTS_PROVIDER ? `TTS (${env.TTS_PROVIDER})` : 'Text-to-Speech Adapter',
      state: ttsConfigured ? 'CONNECTED' : 'WAITING_FOR_CONFIG',
      model: env.TTS_VOICE_ID || 'default',
      freeTierSupported: true,
      notes: ttsConfigured
        ? 'Configured on server. Manual voiceover upload is also always available.'
        : 'Waiting for TTS_PROVIDER and TTS_API_KEY in .env. Upload recorded voiceovers manually in Media Library.',
      missingEnvVars: ttsConfigured ? [] : ['TTS_PROVIDER', 'TTS_API_KEY'],
    },
    {
      key: 'image_adapter',
      category: 'IMAGE',
      displayName: env.IMAGE_PROVIDER
        ? `Image Gen (${env.IMAGE_PROVIDER})`
        : 'Image Generation Adapter',
      state: imageConfigured ? 'CONNECTED' : 'WAITING_FOR_CONFIG',
      model: 'standard',
      freeTierSupported: true,
      notes: imageConfigured
        ? 'Configured on server.'
        : 'Waiting for IMAGE_PROVIDER and IMAGE_API_KEY in .env. Upload images manually into scenes anytime.',
      missingEnvVars: imageConfigured ? [] : ['IMAGE_PROVIDER', 'IMAGE_API_KEY'],
    },
    {
      key: 'video_adapter',
      category: 'VIDEO',
      displayName: 'AI Video Generation Adapter',
      state: 'WAITING_FOR_CONFIG',
      model: 'optional',
      freeTierSupported: false,
      notes:
        'Optional video-generation provider slot. Use Clip Studio and Hybrid FFmpeg assembly with uploaded footage or images.',
      missingEnvVars: ['VIDEO_GEN_PROVIDER', 'VIDEO_GEN_API_KEY'],
    },
  ];
}

export function getTextProvider(preferredKey?: string): TextGenerationProvider | null {
  if (preferredKey && textProviders[preferredKey]) {
    const desc = textProviders[preferredKey].getDescriptor();
    if (desc.state === 'CONNECTED') return textProviders[preferredKey];
  }
  for (const provider of Object.values(textProviders)) {
    if (provider.getDescriptor().state === 'CONNECTED') {
      return provider;
    }
  }
  return null;
}
