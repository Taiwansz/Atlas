import { z } from 'zod';

export const AIProviderNameSchema = z.enum([
  'mock',
  'nvidia',
  'openai',
  'deepseek',
  'openrouter',
  'gemini',
  'anthropic'
]);
export type AIProviderName = z.infer<typeof AIProviderNameSchema>;

export const CompletionRequestSchema = z.object({
  systemPrompt: z.string().optional(),
  prompt: z.string().min(1, 'Prompt must be a non-empty string'),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional()
});

export interface CompletionRequest {
  systemPrompt?: string | undefined;
  prompt: string;
  temperature?: number | undefined;
  maxTokens?: number | undefined;
}

export interface CompletionUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface CompletionResponse {
  text: string;
  model: string;
  usage?: CompletionUsage | undefined;
}

export interface IAIProvider {
  name: string;
  complete(request: CompletionRequest): Promise<CompletionResponse>;
}

export const AIProviderOptionsSchema = z.object({
  provider: AIProviderNameSchema.optional(),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  model: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().optional()
});

export interface AIProviderOptions {
  provider?: AIProviderName | string | undefined;
  apiKey?: string | undefined;
  baseUrl?: string | undefined;
  model?: string | undefined;
  timeoutMs?: number | undefined;
}

export class AIProviderConfigError extends Error {
  public readonly provider: string;

  constructor(provider: string, message: string) {
    super(message);
    this.name = 'AIProviderConfigError';
    this.provider = provider;
  }
}

export class AIProviderRequestError extends Error {
  public readonly provider: string;
  public readonly statusCode?: number | undefined;

  constructor(provider: string, message: string, statusCode?: number) {
    super(message);
    this.name = 'AIProviderRequestError';
    this.provider = provider;
    if (statusCode !== undefined) {
      this.statusCode = statusCode;
    }
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;

interface ProviderPreset {
  baseUrl: string;
  model: string;
  envKeys: string[];
}

const PROVIDER_PRESETS: Record<Exclude<AIProviderName, 'mock'>, ProviderPreset> = {
  nvidia: {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.1-70b-instruct',
    envKeys: ['NVIDIA_API_KEY']
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    envKeys: ['OPENAI_API_KEY']
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    envKeys: ['DEEPSEEK_API_KEY']
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    envKeys: ['OPENROUTER_API_KEY']
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.0-flash',
    envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY']
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-5-sonnet-20241022',
    envKeys: ['ANTHROPIC_API_KEY']
  }
};

function stripTrailingSlash(url: string): string {
  return url.endsWith('/') ? url.slice(0, -1) : url;
}

function resolveEnvApiKey(provider: Exclude<AIProviderName, 'mock'>): string | undefined {
  const keys = PROVIDER_PRESETS[provider].envKeys;
  for (const key of keys) {
    const val = process.env[key];
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

const OpenAIResponseSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional()
        })
      })
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      total_tokens: z.number()
    })
    .optional()
});

const GeminiResponseSchema = z.object({
  modelVersion: z.string().optional(),
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().optional() })).optional()
          })
          .optional()
      })
    )
    .min(1),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      totalTokenCount: z.number().optional()
    })
    .optional()
});

const AnthropicResponseSchema = z.object({
  model: z.string().optional(),
  content: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().optional()
      })
    )
    .min(1),
  usage: z
    .object({
      input_tokens: z.number(),
      output_tokens: z.number()
    })
    .optional()
});

export class MockAIProvider implements IAIProvider {
  public name = 'mock-ai-provider';

  public async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const parsed = CompletionRequestSchema.parse(request);
    return {
      text: `[Atlas AI Response for: "${parsed.prompt}"]`,
      model: 'atlas-mock-v1',
      usage: {
        promptTokens: 10,
        completionTokens: 20,
        totalTokens: 30
      }
    };
  }
}

export interface HttpProviderConfig {
  providerName: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number | undefined;
}

export class OpenAICompatibleProvider implements IAIProvider {
  public readonly name: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: HttpProviderConfig) {
    if (!config.apiKey || config.apiKey.trim().length === 0) {
      throw new AIProviderConfigError(
        config.providerName,
        `API key is required for provider "${config.providerName}".`
      );
    }
    this.name = config.providerName;
    this.apiKey = config.apiKey.trim();
    this.baseUrl = stripTrailingSlash(config.baseUrl);
    this.model = config.model;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  public async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const parsedReq = CompletionRequestSchema.parse(request);
    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (parsedReq.systemPrompt) {
      messages.push({ role: 'system', content: parsedReq.systemPrompt });
    }
    messages.push({ role: 'user', content: parsedReq.prompt });

    const body: Record<string, unknown> = {
      model: this.model,
      messages
    };
    if (parsedReq.temperature !== undefined) {
      body['temperature'] = parsedReq.temperature;
    }
    if (parsedReq.maxTokens !== undefined) {
      body['max_tokens'] = parsedReq.maxTokens;
    }

    const endpoint = `${this.baseUrl}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new AIProviderRequestError(
        this.name,
        `Provider "${this.name}" returned HTTP ${response.status}: ${errText.slice(0, 500)}`,
        response.status
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = OpenAIResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new AIProviderRequestError(
        this.name,
        `Provider "${this.name}" returned an invalid response payload.`
      );
    }

    const firstChoice = parsed.data.choices[0];
    const text = firstChoice?.message.content ?? '';
    const result: CompletionResponse = {
      text,
      model: parsed.data.model ?? this.model
    };
    if (parsed.data.usage) {
      result.usage = {
        promptTokens: parsed.data.usage.prompt_tokens,
        completionTokens: parsed.data.usage.completion_tokens,
        totalTokens: parsed.data.usage.total_tokens
      };
    }
    return result;
  }
}

export class GeminiProvider implements IAIProvider {
  public readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: Omit<HttpProviderConfig, 'providerName'> & { providerName?: string }) {
    if (!config.apiKey || config.apiKey.trim().length === 0) {
      throw new AIProviderConfigError('gemini', 'API key is required for provider "gemini".');
    }
    this.apiKey = config.apiKey.trim();
    this.baseUrl = stripTrailingSlash(config.baseUrl);
    this.model = config.model;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  public async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const parsedReq = CompletionRequestSchema.parse(request);
    const generationConfig: Record<string, unknown> = {};
    if (parsedReq.temperature !== undefined) {
      generationConfig['temperature'] = parsedReq.temperature;
    }
    if (parsedReq.maxTokens !== undefined) {
      generationConfig['maxOutputTokens'] = parsedReq.maxTokens;
    }

    const body: Record<string, unknown> = {
      contents: [
        {
          role: 'user',
          parts: [{ text: parsedReq.prompt }]
        }
      ]
    };
    if (parsedReq.systemPrompt) {
      body['systemInstruction'] = {
        parts: [{ text: parsedReq.systemPrompt }]
      };
    }
    if (Object.keys(generationConfig).length > 0) {
      body['generationConfig'] = generationConfig;
    }

    const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new AIProviderRequestError(
        this.name,
        `Provider "gemini" returned HTTP ${response.status}: ${errText.slice(0, 500)}`,
        response.status
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = GeminiResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new AIProviderRequestError(
        this.name,
        'Provider "gemini" returned an invalid response payload.'
      );
    }

    const parts = parsed.data.candidates[0]?.content?.parts ?? [];
    const text = parts.map((p) => p.text ?? '').join('');

    const result: CompletionResponse = {
      text,
      model: parsed.data.modelVersion ?? this.model
    };
    if (parsed.data.usageMetadata) {
      const promptTokens = parsed.data.usageMetadata.promptTokenCount ?? 0;
      const completionTokens = parsed.data.usageMetadata.candidatesTokenCount ?? 0;
      const totalTokens = parsed.data.usageMetadata.totalTokenCount ?? promptTokens + completionTokens;
      result.usage = { promptTokens, completionTokens, totalTokens };
    }
    return result;
  }
}

export class AnthropicProvider implements IAIProvider {
  public readonly name = 'anthropic';
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: Omit<HttpProviderConfig, 'providerName'> & { providerName?: string }) {
    if (!config.apiKey || config.apiKey.trim().length === 0) {
      throw new AIProviderConfigError('anthropic', 'API key is required for provider "anthropic".');
    }
    this.apiKey = config.apiKey.trim();
    this.baseUrl = stripTrailingSlash(config.baseUrl);
    this.model = config.model;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  public async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const parsedReq = CompletionRequestSchema.parse(request);
    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: parsedReq.maxTokens ?? 1024,
      messages: [{ role: 'user', content: parsedReq.prompt }]
    };
    if (parsedReq.systemPrompt) {
      body['system'] = parsedReq.systemPrompt;
    }
    if (parsedReq.temperature !== undefined) {
      body['temperature'] = parsedReq.temperature;
    }

    const endpoint = `${this.baseUrl}/v1/messages`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new AIProviderRequestError(
        this.name,
        `Provider "anthropic" returned HTTP ${response.status}: ${errText.slice(0, 500)}`,
        response.status
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = AnthropicResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new AIProviderRequestError(
        this.name,
        'Provider "anthropic" returned an invalid response payload.'
      );
    }

    const text = parsed.data.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('');

    const result: CompletionResponse = {
      text,
      model: parsed.data.model ?? this.model
    };
    if (parsed.data.usage) {
      const promptTokens = parsed.data.usage.input_tokens;
      const completionTokens = parsed.data.usage.output_tokens;
      result.usage = {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens
      };
    }
    return result;
  }
}

export class AIProviderFactory {
  public static createProvider(
    optionsOrName?: string | AIProviderOptions,
    apiKey?: string
  ): IAIProvider {
    let options: AIProviderOptions;
    if (typeof optionsOrName === 'string') {
      options = { provider: optionsOrName, apiKey };
    } else if (optionsOrName !== undefined) {
      const parsedOpts = AIProviderOptionsSchema.safeParse(optionsOrName);
      if (!parsedOpts.success) {
        const reason = parsedOpts.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
        throw new AIProviderConfigError(
          String(optionsOrName.provider ?? 'unknown'),
          `Invalid AI provider options: ${reason}`
        );
      }
      options = { ...parsedOpts.data, apiKey: parsedOpts.data.apiKey ?? apiKey };
    } else {
      options = { apiKey };
    }

    const rawName = (options.provider ?? process.env['ATLAS_AI_PROVIDER'] ?? '').trim().toLowerCase();

    if (rawName === '' || rawName === 'mock') {
      return new MockAIProvider();
    }

    const nameParsed = AIProviderNameSchema.safeParse(rawName);
    if (!nameParsed.success || nameParsed.data === 'mock') {
      throw new AIProviderConfigError(
        rawName,
        `Unsupported AI provider "${rawName}". Supported: mock, nvidia, openai, deepseek, openrouter, gemini, anthropic.`
      );
    }

    const providerName = nameParsed.data;
    const preset = PROVIDER_PRESETS[providerName];
    const resolvedKey = options.apiKey?.trim() || resolveEnvApiKey(providerName);

    if (!resolvedKey) {
      throw new AIProviderConfigError(
        providerName,
        `Provider "${providerName}" was requested without an API key. Set ${preset.envKeys.join(' or ')} or pass apiKey explicitly.`
      );
    }

    const baseUrl = options.baseUrl ?? preset.baseUrl;
    const model = options.model ?? process.env['ATLAS_AI_MODEL'] ?? preset.model;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    if (providerName === 'gemini') {
      return new GeminiProvider({ apiKey: resolvedKey, baseUrl, model, timeoutMs });
    }

    if (providerName === 'anthropic') {
      return new AnthropicProvider({ apiKey: resolvedKey, baseUrl, model, timeoutMs });
    }

    return new OpenAICompatibleProvider({
      providerName,
      apiKey: resolvedKey,
      baseUrl,
      model,
      timeoutMs
    });
  }
}
