import { z } from 'zod';
import { AIProviderFactory, type IAIProvider } from '@matheustwn/atlas-ai';
import { AtlasBlueprintSchema, type AtlasBlueprint } from '@matheustwn/atlas-blueprint';

export const DiscoveryContextSchema = z.object({
  projectName: z.string().min(1, 'projectName is required'),
  domain: z.string().min(1, 'domain is required'),
  userPrompt: z.string().min(1, 'userPrompt is required')
});

export interface DiscoveryContext {
  projectName: string;
  domain: string;
  userPrompt: string;
}

export interface DiscoveryResult {
  blueprint: AtlasBlueprint;
  source: 'ai' | 'deterministic';
}

function extractJsonObject(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Strip optional markdown code fences (```json ... ``` or ``` ... ```)
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenceMatch?.[1] ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    // Attempt extracting the outermost JSON object block if prose surrounds it
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const slice = candidate.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(slice) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildDeterministicProposal(context: DiscoveryContext): AtlasBlueprint {
  const text = `${context.domain} ${context.userPrompt}`.toLowerCase();

  let primaryLanguage = 'TypeScript';
  let framework = 'Node.js';
  let database: string | undefined;

  if (text.includes('python') || text.includes('fastapi') || text.includes('django')) {
    primaryLanguage = 'Python';
    framework = text.includes('django') ? 'Django' : 'FastAPI';
  } else if (text.includes('go ') || text.includes('golang') || text.includes('gin')) {
    primaryLanguage = 'Go';
    framework = text.includes('gin') ? 'Gin' : 'net/http';
  } else if (text.includes('rust') || text.includes('axum')) {
    primaryLanguage = 'Rust';
    framework = 'Axum';
  } else if (text.includes('next') || text.includes('react')) {
    primaryLanguage = 'TypeScript';
    framework = 'Next.js';
  } else if (text.includes('nest')) {
    primaryLanguage = 'TypeScript';
    framework = 'NestJS';
  }

  if (text.includes('postgres') || text.includes('supabase') || text.includes('sql') || text.includes('fintech') || text.includes('payment') || text.includes('stripe')) {
    database = 'PostgreSQL';
  } else if (text.includes('mongo')) {
    database = 'MongoDB';
  }

  const components: AtlasBlueprint['components'] = [
    {
      id: 'app-main',
      name: `${context.projectName} Main App`,
      type: 'app',
      description: `Primary application interface for ${context.userPrompt}`,
      dependencies: ['engine-core'],
      responsibilities: ['Request routing', 'Input validation', 'Response serialization']
    },
    {
      id: 'engine-core',
      name: `${context.projectName} Core Engine`,
      type: 'engine',
      description: `Core domain logic engine for ${context.domain}`,
      dependencies: [],
      responsibilities: ['Domain rules execution', 'State invariants enforcement']
    }
  ];

  if (database !== undefined) {
    components.push({
      id: 'data-store',
      name: `${context.projectName} Data Layer`,
      type: 'database',
      description: `${database} persistence and schema migration layer`,
      dependencies: [],
      responsibilities: ['Parameterized data access', 'Schema migrations', 'Audit trail persistence']
    });
  }

  if (text.includes('stripe') || text.includes('webhook') || text.includes('pix') || text.includes('payment')) {
    components.push({
      id: 'integration-payments',
      name: 'Payments Integration',
      type: 'integration',
      description: 'Idempotent external payment gateway and webhook adapter',
      dependencies: ['engine-core'],
      responsibilities: ['HMAC webhook verification', 'Idempotent transaction handling']
    });
  }

  const architecture: AtlasBlueprint['architecture'] = {
    modularity: 'monorepo',
    primaryLanguage,
    framework
  };
  if (database !== undefined) {
    architecture.database = database;
  }

  return {
    apiVersion: 'atlas.engineering/v1',
    metadata: {
      name: context.projectName,
      version: '0.1.0',
      domain: context.domain,
      description: `Discovered blueprint for ${context.userPrompt}`,
      owner: 'architecture-team'
    },
    architecture,
    components,
    constitutionRules: [
      {
        ruleId: 'CONSTITUTION-RULE-01',
        severity: 'CRITICAL',
        description: 'Blueprint Prerequisite & Anti-Bloat Protocol'
      },
      {
        ruleId: 'CONSTITUTION-SECURITY-01',
        severity: 'CRITICAL',
        description: 'Zero hardcoded secrets and parameterized data access only'
      }
    ]
  };
}

export class SocraticResearchEngine {
  private readonly aiProvider: IAIProvider;

  constructor(provider?: IAIProvider) {
    this.aiProvider = provider || AIProviderFactory.createProvider();
  }

  /**
   * Conducts a Socratic discovery process and returns the validated Atlas Blueprint
   * along with the source tag ('ai' when parsed from valid model JSON, 'deterministic' otherwise).
   */
  public async discoverBlueprint(context: DiscoveryContext): Promise<DiscoveryResult> {
    const validContext = DiscoveryContextSchema.parse(context);
    const isMockProvider = this.aiProvider.name === 'mock-ai-provider';

    const prompt = [
      'Generate a strict JSON object conforming to the AtlasBlueprint schema (no prose, valid JSON only).',
      `Project: ${validContext.projectName}`,
      `Domain: ${validContext.domain}`,
      `Intent: ${validContext.userPrompt}`,
      'Required fields: apiVersion ("atlas.engineering/v1"), metadata ({ name, version, domain, description, owner }), architecture ({ modularity, primaryLanguage, framework?, database? }), components ([{ id, name, type, description, dependencies, responsibilities }]), constitutionRules ([{ ruleId, severity, description }]).'
    ].join('\n');

    const response = await this.aiProvider.complete({
      systemPrompt:
        'You are the Atlas Socratic Discovery Engine. Output ONLY a valid JSON AtlasBlueprint matching schema atlas.engineering/v1.',
      prompt,
      temperature: 0.2
    });

    if (!isMockProvider) {
      const parsedJson = extractJsonObject(response.text);
      if (parsedJson !== null) {
        const validated = AtlasBlueprintSchema.safeParse(parsedJson);
        if (validated.success) {
          return {
            blueprint: validated.data,
            source: 'ai'
          };
        }
      }
    }

    return {
      blueprint: buildDeterministicProposal(validContext),
      source: 'deterministic'
    };
  }

  /**
   * Backward-compatible wrapper returning only the validated AtlasBlueprint.
   */
  public async generateBlueprintProposal(context: DiscoveryContext): Promise<AtlasBlueprint> {
    const result = await this.discoverBlueprint(context);
    return result.blueprint;
  }
}
