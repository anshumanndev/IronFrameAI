import { env } from '../config/env.js';
import { buildScriptPrompt, extractJsonObject } from './gemini.adapter.js';
import type {
  GeneratedScriptPayload,
  ProviderDescriptor,
  ScriptGenerationRequest,
  TextGenerationProvider,
} from './types.js';

export class OpenAICompatibleTextAdapter implements TextGenerationProvider {
  getDescriptor(): ProviderDescriptor {
    const hasUrl = Boolean(env.OPENAI_COMPAT_BASE_URL);
    const hasModel = Boolean(env.OPENAI_COMPAT_MODEL);
    const configured = hasUrl && hasModel;
    const missing: string[] = [];
    if (!hasUrl) missing.push('OPENAI_COMPAT_BASE_URL');
    if (!hasModel) missing.push('OPENAI_COMPAT_MODEL');

    return {
      key: 'openai_compat',
      category: 'TEXT',
      displayName: 'OpenAI-Compatible (Groq / Ollama / OpenRouter)',
      state: configured ? 'CONNECTED' : 'WAITING_FOR_CONFIG',
      model: env.OPENAI_COMPAT_MODEL || 'unconfigured',
      freeTierSupported: true,
      notes: configured
        ? `Connected to ${env.OPENAI_COMPAT_BASE_URL}`
        : 'Configure OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL (supports local Ollama or free-tier Groq).',
      missingEnvVars: missing,
    };
  }

  async generateScript(req: ScriptGenerationRequest): Promise<GeneratedScriptPayload> {
    const desc = this.getDescriptor();
    if (desc.state !== 'CONNECTED') {
      throw new Error(`PROVIDER_NOT_CONFIGURED: Missing ${desc.missingEnvVars.join(', ')}`);
    }

    const baseUrl = env.OPENAI_COMPAT_BASE_URL.replace(/\/+$/, '');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.OPENAI_COMPAT_API_KEY) {
      headers.Authorization = `Bearer ${env.OPENAI_COMPAT_API_KEY}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);

    try {
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: env.OPENAI_COMPAT_MODEL,
          temperature: 0.7,
          messages: [{ role: 'user', content: buildScriptPrompt(req) }],
        }),
      });

      if (resp.status === 429) {
        throw new Error('PROVIDER_QUOTA_LIMITED: Rate limit or quota exceeded');
      }
      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        throw new Error(`PROVIDER_ERROR: HTTP ${resp.status}: ${body.slice(0, 200)}`);
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('PROVIDER_ERROR: Empty response from OpenAI-compatible provider');
      }

      return {
        ...extractJsonObject(content),
        providerKey: 'openai_compat',
        model: env.OPENAI_COMPAT_MODEL,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
