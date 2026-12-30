import type { IAIProvider } from '@matheustwn/atlas-ai';
import { SocraticResearchEngine } from './socratic/socratic-engine';

describe('@matheustwn/atlas-research Socratic Engine', () => {
  it('generates a deterministic stack-aware blueprint when using mock provider', async () => {
    const engine = new SocraticResearchEngine();
    const result = await engine.discoverBlueprint({
      projectName: 'fintech-payouts',
      domain: 'fintech',
      userPrompt: 'Implement Stripe multi-payout engine with PostgreSQL'
    });

    expect(result.source).toBe('deterministic');
    expect(result.blueprint.metadata.name).toBe('fintech-payouts');
    expect(result.blueprint.architecture.database).toBe('PostgreSQL');
    expect(result.blueprint.components.some((c) => c.id === 'integration-payments')).toBe(true);
    expect(result.blueprint.components.some((c) => c.id === 'data-store')).toBe(true);
  });

  it('parses and validates AI JSON response wrapped in markdown fences', async () => {
    const validBlueprintJson = JSON.stringify({
      apiVersion: 'atlas.engineering/v1',
      metadata: {
        name: 'ai-ledger',
        version: '1.0.0',
        domain: 'fintech',
        description: 'Double-entry ledger service',
        owner: 'core-team'
      },
      architecture: {
        modularity: 'modular-monolith',
        primaryLanguage: 'TypeScript',
        framework: 'Fastify',
        database: 'PostgreSQL'
      },
      components: [
        {
          id: 'ledger-core',
          name: 'Ledger Core',
          type: 'engine',
          description: 'Immutable journal entries',
          dependencies: [],
          responsibilities: ['Double-entry invariant enforcement']
        }
      ],
      constitutionRules: [
        {
          ruleId: 'CONSTITUTION-LEDGER-01',
          severity: 'CRITICAL',
          description: 'Zero unbalanced postings'
        }
      ]
    });

    const fakeRealProvider: IAIProvider = {
      name: 'openai',
      complete: async () => ({
        text: `\`\`\`json\n${validBlueprintJson}\n\`\`\``,
        model: 'gpt-4o-mini'
      })
    };

    const engine = new SocraticResearchEngine(fakeRealProvider);
    const result = await engine.discoverBlueprint({
      projectName: 'ai-ledger',
      domain: 'fintech',
      userPrompt: 'Build a double-entry ledger'
    });

    expect(result.source).toBe('ai');
    expect(result.blueprint.metadata.name).toBe('ai-ledger');
    expect(result.blueprint.architecture.framework).toBe('Fastify');
    expect(result.blueprint.components[0]?.id).toBe('ledger-core');
  });

  it('falls back cleanly to deterministic proposal when AI returns non-JSON', async () => {
    const noisyProvider: IAIProvider = {
      name: 'gemini',
      complete: async () => ({
        text: 'Here is a conceptual overview without any JSON structure.',
        model: 'gemini-2.0-flash'
      })
    };

    const engine = new SocraticResearchEngine(noisyProvider);
    const result = await engine.discoverBlueprint({
      projectName: 'ml-gateway',
      domain: 'ai',
      userPrompt: 'Build a Python FastAPI inference router'
    });

    expect(result.source).toBe('deterministic');
    expect(result.blueprint.architecture.primaryLanguage).toBe('Python');
    expect(result.blueprint.architecture.framework).toBe('FastAPI');
  });

  it('keeps generateBlueprintProposal backward compatible', async () => {
    const engine = new SocraticResearchEngine();
    const blueprint = await engine.generateBlueprintProposal({
      projectName: 'compat-check',
      domain: 'developer-tools',
      userPrompt: 'CLI linter tool'
    });

    expect(blueprint.metadata.name).toBe('compat-check');
    expect(blueprint.components.length).toBeGreaterThan(0);
  });
});
