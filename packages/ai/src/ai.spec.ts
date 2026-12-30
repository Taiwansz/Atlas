import {
  AIProviderConfigError,
  AIProviderFactory,
  AIProviderRequestError,
  AnthropicProvider,
  GeminiProvider,
  MockAIProvider,
  OpenAICompatibleProvider
} from './provider/ai-provider.factory';

describe('@matheustwn/atlas-ai Provider Factory & HTTP Providers', () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('returns MockAIProvider when provider is mock or unset without env provider', async () => {
    delete process.env['ATLAS_AI_PROVIDER'];
    const explicitMock = AIProviderFactory.createProvider('mock');
    expect(explicitMock).toBeInstanceOf(MockAIProvider);
    const res = await explicitMock.complete({ prompt: 'Hello Atlas' });
    expect(res.text).toContain('Hello Atlas');
    expect(res.model).toBe('atlas-mock-v1');

    const defaultProvider = AIProviderFactory.createProvider();
    expect(defaultProvider).toBeInstanceOf(MockAIProvider);
  });

  it('throws AIProviderConfigError when a real provider is requested without an API key', () => {
    delete process.env['OPENAI_API_KEY'];
    delete process.env['GEMINI_API_KEY'];
    delete process.env['GOOGLE_API_KEY'];
    delete process.env['ANTHROPIC_API_KEY'];

    expect(() => AIProviderFactory.createProvider('openai')).toThrow(AIProviderConfigError);
    expect(() => AIProviderFactory.createProvider('gemini')).toThrow(AIProviderConfigError);
    expect(() => AIProviderFactory.createProvider('anthropic')).toThrow(AIProviderConfigError);
    expect(() => AIProviderFactory.createProvider('unknown-provider')).toThrow(AIProviderConfigError);
  });

  it('creates OpenAICompatibleProvider for nvidia/openai/deepseek/openrouter and sends valid HTTP request', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'deepseek-chat',
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 }
      })
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = AIProviderFactory.createProvider({
      provider: 'deepseek',
      apiKey: 'test-key-deepseek',
      model: 'deepseek-chat',
      timeoutMs: 5000
    });
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);

    const res = await provider.complete({
      systemPrompt: 'Be concise',
      prompt: 'Return JSON',
      temperature: 0.2,
      maxTokens: 256
    });

    expect(res.text).toBe('{"ok":true}');
    expect(res.model).toBe('deepseek-chat');
    expect(res.usage).toEqual({ promptTokens: 12, completionTokens: 8, totalTokens: 20 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer test-key-deepseek');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body['model']).toBe('deepseek-chat');
    expect(body['temperature']).toBe(0.2);
    expect(body['max_tokens']).toBe(256);
    expect(body['messages']).toEqual([
      { role: 'system', content: 'Be concise' },
      { role: 'user', content: 'Return JSON' }
    ]);
  });

  it('reads provider and API key from environment variables', () => {
    process.env['ATLAS_AI_PROVIDER'] = 'nvidia';
    process.env['NVIDIA_API_KEY'] = 'env-nvidia-key';
    const provider = AIProviderFactory.createProvider();
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
    expect(provider.name).toBe('nvidia');
  });

  it('sends valid request to Gemini Generative Language API and parses response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        modelVersion: 'gemini-2.0-flash',
        candidates: [{ content: { parts: [{ text: 'Gemini reply' }] } }],
        usageMetadata: {
          promptTokenCount: 5,
          candidatesTokenCount: 7,
          totalTokenCount: 12
        }
      })
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = AIProviderFactory.createProvider({
      provider: 'gemini',
      apiKey: 'test-gemini-key',
      model: 'gemini-2.0-flash'
    });
    expect(provider).toBeInstanceOf(GeminiProvider);

    const res = await provider.complete({
      systemPrompt: 'System guidance',
      prompt: 'Analyze module',
      temperature: 0.4,
      maxTokens: 128
    });

    expect(res.text).toBe('Gemini reply');
    expect(res.model).toBe('gemini-2.0-flash');
    expect(res.usage).toEqual({ promptTokens: 5, completionTokens: 7, totalTokens: 12 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=test-gemini-key'
    );
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body['systemInstruction']).toEqual({ parts: [{ text: 'System guidance' }] });
    expect(body['generationConfig']).toEqual({ temperature: 0.4, maxOutputTokens: 128 });
  });

  it('sends valid request to Anthropic Messages API and parses response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'claude-3-5-sonnet-20241022',
        content: [{ type: 'text', text: 'Anthropic reply' }],
        usage: { input_tokens: 9, output_tokens: 11 }
      })
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const provider = AIProviderFactory.createProvider({
      provider: 'anthropic',
      apiKey: 'test-anthropic-key'
    });
    expect(provider).toBeInstanceOf(AnthropicProvider);

    const res = await provider.complete({
      systemPrompt: 'Be precise',
      prompt: 'Audit architecture',
      maxTokens: 512
    });

    expect(res.text).toBe('Anthropic reply');
    expect(res.model).toBe('claude-3-5-sonnet-20241022');
    expect(res.usage).toEqual({ promptTokens: 9, completionTokens: 11, totalTokens: 20 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('test-anthropic-key');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body['system']).toBe('Be precise');
    expect(body['max_tokens']).toBe(512);
  });

  it('throws AIProviderRequestError on non-2xx HTTP status', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => 'Unauthorized'
    }) as unknown as typeof fetch;

    const provider = AIProviderFactory.createProvider({
      provider: 'openai',
      apiKey: 'invalid-key'
    });

    await expect(provider.complete({ prompt: 'Hello' })).rejects.toThrow(AIProviderRequestError);
  });
});
