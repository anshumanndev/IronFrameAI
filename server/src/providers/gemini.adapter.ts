import { env } from '../config/env.js';
import type {
  GeneratedScriptPayload,
  ProviderDescriptor,
  ScriptGenerationRequest,
  TextGenerationProvider,
} from './types.js';

export function buildScriptPrompt(req: ScriptGenerationRequest): string {
  const langGuide =
    req.language === 'HINGLISH'
      ? 'Write natural Hinglish (Hindi words written in Latin/Roman script mixed naturally with English, suited for Indian short-form creators).'
      : req.language === 'HINDI'
        ? 'Write in natural, punchy Hindi (Devanagari script).'
        : 'Write in crisp, punchy English.';

  const sectionNote = req.sectionOnly
    ? `ONLY regenerate the "${req.sectionOnly}" aspect while keeping coherence with this existing context:\n${req.existingScriptContext || '(none)'}\nStill return the full JSON shape.`
    : 'Generate a complete structured short-form video script.';

  return [
    'You are the script architect for IRONFRAME AI, a high-precision short-form video production studio.',
    sectionNote,
    `Topic: ${req.topic}`,
    `Category: ${req.category}`,
    `Style: ${req.style}`,
    `Tone: ${req.tone}`,
    `Target audience: ${req.audience}`,
    `Target duration: ${req.targetDurationSec} seconds`,
    `Narration speed: ${req.narrationSpeed}`,
    langGuide,
    'Return ONLY valid JSON matching this exact structure (no markdown fences):',
    JSON.stringify({
      hooks: ['Hook option 1', 'Hook option 2', 'Hook option 3'],
      introLine: 'Strong opening line',
      mainNarration: 'Full spoken narration text',
      visualDirection: 'Overall visual direction notes',
      sfxNotes: 'Sound effects and pacing cues',
      closingStatement: 'Memorable closing line',
      cta: 'Optional call to action',
      suggestedTitle: 'Concise video title',
      caption: 'Social caption',
      hashtags: '#shortform #boxing',
      scenes: [
        {
          title: 'Scene 1: Hook',
          visualDescription: 'Exact visual shot description',
          narrationText: 'Spoken line for this scene',
          durationSec: 5,
          backgroundSound: 'Low sub-bass hit',
        },
      ],
    }),
  ].join('\n');
}

export function extractJsonObject(raw: string): Omit<GeneratedScriptPayload, 'providerKey' | 'model'> {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<GeneratedScriptPayload>;
  return {
    hooks: Array.isArray(parsed.hooks) ? parsed.hooks.slice(0, 5).map(String) : [],
    introLine: String(parsed.introLine || ''),
    mainNarration: String(parsed.mainNarration || ''),
    visualDirection: String(parsed.visualDirection || ''),
    sfxNotes: String(parsed.sfxNotes || ''),
    closingStatement: String(parsed.closingStatement || ''),
    cta: String(parsed.cta || ''),
    suggestedTitle: String(parsed.suggestedTitle || ''),
    caption: String(parsed.caption || ''),
    hashtags: String(parsed.hashtags || ''),
    scenes: Array.isArray(parsed.scenes)
      ? parsed.scenes.map((s, idx) => ({
          title: String(s.title || `Scene ${idx + 1}`),
          visualDescription: String(s.visualDescription || ''),
          narrationText: String(s.narrationText || ''),
          durationSec: Number(s.durationSec) > 0 ? Number(s.durationSec) : 5,
          backgroundSound: String(s.backgroundSound || ''),
        }))
      : [],
  };
}

export class GeminiTextAdapter implements TextGenerationProvider {
  getDescriptor(): ProviderDescriptor {
    const configured = Boolean(env.GEMINI_API_KEY);
    return {
      key: 'gemini',
      category: 'TEXT',
      displayName: 'Google Gemini',
      state: configured ? 'CONNECTED' : 'WAITING_FOR_CONFIG',
      model: env.GEMINI_MODEL || 'gemini-2.5-flash',
      freeTierSupported: true,
      notes: configured
        ? 'Configured via GEMINI_API_KEY on server.'
        : 'Set GEMINI_API_KEY in .env to enable AI scriptwriting and scene breakdowns (free tier supported).',
      missingEnvVars: configured ? [] : ['GEMINI_API_KEY'],
    };
  }

  async generateScript(req: ScriptGenerationRequest): Promise<GeneratedScriptPayload> {
    if (!env.GEMINI_API_KEY) {
      throw new Error('PROVIDER_NOT_CONFIGURED: GEMINI_API_KEY is not set');
    }

    const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: buildScriptPrompt(req) }] }],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (resp.status === 429) {
        throw new Error('PROVIDER_QUOTA_LIMITED: Gemini rate limit or quota exceeded');
      }
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`PROVIDER_ERROR: Gemini returned HTTP ${resp.status}: ${errBody.slice(0, 200)}`);
      }

      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('PROVIDER_ERROR: Gemini returned an empty completion');
      }

      return {
        ...extractJsonObject(text),
        providerKey: 'gemini',
        model,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
